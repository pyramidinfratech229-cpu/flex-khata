// End-to-end tests in a real browser — run with:  npm run test:e2e
// Needs Chrome. Set CHROME_PATH if it is not in the usual place.
const test = require('node:test');
const assert = require('node:assert');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const XLSX = require('xlsx');

const ROOT = path.join(__dirname, '..');
const PORT = 8123;
const URL = `http://127.0.0.1:${PORT}/`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fk-e2e-'));
let server, browser;

const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const pdfText = (file) => execFileSync('pdftotext', ['-layout', file, '-']).toString();

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') page.errors.push(m.text());
  });
  page.on('pageerror', (e) => page.errors.push('PAGE ERROR: ' + e.message));
  await page.goto(opts.url || URL);
  await page.waitForFunction(() => S.ready === true);
  return page;
}
const go = async (page, view) => {
  await page.evaluate((v) => {
    location.hash = '#' + v;
  }, view);
  await page.waitForSelector(`#v-${view}.on`);
};
const text = (page, sel) => page.locator(sel).innerText();
const pickParty = async (page, input, name) => {
  await page.fill(input, name.slice(0, 5));
  await page.locator(`${input}-list li`, { hasText: name }).first().click();
};
// one item line on the challan screen, or on the purchase screen with host 'pu-lines' (rate: override the product's rate)
const fillLine = async (page, n, product, qty, host = 'ch-lines', rate) => {
  const line = page.locator(`#${host} .line`).nth(n);
  await line.locator('.l-name').fill(product.slice(0, 6));
  await line.locator('ul li', { hasText: product }).first().click();
  await line.locator('.l-qty').fill(String(qty));
  if (rate !== undefined) await line.locator('.l-rate').fill(String(rate));
};
// the row of one bill in the "Recent challans & invoices" list (a challan row can mention its invoice number too)
const billRow = (page, no) =>
  page.locator('#chalTable tbody tr', { has: page.locator('td:first-child b', { hasText: new RegExp('^' + no + '$') }) });
const download = async (page, action, name) => {
  const [dl] = await Promise.all([page.waitForEvent('download'), action()]);
  const file = path.join(TMP, name || dl.suggestedFilename());
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename() };
};
// pop-up forms put the cursor in their first field a moment after opening — wait for that before typing
const formReady = (page, id) => page.waitForFunction((i) => document.activeElement && document.activeElement.id === i, id);
const addCustomer = async (page, company, extra = {}) => {
  await go(page, 'customers');
  await page.click('#v-customers button:has-text("+ New Customer")');
  await formReady(page, 'f-company');
  await page.fill('#f-company', company);
  if (extra.credit !== undefined) await page.fill('#f-credit', String(extra.credit));
  if (extra.opening !== undefined) await page.fill('#f-opening', String(extra.opening));
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
};
const addRollProduct = async (page, name, rate) => {
  await go(page, 'products');
  await page.click('#v-products button:has-text("+ New Product")');
  await formReady(page, 'f-pname');
  await page.fill('#f-pname', name);
  await page.fill('#f-hsn', '3921');
  await page.fill('#f-wm', '3.20');
  await page.fill('#f-lm', '70');
  assert.equal(await page.inputValue('#f-sqft'), '2411', '3.20 m × 70 m roll must give 2411 sq.ft');
  await page.fill('#f-rate', String(rate));
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
};
const saveBill = async (page, kind, party, lines) => {
  await go(page, 'challan');
  await page.click(`#kindSeg button[data-k="${kind}"]`);
  await pickParty(page, '#ch-cust', party);
  for (let i = 0; i < lines.length; i++) await fillLine(page, i, lines[i][0], lines[i][1]);
  const total = await text(page, '#ch-total');
  await page.click('#ch-save');
  await page.waitForFunction(() => /saved/.test(document.getElementById('ch-status').textContent));
  return { total, status: await text(page, '#ch-status') };
};

test.before(async () => {
  server = spawn(process.execPath, [path.join(ROOT, 'tools', 'serve.js'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res) => server.stdout.once('data', res));
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: 'chrome' },
  );
});
test.after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});

let backupFile; // produced by the main flow, used by the restore test

