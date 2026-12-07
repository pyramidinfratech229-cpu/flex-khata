// Calculation tests — run with:  npm run test:unit
// Loads the calculation code (no browser needed) and checks ledger, stock and cash numbers against hand-worked cases.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');

function load() {
  const ctx = vm.createContext({
    console,
    Date,
    Math,
    JSON,
    setTimeout,
    clearTimeout,
    navigator: {},
    location: { hash: '' },
    window: { addEventListener() {}, FLEX_KHATA_CONFIG: {} },
    document: { addEventListener() {}, getElementById: () => null, querySelectorAll: () => [] },
  });
  for (const f of ['core.js', 'engine.js', 'stock.js', 'cash.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
  vm.runInContext(
    `var curUser = null;
     function users(){ return settings().users || []; }
     function __load(o){ for (const k of ['customers','products','docs','payments','purchases','stock','cash']) S[k] = o[k] || {}; S.settings = o.settings || null; }
     function __today(){ return today(); }`,
    ctx,
  );
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const day = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const ts = (n, h) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(h, 0, 0, 0);
  return d.toISOString();
};
const ROLL = 2411; // 10 ft roll: 3.20 m × 70 m
const item = (pid, qty, rate, unit = 'roll') => {
  const per = unit === 'roll' ? ROLL : unit === 'sqft' ? 1 : 0;
  const sqft = unit === 'pcs' ? 0 : qty * per;
  return {
    pid,
    name: pid,
    hsn: '3921',
    unit,
    qty,
    per,
    sqft,
    rate,
    amount: Math.round((unit === 'pcs' ? qty * rate : sqft * rate) * 100) / 100,
  };
};
const doc = (id, kind, cust, ago, items, extra = {}) => {
  const sub = items.reduce((a, i) => a + i.amount, 0);
  return {
    id,
    kind,
    no: id.toUpperCase(),
    cust,
    date: day(ago),
    items,
    sub,
    disc: 0,
    freight: 0,
    total: sub,
    created: ts(ago, 11),
    ...extra,
  };
};
const pay = (id, cust, ago, amount, mode, against = [], extra = {}) => ({
  id,
  cust,
  date: day(ago),
  amount,
  mode,
  against,
  note: '',
  created: ts(ago, 16),
  ...extra,
});
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));

test('a 10 ft roll: 2 rolls × 2411 sq.ft × ₹5.50 = ₹26,521', () => {
  const i = item('flex', 2, 5.5);
  assert.equal(i.sqft, 4822);
  assert.equal(i.amount, 26521);
});

test('ledger: opening balance + unbilled challan, overdue by credit days', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha', credit: 15, opening: 12000, openingDate: day(60) } },
    docs: byId([doc('dc1', 'DC', 'a', 0, [item('flex', 1, 11)])]),
  });
  const l = plain(c.custLedger('a'));
  assert.equal(l.debit, 12000 + 26521);
  assert.equal(l.credit, 0);
  assert.equal(l.bal, 38521);
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [
      ['Opening', 12000],
      ['DC1', 26521],
    ],
  );
  assert.equal(l.days, 60);
  assert.equal(l.status, 'overdue');
  assert.equal(l.overBy, 45);
  assert.equal(l.sqft, 2411);
});

test('ledger: payment against a bill reduces that bill; running balance is right', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha', credit: 15 } },
    docs: byId([doc('dc1', 'DC', 'a', 40, [item('flex', 2, 5.5)]), doc('inv1', 'INV', 'a', 3, [item('cut', 500, 7.5, 'sqft')])]),
    payments: byId([pay('p1', 'a', 25, 10000, 'Cash', [{ id: 'dc1', amount: 10000 }])]),
  });
  const l = plain(c.custLedger('a'));
  assert.equal(l.bal, 26521 + 3750 - 10000);
  assert.deepEqual(
    l.rows.map((r) => r.bal),
    [26521, 16521, 20271],
  );
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [
      ['DC1', 16521],
      ['INV1', 3750],
    ],
  );
  assert.equal(l.status, 'overdue'); // oldest pending bill is 40 days old, credit 15
  assert.equal(l.overBy, 25);
});

