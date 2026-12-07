/* Flex Khata — party ledger screen (a customer's receivable, or a supplier's payable) */

/* ---------- ledger ---------- */
let lgCust = null;
function selectLedger(id) {
  lgCust = id;
  $('lg-cust').value = cname(id);
  renderLedger();
}
function renderLedger() {
  const has = lgCust && S.customers[lgCust];
  $('lg-summary').hidden = !has;
  $('lg-card').hidden = !has;
  $('lg-pending').hidden = !has;
  $('lg-export').disabled = !has;
  $('lg-xlsx').disabled = !has;
  $('lg-copy').disabled = !has;
  if (!has) return;
  const l = partyLedger(lgCust),
    c = S.customers[lgCust],
    cr = l.group === 'creditor';
  $('lg-debit-l').textContent = cr ? 'Total Paid (Debit)' : 'Total Billed (Debit)';
  $('lg-credit-l').textContent = cr ? 'Total Bills (Credit)' : 'Total Received (Credit)';
  $('lg-bal-l').textContent = cr ? 'Payable (you owe)' : 'Balance (owes you)';
  $('lg-sqft-l').textContent = cr ? 'Sq.ft purchased' : 'Sq.ft bought';
  $('lg-debit').textContent = inr(l.debit);
  $('lg-credit').textContent = inr(l.credit);
  $('lg-bal').textContent = inr(l.bal);
  $('lg-days').textContent = l.pending.length ? l.days + ' days' : '—';
  $('lg-sqft').textContent = fx(l.sqft);
  $('lg-info').innerHTML =
    `<span class="chip ${cr ? 'warn' : 'dim'}">${GROUPS[l.group]}</span> ${esc(c.phone || '')} ${c.city ? '· ' + esc(c.city) : ''} ${c.gst ? '· ' + esc(c.gst) : ''} · credit ${l.creditDays} days · ${chip(l)}${c.note ? ' · ' + esc(c.note) : ''}`;
  $('lg-actions').innerHTML = cr
    ? `<button class="sm" onclick="editCustomerFromLedger()">Edit party</button><button class="sm pri" onclick="newPurchaseFor(lgCust)">+ Purchase bill</button>`
    : `<button class="sm" onclick="editCustomerFromLedger()">Edit party</button><button class="sm" onclick="go('payment',lgCust)">+ Payment</button><button class="sm" onclick="newDoc('DC',lgCust)">+ Challan</button><button class="sm" onclick="newDoc('INV',lgCust)">+ Invoice</button>`;
  $('lg-head').innerHTML = cr
    ? '<tr><th>Date</th><th>Particulars</th><th class="r">Debit (paid)</th><th class="r">Credit (bill)</th><th class="r">Payable</th><th></th></tr>'
    : '<tr><th>Date</th><th>Particulars</th><th class="r">Debit (goods)</th><th class="r">Credit (payment)</th><th class="r">Balance</th><th></th></tr>';
  const act = (r) =>
    r.type === 'doc'
      ? `<button class="sm" onclick="viewDoc('${r.id}')">View</button><button class="sm" onclick="editDoc('${r.id}')">Edit</button><button class="sm" onclick="downloadDoc('${r.id}')">PDF</button>`
      : r.type === 'payment'
        ? `<button class="sm" onclick="viewPayment('${r.id}')">View</button><button class="sm" onclick="editPayment('${r.id}')">Edit</button><button class="sm" onclick="receiptPDF('${r.id}')">PDF</button>`
        : r.type === 'purchase' || r.type === 'paid'
          ? `<button class="sm" onclick="editPurchase('${r.id}')">Edit</button>`
          : `<button class="sm" onclick="openCustomer('${lgCust}')">Edit</button>`;
  const pend = (r) => {
    if (cr) {
      if (r.type !== 'purchase') return '';
      const p = l.pending.find((x) => x.id === r.id);
      return p
        ? ` <span class="chip ${p.left < p.amount - 0.5 ? 'warn' : 'bad'}">pending ${inr(p.left)}</span>`
        : ' <span class="chip good">paid</span>';
    }
    return r.debit && r.left > 0.5
      ? ` <span class="chip ${r.left < r.debit - 0.5 ? 'warn' : 'bad'}">pending ${inr(r.left)}</span>`
      : r.debit
        ? ' <span class="chip good">paid</span>'
        : '';
  };
  $('lg-table').querySelector('tbody').innerHTML = l.rows.length
    ? l.rows
        .map(
          (r) =>
            `<tr><td class="num">${fmtD(r.date)}</td><td class="small">${esc(r.label)}${pend(r)}</td><td class="r num">${r.debit ? inr(r.debit) : ''}</td><td class="r num">${r.credit ? inr(r.credit) : ''}</td><td class="r num"><b>${inr(r.bal)}</b></td><td><div class="row" style="flex-wrap:nowrap">${act(r)}</div></td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6" class="muted">No entries for this party yet.</td></tr>';
  $('lg-pend-title').textContent = cr ? 'Unpaid supplier bills' : 'Unpaid bills (oldest paid first)';
  $('lg-pend-head').innerHTML = cr
    ? '<tr><th>Bill</th><th>Date</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Pending</th><th>Due on</th></tr>'
    : '<tr><th>Bill</th><th>Date</th><th class="r">Total</th><th class="r">Received</th><th class="r">Pending</th><th class="r">Days</th></tr>';
  $('lg-pend-table').querySelector('tbody').innerHTML = l.pending.length
    ? l.pending
        .map((p) =>
          cr
            ? `<tr><td class="num">${esc(p.no)}</td><td class="num">${fmtD(p.date)}</td><td class="r num">${inr(p.amount)}</td><td class="r num">${inr(p.amount - p.left)}</td><td class="r num"><b>${inr(p.left)}</b></td><td class="num">${fmtD(p.due)}${daysBetween(p.due, today()) > 0 ? ` <span class="chip bad">${daysBetween(p.due, today())} days late</span>` : ''}</td></tr>`
            : `<tr><td class="num">${esc(p.no)}</td><td class="num">${fmtD(p.date)}</td><td class="r num">${inr(p.debit)}</td><td class="r num">${inr(p.debit - p.left)}</td><td class="r num"><b>${inr(p.left)}</b></td><td class="r num">${daysBetween(p.date, today())}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6" class="muted">All clear.</td></tr>';
}
function editCustomerFromLedger() {
  if (lgCust) openCustomer(lgCust);
}
function ledgerText(id) {
  const l = partyLedger(id),
    c = S.customers[id],
    cr = l.group === 'creditor';
  return (
    `*${settings().name}* — Account: ${c.company} (${GROUPS[l.group]})\n` +
    l.rows
      .map(
        (r) =>
          `${fmtD(r.date)} ${r.type === 'payment' ? 'Received' : r.type === 'paid' ? 'Paid' : r.no} ${
            cr ? (r.credit ? '+' + inr(r.credit) : '-' + inr(r.debit)) : r.debit ? '+' + inr(r.debit) : '-' + inr(r.credit)
          } → ${inr(r.bal)}`,
      )
      .join('\n') +
    `\n\n*${cr ? 'Payable' : 'Balance'}: ${inr(l.bal)}*` +
    (l.pending.length ? ` (${l.days} days)` : '')
  );
}
function copyLedgerText() {
  if (lgCust) copyText(ledgerText(lgCust));
}