test('main flow: party → product → challan → invoice → payment → ledger → reports → files → stock → cash → log', async (t) => {
  const page = await open();

  await t.test('starts clean, storing on this computer', async () => {
    assert.match(await text(page, '#railFoot'), /0 parties · 0 products · 0 bills/);
    assert.match(await text(page, '#railFoot'), /Saved on this computer/);
  });

  await t.test('firm settings are saved and shown', async () => {
    await go(page, 'settings');
    await page.fill('#st-name', 'Test Flex Traders');
    await page.fill('#st-addr', 'Plot 1, MIDC\nNavi Mumbai');
    await page.fill('#st-holders', 'Partner A');
    await page.click('#v-settings button:has-text("Save") >> nth=0');
    await page.waitForFunction(() => document.getElementById('brandSub').textContent === 'Test Flex Traders');
  });

  await t.test('customer and 10 ft roll product', async () => {
    await addCustomer(page, 'Alpha Signs', { credit: 10 });
    await addRollProduct(page, 'Normal Flex 10ft 280 GSM', 5.5);
    assert.match(await text(page, '#prodTable tbody'), /2,411/);
    assert.match(await text(page, '#prodTable tbody'), /₹13,261/); // roll price 2411 × 5.5 = 13,260.5
  });

  await t.test('challan: 2 rolls × 2411 sq.ft × ₹5.50 = ₹26,521, number DC-0001', async () => {
    const r = await saveBill(page, 'DC', 'Alpha Signs', [['Normal Flex 10ft 280 GSM', 2]]);
    assert.equal(r.total, '₹26,521');
    assert.match(r.status, /DC-0001 saved/);
    assert.equal(await page.inputValue('#ch-no'), 'DC-0002'); // counter moved
    assert.match(await text(page, '#chalTable tbody tr >> nth=0'), /4,822/);
  });

  await t.test('make invoice from the challan: INV-0001, challan becomes "Billed", nothing is counted twice', async () => {
    await page.click('#chalTable button:has-text("Make Invoice")');
    await page.click('#ch-save');
    await page.waitForFunction(() => /INV-0001 saved/.test(document.getElementById('ch-status').textContent));
    assert.match(await text(page, '#chalTable tbody'), /Billed → INV-0001/);
    await go(page, 'ledger');
    await pickParty(page, '#lg-cust', 'Alpha Signs');
    assert.equal(await text(page, '#lg-debit'), '₹26,521');
    assert.equal(await text(page, '#lg-bal'), '₹26,521');
    assert.equal(await text(page, '#lg-sqft'), '4,822');
  });

  await t.test('payment ₹10,000 cash, auto-allocated to the oldest bill, receipt RC-0001', async () => {
    await go(page, 'payment');
    assert.equal(await page.inputValue('#pm-no'), 'RC-0001');
    await pickParty(page, '#pm-cust', 'Alpha Signs');
    await page.fill('#pm-amt', '10000');
    await page.click('button:has-text("Auto-fill oldest first")');
    assert.equal(await text(page, '#pm-alloc-sum'), '₹10,000');
    await page.click('#pm-save');
    await page.waitForFunction(() => /RC-0001 saved/.test(document.getElementById('pm-status').textContent));
    assert.match(await text(page, '#payTable tbody tr >> nth=0'), /RC-0001/);
    assert.match(await text(page, '#payTable tbody tr >> nth=0'), /with Office/);
    await go(page, 'ledger');
    assert.equal(await text(page, '#lg-credit'), '₹10,000');
    assert.equal(await text(page, '#lg-bal'), '₹16,521');
    assert.match(await text(page, '#lg-pend-table tbody'), /INV-0001/);
    assert.match(await text(page, '#lg-pend-table tbody'), /₹16,521/);
    assert.match(await text(page, '#lg-table tbody'), /against INV-0001 ₹10,000/);
  });

  await t.test('dashboard totals', async () => {
    await go(page, 'dashboard');
    assert.equal(await text(page, '#t-out'), '₹16,521');
    assert.equal(await text(page, '#t-coll'), '₹10,000');
    assert.equal(await text(page, '#t-cash'), '₹10,000');
    assert.equal(await text(page, '#t-sqft'), '4,822');
    assert.equal(await text(page, '#t-chal-amt'), '₹26,521'); // challan + its invoice on the same day: amount once
    assert.match(await text(page, '#dueList'), /Alpha Signs/);
  });

  await t.test('Tally-format reports', async () => {
    await go(page, 'reports');
    assert.match(await text(page, '#rp-head'), /Test Flex Traders/);
    assert.match(await text(page, '#rp-head'), /Bills Receivable/);
    assert.match(await text(page, '#rp-table tbody'), /INV-0001\s+Alpha Signs\s+₹16,521/);
    assert.match(await text(page, '#rp-table tfoot'), /Grand Total\s+₹16,521/);
    await page.click('#rpSeg button[data-r="sales"]');
    // bill-wise (every entry) by default, monthly summary on request
    assert.match(await text(page, '#rp-table tbody'), /INV-0001\s+Alpha Signs\s+Sales\s+4,822\s+₹26,521/);
    assert.match(await text(page, '#rp-table tfoot'), /Grand Total\s+4,822\s+₹26,521/);
    await page.selectOption('#rp-view', 'month');
    assert.match(await text(page, '#rp-table tfoot'), /Grand Total\s+₹26,521\s+₹26,521/);
    await page.selectOption('#rp-view', 'all');
    await page.click('#rpSeg button[data-r="ledger"]');
    await pickParty(page, '#rp-cust', 'Alpha Signs');
    const led = await text(page, '#rp-table');
    assert.match(led, /To Sales\s+Sales\s+INV-0001\s+₹26,521/);
    assert.match(led, /By Cash\s+Receipt\s+₹10,000/);
    assert.match(led, /Closing Balance\s+₹16,521/);
  });

  await t.test('files: invoice PDF, receipt PDF, ledger Excel, report PDF, backup', async () => {
    await go(page, 'challan');
    const inv = await download(page, () => billRow(page, 'INV-0001').locator('button:has-text("PDF")').click());
    assert.equal(inv.name, 'INV-0001.pdf');
    const invText = pdfText(inv.file);
    for (const want of [
      'Test Flex Traders',
      'CASH INVOICE',
      'INV-0001',
      'Alpha Signs',
      'Normal Flex 10ft 280 GSM',
      '3921',
      '4,822',
      '26,521.00',
      'Against challan: DC-0001',
      'Total due',
    ])
      assert.ok(invText.includes(want), 'invoice PDF should contain ' + want);

    await go(page, 'payment');
    const rc = await download(page, () =>
      page.locator('#payTable tbody tr', { hasText: 'RC-0001' }).locator('button:has-text("PDF")').click(),
    );
    const rcText = pdfText(rc.file);
    for (const want of ['PAYMENT RECEIPT', 'RC-0001', 'Alpha Signs', '10,000.00', 'INV-0001', 'Balance after this payment: Rs 16,521.00'])
      assert.ok(rcText.includes(want), 'receipt PDF should contain ' + want);

    await go(page, 'ledger');
    const lx = await download(page, () => page.click('#lg-xlsx'));
    const rows = XLSX.utils.sheet_to_json(XLSX.readFile(lx.file).Sheets.Ledger, { header: 1 });
    assert.deepEqual(rows.find((r) => r[1] === 'Closing Balance').slice(2), [26521, 10000, 16521]);

    await go(page, 'reports');
    await page.click('#rpSeg button[data-r="recv"]');
    const rp = await download(page, () => page.click('#v-reports .actions button:has-text("PDF")'));
    assert.ok(pdfText(rp.file).includes('Bills Receivable'));

    await go(page, 'export');
    const bk = await download(page, () => page.click('button:has-text("Backup JSON download")'));
    const j = JSON.parse(fs.readFileSync(bk.file, 'utf8'));
    assert.equal(j.settings.name, 'Test Flex Traders');
    assert.equal(Object.keys(j.docs).length, 2);
    assert.equal(Object.keys(j.payments).length, 1);
  });

  await t.test('stock: opening count 10, challan for 3 → book 7, count 6 → 1 roll short is flagged', async () => {
    await go(page, 'stock');
    await page.click('button:has-text("Physical Count")');
    await page.fill('#f-rows input', '10');
    await page.click('#f-save');
    await page.waitForSelector('#modalHost h3:has-text("Count saved")');
    assert.match(await text(page, '#modalHost'), /Opening stock/);
    await page.click('#modalHost button:has-text("Close")');
    assert.match(await text(page, '#skTable tbody'), /10\s+rolls/);

    const r = await saveBill(page, 'DC', 'Alpha Signs', [['Normal Flex 10ft 280 GSM', 3]]);
    assert.match(r.status, /DC-0002 saved/);
    await go(page, 'stock');
    assert.match(await text(page, '#skTable tbody'), /7\s+rolls/);

    await page.click('button:has-text("Physical Count")');
    assert.match(await text(page, '#f-rows'), /\b7\b/); // book stock shown beside the input
    await page.fill('#f-rows input', '6');
    await page.click('#f-save');
    await page.waitForSelector('#modalHost h3:has-text("Count saved")');
    assert.match(await text(page, '#modalHost'), /1 product is short/);
    assert.match(await text(page, '#modalHost'), /Short 1/);
    await page.click('#modalHost button:has-text("Close")');
    assert.equal(await text(page, '#sk-short'), '1');
    assert.match(await text(page, '#sk-short-val'), /₹13,261/);
    assert.equal(await text(page, '#railNav a[data-v="stock"] .pill'), '1');
    await go(page, 'dashboard');
    assert.match(await text(page, '#dashAlerts'), /1 product short in the last physical count/);

    await go(page, 'stock');
    await page.click('#skTable button:has-text("History")');
    const hist = await text(page, '#modalHost');
    assert.match(hist, /DC-0002 · Alpha Signs/);
    assert.match(hist, /book 7 · short 1/);
    await page.click('#modalHost button:has-text("Close")');
  });

  await t.test('cash book: cash out and handover', async () => {
    await go(page, 'cash');
    assert.equal(await text(page, '#cb-total'), '₹10,000');
    await page.click('button:has-text("Cash Out / Expense")');
    await formReady(page, 'f-amt');
    await page.fill('#f-amt', '2000');
    await page.fill('#f-party', 'Tempo');
    await page.click('#f-save');
    await page.waitForSelector('#modalHost:empty', { state: 'attached' });
    assert.equal(await text(page, '#cb-total'), '₹8,000');

    await page.click('button:has-text("Handover")');
    await formReady(page, 'f-amt');
    await page.fill('#f-amt', '5000');
    await page.selectOption('#f-to', 'Partner A');
    await page.click('#f-save');
    await page.waitForSelector('#modalHost:empty', { state: 'attached' });
    assert.equal(await text(page, '#cb-total'), '₹8,000'); // a handover does not change the total
    const holders = await text(page, '#cbHolders tbody');
    assert.match(holders, /Office\s+₹10,000\s+₹7,000\s+₹3,000/);
    assert.match(holders, /Partner A\s+₹5,000\s+₹0\s+₹5,000/);
    assert.match(await text(page, '#cbTable tfoot'), /Closing balance\s+₹15,000\s+₹7,000\s+₹8,000/);
    const cb = await download(page, () => page.click('#v-cash .actions button:has-text("Excel")'));
    const rows = XLSX.utils.sheet_to_json(XLSX.readFile(cb.file).Sheets['Cash Book'], { header: 1 });
    assert.deepEqual(rows.find((r) => r[1] === 'Closing balance').slice(3), [15000, 7000, 8000]);
  });

  await t.test('delete a challan: recorded in the log and caught by the number check', async () => {
    await go(page, 'challan');
    await billRow(page, 'DC-0002').locator('button.danger').click();
    await page.click('#f-del');
    await page.waitForSelector('#modalHost:empty', { state: 'attached' });
    await go(page, 'stock');
    assert.match(await text(page, '#skGaps'), /Challans: DC-0001 to DC-0002 — 1 number missing: DC-0002/);
    assert.match(await text(page, '#skGaps'), /Invoices: INV-0001 to INV-0001 — no gaps/);
    await go(page, 'log');
    const log = await text(page, '#logTable tbody');
    assert.match(log, /Deleted\s+Bill: DC-0002 \(Delivery Challan\) · Alpha Signs · ₹39,782/);
    assert.match(log, /Added\s+Bill: DC-0001 \(Delivery Challan\) · Alpha Signs · ₹26,521/);
    assert.match(log, /Added\s+Payment: RC-0001 · Alpha Signs · ₹10,000 · Cash \(with Office\)/);
    assert.match(log, /Physical count on .* — SHORT: Normal Flex 10ft 280 GSM 1/);
  });

  await t.test('editing a bill is logged with what changed', async () => {
    await go(page, 'challan');
    await billRow(page, 'INV-0001').locator('button:has-text("Edit")').click();
    await page.fill('#ch-freight', '479');
    await page.click('#ch-save');
    await page.waitForFunction(() => /INV-0001 saved/.test(document.getElementById('ch-status').textContent));
    await go(page, 'log');
    assert.match(
      await text(page, '#logTable tbody tr >> nth=0'),
      /Edited\s+Bill: INV-0001 .* ₹27,000 .* — freight 0 → 479; total 26521 → 27000/,
    );
    await go(page, 'ledger');
    assert.equal(await text(page, '#lg-bal'), '₹17,000');
  });

  await t.test('data is still there after closing and reopening the page', async () => {
    await go(page, 'export');
    const bk = await download(page, () => page.click('button:has-text("Backup JSON download")'), 'backup-main.json');
    backupFile = bk.file;
    await page.reload();
    await page.waitForFunction(() => S.ready === true && Object.keys(S.docs).length === 2);
    assert.equal(await text(page, '#t-out'), '₹17,000');
    assert.equal(await text(page, '#brandSub'), 'Test Flex Traders');
    assert.equal(await page.inputValue('#ch-no'), 'DC-0003');
  });

  assert.deepEqual(page.errors, [], 'no errors in the browser console');
  await page.context().close();
});

