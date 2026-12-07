/* Flex Khata — ledger calculations (debit / credit / bill-wise pending / overdue) */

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
  return { rows, debit, credit, bal, pending, days, creditDays, status, overBy: days - creditDays, sqft };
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
  for (const id in S.customers) o[id] = custLedger(id);
  return o;
}
const chip = (l) =>
  l.status === 'overdue'
    ? `<span class="chip bad">${l.overBy} days late</span>`
    : l.status === 'due'
      ? `<span class="chip warn">${l.days} days</span>`
      : `<span class="chip good">Clear</span>`;
