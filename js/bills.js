/* Flex Khata — delivery challan and cash invoice */

/* ---------- challan / invoice ---------- */
let chCust = null,
  chEditing = null,
  chKind = 'DC',
  chFrom = null;
function setKind(k) {
  if (chEditing && S.docs[chEditing] && S.docs[chEditing].kind !== k) {
    toast('The type cannot be changed while editing a saved bill');
    return;
  }
  chKind = k;
  document.querySelectorAll('#kindSeg button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  if (!chEditing) {
    $('ch-no').value = nextNo(k);
    $('chalTitle').textContent = 'New ' + KIND[k];
  }
}
function fmtNo(k, n) {
  const s = settings();
  return (k === 'INV' ? s.iprefix : s.prefix) + '-' + String(n).padStart(4, '0');
}
function nextNo(k) {
  const s = settings();
  return fmtNo(k, k === 'INV' ? s.inext : s.next);
}
function newDoc(k, cust) {
  resetDoc();
  setKind(k);
  if (cust) {
    chCust = cust;
    $('ch-cust').value = cname(cust);
    showChBal();
  }
  go('challan');
}
function showChBal() {
  if (!chCust) {
    $('ch-bal').textContent = '';
    return;
  }
  const l = custLedger(chCust);
  $('ch-bal').textContent =
    `Previous balance: ${inr(l.bal)}` +
    (l.status === 'overdue' ? ` · ${l.overBy} days late` : '') +
    (S.customers[chCust].note ? ' · ' + S.customers[chCust].note : '');
}
// one item line, on the challan / invoice screen (default) or on a purchase bill (host = 'pu-lines')
function addLine(item, host = 'ch-lines', onChange = recalcLines) {
  const d = document.createElement('div');
  d.className = 'line';
  d.innerHTML = `<div class="pick"><input class="l-name" placeholder="Product / roll…" autocomplete="off" value="${esc(item?.name || '')}"><ul hidden></ul></div><input class="l-hsn hsn" placeholder="HSN" value="${esc(item?.hsn || '')}"><input type="number" class="l-qty" placeholder="rolls" min="0" step="any" value="${item?.qty ?? ''}"><input type="number" class="l-per" placeholder="sq.ft (opt.)" title="Sq.ft per unit. Leave blank for a standee, frame or any item priced per piece: amount = qty × rate" min="0" step="any" value="${item?.per ?? ''}"><input type="number" class="l-sqft" placeholder="sq.ft" readonly value="${item?.sqft ?? ''}"><input type="number" class="l-rate" placeholder="rate" min="0" step="0.01" value="${item?.rate ?? ''}"><div class="amt">₹0</div><button class="sm danger" title="Remove">×</button><input class="l-desc" placeholder="Description (printed under the item) — size, GSM, quality, job…" value="${esc(item?.desc || '')}" style="grid-column:1/-1;font-size:13px">`;
  d.dataset.pid = item?.pid || '';
  d.dataset.unit = item?.unit || 'roll';
  const inp = d.querySelector('.l-name'),
    ul = d.querySelector('ul');
  let idx = -1;
  const show = () => {
    const q = inp.value.toLowerCase().trim();
    const list = Object.values(S.products)
      .filter((p) => !q || (p.name + ' ' + p.type + ' ' + p.hsn).toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 10);
    ul.innerHTML = list
      .map(
        (p, i) =>
          `<li data-id="${p.id}" class="${i === idx ? 'sel' : ''}"><span>${esc(p.name)} <span class="small muted">${esc(p.type || '')}</span></span><span class="small muted num">${p.unit === 'roll' ? fx(p.sqft) + ' sq.ft · ' : ''}₹${fx(p.rate)}${p.unit === 'pcs' ? '/pc' : '/sqft'}</span></li>`,
      )
      .join('');
    ul.hidden = !list.length;
  };
  const pick = (p) => {
    inp.value = p.name;
    d.dataset.pid = p.id;
    d.dataset.unit = p.unit;
    d.querySelector('.l-desc').value = p.desc || '';
    d.querySelector('.l-hsn').value = p.hsn || '';
    d.querySelector('.l-per').value = p.unit === 'roll' ? p.sqft : p.unit === 'sqft' ? 1 : '';
    d.querySelector('.l-per').readOnly = p.unit !== 'roll';
    d.querySelector('.l-qty').placeholder = p.unit === 'roll' ? 'rolls' : p.unit === 'sqft' ? 'sq.ft' : 'pcs';
    d.querySelector('.l-rate').value = p.rate || '';
    ul.hidden = true;
    d.querySelector('.l-qty').focus();
    recalcLines();
  };
  if (item) {
    d.querySelector('.l-per').readOnly = item.unit !== 'roll';
    d.querySelector('.l-qty').placeholder = item.unit === 'roll' ? 'rolls' : item.unit === 'sqft' ? 'sq.ft' : 'pcs';
  }
  let blurT;
  inp.addEventListener('focus', () => {
    clearTimeout(blurT);
    idx = -1;
    show();
  });
  inp.addEventListener('input', () => {
    idx = -1;
    d.dataset.pid = '';
    show();
  });
  inp.addEventListener('keydown', (e) => {
    const n = ul.children.length;
    if (e.key === 'ArrowDown') {
      idx = (idx + 1) % n;
      show();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      idx = (idx - 1 + n) % n;
      show();
      e.preventDefault();
    } else if (e.key === 'Enter' && idx >= 0) {
      pick(S.products[ul.children[idx].dataset.id]);
      e.preventDefault();
    } else if (e.key === 'Escape') ul.hidden = true;
  });
  ul.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (li) {
      e.preventDefault();
      pick(S.products[li.dataset.id]);
    }
  });
  inp.addEventListener('blur', () => (blurT = setTimeout(() => (ul.hidden = true), 150)));
  d.querySelector('button').onclick = () => {
    d.remove();
    if (!$(host).children.length) addLine(undefined, host, onChange);
    onChange();
  };
  d.querySelectorAll('.l-qty,.l-per,.l-rate').forEach((x) => x.addEventListener('input', onChange));
  $(host).appendChild(d);
  if (!item) inp.focus();
}
function readLines(host = 'ch-lines') {
  return [...$(host).children]
    .map((d) => {
      const unit = d.dataset.unit || 'roll',
        qty = Number(d.querySelector('.l-qty').value || 0),
        per = Number(d.querySelector('.l-per').value || 0),
        rate = Number(d.querySelector('.l-rate').value || 0);
      const { sqft, amount } = lineCalc(unit, qty, per, rate); // no sq.ft given → priced per piece
      d.querySelector('.l-sqft').value = sqft || '';
      d.querySelector('.amt').textContent = inr(amount);
      return {
        pid: d.dataset.pid || '',
        name: d.querySelector('.l-name').value.trim(),
        desc: d.querySelector('.l-desc').value.trim(),
        hsn: d.querySelector('.l-hsn').value.trim(),
        unit,
        qty,
        per,
        sqft,
        rate,
        amount,
      };
    })
    .filter((i) => i.name && i.qty > 0);
}
function recalcLines() {
  const items = readLines();
  const sub = items.reduce((a, i) => a + i.amount, 0);
  const disc = Number($('ch-disc').value || 0),
    fr = Number($('ch-freight').value || 0);
  $('ch-sqft').textContent = fx(items.reduce((a, i) => a + i.sqft, 0));
  $('ch-sub').textContent = inr(sub);
  $('ch-total').textContent = inr(sub - disc + fr);
}
function resetDoc() {
  chEditing = null;
  chCust = null;
  chFrom = null;
  $('ch-date').value = today();
  $('ch-cust').value = '';
  $('ch-bal').textContent = '';
  $('ch-vehicle').value = '';
  $('ch-addr').value = '';
  $('ch-note').value = settings().note;
  $('ch-disc').value = 0;
  $('ch-freight').value = 0;
  $('ch-lines').innerHTML = '';
  addLine();
  addLine();
  recalcLines();
  $('ch-status').textContent = '';
  setKind(chKind);
  document.activeElement?.blur();
}
function fillDoc(d) {
  chCust = d.cust;
  $('ch-date').value = d.date;
  $('ch-cust').value = cname(d.cust);
  showChBal();
  $('ch-vehicle').value = d.vehicle || '';
  $('ch-addr').value = d.addr || '';
  $('ch-note').value = d.note || '';
  $('ch-disc').value = d.disc || 0;
  $('ch-freight').value = d.freight || 0;
  $('ch-lines').innerHTML = '';
  d.items.forEach((i) => addLine(i));
  recalcLines();
}
function editDoc(id) {
  const d = S.docs[id];
  if (!d) return;
  resetDoc();
  chEditing = id;
  chKind = d.kind;
  setKind(d.kind);
  $('chalTitle').textContent = 'Edit ' + KIND[d.kind] + ' · ' + d.no;
  $('ch-no').value = d.no;
  chFrom = d.fromChallan || null;
  fillDoc(d);
  go('challan');
}
function convertToInvoice(id) {
  const d = S.docs[id];
  if (!d || d.kind !== 'DC') return;
  resetDoc();
  chKind = 'INV';
  setKind('INV');
  chFrom = id;
  $('chalTitle').textContent = 'Invoice for ' + d.no;
  fillDoc(d);
  $('ch-date').value = today();
  go('challan');
  $('ch-status').textContent =
    'Will be linked to challan ' + d.no + ' — the challan then stops counting in the ledger, the invoice counts instead.';
}
async function saveDoc() {
  const st = $('ch-status');
  st.className = 'status err';
  if (!chCust) {
    st.textContent = 'Select a customer from the list';
    return;
  }
  const items = readLines();
  if (!items.length) {
    st.textContent = 'Add at least one item with quantity';
    return;
  }
  const sub = items.reduce((a, i) => a + i.amount, 0),
    disc = Number($('ch-disc').value || 0),
    freight = Number($('ch-freight').value || 0);
  const isNew = !chEditing;
  const id = chEditing || uid(chKind === 'INV' ? 'inv' : 'dc');
  let no = chEditing ? S.docs[id].no : nextNo(chKind);
  const doc = {
    id,
    kind: chKind,
    no,
    by: S.docs[id]?.by || whoAmI(),
    date: $('ch-date').value || today(),
    cust: chCust,
    vehicle: $('ch-vehicle').value.trim(),
    addr: $('ch-addr').value.trim(),
    note: $('ch-note').value.trim(),
    items,
    sub,
    disc,
    freight,
    total: Math.round((sub - disc + freight) * 100) / 100,
    created: S.docs[id]?.created || new Date().toISOString(),
  };
  if (chKind === 'INV' && chFrom) doc.fromChallan = chFrom;
  if (chEditing && S.docs[id].billed) doc.billed = S.docs[id].billed;
  $('ch-save').disabled = true;
  st.className = 'status';
  st.textContent = 'Saving…';
  // a new bill takes its number and moves the counter in one step, so two people saving together never get the same number
  const ok = isNew
    ? await writeNumbered(
        'docs',
        id,
        doc,
        chKind === 'INV' ? 'inext' : 'next',
        (d, n) => {
          d.no = fmtNo(d.kind, n);
        },
        'ch-status',
      )
    : await write('docs', id, doc, 'ch-status');
  if (ok) {
    S.docs[id] = doc;
    no = doc.no;
    if (chKind === 'INV' && chFrom && S.docs[chFrom]) {
      const dc = { ...S.docs[chFrom], billed: id };
      if (await write('docs', chFrom, dc, 'ch-status', { silent: true })) S.docs[chFrom] = dc;
    }
    toast(no + ' saved');
    const saved = id;
    resetDoc();
    renderAll();
    st.innerHTML = `${esc(no)} saved · <a href="#" onclick="downloadDoc('${saved}');return false">Download</a> · <a href="#" onclick="copyDocText('${saved}');return false">Copy text</a>`;
  }
  $('ch-save').disabled = false;
}