test('ledger: challan made into an invoice counts once, and a payment made against the challan follows to the invoice', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha', credit: 30 } },
    docs: byId([
      doc('dc2', 'DC', 'a', 10, [item('flex', 3, 5.5)], { billed: 'inv2' }),
      doc('inv2', 'INV', 'a', 5, [item('flex', 3, 5.5)], { fromChallan: 'dc2' }),
    ]),
    payments: byId([pay('p1', 'a', 8, 15000, 'Cash', [{ id: 'dc2', amount: 15000 }])]),
  });
  const l = plain(c.custLedger('a'));
  assert.equal(l.debit, 39781.5); // only the invoice is a debit
  assert.equal(l.bal, 24781.5);
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [['INV2', 24781.5]],
  );
  assert.equal(
    l.pending.reduce((a, p) => a + p.left, 0),
    l.bal,
  ); // bill-wise pending always adds up to the balance
  assert.equal(l.sqft, 3 * ROLL); // sq.ft bought is not doubled
  assert.equal(l.status, 'due');
});

test('ledger: on-account money clears the oldest bill first; over-allocation spills to the next bill', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha' } },
    docs: byId([doc('i1', 'INV', 'a', 20, [item('x', 100, 100, 'pcs')]), doc('i2', 'INV', 'a', 10, [item('x', 50, 100, 'pcs')])]),
    payments: byId([pay('p1', 'a', 5, 12000, 'UPI', [])]),
  });
  let l = plain(c.custLedger('a'));
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [['I2', 3000]],
  );
  assert.equal(l.bal, 3000);

  c.__load({
    customers: { a: { id: 'a', company: 'Alpha' } },
    docs: byId([doc('i1', 'INV', 'a', 20, [item('x', 100, 100, 'pcs')]), doc('i2', 'INV', 'a', 10, [item('x', 50, 100, 'pcs')])]),
    payments: byId([pay('p1', 'a', 5, 12000, 'UPI', [{ id: 'i2', amount: 12000 }])]), // 7,000 more than bill i2
  });
  l = plain(c.custLedger('a'));
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [['I1', 3000]],
  ); // i2 cleared, extra 7,000 went to i1
  assert.equal(l.bal, 3000);
});

test('ledger: money allocated to a deleted bill is treated as on account; excluding a payment restores the pending', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha' } },
    docs: byId([doc('i1', 'INV', 'a', 20, [item('x', 100, 100, 'pcs')])]),
    payments: byId([pay('p1', 'a', 5, 4000, 'Cash', [{ id: 'gone', amount: 4000 }])]),
  });
  let l = plain(c.custLedger('a'));
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [['I1', 6000]],
  );
  assert.equal(l.bal, 6000);
  l = plain(c.custLedger('a', 'p1'));
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [['I1', 10000]],
  );
});

test('ledger: advance (negative opening) and fully paid party are "clear"', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha', opening: -5000, openingDate: day(30) }, b: { id: 'b', company: 'Beta' } },
    docs: byId([doc('i1', 'INV', 'a', 2, [item('x', 30, 100, 'pcs')]), doc('i2', 'INV', 'b', 2, [item('x', 30, 100, 'pcs')])]),
    payments: byId([pay('p1', 'b', 1, 3000, 'Cash', [{ id: 'i2', amount: 3000 }])]),
  });
  const a = plain(c.custLedger('a'));
  assert.equal(a.bal, -2000);
  assert.equal(a.status, 'clear');
  assert.equal(a.pending.length, 0); // the advance covers the bill
  const b = plain(c.custLedger('b'));
  assert.equal(b.bal, 0);
  assert.equal(b.status, 'clear');
  assert.equal(b.pending.length, 0);
});

