# Flex Khata

Cash accounts for a flex / printing-material business. Everything is in one small web app:

- **Parties and products** — parties are grouped Tally-style: customers who take goods on credit are **Sundry Debtors**, suppliers you buy from on credit are **Sundry Creditors**. 150–200 products with HSN code, roll size and rate per sq.ft. A 10 ft roll (3.20 m × 70 m) is 2411 sq.ft; type the number of rolls and sq.ft and amount multiply by themselves. Sq.ft is not compulsory: a standee, frame or any item sold by the piece is simply qty × rate.
- **Delivery challan → cash invoice** — numbered DC-0001, INV-0001…; one click turns a challan into an invoice. PDF for every bill.
- **Payments with bill-wise allocation** (like Tally "Agst Ref"), numbered receipts RC-0001…, receipt PDF.
- **Ledger and due reminders** — balance, oldest due, credit days, who is overdue.
- **Purchase bills** — every supplier bill is entered with the items bought; the items give the amount, go into the Purchase Register and bring the rolls into stock by themselves. The supplier's ledger shows what you owe.
- **Tally-format reports** — Bills Receivable, Bills Payable, Ledger Account (customer or supplier), Sales Register and Purchase Register bill-wise (every entry) or as a monthly summary. PDF and Excel.
- **Stock register (godown)** — stock in from purchase bills, automatic stock out from challans, physical count with shortage flag.
- **Cash book** — who is holding how much cash, handovers, expenses, bank deposits.
- **Activity log** — every add / edit / delete with user name and time. Only an Admin can delete.
- **Backup / restore** as one JSON file, Excel exports of everything.

The screens are in English and work on a computer and on a phone.

---

## 1. Start in one minute (one computer, no internet)

1. Open **`dist/Flex-Khata.html`** in Chrome or Edge (double-click it). That single file is the whole app.
2. *Settings* → fill in the firm name, address and numbering → **Save**.
3. *Settings → Sample data → Load sample data* shows how every screen works. Remove it before real entries.
4. Add your parties and products (Products → **Bulk Import** takes 150–200 lines pasted from Excel).

Where is the data? **In that browser, on that computer.** Nothing is sent anywhere.

- Use the same browser every time. Do not use a private / incognito window.
- If the browser's site data is cleared, or the computer is lost, the data is gone. Take **Export → Backup JSON download** regularly and keep the file on a pen drive or in email. The dashboard reminds you after 7 days.
- To move to another computer: back up here, open the app there, *Export → Restore*.

You can also open `index.html` from the folder instead of the single file — same app, same data.

## 2. Stopping leakage: stock, cash and the log

These three screens exist so that goods and cash cannot move without a record.

**Stock**

1. Do one **Physical Count** to enter what is in the godown today (opening stock).
2. When material arrives, enter the supplier's bill in **Purchases** with the items — the rolls go into stock by themselves and the bill goes to the supplier's account (Sundry Creditors). Use **+ Stock In** only for goods that come without a purchase bill (opening stock, a return from a party).
3. Every challan or direct invoice reduces the stock by itself. An invoice made from a challan does not reduce it twice.
4. Count again every week. The app compares your count with the book stock. If rolls are missing it shows **Short** in red, on the Stock screen and on the dashboard, with the value at sale rate.
5. Goods that leave without a sale (damage, sample) go in **Stock Out (not a sale)** with a reason. Anything else that is missing left without a challan.

**Cash book**

- Each cash payment is saved with **Cash received by**. The cash stays in that person's name.
- It moves only with an entry: **Handover** (to another person), **Cash Out / Expense**, or a bank deposit.
- "Cash with each person" shows who should be holding how much right now.
- Names come from the users (Settings → Users) and from *Settings → People who handle cash*.

**Activity log and numbers**

- Every bill, payment, stock and cash entry that is added, edited or deleted is listed with user and time. An edit shows what changed (for example `total 26521 → 27000`).
- Only an **Admin** can delete. Staff can add and edit.
- *Stock → Number check* lists missing challan, invoice and receipt numbers. A missing number means a saved bill was deleted.
- Give every party a receipt (Payment → PDF) and send the ledger now and then (Ledger → Copy as text → WhatsApp). A party who paid cash that is not in the ledger will tell you.

The PIN login records *who* made an entry. It is not a lock: anyone who can open the app on that computer can open the data. For real access control use cloud sync (section 3), where every person signs in with their own email and password.

## 3. Use on several devices (cloud sync)

With a Firebase project the same books open on every phone and PC that signs in. An entry made on one device shows up on the others, and the app keeps taking entries if the internet drops (it syncs when it is back).

Do this once:

