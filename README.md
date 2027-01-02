# Finance Tracker

A Windows desktop app for tracking vehicle / personal loans you give to borrowers — installment payments, overdue amounts, penalties, and per-borrower history. **No internet required (only the optional map view uses it). All data stays on your computer in a single `finance.db` file.**

---

## How to Download and Install

### Step 1 — Open the Releases page

Click here: **[Latest release](../../releases/latest)**

### Step 2 — Download the zip

Under **"Assets"**, click the `FinanceTracker-vX.YY.zip` (NOT "Source code"). The filename changes with each release — always grab the latest.

### Step 3 — Extract the zip BEFORE running

> ⚠️ Do NOT double-click the `.exe` from inside the zip. Windows previews it from a temp folder and the app crashes with a DLL error. **You must extract first.**

1. Open **Downloads** folder
2. Right-click the zip → **Extract All…**
3. Pick a location, e.g. **Desktop** (Windows creates a folder named after the zip)
4. Click **Extract**

### Step 4 — Run the app

1. Open the extracted folder
2. Double-click **`FinanceTracker.exe`**
3. If Windows shows "Windows protected your PC" — click **More info** → **Run anyway**

### Step 5 — Your data

A fresh empty `finance.db` is created on first run, in the same folder as the `.exe`. **All your borrower data lives in this one file.** Back it up regularly.

---

## Features

- **v1.43.2:** fixed: leaving Settings before it had loaded could bring Settings back over the next screen; the Payment Schedule of a closed loan no longer shows an installment as overdue
- **v1.43.1:** a red message on every screen while Google Drive / OneDrive is not connected, and a backup missed that way is made the next time the app can reach the folder. Fixed: editing a 0% interest loan changed it to 24%; loans closed early were still counted as money owed in *Collections by Showroom* and the PDF village headings. The loan maths has automatic tests (`python -m unittest discover tests`)
- **v1.43 All villages:** Route List can show every village and all its borrowers with no km limit, nearest first or A to Z, in the list, map and PDF. Automatic backup keeps the last 25 daily copies (was 60)
- **v1.42:** two photos for each loan, *Owner* and *Guarantor*, with Copy / Paste buttons and Ctrl + V; both are in every PDF, in a new layout with all details in a fixed order. Route List: **Clear all**, a **Custom…** distance, one set of buttons instead of doubled filters, and one **Print with details** button. The app no longer stops by itself while its window is minimized or in the background
- **v1.41 Around a place:** Route List opens with every borrower within 50 km of Pavagada in all directions, nearest first, with distance and direction. The distance (5 to 100 km, straight line) and the place can be changed. Addresses the app is unsure about are listed under *Check the village*
- **v1.41 Route List:** save the villages on a road once, then pick From and To to see every borrower between them in road order (not paid / 30, 60, 90 days late / no payment this month / all running loans, plus the full Filters panel) and print them, for everyone or only the ticked borrowers. Works offline. A **Map** view (needs internet, free, no key) shows the same places as pins; set each village's location once by search or click. Villages near the line between two places are found automatically, and a prepared `villages.json` placed beside `finance.db` or in `%LOCALAPPDATA%\FinanceTracker` is loaded automatically at start (**Import villages** does the same by hand)
- **v1.41 Photos and QR codes:** add a photo to each borrower (New Loan, Edit, or the borrower screen); it shows in lists and PDFs. PDFs also carry a QR code per village that starts Google Maps directions when scanned
- **v1.40 Search by field:** separate boxes for Name, Phone, Vehicle No, Book No, Key No, Engine No, Chassis No, Serial No, Father, Guarantor and Place (Borrowers page and Record Payment), alongside the all-in-one search
- **v1.39 (1.37 look):** Dashboard tabs — *Today* (original layout + collected today, this month, next 7 days, payments just entered), *Business Overview* (money lent / collected / balance, profit & net earnings, this vs last month, 12-month charts, payment modes, loan health), *Overdue & Risk* (ageing, EMIs behind, biggest dues, period over, ending soon, never paid) and *Showroom & Area*; every box clicks through to its borrowers
- **₹ Record Payment** from any screen, **live sidebar search**, **Collections (day book)** with totals by mode and by day, Excel and Print; one-click filter buttons and totals on Borrowers; backup reminder
- **1.37 Extended:** search by **Key No, Engine No, Chassis No, Serial No**, alternate and guarantor phones (Borrowers search + sidebar search); Dashboard *Due Today* and *Missed — Last 10 Days* fixed; *Use EMI* button in Add Payment; *To Close Loan Today* amount; Excel export of the Borrowers list; duplicate vehicle / engine / chassis warning
- Add borrowers with full loan, vehicle, and guarantor details (incl. alternate phones)
- Record installment payments and overdue (O/D) penalty charges
- **Annual interest prorated by months** (see formula below)
- Dashboard: borrowers due today/tomorrow and recently missed
- Borrowers list with filters: All Active, Overdue (any), **Overdue > 1/2/3 months**, **Overdue > ₹1k/₹5k**, **Custom (set your own thresholds)**, Due in N days, Pick Date
- **Unique Book No / S.No** and **unique payment Receipt No** (when filled)
- Edit / delete individual payments and penalties
- **v1.41 Village list:** all Karnataka villages and the nearby Andhra Pradesh mandals (41,000+) are included with their locations. Type or select them in every address box; no internet needed. PDFs have one block per village. Data © OpenStreetMap contributors and DataMeet Community, ODbL 1.0 (`web/villages-list.json`)
- Autocomplete suggestions for Address, Vehicle Type, Showroom, names
- Auto-close loans once fully paid (with rounding tolerance)
- Export overdue list to CSV (saved into your Downloads folder, timestamped)
- Multi-language Help page: English, हिन्दी, ಕನ್ನಡ, తెలుగు, தமிழ், മലയാളം, मराठी
- Auto-shutdown when you close the window — no ghost processes locking the DB
- Per-session security token blocks unauthorized API calls from other processes/sites
- Number fields are strictly type-only — no buttons, no mouse wheel, no arrow keys (prevents accidental value changes)
- Dates throughout shown as `dd-mm-yy` (e.g. `19-05-26`)