test('stock: opening count, challans reduce stock, stock-in adds, next count shows the shortage', () => {
  const c = load();
  const products = {
    flex: { id: 'flex', name: 'Flex 10 ft', unit: 'roll', sqft: ROLL, rate: 5.5 },
    star: { id: 'star', name: 'Star', unit: 'roll', sqft: ROLL, rate: 7 },
  };
  const stock = byId([
    { id: 's1', kind: 'count', date: day(45), pid: 'flex', qty: 20, created: ts(45, 9) },
    { id: 's2', kind: 'in', date: day(15), pid: 'flex', qty: 10, created: ts(15, 10) },
    { id: 's3', kind: 'count', date: day(1), pid: 'flex', qty: 24, created: ts(1, 19) },
    { id: 's4', kind: 'count', date: day(45), pid: 'star', qty: 10, created: ts(45, 9) },
    { id: 's5', kind: 'out', date: day(3), pid: 'star', qty: 1, head: 'Damaged', created: ts(3, 12) },
  ]);
  const docs = byId([
    doc('dc1', 'DC', 'a', 40, [item('flex', 2, 5.5)]),
    doc('dc2', 'DC', 'a', 10, [item('flex', 3, 5.5)], { billed: 'inv2' }),
    doc('inv2', 'INV', 'a', 5, [item('flex', 3, 5.5)], { fromChallan: 'dc2' }), // must not reduce stock again
    doc('dc3', 'DC', 'a', 0, [item('flex', 4, 5.5), item('star', 2, 7)]),
  ]);
  c.__load({ customers: { a: { id: 'a', company: 'Alpha' } }, products, docs, stock });
  const idx = c.stockIndex();
  const flex = plain(c.stockOf(idx.flex));
  // 20 − 2 + 10 − 3 = 25 in the books, 24 counted → 1 roll short; then today's challan takes 4 more
  assert.deepEqual(
    flex.counts.map((x) => [x.counted, x.book, x.diff]),
    [
      [20, null, null],
      [24, 25, -1],
    ],
  );
  assert.equal(flex.bal, 20);
  assert.equal(flex.saleQty, 4); // since the last count
  const star = plain(c.stockOf(idx.star));
  assert.equal(star.bal, 10 - 1 - 2);
  assert.equal(star.outQty, 1);
  const short = plain(c.stockShortages(idx));
  assert.equal(short.length, 1);
  assert.equal(short[0].pid, 'flex');
  assert.equal(short[0].short, 1);
  assert.equal(short[0].value, 1 * ROLL * 5.5);
});

test("stock: a challan entered late (dated before the count) explains the shortage without changing today's stock", () => {
  const c = load();
  const products = { flex: { id: 'flex', name: 'Flex', unit: 'roll', sqft: ROLL, rate: 5.5 } };
  const stock = byId([
    { id: 's1', kind: 'count', date: day(10), pid: 'flex', qty: 20, created: ts(10, 9) },
    { id: 's2', kind: 'count', date: day(2), pid: 'flex', qty: 19, created: ts(2, 19) },
  ]);
  c.__load({ products, stock, docs: {} });
  assert.equal(plain(c.stockOf(c.stockIndex().flex)).lastCount.diff, -1);
  // the missing challan is entered today but dated 4 days ago
  const late = doc('dc9', 'DC', 'a', 4, [item('flex', 1, 5.5)], { created: ts(0, 10) });
  c.__load({ products, stock, docs: { dc9: late } });
  const s = plain(c.stockOf(c.stockIndex().flex));
  assert.equal(s.lastCount.diff, 0);
  assert.equal(s.bal, 19);
  assert.equal(plain(c.stockShortages()).length, 0);
});

