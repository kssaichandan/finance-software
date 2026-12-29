"""Domain logic: overdue calculation, loan summaries."""
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime
import db


DATE_FMT = "%Y-%m-%d"


def parse_date(s: str) -> date:
    return datetime.strptime(s, DATE_FMT).date()


def fmt_date(d: date) -> str:
    return d.strftime(DATE_FMT)


def months_elapsed(loan_date: date, today: date) -> int:
    """Whole months elapsed using same day-of-month rule.

    Example: loan 2024-11-20, today 2025-02-19 -> 2 (the 20th hasn't hit in Feb yet).
    today 2025-02-20 -> 3.
    """
    if today < loan_date:
        return 0
    months = (today.year - loan_date.year) * 12 + (today.month - loan_date.month)
    if today.day < loan_date.day:
        months -= 1
    return max(0, months)


@dataclass
class LoanSummary:
    borrower_id: int
    name: str
    phone: str
    vehicle_no: str
    father_name: str
    guarantor_name: str
    address: str
    showroom: str
    vehicle_type: str
    loan_date: date
    loan_amount: float
    interest_rate: float
    period_months: int
    installment_amount: float
    total_payable: float
    total_paid: float
    total_penalties: float
    total_seizings: float
    remaining: float
    expected_paid_by_today: float
    overdue_amount: float
    days_overdue: int
    months_elapsed: int
    expected_installments: int
    last_payment_date: str | None
    closed: bool
    book_ref: str
    receipts: list
    # ── Schedule facts (1.37 Extended) — derived from the SAME due-date schedule as
    # the overdue figures above; they never change any existing number.
    last_due_date: date | None = None      # date of the final installment
    next_due_date: date | None = None      # first installment not yet due (running loans)
    days_until_next: int | None = None
    due_today: bool = False                # an installment falls due exactly today
    due_today_paid: bool = False           # ...and it is already covered by payments
    first_missed_due: date | None = None   # due date of the first unpaid installment
    days_since_missed: int = 0             # today - first_missed_due (0 if none)
    penalty_state: str = ""                # "due" (past end, balance left) | "late" (cleared after end) | ""
    # ── Extra identity fields (1.37 Extended) — so search can find a borrower
    # by key / engine / chassis / serial number or any of their phone numbers.
    phone2: str = ""
    guarantor_phone: str = ""
    guarantor_phone2: str = ""
    key_no: str = ""
    engine_no: str = ""
    chassis_no: str = ""
    serial_no: str = ""

    @property
    def is_overdue(self) -> bool:
        return not self.closed and self.overdue_amount > 0.01

    @property
    def is_advance(self) -> bool:
        return not self.closed and self.overdue_amount < -0.01

    @property
    def status_label(self) -> str:
        if self.closed:
            return "Closed"
        if self.is_overdue:
            return "Overdue"
        if self.is_advance:
            return "Advance"
        return "On time"


