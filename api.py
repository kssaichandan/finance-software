"""Python API exposed to the JavaScript frontend over local HTTP."""
import calendar
import csv
import hashlib
import json
import math
import os
import re
import sqlite3
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

import db
import models
import autobackup


# ── Shared input validation ──────────────────────────────────────────
def _valid_iso_date(s) -> bool:
    """True only for a real calendar date in 'YYYY-MM-DD' form. Rejects
    '2026-02-31' and friends, which the frontend regex can otherwise accept."""
    try:
        datetime.strptime(str(s), "%Y-%m-%d")
        return True
    except (ValueError, TypeError):
        return False


def _clean_amount(v, field: str = "Amount", allow_zero: bool = False) -> float:
    """Coerce to a finite, positive (or non-negative) float. Rejects NaN/Inf,
    blank, and negatives so they can never reach the DB and poison totals."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        raise ValueError(f"{field} must be a number.")
    if not math.isfinite(x):
        raise ValueError(f"{field} must be a real number.")
    if x < 0 or (x == 0 and not allow_zero):
        raise ValueError(f"{field} must be greater than 0.")
    return x


def _place_key(name) -> str:
    """Same as rtKey() in route.js: a place name without case, punctuation or
    extra spaces. Marks (M) are kept, as Indian scripts need them."""
    s = unicodedata.normalize("NFC", str(name or "")).lower()
    return " ".join("".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in s).split())


def _csv_safe(v) -> str:
    """Neutralise CSV / spreadsheet formula injection. A cell that opens with
    = + - @ (or a control char) is prefixed with a quote so Excel/LibreOffice
    treat it as text, not a formula."""
    s = "" if v is None else str(v)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _validate_borrower_core(data: dict):
    """Validate + coerce the numeric/date core of a borrower payload in place.
    Returns an error message string, or None if everything is OK."""
    data["name"] = str(data.get("name") or "").strip()
    if not data["name"]:
        return "Name is required."
    if not _valid_iso_date(data.get("loan_date")):
        return "Loan Date is not a real calendar date."
    try:
        data["loan_amount"] = _clean_amount(data["loan_amount"], "Principal amount")
        data["installment_amount"] = _clean_amount(data["installment_amount"], "Installment amount")
    except ValueError as e:
        return str(e)
    try:
        rate = float(data["interest_rate"])
    except (TypeError, ValueError, KeyError):
        return "Interest rate must be a number."
    if not math.isfinite(rate) or rate < 0:
        return "Interest rate must be 0 or more."
    data["interest_rate"] = rate
    try:
        period = int(data["period_months"])
    except (TypeError, ValueError, KeyError):
        return "Period must be a whole number of months."
    if period < 1:
        return "Period must be at least 1 month."
    if period > 240:
        return "Period can be at most 240 months."
    data["period_months"] = period
    return None


def _delete_guard(password):
    """Server-side enforcement of the delete password. Returns an error dict if
    a password is set and the supplied one is missing/wrong, else None. Without
    this, the password gate would be browser-only and trivially bypassable."""
    if db.has_password() and not db.verify_password(password or ""):
        return {"success": False, "error": "Wrong delete password."}
    return None


def _month_label(ym: str) -> str:
    """'2026-06' -> 'Jun 2026'."""
    try:
        y, m = int(ym[:4]), int(ym[5:7])
        return f"{calendar.month_abbr[m]} {y}"
    except (ValueError, IndexError):
        return ym


def _recent_months(today: date, n: int) -> list[str]:
    """The last n 'YYYY-MM' keys ending with today's month, oldest first."""
    out, yy, mm = [], today.year, today.month
    for _ in range(n):
        out.append(f"{yy:04d}-{mm:02d}")
        mm -= 1
        if mm == 0:
            mm, yy = 12, yy - 1
    out.reverse()
    return out


def _loan_interest_ratios(summaries) -> dict:
    """borrower_id -> interest/payable. Flat interest is baked into payable, so
    this fraction of each collected rupee is the interest (profit) portion."""
    ratio = {}
    for s in summaries:
        interest_b = max(0.0, s.total_payable - s.loan_amount)
        ratio[s.borrower_id] = (interest_b / s.total_payable) if s.total_payable > 0 else 0.0
    return ratio


def _month_breakdown(ym: str, ratio: dict, payment_rows) -> dict:
    """Earnings for a single 'YYYY-MM': collection split into interest/principal,
    plus by-payment-mode and by-showroom breakdowns for that month."""
    collected = interest = 0.0
    count = 0
    by_mode: dict[str, float] = {}
    by_sh: dict[str, float] = {}
    for r in payment_rows:
        if (r["d"] or "")[:7] != ym:
            continue
        amt = float(r["amount"])
        collected += amt
        interest += amt * ratio.get(r["bid"], 0.0)
        count += 1
        mode = (r["mode"] or "").strip() or "Unspecified"
        by_mode[mode] = by_mode.get(mode, 0.0) + amt
        sh = (r["showroom"] or "").strip() or "(No showroom)"
        by_sh[sh] = by_sh.get(sh, 0.0) + amt
    return {
        "month": ym,
        "label": _month_label(ym),
        "collected": collected,
        "interest": interest,
        "principal": max(0.0, collected - interest),
        "penalties": db.sum_in_month("penalties", "charge_date", ym),
        "seizings": db.sum_in_month("seizings", "seizing_date", ym),
        "payments_count": count,
        "by_mode": sorted(({"mode": k, "amount": v} for k, v in by_mode.items()),
                          key=lambda x: -x["amount"]),
        "by_showroom": sorted(({"showroom": k, "amount": v} for k, v in by_sh.items()),
                              key=lambda x: -x["amount"]),
    }


def _row(r) -> dict | None:
    if r is None:
        return None
    return {k: r[k] for k in r.keys()}


def _receipt_conflict_msg(typed_receipt: str, conflict: dict) -> str:
    """Format a helpful duplicate-receipt error pointing at the existing
    payment's borrower / amount / date so the user knows which record to check."""
    from datetime import datetime as _dt
    try:
        pd = _dt.strptime(conflict["payment_date"], "%Y-%m-%d").strftime("%d-%m-%y")
    except Exception:
        pd = conflict["payment_date"]
    name = conflict["borrower_name"] or "(unknown)"
    book = f" book {conflict['book_ref']}" if conflict.get("book_ref") else ""
    return (f"Receipt No '{typed_receipt}' is already used in a payment for "
            f"{name}{book} (₹{int(round(conflict['amount']))} on {pd}).")


