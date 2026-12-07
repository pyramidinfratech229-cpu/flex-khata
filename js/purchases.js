/* Flex Khata — purchase bills (Sundry Creditors · bills payable)

   A purchase is entered as a bill from a supplier party, with the items bought when they are known: the items
   give the amount, go into the Purchase Register, and bring the goods into stock by themselves. A bill can
   also be entered with the amount alone (an old bill, a service). */

/* ---------- purchases ---------- */
let puEditing = null,
  puCust = null;
const fmtPuNo = (n) => 'PB-' + String(n).padStart(4, '0');
const nextPuNo = () => fmtPuNo(settings().pnext || 1);
function recalcPuLines() {
  const items = readLines('pu-lines');
  const sub = Math.round(items.reduce((a, i) => a + i.amount, 0) * 100) / 100;
  $('pu-sqft').textContent = fx(items.reduce((a, i) => a + i.sqft, 0));
  const amt = $('pu-amt');
  amt.readOnly = items.length > 0;
  if (items.length) amt.value = sub;
  $('pu-amt-hint').textContent = items.length ? 'from the items' : 'no items — type the bill amount';
}
function resetPuLines(items) {
  $('pu-lines').innerHTML = '';
  (items || []).forEach((i) => addLine(i, 'pu-lines', recalcPuLines));
  while ($('pu-lines').children.length < 2) addLine(undefined, 'pu-lines', recalcPuLines);
  recalcPuLines();
}
function resetPurchase() {
  puEditing = null;
  puCust = null;
  $('pu-no').value = nextPuNo();
  $('puTitle').textContent = 'Purchase Bills';
  $('pu-cancel').hidden = true;
  ['pu-sup', 'pu-ref', 'pu-note'].forEach((i) => ($(i).value = ''));
  $('pu-amt').value = '';
  $('pu-paid').value = 0;
  $('pu-date').value = today();
  $('pu-due').value = '';
  $('pu-status').textContent = '';
  $('pu-bal').textContent = '';
  resetPuLines();
  document.activeElement?.blur();
}
// start a purchase bill for a supplier (from the ledger screen)
function newPurchaseFor(cid) {
  resetPurchase();
  if (cid && S.customers[cid]) {
    puCust = cid;
    $('pu-sup').value = cname(cid);
    showPuBal();
  }
  go('purchases');
}
function showPuBal() {
  if (!puCust) {
    $('pu-bal').textContent = '';
    return;
  }
  const l = partyLedger(puCust);
  $('pu-bal').textContent =
    (l.group === 'creditor' ? 'Payable to this supplier: ' : 'This party is a customer (Sundry Debtor). Their balance: ') +
    inr(l.bal) +
    (l.status === 'overdue' ? ` · ${l.overBy} days late` : '');
}
function editPurchase(id) {
  const p = S.purchases[id];
  if (!p) return;
  closeModal();
  resetPurchase();
  puEditing = id;
  puCust = p.cust || null;
  $('puTitle').textContent = 'Edit Bill · ' + p.ref;
  $('pu-cancel').hidden = false;
  $('pu-sup').value = p.supplier;
  $('pu-ref').value = p.ref;
  $('pu-no').value = p.no || '';
  $('pu-date').value = p.date;
  $('pu-due').value = p.due || '';
  $('pu-paid').value = p.paid || 0;
  $('pu-note').value = p.note || '';
  resetPuLines(p.items || []);
  if (!(p.items || []).length) $('pu-amt').value = p.amount;
  showPuBal();
  go('purchases');
}
// the supplier typed on the bill: the picked party, else a party of that name, else a new Sundry Creditor
async function supplierParty(name, statusId) {
  if (puCust && S.customers[puCust]) return puCust;
  const nm = name.toLowerCase();
  const found = Object.values(S.customers).find((c) => c.company.trim().toLowerCase() === nm);
  if (found) return found.id;
  const cid = uid('c');
  const doc = {
    id: cid,
    company: name,
    group: 'creditor',
    name: '',
    phone: '',
    gst: '',
    city: '',
    addr: '',
    credit: settings().credit,
    opening: 0,
    openingDate: today(),
    note: '',
    created: today(),
  };
  if (!(await write('customers', cid, doc, statusId))) return null;
  S.customers[cid] = doc;
  return cid;
}
async function savePurchase() {
  const st = $('pu-status');
  st.className = 'status err';
  const name = $('pu-sup').value.trim(),
    ref = $('pu-ref').value.trim();
  if (!name) {
    st.textContent = 'Supplier name is required';
    return;
  }
  const items = readLines('pu-lines');
  const sub = Math.round(items.reduce((a, i) => a + i.amount, 0) * 100) / 100;
  const amount = items.length ? sub : Number($('pu-amt').value || 0);
  if (amount <= 0) {
    st.textContent = items.length ? 'Enter quantity and rate for the items' : 'Enter the bill amount, or add the items bought';
    return;
  }
  $('pu-save').disabled = true;
  st.className = 'status';
  st.textContent = 'Saving…';
  const cid = await supplierParty(name, 'pu-status');
  if (!cid) {
    $('pu-save').disabled = false;
    return;
  }
  const isNew = !puEditing;
  const id = puEditing || uid('pu');
  const no = puEditing ? S.purchases[id].no || nextPuNo() : nextPuNo();
  const doc = {
    id,
    no,
    cust: cid,
    supplier: cname(cid),
    ref: ref || no,
    by: S.purchases[id]?.by || whoAmI(),
    date: $('pu-date').value || today(),
    due: $('pu-due').value || $('pu-date').value || today(),
    items,
    sub,
    amount,
    paid: Number($('pu-paid').value || 0),
    note: $('pu-note').value.trim(),
    created: S.purchases[id]?.created || new Date().toISOString(),
  };
  const ok = isNew
    ? await writeNumbered(
        'purchases',
        id,
        doc,
        'pnext',
        (d, n) => {
          d.no = fmtPuNo(n);
          if (!ref) d.ref = d.no;
        },
        'pu-status',
      )
    : await write('purchases', id, doc, 'pu-status');
  if (ok) {
    S.purchases[id] = doc;
    toast('Purchase bill ' + (isNew ? 'saved' : 'updated'));
    resetPurchase();
    renderAll();
    st.className = 'status';
    st.textContent =
      doc.ref +
      ' saved' +
      (items.filter((i) => i.pid).length ? ' · goods added to stock' : '') +
      ' · ' +
      cname(cid) +
      ' is under Sundry Creditors';
  }
  $('pu-save').disabled = false;
}
function renderPurchases() {
  const q = $('puSearch').value.toLowerCase(),
    f = $('puFilter').value,
    t = today();
  const list = Object.values(S.purchases)
    .filter((p) => (f === 'all' || puPending(p) > 0.5) && (!q || (p.supplier + ' ' + p.ref + ' ' + (p.no || '')).toLowerCase().includes(q)))
    .sort((a, b) => a.date.localeCompare(b.date));
  $('puEmpty').hidden = !S.ready || Object.keys(S.purchases).length > 0;
  $('puTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map((p) => {
          const od = Math.max(0, daysBetween(p.due || p.date, t)),
            pend = puPending(p);
          const items = (p.items || []).length
            ? '<div class="small muted">' +
              esc(p.items.map((i) => i.name + ' ×' + i.qty).join(', ')) +
              (purSqft(p) ? ' · ' + fx(purSqft(p)) + ' sq.ft' : '') +
              '</div>'
            : p.note
              ? '<div class="small muted">' + esc(p.note) + '</div>'
              : '';
          const sup =
            p.cust && S.customers[p.cust]
              ? `<a href="#" onclick="go('ledger','${p.cust}');return false">${esc(p.supplier)}</a>`
              : esc(p.supplier);
          return `<tr><td class="num">${fmtD(p.date)}</td><td class="num">${esc(p.ref)}${p.no && p.no !== p.ref ? '<div class="small muted">' + esc(p.no) + '</div>' : ''}</td><td>${sup}${items}</td><td class="r num">${inr(p.amount)}</td><td class="r num">${inr(p.paid)}</td><td class="r num"><b>${inr(pend)}</b></td><td class="num">${fmtD(p.due || p.date)}</td><td class="r">${pend > 0.5 ? (od > 0 ? `<span class="chip bad">${od} days</span>` : '<span class="chip warn">due</span>') : '<span class="chip good">paid</span>'}</td><td><div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="editPurchase('${p.id}')">Edit</button><button class="sm danger" onclick="askDelete('purchase','${p.id}')">×</button></div></td></tr>`;
        })
        .join('')
    : '<tr><td colspan="9" class="muted">No purchase bills.</td></tr>';
}