def compute_summary(borrower_row, today: date | None = None,
                    pay_sums: dict | None = None,
                    pen_sums: dict | None = None,
                    last_pays: dict | None = None,
                    seiz_sums: dict | None = None,
                    receipts: dict | None = None) -> LoanSummary:
    """Compute a loan summary. If pay_sums/pen_sums/last_pays/seiz_sums dicts
    are passed, use them instead of per-borrower DB queries — used by
    all_summaries() to avoid an N+1 pattern across many borrowers."""
    if today is None:
        today = date.today()

    b = borrower_row
    # Resilient against a malformed stored date (e.g. a legacy "2026-02-31"):
    # one bad row must never crash the whole borrowers list. Degrade to today
    # (so nothing shows overdue) — the row stays visible and editable so the
    # user can correct it.
    try:
        loan_date = parse_date(b["loan_date"])
    except (ValueError, TypeError):
        loan_date = today
    loan_amount = float(b["loan_amount"])
    interest_rate = float(b["interest_rate"])
    period = int(b["period_months"])
    installment = float(b["installment_amount"])

    # Annual rate prorated over loan months:
    # total payable = principal × (1 + (rate × months/12) / 100)
    effective_rate = interest_rate * (period / 12.0)
    total_payable = loan_amount + (loan_amount * effective_rate / 100.0)

    bid = b["id"]
    total_paid = pay_sums[bid] if pay_sums is not None and bid in pay_sums else (
        0.0 if pay_sums is not None else db.sum_payments(bid))
    total_penalties = pen_sums[bid] if pen_sums is not None and bid in pen_sums else (
        0.0 if pen_sums is not None else db.sum_penalties(bid))
    total_seizings = seiz_sums[bid] if seiz_sums is not None and bid in seiz_sums else (
        0.0 if seiz_sums is not None else db.sum_seizings(bid))
    remaining = max(0.0, total_payable - total_paid)

    elapsed = months_elapsed(loan_date, today)
    # Expected installments = number of installment due-dates (same day-of-month,
    # clamped to month end) that have arrived by today. This uses the SAME
    # schedule as payment_schedule() and the days-overdue loop below, so the
    # overdue figure, the schedule view, and days_overdue never disagree — even
    # for loans dated on the 29th/30th/31st.
    expected_installments = _installments_due_by(loan_date, period, today)
    expected_paid_by_today = min(expected_installments * installment, total_payable)
    overdue_amount = expected_paid_by_today - total_paid

    # Days overdue counted from the due date of the first unpaid installment
    days_overdue = 0
    if overdue_amount > 0.01 and expected_installments > 0:
        for i in range(1, expected_installments + 1):
            if total_paid < i * installment - 0.01:
                first_missed = _add_months(loan_date, i)
                days_overdue = max(0, (today - first_missed).days)
                break

    # Auto-close when the balance is settled. The EMI is a whole-rupee figure,
    # so all EMIs together can come to a few rupees less than the total; that
    # exact gap (at most half a rupee per EMI) is rounding, not money owed. A
    # bigger gap means the user typed a lower EMI: that balance is real. A loan
    # the user deliberately re-opened is never auto-closed again.
    rounding_gap = total_payable - installment * period
    rounding_tol = max(2.0, rounding_gap + 0.01) if rounding_gap <= period * 0.5 + 0.01 else 2.0
    try:
        reopened = bool(b["reopened"])
    except (IndexError, KeyError):
        reopened = False
    auto_paid = total_paid >= total_payable - rounding_tol
    closed = bool(b["closed"]) or (auto_paid and not reopened)
    if auto_paid and closed:
        remaining = 0.0

    # ── Schedule facts (read-only extras; see LoanSummary) ─────────────
    last_due = _add_months(loan_date, period) if period > 0 else loan_date
    next_due = None
    days_until_next = None
    if not closed and expected_installments + 1 <= period:
        next_due = _add_months(loan_date, expected_installments + 1)
        days_until_next = (next_due - today).days
    due_today = (not closed and expected_installments >= 1
                 and _add_months(loan_date, expected_installments) == today)
    due_today_paid = due_today and total_paid >= expected_installments * installment - 0.01
    first_missed = None
    days_since_missed = 0
    if overdue_amount > 0.01 and expected_installments > 0:
        for i in range(1, expected_installments + 1):
            if total_paid < i * installment - 0.01:
                first_missed = _add_months(loan_date, i)
                days_since_missed = max(0, (today - first_missed).days)
                break
    last_pay = (last_pays.get(bid) if last_pays is not None
                else db.last_payment_date(bid))
    # Same rule as the PENALTY DUE / PAID LATE badge in the borrower screen.
    penalty_state = ""
    if not closed and remaining > 0.01 and today > last_due:
        penalty_state = "due"
    elif last_pay and last_pay > fmt_date(last_due):
        penalty_state = "late"

    return LoanSummary(
        borrower_id=b["id"],
        name=b["name"] or "",
        phone=b["phone"] or "",
        vehicle_no=b["vehicle_no"] or "",
        father_name=b["father_name"] or "",
        guarantor_name=b["guarantor_name"] or "",
        address=b["address"] or "",
        showroom=b["showroom"] or "",
        vehicle_type=b["vehicle_type"] or "",
        loan_date=loan_date,
        loan_amount=loan_amount,
        interest_rate=interest_rate,
        period_months=period,
        installment_amount=installment,
        total_payable=total_payable,
        total_paid=total_paid,
        total_penalties=total_penalties,
        total_seizings=total_seizings,
        remaining=remaining,
        expected_paid_by_today=expected_paid_by_today,
        overdue_amount=overdue_amount,
        days_overdue=days_overdue,
        months_elapsed=elapsed,
        expected_installments=expected_installments,
        last_payment_date=last_pay,
        closed=closed,
        book_ref=b["book_ref"] or "",
        receipts=(receipts.get(bid, []) if receipts is not None else []),
        last_due_date=last_due,
        next_due_date=next_due,
        days_until_next=days_until_next,
        due_today=due_today,
        due_today_paid=due_today_paid,
        first_missed_due=first_missed,
        days_since_missed=days_since_missed,
        penalty_state=penalty_state,
        phone2=_col(b, "phone2"),
        guarantor_phone=_col(b, "guarantor_phone"),
        guarantor_phone2=_col(b, "guarantor_phone2"),
        key_no=_col(b, "key_no"),
        engine_no=_col(b, "engine_no"),
        chassis_no=_col(b, "chassis_no"),
        serial_no=_col(b, "serial_no"),
    )


