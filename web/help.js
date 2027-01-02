'use strict';

// Display names of supported help-page languages. Phase 2 ships English only;
// subsequent phases add Hindi, Kannada, Telugu, Tamil, Malayalam, Marathi.
window.HELP_LANGS = {
  en: 'English',
  hi: 'हिन्दी',
  kn: 'ಕನ್ನಡ',
  te: 'తెలుగు',
  ta: 'தமிழ்',
  ml: 'മലയാളം',
  mr: 'मराठी',
};

window.HELP_CONTENT = {
  en: {
    title: 'Help — How Finance Tracker Works',
    subtitle: 'A quick guide to using this app',
    sections: [
      {
        h: 'What this app does',
        body: `<p>This app helps you track loans you give to borrowers. Record each
          person's loan details, the payments they make, and any overdue
          penalties. The Dashboard shows who is due today and who has recently
          missed a payment. The Portfolio page summarises your full lending book.</p>
          <p>All data is saved in <b>finance.db</b> on your computer —
          nothing is sent over the internet.</p>`,
      },
      {
        h: 'Quick workflow',
        body: `<ul>
          <li><b>+ New Loan</b> → fill borrower, vehicle, and loan details → Save</li>
          <li>Open a borrower → <b>+ Add Payment</b> when they pay you</li>
          <li>Open a borrower → <b>⚠ Add Penalty (O/D)</b> for overdue charges</li>
          <li><b>Dashboard</b> shows who is due today / tomorrow and who recently missed</li>
          <li><b>Borrowers</b> list lets you filter by overdue duration or amount</li>
          <li>When the loan is paid off → open borrower → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'How interest is calculated',
        body: `<p>The interest rate is treated as <b>annual</b>, prorated by loan months:</p>
          <ul>
            <li>Effective rate = Interest % × (Months ÷ 12)</li>
            <li>Total Payable = Principal × (1 + Effective rate ÷ 100)</li>
            <li>Monthly EMI = Total Payable ÷ Months</li>
          </ul>
          <p><b>Example:</b> ₹70,000 at 24% per year for 6 months</p>
          <ul>
            <li>Effective rate = 24% × (6 ÷ 12) = 12%</li>
            <li>Total Payable = 70,000 × 1.12 = ₹78,400</li>
            <li>Monthly EMI = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'Loan form fields',
        body: `<ul>
          <li><b>Principal Amount</b> — the money you gave to the borrower</li>
          <li><b>Interest Rate (% per year)</b> — annual rate, default 24</li>
          <li><b>Period (months)</b> — how many months the loan runs for</li>
          <li><b>Loan Date</b> — the day money was given. Each EMI is due on the same day of the following months.</li>
          <li><b>Total Payable</b> — auto-calculated. Principal + total interest.</li>
          <li><b>Monthly Installment (EMI)</b> — auto-calculated. What's due each month. You can override if needed.</li>
          <li><b>Book No / S.No</b> — your physical register reference. Must be unique if filled. Optional.</li>
        </ul>`,
      },
      {
        h: 'Summary fields (in borrower detail)',
        body: `<ul>
          <li><b>Paid So Far</b> — sum of all payments received from this borrower</li>
          <li><b>Remaining</b> — Total Payable minus Paid So Far. What they still owe.</li>
          <li><b>Expected by Today</b> — what they SHOULD have paid by today
            (months elapsed × EMI). Capped at the total payable.</li>
          <li><b>Overdue Amount</b> — Expected by Today minus Paid So Far.
            Positive means they're behind.</li>
          <li><b>Days Overdue</b> — days since the very first missed installment due date</li>
          <li><b>Months Elapsed</b> — whole months since the loan was given,
            using the same day-of-month rule</li>
          <li><b>Penalties Paid</b> — total O/D (overdue) charges, tracked
            separately from the loan itself</li>
          <li><b>Last Payment</b> — date of the most recent payment received</li>
        </ul>`,
      },
      {
        h: 'Status labels',
        body: `<ul>
          <li>🔴 <b>Overdue</b> — borrower has paid less than expected by today</li>
          <li>🟢 <b>On Time</b> — paying on schedule, no money overdue</li>
          <li>🟢 <b>Advance</b> — has paid MORE than expected (ahead of schedule)</li>
          <li>⚪ <b>Closed</b> — loan is fully paid off and marked complete</li>
        </ul>`,
      },
      {
        h: 'Filter options (Borrowers list)',
        body: `<p>Open the <b>🔧 Filters</b> panel above the table. Every section you set is
          combined with <b>AND</b> — a borrower must match <b>all</b> of them (plus the search boxes):</p>
          <ul>
            <li><b>Status</b> — Active + Closed / Active only / Closed only</li>
            <li><b>Standing</b> — Overdue / On time / Advance (paid ahead)</li>
            <li><b>Overdue severity</b> — ≥ 30 / 60 / 90 days behind, or over ₹1,000 / ₹5,000</li>
            <li><b>Due date</b> — due today / tomorrow / in 3 / 7 days, or on a date you pick</li>
            <li><b>Place / Showroom / Vehicle type</b> — pick from values already entered</li>
            <li><b>Loan amount</b> and <b>Loan date</b> ranges</li>
            <li><b>Flags</b> — has penalty / has seizing</li>
            <li><b>Custom conditions</b> — build your own (e.g. <i>Days overdue &gt; 45</i>).
              <b>All</b> custom conditions must match.</li>
          </ul>
          <p>Click a column header (Name, Loan Date, Principal, Overdue, Status) to sort.
          <b>Clear all</b> resets every filter.</p>`,
      },
      {
        h: 'More features',
        body: `<ul>
          <li><b>🔍 Find borrower</b> (sidebar) — jump to anyone by name / phone / vehicle / book no, from any screen.</li>
          <li><b>🧾 Receipt search</b> — the second box on the Borrowers page finds a payment by its receipt number.</li>
          <li><b>Payment mode</b> — tag each payment as Cash, PhonePe, or Scanner.</li>
          <li><b>💬 Remind</b> — opens a ready-made WhatsApp reminder for a due / overdue borrower.</li>
          <li><b>Seizing Money</b> — record repossession / towing / garage costs against a borrower.</li>
          <li><b>🖨 Print</b> — print one borrower's full statement; <b>Export to PDF</b> prints the whole filtered list.</li>
          <li><b>💾 Backup</b> (Settings) — save a full copy of your data to Downloads. Do this often.</li>
          <li><b>🔄 Auto-backup to cloud</b> (Settings) — after every change, a safe copy is written into your OneDrive / Google Drive folder automatically. Set it up once.</li>
          <li><b>🔐 Delete password</b> (Settings) — require a password before any delete.</li>
          <li><b>Text size</b> (Settings) — make everything bigger.</li>
        </ul>`,
      },
      {
        h: 'Portfolio page',
        body: `<p>The <b>Portfolio</b> page summarises your whole lending book:</p>
          <ul>
            <li><b>If every customer clears their dues</b> — already collected + still to receive =
              the grand total you'll have once everyone pays in full (loan money only).</li>
            <li><b>Loan Health</b> — how many loans are On-time / Overdue / Advance / Closed, and how much is still owed in each.</li>
            <li><b>Key Numbers</b> — average loan size, average interest rate, average period, and your biggest single loan.</li>
            <li><b>Money Coming In Soon</b> — a cash-flow forecast of what's expected in the next 7 and 30 days.</li>
            <li><b>Collection trend, interest earned, and per-showroom totals</b> for the months you choose.</li>
          </ul>`,
      },
      {
        h: 'Backup your data',
        body: `<p>All your data lives in <b>one file</b>:
          <code>finance.db</code> next to <code>FinanceTracker.exe</code>.</p>
          <p><b>Easiest:</b> go to <b>Settings → 💾 Back up now</b> — it saves a dated
          copy into your Downloads folder. Then copy that file to USB / Google Drive / OneDrive.</p>
          <p><b>Manual backup:</b> close the app → copy <code>finance.db</code>
          to USB / Google Drive / OneDrive.</p>
          <p><b>To restore on a new computer:</b> place <code>finance.db</code>
          next to a fresh <code>FinanceTracker.exe</code> and run it.</p>`,
      },
      {
        h: 'Auto-backup to cloud (Google Drive / OneDrive)',
        body: `<p>Go to <b>Settings → 🔄 Auto-backup to cloud</b>. Pick your OneDrive or
          Google Drive folder (or click a detected one), then turn it <b>On</b>. From then on,
          a safe copy is written to that folder <b>after every change</b> and your cloud app
          uploads it — no manual copying.</p>
          <ul>
            <li>It keeps <code>finance-autobackup.db</code> (always the latest) plus one dated
              copy per day for the last 25 days, so you can roll back.</li>
            <li><b>You set this up once.</b> The folder choice is saved, so you never redo it.</li>
            <li>If your cloud folder is briefly busy or not mounted yet (e.g. Google Drive hasn't
              started after boot), the app keeps retrying on its own until it succeeds — your
              live data is always safe on your PC meanwhile.</li>
            <li><b>Google Drive not listed?</b> It only appears once Google Drive is running.
              Start Google Drive, then click <b>🔄 Re-scan folders</b>.</li>
          </ul>`,
      },
      {
        h: 'Updating to a new version',
        body: `<p>Your data and <b>all your settings</b> (including the auto-backup folder and
          password) live inside <code>finance.db</code> — not in the program. So upgrading is safe
          as long as you keep that file:</p>
          <ul>
            <li>Close the app (wait ~20 seconds for it to fully shut down).</li>
            <li>Extract the new version, then <b>copy your <code>finance.db</code></b> from the old
              folder into the new one (next to the new <code>FinanceTracker.exe</code>).</li>
            <li>Run the new <code>FinanceTracker.exe</code> — all borrowers, payments and settings are there.</li>
          </ul>
          <p>⚠ <b>Do not delete the old folder before copying <code>finance.db</code> out of it</b> —
          your data file lives inside it.</p>`,
      },
    ],
  },

  hi: {
    title: 'सहायता — Finance Tracker कैसे काम करता है',
    subtitle: 'इस ऐप को इस्तेमाल करने की संक्षिप्त मार्गदर्शिका',
    sections: [
      {
        h: 'यह ऐप क्या करता है',
        body: `<p>यह ऐप आपको उन ऋणों का हिसाब रखने में मदद करता है जो आप ग्राहकों को देते हैं।
          हर व्यक्ति का ऋण विवरण, उनकी किस्तें और बकाया जुर्माना दर्ज करें।
          डैशबोर्ड पर देखें कि आज किसकी किस्त बाकी है और किसने हाल ही में
          किस्त नहीं चुकाई। Portfolio पेज पर आपके पूरे लेन-देन का सार दिखता है।</p>
          <p>आपका सारा डेटा आपके कंप्यूटर पर <b>finance.db</b> फाइल में सुरक्षित रहता है —
          इंटरनेट पर कुछ नहीं भेजा जाता।</p>`,
      },
      {
        h: 'जल्दी इस्तेमाल का तरीका',
        body: `<ul>
          <li><b>+ New Loan</b> → ग्राहक, वाहन और ऋण की जानकारी भरें → Save दबाएँ</li>
          <li>ग्राहक खोलें → जब वे पैसे दें तब <b>+ Add Payment</b> दबाएँ</li>
          <li>ग्राहक खोलें → बकाया चार्ज के लिए <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> आज/कल की किस्त और हाल में मिस्ड दिखाता है</li>
          <li><b>Borrowers</b> सूची में बकाया दिनों या रकम के हिसाब से छानें</li>
          <li>ऋण पूरा चुकता होने पर → ग्राहक खोलें → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'ब्याज की गणना कैसे होती है',
        body: `<p>ब्याज दर <b>सालाना</b> मानी जाती है और ऋण के महीनों के अनुसार बंटती है:</p>
          <ul>
            <li>असरदार दर = ब्याज % × (महीने ÷ 12)</li>
            <li>कुल देय = मूलधन × (1 + असरदार दर ÷ 100)</li>
            <li>मासिक किस्त (EMI) = कुल देय ÷ महीने</li>
          </ul>
          <p><b>उदाहरण:</b> ₹70,000, 24% सालाना, 6 महीने के लिए</p>
          <ul>
            <li>असरदार दर = 24% × (6 ÷ 12) = 12%</li>
            <li>कुल देय = 70,000 × 1.12 = ₹78,400</li>
            <li>मासिक किस्त = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'ऋण फ़ॉर्म के फील्ड',
        body: `<ul>
          <li><b>Principal Amount (मूलधन)</b> — जो रकम आपने ग्राहक को दी</li>
          <li><b>Interest Rate (% per year)</b> — सालाना ब्याज दर, सामान्यत: 24</li>
          <li><b>Period (months)</b> — ऋण कितने महीनों के लिए है</li>
          <li><b>Loan Date</b> — पैसे देने की तारीख। हर किस्त अगले महीनों की उसी तारीख को देय होती है।</li>
          <li><b>Total Payable</b> — स्वत: गणना। मूलधन + पूरा ब्याज।</li>
          <li><b>Monthly Installment (EMI)</b> — स्वत: गणना। हर महीने देय रकम। ज़रूरत हो तो खुद बदल सकते हैं।</li>
          <li><b>Book No / S.No</b> — आपकी रजिस्टर बही का नंबर। भरा तो यह अनोखा होना ज़रूरी है। वैकल्पिक।</li>
        </ul>`,
      },
      {
        h: 'सारांश के फील्ड (ग्राहक विवरण में)',
        body: `<ul>
          <li><b>Paid So Far</b> — इस ग्राहक से मिली सारी किस्तों का योग</li>
          <li><b>Remaining</b> — कुल देय में से चुकाई गई रकम घटाने पर बचा हिसाब</li>
          <li><b>Expected by Today</b> — आज तक जितनी रकम चुकानी चाहिए थी
            (बीते महीने × EMI)। कुल देय से ज़्यादा नहीं होती।</li>
          <li><b>Overdue Amount</b> — Expected by Today में से Paid So Far घटाने पर।
            धनात्मक है तो ग्राहक पिछड़ रहा है।</li>
          <li><b>Days Overdue</b> — पहली मिस्ड किस्त की देय तारीख से कितने दिन हो गए</li>
          <li><b>Months Elapsed</b> — ऋण देने की तारीख से कितने पूरे महीने बीते</li>
          <li><b>Penalties Paid</b> — कुल बकाया जुर्माना (ऋण से अलग रखा जाता है)</li>
          <li><b>Last Payment</b> — आख़िरी किस्त मिलने की तारीख</li>
        </ul>`,
      },
      {
        h: 'स्थिति के लेबल',
        body: `<ul>
          <li>🔴 <b>Overdue (बकाया)</b> — ग्राहक ने आज तक से कम चुकाया है</li>
          <li>🟢 <b>On Time (समय पर)</b> — समय पर चुका रहा है, कुछ बकाया नहीं</li>
          <li>🟢 <b>Advance (अग्रिम)</b> — आज तक से ज़्यादा चुका दिया (आगे चल रहा है)</li>
          <li>⚪ <b>Closed (बंद)</b> — ऋण पूरी तरह चुक गया और बंद कर दिया</li>
        </ul>`,
      },
      {
        h: 'फिल्टर विकल्प (Borrowers सूची में)',
        body: `<ul>
          <li><b>All Active</b> — हर चालू ऋण</li>
          <li><b>Overdue (any)</b> — जो भी बकाया चला रहा है</li>
          <li><b>Overdue &gt; 1 / 2 / 3 महीने</b> — 30 / 60 / 90+ दिनों से पिछड़े</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — बकाया रकम के हिसाब से</li>
          <li><b>Custom</b> — खुद अपनी सीमाएँ डालें। कोई भी एक शर्त पूरी करने वाले दिखते हैं।</li>
          <li><b>Due Today / Tomorrow / 3 / 7 दिन</b> — अगली किस्त उस अवधि में आती है</li>
          <li><b>Pick Date</b> — खास तारीख पर देय ग्राहक दिखाएँ</li>
        </ul>`,
      },
      {
        h: 'अपने डेटा का बैकअप',
        body: `<p>आपका सारा डेटा <b>एक ही फाइल</b> में है:
          <code>FinanceTracker.exe</code> के पास <code>finance.db</code>।</p>
          <p><b>हफ़्ते में एक बार बैकअप:</b> ऐप बंद करें → <code>finance.db</code>
          को USB / Google Drive / OneDrive पर कॉपी करें।</p>
          <p><b>नए कंप्यूटर पर वापस लाना:</b> नई <code>FinanceTracker.exe</code> के पास
          अपनी <code>finance.db</code> रखें और चला दें।</p>`,
      },
    ],
  },

  kn: {
    title: 'ಸಹಾಯ — Finance Tracker ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ',
    subtitle: 'ಈ ಆ್ಯಪ್ ಬಳಸಲು ಸಣ್ಣ ಮಾರ್ಗದರ್ಶಿ',
    sections: [
      {
        h: 'ಈ ಆ್ಯಪ್ ಏನು ಮಾಡುತ್ತದೆ',
        body: `<p>ನೀವು ಗ್ರಾಹಕರಿಗೆ ಕೊಡುವ ಸಾಲಗಳ ಲೆಕ್ಕವನ್ನು ಈ ಆ್ಯಪ್ ಸಹಾಯದಿಂದ
          ಇಡಬಹುದು. ಪ್ರತಿಯೊಬ್ಬ ಗ್ರಾಹಕನ ಸಾಲದ ವಿವರ, ಕಂತುಗಳು ಮತ್ತು
          ಬಾಕಿ ದಂಡಗಳನ್ನು ದಾಖಲಿಸಿ. Dashboard ಇಂದು ಬಾಕಿ ಇರುವವರು
          ಮತ್ತು ಇತ್ತೀಚೆಗೆ ಕಂತು ತಪ್ಪಿಸಿದವರನ್ನು ತೋರಿಸುತ್ತದೆ. Portfolio
          ಪುಟ ನಿಮ್ಮ ಒಟ್ಟು ಸಾಲ ವ್ಯವಹಾರದ ಸಾರಾಂಶ ತೋರಿಸುತ್ತದೆ.</p>
          <p>ನಿಮ್ಮ ಎಲ್ಲಾ ಡೇಟಾ ನಿಮ್ಮ ಗಣಕದಲ್ಲಿ <b>finance.db</b> ಫೈಲ್‌ನಲ್ಲಿ
          ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ — ಇಂಟರ್ನೆಟ್‌ಗೆ ಏನೂ ಕಳುಹಿಸುವುದಿಲ್ಲ.</p>`,
      },
      {
        h: 'ತ್ವರಿತ ಬಳಕೆ ಕ್ರಮ',
        body: `<ul>
          <li><b>+ New Loan</b> → ಗ್ರಾಹಕ, ವಾಹನ, ಸಾಲದ ವಿವರ ತುಂಬಿ → Save ಒತ್ತಿ</li>
          <li>ಗ್ರಾಹಕನನ್ನು ತೆರೆಯಿರಿ → ಅವರು ಪಾವತಿಸಿದಾಗ <b>+ Add Payment</b></li>
          <li>ಗ್ರಾಹಕನನ್ನು ತೆರೆಯಿರಿ → ಬಾಕಿ ದಂಡಕ್ಕಾಗಿ <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> ಇಂದು/ನಾಳೆ ಬಾಕಿ ಮತ್ತು ಇತ್ತೀಚೆಗೆ ತಪ್ಪಿಸಿದವರನ್ನು ತೋರಿಸುತ್ತದೆ</li>
          <li><b>Borrowers</b> ಪಟ್ಟಿಯಲ್ಲಿ ಬಾಕಿ ದಿನಗಳು ಅಥವಾ ಮೊತ್ತದ ಆಧಾರದ ಮೇಲೆ ಫಿಲ್ಟರ್</li>
          <li>ಸಾಲ ಸಂಪೂರ್ಣ ಪಾವತಿಯಾದಾಗ → ಗ್ರಾಹಕ ತೆರೆಯಿರಿ → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'ಬಡ್ಡಿ ಲೆಕ್ಕಾಚಾರ ಹೇಗೆ',
        body: `<p>ಬಡ್ಡಿ ದರವನ್ನು <b>ವಾರ್ಷಿಕ</b> ಎಂದು ಪರಿಗಣಿಸಲಾಗುತ್ತದೆ, ಸಾಲದ
          ತಿಂಗಳುಗಳ ಅನುಪಾತದಲ್ಲಿ ಹಂಚಲಾಗುತ್ತದೆ:</p>
          <ul>
            <li>ಪರಿಣಾಮಕಾರಿ ದರ = ಬಡ್ಡಿ % × (ತಿಂಗಳುಗಳು ÷ 12)</li>
            <li>ಒಟ್ಟು ಪಾವತಿಸಬೇಕಾದದ್ದು = ಮೂಲಧನ × (1 + ಪರಿಣಾಮಕಾರಿ ದರ ÷ 100)</li>
            <li>ಮಾಸಿಕ ಕಂತು (EMI) = ಒಟ್ಟು ಪಾವತಿ ÷ ತಿಂಗಳುಗಳು</li>
          </ul>
          <p><b>ಉದಾಹರಣೆ:</b> ₹70,000, ವಾರ್ಷಿಕ 24%, 6 ತಿಂಗಳುಗಳಿಗೆ</p>
          <ul>
            <li>ಪರಿಣಾಮಕಾರಿ ದರ = 24% × (6 ÷ 12) = 12%</li>
            <li>ಒಟ್ಟು ಪಾವತಿ = 70,000 × 1.12 = ₹78,400</li>
            <li>ಮಾಸಿಕ ಕಂತು = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'ಸಾಲ ಫಾರ್ಮ್‌ನ ಕ್ಷೇತ್ರಗಳು',
        body: `<ul>
          <li><b>Principal Amount (ಮೂಲಧನ)</b> — ಗ್ರಾಹಕನಿಗೆ ಕೊಟ್ಟ ಹಣ</li>
          <li><b>Interest Rate (% per year)</b> — ವಾರ್ಷಿಕ ಬಡ್ಡಿ ದರ, ಸಾಮಾನ್ಯವಾಗಿ 24</li>
          <li><b>Period (months)</b> — ಎಷ್ಟು ತಿಂಗಳ ಸಾಲ</li>
          <li><b>Loan Date</b> — ಹಣ ಕೊಟ್ಟ ದಿನಾಂಕ. ಮುಂದಿನ ತಿಂಗಳುಗಳ ಅದೇ ದಿನಾಂಕದಂದು ಕಂತು ಬರುತ್ತದೆ.</li>
          <li><b>Total Payable</b> — ಸ್ವಯಂ ಲೆಕ್ಕ. ಮೂಲಧನ + ಒಟ್ಟು ಬಡ್ಡಿ.</li>
          <li><b>Monthly Installment (EMI)</b> — ಸ್ವಯಂ ಲೆಕ್ಕ. ಪ್ರತಿ ತಿಂಗಳು ಬರಬೇಕಾದದ್ದು. ಬೇಕಾದರೆ ನೀವೇ ಬದಲಿಸಬಹುದು.</li>
          <li><b>Book No / S.No</b> — ನಿಮ್ಮ ಪುಸ್ತಕ ರಿಜಿಸ್ಟರ್ ಸಂಖ್ಯೆ. ತುಂಬಿದರೆ ಅದು ಅನನ್ಯವಾಗಿರಬೇಕು. ಐಚ್ಛಿಕ.</li>
        </ul>`,
      },
      {
        h: 'ಸಾರಾಂಶ ಕ್ಷೇತ್ರಗಳು (ಗ್ರಾಹಕ ವಿವರದಲ್ಲಿ)',
        body: `<ul>
          <li><b>Paid So Far</b> — ಈ ಗ್ರಾಹಕನಿಂದ ಬಂದ ಎಲ್ಲ ಕಂತುಗಳ ಮೊತ್ತ</li>
          <li><b>Remaining</b> — ಒಟ್ಟು ಪಾವತಿ ಯಿಂದ ಪಾವತಿಯಾದ ಮೊತ್ತ ಕಡಿಮೆ. ಇನ್ನೂ ಎಷ್ಟು ಬಾಕಿ.</li>
          <li><b>Expected by Today</b> — ಇಂದಿನವರೆಗೆ ಎಷ್ಟು ಪಾವತಿಯಾಗಬೇಕಿತ್ತು
            (ಕಳೆದ ತಿಂಗಳುಗಳು × EMI). ಒಟ್ಟು ಪಾವತಿಗಿಂತ ಮೀರುವುದಿಲ್ಲ.</li>
          <li><b>Overdue Amount</b> — Expected by Today ಯಿಂದ Paid So Far ಕಡಿಮೆ.
            ಧನಾತ್ಮಕವಾಗಿದ್ದರೆ ಗ್ರಾಹಕ ಹಿಂದುಳಿದಿದ್ದಾನೆ.</li>
          <li><b>Days Overdue</b> — ಮೊದಲ ತಪ್ಪಿದ ಕಂತಿನ ದಿನಾಂಕದಿಂದ ಎಷ್ಟು ದಿನಗಳಾಗಿವೆ</li>
          <li><b>Months Elapsed</b> — ಸಾಲ ಕೊಟ್ಟ ದಿನದಿಂದ ಎಷ್ಟು ಪೂರ್ಣ ತಿಂಗಳುಗಳಾಗಿವೆ</li>
          <li><b>Penalties Paid</b> — ಒಟ್ಟು ಬಾಕಿ ದಂಡ (ಸಾಲದಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿ ಲೆಕ್ಕ ಇಡಲಾಗುತ್ತದೆ)</li>
          <li><b>Last Payment</b> — ಕೊನೆಯ ಕಂತು ಬಂದ ದಿನಾಂಕ</li>
        </ul>`,
      },
      {
        h: 'ಸ್ಥಿತಿ ಲೇಬಲ್‌ಗಳು',
        body: `<ul>
          <li>🔴 <b>Overdue (ಬಾಕಿ)</b> — ಗ್ರಾಹಕ ನಿರೀಕ್ಷಿತಕ್ಕಿಂತ ಕಡಿಮೆ ಪಾವತಿಸಿದ್ದಾನೆ</li>
          <li>🟢 <b>On Time (ಸಮಯಕ್ಕೆ)</b> — ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಪಾವತಿಸುತ್ತಿದ್ದಾನೆ, ಬಾಕಿ ಇಲ್ಲ</li>
          <li>🟢 <b>Advance (ಮುಂಗಡ)</b> — ನಿರೀಕ್ಷಿತಕ್ಕಿಂತ ಹೆಚ್ಚು ಪಾವತಿಸಿದ್ದಾನೆ (ಮುಂದಿದ್ದಾನೆ)</li>
          <li>⚪ <b>Closed (ಮುಗಿದಿದೆ)</b> — ಸಾಲ ಸಂಪೂರ್ಣ ಪಾವತಿಯಾಗಿ ಮುಚ್ಚಲ್ಪಟ್ಟಿದೆ</li>
        </ul>`,
      },
      {
        h: 'ಫಿಲ್ಟರ್ ಆಯ್ಕೆಗಳು (Borrowers ಪಟ್ಟಿ)',
        body: `<ul>
          <li><b>All Active</b> — ಪ್ರತಿ ಚಾಲನೆಯಲ್ಲಿರುವ ಸಾಲ</li>
          <li><b>Overdue (any)</b> — ಬಾಕಿ ಇರುವ ಯಾರಾದರೂ</li>
          <li><b>Overdue &gt; 1 / 2 / 3 ತಿಂಗಳುಗಳು</b> — 30 / 60 / 90+ ದಿನಗಳಿಂದ ಹಿಂದುಳಿದವರು</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — ಬಾಕಿ ಮೊತ್ತದ ಆಧಾರದ ಮೇಲೆ</li>
          <li><b>Custom</b> — ನಿಮ್ಮದೇ ಮಿತಿಗಳನ್ನು ನೀಡಿ. ಯಾವುದಾದರೂ ಒಂದು ಷರತ್ತು ಪೂರೈಸಿದವರು ತೋರಿಸುತ್ತಾರೆ.</li>
          <li><b>Due Today / Tomorrow / 3 / 7 ದಿನಗಳು</b> — ಆ ಅವಧಿಯಲ್ಲಿ ಮುಂದಿನ ಕಂತು ಬರುತ್ತದೆ</li>
          <li><b>Pick Date</b> — ನಿರ್ದಿಷ್ಟ ದಿನಾಂಕದಂದು ಬಾಕಿ ಇರುವವರನ್ನು ತೋರಿಸಿ</li>
        </ul>`,
      },
      {
        h: 'ನಿಮ್ಮ ಡೇಟಾ ಬ್ಯಾಕಪ್',
        body: `<p>ನಿಮ್ಮ ಎಲ್ಲ ಡೇಟಾ <b>ಒಂದೇ ಫೈಲ್</b>ನಲ್ಲಿದೆ:
          <code>FinanceTracker.exe</code> ಪಕ್ಕದಲ್ಲಿ <code>finance.db</code>.</p>
          <p><b>ವಾರಕ್ಕೊಮ್ಮೆ ಬ್ಯಾಕಪ್:</b> ಆ್ಯಪ್ ಮುಚ್ಚಿ → <code>finance.db</code>
          ಅನ್ನು USB / Google Drive / OneDrive ಗೆ ಕಾಪಿ ಮಾಡಿ.</p>
          <p><b>ಹೊಸ ಗಣಕದಲ್ಲಿ ಮರುಸ್ಥಾಪಿಸಲು:</b> ಹೊಸ <code>FinanceTracker.exe</code> ಪಕ್ಕದಲ್ಲಿ
          ನಿಮ್ಮ <code>finance.db</code> ಇಟ್ಟು ಚಲಾಯಿಸಿ.</p>`,
      },
    ],
  },

  te: {
    title: 'సహాయం — Finance Tracker ఎలా పనిచేస్తుంది',
    subtitle: 'ఈ యాప్ ఉపయోగించడానికి సంక్షిప్త మార్గదర్శి',
    sections: [
      {
        h: 'ఈ యాప్ ఏం చేస్తుంది',
        body: `<p>మీరు రుణగ్రహీతలకు ఇచ్చే రుణాల వివరాలను ట్రాక్ చేయడానికి ఈ యాప్
          సహాయపడుతుంది. ప్రతి వ్యక్తి యొక్క రుణ వివరాలు, వారు చెల్లించే
          వాయిదాలు మరియు బకాయి జరిమానాలు రికార్డ్ చేయండి. Dashboard
          ఈరోజు ఎవరికి బకాయి ఉందో మరియు ఇటీవల ఎవరు చెల్లించలేదో
          చూపిస్తుంది. Portfolio పేజీ మీ పూర్తి రుణ వ్యవహారాన్ని సారాంశ
          రూపంలో చూపుతుంది.</p>
          <p>మీ డేటా అంతా మీ కంప్యూటర్‌లోని <b>finance.db</b> ఫైల్‌లో
          సురక్షితంగా ఉంటుంది — ఇంటర్నెట్‌కు ఏమీ పంపబడదు.</p>`,
      },
      {
        h: 'త్వరిత వాడుక విధానం',
        body: `<ul>
          <li><b>+ New Loan</b> → రుణగ్రహీత, వాహనం, రుణ వివరాలు నింపండి → Save</li>
          <li>రుణగ్రహీతను తెరవండి → వారు చెల్లించినప్పుడు <b>+ Add Payment</b></li>
          <li>రుణగ్రహీతను తెరవండి → బకాయి జరిమానా కోసం <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> ఈరోజు/రేపు బకాయి మరియు ఇటీవల చెల్లించని వారిని చూపుతుంది</li>
          <li><b>Borrowers</b> జాబితాలో బకాయి రోజులు లేదా మొత్తం ఆధారంగా ఫిల్టర్ చేయండి</li>
          <li>రుణం పూర్తిగా చెల్లించబడినప్పుడు → రుణగ్రహీతను తెరిచి → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'వడ్డీ ఎలా లెక్కిస్తారు',
        body: `<p>వడ్డీ రేటు <b>సంవత్సరానికి</b> అనుకుంటారు, రుణ నెలల ప్రకారం
          సర్దుబాటు చేయబడుతుంది:</p>
          <ul>
            <li>ప్రభావిత రేటు = వడ్డీ % × (నెలలు ÷ 12)</li>
            <li>మొత్తం చెల్లించాల్సినది = మూలధనం × (1 + ప్రభావిత రేటు ÷ 100)</li>
            <li>నెలవారీ వాయిదా (EMI) = మొత్తం చెల్లించాల్సినది ÷ నెలలు</li>
          </ul>
          <p><b>ఉదాహరణ:</b> ₹70,000, సంవత్సరానికి 24%, 6 నెలలకు</p>
          <ul>
            <li>ప్రభావిత రేటు = 24% × (6 ÷ 12) = 12%</li>
            <li>మొత్తం చెల్లించాల్సినది = 70,000 × 1.12 = ₹78,400</li>
            <li>నెలవారీ వాయిదా = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'రుణ ఫారం ఫీల్డ్‌లు',
        body: `<ul>
          <li><b>Principal Amount (మూలధనం)</b> — మీరు రుణగ్రహీతకు ఇచ్చిన డబ్బు</li>
          <li><b>Interest Rate (% per year)</b> — సంవత్సరానికి వడ్డీ రేటు, సాధారణంగా 24</li>
          <li><b>Period (months)</b> — రుణం ఎన్ని నెలలు ఉంటుంది</li>
          <li><b>Loan Date</b> — డబ్బు ఇచ్చిన తేదీ. తదుపరి నెలల అదే తేదీలో EMI బకాయి అవుతుంది.</li>
          <li><b>Total Payable</b> — ఆటోమేటిక్ లెక్క. మూలధనం + మొత్తం వడ్డీ.</li>
          <li><b>Monthly Installment (EMI)</b> — ఆటోమేటిక్ లెక్క. ప్రతి నెల చెల్లించాల్సినది. అవసరమైతే మీరే మార్చవచ్చు.</li>
          <li><b>Book No / S.No</b> — మీ భౌతిక రిజిస్టర్ నంబర్. నింపితే అది ప్రత్యేకంగా ఉండాలి. ఐచ్ఛికం.</li>
        </ul>`,
      },
      {
        h: 'సారాంశ ఫీల్డ్‌లు (రుణగ్రహీత వివరాలలో)',
        body: `<ul>
          <li><b>Paid So Far</b> — ఈ రుణగ్రహీత నుండి అందిన అన్ని వాయిదాల మొత్తం</li>
          <li><b>Remaining</b> — మొత్తం చెల్లించాల్సినది మైనస్ చెల్లించినది. ఇంకా ఎంత బకాయి.</li>
          <li><b>Expected by Today</b> — ఈరోజు వరకు ఎంత చెల్లించాలి
            (గడిచిన నెలలు × EMI). మొత్తం చెల్లించాల్సినదానిని మించదు.</li>
          <li><b>Overdue Amount</b> — Expected by Today మైనస్ Paid So Far.
            ధనాత్మకంగా ఉంటే రుణగ్రహీత వెనుకబడి ఉన్నాడు.</li>
          <li><b>Days Overdue</b> — మొదటి తప్పిన వాయిదా తేదీ నుండి ఎన్ని రోజులు</li>
          <li><b>Months Elapsed</b> — రుణం ఇచ్చిన తేదీ నుండి ఎన్ని పూర్తి నెలలు</li>
          <li><b>Penalties Paid</b> — మొత్తం బకాయి జరిమానా (రుణం నుండి విడిగా ఉంచబడుతుంది)</li>
          <li><b>Last Payment</b> — చివరి వాయిదా అందిన తేదీ</li>
        </ul>`,
      },
      {
        h: 'స్థితి లేబుళ్ళు',
        body: `<ul>
          <li>🔴 <b>Overdue (బకాయి)</b> — రుణగ్రహీత ఆశించిన దానికంటే తక్కువ చెల్లించాడు</li>
          <li>🟢 <b>On Time (సమయానికి)</b> — సరిగ్గా చెల్లిస్తున్నాడు, బకాయి లేదు</li>
          <li>🟢 <b>Advance (ముందుగా)</b> — ఆశించిన దానికంటే ఎక్కువ చెల్లించాడు</li>
          <li>⚪ <b>Closed (ముగిసింది)</b> — రుణం పూర్తిగా చెల్లించబడింది మరియు మూసివేయబడింది</li>
        </ul>`,
      },
      {
        h: 'ఫిల్టర్ ఎంపికలు (Borrowers జాబితా)',
        body: `<ul>
          <li><b>All Active</b> — ప్రతి జరుగుతున్న రుణం</li>
          <li><b>Overdue (any)</b> — బకాయి ఉన్న ఎవరైనా</li>
          <li><b>Overdue &gt; 1 / 2 / 3 నెలలు</b> — 30 / 60 / 90+ రోజుల నుండి వెనుకబడిన వారు</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — బకాయి మొత్తం ఆధారంగా</li>
          <li><b>Custom</b> — మీ స్వంత పరిమితులు పెట్టండి. ఏదైనా ఒక షరతు తీర్చేవారు చూపబడతారు.</li>
          <li><b>Due Today / Tomorrow / 3 / 7 రోజులు</b> — ఆ వ్యవధిలో తదుపరి వాయిదా</li>
          <li><b>Pick Date</b> — నిర్దిష్ట తేదీలో బకాయి ఉన్నవారిని చూపండి</li>
        </ul>`,
      },
      {
        h: 'మీ డేటా బ్యాకప్',
        body: `<p>మీ డేటా అంతా <b>ఒకే ఫైల్‌లో</b> ఉంది:
          <code>FinanceTracker.exe</code> పక్కన <code>finance.db</code>.</p>
          <p><b>వారానికి ఒకసారి బ్యాకప్:</b> యాప్ మూసివేయండి → <code>finance.db</code>
          ను USB / Google Drive / OneDrive కు కాపీ చేయండి.</p>
          <p><b>కొత్త కంప్యూటర్‌లో పునరుద్ధరించడానికి:</b> కొత్త <code>FinanceTracker.exe</code> పక్కన
          మీ <code>finance.db</code> ఉంచి అమలు చేయండి.</p>`,
      },
    ],
  },

  ta: {
    title: 'உதவி — Finance Tracker எப்படி வேலை செய்கிறது',
    subtitle: 'இந்த ஆப்பை பயன்படுத்த சுருக்கமான வழிகாட்டி',
    sections: [
      {
        h: 'இந்த ஆப் என்ன செய்கிறது',
        body: `<p>நீங்கள் கடன் வாங்குபவர்களுக்கு கொடுக்கும் கடன்களை கணக்கிட
          இந்த ஆப் உதவுகிறது. ஒவ்வொரு நபரின் கடன் விவரங்கள், அவர்கள்
          செலுத்தும் தவணைகள் மற்றும் கடன் தாமத அபராதங்களை பதிவு செய்யுங்கள்.
          Dashboard இன்று கடன் கட்ட வேண்டியவர்கள் மற்றும் சமீபத்தில்
          தவணை தவறியவர்களை காட்டுகிறது. Portfolio பக்கம் உங்கள் முழு
          கடன் வியாபாரத்தின் சுருக்கத்தை காட்டுகிறது.</p>
          <p>உங்கள் எல்லா தரவும் உங்கள் கணினியில் உள்ள <b>finance.db</b>
          கோப்பில் பாதுகாப்பாக சேமிக்கப்படுகிறது — இணையத்திற்கு எதுவும் அனுப்பப்படாது.</p>`,
      },
      {
        h: 'விரைவான பயன்பாட்டு முறை',
        body: `<ul>
          <li><b>+ New Loan</b> → கடன் வாங்குபவர், வாகனம், கடன் விவரங்கள் நிரப்பவும் → Save</li>
          <li>கடன் வாங்குபவரை திறக்கவும் → அவர்கள் பணம் கட்டும்போது <b>+ Add Payment</b></li>
          <li>கடன் வாங்குபவரை திறக்கவும் → தாமத அபராதத்திற்கு <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> இன்று/நாளை கட்ட வேண்டியவர்கள் மற்றும் சமீபத்தில் தவறியவர்களை காட்டுகிறது</li>
          <li><b>Borrowers</b> பட்டியலில் தாமத நாட்கள் அல்லது தொகை அடிப்படையில் வடிகட்டலாம்</li>
          <li>கடன் முழுவதும் கட்டப்பட்ட பிறகு → கடன் வாங்குபவரை திறக்கவும் → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'வட்டி எப்படி கணக்கிடப்படுகிறது',
        body: `<p>வட்டி விகிதம் <b>ஆண்டுக்கு</b> எடுத்துக்கொள்ளப்படுகிறது, கடன்
          மாதங்களின் அடிப்படையில் பிரிக்கப்படுகிறது:</p>
          <ul>
            <li>உண்மையான விகிதம் = வட்டி % × (மாதங்கள் ÷ 12)</li>
            <li>மொத்த செலுத்த வேண்டியது = முதல் × (1 + உண்மையான விகிதம் ÷ 100)</li>
            <li>மாத தவணை (EMI) = மொத்த செலுத்த வேண்டியது ÷ மாதங்கள்</li>
          </ul>
          <p><b>உதாரணம்:</b> ₹70,000, ஆண்டுக்கு 24%, 6 மாதங்களுக்கு</p>
          <ul>
            <li>உண்மையான விகிதம் = 24% × (6 ÷ 12) = 12%</li>
            <li>மொத்த செலுத்த வேண்டியது = 70,000 × 1.12 = ₹78,400</li>
            <li>மாத தவணை = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'கடன் படிவத்தின் புலங்கள்',
        body: `<ul>
          <li><b>Principal Amount (முதல்)</b> — நீங்கள் கடன் வாங்குபவருக்கு கொடுத்த பணம்</li>
          <li><b>Interest Rate (% per year)</b> — ஆண்டு வட்டி விகிதம், பொதுவாக 24</li>
          <li><b>Period (months)</b> — கடன் எத்தனை மாதங்களுக்கு</li>
          <li><b>Loan Date</b> — பணம் கொடுத்த தேதி. அடுத்த மாதங்களின் அதே தேதியில் EMI கட்ட வேண்டும்.</li>
          <li><b>Total Payable</b> — தானாகவே கணக்கிடப்படுகிறது. முதல் + மொத்த வட்டி.</li>
          <li><b>Monthly Installment (EMI)</b> — தானாகவே கணக்கிடப்படுகிறது. ஒவ்வொரு மாதமும் கட்ட வேண்டியது. தேவைப்பட்டால் நீங்களே மாற்றலாம்.</li>
          <li><b>Book No / S.No</b> — உங்கள் பதிவேட்டின் எண். நிரப்பினால் அது தனித்துவமாக இருக்க வேண்டும். விருப்பத்தேர்வு.</li>
        </ul>`,
      },
      {
        h: 'சுருக்க புலங்கள் (கடன் வாங்குபவர் விவரத்தில்)',
        body: `<ul>
          <li><b>Paid So Far</b> — இந்த கடன் வாங்குபவரிடமிருந்து பெறப்பட்ட அனைத்து தவணைகளின் கூட்டுத்தொகை</li>
          <li><b>Remaining</b> — மொத்த செலுத்த வேண்டியது மைனஸ் கட்டியது. மீதம் எவ்வளவு கட்ட வேண்டும்.</li>
          <li><b>Expected by Today</b> — இன்று வரை எவ்வளவு கட்ட வேண்டும்
            (கடந்த மாதங்கள் × EMI). மொத்தம் கட்ட வேண்டியதை மீறாது.</li>
          <li><b>Overdue Amount</b> — Expected by Today மைனஸ் Paid So Far.
            நேர்மறையாக இருந்தால் கடன் வாங்குபவர் பின் தங்கியிருக்கிறார்.</li>
          <li><b>Days Overdue</b> — முதல் தவறிய தவணையின் தேதியிலிருந்து எத்தனை நாட்கள்</li>
          <li><b>Months Elapsed</b> — கடன் கொடுத்த தேதியிலிருந்து எத்தனை முழு மாதங்கள்</li>
          <li><b>Penalties Paid</b> — மொத்த தாமத அபராதம் (கடனிலிருந்து தனியாக வைக்கப்படுகிறது)</li>
          <li><b>Last Payment</b> — கடைசி தவணை பெறப்பட்ட தேதி</li>
        </ul>`,
      },
      {
        h: 'நிலை லேபிள்கள்',
        body: `<ul>
          <li>🔴 <b>Overdue (தாமதம்)</b> — கடன் வாங்குபவர் எதிர்பார்த்ததை விட குறைவாக கட்டியுள்ளார்</li>
          <li>🟢 <b>On Time (சரியான நேரத்தில்)</b> — சரியாக கட்டிக்கொண்டிருக்கிறார், தாமதம் இல்லை</li>
          <li>🟢 <b>Advance (முன்பணம்)</b> — எதிர்பார்த்ததை விட அதிகமாக கட்டியுள்ளார்</li>
          <li>⚪ <b>Closed (முடிந்தது)</b> — கடன் முழுவதும் கட்டப்பட்டு மூடப்பட்டது</li>
        </ul>`,
      },
      {
        h: 'வடிகட்டி விருப்பங்கள் (Borrowers பட்டியல்)',
        body: `<ul>
          <li><b>All Active</b> — ஒவ்வொரு நடப்பு கடன்</li>
          <li><b>Overdue (any)</b> — தாமதமாக உள்ள எவராலும்</li>
          <li><b>Overdue &gt; 1 / 2 / 3 மாதங்கள்</b> — 30 / 60 / 90+ நாட்களாக பின் தங்கியவர்கள்</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — தாமத தொகை அடிப்படையில்</li>
          <li><b>Custom</b> — உங்கள் சொந்த வரம்புகளை அமைக்கவும். ஏதேனும் ஒரு நிபந்தனை பூர்த்தி செய்தவர்கள் காட்டப்படுவார்கள்.</li>
          <li><b>Due Today / Tomorrow / 3 / 7 நாட்கள்</b> — அந்த காலகட்டத்தில் அடுத்த தவணை</li>
          <li><b>Pick Date</b> — குறிப்பிட்ட தேதியில் கட்ட வேண்டியவர்களை காட்டுங்கள்</li>
        </ul>`,
      },
      {
        h: 'உங்கள் தரவை காப்புப்பிரதி எடுக்கவும்',
        body: `<p>உங்கள் எல்லா தரவும் <b>ஒரே கோப்பில்</b> உள்ளது:
          <code>FinanceTracker.exe</code> அருகில் <code>finance.db</code>.</p>
          <p><b>வாரத்திற்கு ஒருமுறை காப்புப்பிரதி:</b> ஆப்பை மூடவும் → <code>finance.db</code>
          ஐ USB / Google Drive / OneDrive க்கு நகலெடுக்கவும்.</p>
          <p><b>புதிய கணினியில் மீட்டெடுக்க:</b> புதிய <code>FinanceTracker.exe</code> அருகில்
          உங்கள் <code>finance.db</code> ஐ வைத்து இயக்கவும்.</p>`,
      },
    ],
  },

  ml: {
    title: 'സഹായം — Finance Tracker എങ്ങനെ പ്രവർത്തിക്കുന്നു',
    subtitle: 'ഈ ആപ്പ് ഉപയോഗിക്കാനുള്ള ഹ്രസ്വ വഴികാട്ടി',
    sections: [
      {
        h: 'ഈ ആപ്പ് എന്ത് ചെയ്യുന്നു',
        body: `<p>നിങ്ങൾ ഉപഭോക്താക്കൾക്ക് നൽകുന്ന വായ്പകൾ ട്രാക്ക് ചെയ്യാൻ
          ഈ ആപ്പ് സഹായിക്കുന്നു. ഓരോ വ്യക്തിയുടെയും വായ്പ വിശദാംശങ്ങൾ,
          അവർ അടയ്ക്കുന്ന ഗഡുക്കൾ, കുടിശ്ശിക പിഴകൾ എന്നിവ രേഖപ്പെടുത്തുക.
          Dashboard ഇന്ന് അടയ്ക്കേണ്ടവരെയും അടുത്തിടെ അടവ് മുടക്കിയവരെയും
          കാണിക്കുന്നു. Portfolio പേജ് നിങ്ങളുടെ മുഴുവൻ വായ്പ ഇടപാടിന്റെ
          സംഗ്രഹം നൽകുന്നു.</p>
          <p>നിങ്ങളുടെ എല്ലാ ഡാറ്റയും നിങ്ങളുടെ കമ്പ്യൂട്ടറിലെ <b>finance.db</b>
          ഫയലിൽ സുരക്ഷിതമായി സൂക്ഷിക്കുന്നു — ഇന്റർനെറ്റിലേക്ക് ഒന്നും അയയ്ക്കുന്നില്ല.</p>`,
      },
      {
        h: 'പെട്ടെന്നുള്ള ഉപയോഗ രീതി',
        body: `<ul>
          <li><b>+ New Loan</b> → ഉപഭോക്താവ്, വാഹനം, വായ്പ വിശദാംശങ്ങൾ പൂരിപ്പിക്കുക → Save</li>
          <li>ഉപഭോക്താവിനെ തുറക്കുക → അവർ പണം അടയ്ക്കുമ്പോൾ <b>+ Add Payment</b></li>
          <li>ഉപഭോക്താവിനെ തുറക്കുക → കുടിശ്ശിക പിഴയ്ക്ക് <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> ഇന്ന്/നാളെ അടയ്ക്കേണ്ടവരെയും അടുത്തിടെ മുടക്കിയവരെയും കാണിക്കുന്നു</li>
          <li><b>Borrowers</b> ലിസ്റ്റിൽ കുടിശ്ശിക ദിവസങ്ങൾ അല്ലെങ്കിൽ തുക അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യാം</li>
          <li>വായ്പ പൂർണ്ണമായി അടച്ചപ്പോൾ → ഉപഭോക്താവിനെ തുറന്ന് → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'പലിശ എങ്ങനെ കണക്കാക്കുന്നു',
        body: `<p>പലിശ നിരക്ക് <b>വാർഷികമായി</b> പരിഗണിക്കുന്നു, വായ്പ
          മാസങ്ങൾക്കനുസരിച്ച് ആനുപാതികമായി വിഭജിക്കുന്നു:</p>
          <ul>
            <li>പ്രവർത്തന നിരക്ക് = പലിശ % × (മാസങ്ങൾ ÷ 12)</li>
            <li>മൊത്തം അടയ്ക്കേണ്ടത് = മൂലധനം × (1 + പ്രവർത്തന നിരക്ക് ÷ 100)</li>
            <li>മാസ ഗഡു (EMI) = മൊത്തം അടയ്ക്കേണ്ടത് ÷ മാസങ്ങൾ</li>
          </ul>
          <p><b>ഉദാഹരണം:</b> ₹70,000, വാർഷികം 24%, 6 മാസത്തേക്ക്</p>
          <ul>
            <li>പ്രവർത്തന നിരക്ക് = 24% × (6 ÷ 12) = 12%</li>
            <li>മൊത്തം അടയ്ക്കേണ്ടത് = 70,000 × 1.12 = ₹78,400</li>
            <li>മാസ ഗഡു = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'വായ്പ ഫോമിലെ ഫീൽഡുകൾ',
        body: `<ul>
          <li><b>Principal Amount (മൂലധനം)</b> — നിങ്ങൾ ഉപഭോക്താവിന് നൽകിയ പണം</li>
          <li><b>Interest Rate (% per year)</b> — വാർഷിക പലിശ നിരക്ക്, സാധാരണ 24</li>
          <li><b>Period (months)</b> — വായ്പ എത്ര മാസത്തേക്ക്</li>
          <li><b>Loan Date</b> — പണം നൽകിയ തീയതി. അടുത്ത മാസങ്ങളിലെ അതേ തീയതിയിൽ EMI അടയ്ക്കണം.</li>
          <li><b>Total Payable</b> — സ്വയം കണക്കാക്കുന്നു. മൂലധനം + മൊത്തം പലിശ.</li>
          <li><b>Monthly Installment (EMI)</b> — സ്വയം കണക്കാക്കുന്നു. ഓരോ മാസവും അടയ്ക്കേണ്ടത്. ആവശ്യമെങ്കിൽ നിങ്ങൾക്ക് മാറ്റാം.</li>
          <li><b>Book No / S.No</b> — നിങ്ങളുടെ രജിസ്റ്റർ നമ്പർ. പൂരിപ്പിച്ചാൽ അത് അദ്വിതീയമായിരിക്കണം. ഓപ്ഷണൽ.</li>
        </ul>`,
      },
      {
        h: 'സംഗ്രഹ ഫീൽഡുകൾ (ഉപഭോക്തൃ വിശദാംശത്തിൽ)',
        body: `<ul>
          <li><b>Paid So Far</b> — ഈ ഉപഭോക്താവിൽ നിന്ന് ലഭിച്ച എല്ലാ ഗഡുക്കളുടെയും ആകെത്തുക</li>
          <li><b>Remaining</b> — മൊത്തം അടയ്ക്കേണ്ടത് മൈനസ് അടച്ചത്. ഇനി എത്ര ബാക്കി.</li>
          <li><b>Expected by Today</b> — ഇന്നുവരെ എത്ര അടയ്ക്കണമായിരുന്നു
            (കഴിഞ്ഞ മാസങ്ങൾ × EMI). മൊത്തം അടയ്ക്കേണ്ടതിൽ കൂടാത്തത്.</li>
          <li><b>Overdue Amount</b> — Expected by Today മൈനസ് Paid So Far.
            പോസിറ്റീവ് ആണെങ്കിൽ ഉപഭോക്താവ് പിന്നിലാണ്.</li>
          <li><b>Days Overdue</b> — ആദ്യം മുടക്കിയ ഗഡുവിന്റെ തീയതി മുതൽ എത്ര ദിവസം</li>
          <li><b>Months Elapsed</b> — വായ്പ നൽകിയ തീയതി മുതൽ എത്ര പൂർണ മാസങ്ങൾ</li>
          <li><b>Penalties Paid</b> — മൊത്തം കുടിശ്ശിക പിഴ (വായ്പയിൽ നിന്ന് വേറെ സൂക്ഷിക്കുന്നു)</li>
          <li><b>Last Payment</b> — അവസാന ഗഡു ലഭിച്ച തീയതി</li>
        </ul>`,
      },
      {
        h: 'സ്റ്റാറ്റസ് ലേബലുകൾ',
        body: `<ul>
          <li>🔴 <b>Overdue (കുടിശ്ശിക)</b> — ഉപഭോക്താവ് പ്രതീക്ഷിച്ചതിലും കുറവ് അടച്ചു</li>
          <li>🟢 <b>On Time (സമയത്ത്)</b> — ശരിയായ സമയത്ത് അടയ്ക്കുന്നു, കുടിശ്ശിക ഇല്ല</li>
          <li>🟢 <b>Advance (മുൻകൂട്ടി)</b> — പ്രതീക്ഷിച്ചതിലും കൂടുതൽ അടച്ചു</li>
          <li>⚪ <b>Closed (അവസാനിച്ചു)</b> — വായ്പ പൂർണ്ണമായി അടച്ച് അവസാനിപ്പിച്ചു</li>
        </ul>`,
      },
      {
        h: 'ഫിൽട്ടർ ഓപ്ഷനുകൾ (Borrowers ലിസ്റ്റ്)',
        body: `<ul>
          <li><b>All Active</b> — ഓരോ നടന്നുകൊണ്ടിരിക്കുന്ന വായ്പ</li>
          <li><b>Overdue (any)</b> — കുടിശ്ശികയുള്ള ആരെങ്കിലും</li>
          <li><b>Overdue &gt; 1 / 2 / 3 മാസം</b> — 30 / 60 / 90+ ദിവസമായി പിന്നിലുള്ളവർ</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — കുടിശ്ശിക തുകയനുസരിച്ച്</li>
          <li><b>Custom</b> — സ്വന്തം പരിധികൾ വയ്ക്കുക. ഏതെങ്കിലുമൊരു വ്യവസ്ഥ പാലിക്കുന്നവർ കാണിക്കും.</li>
          <li><b>Due Today / Tomorrow / 3 / 7 ദിവസം</b> — ആ കാലയളവിൽ അടുത്ത ഗഡു</li>
          <li><b>Pick Date</b> — ഒരു പ്രത്യേക തീയതിയിൽ അടയ്ക്കേണ്ടവരെ കാണിക്കുക</li>
        </ul>`,
      },
      {
        h: 'നിങ്ങളുടെ ഡാറ്റ ബാക്കപ്പ് ചെയ്യുക',
        body: `<p>നിങ്ങളുടെ എല്ലാ ഡാറ്റയും <b>ഒരൊറ്റ ഫയലിലാണ്</b>:
          <code>FinanceTracker.exe</code> ന്റെ അടുത്ത് <code>finance.db</code>.</p>
          <p><b>ആഴ്ചയിൽ ഒരിക്കൽ ബാക്കപ്പ്:</b> ആപ്പ് അടയ്ക്കുക → <code>finance.db</code>
          ഫയൽ USB / Google Drive / OneDrive ലേക്ക് കോപ്പി ചെയ്യുക.</p>
          <p><b>പുതിയ കമ്പ്യൂട്ടറിൽ പുനഃസ്ഥാപിക്കാൻ:</b> പുതിയ <code>FinanceTracker.exe</code> അരികിൽ
          നിങ്ങളുടെ <code>finance.db</code> വച്ച് റൺ ചെയ്യുക.</p>`,
      },
    ],
  },

  mr: {
    title: 'मदत — Finance Tracker कसे काम करते',
    subtitle: 'हे अॅप वापरण्यासाठी संक्षिप्त मार्गदर्शक',
    sections: [
      {
        h: 'हे अॅप काय करते',
        body: `<p>तुम्ही ग्राहकांना दिलेली कर्जे ट्रॅक करण्यासाठी हे अॅप मदत करते.
          प्रत्येक व्यक्तीचे कर्ज तपशील, त्यांनी भरलेले हप्ते, आणि थकीत दंड नोंदवा.
          Dashboard आज देय असलेले आणि अलीकडे हप्ता न भरलेले ग्राहक दाखवतो.
          Portfolio पान तुमच्या एकूण कर्ज व्यवहाराचे सारांश दाखवते.</p>
          <p>तुमचा सर्व डेटा तुमच्या संगणकावरील <b>finance.db</b> फाइलमध्ये
          सुरक्षित ठेवला जातो — इंटरनेटवर काहीही पाठवले जात नाही.</p>`,
      },
      {
        h: 'जलद वापर पद्धत',
        body: `<ul>
          <li><b>+ New Loan</b> → ग्राहक, वाहन, कर्ज तपशील भरा → Save</li>
          <li>ग्राहक उघडा → ते पैसे भरतात तेव्हा <b>+ Add Payment</b></li>
          <li>ग्राहक उघडा → थकीत दंडासाठी <b>⚠ Add Penalty (O/D)</b></li>
          <li><b>Dashboard</b> आज/उद्या देय आणि अलीकडे हप्ता चुकलेले दाखवतो</li>
          <li><b>Borrowers</b> यादीत थकीत दिवस किंवा रकमेनुसार फिल्टर करा</li>
          <li>कर्ज पूर्ण फिटले की → ग्राहक उघडा → <b>✔ Mark Closed</b></li>
        </ul>`,
      },
      {
        h: 'व्याज कसे मोजले जाते',
        body: `<p>व्याज दर <b>वार्षिक</b> मानला जातो, कर्जाच्या महिन्यांनुसार प्रमाणानुसार
          विभागला जातो:</p>
          <ul>
            <li>परिणामकारी दर = व्याज % × (महिने ÷ 12)</li>
            <li>एकूण देय = मूळ रक्कम × (1 + परिणामकारी दर ÷ 100)</li>
            <li>मासिक हप्ता (EMI) = एकूण देय ÷ महिने</li>
          </ul>
          <p><b>उदाहरण:</b> ₹70,000, वार्षिक 24%, 6 महिन्यांसाठी</p>
          <ul>
            <li>परिणामकारी दर = 24% × (6 ÷ 12) = 12%</li>
            <li>एकूण देय = 70,000 × 1.12 = ₹78,400</li>
            <li>मासिक हप्ता = 78,400 ÷ 6 = ₹13,067</li>
          </ul>`,
      },
      {
        h: 'कर्ज फॉर्मचे फील्ड',
        body: `<ul>
          <li><b>Principal Amount (मूळ रक्कम)</b> — तुम्ही ग्राहकाला दिलेली रक्कम</li>
          <li><b>Interest Rate (% per year)</b> — वार्षिक व्याज दर, सामान्यतः 24</li>
          <li><b>Period (months)</b> — कर्ज किती महिन्यांसाठी आहे</li>
          <li><b>Loan Date</b> — पैसे दिल्याची तारीख. पुढील महिन्यांच्या त्याच तारखेला EMI देय होतो.</li>
          <li><b>Total Payable</b> — आपोआप मोजले जाते. मूळ रक्कम + एकूण व्याज.</li>
          <li><b>Monthly Installment (EMI)</b> — आपोआप मोजले जाते. प्रत्येक महिन्याची देय रक्कम. गरज असल्यास बदलू शकता.</li>
          <li><b>Book No / S.No</b> — तुमचा नोंदवही क्रमांक. भरला तर तो अद्वितीय असावा. ऐच्छिक.</li>
        </ul>`,
      },
      {
        h: 'सारांश फील्ड (ग्राहक तपशिलात)',
        body: `<ul>
          <li><b>Paid So Far</b> — या ग्राहकाकडून मिळालेल्या सर्व हप्त्यांची बेरीज</li>
          <li><b>Remaining</b> — एकूण देय वजा भरलेली रक्कम. अजून किती देणे आहे.</li>
          <li><b>Expected by Today</b> — आजपर्यंत किती भरायला हवे होते
            (उलटलेले महिने × EMI). एकूण देयापेक्षा जास्त नसते.</li>
          <li><b>Overdue Amount</b> — Expected by Today वजा Paid So Far.
            सकारात्मक असल्यास ग्राहक मागे आहे.</li>
          <li><b>Days Overdue</b> — पहिल्या चुकलेल्या हप्त्याच्या तारखेपासून किती दिवस</li>
          <li><b>Months Elapsed</b> — कर्ज दिल्याच्या तारखेपासून किती पूर्ण महिने</li>
          <li><b>Penalties Paid</b> — एकूण थकीत दंड (कर्जापासून वेगळा ठेवला जातो)</li>
          <li><b>Last Payment</b> — शेवटचा हप्ता मिळाल्याची तारीख</li>
        </ul>`,
      },
      {
        h: 'स्थिती लेबल्स',
        body: `<ul>
          <li>🔴 <b>Overdue (थकीत)</b> — ग्राहकाने अपेक्षेपेक्षा कमी भरले आहे</li>
          <li>🟢 <b>On Time (वेळेत)</b> — वेळेवर भरत आहे, काहीही थकीत नाही</li>
          <li>🟢 <b>Advance (आगाऊ)</b> — अपेक्षेपेक्षा जास्त भरले आहे</li>
          <li>⚪ <b>Closed (बंद)</b> — कर्ज पूर्ण फिटले आणि बंद केले</li>
        </ul>`,
      },
      {
        h: 'फिल्टर पर्याय (Borrowers यादी)',
        body: `<ul>
          <li><b>All Active</b> — प्रत्येक चालू कर्ज</li>
          <li><b>Overdue (any)</b> — थकीत असलेला कोणताही</li>
          <li><b>Overdue &gt; 1 / 2 / 3 महिने</b> — 30 / 60 / 90+ दिवसांपासून मागे असलेले</li>
          <li><b>Overdue &gt; ₹1,000 / ₹5,000</b> — थकीत रकमेनुसार</li>
          <li><b>Custom</b> — स्वतःच्या मर्यादा लावा. कोणतीही एक अट पूर्ण करणारे दाखवले जातात.</li>
          <li><b>Due Today / Tomorrow / 3 / 7 दिवस</b> — त्या कालावधीत पुढील हप्ता</li>
          <li><b>Pick Date</b> — विशिष्ट तारखेला देय असलेले दाखवा</li>
        </ul>`,
      },
      {
        h: 'तुमचा डेटा बॅकअप घ्या',
        body: `<p>तुमचा सर्व डेटा <b>एकाच फाइलमध्ये</b> आहे:
          <code>FinanceTracker.exe</code> शेजारी <code>finance.db</code>.</p>
          <p><b>आठवड्यातून एकदा बॅकअप:</b> अॅप बंद करा → <code>finance.db</code>
          USB / Google Drive / OneDrive वर कॉपी करा.</p>
          <p><b>नवीन संगणकावर पुनर्संचयित करण्यासाठी:</b> नवीन <code>FinanceTracker.exe</code> शेजारी
          तुमची <code>finance.db</code> ठेवा आणि चालवा.</p>`,
      },
    ],
  },
};

