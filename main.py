"""Finance Tracker - entry point.

Runs a local HTTP server that serves the web/ folder and exposes a /api/<method>
endpoint backed by api.API. Opens Edge in app-mode pointing at the local URL,
so it looks like a normal desktop app but has no .NET / pywebview / pythonnet
dependencies.
"""
import os
import sys
import time
import json
import socket
import secrets
import threading
import traceback
import webbrowser
import subprocess
import shutil
import autobackup
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse


# API methods that change data — after any of these succeeds we schedule an
# auto-backup (if the user enabled it).
MUTATING_METHODS = frozenset({
    "add_borrower", "update_borrower", "delete_borrower",
    "add_payment", "add_payments_batch", "update_payment", "delete_payment",
    "add_penalty", "update_penalty", "delete_penalty",
    "add_seizing", "update_seizing", "delete_seizing",
    "close_loan", "reopen_loan", "save_routes", "set_photo",
})


# When may the process exit? The open window holds one request (/alive) for as
# long as it exists. Timers cannot be relied on for this: Edge slows them down or
# stops them in a minimized or covered window, which used to look like "closed".
LAST_ACTIVITY = time.time()
LIVE_WINDOWS = 0          # /alive requests open right now
WINDOW_SEEN = False       # at least one window has connected
BYE_AT = 0.0              # when a window reported that it is closing (0 = none)
_live_lock = threading.Lock()

ALIVE_TICK = 2.0          # a closed window is noticed at the next tick
BYE_TIMEOUT = 8.0         # closed properly (long enough for a page reload)
START_TIMEOUT = 180.0     # the browser never showed the app
# The window went away without saying goodbye: Edge crashed, or put it to sleep
# to save memory and will load it again when the user comes back.
LOST_TIMEOUT = 8 * 3600.0

# Fresh per-process random token. Embedded into index.html when served, and
# required on every API/heartbeat request. Protects against CSRF and against
# random other processes hitting our local API.
SESSION_TOKEN = secrets.token_urlsafe(24)


def _touch(opened: bool = False) -> None:
    """Note activity. It takes back a goodbye, except in the first seconds: then
    it may be a request the closing window had already sent. opened = a page is
    being loaded, so a window is certainly there (e.g. a reload)."""
    global LAST_ACTIVITY, BYE_AT
    LAST_ACTIVITY = time.time()
    if opened or LAST_ACTIVITY - BYE_AT > 3:
        BYE_AT = 0.0


def _should_exit(now: float) -> bool:
    if LIVE_WINDOWS > 0:
        return False
    limit = (BYE_TIMEOUT if BYE_AT else
             LOST_TIMEOUT if WINDOW_SEEN else START_TIMEOUT)
    return now - LAST_ACTIVITY > limit


def _base_dir() -> str:
    if getattr(sys, "frozen", False):
        return sys._MEIPASS  # type: ignore[attr-defined]
    return os.path.dirname(os.path.abspath(__file__))


def _log_dir() -> str:
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def _log_exception() -> None:
    """Append the current traceback to error.log next to the app (best-effort).
    Written with utf-8 so non-ASCII (e.g. Indic names in a message) can't make
    the logging itself fail."""
    try:
        log_path = os.path.join(_log_dir(), "error.log")
        with open(log_path, "a", encoding="utf-8", errors="replace") as f:
            f.write("\n" + "=" * 60 + "\n")
            f.write(time.strftime("%Y-%m-%d %H:%M:%S") + "\n")
            traceback.print_exc(file=f)
    except Exception:
        pass


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js":   "application/javascript; charset=utf-8",
    ".mjs":  "application/javascript; charset=utf-8",
    ".css":  "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg":  "image/svg+xml",
    ".png":  "image/png",
    ".jpg":  "image/jpeg",
    ".ico":  "image/x-icon",
}


