/* Flex Khata — dashboard and list screens, party picker */

/* ---------- render ---------- */
function renderAll() {
  const L = allLedgers();
  const over = Object.values(L).filter((l) => isDebtorLedger(l) && l.status === 'overdue').length;
  document.querySelectorAll('[data-pill="dashboard"]').forEach((p) => {
    p.textContent = over;
    p.hidden = !over;
  });
  stockCache.idx = stockIndex();
  stockCache.short = stockShortages(stockCache.idx);
  document.querySelectorAll('[data-pill="stock"]').forEach((p) => {
    p.textContent = stockCache.short.length;
    p.hidden = !stockCache.short.length;
  });
  renderDashboard(L);
  renderCustomers(L);
  renderProducts();
  renderDocs();
  renderPayments();
  renderLedger();
  renderPurchases();
  renderStock();
  renderCash();
  renderReport();
  renderLog();
  renderSettings();
  renderDataInfo();
  refreshRecv();
  $('railFoot').innerHTML =
    (curUser
      ? `<div style="margin-bottom:6px"><b>${esc(curUser.name)}</b> · <a href="#" onclick="logout();return false" style="color:inherit">Logout</a></div>`
      : '') +
    (S.ready
      ? `${Object.keys(S.customers).length} parties · ${Object.keys(S.products).length} products · ${Object.keys(S.docs).length} bills`
      : 'Loading data…') +
    `<div style="margin-top:4px">${esc(Store.label())}${Store.mode === 'cloud' && Store.user ? ' · <a href="#" onclick="cloudSignOut();return false" style="color:inherit">Sign out</a>' : ''}</div>`;
  $('brandSub').textContent = settings().name;
}
function renderDashboard(L) {
  const t = today(),
    month = t.slice(0, 7);
  $('todayLabel').textContent = 'Today · ' + fmtD(t);
  const debtors = Object.values(L).filter(isDebtorLedger),
    creditors = Object.values(L).filter((l) => !isDebtorLedger(l));
  $('t-out').textContent = inr(debtors.reduce((a, l) => a + Math.max(l.bal, 0), 0));
  $('t-overdue').textContent = debtors.filter((l) => l.status === 'overdue').length;
  $('t-pay').textContent = inr(creditors.reduce((a, l) => a + Math.max(l.bal, 0), 0));
  const payOver = creditors.filter((l) => l.status === 'overdue').length;
  $('t-pay-sub').textContent = payOver
    ? payOver + ' supplier' + (payOver > 1 ? 's' : '') + ' overdue'
    : creditors.length
      ? creditors.length + ' suppliers'
      : '';
  const td = Object.values(S.docs).filter((d) => d.date === t);
  $('t-chal').textContent = td.length;
  $('t-chal-amt').textContent = td.length ? inr(td.filter(isDebit).reduce((a, d) => a + d.total, 0)) : '';
  $('t-sqft').textContent = fx(td.filter(movesGoods).reduce((a, d) => a + docSqft(d), 0));
  $('t-sqft-m').textContent =
    'This month: ' +
    fx(
      Object.values(S.docs)
        .filter((d) => d.date.startsWith(month) && movesGoods(d))
        .reduce((a, d) => a + docSqft(d), 0),
    ) +
    ' sq.ft';
  $('t-coll').textContent = inr(
    Object.values(S.payments)
      .filter((p) => p.date === t)
      .reduce((a, p) => a + p.amount, 0),
  );
  const ch = cashByHolder();
  $('t-cash').textContent = inr(Object.values(ch).reduce((a, h) => a + h.bal, 0));
  $('t-cash-sub').textContent = Object.entries(ch)
    .filter(([n, h]) => Math.abs(h.bal) > 0.5)
    .sort((a, b) => b[1].bal - a[1].bal)
    .slice(0, 3)
    .map(([n, h]) => n + ' ' + inr(h.bal))
    .join(' · ');
  renderAlerts();
  const due = Object.entries(L)
    .filter(([id, l]) => isDebtorLedger(l) && l.bal > 0.5)
    .sort((a, b) => b[1].overBy - a[1].overBy || b[1].bal - a[1].bal)
    .slice(0, 15);
  $('dueList').innerHTML = due.length
    ? due
        .map(
          ([id, l]) =>
            `<div class="due-item" onclick="go('ledger','${id}')"><div><div class="nm">${esc(cname(id))}</div><div class="status">${S.customers[id].phone ? esc(S.customers[id].phone) + ' · ' : ''}${l.pending.length} bills unpaid · credit ${l.creditDays} days</div></div><span class="chip ${l.status === 'overdue' ? 'bad' : 'warn'}">${l.status === 'overdue' ? l.overBy + ' days late' : l.days + ' days'}</span><div class="amt num">${inr(l.bal)}</div></div>`,
        )
        .join('')
    : `<div class="empty">${S.ready ? '<b>Nothing outstanding</b><span>All parties are clear.</span>' : '<span>Loading…</span>'}</div>`;
  const rows = [
    ...td.map((d) => ({
      k: d.kind === 'INV' ? 'Invoice' : 'Challan',
      no: d.no,
      p: cname(d.cust),
      s: fx(docSqft(d)),
      a: d.total,
      act: `<div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="viewDoc('${d.id}')">View</button><button class="sm" onclick="editDoc('${d.id}')">Edit</button><button class="sm" onclick="downloadDoc('${d.id}')">PDF</button></div>`,
    })),
    ...Object.values(S.payments)
      .filter((p) => p.date === t)
      .map((p) => ({
        k: 'Payment',
        no: (p.no ? p.no + ' · ' : '') + p.mode,
        p: cname(p.cust),
        s: '',
        a: p.amount,
        act: `<div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="viewPayment('${p.id}')">View</button><button class="sm" onclick="editPayment('${p.id}')">Edit</button></div>`,
      })),
  ];
  $('todayTable').querySelector('tbody').innerHTML = rows.length
    ? rows
        .map(
          (r) =>
            `<tr><td><span class="chip ${r.k === 'Payment' ? 'good' : 'dim'}">${r.k}</span></td><td class="num">${esc(r.no)}</td><td>${esc(r.p)}</td><td class="r num">${r.s}</td><td class="r num">${inr(r.a)}</td><td>${r.act}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="6" class="muted">No entries yet today.</td></tr>';
}
function renderCustomers(L) {
  L = L || allLedgers();
  const q = $('custSearch').value.toLowerCase(),
    f = $('custFilter').value;
  const list = Object.values(S.customers)
    .filter((c) => {
      const l = L[c.id];
      if (f === 'debtor' && !isDebtorLedger(l)) return false;
      if (f === 'creditor' && isDebtorLedger(l)) return false;
      if (f === 'due' && l.bal <= 0.5) return false;
      if (f === 'overdue' && l.status !== 'overdue') return false;
      return !q || [c.company, c.name, c.phone, c.gst, c.city].join(' ').toLowerCase().includes(q);
    })
    .sort((a, b) => L[b.id].overBy - L[a.id].overBy || L[b.id].bal - L[a.id].bal);
  $('custEmpty').hidden = !S.ready || Object.keys(S.customers).length > 0;
  const all = Object.values(L),
    recv = all.filter(isDebtorLedger),
    pay = all.filter((l) => !isDebtorLedger(l));
  $('custSummary').innerHTML = all.length
    ? `<span class="chip dim">Sundry Debtors</span> ${recv.length} ${recv.length === 1 ? 'party' : 'parties'} · receivable <b class="num">${inr(recv.reduce((a, l) => a + Math.max(l.bal, 0), 0))}</b> &nbsp; <span class="chip warn">Sundry Creditors</span> ${pay.length} ${pay.length === 1 ? 'supplier' : 'suppliers'} · payable <b class="num">${inr(pay.reduce((a, l) => a + Math.max(l.bal, 0), 0))}</b>`
    : '';
  $('custTable').querySelector('tbody').innerHTML = list
    .map((c) => {
      const l = L[c.id],
        cr = !isDebtorLedger(l);
      return `<tr class="clickable" onclick="go('ledger','${c.id}')"><td><b>${esc(c.company)}</b> <span class="chip ${cr ? 'warn' : 'dim'}">${cr ? 'Creditor' : 'Debtor'}</span>${c.name ? '<div class="small muted">' + esc(c.name) + '</div>' : ''}${c.gst ? '<div class="small muted num">' + esc(c.gst) + '</div>' : ''}</td><td>${esc(c.phone || '')}<div class="small muted">${esc(c.city || '')}</div></td><td class="r num">${c.credit ?? settings().credit}</td><td class="r num">${fx(l.sqft)}</td><td class="r num"><b>${inr(l.bal)}</b><div class="small muted">${cr ? 'you owe' : 'owes you'}</div></td><td>${chip(l)}</td><td><button class="sm" onclick="event.stopPropagation();openCustomer('${c.id}')">Edit</button></td></tr>`;
    })
    .join('');
}
function renderProducts() {
  const q = $('prodSearch').value.toLowerCase(),
    t = $('prodType').value;
  const types = [
    ...new Set(
      Object.values(S.products)
        .map((p) => p.type)
        .filter(Boolean),
    ),
  ].sort();
  const sel = $('prodType');
  if (sel.options.length !== types.length + 1) {
    sel.innerHTML = '<option value="">All types</option>' + types.map((x) => `<option>${esc(x)}</option>`).join('');
    sel.value = t;
  }
  const sold = {};
  for (const d of Object.values(S.docs)) if (movesGoods(d)) for (const i of d.items) sold[i.pid] = (sold[i.pid] || 0) + Number(i.qty || 0);
  const list = Object.values(S.products)
    .filter((p) => (!t || p.type === t) && (!q || [p.name, p.type, p.hsn].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  $('prodEmpty').hidden = !S.ready || Object.keys(S.products).length > 0;
  $('prodTable').querySelector('tbody').innerHTML = list
    .map(
      (p) =>
        `<tr><td><b>${esc(p.name)}</b>${p.desc ? '<div class="small muted">' + esc(p.desc) + '</div>' : ''}</td><td>${esc(p.type || '')}</td><td class="num">${esc(p.hsn || '')}</td><td>${UNITS[p.unit] || p.unit}</td><td class="num small">${p.unit === 'roll' && p.widthM ? fx(p.widthM) + ' × ' + fx(p.lengthM) + ' m' : ''}</td><td class="r num">${p.unit === 'roll' ? fx(p.sqft) : '—'}</td><td class="r num">₹${fx(p.rate)}${p.unit === 'pcs' ? '/pc' : '/sq.ft'}</td><td class="r num">${p.unit === 'roll' ? inr(p.sqft * p.rate) : '—'}</td><td class="r num">${fx(sold[p.id] || 0)} ${p.unit === 'roll' ? 'rolls' : p.unit}</td><td><button class="sm" onclick="openProduct('${p.id}')">Edit</button></td></tr>`,
    )
    .join('');
}
function renderDocs() {
  const q = $('chalSearch').value.toLowerCase(),
    k = $('chalKind').value,
    f = $('chalFrom').value,
    t = $('chalTo').value;
  const list = Object.values(S.docs)
    .filter(
      (d) =>
        (!k || (k === 'DCopen' ? d.kind === 'DC' && !d.billed : d.kind === k)) &&
        (!f || d.date >= f) &&
        (!t || d.date <= t) &&
        (!q || (d.no + ' ' + cname(d.cust)).toLowerCase().includes(q)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created || '').localeCompare(a.created || ''))
    .slice(0, 100);
  $('chalTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map(
          (d) =>
            `<tr><td class="num"><b>${esc(d.no)}</b><div>${d.kind === 'INV' ? '<span class="chip good">Invoice</span>' : d.billed ? `<span class="chip dim">Billed → ${esc(S.docs[d.billed]?.no || '')}</span>` : '<span class="chip warn">Challan · unbilled</span>'}</div></td><td class="num">${fmtD(d.date)}</td><td>${esc(cname(d.cust))}</td><td class="small">${esc(d.items.map((i) => i.name + ' ×' + i.qty).join(', '))}</td><td class="r num">${fx(docSqft(d))}</td><td class="r num"><b>${inr(d.total)}</b></td><td><div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="viewDoc('${d.id}')">View</button><button class="sm" onclick="downloadDoc('${d.id}')">PDF</button><button class="sm" onclick="copyDocText('${d.id}')">Copy</button>${d.kind === 'DC' && !d.billed ? `<button class="sm pri" onclick="convertToInvoice('${d.id}')">Make Invoice</button>` : ''}<button class="sm" onclick="editDoc('${d.id}')">Edit</button><button class="sm danger" onclick="askDelete('doc','${d.id}')">×</button></div></td></tr>`,
        )
        .join('')
    : '<tr><td colspan="7" class="muted">No bills yet.</td></tr>';
}
function renderPayments() {
  const q = $('paySearch').value.toLowerCase();
  const list = Object.values(S.payments)
    .filter((p) => !q || (cname(p.cust) + ' ' + (p.note || '') + ' ' + p.mode + ' ' + (p.no || '')).toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.created || '').localeCompare(String(a.created || '')))
    .slice(0, 100);
  $('payTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map(
          (p) =>
            `<tr><td class="num">${esc(p.no || '')}</td><td class="num">${fmtD(p.date)}</td><td>${esc(cname(p.cust))}</td><td>${esc(p.mode)}${p.mode === 'Cash' && (p.recvBy || p.by) ? '<div class="small muted">with ' + esc(p.recvBy || p.by) + '</div>' : ''}</td><td class="small">${(p.against || []).length ? '<span class="chip dim">' + esc(p.against.map((a) => agName(a.id)).join(', ')) + '</span> ' : ''}${esc(p.note || '')}</td><td class="r num"><b>${inr(p.amount)}</b></td><td><div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="viewPayment('${p.id}')">View</button><button class="sm" onclick="editPayment('${p.id}')">Edit</button><button class="sm" onclick="receiptPDF('${p.id}')">PDF</button><button class="sm danger" onclick="askDelete('payment','${p.id}')">×</button></div></td></tr>`,
        )
        .join('')
    : '<tr><td colspan="7" class="muted">No payments.</td></tr>';
}
function renderSettings() {
  if (document.activeElement && document.activeElement.closest('#v-settings')) return;
  const s = settings();
  $('st-name').value = s.name;
  $('st-addr').value = s.addr;
  $('st-phone').value = s.phone;
  $('st-gst').value = s.gst;
  $('st-prefix').value = s.prefix;
  $('st-next').value = s.next;
  $('st-iprefix').value = s.iprefix;
  $('st-inext').value = s.inext;
  $('st-credit').value = s.credit;
  $('st-bank').value = s.bank;
  $('st-note').value = s.note;
  $('st-rprefix').value = s.rprefix;
  $('st-rnext').value = s.rnext;
  $('st-holders').value = (s.holders || []).join(', ');
  for (const i of ['st-next', 'st-inext', 'st-rnext']) $(i).dataset.shown = $(i).value;
  $('usersCard').hidden = !canAdmin();
  $('usersLocked').hidden = canAdmin();
  const hasSample = Object.values(S.customers).some((c) => c.sample) || Object.values(S.products).some((p) => p.sample);
  $('st-sample').disabled = !hasSample;
  $('st-sample-load').disabled = hasSample;
  const cur = JSON.stringify(users());
  if (cur !== usersBase && (usersDraft === null || JSON.stringify(usersDraft) === usersBase)) {
    usersBase = cur;
    usersDraft = users().map((u) => ({ ...u }));
    renderUsers();
  } else if (usersDraft === null) {
    usersDraft = [];
    renderUsers();
  }
}

/* ---------- party picker ---------- */
// opts.group = 'creditor' on the purchase screen: suppliers are listed first and a new name is filed as a supplier
function attachPicker(inputId, listId, onPick, opts = {}) {
  const inp = $(inputId),
    ul = $(listId);
  const want = opts.group || 'debtor';
  let idx = -1;
  const show = () => {
    const q = inp.value.toLowerCase().trim();
    const list = Object.values(S.customers)
      .filter((c) => !q || (c.company + ' ' + (c.name || '') + ' ' + (c.phone || '')).toLowerCase().includes(q))
      .sort((a, b) => (partyGroup(a) === want ? 0 : 1) - (partyGroup(b) === want ? 0 : 1) || a.company.localeCompare(b.company))
      .slice(0, 12);
    ul.innerHTML =
      list
        .map(
          (c, i) =>
            `<li data-id="${c.id}" class="${i === idx ? 'sel' : ''}"><span>${esc(c.company)}${isCreditor(c) ? ' <span class="chip warn">Supplier</span>' : ''}<span class="small muted"> ${esc(c.city || '')}</span></span><span class="num small muted">${inr(partyLedger(c.id).bal)}</span></li>`,
        )
        .join('') +
      (q && !list.length
        ? `<li data-new="1"><span>+ Add "${esc(inp.value)}" as new ${want === 'creditor' ? 'supplier' : 'customer'}</span></li>`
        : '');
    ul.hidden = !ul.children.length;
  };
  let blurT;
  inp.addEventListener('focus', () => {
    clearTimeout(blurT); // back in the box before the list closed: keep it open
    idx = -1;
    show();
  });
  inp.addEventListener('input', () => {
    idx = -1;
    show();
    onPick(null);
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
      ul.children[idx].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      e.preventDefault();
    } else if (e.key === 'Escape') {
      ul.hidden = true;
    }
  });
  ul.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();
    if (li.dataset.new) {
      openCustomer(
        null,
        inp.value,
        (id) => {
          inp.value = cname(id);
          onPick(id);
        },
        want,
      );
    } else {
      inp.value = cname(li.dataset.id);
      onPick(li.dataset.id);
    }
    ul.hidden = true;
  });
  inp.addEventListener('blur', () => (blurT = setTimeout(() => (ul.hidden = true), 150)));
}
