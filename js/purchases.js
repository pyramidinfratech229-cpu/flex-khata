/* Flex Khata — purchase bills (bills payable) */

/* ---------- purchases ---------- */
let puEditing = null;
function puPending(p) {
  return Math.max(0, Number(p.amount || 0) - Number(p.paid || 0));
}
const fmtPuNo = (n) => 'PB-' + String(n).padStart(4, '0');
const nextPuNo = () => fmtPuNo(settings().pnext || 1);
function resetPurchase() {
  puEditing = null;
  $('pu-no').value = nextPuNo();
  $('puTitle').textContent = 'Purchase Bills';
  $('pu-cancel').hidden = true;
  ['pu-sup', 'pu-ref', 'pu-note'].forEach((i) => ($(i).value = ''));
  $('pu-amt').value = '';
  $('pu-paid').value = 0;
  $('pu-date').value = today();
  $('pu-due').value = '';
  $('pu-status').textContent = '';
}
function editPurchase(id) {
  const p = S.purchases[id];
  if (!p) return;
  closeModal();
  puEditing = id;
  $('puTitle').textContent = 'Edit Bill · ' + p.ref;
  $('pu-cancel').hidden = false;
  $('pu-sup').value = p.supplier;
  $('pu-ref').value = p.ref;
  $('pu-no').value = p.no || '';
  $('pu-date').value = p.date;
  $('pu-due').value = p.due || '';
  $('pu-amt').value = p.amount;
  $('pu-paid').value = p.paid || 0;
  $('pu-note').value = p.note || '';
  go('purchases');
}
async function savePurchase() {
  const st = $('pu-status');
  st.className = 'status err';
  const supplier = $('pu-sup').value.trim(),
    ref = $('pu-ref').value.trim(),
    amount = Number($('pu-amt').value || 0);
  if (!supplier) {
    st.textContent = 'Supplier name is required';
    return;
  }
  if (amount <= 0) {
    st.textContent = 'Enter the bill amount';
    return;
  }
  const isNew = !puEditing;
  const id = puEditing || uid('pu');
  const no = puEditing ? S.purchases[id].no || nextPuNo() : nextPuNo();
  const doc = {
    id,
    no,
    supplier,
    ref: ref || no,
    by: S.purchases[id]?.by || whoAmI(),
    date: $('pu-date').value || today(),
    due: $('pu-due').value || $('pu-date').value || today(),
    amount,
    paid: Number($('pu-paid').value || 0),
    note: $('pu-note').value.trim(),
    created: S.purchases[id]?.created || new Date().toISOString(),
  };
  $('pu-save').disabled = true;
  st.className = 'status';
  st.textContent = 'Saving…';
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
  }
  $('pu-save').disabled = false;
}
function renderPurchases() {
  const q = $('puSearch').value.toLowerCase(),
    f = $('puFilter').value,
    t = today();
  const sups = [...new Set(Object.values(S.purchases).map((p) => p.supplier))].sort();
  $('supList').innerHTML = sups.map((s) => `<option value="${esc(s)}">`).join('');
  const list = Object.values(S.purchases)
    .filter((p) => (f === 'all' || puPending(p) > 0.5) && (!q || (p.supplier + ' ' + p.ref).toLowerCase().includes(q)))
    .sort((a, b) => a.date.localeCompare(b.date));
  $('puEmpty').hidden = !S.ready || Object.keys(S.purchases).length > 0;
  $('puTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map((p) => {
          const od = Math.max(0, daysBetween(p.due || p.date, t)),
            pend = puPending(p);
          return `<tr><td class="num">${fmtD(p.date)}</td><td class="num">${esc(p.ref)}${p.no && p.no !== p.ref ? '<div class="small muted">' + esc(p.no) + '</div>' : ''}</td><td>${esc(p.supplier)}${p.note ? '<div class="small muted">' + esc(p.note) + '</div>' : ''}</td><td class="r num">${inr(p.amount)}</td><td class="r num">${inr(p.paid)}</td><td class="r num"><b>${inr(pend)}</b></td><td class="num">${fmtD(p.due || p.date)}</td><td class="r">${pend > 0.5 ? (od > 0 ? `<span class="chip bad">${od} days</span>` : '<span class="chip warn">due</span>') : '<span class="chip good">paid</span>'}</td><td><div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="editPurchase('${p.id}')">Edit</button><button class="sm danger" onclick="askDelete('purchase','${p.id}')">×</button></div></td></tr>`;
        })
        .join('')
    : '<tr><td colspan="9" class="muted">No purchase bills.</td></tr>';
}