// ── 1.37 Extended: search by key / engine / chassis / serial no + extras ──
// Inserted as the 2nd section of every language so it is seen first.
(function addExtendedHelp() {
  const S = {
    en: { h: '🔑 New in 1.37 Extended', body: `<ul>
      <li><b>Search by Key No, Engine No, Chassis No or Serial No</b> — type it in the Borrowers search box or the <b>Find borrower</b> box on the left (press Enter). Alternate and guarantor phone numbers work too. When a borrower is found by one of these, it is shown under the name (e.g. <b>🔑 Key: K5012</b>).</li>
      <li><b>Due Today</b> on the Dashboard now really shows who must pay today, and marks those who already paid with <b>✓ Paid today</b>.</li>
      <li><b>Missed — Last 10 Days</b> now lists people whose installment date passed in the last 10 days.</li>
      <li><b>Add Payment</b> shows the borrower's EMI and overdue, with <b>Use EMI</b> / <b>Full overdue</b> buttons to fill the amount.</li>
      <li>Borrower screen shows <b>To Close Loan Today</b> — the amount to settle the whole loan today.</li>
      <li><b>⬇ Excel</b> on the Borrowers page saves the list you see (or the ticked rows) to Downloads.</li>
      <li>When saving a loan, the app warns if the same <b>Vehicle / Engine / Chassis No</b> is already saved for another borrower.</li>
      <li>Settings shows when you last took a backup.</li></ul>` },
    hi: { h: '🔑 1.37 Extended में नया', body: `<ul>
      <li><b>Key No, Engine No, Chassis No या Serial No से खोजें</b> — Borrowers के सर्च बॉक्स या बाईं ओर <b>Find borrower</b> में लिखें (Enter दबाएँ)। दूसरा फ़ोन और गारंटर का फ़ोन भी चलता है।</li>
      <li>Dashboard पर <b>Due Today</b> अब आज देने वालों को दिखाता है; जिन्होंने दे दिया उन पर <b>✓ Paid today</b>।</li>
      <li><b>Add Payment</b> में EMI और बकाया दिखता है, <b>Use EMI</b> बटन से रकम भरें।</li>
      <li>ग्राहक स्क्रीन पर <b>To Close Loan Today</b> — आज पूरा ऋण बंद करने की रकम।</li>
      <li>Borrowers पेज पर <b>⬇ Excel</b> से सूची Downloads में सेव होती है।</li></ul>` },
    kn: { h: '🔑 1.37 Extended ನಲ್ಲಿ ಹೊಸದು', body: `<ul>
      <li><b>Key No, Engine No, Chassis No ಅಥವಾ Serial No ಮೂಲಕ ಹುಡುಕಿ</b> — Borrowers ಹುಡುಕಾಟ ಬಾಕ್ಸ್ ಅಥವಾ ಎಡಭಾಗದ <b>Find borrower</b> ನಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ (Enter). ಎರಡನೇ ಫೋನ್ ಮತ್ತು ಜಾಮೀನುದಾರರ ಫೋನ್ ಕೂಡ ಆಗುತ್ತದೆ.</li>
      <li>Dashboard ನ <b>Due Today</b> ಈಗ ಇಂದು ಕಟ್ಟಬೇಕಾದವರನ್ನು ತೋರಿಸುತ್ತದೆ; ಕಟ್ಟಿದವರಿಗೆ <b>✓ Paid today</b>.</li>
      <li><b>Add Payment</b> ನಲ್ಲಿ EMI ಮತ್ತು ಬಾಕಿ ಕಾಣುತ್ತದೆ, <b>Use EMI</b> ಬಟನ್.</li>
      <li>ಗ್ರಾಹಕರ ಪರದೆಯಲ್ಲಿ <b>To Close Loan Today</b> — ಇಂದು ಸಾಲ ಮುಚ್ಚಲು ಮೊತ್ತ.</li>
      <li>Borrowers ಪುಟದಲ್ಲಿ <b>⬇ Excel</b> — ಪಟ್ಟಿಯನ್ನು Downloads ಗೆ ಉಳಿಸುತ್ತದೆ.</li></ul>` },
    te: { h: '🔑 1.37 Extended లో కొత్తవి', body: `<ul>
      <li><b>Key No, Engine No, Chassis No లేదా Serial No తో వెతకండి</b> — Borrowers సెర్చ్ బాక్స్‌లో లేదా ఎడమవైపు <b>Find borrower</b> లో టైప్ చేయండి (Enter). రెండవ ఫోన్, హామీదారుని ఫోన్ కూడా పనిచేస్తాయి.</li>
      <li>Dashboard లో <b>Due Today</b> ఇప్పుడు ఈరోజు కట్టవలసిన వారిని చూపిస్తుంది; కట్టిన వారికి <b>✓ Paid today</b>.</li>
      <li><b>Add Payment</b> లో EMI, బాకీ కనిపిస్తాయి; <b>Use EMI</b> బటన్.</li>
      <li>రుణగ్రహీత స్క్రీన్‌లో <b>To Close Loan Today</b> — ఈరోజు రుణం మూసివేయడానికి మొత్తం.</li>
      <li>Borrowers పేజీలో <b>⬇ Excel</b> — జాబితాను Downloads లో సేవ్ చేస్తుంది.</li></ul>` },
    ta: { h: '🔑 1.37 Extended இல் புதியவை', body: `<ul>
      <li><b>Key No, Engine No, Chassis No அல்லது Serial No மூலம் தேடுங்கள்</b> — Borrowers தேடல் பெட்டியில் அல்லது இடது பக்க <b>Find borrower</b> இல் தட்டச்சு செய்யவும் (Enter). மாற்று போன், ஜாமீன்தாரர் போன் கூட வேலை செய்யும்.</li>
      <li>Dashboard இல் <b>Due Today</b> இப்போது இன்று செலுத்த வேண்டியவர்களைக் காட்டுகிறது; செலுத்தியவர்களுக்கு <b>✓ Paid today</b>.</li>
      <li><b>Add Payment</b> இல் EMI, நிலுவை தெரியும்; <b>Use EMI</b> பொத்தான்.</li>
      <li>கடன் பெற்றவர் திரையில் <b>To Close Loan Today</b> — இன்று கடனை முடிக்க தொகை.</li>
      <li>Borrowers பக்கத்தில் <b>⬇ Excel</b> — பட்டியலை Downloads இல் சேமிக்கும்.</li></ul>` },
    ml: { h: '🔑 1.37 Extended ൽ പുതിയത്', body: `<ul>
      <li><b>Key No, Engine No, Chassis No അല്ലെങ്കിൽ Serial No ഉപയോഗിച്ച് തിരയുക</b> — Borrowers തിരയൽ ബോക്സിലോ ഇടത് വശത്തെ <b>Find borrower</b> ലോ ടൈപ്പ് ചെയ്യുക (Enter). രണ്ടാം ഫോൺ, ജാമ്യക്കാരന്റെ ഫോൺ എന്നിവയും പ്രവർത്തിക്കും.</li>
      <li>Dashboard ലെ <b>Due Today</b> ഇപ്പോൾ ഇന്ന് അടയ്ക്കേണ്ടവരെ കാണിക്കുന്നു; അടച്ചവർക്ക് <b>✓ Paid today</b>.</li>
      <li><b>Add Payment</b> ൽ EMI, കുടിശ്ശിക കാണാം; <b>Use EMI</b> ബട്ടൺ.</li>
      <li>വായ്പക്കാരന്റെ സ്ക്രീനിൽ <b>To Close Loan Today</b> — ഇന്ന് വായ്പ അടയ്ക്കാനുള്ള തുക.</li>
      <li>Borrowers പേജിൽ <b>⬇ Excel</b> — പട്ടിക Downloads ൽ സേവ് ചെയ്യും.</li></ul>` },
    mr: { h: '🔑 1.37 Extended मध्ये नवीन', body: `<ul>
      <li><b>Key No, Engine No, Chassis No किंवा Serial No ने शोधा</b> — Borrowers शोध बॉक्समध्ये किंवा डावीकडील <b>Find borrower</b> मध्ये टाइप करा (Enter). दुसरा फोन आणि जामीनदाराचा फोनही चालतो.</li>
      <li>Dashboard वरील <b>Due Today</b> आता आज भरणाऱ्यांना दाखवतो; भरलेल्यांवर <b>✓ Paid today</b>.</li>
      <li><b>Add Payment</b> मध्ये EMI आणि थकबाकी दिसते; <b>Use EMI</b> बटण.</li>
      <li>कर्जदार स्क्रीनवर <b>To Close Loan Today</b> — आज कर्ज बंद करण्याची रक्कम.</li>
      <li>Borrowers पानावर <b>⬇ Excel</b> — यादी Downloads मध्ये सेव्ह होते.</li></ul>` },
  };
  const C = window.HELP_CONTENT || {};
  for (const k of Object.keys(S)) {
    if (C[k] && Array.isArray(C[k].sections)) C[k].sections.splice(1, 0, S[k]);
  }
})();

