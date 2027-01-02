"""Automatic checks of the loan maths and the backup warning.

Run from the app folder:  python -m unittest discover tests
Uses a throwaway database with made-up borrowers; never touches finance.db.
"""
import ntpath
import os
import sys
import tempfile
import unittest
import warnings
from datetime import date
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import autobackup
import db
import models
from api import API


class Base(unittest.TestCase):
    def setUp(self):
        warnings.simplefilter("ignore", ResourceWarning)
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        p = mock.patch.object(db, "DB_PATH", Path(self.tmp.name) / "test.db")
        p.start()
        self.addCleanup(p.stop)
        db.init_db()
        self.api = API()
        autobackup._last_status = {"ok": None, "when": "", "path": "", "error": ""}
        autobackup._dirty.clear()

    def loan(self, **kw):
        d = {"name": "Test", "loan_date": "2026-01-31", "loan_amount": 12000,
             "interest_rate": 24, "period_months": 12, "installment_amount": 1240,
             "showroom": "A"}
        d.update(kw)
        r = self.api.add_borrower(d)
        self.assertTrue(r["success"], r)
        return r["id"]

    def pay(self, bid, amount, day="2026-03-01", receipt=""):
        r = self.api.add_payment({"borrower_id": bid, "payment_date": day,
                                  "amount": amount, "receipt_no": receipt})
        self.assertTrue(r["success"], r)

    def summary(self, bid, today):
        return models.compute_summary(db.get_borrower(bid), today=today)


class LoanMaths(Base):
    def test_payable_is_flat_interest_by_months(self):
        s = self.summary(self.loan(), date(2026, 2, 1))
        self.assertAlmostEqual(s.total_payable, 14880)
        s = self.summary(self.loan(period_months=6, installment_amount=2240), date(2026, 2, 1))
        self.assertAlmostEqual(s.total_payable, 13440)

    def test_zero_interest(self):
        s = self.summary(self.loan(interest_rate=0, installment_amount=1000), date(2026, 2, 1))
        self.assertEqual((s.interest_rate, s.total_payable), (0, 12000))

    def test_due_dates_at_month_end(self):
        bid = self.loan()                        # dated the 31st
        self.assertEqual(self.summary(bid, date(2026, 2, 27)).expected_installments, 0)
        self.assertEqual(self.summary(bid, date(2026, 2, 28)).expected_installments, 1)
        self.assertEqual(self.summary(bid, date(2026, 4, 30)).expected_installments, 3)

    def test_overdue_amount_and_days(self):
        bid = self.loan()
        self.pay(bid, 1240)
        s = self.summary(bid, date(2026, 4, 10))  # due 28 Feb and 31 Mar, one paid
        self.assertEqual((s.overdue_amount, s.days_overdue, s.status_label), (1240, 10, "Overdue"))

    def test_paid_ahead_and_on_time(self):
        bid = self.loan()
        self.pay(bid, 1240)
        self.assertEqual(self.summary(bid, date(2026, 3, 5)).status_label, "On time")
        self.assertEqual(self.summary(bid, date(2026, 2, 5)).status_label, "Advance")

    def test_overdue_never_more_than_the_loan(self):
        s = self.summary(self.loan(), date(2030, 1, 1))
        self.assertEqual(s.overdue_amount, s.total_payable)

    def test_closes_itself_within_rounding_only(self):
        # 10000 at 24% for 13 months = 12600; 13 x 969 = 12597, so Rs 3 is rounding.
        bid = self.loan(loan_amount=10000, period_months=13, installment_amount=969)
        self.pay(bid, 12597)
        s = self.summary(bid, date(2026, 5, 1))
        self.assertEqual((s.closed, s.remaining), (True, 0))
        bid = self.loan()
        self.pay(bid, 14870)
        s = self.summary(bid, date(2026, 5, 1))
        self.assertFalse(s.closed)
        self.assertAlmostEqual(s.remaining, 10)

    def test_reopened_loan_stays_open(self):
        bid = self.loan()
        self.pay(bid, 14880)
        self.assertTrue(self.summary(bid, date(2026, 5, 1)).closed)
        self.api.reopen_loan(bid)
        self.assertFalse(self.summary(bid, date(2026, 5, 1)).closed)

    def test_same_receipt_twice_is_refused(self):
        bid = self.loan()
        self.pay(bid, 100, receipt="R-1")
        r = self.api.add_payment({"borrower_id": bid, "payment_date": "2026-03-02",
                                  "amount": 100, "receipt_no": "R-1"})
        self.assertFalse(r["success"])

    def test_loan_closed_early_is_not_money_owed(self):
        running, closed = self.loan(), self.loan(name="Early")
        self.pay(running, 5000)
        self.pay(closed, 9000)
        self.api.close_loan(closed)
        p = self.api.get_portfolio_summary()
        owed = sum(x["outstanding"] for x in p["by_showroom"])
        self.assertAlmostEqual(owed, 9880)
        self.assertAlmostEqual(owed, p["total_outstanding"])
        self.assertAlmostEqual(owed, self.api.get_dashboard_overview()["money"]["balance"])
        self.assertAlmostEqual(sum(x["collected"] for x in p["by_showroom"]), 14000)


class Backup(Base):
    def turn_on(self, folder):
        db.set_setting("autobackup_dir", folder)
        db.set_setting("autobackup_enabled", "1")

    def test_off_gives_no_warning(self):
        self.assertEqual(autobackup.health(), {"enabled": False})

    def test_windows_google_drive_missing_and_back(self):
        self.turn_on("G:\\My Drive\\FinanceTracker Backups")
        for present, reachable in ((set(), False), ({"G:\\"}, False),
                                   ({"G:\\", "G:\\My Drive"}, True)):
            path = mock.Mock(isdir=lambda p, here=present: p in here, dirname=ntpath.dirname)
            with mock.patch.object(autobackup.os, "path", path):
                h = autobackup.health()
            self.assertEqual((h["cloud"], h["reachable"]), ("Google Drive", reachable))

    def test_missed_backup_is_made_after_restart(self):
        blocker = os.path.join(self.tmp.name, "drive")
        Path(blocker).write_text("")             # a file here: folder cannot be made
        folder = os.path.join(blocker, "My Drive", "Backups")
        self.turn_on(folder)
        self.assertFalse(autobackup.backup_now()["ok"])
        self.assertFalse(autobackup.health()["reachable"])
        autobackup.resume()
        self.assertTrue(autobackup._dirty.is_set())
        os.remove(blocker)
        self.assertTrue(autobackup.backup_now()["ok"])
        self.assertTrue(os.path.exists(os.path.join(folder, "finance-autobackup.db")))
        autobackup._dirty.clear()
        autobackup.resume()
        self.assertFalse(autobackup._dirty.is_set())

    def test_other_folder_does_not_hide_or_raise_the_warning(self):
        good, other = os.path.join(self.tmp.name, "a"), os.path.join(self.tmp.name, "b")
        self.turn_on(good)
        self.assertTrue(autobackup.backup_to(other)["ok"])
        self.assertIsNone(autobackup.status()["ok"])
        self.assertTrue(autobackup.backup_to(good + os.sep)["ok"])
        self.assertTrue(autobackup.status()["ok"])


if __name__ == "__main__":
    unittest.main()
