/* Flex Khata — payment entry with bill-wise allocation */

/* ---------- payment ---------- */
let pmCust = null,
  pmEditing = null;
function showPmBal() {
  if (!pmCust) {
    $('pm-bal').textContent = '';
    $('pm-alloc-wrap').hidden = true;
    return;
  }
  const l = custLedger(pmCust, pmEditing);
  $('pm-bal').textContent =
    `Current balance: ${inr(l.bal)} · ${l.pending.length} bills pending` + (l.status === 'overdue' ? ` · ${l.overBy} days late` : '');
  const prev = {};
  [...$('pm-alloc').querySelectorAll('input')].forEach((i) => (prev[i.dataset.id] = i.value));
  if (pmEditing && !Object.keys(prev).length)
    for (const a of S.payments[pmEditing]?.against || []) {
      const k = allocKey(pmCust, a.id);
      if (k) prev[k] = (Number(prev[k]) || 0) + Number(a.amount || 0);
    }
  $('pm-alloc-wrap').hidden = !l.pending.length;
  $('pm-alloc').querySelector('tbody').innerHTML = l.pending
    .map((p) => {
      const key = p.type === 'opening' ? 'opening' : p.id;
      return `<tr><td class="num"><b>${esc(p.no)}</b></td><td class="num">${fmtD(p.date)}</td><td class="r num">${inr(p.debit)}</td><td class="r num"><b>${inr(p.left)}</b></td><td class="r"><input type="number" data-id="${key}" data-max="${p.left}" min="0" step="1" value="${prev[key] || ''}" style="text-align:right" oninput="allocSum()"></td></tr>`;
    })
    .join('');
  allocSum();
}
function readAlloc() {
  return [...$('pm-alloc').querySelectorAll('input')]
    .map((i) => ({ id: i.dataset.id, amount: Number(i.value || 0) }))
    .filter((a) => a.amount > 0);
}
function allocSum() {
  const amt = Number($('pm-amt').value || 0),
    s = readAlloc().reduce((a, x) => a + x.amount, 0);
  $('pm-alloc-sum').textContent = inr(s);
  $('pm-alloc-rest').textContent = inr(amt - s);
  $('pm-alloc-rest').style.color = amt - s < 0 ? 'var(--bad)' : '';
}
function autoAllocate() {
  let left = Number($('pm-amt').value || 0);
  [...$('pm-alloc').querySelectorAll('input')].forEach((i) => {
    const m = Number(i.dataset.max);
    const a = Math.min(left, m);
    i.value = a > 0 ? a : '';
    left -= a;
  });
  allocSum();
}
const fmtRcNo = (n) => (settings().rprefix || 'RC') + '-' + String(n).padStart(4, '0');
const nextRcNo = () => fmtRcNo(settings().rnext || 1);
// "Cash received by" — the person who is physically holding this cash (feeds the Cash Book)
function fillRecv(sel) {
  const h = cashHolders();
  const cur = sel || curUser?.name || 'Office';
  if (!h.includes(cur)) h.push(cur);
  $('pm-recv').innerHTML = h.map((x) => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
}
function pmModeChanged() {
  $('pm-recv-wrap').hidden = $('pm-mode').value !== 'Cash';
}
// Until the person picks a name themselves, a new payment defaults to whoever is logged in now.
let pmRecvTouched = false;
function refreshRecv() {
  if (!pmEditing && !pmRecvTouched) fillRecv();
}
function resetPayment() {
  pmEditing = null;
  $('pmTitle').textContent = 'Payment Entry';
  $('pm-cancel').hidden = true;
  $('pm-amt').value = '';
  $('pm-note').value = '';
  $('pm-date').value = today();
  $('pm-mode').value = 'Cash';
  $('pm-no').value = nextRcNo();
  pmRecvTouched = false;
  fillRecv();
  pmModeChanged();
  $('pm-alloc').querySelector('tbody').innerHTML = '';
  $('pm-status').textContent = '';
  showPmBal();
}
function editPayment(id) {
  const p = S.payments[id];
  if (!p) return;
  closeModal();
  pmEditing = id;
  pmCust = p.cust;
  $('pmTitle').textContent = 'Edit Payment · ' + fmtD(p.date);
  $('pm-cancel').hidden = false;
  $('pm-cust').value = cname(p.cust);
  $('pm-date').value = p.date;
  $('pm-amt').value = p.amount;
  $('pm-mode').value = p.mode;
  $('pm-note').value = p.note || '';
  $('pm-no').value = p.no || '—';
  fillRecv(p.recvBy || p.by);
  pmModeChanged();
  $('pm-alloc').querySelector('tbody').innerHTML = '';
  showPmBal();
  go('payment');
}
function viewPayment(id) {
  const p = S.payments[id];
  if (!p) return;
  const used = (p.against || []).reduce((s, a) => s + a.amount, 0);
  modal(
    `<h3>Payment${p.no ? ' ' + esc(p.no) : ''} · ${fmtD(p.date)}</h3><div class="grid"><div><div class="eyebrow">Party</div><b>${esc(cname(p.cust))}</b></div><div><div class="eyebrow">Amount</div><b class="num">${inr(p.amount)}</b></div><div><div class="eyebrow">Mode</div>${esc(p.mode)}${p.mode === 'Cash' ? ' · with ' + esc(p.recvBy || p.by || 'Office') : ''}</div><div><div class="eyebrow">Note</div>${esc(p.note || '—')}</div><div><div class="eyebrow">Entered by</div>${esc(p.by || '—')}</div></div><div><div class="eyebrow">Against bills</div>${(p.against || []).length ? '<table style="min-width:0"><tbody>' + p.against.map((a) => `<tr><td class="num">${esc(agName(a.id))}</td><td class="r num">${inr(a.amount)}</td></tr>`).join('') + (p.amount - used > 0.5 ? `<tr><td>On account</td><td class="r num">${inr(p.amount - used)}</td></tr>` : '') + '</tbody></table>' : '<span class="muted">On account (not linked to a bill)</span>'}</div><div class="row end"><button onclick="closeModal()">Close</button><button onclick="receiptPDF('${id}')">Receipt PDF</button><button class="pri" onclick="editPayment('${id}')">Edit</button></div>`,
  );
}
async function savePayment() {
  const st = $('pm-status');
  st.className = 'status err';
  if (!pmCust) {
    st.textContent = 'Select customer';
    return;
  }
  const amt = Number($('pm-amt').value || 0);
  if (amt <= 0) {
    st.textContent = 'Enter an amount';
    return;
  }
  const against = readAlloc();
  const s = against.reduce((a, x) => a + x.amount, 0);
  if (s > amt + 0.5) {
    st.textContent = 'Allocated more than the payment amount';
    return;
  }
  const isNew = !pmEditing;
  const id = pmEditing || uid('pm');
  const doc = {
    id,
    no: S.payments[id]?.no || '',
    by: S.payments[id]?.by || whoAmI(),
    cust: pmCust,
    date: $('pm-date').value || today(),
    amount: amt,
    mode: $('pm-mode').value,
    note: $('pm-note').value.trim(),
    against,
    created: S.payments[id]?.created || new Date().toISOString(),
  };
  $('pm-save').disabled = true;
  st.className = 'status';
  st.textContent = 'Saving…';
  if (doc.mode === 'Cash') doc.recvBy = $('pm-recv').value || 'Office';
  const ok = isNew
    ? await writeNumbered(
        'payments',
        id,
        doc,
        'rnext',
        (d, n) => {
          d.no = fmtRcNo(n);
        },
        'pm-status',
      )
    : await write('payments', id, doc, 'pm-status');
  if (ok) {
    S.payments[id] = doc;
    toast(
      inr(amt) +
        ' payment ' +
        (isNew ? 'saved' : 'updated') +
        (against.length ? ' against ' + against.map((a) => agName(a.id)).join(', ') : ''),
    );
    resetPayment();
    renderAll();
    showPmBal();
    $('pm-status').innerHTML = `${esc(doc.no || 'Payment')} saved · <a href="#" onclick="receiptPDF('${id}');return false">Receipt PDF</a>`;
  }
  $('pm-save').disabled = false;
}