test('number check: finds deleted numbers in the middle and at the end', () => {
  const c = load();
  assert.deepEqual(plain(c.numberGaps(['DC-0001', 'DC-0002', 'DC-0004', 'S-DC-01', ''], 'DC', 7)), { min: 1, max: 6, miss: [3, 5, 6] });
  assert.deepEqual(plain(c.numberGaps(['DC-0501', 'DC-0502'], 'DC', 503)), { min: 501, max: 502, miss: [] });
  assert.equal(c.numberGaps([], 'DC', 5), null);
});

test('cash book: cash sits with whoever received it until handed over or spent', () => {
  const c = load();
  c.__load({
    customers: { a: { id: 'a', company: 'Alpha' } },
    settings: { users: [{ name: 'Ravi', pin: '1111', role: 'Staff' }], holders: ['Partner A'] },
    payments: byId([
      pay('p1', 'a', 5, 10000, 'Cash', [], { recvBy: 'Ravi', no: 'RC-0001' }),
      pay('p2', 'a', 4, 7000, 'UPI', []), // not cash
      pay('p3', 'a', 3, 5000, 'Cash', [], { by: 'Old entry user' }), // older entry without "received by"
      pay('p4', 'a', 2, 2500, 'Cash', []), // no name at all → Office
    ]),
    cash: byId([
      { id: 'c1', kind: 'transfer', date: day(4), amount: 8000, holder: 'Ravi', to: 'Office', created: ts(4, 18) },
      { id: 'c2', kind: 'out', date: day(3), amount: 3000, holder: 'Office', head: 'Bank deposit', created: ts(3, 12) },
      { id: 'c3', kind: 'in', date: day(6), amount: 1000, holder: 'Office', head: 'Opening cash', created: ts(6, 9) },
    ]),
  });
  const by = plain(c.cashByHolder());
  assert.equal(by.Ravi.bal, 2000);
  assert.equal(by.Office.bal, 1000 + 8000 - 3000 + 2500);
  assert.equal(by['Old entry user'].bal, 5000);
  const total = Object.values(by).reduce((a, h) => a + h.bal, 0);
  assert.equal(total, 10000 + 5000 + 2500 + 1000 - 3000); // handovers do not change the total
  assert.deepEqual(plain(c.cashHolders()).sort(), ['Office', 'Old entry user', 'Partner A', 'Ravi']);
});

test('a line without sq.ft (standee, frame, free-typed item) is priced per piece: qty × rate', () => {
  const c = load();
  assert.deepEqual(plain(c.lineCalc('roll', 2, ROLL, 5.5)), { sqft: 4822, amount: 26521 });
  assert.deepEqual(plain(c.lineCalc('roll', 3, 0, 850)), { sqft: 0, amount: 2550 }); // sq.ft left blank → per piece
  assert.deepEqual(plain(c.lineCalc('roll', 3, '', 850)), { sqft: 0, amount: 2550 });
  assert.deepEqual(plain(c.lineCalc('pcs', 4, 2411, 150)), { sqft: 0, amount: 600 }); // a piece never has sq.ft
  assert.deepEqual(plain(c.lineCalc('sqft', 500, 1, 7.5)), { sqft: 500, amount: 3750 });
  assert.equal(c.unitLabel({ unit: 'roll', sqft: 0 }), 'pcs');
  assert.equal(c.unitLabel({ unit: 'roll', sqft: 2411 }), 'roll');
  assert.equal(c.unitLabel({ unit: 'sqft', sqft: 500 }), 'sq.ft');
});