def build_handler(api):
    web_root = os.path.join(_base_dir(), "web")

    class Handler(BaseHTTPRequestHandler):
        # Keep connections open between requests. With a new connection for every
        # request, Windows now and then refuses one, and that click fails.
        protocol_version = "HTTP/1.1"

        def log_message(self, *_a, **_kw):
            pass  # silence default access log

        def _send(self, status, body, content_type="text/plain; charset=utf-8"):
            if isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _hold_open(self):
            """Answer one byte at a time until the window goes away."""
            global LIVE_WINDOWS, WINDOW_SEEN
            with _live_lock:
                LIVE_WINDOWS += 1
                WINDOW_SEEN = True
            try:
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Connection", "close")     # no length: ends with the window
                self.end_headers()
                while True:
                    self.wfile.write(b".")
                    time.sleep(ALIVE_TICK)
            except OSError:
                pass                    # window closed
            finally:
                with _live_lock:
                    LIVE_WINDOWS -= 1

        def do_GET(self):
            _touch(opened=True)
            path = urlparse(self.path).path
            if path == "/" or path == "":
                path = "/index.html"
            # Serve files from web/ folder. Resolve to an absolute path and
            # confirm it sits inside web_root (defense against any path
            # traversal trickery — e.g. drive letters on Windows).
            safe = os.path.normpath(path.lstrip("/")).lstrip(os.sep).lstrip("/")
            full = os.path.abspath(os.path.join(web_root, safe))
            web_root_abs = os.path.abspath(web_root)
            if (full != web_root_abs and
                not full.startswith(web_root_abs + os.sep)):
                self._send(404, "Not found")
                return
            if os.path.isfile(full):
                ext = os.path.splitext(full)[1].lower()
                ctype = CONTENT_TYPES.get(ext, "application/octet-stream")
                with open(full, "rb") as f:
                    body = f.read()
                # Inject the session token into index.html so the frontend
                # can attach it to every API request.
                if ext == ".html":
                    inject = (
                        f'<script>window.SESSION_TOKEN = "{SESSION_TOKEN}";'
                        f'</script></head>'
                    ).encode("utf-8")
                    body = body.replace(b"</head>", inject, 1)
                self._send(200, body, ctype)
            else:
                self._send(404, f"Not found: {path}")

        def do_POST(self):
            path = urlparse(self.path).path
            # All POSTs must carry the per-session token. Protects against
            # cross-site requests from other websites you may visit while
            # the app is open, and against random other local processes.
            # secrets.compare_digest avoids timing leaks. Auth check runs
            # BEFORE _touch() so an unauthenticated request cannot keep the
            # server alive indefinitely.
            sent = self.headers.get("X-Session-Token", "")
            try:
                ok = secrets.compare_digest(sent, SESSION_TOKEN)
            except TypeError:
                ok = False  # non-ASCII header → fail closed, never crash
            if not ok:
                self.close_connection = True    # its body is left unread
                self._send(403, "Forbidden")
                return
            _touch()
            # Heartbeat: page is still open, keep server alive
            if path == "/heartbeat":
                self._send(200, b"ok", "text/plain")
                return
            if path == "/alive":
                self._hold_open()
                return
            if path == "/bye":
                global BYE_AT
                self._send(200, b"ok", "text/plain")
                BYE_AT = time.time()
                return
            if not path.startswith("/api/"):
                self.close_connection = True
                self._send(404, "Not found")
                return
            method_name = path[len("/api/"):]
            method = getattr(api, method_name, None)
            if not callable(method):
                self.close_connection = True
                self._send(404, f"No such API method: {method_name}")
                return
            try:
                length = int(self.headers.get("Content-Length", 0))
                raw = self.rfile.read(length) if length else b"[]"
                args = json.loads(raw.decode("utf-8")) if raw else []
                if not isinstance(args, list):
                    args = [args]
                result = method(*args)
                if (method_name in MUTATING_METHODS and isinstance(result, dict)
                        and result.get("success")):
                    try:
                        autobackup.mark_dirty()
                    except Exception:
                        pass
                try:
                    body = json.dumps(result, default=str, allow_nan=False)
                except ValueError:
                    # NaN/Infinity slipped into the result — refuse to emit
                    # invalid JSON (which would break the whole page).
                    self._send(400, json.dumps(
                        {"error": "The result contained invalid numbers."}),
                        "application/json; charset=utf-8")
                    return
                self._send(200, body, "application/json; charset=utf-8")
            except Exception:
                # Log full detail locally; return only a generic message so we
                # never leak file paths / stack traces to the client or the UI.
                _log_exception()
                self._send(500, json.dumps(
                    {"error": "Something went wrong on the server. See error.log."}),
                    "application/json; charset=utf-8")

    return Handler