1. Go to <https://console.firebase.google.com> → **Create a project**.
2. **Authentication** → *Sign-in method* → enable **Email/Password**. Then *Users* → **Add user** for each person (email + password).
3. Authentication → *Settings* → *User actions* → switch **off** "Enable create (sign-up)", so nobody can make their own login.
4. **Firestore Database** → **Create database** (production mode, a location in India such as `asia-south1`).
5. Open **`firestore.rules`** from this folder in Notepad, replace the two example emails with your users' emails and save. Then Firestore → *Rules* → paste the whole file → **Publish**. Only those emails can read or write. The activity log can be added to but never changed.
6. Project settings → *Your apps* → **Web app** (`</>`) → register → copy the `firebaseConfig` values into **`js/config.js`** (an example is inside the file).
7. Put the folder on any web host with **https**. With Firebase Hosting:

   ```
   npm install -g firebase-tools
   firebase login
   firebase use --add              # pick your project
   firebase deploy --only hosting
   ```

   (`firebase.json` is already set up; it uploads the app, not the tests. A plain `firebase deploy` also publishes `firestore.rules` from this folder, so keep the emails in that file correct.)
8. Open the web address, sign in, and *Export → Restore* your backup file to bring the existing data in.

Menu names in the Firebase console change from time to time; the official guide is at <https://firebase.google.com/docs/web/setup>.

Notes

- The values in `js/config.js` are not secret. The data is protected by the login and by `firestore.rules`.
- To add a person later: add the user in Authentication **and** add the email in the rules (console and the `firestore.rules` file).
- On a phone, open the address in Chrome → menu → **Add to Home screen**.
- Check the Firebase pricing page for the current free limits. This app reads the whole book when it opens, so a busy firm with several years of bills may need the pay-as-you-go plan.
- `dist/Flex-Khata.html` (the single file) always works in "this computer" mode. Cloud sync needs the full folder on a web host.

## 4. Coming from the earlier version of Flex Khata

In the old app: *Export → Backup JSON download*. In this app: *Export → Restore* and pick that file.
Parties, products, bills, payments and purchase bills come in and numbering continues from where it was. On a fresh install the firm name, address and users are taken over as well. Restore never overwrites — it only adds what is missing — so it is safe to run twice.

Old payments have no receipt number and no "cash received by"; in the cash book they sit with the user who entered them (or "Office").

## 5. What is in the folder

```
index.html              the page
css/                    styles, bundled fonts
js/config.js            <- the only file you normally edit (cloud sync settings)
js/store.js             storage: this computer (IndexedDB) or Firebase
js/core.js              shared helpers, navigation
js/engine.js            ledger arithmetic: debit / credit / bill-wise pending / overdue
js/data.js              saving, deleting, admin check, activity log, file download
js/views.js             dashboard and list screens
js/customers.js  products.js  bills.js  payments.js  ledger.js  purchases.js
js/stock.js             stock register and physical count
js/cash.js              cash book
js/reports.js           Tally-format reports
js/pdf.js  export.js    PDF and Excel
js/users.js  log.js  settings.js  samples.js  cloud.js  boot.js
vendor/                 PDF, Excel and Firebase libraries (no CDN links; versions in vendor/VERSIONS.txt)
fonts/  icons/  manifest.webmanifest
firestore.rules  firebase.json      cloud sync: who may open the books, hosting
dist/Flex-Khata.html    the whole app in one file
tools/                  serve.js (local web server), build-single.js, vendor.js
tests/                  calculation tests and browser tests
```

There is no build step: the browser runs the files as they are.

## 6. For the developer

```
npm install            # only needed for tests, formatting and re-bundling libraries
npm start              # http://localhost:8080
npm run test:unit      # ledger, stock and cash arithmetic against hand-worked cases
npm run test:e2e       # real Chrome: bills, payments, reports, PDF / Excel, backup, users, phone layout, single file
npm run test:cloud     # sign-in and sync (needs the Firebase login emulator, see the top of tests/cloud.test.js)
npm run build          # rebuild dist/Flex-Khata.html after changing anything
npm run vendor         # copy libraries and fonts again after a version bump
```

Set `CHROME_PATH` if Chrome is not in the usual place.

Data model (same names in IndexedDB and Firestore): `customers`, `products`, `docs` (challans and invoices), `payments`, `purchases`, `stock`, `cash`, `log`, and one document `meta/settings`.

What the cloud tests cover: the real Firebase login against the emulator; sync and numbering against a stand-in database; and the real Firestore library working with no connection. The security rules and live sync have to be tried once on your own Firebase project before staff start using it — sign in on two devices, save a challan on one, see it on the other, and confirm that an email not in the rules is refused.

## 7. Limits to know

- **PDFs print English letters and numbers only.** A party or product name typed in Hindi / Marathi shows correctly on screen and in Excel, but not in a PDF.
- **One firm, one book.** There is no financial-year closing; reports take any date range.
- **Purchase payments** are kept as "paid so far" on each supplier bill; there is no separate payment voucher for suppliers, so the cash book does not show money paid to suppliers.
- **Cut pieces** (products sold per sq.ft) are stocked in sq.ft on their own; opening a roll for cutting is not linked to the roll's stock. Enter a "Stock Out" for the roll and a "Stock In" in sq.ft if you want both to tally.
- The bundled Excel library (`xlsx` 0.18.5) is used only to *write* files. Do not start using it to read spreadsheets from outside without updating it.
- Use Chrome or Edge; that is where the app is tested.