// ── v1.39: Dashboard tabs, Record Payment, Collections, live search ──
// Inserted as the 2nd section of every language so it is seen first.
(function addV139Help() {
  const S = {
    en: { h: '⭐ New in v1.39 — easiest way to use the app', body: `<ul>
      <li><b>₹ Record Payment</b> (blue button at the top-left) — type the borrower's name, phone, vehicle or book number, pick them, enter the amount (or click <b>Use EMI</b>) and press <b>Save Payment</b>.</li>
      <li><b>🔍 Find borrower</b> (left side) — results appear while you type. Click one to open it.</li>
      <li><b>Dashboard</b> has 4 tabs: <b>Today</b> (who pays today / this week, who missed), <b>Business Overview</b> (money lent, collected, profit, this month vs last month, 12-month charts), <b>Overdue &amp; Risk</b> (how long money is pending, biggest dues, loans whose period is over) and <b>Showroom &amp; Area</b> (business by showroom, village and vehicle type).</li>
      <li>Every coloured box with <b>View →</b> can be clicked — it opens the exact list of borrowers behind that number.</li>
      <li><b>🧾 Collections</b> — the day book: every payment received on any day or date range, totals by Cash / PhonePe / Scanner, day-by-day totals, Excel and Print.</li>
      <li><b>Borrowers</b> — one-click buttons on top: Running, Overdue, Due today, Due in 7 days, Period over, Paid ahead, Closed. The bar above the table shows the totals of what you see. <b>⬇ Excel</b> saves that list.</li>
      <li>Open a borrower: the <b>Summary</b> also shows <b>Next Installment</b> and <b>To Close Loan Today</b> (the amount to settle the whole loan today).</li></ul>` },
    hi: { h: '⭐ ऐप इस्तेमाल करने का सबसे आसान तरीका (नया)', body: `<ul>
      <li><b>₹ Record Payment</b> (ऊपर बाईं ओर का बटन) — ग्राहक का नाम, फ़ोन, वाहन या बुक नंबर लिखें, उन्हें चुनें, रकम डालें (या <b>Use EMI</b> दबाएँ) और <b>Save Payment</b> दबाएँ।</li>
      <li><b>🔍 Find borrower</b> — लिखते ही नतीजे दिखते हैं, क्लिक करके खोलें।</li>
      <li><b>Dashboard</b> में 4 टैब: <b>Today</b> (आज/इस हफ़्ते किसे देना है, किसने चूका), <b>Business Overview</b> (दिया गया पैसा, वसूली, मुनाफ़ा, इस महीने बनाम पिछला महीना), <b>Overdue &amp; Risk</b> और <b>Showroom &amp; Area</b>।</li>
      <li><b>View →</b> वाले हर बॉक्स पर क्लिक करें — उस संख्या के पीछे के ग्राहक दिखेंगे।</li>
      <li><b>🧾 Collections</b> — रोज़ की बही: किसी भी दिन/तारीख़ों की सारी वसूली, Cash / PhonePe / Scanner के अनुसार जोड़, Excel और Print।</li></ul>` },
    kn: { h: '⭐ ಆ್ಯಪ್ ಬಳಸುವ ಸುಲಭ ವಿಧಾನ (ಹೊಸದು)', body: `<ul>
      <li><b>₹ Record Payment</b> (ಮೇಲೆ ಎಡಭಾಗದ ಬಟನ್) — ಗ್ರಾಹಕರ ಹೆಸರು, ಫೋನ್, ವಾಹನ ಅಥವಾ ಬುಕ್ ನಂಬರ್ ಟೈಪ್ ಮಾಡಿ, ಆಯ್ಕೆ ಮಾಡಿ, ಮೊತ್ತ ಹಾಕಿ (ಅಥವಾ <b>Use EMI</b>) ಮತ್ತು <b>Save Payment</b> ಒತ್ತಿ.</li>
      <li><b>🔍 Find borrower</b> — ಟೈಪ್ ಮಾಡುತ್ತಿದ್ದಂತೆ ಫಲಿತಾಂಶ ಕಾಣುತ್ತದೆ.</li>
      <li><b>Dashboard</b> ನಲ್ಲಿ 4 ಟ್ಯಾಬ್: <b>Today</b>, <b>Business Overview</b> (ಕೊಟ್ಟ ಹಣ, ವಸೂಲಿ, ಲಾಭ, ಈ ತಿಂಗಳು vs ಕಳೆದ ತಿಂಗಳು), <b>Overdue &amp; Risk</b>, <b>Showroom &amp; Area</b>.</li>
      <li><b>View →</b> ಇರುವ ಪ್ರತಿಯೊಂದು ಬಾಕ್ಸ್ ಕ್ಲಿಕ್ ಮಾಡಿದರೆ ಆ ಗ್ರಾಹಕರ ಪಟ್ಟಿ ತೆರೆಯುತ್ತದೆ.</li>
      <li><b>🧾 Collections</b> — ದಿನದ ಪುಸ್ತಕ: ಯಾವುದೇ ದಿನದ ಎಲ್ಲಾ ವಸೂಲಿ, Cash / PhonePe / Scanner ಮೊತ್ತ, Excel ಮತ್ತು Print.</li></ul>` },
    te: { h: '⭐ యాప్ వాడటానికి సులభమైన మార్గం (కొత్తది)', body: `<ul>
      <li><b>₹ Record Payment</b> (పై ఎడమ వైపు బటన్) — రుణగ్రహీత పేరు, ఫోన్, వాహనం లేదా బుక్ నంబర్ టైప్ చేసి, ఎంచుకుని, మొత్తం వేసి (లేదా <b>Use EMI</b>) <b>Save Payment</b> నొక్కండి.</li>
      <li><b>🔍 Find borrower</b> — టైప్ చేస్తుండగానే ఫలితాలు కనిపిస్తాయి.</li>
      <li><b>Dashboard</b> లో 4 ట్యాబ్‌లు: <b>Today</b>, <b>Business Overview</b>, <b>Overdue &amp; Risk</b>, <b>Showroom &amp; Area</b>.</li>
      <li><b>View →</b> ఉన్న ప్రతి బాక్స్‌ను నొక్కితే ఆ రుణగ్రహీతల జాబితా తెరుచుకుంటుంది.</li>
      <li><b>🧾 Collections</b> — రోజువారీ పుస్తకం: ఏ రోజైనా వచ్చిన అన్ని చెల్లింపులు, Cash / PhonePe / Scanner మొత్తాలు, Excel, Print.</li></ul>` },
    ta: { h: '⭐ ஆப்பை எளிதாக பயன்படுத்தும் வழி (புதியது)', body: `<ul>
      <li><b>₹ Record Payment</b> (மேல் இடது பொத்தான்) — கடன் பெற்றவரின் பெயர், போன், வாகன எண் அல்லது புத்தக எண்ணை தட்டச்சு செய்து, தேர்வு செய்து, தொகையை இட்டு (அல்லது <b>Use EMI</b>) <b>Save Payment</b> அழுத்தவும்.</li>
      <li><b>🔍 Find borrower</b> — தட்டச்சு செய்யும்போதே முடிவுகள் தெரியும்.</li>
      <li><b>Dashboard</b> இல் 4 தாவல்கள்: <b>Today</b>, <b>Business Overview</b>, <b>Overdue &amp; Risk</b>, <b>Showroom &amp; Area</b>.</li>
      <li><b>View →</b> உள்ள ஒவ்வொரு பெட்டியையும் அழுத்தினால் அந்த நபர்களின் பட்டியல் திறக்கும்.</li>
      <li><b>🧾 Collections</b> — தினசரி கணக்கு புத்தகம்: எந்த நாளின் அனைத்து வசூல், Cash / PhonePe / Scanner மொத்தம், Excel, Print.</li></ul>` },
    ml: { h: '⭐ ആപ്പ് ഉപയോഗിക്കാനുള്ള എളുപ്പവഴി (പുതിയത്)', body: `<ul>
      <li><b>₹ Record Payment</b> (മുകളിൽ ഇടത് ബട്ടൺ) — വായ്പക്കാരന്റെ പേര്, ഫോൺ, വാഹനം അല്ലെങ്കിൽ ബുക്ക് നമ്പർ ടൈപ്പ് ചെയ്ത്, തിരഞ്ഞെടുത്ത്, തുക നൽകി (അല്ലെങ്കിൽ <b>Use EMI</b>) <b>Save Payment</b> അമർത്തുക.</li>
      <li><b>🔍 Find borrower</b> — ടൈപ്പ് ചെയ്യുമ്പോൾ തന്നെ ഫലങ്ങൾ കാണാം.</li>
      <li><b>Dashboard</b> ൽ 4 ടാബുകൾ: <b>Today</b>, <b>Business Overview</b>, <b>Overdue &amp; Risk</b>, <b>Showroom &amp; Area</b>.</li>
      <li><b>View →</b> ഉള്ള ഓരോ ബോക്സിലും ക്ലിക്ക് ചെയ്താൽ ആ ആളുകളുടെ പട്ടിക തുറക്കും.</li>
      <li><b>🧾 Collections</b> — ദിവസ പുസ്തകം: ഏത് ദിവസത്തെയും എല്ലാ പിരിവുകൾ, Cash / PhonePe / Scanner തുക, Excel, Print.</li></ul>` },
    mr: { h: '⭐ ॲप वापरण्याची सर्वात सोपी पद्धत (नवीन)', body: `<ul>
      <li><b>₹ Record Payment</b> (वर डावीकडील बटण) — कर्जदाराचे नाव, फोन, वाहन किंवा बुक नंबर टाइप करा, निवडा, रक्कम भरा (किंवा <b>Use EMI</b>) आणि <b>Save Payment</b> दाबा.</li>
      <li><b>🔍 Find borrower</b> — टाइप करताच निकाल दिसतात.</li>
      <li><b>Dashboard</b> मध्ये 4 टॅब: <b>Today</b>, <b>Business Overview</b>, <b>Overdue &amp; Risk</b>, <b>Showroom &amp; Area</b>.</li>
      <li><b>View →</b> असलेल्या प्रत्येक बॉक्सवर क्लिक केल्यास त्या कर्जदारांची यादी उघडते.</li>
      <li><b>🧾 Collections</b> — रोजची वही: कोणत्याही दिवसाची सर्व वसुली, Cash / PhonePe / Scanner बेरीज, Excel, Print.</li></ul>` },
  };
  const C = window.HELP_CONTENT || {};
  for (const k of Object.keys(S)) {
    if (C[k] && Array.isArray(C[k].sections)) C[k].sections.splice(1, 0, S[k]);
  }
})();