test('backup → restore on a fresh computer gives the same books and continues the numbering', async () => {
  const page = await open();
  await go(page, 'export');
  await page.setInputFiles('#restoreFile', backupFile);
  await page.waitForFunction(() => /records restored/.test(document.getElementById('ex-status').textContent));
  assert.match(await text(page, '#ex-status'), /^\d+ records restored$/);
  await go(page, 'dashboard');
  assert.equal(await text(page, '#t-out'), '₹17,000');
  assert.equal(await text(page, '#t-cash'), '₹8,000');
  assert.equal(await text(page, '#brandSub'), 'Test Flex Traders');
  assert.equal(await page.inputValue('#ch-no'), 'DC-0003');
  assert.equal(await page.inputValue('#pm-no'), 'RC-0002');
  await go(page, 'stock');
  assert.equal(await text(page, '#sk-short'), '1');
  // restoring the same file again adds nothing
  await go(page, 'export');
  await page.setInputFiles('#restoreFile', backupFile);
  await page.waitForFunction(() => document.getElementById('ex-status').textContent === '0 records restored');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('a backup made by the earlier version of the app loads correctly', async () => {
  const d = today();
  const old = {
    exported: new Date().toISOString(),
    settings: {
      name: 'Old Firm',
      addr: '',
      phone: '',
      gst: '',
      prefix: 'DC',
      next: 8,
      iprefix: 'INV',
      inext: 3,
      credit: 15,
      bank: '',
      note: '',
      pnext: 2,
      users: [],
    },
    customers: {
      c1: {
        id: 'c1',
        company: 'Old Party',
        name: '',
        phone: '',
        gst: '',
        city: '',
        addr: '',
        credit: null,
        opening: 5000,
        openingDate: d,
        note: '',
        created: d,
      },
    },
    products: {
      p1: { id: 'p1', name: 'Old Roll', type: 'Flex', hsn: '3921', desc: '', unit: 'roll', sqft: 2411, rate: 6, widthM: 3.2, lengthM: 70 },
    },
    docs: {
      dc7: {
        id: 'dc7',
        kind: 'DC',
        no: 'DC-0007',
        by: 'Ramesh',
        date: d,
        cust: 'c1',
        vehicle: '',
        addr: '',
        note: '',
        items: [
          { pid: 'p1', name: 'Old Roll', desc: '', hsn: '3921', unit: 'roll', qty: 1, per: 2411, sqft: 2411, rate: 6, amount: 14466 },
        ],
        sub: 14466,
        disc: 0,
        freight: 0,
        total: 14466,
        created: new Date().toISOString(),
      },
    },
    payments: {
      pm1: {
        id: 'pm1',
        by: 'Ramesh',
        cust: 'c1',
        date: d,
        amount: 4000,
        mode: 'Cash',
        note: '',
        against: [{ id: 'opening', amount: 4000 }],
        created: new Date().toISOString(),
      },
    },
    purchases: {},
  };
  const file = path.join(TMP, 'old-backup.json');
  fs.writeFileSync(file, JSON.stringify(old));
  const page = await open();
  await go(page, 'export');
  await page.setInputFiles('#restoreFile', file);
  await page.waitForFunction(() => /records restored/.test(document.getElementById('ex-status').textContent));
  await go(page, 'ledger');
  await pickParty(page, '#lg-cust', 'Old Party');
  assert.equal(await text(page, '#lg-bal'), '₹15,466'); // 5,000 + 14,466 − 4,000
  assert.match(await text(page, '#lg-pend-table tbody'), /Opening[\s\S]*₹1,000[\s\S]*DC-0007[\s\S]*₹14,466/);
  assert.equal(await text(page, '#brandSub'), 'Old Firm');
  assert.equal(await page.inputValue('#ch-no'), 'DC-0008');
  await go(page, 'cash');
  assert.match(await text(page, '#cbHolders tbody'), /Ramesh\s+₹4,000/); // old cash payment sits with the person who entered it
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('users: Staff cannot delete or see PINs, Admin can', async () => {
  const page = await open();
  await go(page, 'settings');
  await page.click('#st-sample-load');
  await page.waitForFunction(() => Object.keys(S.docs).length === 6);
  for (const [name, pin, role] of [
    ['Owner', '1111', 'Admin'],
    ['Clerk', '2222', 'Staff'],
  ]) {
    await page.fill('#u-name', name);
    await page.fill('#u-pin', pin);
    await page.selectOption('#u-role', role);
    await page.click('button:has-text("+ Add user")');
  }
  await page.click('button:has-text("Save users")');
  await page.waitForSelector('#loginHost .login'); // login is asked straight away

  await page.click('#loginHost .users button:has-text("Clerk")');
  await page.fill('#login-pin', '9999');
  await page.click('#loginHost button:has-text("Login")');
  assert.equal(await text(page, '#login-status'), 'Wrong PIN');
  await page.fill('#login-pin', '2222');
  await page.click('#loginHost button:has-text("Login")');
  await page.waitForSelector('#loginHost:empty', { state: 'attached' });

  await go(page, 'challan');
  await page.locator('#chalTable tbody tr >> nth=0').locator('button.danger').click();
  assert.match(await text(page, '#toastHost'), /Only an Admin can delete/);
  assert.equal(await page.evaluate(() => Object.keys(S.docs).length), 6);
  await go(page, 'settings');
  assert.ok(await page.locator('#usersCard').isHidden());
  assert.ok(await page.locator('#usersLocked').isVisible());
  await page.fill('#st-name', 'Hacked');
  await page.click('#v-settings button:has-text("Save") >> nth=0');
  assert.match(await text(page, '#st-status'), /Only an Admin/);

  // a payment entered by the clerk is in the clerk's name
  await go(page, 'payment');
  await pickParty(page, '#pm-cust', '(Sample) New Era Signs');
  await page.fill('#pm-amt', '5000');
  assert.equal(await page.inputValue('#pm-recv'), 'Clerk');
  await page.click('#pm-save');
  await page.waitForFunction(() => /RC-0001 saved/.test(document.getElementById('pm-status').textContent));
  await go(page, 'cash');
  assert.match(await text(page, '#cbHolders tbody'), /Clerk\s+₹5,000\s+₹0\s+₹5,000/);

  await page.click('#railFoot a:has-text("Logout")');
  await page.click('#loginHost .users button:has-text("Owner")');
  await page.fill('#login-pin', '1111');
  await page.click('#loginHost button:has-text("Login")');
  await page.waitForSelector('#loginHost:empty', { state: 'attached' });
  await go(page, 'challan');
  await page.locator('#chalTable tbody tr >> nth=0').locator('button.danger').click();
  await page.click('#f-del');
  await page.waitForFunction(() => Object.keys(S.docs).length === 5);
  await go(page, 'log');
  const log = await text(page, '#logTable tbody');
  assert.match(log, /Owner\s+Deleted/);
  assert.match(log, /Clerk\s+Added\s+Payment: RC-0001/);
  assert.match(log, /Clerk logged in/);

  // the login survives a reload in the same tab, with the right role
  await page.reload();
  await page.waitForFunction(() => S.ready === true && curUser && curUser.role === 'Admin');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('phone layout: bottom tabs and the More menu reach every screen', async () => {
  const page = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  assert.ok(await page.locator('#tabBar').isVisible());
  assert.ok(await page.locator('.rail').isHidden());
  await page.click('#tabMore');
  const more = await text(page, '#modalHost');
  for (const name of ['Parties', 'Products', 'Purchases', 'Stock', 'Cash Book', 'Export', 'Activity Log', 'Settings'])
    assert.ok(more.includes(name), 'More menu should list ' + name);
  await page.click('#modalHost button:has-text("Stock")');
  await page.waitForSelector('#v-stock.on');
  assert.ok(await page.locator('#tabMore.on').isVisible());
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, 'page should not scroll sideways on a phone (overflow ' + overflow + 'px)');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('other screens: purchases, bulk product import, stock in / out with edit, cash entry edit, deleting a party', async () => {
  const page = await open();
  await go(page, 'settings');
  await page.click('#st-sample-load');
  await page.waitForFunction(() => Object.keys(S.docs).length === 6);
  assert.ok(await page.locator('#st-sample').isEnabled(), 'Remove sample data is available right after loading');

  // purchase bill by amount only, for a new supplier name → the supplier is created under Sundry Creditors
  await go(page, 'purchases');
  await page.fill('#pu-sup', 'ABC Flex Mart');
  await page.fill('#pu-amt', '50000');
  await page.fill('#pu-paid', '20000');
  await page.click('#pu-save');
  await page.waitForFunction(() => Object.keys(S.purchases).length === 3);
  assert.match(await text(page, '#puTable tbody'), /PB-0001\s+ABC Flex Mart\s+₹50,000\s+₹20,000\s+₹30,000/);
  const abc = await page.evaluate(() => Object.values(S.customers).find((c) => c.company === 'ABC Flex Mart'));
  assert.equal(abc.group, 'creditor');
  // purchase bill with items: 4 rolls × 2411 sq.ft × ₹4.20 = ₹40,504.80 and the rolls go into stock
  const FLEX = '(Sample) Normal Flex 10 ft Roll 280 GSM';
  await pickParty(page, '#pu-sup', '(Sample) Flex Supplier Pvt. Ltd.');
  await page.fill('#pu-ref', 'LP/777');
  await fillLine(page, 0, FLEX, 4, 'pu-lines', 4.2);
  assert.equal(await page.inputValue('#pu-amt'), '40504.8');
  await page.click('#pu-save');
  await page.waitForFunction(() => Object.keys(S.purchases).length === 4);
  assert.match(await text(page, '#pu-status'), /LP\/777 saved · goods added to stock/);
  assert.match(
    await text(page, '#puTable tbody'),
    /LP\/777[\s\S]*\(Sample\) Flex Supplier Pvt\. Ltd\.\s+\(Sample\) Normal Flex 10 ft Roll 280 GSM ×4 · 9,644 sq\.ft\s+₹40,505/,
  );
  await go(page, 'reports');
  await page.click('#rpSeg button[data-r="pay"]');
  assert.match(await text(page, '#rp-table tbody'), /ABC Flex Mart\s+₹30,000/);
  assert.match(await text(page, '#rp-table tfoot'), /Grand Total\s+₹4,21,767/); // 2,50,000 + 1,01,262 + 30,000 + 40,505
  await page.click('#rpSeg button[data-r="purchase"]');
  assert.match(
    await text(page, '#rp-table tbody'),
    /S-PB-02\s+\(Sample\) Flex Supplier Pvt\. Ltd\.\s+LP\/01301\s+\(Sample\) Normal Flex 10 ft Roll 280 GSM ×10\s+24,110\s+₹1,01,262/,
  );
  // the supplier's ledger: bills on the credit side, payable balance
  await page.click('#rpSeg button[data-r="ledger"]');
  await pickParty(page, '#rp-cust', '(Sample) Flex Supplier Pvt. Ltd.');
  const sled = await text(page, '#rp-table');
  assert.match(sled, /By Purchase\s+Purchase\s+LP\/01234\s+₹4,50,000/);
  assert.match(sled, /To Cash \/ Bank\s+Payment\s+₹2,00,000/);
  assert.match(sled, /Closing Balance\s+₹3,91,767/);
  await go(page, 'ledger');
  await pickParty(page, '#lg-cust', '(Sample) Flex Supplier Pvt. Ltd.');
  assert.equal(await text(page, '#lg-bal'), '₹3,91,767');
  assert.match(await text(page, '#lg-bal-l'), /payable/i);
  // parties screen: both groups, with the right balances
  await go(page, 'customers');
  assert.match(
    await text(page, '#custSummary'),
    /Sundry Debtors\s+4 parties · receivable ₹83,574\s+Sundry Creditors\s+2 suppliers · payable ₹4,21,767/,
  );
  await page.selectOption('#custFilter', 'creditor');
  assert.match(await text(page, '#custTable tbody'), /ABC Flex Mart\s+Creditor[\s\S]*₹30,000\s+you owe/);
  assert.doesNotMatch(await text(page, '#custTable tbody'), /New Era Signs/);
  await page.selectOption('#custFilter', 'all');

  // bulk import
  await go(page, 'products');
  await page.click('button:has-text("Bulk Import")');
  await page.fill(
    '#f-bulk',
    'Name, Type, HSN, Sold by, Sq.ft per roll, Rate\nVinyl Roll 5ft, Vinyl, 3919, roll, 1614, 9\nEyelet Big, Accessory, 8308, pcs, , 200',
  );
  await page.click('#f-save');
  await page.waitForFunction(() => Object.keys(S.products).length === 7);
  assert.match(await text(page, '#prodTable tbody'), /Vinyl Roll 5ft\s+Vinyl\s+3919[\s\S]*1,614[\s\S]*₹14,526/);

  // stock in, stock out, edit the stock in — the 4 rolls bought above are already in (24 counted yesterday + 4)
  const flexRow = () => text(page, `#skTable tbody tr:has-text("${FLEX}")`);
  await go(page, 'stock');
  assert.match(await flexRow(), /28\s+rolls/);
  await page.click('button:has-text("+ Stock In")');
  await formReady(page, 'f-prod');
  await page.fill('#f-prod', FLEX);
  await page.fill('#f-qty', '5');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
  assert.match(await flexRow(), /33\s+rolls/);
  await page.click('button:has-text("Stock Out (not a sale)")');
  await formReady(page, 'f-prod');
  await page.fill('#f-prod', FLEX);
  await page.fill('#f-qty', '1');
  await page.selectOption('#f-head', 'Damaged');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
  assert.match(await flexRow(), /32\s+rolls/);
  await page.locator('#skMoves tbody tr', { hasText: 'Stock In' }).first().locator('button:has-text("Edit")').click();
  await page.waitForSelector('#modalHost h3:has-text("Edit Stock In")');
  await page.fill('#f-qty', '4');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
  assert.match(await flexRow(), /31\s+rolls/);
  await go(page, 'log');
  assert.match(await text(page, '#logTable tbody tr >> nth=0'), /Edited\s+Stock entry: Stock In · .* — qty 5 → 4/);

  // cash: edit the sample expense 2,500 → 3,000
  await go(page, 'cash');
  await page.fill('#cb-from', '2026-01-01');
  await page.dispatchEvent('#cb-from', 'change');
  assert.equal(await text(page, '#cb-total'), '₹22,500');
  await page.locator('#cbTable tbody tr', { hasText: 'Expense' }).locator('button:has-text("Edit")').click();
  await page.waitForSelector('#modalHost h3:has-text("Edit")');
  await page.fill('#f-amt', '3000');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
  assert.equal(await text(page, '#cb-total'), '₹22,000');

  // delete a party: its bills and payments go with it, and the log says so
  await go(page, 'customers');
  await page.locator('#custTable tbody tr', { hasText: '(Sample) Om Sai Printers' }).locator('button:has-text("Edit")').click();
  await page.click('#modalHost button.danger:has-text("Delete")');
  await page.click('#f-del');
  await page.waitForFunction(() => Object.keys(S.customers).length === 5); // 4 sample customers + sample supplier + ABC Flex Mart, less one
  assert.equal(await page.evaluate(() => Object.keys(S.docs).length), 5);
  assert.equal(await page.evaluate(() => Object.keys(S.payments).length), 2);
  await go(page, 'log');
  assert.match(
    await text(page, '#logTable tbody tr >> nth=0'),
    /Deleted\s+Party: \(Sample\) Om Sai Printers — deleted together with 1 bills and 1 payments/,
  );

  // remove the samples: everything marked (Sample) goes — including the bill entered for the sample supplier —
  // the two imported products, the new supplier ABC Flex Mart and its bill stay
  await go(page, 'settings');
  await page.click('#st-sample');
  await page.waitForFunction(() => Object.keys(S.customers).length === 1);
  assert.equal(await page.evaluate(() => Object.values(S.customers)[0].company), 'ABC Flex Mart');
  assert.deepEqual(
    await page.evaluate(() => [
      Object.keys(S.products).length,
      Object.keys(S.docs).length,
      Object.keys(S.payments).length,
      Object.keys(S.purchases).length,
      Object.keys(S.stock).length,
      Object.keys(S.cash).length,
    ]),
    [2, 0, 0, 1, 0, 0],
  );
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('single-file build opens straight from disk, with no internet, and keeps its data', async () => {
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-single.js')]);
  const file = 'file://' + path.join(ROOT, 'dist', 'Flex-Khata.html');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push('PAGE ERROR: ' + e.message));
  page.on('request', (r) => {
    if (!/^(file|data|blob):/.test(r.url())) problems.push('went to the network: ' + r.url());
  });
  await page.goto(file + '#settings');
  await page.waitForFunction(() => S.ready === true);
  assert.equal(await page.evaluate(() => Store.mode), 'local');
  await page.click('#st-sample-load');
  await page.waitForFunction(() => Object.keys(S.docs).length === 6);
  const pdf = await download(page, () => page.evaluate(() => downloadDoc('inv_s1')), 'single.pdf');
  assert.ok(pdfText(pdf.file).includes('CASH INVOICE'));
  const xl = await download(page, () => page.evaluate(() => exportAllLedgers()), 'single.xlsx');
  const wb = XLSX.readFile(xl.file);
  assert.equal(wb.SheetNames[0], 'Summary');
  assert.equal(wb.SheetNames.length, 6); // summary + one sheet per party (4 customers, 1 supplier)
  await page.reload();
  await page.waitForFunction(() => S.ready === true && Object.keys(S.docs).length === 6);
  await go(page, 'dashboard');
  assert.equal(await text(page, '#t-out'), '₹83,574');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('two open tabs stay in step, and saving Settings does not pull a number counter back', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const mk = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.errors = [];
    p.on('console', (m) => {
      if (m.type() === 'error') p.errors.push(m.text());
    });
    p.on('pageerror', (e) => p.errors.push('PAGE ERROR: ' + e.message));
    await p.goto(URL);
    await p.waitForFunction(() => S.ready === true);
    return p;
  };
  const a = await mk();
  const b = await mk();
  await go(a, 'settings');
  await a.click('#st-sample-load');
  await b.waitForFunction(() => Object.keys(S.docs).length === 6 && Object.keys(S.customers).length === 5);
  await go(b, 'dashboard');
  assert.equal(await text(b, '#t-out'), '₹83,574');

  // tab A starts editing the firm name (the Settings screen shows "next challan number 1")…
  await a.fill('#st-name', 'Two Tabs Traders');
  // …meanwhile tab B saves a challan, which moves the counter to 2
  const r = await saveBill(b, 'DC', '(Sample) New Era Signs', [['(Sample) Backlit Flex 10 ft Roll', 1]]);
  assert.match(r.status, /DC-0001 saved/);
  await a.waitForFunction(() => Object.keys(S.docs).length === 7);
  assert.equal(await a.inputValue('#st-next'), '1'); // still the old value on screen in tab A
  await a.click('#v-settings button:has-text("Save") >> nth=0');
  await b.waitForFunction(() => S.settings && S.settings.name === 'Two Tabs Traders');
  assert.equal(await a.evaluate(() => S.settings.next), 2);
  assert.equal(await b.evaluate(() => S.settings.next), 2);
  await go(b, 'challan');
  assert.equal(await b.inputValue('#ch-no'), 'DC-0002');
  assert.deepEqual(a.errors.concat(b.errors), []);
  await ctx.close();
});