/* ---------- challan / invoice: view, text copy ---------- */
function docText(d) {
  const s = settings();
  return (
    `*${s.name}*\n${KIND[d.kind]} ${d.no} · ${fmtD(d.date)}\nParty: ${cname(d.cust)}\n` +
    d.items
      .map(
        (i) =>
          `• ${i.name}${i.desc ? ' - ' + i.desc : ''} (HSN ${i.hsn}) ${fx(i.qty)} ${unitLabel(i)}${unitLabel(i) === 'roll' ? ' × ' + fx(i.per) + ' = ' + fx(i.sqft) + ' sq.ft' : ''} @ ₹${fx(i.rate)} = ${inr(i.amount)}`,
      )
      .join('\n') +
    `\nTotal sq.ft: ${fx(docSqft(d))}\n${d.disc ? 'Discount: ' + inr(d.disc) + '\n' : ''}${d.freight ? 'Freight: ' + inr(d.freight) + '\n' : ''}*Total: ${inr(d.total)}*` +
    (d.note ? '\n' + d.note : '')
  );
}
function copyDocText(id) {
  copyText(docText(S.docs[id]));
}
function viewDoc(id) {
  const d = S.docs[id];
  if (!d) return;
  const L = custLedger(d.cust);
  const row = L.rows.find((r) => r.type === 'doc' && r.id === id);
  const pays = Object.values(S.payments).filter((p) => (p.against || []).some((a) => a.id === id));
  modal(`<h3>${KIND[d.kind]} ${esc(d.no)} · ${fmtD(d.date)}</h3><div class="row"><b>${esc(cname(d.cust))}</b>${d.by ? '<span class="chip dim">by ' + esc(d.by) + '</span>' : ''}${d.vehicle ? '<span class="muted">· ' + esc(d.vehicle) + '</span>' : ''}${d.fromChallan ? '<span class="chip dim">against ' + esc(agName(d.fromChallan)) + '</span>' : ''}${d.billed ? '<span class="chip dim">billed as ' + esc(agName(d.billed)) + '</span>' : ''}</div>
  <div class="tablewrap"><table style="min-width:0"><thead><tr><th>Item</th><th>HSN</th><th class="r">Qty</th><th class="r">Sq.ft</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${d.items.map((i) => `<tr><td>${esc(i.name)}${i.desc ? '<div class="small muted">' + esc(i.desc) + '</div>' : ''}</td><td class="num">${esc(i.hsn)}</td><td class="r num">${fx(i.qty)} ${unitLabel(i)}</td><td class="r num">${i.sqft ? fx(i.sqft) : ''}</td><td class="r num">${fx(i.rate)}</td><td class="r num">${inr(i.amount)}</td></tr>`).join('')}</tbody></table></div>
  <div class="totals"><table><tr><td class="muted">Total sq.ft</td><td class="r num">${fx(docSqft(d))}</td></tr><tr><td class="muted">Sub-total</td><td class="r num">${inr(d.sub)}</td></tr>${d.disc ? `<tr><td class="muted">Discount</td><td class="r num">-${inr(d.disc)}</td></tr>` : ''}${d.freight ? `<tr><td class="muted">Freight</td><td class="r num">${inr(d.freight)}</td></tr>` : ''}<tr><td><b>Total</b></td><td class="r num"><b>${inr(d.total)}</b></td></tr>${row ? `<tr><td class="muted">Received against this bill</td><td class="r num">${inr(d.total - row.left)}</td></tr><tr><td><b>Pending</b></td><td class="r num"><b style="color:${row.left > 0.5 ? 'var(--bad)' : 'var(--good)'}">${inr(row.left)}</b></td></tr>` : '<tr><td colspan="2" class="muted small">Challan already invoiced — see the invoice for balance.</td></tr>'}</table></div>
  ${pays.length ? '<div><div class="eyebrow">Payments linked</div>' + pays.map((p) => `<div class="small">${fmtD(p.date)} · ${esc(p.mode)} · <b class="num">${inr(p.against.find((a) => a.id === id).amount)}</b>${p.note ? ' · ' + esc(p.note) : ''}</div>`).join('') + '</div>' : ''}
  ${d.note ? '<p class="help">' + esc(d.note) + '</p>' : ''}
  <div class="row end"><button onclick="closeModal()">Close</button><button onclick="copyDocText('${id}')">Copy text</button><button onclick="downloadDoc('${id}')">PDF</button>${d.kind === 'DC' && !d.billed ? `<button onclick="closeModal();convertToInvoice('${id}')">Make Invoice</button>` : ''}<button class="pri" onclick="closeModal();editDoc('${id}')">Edit</button></div>`);
}