// ── v1.40: Search by field (separate boxes) ──
// Inserted as the 2nd section of every language so it is seen first.
(function addV140Help() {
  const S = {
    en: { h: '🔎 New in v1.40 — Search by field', body: `<ul>
      <li>On the <b>Borrowers</b> page, click <b>🔎 Search by field</b> (under the search box). You get separate boxes: <b>Name, Phone, Vehicle No, Book No, Key No, Engine No, Chassis No, Serial No, Father, Guarantor, Place</b>.</li>
      <li>Each box searches <b>only its own field</b> — e.g. typing 5047 in <b>Key No</b> finds only key numbers, never phone numbers.</li>
      <li>You can fill several boxes at once (e.g. Name + Place). For numbers, spaces and dashes don't matter: <b>KA 16 EZ</b> finds <b>KA-16-EZ-4459</b>.</li>
      <li>The all-in-one search box still works as before, and works together with the boxes.</li>
      <li>The same boxes are in <b>₹ Record Payment</b> → <b>🔎 Search by field</b>.</li>
      <li><b>✕ Clear boxes</b> empties them; <b>✕ Clear search</b> empties every search box.</li></ul>` },
    hi: { h: '🔎 v1.40 में नया — अलग-अलग खोज', body: `<ul>
      <li><b>Borrowers</b> पेज पर सर्च बॉक्स के नीचे <b>🔎 Search by field</b> दबाएँ। अलग बॉक्स मिलेंगे: <b>नाम, फ़ोन, वाहन नंबर, बुक नंबर, Key No, Engine No, Chassis No, Serial No, पिता, गारंटर, जगह</b>।</li>
      <li>हर बॉक्स <b>सिर्फ़ अपना फ़ील्ड</b> खोजता है — जैसे Key No में 5047 लिखने पर सिर्फ़ key नंबर मिलेंगे।</li>
      <li>एक साथ कई बॉक्स भर सकते हैं। नंबरों में स्पेस और डैश से फ़र्क नहीं पड़ता।</li>
      <li>पुराना सर्च बॉक्स भी पहले जैसा चलता है। यही बॉक्स <b>₹ Record Payment</b> में भी हैं।</li></ul>` },
    kn: { h: '🔎 v1.40 ನಲ್ಲಿ ಹೊಸದು — ಪ್ರತ್ಯೇಕ ಹುಡುಕಾಟ', body: `<ul>
      <li><b>Borrowers</b> ಪುಟದಲ್ಲಿ ಹುಡುಕಾಟ ಬಾಕ್ಸ್ ಕೆಳಗೆ <b>🔎 Search by field</b> ಒತ್ತಿ. ಪ್ರತ್ಯೇಕ ಬಾಕ್ಸ್‌ಗಳು: <b>ಹೆಸರು, ಫೋನ್, ವಾಹನ ನಂಬರ್, ಬುಕ್ ನಂಬರ್, Key No, Engine No, Chassis No, Serial No, ತಂದೆ, ಜಾಮೀನುದಾರ, ಊರು</b>.</li>
      <li>ಪ್ರತಿ ಬಾಕ್ಸ್ <b>ತನ್ನ ಕ್ಷೇತ್ರವನ್ನು ಮಾತ್ರ</b> ಹುಡುಕುತ್ತದೆ — Key No ನಲ್ಲಿ 5047 ಹಾಕಿದರೆ key ನಂಬರ್ ಮಾತ್ರ.</li>
      <li>ಒಂದೇ ಸಲ ಹಲವು ಬಾಕ್ಸ್ ತುಂಬಬಹುದು. ನಂಬರ್‌ಗಳಲ್ಲಿ ಸ್ಪೇಸ್ / ಡ್ಯಾಶ್ ಮುಖ್ಯವಲ್ಲ.</li>
      <li>ಹಳೆಯ ಹುಡುಕಾಟ ಬಾಕ್ಸ್ ಹಾಗೆಯೇ ಕೆಲಸ ಮಾಡುತ್ತದೆ. ಇದೇ ಬಾಕ್ಸ್‌ಗಳು <b>₹ Record Payment</b> ನಲ್ಲಿಯೂ ಇವೆ.</li></ul>` },
    te: { h: '🔎 v1.40 లో కొత్తది — వేర్వేరు శోధన', body: `<ul>
      <li><b>Borrowers</b> పేజీలో సెర్చ్ బాక్స్ కింద <b>🔎 Search by field</b> నొక్కండి. వేర్వేరు బాక్సులు: <b>పేరు, ఫోన్, వాహన నంబర్, బుక్ నంబర్, Key No, Engine No, Chassis No, Serial No, తండ్రి, హామీదారు, ఊరు</b>.</li>
      <li>ప్రతి బాక్స్ <b>తన ఫీల్డ్‌నే</b> వెతుకుతుంది — Key No లో 5047 వేస్తే key నంబర్లే వస్తాయి.</li>
      <li>ఒకేసారి చాలా బాక్సులు నింపవచ్చు. నంబర్లలో స్పేస్ / డ్యాష్ పట్టించుకోదు.</li>
      <li>పాత సెర్చ్ బాక్స్ అలాగే పనిచేస్తుంది. ఇవే బాక్సులు <b>₹ Record Payment</b> లో కూడా ఉన్నాయి.</li></ul>` },
    ta: { h: '🔎 v1.40 இல் புதியது — தனித்தனி தேடல்', body: `<ul>
      <li><b>Borrowers</b> பக்கத்தில் தேடல் பெட்டிக்கு கீழே <b>🔎 Search by field</b> அழுத்தவும். தனித்தனி பெட்டிகள்: <b>பெயர், போன், வாகன எண், புத்தக எண், Key No, Engine No, Chassis No, Serial No, தந்தை, ஜாமீன்தாரர், ஊர்</b>.</li>
      <li>ஒவ்வொரு பெட்டியும் <b>தன் புலத்தை மட்டும்</b> தேடும் — Key No இல் 5047 இட்டால் key எண்கள் மட்டும்.</li>
      <li>பல பெட்டிகளை ஒரே நேரத்தில் நிரப்பலாம். எண்களில் இடைவெளி / கோடு பொருட்டல்ல.</li>
      <li>பழைய தேடல் பெட்டி அப்படியே வேலை செய்யும். இதே பெட்டிகள் <b>₹ Record Payment</b> இலும் உள்ளன.</li></ul>` },
    ml: { h: '🔎 v1.40 ൽ പുതിയത് — വേറിട്ട തിരയൽ', body: `<ul>
      <li><b>Borrowers</b> പേജിൽ തിരയൽ ബോക്സിന് താഴെ <b>🔎 Search by field</b> അമർത്തുക. വേറിട്ട ബോക്സുകൾ: <b>പേര്, ഫോൺ, വാഹന നമ്പർ, ബുക്ക് നമ്പർ, Key No, Engine No, Chassis No, Serial No, അച്ഛൻ, ജാമ്യക്കാരൻ, സ്ഥലം</b>.</li>
      <li>ഓരോ ബോക്സും <b>സ്വന്തം ഫീൽഡ് മാത്രം</b> തിരയും — Key No ൽ 5047 നൽകിയാൽ key നമ്പറുകൾ മാത്രം.</li>
      <li>ഒരേ സമയം പല ബോക്സുകളും നിറയ്ക്കാം. നമ്പറുകളിൽ സ്പേസ് / ഡാഷ് പ്രശ്നമല്ല.</li>
      <li>പഴയ തിരയൽ ബോക്സ് അതുപോലെ പ്രവർത്തിക്കും. ഇതേ ബോക്സുകൾ <b>₹ Record Payment</b> ലും ഉണ്ട്.</li></ul>` },
    mr: { h: '🔎 v1.40 मध्ये नवीन — वेगवेगळा शोध', body: `<ul>
      <li><b>Borrowers</b> पानावर शोध बॉक्सखाली <b>🔎 Search by field</b> दाबा. वेगवेगळे बॉक्स: <b>नाव, फोन, वाहन नंबर, बुक नंबर, Key No, Engine No, Chassis No, Serial No, वडील, जामीनदार, गाव</b>.</li>
      <li>प्रत्येक बॉक्स <b>फक्त आपले फील्ड</b> शोधतो — Key No मध्ये 5047 टाकल्यास फक्त key नंबर.</li>
      <li>एकाच वेळी अनेक बॉक्स भरू शकता. नंबरमध्ये स्पेस / डॅशचा फरक पडत नाही.</li>
      <li>जुना शोध बॉक्स पूर्वीसारखाच चालतो. हेच बॉक्स <b>₹ Record Payment</b> मध्येही आहेत.</li></ul>` },
  };
  const C = window.HELP_CONTENT || {};
  for (const k of Object.keys(S)) {
    if (C[k] && Array.isArray(C[k].sections)) C[k].sections.splice(1, 0, S[k]);
  }
})();