def _summary(s: models.LoanSummary) -> dict:
    return {
        "borrower_id": s.borrower_id,
        "name": s.name,
        "phone": s.phone,
        "vehicle_no": s.vehicle_no,
        "father_name": s.father_name,
        "guarantor_name": s.guarantor_name,
        "address": s.address,
        "showroom": s.showroom,
        "vehicle_type": s.vehicle_type,
        "loan_date": s.loan_date.strftime("%Y-%m-%d"),
        "loan_amount": s.loan_amount,
        "interest_rate": s.interest_rate,
        "period_months": s.period_months,
        "installment_amount": s.installment_amount,
        "total_payable": s.total_payable,
        "total_paid": s.total_paid,
        "total_penalties": s.total_penalties,
        "total_seizings": s.total_seizings,
        "remaining": s.remaining,
        "expected_paid_by_today": s.expected_paid_by_today,
        "overdue_amount": s.overdue_amount,
        "days_overdue": s.days_overdue,
        "months_elapsed": s.months_elapsed,
        "expected_installments": s.expected_installments,
        "last_payment_date": s.last_payment_date,
        "closed": s.closed,
        "status_label": s.status_label,
        "is_overdue": s.is_overdue,
        "is_advance": s.is_advance,
        "book_ref": s.book_ref,
        "receipts": s.receipts,
        "last_due_date": _iso(s.last_due_date),
        "next_due_date": _iso(s.next_due_date),
        "days_until_next": s.days_until_next,
        "due_today": s.due_today,
        "due_today_paid": s.due_today_paid,
        "first_missed_due": _iso(s.first_missed_due),
        "days_since_missed": s.days_since_missed,
        "penalty_state": s.penalty_state,
        # Extra identity fields — search by key / engine / chassis / serial no
        # or any phone number (1.37 Extended).
        "phone2": s.phone2,
        "guarantor_phone": s.guarantor_phone,
        "guarantor_phone2": s.guarantor_phone2,
        "key_no": s.key_no,
        "engine_no": s.engine_no,
        "chassis_no": s.chassis_no,
        "serial_no": s.serial_no,
    }


def _iso(d) -> str | None:
    return d.strftime("%Y-%m-%d") if d else None


def _prev_month(ym: str) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    m -= 1
    if m == 0:
        y, m = y - 1, 12
    return f"{y:04d}-{m:02d}"


def _group_breakdown(summaries, key_fn, empty_label: str) -> list:
    """Per-group totals (showroom / place / vehicle type). Loans, principal and
    collected cover every loan in the group; running / balance / overdue cover
    only loans that are still open."""
    acc: dict[str, dict] = {}
    for s in summaries:
        k = (key_fn(s) or "").strip() or empty_label
        a = acc.setdefault(k, {"name": k, "loans": 0, "principal": 0.0, "collected": 0.0,
                               "running": 0, "balance": 0.0,
                               "overdue_count": 0, "overdue_amount": 0.0})
        a["loans"] += 1
        a["principal"] += s.loan_amount
        a["collected"] += s.total_paid
        if not s.closed:
            a["running"] += 1
            a["balance"] += s.remaining
            if s.is_overdue:
                a["overdue_count"] += 1
                a["overdue_amount"] += s.overdue_amount
    return sorted(acc.values(), key=lambda x: (-x["principal"], x["name"].lower()))


def _brief(s: models.LoanSummary) -> dict:
    """Small borrower card payload for dashboard lists."""
    return {
        "borrower_id": s.borrower_id, "name": s.name, "phone": s.phone,
        "book_ref": s.book_ref, "vehicle_no": s.vehicle_no, "address": s.address,
        "installment_amount": s.installment_amount, "overdue_amount": s.overdue_amount,
        "days_overdue": s.days_overdue, "remaining": s.remaining,
        "is_overdue": s.is_overdue, "status_label": s.status_label,
        "days_since_missed": s.days_since_missed,
        "first_missed_due": _iso(s.first_missed_due),
        "next_due_date": _iso(s.next_due_date), "days_until_next": s.days_until_next,
        "last_due_date": _iso(s.last_due_date),
        "due_today_paid": s.due_today_paid,
        "emis_behind": (s.overdue_amount / s.installment_amount
                        if s.installment_amount > 0 and s.is_overdue else 0.0),
    }


