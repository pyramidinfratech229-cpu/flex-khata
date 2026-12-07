/* Flex Khata — party ledger screen */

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
  const l = custLedger(lgCust),
    c = S.customers[lgCust];
  $('lg-debit').textContent = inr(l.debit);
  $('lg-credit').textContent = inr(l.credit);
  $('lg-bal').textContent = inr(l.bal);
  $('lg-days').textContent = l.pending.length ? l.days + ' days' : '—';
  $('lg-sqft').textContent = fx(l.sqft);
  $('lg-info').innerHTML =
    `${esc(c.phone || '')} ${c.city ? '· ' + esc(c.city) : ''} ${c.gst ? '· ' + esc(c.gst) : ''} · credit ${l.creditDays} days · ${chip(l)}${c.note ? ' · ' + esc(c.note) : ''}`;
  $('lg-table').querySelector('tbody').innerHTML = l.rows.length
    ? l.rows
        .map(
          (r) =>
            `<tr><td class="num">${fmtD(r.date)}</td><td class="small">${esc(r.label)}${r.debit && r.left > 0.5 ? ` <span class="chip ${r.left < r.debit - 0.5 ? 'warn' : 'bad'}">pending ${inr(r.left)}</span>` : r.debit ? ' <span class="chip good">paid</span>' : ''}</td><td class="r num">${r.debit ? inr(r.debit) : ''}</td><td class="r num">${r.credit ? inr(r.credit) : ''}</td><td class="r num"><b>${inr(r.bal)}</b></td><td><div class="row" style="flex-wrap:nowrap">${r.type === 'doc' ? `<button class="sm" onclick="viewDoc('${r.id}')">View</button><button class="sm" onclick="editDoc('${r.id}')">Edit</button><button class="sm" onclick="downloadDoc('${r.id}')">PDF</button>` : r.type === 'payment' ? `<button class="sm" onclick="viewPayment('${r.id}')">View</button><button class="sm" onclick="editPayment('${r.id}')">Edit</button><button class="sm" onclick="receiptPDF('${r.id}')">PDF</button>` : `<button class="sm" onclick="openCustomer('${lgCust}')">Edit</button>`}</div></td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6" class="muted">No entries for this party yet.</td></tr>';
  $('lg-pend-table').querySelector('tbody').innerHTML = l.pending.length
    ? l.pending
        .map(
          (p) =>
            `<tr><td class="num">${esc(p.no)}</td><td class="num">${fmtD(p.date)}</td><td class="r num">${inr(p.debit)}</td><td class="r num">${inr(p.debit - p.left)}</td><td class="r num"><b>${inr(p.left)}</b></td><td class="r num">${daysBetween(p.date, today())}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6" class="muted">All clear.</td></tr>';
}
function editCustomerFromLedger() {
  if (lgCust) openCustomer(lgCust);
}
function ledgerText(id) {
  const l = custLedger(id),
    c = S.customers[id];
  return (
    `*${settings().name}* — Account: ${c.company}\n` +
    l.rows
      .map(
        (r) =>
          `${fmtD(r.date)} ${r.type === 'payment' ? 'Received' : r.no} ${r.debit ? '+' + inr(r.debit) : '-' + inr(r.credit)} → ${inr(r.bal)}`,
      )
      .join('\n') +
    `\n\n*Balance: ${inr(l.bal)}*` +
    (l.pending.length ? ` (${l.days} days)` : '')
  );
}
function copyLedgerText() {
  if (lgCust) copyText(ledgerText(lgCust));
}