def _col(row, key: str) -> str:
    """Text column value or '' (missing column on a very old DB, or NULL)."""
    try:
        v = row[key]
    except (IndexError, KeyError):
        return ""
    return str(v) if v is not None else ""


def settle_today_amount(s: "LoanSummary", today: date | None = None) -> dict:
    """Early full-closure figure for one loan — the SAME formula the Portfolio
    "If everyone pays off TODAY" card has always used: principal + the loan's
    flat interest prorated by exact days elapsed / total loan days, minus what
    is already paid (never negative)."""
    if today is None:
        today = date.today()
    full_interest = max(0.0, s.total_payable - s.loan_amount)
    end = _add_months(s.loan_date, s.period_months)
    total_days = (end - s.loan_date).days
    elapsed = (today - s.loan_date).days
    frac = 1.0 if total_days <= 0 else min(1.0, max(0.0, elapsed / total_days))
    settle_total = s.loan_amount + full_interest * frac
    return {
        "settle_total": settle_total,
        "interest_so_far": full_interest * frac,
        "still": max(0.0, settle_total - s.total_paid),
    }


def _add_months(d: date, n: int) -> date:
    """Add n months, keeping the same day-of-month (clamping to month end)."""
    month = d.month - 1 + n
    year = d.year + month // 12
    month = month % 12 + 1
    day = min(d.day, monthrange(year, month)[1])
    return date(year, month, day)


def _installments_due_by(loan_date: date, period: int, today: date) -> int:
    """Count installments whose due date (same day-of-month, clamped to month
    end) is on or before `today`. Due dates are monotonic, so we can stop at the
    first one still in the future. Shared by compute_summary and the overdue
    logic so every screen agrees on how many installments are due."""
    n = 0
    for i in range(1, max(0, period) + 1):
        if _add_months(loan_date, i) <= today:
            n += 1
        else:
            break
    return n


def all_summaries(today: date | None = None) -> list[LoanSummary]:
    rows = db.list_borrowers(include_closed=True)
    # Pre-fetch aggregates ONCE for all borrowers (was N+1 before).
    pay_sums = db.all_payment_sums()
    pen_sums = db.all_penalty_sums()
    last_pays = db.all_last_payment_dates()
    seiz_sums = db.all_seizing_sums()
    receipts = db.all_receipts_by_borrower()
    return [compute_summary(r, today, pay_sums, pen_sums, last_pays, seiz_sums, receipts) for r in rows]


def due_soon(days: int = 7, today: date | None = None) -> list[dict]:
    """Return borrowers whose next installment is due within `days` days (not already overdue)."""
    if today is None:
        today = date.today()
    result = []
    # all_summaries() pre-fetches every aggregate in a handful of queries
    # (was one compute_summary + 4 queries per borrower). Same rows, same order.
    for s in all_summaries(today):
        if s.closed or s.is_overdue:
            continue
        next_inst_no = s.expected_installments + 1
        if next_inst_no > s.period_months:
            continue
        next_due = _add_months(s.loan_date, next_inst_no)
        days_until = (next_due - today).days
        if 0 <= days_until <= days:
            result.append({
                "summary": s,
                "next_due_date": fmt_date(next_due),
                "days_until": days_until,
            })
    result.sort(key=lambda x: x["days_until"])
    return result


def payment_schedule(borrower_row, today: date | None = None) -> list[dict]:
    """Full installment schedule — each installment with paid/overdue/upcoming status."""
    if today is None:
        today = date.today()
    try:
        loan_date = parse_date(borrower_row["loan_date"])
    except (ValueError, TypeError):
        loan_date = today
    period = int(borrower_row["period_months"])
    installment = float(borrower_row["installment_amount"])
    total_paid = db.sum_payments(borrower_row["id"])

    schedule = []
    for i in range(1, period + 1):
        due_date = _add_months(loan_date, i)
        expected_cumulative = i * installment
        is_past = due_date <= today
        paid_up = total_paid >= expected_cumulative - 0.01

        if not is_past:
            status = "upcoming"
        elif paid_up:
            status = "paid"
        else:
            status = "overdue"

        schedule.append({
            "no": i,
            "due_date": fmt_date(due_date),
            "amount": installment,
            "expected_cumulative": expected_cumulative,
            "status": status,
            "is_past": is_past,
        })
    return schedule