class API:
    def __init__(self):
        pass

    # ---- Dashboard -------------------------------------------------------

    def get_dashboard_data(self) -> dict:
        summaries = models.all_summaries()
        overdue = sorted(
            [s for s in summaries if s.is_overdue],
            key=lambda s: -s.overdue_amount,
        )
        total_overdue_amount = sum(s.overdue_amount for s in overdue)
        total_active = sum(1 for s in summaries if not s.closed)
        total_loans = len(summaries)
        return {
            "overdue": [_summary(s) for s in overdue],
            "total_overdue_count": len(overdue),
            "total_overdue_amount": total_overdue_amount,
            "total_active": total_active,
            "total_loans": total_loans,
            "today": date.today().strftime("%Y-%m-%d"),
        }

    def get_dashboard_overview(self) -> dict:
        """Everything the Dashboard shows, computed in ONE pass on the server
        so every screen uses the same date (the PC's local 'today') and the
        same per-loan figures as the Borrowers list and Portfolio."""
        today = date.today()
        t_iso = today.isoformat()
        y_iso = (today - timedelta(days=1)).isoformat()
        this_ym = t_iso[:7]
        last_ym = _prev_month(this_ym)
        ly, lm = int(last_ym[:4]), int(last_ym[5:7])
        # "Same point last month" — for a fair month-to-date comparison.
        last_mtd_end = f"{last_ym}-{min(today.day, calendar.monthrange(ly, lm)[1]):02d}"

        summaries = models.all_summaries(today)
        active = [s for s in summaries if not s.closed]
        ratio = _loan_interest_ratios(summaries)
        pay_rows = db.payment_rows_for_analytics()
        pen_rows = db.penalty_rows_for_analytics()
        seiz_rows = db.seizing_rows_for_analytics()

        # ── Money received ───────────────────────────────────────────
        months12 = _recent_months(today, 12)
        trend = {m: {"month": m, "label": _month_label(m), "collected": 0.0, "interest": 0.0,
                     "payments": 0, "new_loans": 0, "new_principal": 0.0,
                     "penalties": 0.0, "seizings": 0.0} for m in months12}
        c = {"today": 0.0, "today_n": 0, "yesterday": 0.0, "yesterday_n": 0,
             "month": 0.0, "month_n": 0, "month_interest": 0.0,
             "last_month": 0.0, "last_month_interest": 0.0, "last_mtd": 0.0}
        modes_month: dict[str, float] = {}
        total_collected = 0.0
        for r in pay_rows:
            d = (r["d"] or "")
            amt = float(r["amount"])
            interest = amt * ratio.get(r["bid"], 0.0)
            total_collected += amt
            ym = d[:7]
            if d == t_iso:
                c["today"] += amt
                c["today_n"] += 1
            elif d == y_iso:
                c["yesterday"] += amt
                c["yesterday_n"] += 1
            if ym == this_ym:
                c["month"] += amt
                c["month_n"] += 1
                c["month_interest"] += interest
                mode = (r["mode"] or "").strip() or "Not recorded"
                modes_month[mode] = modes_month.get(mode, 0.0) + amt
            elif ym == last_ym:
                c["last_month"] += amt
                c["last_month_interest"] += interest
                if d <= last_mtd_end:
                    c["last_mtd"] += amt
            if ym in trend:
                trend[ym]["collected"] += amt
                trend[ym]["interest"] += interest
                trend[ym]["payments"] += 1
        pen_total = seiz_total = 0.0
        pen_month = seiz_month = 0.0
        for r in pen_rows:
            amt = float(r["amount"])
            pen_total += amt
            ym = (r["d"] or "")[:7]
            if ym == this_ym:
                pen_month += amt
            if ym in trend:
                trend[ym]["penalties"] += amt
        for r in seiz_rows:
            amt = float(r["amount"])
            seiz_total += amt
            ym = (r["d"] or "")[:7]
            if ym == this_ym:
                seiz_month += amt
            if ym in trend:
                trend[ym]["seizings"] += amt

        # ── New loans given ──────────────────────────────────────────
        new_month = {"count": 0, "principal": 0.0}
        for s in summaries:
            ym = s.loan_date.strftime("%Y-%m")
            if ym == this_ym:
                new_month["count"] += 1
                new_month["principal"] += s.loan_amount
            if ym in trend:
                trend[ym]["new_loans"] += 1
                trend[ym]["new_principal"] += s.loan_amount

        # ── This month's EMI target (running loans) ──────────────────
        # Installments whose due date falls inside this calendar month, using
        # the same schedule + the same "capped at total payable" rule as the
        # overdue figure.
        month_start = today.replace(day=1)
        month_end = today.replace(day=calendar.monthrange(today.year, today.month)[1])
        before_start = month_start - timedelta(days=1)
        target = target_left = 0.0
        target_n = 0
        for s in active:
            emi, cap, per = s.installment_amount, s.total_payable, s.period_months
            n0 = models._installments_due_by(s.loan_date, per, before_start)
            n1 = models._installments_due_by(s.loan_date, per, month_end)
            nt = models._installments_due_by(s.loan_date, per, today)
            due_amt = min(n1 * emi, cap) - min(n0 * emi, cap)
            if due_amt > 0.01:
                target += due_amt
                target_n += 1
                target_left += max(0.0, min(n1 * emi, cap) - min(nt * emi, cap))

        # ── Money position (running loans) ───────────────────────────
        balance = sum(s.remaining for s in active)
        # Split each running loan's balance into capital vs interest using the
        # loan's own interest/payable ratio (same split as "interest earned").
        capital_out = sum(s.remaining * (1.0 - ratio.get(s.borrower_id, 0.0)) for s in active)
        interest_earned = sum(s.total_paid * ratio.get(s.borrower_id, 0.0) for s in summaries)
        total_principal = sum(s.loan_amount for s in summaries)

        # ── Due lists ────────────────────────────────────────────────
        due_today = sorted((s for s in active if s.due_today),
                           key=lambda s: (s.due_today_paid, s.name.lower()))
        due_tomorrow = sorted((s for s in active if s.days_until_next == 1),
                              key=lambda s: s.name.lower())
        due_week = sorted((s for s in active if s.days_until_next is not None
                           and 2 <= s.days_until_next <= 7 and not s.is_overdue),
                          key=lambda s: (s.days_until_next, s.name.lower()))
        overdue = sorted((s for s in active if s.is_overdue), key=lambda s: -s.overdue_amount)
        # Missed an installment in the last 10 days (counted from the missed
        # installment's own due date; 0 = due today, shown in "Due today").
        missed_recent = sorted((s for s in overdue if 1 <= s.days_since_missed <= 10),
                               key=lambda s: s.days_since_missed)

        # ── Overdue ageing (by Days Overdue, as shown everywhere) ────
        buckets = [
            {"key": "lt30", "label": "Under 30 days", "min": 0, "max": 29},
            {"key": "d30", "label": "30 – 59 days", "min": 30, "max": 59},
            {"key": "d60", "label": "60 – 89 days", "min": 60, "max": 89},
            {"key": "d90", "label": "90 days or more", "min": 90, "max": None},
        ]
        for bk in buckets:
            sel = [s for s in overdue if s.days_overdue >= bk["min"]
                   and (bk["max"] is None or s.days_overdue <= bk["max"])]
            bk["count"] = len(sel)
            bk["amount"] = sum(s.overdue_amount for s in sel)
        behind = {"one": 0, "two": 0, "three_plus": 0}
        for s in overdue:
            n = s.overdue_amount / s.installment_amount if s.installment_amount > 0 else 0
            if n <= 1.0 + 1e-9:
                behind["one"] += 1
            elif n <= 2.0 + 1e-9:
                behind["two"] += 1
            else:
                behind["three_plus"] += 1

        past_end = sorted((s for s in active if s.penalty_state == "due"),
                          key=lambda s: -s.remaining)
        ending_soon = sorted((s for s in active if s.last_due_date
                              and 0 <= (s.last_due_date - today).days <= 30
                              and s.remaining > 0.01),
                             key=lambda s: s.last_due_date)
        no_payment_yet = [s for s in active if s.total_paid <= 0.001 and s.expected_installments >= 1]
        seized = [s for s in summaries if s.total_seizings > 0.001]
        closed_this_month = sum(1 for s in summaries if s.closed and (s.last_payment_date or "")[:7] == this_ym)

        counts = {"overdue": 0, "on_time": 0, "advance": 0, "closed": 0}
        for s in summaries:
            if s.closed:
                counts["closed"] += 1
            elif s.is_overdue:
                counts["overdue"] += 1
            elif s.is_advance:
                counts["advance"] += 1
            else:
                counts["on_time"] += 1

        recent = [{"payment_id": r["id"], "borrower_id": r["borrower_id"], "date": r["d"],
                   "amount": float(r["amount"]), "mode": r["mode"], "receipt_no": r["receipt_no"],
                   "name": r["name"], "book_ref": r["book_ref"]}
                  for r in db.recent_payments(8)]

        return {
            "today": t_iso,
            "this_month_label": _month_label(this_ym),
            "last_month_label": _month_label(last_ym),
            "has_data": len(summaries) > 0,
            "counts": {**counts, "total": len(summaries), "active": len(active)},
            "collected": {**c, "penalties_month": pen_month, "seizings_month": seiz_month,
                          "all_time": total_collected},
            "modes_month": sorted(({"mode": k, "amount": v} for k, v in modes_month.items()),
                                  key=lambda x: -x["amount"]),
            "target": {"amount": target, "loans": target_n, "left": target_left},
            "new_loans_month": new_month,
            "money": {
                "total_principal": total_principal,
                "balance": balance,
                "capital_out": capital_out,
                "interest_to_come": max(0.0, balance - capital_out),
                "interest_earned": interest_earned,
                "penalties": pen_total,
                "seizings": seiz_total,
                "net_earned": interest_earned + pen_total - seiz_total,
                "net_month": c["month_interest"] + pen_month - seiz_month,
            },
            "overdue": {
                "count": len(overdue),
                "amount": sum(s.overdue_amount for s in overdue),
                "over10": sum(1 for s in overdue if s.days_overdue > 10),
                "buckets": buckets,
                "behind": behind,
                "top": [_brief(s) for s in overdue[:12]],
            },
            "due_today": [_brief(s) for s in due_today],
            "due_tomorrow": [_brief(s) for s in due_tomorrow],
            "due_week": [_brief(s) for s in due_week],
            "due_week_amount": sum(s.installment_amount for s in due_week),
            "missed_recent": [_brief(s) for s in missed_recent],
            "past_end": {"count": len(past_end), "amount": sum(s.remaining for s in past_end),
                         "list": [_brief(s) for s in past_end[:10]]},
            "ending_soon": {"count": len(ending_soon),
                            "list": [_brief(s) for s in ending_soon[:10]]},
            "no_payment_yet": {"count": len(no_payment_yet),
                               "list": [_brief(s) for s in no_payment_yet[:10]]},
            "seized_count": len(seized),
            "closed_this_month": closed_this_month,
            "trend": [trend[m] for m in months12],
            "by_showroom": _group_breakdown(summaries, lambda s: s.showroom, "(No showroom)"),
            "by_place": _group_breakdown(summaries, lambda s: s.address, "(No place)"),
            "by_vehicle": _group_breakdown(summaries, lambda s: s.vehicle_type, "(Not entered)"),
            "recent_payments": recent,
            "backup": {
                "last_manual": db.get_setting("last_backup_at", ""),
                "auto_enabled": db.get_setting("autobackup_enabled", "0") == "1",
                "auto_status": autobackup.status(),
            },
        }

    # ---- Collections (day book) -----------------------------------------

    def get_collections(self, date_from: str, date_to: str) -> dict:
        """Every payment / penalty / seizing entry between two dates
        (inclusive), with totals. Powers the Collections screen."""
        if not _valid_iso_date(date_from) or not _valid_iso_date(date_to):
            return {"success": False, "error": "Please pick a valid date range."}
        if date_from > date_to:
            date_from, date_to = date_to, date_from
        summaries = models.all_summaries()
        ratio = _loan_interest_ratios(summaries)
        raw = db.collection_rows(date_from, date_to)

        def base(r, kind):
            return {"id": r["id"], "kind": kind, "borrower_id": r["borrower_id"],
                    "date": r["d"], "amount": float(r["amount"]), "name": r["name"],
                    "book_ref": r["book_ref"], "phone": r["phone"], "showroom": r["showroom"],
                    "address": r["address"], "notes": r["notes"]}

        rows = []
        for r in raw["payments"]:
            x = base(r, "payment")
            x.update({"receipt_no": r["receipt_no"] or "", "mode": r["mode"],
                      "installment_label": r["installment_label"],
                      "pay_showroom": r["pay_showroom"],
                      "interest": x["amount"] * ratio.get(r["borrower_id"], 0.0)})
            rows.append(x)
        for r in raw["penalties"]:
            x = base(r, "penalty")
            x.update({"receipt_no": r["receipt_no"] or "", "mode": "", "interest": 0.0})
            rows.append(x)
        for r in raw["seizings"]:
            x = base(r, "seizing")
            x.update({"receipt_no": "", "mode": "", "interest": 0.0})
            rows.append(x)
        rows.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
        return {"success": True, "from": date_from, "to": date_to, "rows": rows}

    # ---- Generic CSV export (Borrowers list, Collections) ---------------

    def export_rows_csv(self, name: str, headers: list, rows: list) -> dict:
        """Write a table the screen already shows to a CSV in Downloads (opens
        in Excel). Cells are formula-injection-safe."""
        try:
            safe = "".join(ch for ch in (name or "export") if ch.isalnum() or ch in "-_")[:40] or "export"
            if not isinstance(headers, list) or not isinstance(rows, list):
                return {"success": False, "error": "Nothing to export."}
            stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            downloads = Path(os.path.expanduser("~")) / "Downloads"
            downloads.mkdir(parents=True, exist_ok=True)
            path = str(downloads / f"{safe}_{stamp}.csv")
            with open(path, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow([_csv_safe(h) for h in headers])
                for r in rows:
                    if isinstance(r, list):
                        w.writerow([v if isinstance(v, (int, float)) and not isinstance(v, bool)
                                    else _csv_safe(v) for v in r])
            return {"success": True, "path": path, "count": len(rows)}
        except OSError as e:
            return {"success": False, "error": str(e)}

    # ---- All Borrowers ---------------------------------------------------

    def get_all_borrowers(self) -> list:
        summaries = models.all_summaries()

        def sort_key(s):
            if s.closed:
                return (3, 0)
            if s.is_overdue:
                return (0, -s.overdue_amount)
            if s.is_advance:
                return (2, 0)
            return (1, 0)

        summaries.sort(key=sort_key)
        return [_summary(s) for s in summaries]

    # ---- Borrower detail -------------------------------------------------

    def get_borrower_detail(self, borrower_id: int) -> dict | None:
        b = db.get_borrower(borrower_id)
        if not b:
            return None
        s = models.compute_summary(b)
        payments = [_row(p) for p in db.list_payments(borrower_id)]
        penalties = [_row(p) for p in db.list_penalties(borrower_id)]
        seizings = [_row(p) for p in db.list_seizings(borrower_id)]
        return {
            "borrower": _row(b),
            "summary": _summary(s),
            "payments": payments,
            "penalties": penalties,
            "seizings": seizings,
            "photo": db.get_photo(borrower_id),
            "guarantor_photo": db.get_guarantor_photo(borrower_id),
            # Early full-closure amount (same formula as the Portfolio card).
            "settle": None if s.closed else models.settle_today_amount(s),
        }

    # ---- Add / edit borrower ---------------------------------------------

    def add_borrower(self, data: dict) -> dict:
        try:
            err = _validate_borrower_core(data)
            if err:
                return {"success": False, "error": err}
            bref = (data.get("book_ref") or "").strip()
            if bref:
                conflict = db.book_ref_conflict(bref)
                if conflict:
                    return {"success": False, "conflict_borrower_id": conflict["id"],
                            "error": (f"Book No / S.No '{bref}' is already used by "
                                      f"{conflict['name']} (book {conflict['book_ref']}).")}
            bid = db.add_borrower(data)
            return {"success": True, "id": bid}
        except sqlite3.IntegrityError:
            return {"success": False,
                    "error": "Book No / S.No is already in use by another borrower."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def update_borrower(self, borrower_id: int, data: dict) -> dict:
        try:
            err = _validate_borrower_core(data)
            if err:
                return {"success": False, "error": err}
            bref = (data.get("book_ref") or "").strip()
            if bref:
                conflict = db.book_ref_conflict(bref, exclude_id=int(borrower_id))
                if conflict:
                    return {"success": False, "conflict_borrower_id": conflict["id"],
                            "error": (f"Book No / S.No '{bref}' is already used by "
                                      f"{conflict['name']} (book {conflict['book_ref']}).")}
            db.update_borrower(borrower_id, data)
            return {"success": True}
        except sqlite3.IntegrityError:
            return {"success": False,
                    "error": "Book No / S.No is already in use by another borrower."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def delete_borrower(self, borrower_id: int, password: str = "") -> dict:
        try:
            guard = _delete_guard(password)
            if guard:
                return guard
            db.delete_borrower(int(borrower_id))
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Borrower photos -------------------------------------------------

    def get_photo_thumbs(self) -> dict:
        return db.photo_thumbs()

    def set_photo(self, borrower_id: int, photo: dict | None, who: str = "owner") -> dict:
        """Save {full, thumb} JPEG data URLs, or remove the photo when None.
        who: 'owner' (the borrower, who owns the bike) or 'guarantor'.
        The strict pattern also keeps anything but a picture out of the page."""
        try:
            bid = int(borrower_id)
            if who not in ("owner", "guarantor"):
                return {"success": False, "error": "Unknown photo."}
            if photo is None:
                (db.delete_photo if who == "owner" else db.delete_guarantor_photo)(bid)
                return {"success": True}
            for size, limit in (("full", 1_000_000), ("thumb", 100_000)):
                v = photo.get(size)
                if not (isinstance(v, str) and len(v) <= limit
                        and re.fullmatch(r"data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}", v)):
                    return {"success": False, "error": "This photo cannot be saved. Try another one."}
            if who == "owner":
                db.set_photo(bid, photo["full"], photo["thumb"])
            else:
                db.set_guarantor_photo(bid, photo["full"])
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def get_suggestions(self) -> dict:
        """Return distinct previously-entered values per field, for autocomplete."""
        return {
            "address":            db.distinct_values("address"),
            "guarantor_address":  db.distinct_values("guarantor_address"),
            "vehicle_type":       db.distinct_values("vehicle_type"),
            "showroom":           db.distinct_values("showroom"),
            "father_name":        db.distinct_values("father_name"),
            "guarantor_name":     db.distinct_values("guarantor_name"),
        }

    def close_loan(self, borrower_id: int) -> dict:
        try:
            # Clear the reopened override so it can auto-close normally again.
            db.update_borrower(borrower_id, {"closed": 1, "reopened": 0})
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def reopen_loan(self, borrower_id: int) -> dict:
        try:
            # Set reopened so the fully-paid auto-close rule won't immediately
            # re-close it. Without this, re-open is a silent no-op on paid loans.
            db.update_borrower(borrower_id, {"closed": 0, "reopened": 1})
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Payments & penalties --------------------------------------------

    def add_payment(self, data: dict) -> dict:
        try:
            if not _valid_iso_date(data.get("payment_date")):
                return {"success": False, "error": "Payment date is not a real calendar date."}
            amount = _clean_amount(data.get("amount"), "Payment amount")
            receipt = (data.get("receipt_no") or "").strip()
            if receipt:
                conflict = db.payment_receipt_conflict(receipt)
                if conflict:
                    return {"success": False,
                            "conflict_borrower_id": conflict["borrower_id"],
                            "conflict_payment_id": conflict["id"],
                            "error": _receipt_conflict_msg(receipt, conflict)}
            pid = db.add_payment(
                borrower_id=int(data["borrower_id"]),
                payment_date=data["payment_date"],
                amount=amount,
                receipt_no=receipt,
                installment_label=data.get("installment_label", ""),
                notes=data.get("notes", ""),
                payment_mode=data.get("payment_mode", ""),
                showroom=data.get("showroom", ""),
            )
            return {"success": True, "id": pid}
        except sqlite3.IntegrityError:
            return {"success": False, "error": "That Receipt No is already used by another payment."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def add_payments_batch(self, borrower_id: int, payments: list) -> dict:
        """Add several payments at once. Validates ALL entries first; if any
        check fails nothing is inserted. The DB insert itself is one
        transaction, so it is also all-or-nothing."""
        try:
            bid = int(borrower_id)
            if not payments:
                return {"success": False, "error": "No payments to add."}
            seen: set = set()
            cleaned = []
            for idx, p in enumerate(payments, 1):
                try:
                    amount = _clean_amount(p.get("amount"), f"Payment {idx} amount")
                except ValueError as e:
                    return {"success": False, "error": str(e)}
                if not _valid_iso_date(p.get("payment_date")):
                    return {"success": False,
                            "error": f"Payment {idx}: date is not a real calendar date."}
                receipt = (p.get("receipt_no") or "").strip()
                if receipt:
                    low = receipt.lower()
                    if low in seen:
                        return {"success": False,
                                "error": f"Payment {idx}: Receipt No '{receipt}' "
                                         f"is repeated within this batch."}
                    conflict = db.payment_receipt_conflict(receipt)
                    if conflict:
                        return {"success": False,
                                "conflict_borrower_id": conflict["borrower_id"],
                                "conflict_payment_id": conflict["id"],
                                "error": f"Payment {idx}: " +
                                         _receipt_conflict_msg(receipt, conflict)}
                    seen.add(low)
                cleaned.append({
                    "payment_date": p["payment_date"],
                    "amount": amount,
                    "receipt_no": receipt,
                    "installment_label": p.get("installment_label", ""),
                    "notes": p.get("notes", ""),
                    "payment_mode": p.get("payment_mode", ""),
                    "showroom": p.get("showroom", ""),
                })
            ids = db.add_payments_many(bid, cleaned)
            return {"success": True, "ids": ids, "count": len(ids)}
        except sqlite3.IntegrityError:
            return {"success": False, "error": "A Receipt No in this batch is already used by another payment."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def add_penalty(self, data: dict) -> dict:
        try:
            if not _valid_iso_date(data.get("charge_date")):
                return {"success": False, "error": "Charge date is not a real calendar date."}
            amount = _clean_amount(data.get("amount"), "Penalty amount")
            pid = db.add_penalty(
                borrower_id=int(data["borrower_id"]),
                charge_date=data["charge_date"],
                amount=amount,
                receipt_no=data.get("receipt_no", ""),
                notes=data.get("notes", ""),
            )
            return {"success": True, "id": pid}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def delete_payment(self, payment_id: int, password: str = "") -> dict:
        try:
            guard = _delete_guard(password)
            if guard:
                return guard
            db.delete_payment(int(payment_id))
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def update_payment(self, payment_id: int, data: dict) -> dict:
        try:
            if "payment_date" in data and not _valid_iso_date(data.get("payment_date")):
                return {"success": False, "error": "Payment date is not a real calendar date."}
            data["amount"] = _clean_amount(data.get("amount"), "Payment amount")
            receipt = (data.get("receipt_no") or "").strip()
            if receipt:
                conflict = db.payment_receipt_conflict(receipt, exclude_id=int(payment_id))
                if conflict:
                    return {"success": False,
                            "conflict_borrower_id": conflict["borrower_id"],
                            "conflict_payment_id": conflict["id"],
                            "error": _receipt_conflict_msg(receipt, conflict)}
            data["receipt_no"] = receipt
            db.update_payment(int(payment_id), data)
            return {"success": True}
        except sqlite3.IntegrityError:
            return {"success": False, "error": "That Receipt No is already used by another payment."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def delete_penalty(self, penalty_id: int, password: str = "") -> dict:
        try:
            guard = _delete_guard(password)
            if guard:
                return guard
            db.delete_penalty(int(penalty_id))
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def update_penalty(self, penalty_id: int, data: dict) -> dict:
        try:
            if "charge_date" in data and not _valid_iso_date(data.get("charge_date")):
                return {"success": False, "error": "Charge date is not a real calendar date."}
            data["amount"] = _clean_amount(data.get("amount"), "Penalty amount")
            db.update_penalty(int(penalty_id), data)
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Seizing money (O/D recovery costs) ------------------------------

    def add_seizing(self, data: dict) -> dict:
        try:
            if not _valid_iso_date(data.get("seizing_date")):
                return {"success": False, "error": "Date is not a real calendar date."}
            amount = _clean_amount(data.get("amount"), "Seizing amount")
            sid = db.add_seizing(
                borrower_id=int(data["borrower_id"]),
                seizing_date=data["seizing_date"],
                amount=amount,
                reason=data.get("reason", ""),
            )
            return {"success": True, "id": sid}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def delete_seizing(self, seizing_id: int, password: str = "") -> dict:
        try:
            guard = _delete_guard(password)
            if guard:
                return guard
            db.delete_seizing(int(seizing_id))
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def update_seizing(self, seizing_id: int, data: dict) -> dict:
        try:
            if "seizing_date" in data and not _valid_iso_date(data.get("seizing_date")):
                return {"success": False, "error": "Date is not a real calendar date."}
            data["amount"] = _clean_amount(data.get("amount"), "Seizing amount")
            db.update_seizing(int(seizing_id), data)
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Password protection for deletes (v1.29) -------------------------

    def has_password(self) -> dict:
        return {"has_password": db.has_password()}

    def verify_password(self, password: str) -> dict:
        return {"success": db.verify_password(password or "")}

    def set_password(self, new_password: str, current_password: str = "") -> dict:
        """Initial set OR change. If a password already exists, current_password
        must match. New password must be at least 4 characters."""
        try:
            new_password = (new_password or "").strip()
            if len(new_password) < 4:
                return {"success": False,
                        "error": "Password must be at least 4 characters."}
            if db.has_password():
                if not db.verify_password(current_password or ""):
                    return {"success": False,
                            "error": "Current password is wrong."}
            db.set_password(new_password)
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def reset_password(self) -> dict:
        """Remove the password entirely. The 'forgot password' escape hatch."""
        try:
            db.reset_password()
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- App settings (business name, text size) -------------------------

    def get_settings(self) -> dict:
        return {
            "business_name": db.get_setting("business_name", ""),
            "text_size": db.get_setting("text_size", "normal"),
            "autobackup_enabled": db.get_setting("autobackup_enabled", "0") == "1",
            "autobackup_dir": db.get_setting("autobackup_dir", ""),
            "last_backup_at": db.get_setting("last_backup_at", ""),
        }

    def set_setting(self, key: str, value: str) -> dict:
        allowed = {"business_name", "text_size", "autobackup_enabled", "autobackup_dir"}
        if key not in allowed:
            return {"success": False, "error": "Unknown setting."}
        try:
            maxlen = 400 if key == "autobackup_dir" else 80
            db.set_setting(key, (value or "")[:maxlen])
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Route List (places in road order) -------------------------------

    def get_routes(self) -> dict:
        saved = json.loads(db.get_setting("routes", "") or "{}")
        return {"routes": saved.get("routes", []), "links": saved.get("links", {}),
                "pins": saved.get("pins", {}), "places": saved.get("places", [])}

    def save_routes(self, data: dict) -> dict:
        """Replace all saved routes. routes = lists of place names in road
        order; links = {address: place} corrections made by the user;
        pins = {place: [lat, lng]}; places = names that are on no route."""
        def text(v, limit):
            return isinstance(v, str) and 0 < len(v.strip()) <= limit

        routes = data.get("routes") if isinstance(data, dict) else None
        links = data.get("links") if isinstance(data, dict) else None
        pins = data.get("pins") if isinstance(data, dict) else None
        places = data.get("places") if isinstance(data, dict) else None
        if not all((isinstance(routes, list), isinstance(links, dict),
                    isinstance(pins, dict), isinstance(places, list))):
            return {"success": False, "error": "Invalid route."}
        for r in routes:
            if not isinstance(r, list) or len(r) < 2:
                return {"success": False, "error": "A route needs at least two places."}
            if not all(text(p, 200) for p in r):
                return {"success": False, "error": "A place name is empty or too long."}
        if not all(text(p, 200) for p in places):
            return {"success": False, "error": "A place name is empty or too long."}
        if not all(text(k, 1000) and text(v, 200) for k, v in links.items()):
            return {"success": False, "error": "Invalid address link."}
        for k, v in pins.items():
            if not (text(k, 200) and isinstance(v, list) and len(v) == 2
                    and all(type(n) in (int, float) for n in v)
                    and -90 <= v[0] <= 90 and -180 <= v[1] <= 180):
                return {"success": False, "error": "Invalid map location."}
        try:
            db.set_setting("routes", json.dumps(
                {"routes": routes, "links": links, "pins": pins, "places": places},
                ensure_ascii=False))
            return {"success": True}
        except sqlite3.Error as e:
            return {"success": False, "error": str(e)}

    def load_villages_file(self) -> bool:
        """Import the user's villages.json, so nobody has to use "Import
        villages" by hand. It is looked for beside finance.db, then in
        %LOCALAPPDATA%\\FinanceTracker, so a freshly downloaded version finds it
        too (it holds borrowers' addresses, so it is never in the download).
        It only adds: what is already set up stays.
        Each version of the file is loaded once per database, so a place the
        user removes later does not come back. True if something was loaded."""
        local = os.environ.get("LOCALAPPDATA")
        spots = [Path(db.DB_PATH).with_name("villages.json")]
        if local:
            spots.append(Path(local) / "FinanceTracker" / "villages.json")
        path = next((p for p in spots if p.is_file()), None)
        if path is None:
            return False
        raw = path.read_bytes()
        stamp = hashlib.sha256(raw).hexdigest()
        if db.get_setting("villages_file", "") == stamp:
            return False
        new = json.loads(raw.decode("utf-8-sig"))
        old = self.get_routes()
        have = {_place_key(p) for r in old["routes"] + [old["places"]] for p in r}
        known = [[_place_key(p) for p in r] for r in old["routes"]]
        result = self.save_routes({
            "routes": old["routes"] + [r for r in new["routes"]
                                       if [_place_key(p) for p in r] not in known],
            "links": {**new["links"], **old["links"]},
            "pins": {**new["pins"], **old["pins"]},
            "places": old["places"] + [p for p in new["places"] if _place_key(p) not in have],
        })
        if not result["success"]:
            raise ValueError("villages.json: " + result["error"])
        db.set_setting("villages_file", stamp)
        return True

    _find_lock = threading.Lock()
    _find_cache: dict = {}

    def find_place(self, query: str, near: list | None = None) -> dict:
        """Look up one place name on OpenStreetMap (Nominatim) when the user
        presses Search. Sends only that text and a rough area. Its usage policy
        (https://operations.osmfoundation.org/policies/nominatim/) allows at
        most 1 request a second and no bulk or as-you-type lookups, so do not
        call this in a loop over addresses."""
        q = str(query or "").strip()[:200]
        if not q:
            return {"success": False, "error": "Type a place name."}
        params = {"q": q, "format": "jsonv2", "limit": 5, "countrycodes": "in"}
        if near:
            lat, lng = round(float(near[0]), 1), round(float(near[1]), 1)
            params["viewbox"] = f"{lng - 1.5},{lat + 1.5},{lng + 1.5},{lat - 1.5}"
        # Towns and villages first: a plain search for "Kolar" returns the middle
        # of Kolar district, far from the town. Anything else only if none match.
        with self._find_lock:
            for extra in ({"featureType": "city"}, {}):
                url = ("https://nominatim.openstreetmap.org/search?"
                       + urllib.parse.urlencode({**params, **extra}))
                if url not in self._find_cache:
                    try:
                        req = urllib.request.Request(url, headers={"User-Agent": "FinanceTracker/1.43"})
                        with urllib.request.urlopen(req, timeout=10) as res:
                            found = json.load(res)
                        self._find_cache[url] = [
                            {"name": x.get("name") or q, "full": x.get("display_name", ""),
                             "lat": float(x["lat"]), "lng": float(x["lon"])} for x in found]
                    except (OSError, ValueError, KeyError):
                        return {"success": False,
                                "error": "Place search is not available. Check the internet, or click the spot on the map."}
                    finally:
                        time.sleep(1)
                if self._find_cache[url]:
                    break
            return {"success": True, "results": self._find_cache[url]}

    # ---- Auto-backup to a cloud-synced folder ----------------------------

    def detect_sync_folders(self) -> dict:
        """Find likely OneDrive / Google Drive folders so the user can pick one
        with a click instead of typing a path.

        Google Drive for Desktop only mounts its drive once the app is running,
        so on a fresh boot the folder can be missing until Google Drive starts.
        We also report whether Google Drive is installed-but-not-mounted so the
        UI can prompt the user to start it and re-scan."""
        home = os.path.expanduser("~")
        found, seen = [], set()

        def add(label, path):
            if path and os.path.isdir(path) and path.lower() not in seen:
                seen.add(path.lower())
                found.append({"label": label, "path": path})

        # OneDrive — personal, plus any "OneDrive - <Company>" business folders.
        add("OneDrive", os.path.join(home, "OneDrive"))
        try:
            for name in os.listdir(home):
                if name.lower().startswith("onedrive -"):
                    add(name, os.path.join(home, name))
        except OSError:
            pass

        # Google Drive — stream mode mounts a virtual drive (default G:, but it
        # can be any free letter); mirror mode puts a "My Drive" folder under the
        # profile; old Backup & Sync used "~/Google Drive".
        add("Google Drive", os.path.join(home, "Google Drive"))
        add("Google Drive", os.path.join(home, "My Drive"))
        for letter in "DEFGHIJKLMNOPQRSTUVWXYZ":
            add(f"Google Drive ({letter}:)", f"{letter}:\\My Drive")

        gdrive_mounted = any(f["label"].startswith("Google Drive") for f in found)
        # Drive for Desktop creates this per-user folder once it has been set up,
        # even when its drive isn't mounted right now — a reliable "installed" cue.
        gdrive_installed = os.path.isdir(
            os.path.join(os.environ.get("LOCALAPPDATA", ""), "Google", "DriveFS")
        )

        return {
            "folders": found,
            "home": home,
            "gdrive_installed": gdrive_installed,
            "gdrive_mounted": gdrive_mounted,
        }

    def run_autobackup_now(self) -> dict:
        st = autobackup.backup_now()
        if st.get("ok"):
            return {"success": True, "path": st.get("path", "")}
        return {"success": False, "error": st.get("error", "unknown")}

    def backup_to_folder(self, folder: str) -> dict:
        """Manual one-off backup to a folder, without changing saved settings."""
        st = autobackup.backup_to(folder or "")
        if st.get("ok"):
            return {"success": True, "path": st.get("path", "")}
        return {"success": False, "error": st.get("error", "unknown")}

    def autobackup_status(self) -> dict:
        return autobackup.status()

    def backup_health(self) -> dict:
        """Asked by every screen: can the automatic backup reach its folder?"""
        return autobackup.health()

    # ---- Backup (safe hot copy of the whole database) --------------------

    def backup_db(self) -> dict:
        """Write a consistent copy of finance.db to the Downloads folder using
        SQLite's online backup API (safe even while the app is running)."""
        from datetime import datetime as _dt
        try:
            stamp = _dt.now().strftime("%Y%m%d_%H%M%S")
            downloads = Path(os.path.expanduser("~")) / "Downloads"
            downloads.mkdir(parents=True, exist_ok=True)
            dest = str(downloads / f"finance_backup_{stamp}.db")
            src = db.connect()
            try:
                dst = sqlite3.connect(dest)
                try:
                    with dst:
                        src.backup(dst)
                finally:
                    dst.close()
            finally:
                src.close()
            try:
                db.set_setting("last_backup_at", _dt.now().strftime("%Y-%m-%d %H:%M"))
            except Exception:
                pass
            return {"success": True, "path": dest}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Bulk fetch for PDF export ---------------------------------------

    def get_borrowers_full(self, ids: list) -> dict:
        """Return borrower + summary + payments + penalties + seizings for
        each requested ID. Used by the PDF export so the browser doesn't have
        to make N round trips to build the print document."""
        try:
            wanted = [int(i) for i in ids]
            result = []
            for bid in wanted:
                b = db.get_borrower(bid)
                if not b:
                    continue
                s = models.compute_summary(b)
                result.append({
                    "borrower": _row(b),
                    "summary": _summary(s),
                    "payments": [_row(p) for p in db.list_payments(bid)],
                    "penalties": [_row(p) for p in db.list_penalties(bid)],
                    "seizings": [_row(p) for p in db.list_seizings(bid)],
                    "photo": db.get_photo(bid),
                    "guarantor_photo": db.get_guarantor_photo(bid),
                    "settle": None if s.closed else models.settle_today_amount(s),
                })
            return {"success": True, "data": result}
        except Exception as e:
            return {"success": False, "error": str(e)}

    # ---- Due soon --------------------------------------------------------

    def get_due_soon(self, days: int = 7) -> list:
        items = models.due_soon(days=days)
        return [
            {**_summary(item["summary"]),
             "next_due_date": item["next_due_date"],
             "days_until": item["days_until"]}
            for item in items
        ]

    # ---- Payment schedule ------------------------------------------------

    def get_payment_schedule(self, borrower_id: int) -> list:
        b = db.get_borrower(borrower_id)
        if not b:
            return []
        return models.payment_schedule(b)

    # ---- Portfolio summary -----------------------------------------------

    def get_portfolio_summary(self) -> dict:
        rows = db.list_borrowers(include_closed=True)
        total_loans = len(rows)
        # v1.38: count from the loan summaries, so a fully-paid loan (closed
        # automatically) is not reported as "active / still owes you". The DB
        # `closed` flag alone is only set when a loan is closed by hand.
        summaries = models.all_summaries()
        active = sum(1 for s in summaries if not s.closed)

        total_principal = sum(float(r["loan_amount"]) for r in rows)
        total_payable = sum(
            float(r["loan_amount"]) *
            (1 + (float(r["interest_rate"]) * float(r["period_months"]) / 12.0) / 100.0)
            for r in rows
        )

        with db.connect() as conn:
            total_collected = float(
                conn.execute("SELECT COALESCE(SUM(amount),0) FROM payments").fetchone()[0]
            )
            total_penalties = float(
                conn.execute("SELECT COALESCE(SUM(amount),0) FROM penalties").fetchone()[0]
            )
            total_seizings = float(
                conn.execute("SELECT COALESCE(SUM(amount),0) FROM seizings").fetchone()[0]
            )

        overdue_count = sum(1 for s in summaries if s.is_overdue)
        total_overdue_amt = sum(s.overdue_amount for s in summaries if s.is_overdue)

        # ── Time-based analytics ─────────────────────────────────────
        # Flat interest is baked into total_payable. We split every collected
        # rupee into interest vs principal using each loan's own ratio
        # (interest / payable), so "interest earned" tracks real collections.
        today = date.today()
        this_ym = today.strftime("%Y-%m")
        ratio = _loan_interest_ratios(summaries)
        pay_rows = db.payment_rows_for_analytics()

        # 6-month trend for the chart.
        months = _recent_months(today, 6)
        month_collected = {k: 0.0 for k in months}
        month_interest = {k: 0.0 for k in months}
        for r in pay_rows:
            ym = (r["d"] or "")[:7]
            if ym in month_collected:
                amt = float(r["amount"])
                month_collected[ym] += amt
                month_interest[ym] += amt * ratio.get(r["bid"], 0.0)

        # Per-showroom all-time aggregates from the loan summaries.
        sh_acc: dict[str, dict] = {}
        for s in summaries:
            sh = (s.showroom or "").strip() or "(No showroom)"
            a = sh_acc.setdefault(sh, {"showroom": sh, "loans": 0, "principal": 0.0,
                                       "collected": 0.0, "outstanding": 0.0})
            a["loans"] += 1
            a["principal"] += s.loan_amount
            a["collected"] += s.total_paid
            if not s.closed:               # a loan closed early owes nothing more
                a["outstanding"] += s.remaining
        by_showroom = sorted(sh_acc.values(), key=lambda x: -x["collected"])

        total_interest_expected = max(0.0, total_payable - total_principal)
        total_interest_earned = sum(
            s.total_paid * ratio.get(s.borrower_id, 0.0) for s in summaries
        )

        # ── Book-level analytics for the Portfolio page ──────────────
        # All derived from the `summaries` already loaded above — no extra
        # DB round-trips.

        # Loan-health composition (counts + still-owed per status).
        status_breakdown = {
            "overdue": {"label": "Overdue", "count": 0, "outstanding": 0.0},
            "on_time": {"label": "On time", "count": 0, "outstanding": 0.0},
            "advance": {"label": "Advance", "count": 0, "outstanding": 0.0},
            "closed":  {"label": "Closed",  "count": 0, "outstanding": 0.0},
        }
        for s in summaries:
            if s.closed:
                status_breakdown["closed"]["count"] += 1
            elif s.is_overdue:
                status_breakdown["overdue"]["count"] += 1
                status_breakdown["overdue"]["outstanding"] += s.remaining
            elif s.is_advance:
                status_breakdown["advance"]["count"] += 1
                status_breakdown["advance"]["outstanding"] += s.remaining
            else:
                status_breakdown["on_time"]["count"] += 1
                status_breakdown["on_time"]["outstanding"] += s.remaining

        # Cash-flow forecast — the next unpaid installment for each on-track loan.
        upcoming = []
        for s in summaries:
            if s.closed or s.is_overdue:
                continue
            next_no = s.expected_installments + 1
            if next_no > s.period_months:
                continue
            next_due = models._add_months(s.loan_date, next_no)
            days_until = (next_due - today).days
            if days_until < 0:
                continue
            upcoming.append({
                "borrower_id": s.borrower_id,
                "name": s.name,
                "phone": s.phone,
                "due_date": models.fmt_date(next_due),
                "days_until": days_until,
                "amount": s.installment_amount,
            })
        upcoming.sort(key=lambda x: x["days_until"])
        upcoming_block = {
            "due_7": sum(u["amount"] for u in upcoming if u["days_until"] <= 7),
            "due_7_count": sum(1 for u in upcoming if u["days_until"] <= 7),
            "due_30": sum(u["amount"] for u in upcoming if u["days_until"] <= 30),
            "due_30_count": sum(1 for u in upcoming if u["days_until"] <= 30),
            "list": upcoming[:8],
        }

        # Averages / KPIs across the whole book.
        avg_loan = (total_principal / total_loans) if total_loans else 0.0
        avg_rate = (sum(float(r["interest_rate"]) for r in rows) / total_loans) if total_loans else 0.0
        avg_period = (sum(float(r["period_months"]) for r in rows) / total_loans) if total_loans else 0.0
        biggest_loan = max((float(r["loan_amount"]) for r in rows), default=0.0)

        # ── "Settle everything today" (early full closure) ───────────
        # On an early payoff we only charge interest EARNED UP TO TODAY, by exact
        # days: each loan's flat interest is prorated by (days elapsed / loan's
        # total days). Future-term interest is dropped. The per-loan settle amount
        # is principal + interest-so-far; what's still owed today is that minus
        # what they've already paid (never negative). "Grand total" = money
        # already collected + what everyone would pay to close today.
        # v1.38: only RUNNING loans can still pay — a closed loan (e.g. settled
        # with a discount) owes nothing more, so it is left out of "still to
        # collect". Likewise "full term" = money already collected + every
        # running loan's remaining balance (an over-payment is money in hand,
        # not a reduction of someone else's dues). With no closed-with-balance
        # or over-paid loans these equal the old figures exactly.
        active_s = [s for s in summaries if not s.closed]
        clear_today_still = sum(models.settle_today_amount(s, today)["still"] for s in active_s)
        clear_today_total = total_collected + clear_today_still
        active_outstanding = sum(s.remaining for s in active_s)
        full_term_total = total_collected + active_outstanding
        # Extra interest you'd earn by letting every loan run to its full term.
        clear_future_interest = max(0.0, full_term_total - clear_today_total)

        # Months the user can pick in the selector — every month that has a
        # payment, plus the current month (so it is always selectable), newest
        # first.
        available = db.distinct_payment_months()
        if this_ym not in available:
            available = [this_ym] + available

        return {
            "total_loans": total_loans,
            "active_loans": active,
            "closed_loans": total_loans - active,
            "total_principal": total_principal,
            "total_payable": total_payable,
            "total_collected": total_collected,
            # Balance still to come from RUNNING loans (sum of each one's
            # remaining). Was payable − collected over every loan, which let a
            # closed loan's unpaid balance or an over-payment skew it.
            "total_outstanding": active_outstanding,
            "full_term_total": full_term_total,
            "total_penalties": total_penalties,
            "total_seizings": total_seizings,
            "overdue_count": overdue_count,
            "total_overdue_amount": total_overdue_amt,
            "total_interest_expected": total_interest_expected,
            "total_interest_earned": total_interest_earned,
            "status_breakdown": status_breakdown,
            "upcoming": upcoming_block,
            "avg_loan": avg_loan,
            "avg_rate": avg_rate,
            "avg_period": avg_period,
            "biggest_loan": biggest_loan,
            "clear_today_still": clear_today_still,
            "clear_today_total": clear_today_total,
            "clear_future_interest": clear_future_interest,
            "this_month": _month_breakdown(this_ym, ratio, pay_rows),
            "available_months": [{"month": m, "label": _month_label(m)} for m in available],
            "monthly": [
                {"month": k, "label": _month_label(k),
                 "collected": month_collected[k], "interest": month_interest[k]}
                for k in months
            ],
            "by_showroom": by_showroom,
        }

    def get_month_summary(self, ym: str) -> dict:
        """Earnings breakdown for a single 'YYYY-MM' — drives the Portfolio
        month selector. Same shape as get_portfolio_summary()['this_month']."""
        ym = (ym or "")[:7]
        summaries = models.all_summaries()
        ratio = _loan_interest_ratios(summaries)
        return _month_breakdown(ym, ratio, db.payment_rows_for_analytics())

    # ---- CSV Export ------------------------------------------------------

    def export_csv(self) -> dict:
        # Timestamp suffix so two exports on the same day do not overwrite.
        from datetime import datetime as _dt
        stamp = _dt.now().strftime("%Y%m%d_%H%M%S")
        downloads = Path(os.path.expanduser("~")) / "Downloads"
        downloads.mkdir(parents=True, exist_ok=True)
        path = str(downloads / f"overdue_{stamp}.csv")
        try:
            summaries = models.all_summaries()
            overdue = [s for s in summaries if s.is_overdue]
            seiz_sums = db.all_seizing_sums()
            with open(path, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.writer(f)
                w.writerow([
                    "Name", "Phone", "Alt Phone", "Vehicle No", "Loan Date",
                    "Days Overdue", "Overdue Amount (Rs)",
                    "Remaining (Rs)", "Seizing Money Total (Rs)", "Last Payment",
                    "Address", "Guarantor", "Guarantor Phone", "Guarantor Alt Phone",
                ])
                for s in overdue:
                    b = db.get_borrower(s.borrower_id)
                    w.writerow([
                        _csv_safe(s.name), _csv_safe(s.phone), _csv_safe(b["phone2"] or ""),
                        _csv_safe(s.vehicle_no),
                        s.loan_date.strftime("%d-%m-%y"),
                        s.days_overdue, int(round(s.overdue_amount)),
                        int(round(s.remaining)),
                        int(round(seiz_sums.get(s.borrower_id, 0.0))),
                        s.last_payment_date or "",
                        _csv_safe(b["address"] or ""), _csv_safe(b["guarantor_name"] or ""),
                        _csv_safe(b["guarantor_phone"] or ""),
                        _csv_safe(b["guarantor_phone2"] or ""),
                    ])
            return {"success": True, "path": path, "count": len(overdue)}
        except OSError as e:
            return {"success": False, "error": str(e)}
