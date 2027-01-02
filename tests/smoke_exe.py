"""Start the built FinanceTracker.exe and use it (Windows build only).

python tests/smoke_exe.py <folder with FinanceTracker.exe>
The folder must be a fresh copy: a new finance.db with made-up data is made in it.
"""
import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request

app = os.path.abspath(sys.argv[1])
data = os.path.join(app, "finance.db")
assert not os.path.exists(data), "the download must not contain a finance.db"
assert not os.path.exists("G:\\"), "this check needs G: to be free"
FOLDER = "G:\\My Drive\\FinanceTracker Backups"


def wait(what, fn, secs=90):
    end = time.time() + secs
    while time.time() < end:
        try:
            r = fn()
            if r:
                print("OK  ", what, flush=True)
                return r
        except OSError:
            pass
        time.sleep(1)
    raise SystemExit("FAILED: " + what)


class App:
    def __enter__(self):
        self.p = subprocess.Popen([os.path.join(app, "FinanceTracker.exe")], cwd=app)
        self.url = wait("the app starts", self.find)
        page = self.get("")
        self.token = re.search(r'SESSION_TOKEN = "([^"]+)"', page).group(1)
        assert 'id="backup-alert"' in page and "checkBackupHealth" in self.get("app.js")
        return self

    def find(self):
        out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True).stdout
        for port, pid in re.findall(r"127\.0\.0\.1:(\d+)\s+\S+\s+LISTENING\s+(\d+)", out):
            if int(pid) == self.p.pid and port != "54123":
                return f"http://127.0.0.1:{port}/"

    def get(self, path):
        return urllib.request.urlopen(self.url + path, timeout=20).read().decode("utf-8")

    def api(self, name, *args):
        req = urllib.request.Request(self.url + "api/" + name, json.dumps(args).encode(),
                                     {"X-Session-Token": self.token, "Content-Type": "application/json"})
        return json.load(urllib.request.urlopen(req, timeout=60))

    def __exit__(self, *a):
        self.p.kill()
        self.p.wait()


def check(what, got, want):
    if got != want:
        raise SystemExit(f"FAILED: {what}: {got!r}, expected {want!r}")
    print("OK  ", what, flush=True)


with App() as a:
    loan = {"name": "Zero", "loan_date": "2026-01-10", "loan_amount": 12000, "interest_rate": 0,
            "period_months": 12, "installment_amount": 1000, "showroom": "A"}
    bid = a.api("add_borrower", loan)["id"]
    a.api("add_payment", {"borrower_id": bid, "payment_date": "2026-02-10", "amount": 2000})
    s = a.api("get_all_borrowers")[0]
    check("0% loan", (s["interest_rate"], s["total_payable"], s["remaining"]), (0, 12000, 10000))
    a.api("close_loan", bid)
    check("closed loan is not owed", a.api("get_portfolio_summary")["by_showroom"][0]["outstanding"], 0)
    a.api("set_setting", "autobackup_dir", FOLDER)
    a.api("set_setting", "autobackup_enabled", "1")
    check("warning while G: is missing", a.api("backup_health")["reachable"], False)
    a.api("add_payment", {"borrower_id": bid, "payment_date": "2026-03-10", "amount": 777})
    wait("the missed backup is noticed", lambda: a.api("backup_health")["ok"] is False)
    time.sleep(2)

drive = tempfile.mkdtemp()
os.mkdir(os.path.join(drive, "My Drive"))
subprocess.run(["subst", "G:", drive], check=True)
try:
    with App() as a:
        check("no warning when G: is back", a.api("backup_health")["reachable"], True)
        copy = FOLDER + "\\finance-autobackup.db"
        wait("the missed backup is made by itself", lambda: os.path.exists(copy) and a.api("backup_health")["ok"])
        con = sqlite3.connect(copy)
        check("it has the payment", con.execute("SELECT COUNT(*) FROM payments WHERE amount=777").fetchone()[0], 1)
        con.close()
finally:
    subprocess.run(["subst", "G:", "/D"])
print("The built app works.")
