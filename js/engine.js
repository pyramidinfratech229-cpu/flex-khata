/* Flex Khata — ledger calculations (debit / credit / bill-wise pending / overdue) */

/* ---------- one bill line ---------- */
// Rolls: qty × sq.ft per roll × rate per sq.ft. Cut pieces: sq.ft × rate. Pieces (standee, frame, accessory) or any
// line where no sq.ft is given: qty × rate. Sq.ft is never compulsory.
function lineCalc(unit, qty, per, rate) {
  qty = Number(qty || 0);
  per = Number(per || 0);
  rate = Number(rate || 0);
  const perPiece = unit === 'pcs' || per <= 0;
  const sqft = perPiece ? 0 : Math.round(qty * per * 100) / 100;
  const amount = Math.round((perPiece ? qty * rate : sqft * rate) * 100) / 100;
  return { sqft, amount };
}

/* ---------- derived ---------- */
const cname = (id) => S.customers[id]?.company || '—';
function custLedger(cid, excludePay) {
  const c = S.customers[cid];
  if (!c) return null;
  const rows = [];
  let sqft = 0;
  if (c.opening)
    rows.push({
      date: c.openingDate || c.created || '2000-01-01',
      type: 'opening',
      no: 'Opening',
      label: 'Opening balance',
      debit: c.opening > 0 ? c.opening : 0,
      credit: c.opening < 0 ? -c.opening : 0,
      sort: 0,
    });
  for (const d of Object.values(S.docs))
    if (d.cust === cid) {
      if (movesGoods(d)) sqft += docSqft(d);
      if (isDebit(d))
        rows.push({
          date: d.date,
          type: 'doc',
          id: d.id,
          no: d.no,
          label: d.no + ' (' + (d.kind === 'INV' ? 'Invoice' : 'Challan') + ') · ' + d.items.map((i) => i.name + ' ×' + i.qty).join(', '),
          debit: d.total,
          credit: 0,
          sort: 1,
          created: d.created || '',
        });
    }
  const alloc = {};
  let onAccount = 0;
  for (const p of Object.values(S.payments))
    if (p.cust === cid && p.id !== excludePay) {
      let used = 0;
      for (const a of p.against || []) {
        const key = allocKey(cid, a.id);
        if (!key) continue;
        alloc[key] = (alloc[key] || 0) + Number(a.amount || 0);
        used += Number(a.amount || 0);
      }
      onAccount += Math.max(0, p.amount - used);
      rows.push({
        date: p.date,
        type: 'payment',
        id: p.id,
        no: 'Payment',
        label:
          'Payment' +
          (p.no ? ' ' + p.no : '') +
          ' · ' +
          p.mode +
          ((p.against || []).length
            ? ' · against ' + p.against.map((a) => agName(a.id) + ' ' + inr(a.amount)).join(', ')
            : ' · on account') +
          (p.note ? ' · ' + p.note : ''),
        debit: 0,
        credit: p.amount,
        sort: 2,
        created: p.created || '',
      });
    }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.sort - b.sort || String(a.created || '').localeCompare(String(b.created || '')));
  let bal = 0;
  for (const r of rows) {
    bal += r.debit - r.credit;
    r.bal = bal;
  }
  const debit = rows.reduce((a, r) => a + r.debit, 0),
    credit = rows.reduce((a, r) => a + r.credit, 0);
  // 1) payments allocated against a bill reduce that bill;
  // 2) everything else — on-account money, an advance brought forward as opening credit, and anything allocated
  //    beyond a bill's amount — clears the oldest remaining bills first.
  // Done in two passes so the bill-wise pending always adds up to the balance.
  let pool = onAccount + (c.opening < 0 ? -c.opening : 0);
  const debits = rows.filter((r) => r.debit > 0);
  for (const r of debits) {
    const key = r.type === 'opening' ? 'opening' : r.id;
    r.paidAgainst = alloc[key] || 0;
    r.left = r.debit - r.paidAgainst;
    if (r.left < 0) {
      pool += -r.left;
      r.left = 0;
    }
  }
  const pending = [];
  for (const r of debits) {
    if (r.left > 0) {
      const paid = Math.min(pool, r.left);
      pool -= paid;
      r.left -= paid;
    }
    if (r.left > 0.5) pending.push({ ...r });
  }
  const oldest = pending[0];
  const days = oldest ? daysBetween(oldest.date, today()) : 0;
  const creditDays = c.credit ?? settings().credit;
  const status = bal <= 0.5 ? 'clear' : days > creditDays ? 'overdue' : 'due';
  return { group: 'debtor', rows, debit, credit, bal, pending, days, creditDays, status, overBy: days - creditDays, sqft };
}