---

## Interest Calculation Formula

Interest is treated as **annual**, prorated by loan months:

| Field | Formula |
|---|---|
| Effective rate | `Interest % × (Period in months ÷ 12)` |
| Total Payable | `Principal × (1 + Effective rate ÷ 100)` |
| Monthly EMI | `Total Payable ÷ Period` |
| Overdue Amount | `(months elapsed × EMI) − Total paid` |
| Days Overdue | Days since the first unpaid EMI was due |

**Example:** ₹70,000 at 24% per year for 6 months
- Effective rate = 24% × (6/12) = 12%
- Total = ₹78,400, EMI = ₹13,067

For 12-month loans the result is identical to flat 24%. For other periods it scales correctly.

Penalties are tracked separately and do not affect the overdue calculation on the loan itself.

---

## If the App Crashes

1. Look for **`error.log`** in the same folder as `FinanceTracker.exe`
2. Open it with Notepad — it shows the exact error
3. Share the contents (or open a GitHub issue with them)

**Common stumbles:**

| Problem | Fix |
|---|---|
| Blue "Windows protected your PC" screen | Click "More info" → "Run anyway" |
| `Failed to load Python DLL` | You opened the exe from INSIDE the zip. Extract the zip first, then run from the extracted folder. |
| Old `finance.db` file is locked when copying | Make sure the app is fully closed. Wait ~20 seconds after closing the window for auto-shutdown to complete. |

---

## Backup Your Data

Your data lives entirely in `finance.db` next to the `.exe`. To back it up:
- Close the app first (wait for auto-shutdown — about 20s after closing the window)
- Copy `finance.db` to a **USB drive**, **OneDrive**, or **Google Drive**

To restore on a new PC: copy your `finance.db` into the folder with a fresh `FinanceTracker.exe`, before launching.

---

## For Developers — Running from Source

**Requirements:** Python 3.10+, Windows. **Zero external dependencies** — uses only the Python standard library.

```powershell
# Run from source
py main.py
```

**Build a standalone .exe:**

```powershell
.\build.bat
```

Output: `dist\FinanceTracker\` — zip that entire folder for distribution. The build script does NOT bundle your local `finance.db` (clean builds only).

---

## Project Structure

```
finance software/
├── main.py          # Entry point: local HTTP server + Edge launcher + auto-shutdown
├── api.py           # JSON API methods called from the frontend
├── db.py            # SQLite schema, queries, and migrations
├── models.py        # Loan summary + interest calculations
├── build.bat        # One-click PyInstaller build
├── requirements.txt # (empty — no external deps)
├── README.md
└── web/
    ├── index.html   # App shell
    ├── style.css    # Styling
    ├── app.js       # All UI logic and state
    ├── route.js     # Route List screen
    ├── routemap.js  # Route List: Map view
    ├── photo.js     # Borrower photos and village QR codes
    ├── vendor/      # MapLibre GL JS 6.23.1 (BSD-3-Clause), qrcode-generator 2.0.4 (MIT)
    └── help.js      # Translated help content (7 languages)
```

`finance.db` is created on first run and excluded from git.