def _launch_browser(url):
    """Try to open in Edge app-mode for a desktop-app feel.
    Fall back to default browser if Edge isn't there."""
    edge_paths = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    edge = next((p for p in edge_paths if os.path.isfile(p)), None) or shutil.which("msedge")
    if edge:
        try:
            subprocess.Popen([edge, f"--app={url}", "--window-size=1280,820"])
            return
        except OSError:
            pass
    webbrowser.open(url)


_SINGLE_INSTANCE_SOCKET = None


def _acquire_single_instance_lock(port: int = 54123) -> bool:
    """Ensure only one copy of Finance Tracker runs at a time.
    Binds a dedicated localhost control socket. If already bound, another instance is running."""
    global _SINGLE_INSTANCE_SOCKET
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(("127.0.0.1", port))
        s.listen(4)
        _SINGLE_INSTANCE_SOCKET = s
        return True
    except OSError:
        s.close()
        return False


def _serve_second_starts(url: str) -> None:
    """The user started the app again while this copy is running. If its window
    is gone, open it again; otherwise the new copy says it is already open."""
    while True:
        try:
            conn, _ = _SINGLE_INSTANCE_SOCKET.accept()
        except OSError:
            return
        with conn:
            try:
                if LIVE_WINDOWS > 0:
                    conn.sendall(b"open")
                else:
                    _touch()
                    _launch_browser(url)
                    conn.sendall(b"reopened")
            except OSError:
                pass


def _running_copy_reopened(port: int = 54123) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=5) as s:
            return s.recv(16) == b"reopened"
    except OSError:
        return False


def main():
    import db
    from api import API

    if not _acquire_single_instance_lock():
        if _running_copy_reopened():
            sys.exit(0)
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(
                0,
                "Finance Tracker is already running!\n\n"
                "An instance of Finance Tracker is already open on this computer.\n"
                "Please check your taskbar or open browser window.",
                "Finance Tracker - Already Running",
                0x40,
            )
        except Exception:
            pass
        sys.exit(0)

    try:
        db.init_db()
    except Exception:
        _log_exception()
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(
                0,
                "Finance Tracker could not open its data file (finance.db).\n\n"
                "It may be open in another copy of the app, on a synced folder "
                "(OneDrive / Google Drive), read-only, or damaged.\n\n"
                "Close any other copies, move the folder off OneDrive, and try again.",
                "Finance Tracker - Data file error",
                0x10,
            )
        except Exception:
            pass
        sys.exit(1)
    api = API()
    try:
        api.load_villages_file()
    except Exception:
        _log_exception()   # a damaged villages.json must never stop the app

    # Background auto-backup worker (no-op unless the user enables it in Settings).
    autobackup.resume()      # a backup that could not be written last time
    threading.Thread(target=autobackup.run_worker, daemon=True).start()

    port = _free_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), build_handler(api))
    threading.Thread(target=server.serve_forever, daemon=True).start()

    url = f"http://127.0.0.1:{port}/"
    _launch_browser(url)
    threading.Thread(target=_serve_second_starts, args=(url,), daemon=True).start()

    # Watchdog: exit once the window is closed (see _should_exit).
    _touch()  # reset clock at startup
    last_tick = time.monotonic()
    try:
        while True:
            time.sleep(1)
            now_mono = time.monotonic()
            # If far more than our nap elapsed, the machine was suspended
            # (laptop sleep). Don't count that gap as idle.
            if now_mono - last_tick > 30:
                _touch()
            last_tick = now_mono
            if _should_exit(time.time()):
                autobackup.finish()    # e.g. a payment saved just before closing
                return
    except KeyboardInterrupt:
        return


if __name__ == "__main__":
    try:
        main()
    except Exception:
        log_path = os.path.join(_log_dir(), "error.log")
        with open(log_path, "w", encoding="utf-8", errors="replace") as f:
            traceback.print_exc(file=f)
        try:
            import ctypes
            msg = traceback.format_exc()
            ctypes.windll.user32.MessageBoxW(
                0,
                f"Finance Tracker crashed.\n\nError saved to:\n{log_path}\n\n{msg[:800]}",
                "Finance Tracker - Error",
                0x10,
            )
        except Exception:
            pass
        sys.exit(1)