/* ---------- supplier (Sundry Creditor) ---------- */
const puPending = (p) => Math.max(0, Number(p.amount || 0) - Number(p.paid || 0));
const purSqft = (p) => (p.items || []).reduce((a, i) => a + Number(i.sqft || 0), 0);
// purchase bills of one party: linked by id, or (older entries) by the supplier name typed on the bill
const purchasesOf = (cid) => {
  const c = S.customers[cid];
  if (!c) return [];
  const nm = c.company.trim().toLowerCase();
  return Object.values(S.purchases).filter((p) =>
    p.cust
      ? p.cust === cid
      : String(p.supplier || '')
          .trim()
          .toLowerCase() === nm,
  );
};
// Credit = bills we received from the supplier, debit = what we have paid on them. bal = what we still owe (payable).
// A positive opening balance is money owed to the supplier from before the app.
function supplierLedger(cid) {
  const c = S.customers[cid];
  if (!c) return null;
  const rows = [];
  let sqft = 0;
  if (c.opening)
    rows.push({
      date: c.openingDate || c.created || '2000-01-01',
      type: 'opening',
      no: 'Opening',
      label: 'Opening balance',
      debit: c.opening < 0 ? -c.opening : 0,
      credit: c.opening > 0 ? c.opening : 0,
      sort: 0,
    });
  const pending = [];
  for (const p of purchasesOf(cid)) {
    sqft += purSqft(p);
    const ref = p.ref || p.no || 'Bill';
    rows.push({
      date: p.date,
      type: 'purchase',
      id: p.id,
      no: ref,
      label:
        ref +
        ' (Purchase bill)' +
        ((p.items || []).length ? ' · ' + p.items.map((i) => i.name + ' ×' + i.qty).join(', ') : p.note ? ' · ' + p.note : ''),
      debit: 0,
      credit: Number(p.amount || 0),
      sort: 1,
      created: p.created || '',
    });
    if (Number(p.paid || 0) > 0)
      rows.push({
        date: p.date,
        type: 'paid',
        id: p.id,
        no: 'Paid',
        label: 'Paid against ' + ref,
        debit: Number(p.paid || 0),
        credit: 0,
        sort: 2,
        created: p.created || '',
      });
    const left = puPending(p);
    if (left > 0.5) pending.push({ id: p.id, no: ref, date: p.date, due: p.due || p.date, amount: Number(p.amount || 0), left });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.sort - b.sort || String(a.created || '').localeCompare(String(b.created || '')));
  let bal = 0;
  for (const r of rows) {
    bal += r.credit - r.debit;
    r.bal = bal;
  }
  const debit = rows.reduce((a, r) => a + r.debit, 0),
    credit = rows.reduce((a, r) => a + r.credit, 0);
  pending.sort((a, b) => a.date.localeCompare(b.date));
  const T = today();
  const days = pending.length ? daysBetween(pending[0].date, T) : 0;
  const overBy = pending.reduce((a, p) => Math.max(a, daysBetween(p.due, T)), -Infinity);
  const creditDays = c.credit ?? settings().credit;
  const status = bal <= 0.5 ? 'clear' : overBy > 0 ? 'overdue' : 'due';
  return {
    group: 'creditor',
    rows,
    debit,
    credit,
    bal,
    pending,
    days,
    creditDays,
    status,
    overBy: status === 'overdue' ? overBy : 0,
    sqft,
  };
}
// ledger of any party, in its own group's sense: a debtor's balance is receivable, a creditor's is payable
function partyLedger(cid, excludePay) {
  return isCreditor(S.customers[cid]) ? supplierLedger(cid) : custLedger(cid, excludePay);
}
const agName = (id) => (id === 'opening' ? 'Opening' : S.docs[id]?.no || '?');
// Which ledger row does a bill-wise allocation point at? A payment made against a challan follows that challan
// to its invoice. Money allocated to a bill that no longer exists gives null and is then treated as "on account".
function allocKey(cid, id) {
  if (id === 'opening') return (S.customers[cid]?.opening || 0) > 0 ? 'opening' : null;
  let d = S.docs[id];
  if (d && d.kind === 'DC' && d.billed && S.docs[d.billed]) d = S.docs[d.billed];
  return d && d.cust === cid && isDebit(d) ? d.id : null;
}
function allLedgers() {
  const o = {};
  for (const id in S.customers) o[id] = partyLedger(id);
  return o;
}
function isDebtorLedger(l) {
  return l.group !== 'creditor';
}
const chip = (l) =>
  l.status === 'overdue'
    ? `<span class="chip bad">${l.overBy} days late</span>`
    : l.status === 'due'
      ? `<span class="chip warn">${l.days} days</span>`
      : `<span class="chip good">Clear</span>`;