test('supplier (Sundry Creditor): bills are credit, paid is debit, balance is payable; overdue by due date', () => {
  const c = load();
  const purchase = (id, cust, ago, amount, paid, extra = {}) => ({
    id,
    no: id.toUpperCase(),
    ref: id.toUpperCase(),
    cust,
    supplier: 'Supplier',
    date: day(ago),
    due: day(ago - 30),
    amount,
    paid,
    items: [],
    created: ts(ago, 12),
    ...extra,
  });
  c.__load({
    customers: {
      s: { id: 's', company: 'Supplier', group: 'creditor', credit: 30, opening: 5000, openingDate: day(90) },
      a: { id: 'a', company: 'Alpha', credit: 15 },
      old: { id: 'old', company: 'Old Supplier', group: 'creditor' },
    },
    purchases: byId([
      purchase('pb1', 's', 60, 100000, 100000), // paid in full
      purchase('pb2', 's', 40, 50000, 20000), // 30,000 pending, due 10 days ago
      purchase('pb3', 's', 5, 26521, 0, { items: [item('flex', 2, 5.5)] }), // due in 25 days
      purchase('pb4', null, 10, 7000, 0, { cust: undefined, supplier: 'old supplier' }), // older entry, linked by name
    ]),
    docs: byId([doc('dc1', 'DC', 'a', 0, [item('flex', 1, 11)])]),
  });
  const l = plain(c.supplierLedger('s'));
  assert.equal(l.group, 'creditor');
  assert.equal(l.credit, 5000 + 100000 + 50000 + 26521);
  assert.equal(l.debit, 120000);
  assert.equal(l.bal, 5000 + 30000 + 26521);
  assert.deepEqual(
    l.rows.map((r) => [r.no, r.bal]),
    [
      ['Opening', 5000],
      ['PB1', 105000],
      ['Paid', 5000],
      ['PB2', 55000],
      ['Paid', 35000],
      ['PB3', 61521],
    ],
  );
  assert.deepEqual(
    l.pending.map((p) => [p.no, p.left]),
    [
      ['PB2', 30000],
      ['PB3', 26521],
    ],
  );
  assert.equal(l.status, 'overdue');
  assert.equal(l.overBy, 10);
  assert.equal(l.sqft, 2 * ROLL);
  // a bill entered before parties had groups is found by the supplier name
  assert.equal(plain(c.supplierLedger('old')).bal, 7000);
  // partyLedger picks the right side; a customer's ledger is unchanged and receivable totals skip suppliers
  assert.equal(plain(c.partyLedger('s')).group, 'creditor');
  assert.equal(plain(c.partyLedger('a')).group, 'debtor');
  assert.equal(plain(c.partyLedger('a')).bal, 26521);
  const L = plain(c.allLedgers());
  assert.equal(
    Object.values(L)
      .filter((x) => x.group !== 'creditor')
      .reduce((a, x) => a + x.bal, 0),
    26521,
  );
});

test('stock: a purchase bill with items brings the goods in, like a Stock In', () => {
  const c = load();
  const products = { flex: { id: 'flex', name: 'Flex 10 ft', unit: 'roll', sqft: ROLL, rate: 5.5 } };
  const stock = byId([{ id: 's1', kind: 'count', date: day(20), pid: 'flex', qty: 5, created: ts(20, 9) }]);
  const purchases = byId([
    {
      id: 'pb1',
      no: 'PB-0001',
      ref: 'LP/1',
      cust: 's',
      supplier: 'Supplier',
      date: day(10),
      amount: 101262,
      paid: 0,
      items: [item('flex', 10, 4.2)],
      created: ts(10, 11),
    },
    {
      id: 'pb2',
      no: 'PB-0002',
      ref: 'LP/2',
      cust: 's',
      supplier: 'Supplier',
      date: day(8),
      amount: 1000,
      paid: 0,
      items: [],
      created: ts(8, 11),
    }, // amount only: no stock
  ]);
  const docs = byId([doc('dc1', 'DC', 'a', 2, [item('flex', 3, 5.5)])]);
  c.__load({
    customers: { s: { id: 's', company: 'Supplier', group: 'creditor' }, a: { id: 'a', company: 'Alpha' } },
    products,
    stock,
    purchases,
    docs,
  });
  const s = plain(c.stockOf(c.stockIndex().flex));
  assert.equal(s.bal, 5 + 10 - 3);
  assert.equal(s.inQty, 10);
  assert.equal(s.saleQty, 3);
  assert.equal(s.rows.find((r) => r.kind === 'in').entry.head, 'Purchase bill LP/1');
});