// ── v1.43: Route List ──
(function () {
  const S = {
    en: { h: '🛣 New in v1.43 — Route List', body: `<ul>
      <li>Open <b>Route List</b>. Every village of Karnataka is already inside. If an address is under <b>Village needed</b>, type or select its village.</li>
      <li><b>🎯 Around a place</b> shows everyone within 50 km of Pavagada, in all directions. Change the place or the km. For any other distance choose <b>Custom…</b> and type it.</li>
      <li><b>🏘 All villages</b> shows every village and all its people, with no km limit. Choose the order: <b>Nearest first</b> or <b>A to Z</b>.</li>
      <li><b>❓ Check the village</b> lists addresses the app is not sure about. Select the right village, or click <b>✓ This is right</b>.</li>
      <li><b>🛣 Between two places:</b> type or choose <b>From</b> and <b>To</b> to see the borrowers in villages near the line between them. If the road bends away, click <b>+ Add route</b> and type its villages in order.</li>
      <li>Use the buttons (<b>Not paid</b>, <b>≥ 90 days late</b> and more). <b>🔧 More filters</b> has amount, showroom, vehicle and loan date. <b>✕ Clear all</b> puts the whole screen back to the start.</li>
      <li>Tick borrowers to print only those, then click <b>🖨 Print with details</b>. It prints both photos, all details and every payment, village by village.</li>
      <li>Wrong village? Change it under <b>Village known</b>. In New Loan, type a few letters in <b>Address</b> and select the village.</li>
      <li>Click <b>🗺 Map</b> to see the places as pins. Set each location once: search the name or click the map. The map needs internet.</li>
      <li><b>Photo:</b> every loan has two, <b>Owner</b> and <b>Guarantor</b>. Click <b>+ Add</b>, or copy a photo and click <b>Paste</b> (or click the photo box and press Ctrl + V). Both are in the PDF. Scan the <b>QR code</b> in a PDF with a phone to start directions to the village.</li>
      </ul>` },
    hi: { h: '🛣 v1.43 में नया — Route List', body: `<ul>
      <li><b>Route List</b> खोलें और <b>+ Add route</b> दबाएँ. सड़क के क्रम में गाँव लिखें, हर लाइन में एक.</li>
      <li><b>🎯 Around a place</b> — पावगड़ा के चारों ओर 50 km के सभी उधारकर्ता दिखाता है. km और जगह बदल सकते हैं. <b>Custom…</b> में कोई भी km लिखें.</li>
      <li><b>🏘 All villages</b> — सभी गाँव और वहाँ के सभी लोग, बिना km सीमा. क्रम चुनें: <b>Nearest first</b> या <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b> और <b>To</b> चुनें — बीच के सभी उधारकर्ता दिखेंगे.</li>
      <li><b>🖨 Print with details</b> से प्रिंट करें. <b>✕ Clear all</b> सब कुछ शुरुआत जैसा कर देता है.</li>
      <li>गाँव का नाम अलग लिखा हो तो <b>Village needed / Village known</b> में ठीक करें.</li>
      <li>नक्शे पर देखने के लिए <b>🗺 Map</b> दबाएँ. हर गाँव की जगह एक बार सेट करें. इसके लिए इंटरनेट चाहिए.</li>
      <li><b>फोटो:</b> हर लोन में दो फोटो हैं: <b>Owner</b> और <b>Guarantor</b>. <b>+ Add</b> दबाएँ, या फोटो कॉपी करके <b>Paste</b> दबाएँ. PDF में गाँव का <b>QR code</b> फोन से स्कैन करने पर रास्ता खुलता है.</li>
      </ul>` },
    kn: { h: '🛣 v1.43 ನಲ್ಲಿ ಹೊಸದು — Route List', body: `<ul>
      <li><b>Route List</b> ತೆರೆದು <b>+ Add route</b> ಒತ್ತಿ. ರಸ್ತೆಯ ಕ್ರಮದಲ್ಲಿ ಊರುಗಳನ್ನು ಬರೆಯಿರಿ, ಒಂದು ಸಾಲಿಗೆ ಒಂದು.</li>
      <li><b>🎯 Around a place</b> — ಪಾವಗಡದ ಸುತ್ತ 50 km ಒಳಗಿನ ಎಲ್ಲಾ ಸಾಲಗಾರರನ್ನು ತೋರಿಸುತ್ತದೆ. km ಮತ್ತು ಊರು ಬದಲಿಸಬಹುದು. <b>Custom…</b> ನಲ್ಲಿ ಯಾವುದೇ km ಬರೆಯಿರಿ.</li>
      <li><b>🏘 All villages</b> — ಎಲ್ಲಾ ಊರುಗಳು ಮತ್ತು ಅಲ್ಲಿನ ಎಲ್ಲಾ ಜನರು, km ಮಿತಿ ಇಲ್ಲ. ಕ್ರಮ ಆರಿಸಿ: <b>Nearest first</b> ಅಥವಾ <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b> ಮತ್ತು <b>To</b> ಆರಿಸಿ — ನಡುವಿನ ಸಾಲಗಾರರು ಕಾಣುತ್ತಾರೆ.</li>
      <li><b>🖨 Print with details</b> ಮೂಲಕ ಪ್ರಿಂಟ್ ಮಾಡಿ. <b>✕ Clear all</b> ಎಲ್ಲವನ್ನೂ ಮೊದಲಿನಂತೆ ಮಾಡುತ್ತದೆ.</li>
      <li>ಊರಿನ ಹೆಸರು ಬೇರೆ ರೀತಿ ಬರೆದಿದ್ದರೆ <b>Village needed / Village known</b> ನಲ್ಲಿ ಸರಿಪಡಿಸಿ.</li>
      <li>ನಕ್ಷೆಯಲ್ಲಿ ನೋಡಲು <b>🗺 Map</b> ಒತ್ತಿ. ಪ್ರತಿ ಊರಿನ ಸ್ಥಳವನ್ನು ಒಮ್ಮೆ ಹೊಂದಿಸಿ. ಇದಕ್ಕೆ ಇಂಟರ್ನೆಟ್ ಬೇಕು.</li>
      <li><b>ಫೋಟೋ:</b> ಪ್ರತಿ ಸಾಲಕ್ಕೆ ಎರಡು ಫೋಟೋ: <b>Owner</b> ಮತ್ತು <b>Guarantor</b>. <b>+ Add</b> ಒತ್ತಿ, ಅಥವಾ ಫೋಟೋ ಕಾಪಿ ಮಾಡಿ <b>Paste</b> ಒತ್ತಿ. PDF ನಲ್ಲಿರುವ ಊರಿನ <b>QR code</b> ಸ್ಕ್ಯಾನ್ ಮಾಡಿದರೆ ದಾರಿ ತೆರೆಯುತ್ತದೆ.</li>
      </ul>` },
    te: { h: '🛣 v1.43 లో కొత్తది — Route List', body: `<ul>
      <li><b>Route List</b> తెరిచి <b>+ Add route</b> నొక్కండి. రోడ్డు క్రమంలో ఊర్లు రాయండి, ఒక్కో లైన్‌లో ఒకటి.</li>
      <li><b>🎯 Around a place</b> — పావగడ చుట్టూ 50 km లోపు అందరు రుణగ్రహీతలను చూపిస్తుంది. km, ఊరు మార్చవచ్చు. <b>Custom…</b> లో ఏ km అయినా రాయండి.</li>
      <li><b>🏘 All villages</b> — అన్ని ఊర్లు, అక్కడి అందరు వ్యక్తులు, km పరిమితి లేదు. క్రమం ఎంచుకోండి: <b>Nearest first</b> లేదా <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b> మరియు <b>To</b> ఎంచుకోండి — మధ్యలోని రుణగ్రహీతలు కనిపిస్తారు.</li>
      <li><b>🖨 Print with details</b> తో ప్రింట్ చేయండి. <b>✕ Clear all</b> అన్నింటినీ మొదటిలా చేస్తుంది.</li>
      <li>ఊరి పేరు వేరుగా రాసి ఉంటే <b>Village needed / Village known</b> లో సరిచేయండి.</li>
      <li>మ్యాప్‌లో చూడటానికి <b>🗺 Map</b> నొక్కండి. ప్రతి ఊరి స్థానాన్ని ఒకసారి సెట్ చేయండి. దీనికి ఇంటర్నెట్ కావాలి.</li>
      <li><b>ఫోటో:</b> ప్రతి లోన్‌కు రెండు ఫోటోలు: <b>Owner</b> మరియు <b>Guarantor</b>. <b>+ Add</b> నొక్కండి, లేదా ఫోటో కాపీ చేసి <b>Paste</b> నొక్కండి. PDF లోని ఊరి <b>QR code</b> స్కాన్ చేస్తే దారి తెరుచుకుంటుంది.</li>
      </ul>` },
    ta: { h: '🛣 v1.43 இல் புதியது — Route List', body: `<ul>
      <li><b>Route List</b> திறந்து <b>+ Add route</b> அழுத்தவும். சாலை வரிசையில் ஊர்களை எழுதவும், ஒரு வரிக்கு ஒன்று.</li>
      <li><b>🎯 Around a place</b> — பாவகடாவைச் சுற்றி 50 km க்குள் உள்ள அனைவரையும் காட்டும். km, ஊர் மாற்றலாம். <b>Custom…</b> இல் எந்த km வேண்டுமானாலும் எழுதவும்.</li>
      <li><b>🏘 All villages</b> — எல்லா ஊர்களும் அங்குள்ள அனைவரும், km வரம்பு இல்லை. வரிசை: <b>Nearest first</b> அல்லது <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b>, <b>To</b> தேர்வு செய்யவும் — இடையில் உள்ள கடன் பெற்றவர்கள் தெரிவார்கள்.</li>
      <li><b>🖨 Print with details</b> மூலம் அச்சிடவும். <b>✕ Clear all</b> எல்லாவற்றையும் முதல் நிலைக்கு மாற்றும்.</li>
      <li>ஊர் பெயர் வேறாக எழுதப்பட்டிருந்தால் <b>Village needed / Village known</b> இல் சரிசெய்யவும்.</li>
      <li>வரைபடத்தில் பார்க்க <b>🗺 Map</b> அழுத்தவும். ஒவ்வொரு ஊரின் இடத்தையும் ஒருமுறை அமைக்கவும். இதற்கு இணையம் தேவை.</li>
      <li><b>புகைப்படம்:</b> ஒவ்வொரு கடனுக்கும் இரண்டு புகைப்படங்கள்: <b>Owner</b>, <b>Guarantor</b>. <b>+ Add</b> அழுத்தவும், அல்லது புகைப்படத்தை நகலெடுத்து <b>Paste</b> அழுத்தவும். PDF இல் உள்ள ஊரின் <b>QR code</b> ஸ்கேன் செய்தால் வழி திறக்கும்.</li>
      </ul>` },
    ml: { h: '🛣 v1.43 ൽ പുതിയത് — Route List', body: `<ul>
      <li><b>Route List</b> തുറന്ന് <b>+ Add route</b> അമർത്തുക. റോഡിന്റെ ക്രമത്തിൽ സ്ഥലങ്ങൾ എഴുതുക, ഒരു വരിയിൽ ഒന്ന്.</li>
      <li><b>🎯 Around a place</b> — പാവഗഡയ്ക്ക് ചുറ്റും 50 km ഉള്ളിലുള്ള എല്ലാവരെയും കാണിക്കുന്നു. km, സ്ഥലം മാറ്റാം. <b>Custom…</b> ൽ ഏത് km ഉം എഴുതാം.</li>
      <li><b>🏘 All villages</b> — എല്ലാ സ്ഥലങ്ങളും അവിടുത്തെ എല്ലാവരും, km പരിധിയില്ല. ക്രമം: <b>Nearest first</b> അല്ലെങ്കിൽ <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b>, <b>To</b> തിരഞ്ഞെടുക്കുക — ഇടയിലുള്ള വായ്പക്കാരെ കാണാം.</li>
      <li><b>🖨 Print with details</b> വഴി പ്രിന്റ് ചെയ്യുക. <b>✕ Clear all</b> എല്ലാം ആദ്യത്തെ പോലെയാക്കും.</li>
      <li>സ്ഥലപ്പേര് വ്യത്യസ്തമായി എഴുതിയിട്ടുണ്ടെങ്കിൽ <b>Village needed / Village known</b> ൽ ശരിയാക്കുക.</li>
      <li>മാപ്പിൽ കാണാൻ <b>🗺 Map</b> അമർത്തുക. ഓരോ സ്ഥലവും ഒരിക്കൽ സെറ്റ് ചെയ്യുക. ഇതിന് ഇന്റർനെറ്റ് വേണം.</li>
      <li><b>ഫോട്ടോ:</b> ഓരോ വായ്പയ്ക്കും രണ്ട് ഫോട്ടോ: <b>Owner</b>, <b>Guarantor</b>. <b>+ Add</b> അമർത്തുക, അല്ലെങ്കിൽ ഫോട്ടോ കോപ്പി ചെയ്ത് <b>Paste</b> അമർത്തുക. PDF ലെ സ്ഥലത്തിന്റെ <b>QR code</b> സ്കാൻ ചെയ്താൽ വഴി തുറക്കും.</li>
      </ul>` },
    mr: { h: '🛣 v1.43 मध्ये नवीन — Route List', body: `<ul>
      <li><b>Route List</b> उघडा आणि <b>+ Add route</b> दाबा. रस्त्याच्या क्रमाने गावे लिहा, प्रत्येक ओळीत एक.</li>
      <li><b>🎯 Around a place</b> — पावगडाच्या सभोवती 50 km मधील सर्व कर्जदार दाखवते. km आणि ठिकाण बदलता येते. <b>Custom…</b> मध्ये कोणतेही km लिहा.</li>
      <li><b>🏘 All villages</b> — सर्व गावे आणि तेथील सर्व लोक, km मर्यादा नाही. क्रम निवडा: <b>Nearest first</b> किंवा <b>A to Z</b>.</li>
      <li><b>🛣 Between two places:</b> <b>From</b> आणि <b>To</b> निवडा — मधले सर्व कर्जदार दिसतील.</li>
      <li><b>🖨 Print with details</b> ने प्रिंट करा. <b>✕ Clear all</b> सर्व काही सुरुवातीसारखे करते.</li>
      <li>गावाचे नाव वेगळे लिहिले असेल तर <b>Village needed / Village known</b> मध्ये दुरुस्त करा.</li>
      <li>नकाशावर पाहण्यासाठी <b>🗺 Map</b> दाबा. प्रत्येक गावाचे ठिकाण एकदा सेट करा. यासाठी इंटरनेट लागते.</li>
      <li><b>फोटो:</b> प्रत्येक कर्जाला दोन फोटो: <b>Owner</b> आणि <b>Guarantor</b>. <b>+ Add</b> दाबा, किंवा फोटो कॉपी करून <b>Paste</b> दाबा. PDF मधील गावाचा <b>QR code</b> स्कॅन केल्यास रस्ता उघडतो.</li>
      </ul>` },
  };
  const C = window.HELP_CONTENT || {};
  for (const k of Object.keys(S)) {
    if (C[k] && Array.isArray(C[k].sections)) C[k].sections.splice(1, 0, S[k]);
  }
})();
