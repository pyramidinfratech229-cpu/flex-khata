/* Flex Khata — stock register (godown)

   Goods come IN with a "Stock In" entry, go OUT only on a delivery challan / cash invoice (or a "Stock Out"
   entry with a reason), and a PHYSICAL COUNT is compared with the book stock. A roll that left the godown
   without a challan shows up as a shortage in the next count.

   Stock is kept per product in the unit the product is sold by (rolls, sq.ft or pieces). */

/* ---------- calculations ---------- */
const STOCK_IN_HEADS = ['Purchase', 'Opening stock', 'Return from party', 'Other'];
const STOCK_OUT_HEADS = ['Damaged', 'Wastage / cutting loss', 'Sample', 'Own use', 'Other'];
const stockCache = { idx: {}, short: [] }; // refreshed by renderAll()
const unitWord = (p) => (!p ? '' : p.unit === 'roll' ? 'rolls' : p.unit === 'sqft' ? 'sq.ft' : 'pcs');
const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const moveKey = (m) => m.date + '|' + (m.created || '');
const stockValue = (p, qty) => (p.unit === 'roll' ? qty * p.sqft * p.rate : qty * p.rate);

// every movement of every product, oldest first: { productId: [moves] }
function stockIndex() {
  const idx = {};
  const add = (pid, m) => (idx[pid] = idx[pid] || []).push(m);
  for (const e of Object.values(S.stock))
    add(e.pid, { date: e.date, created: e.created || '', kind: e.kind, qty: Number(e.qty || 0), id: e.id, entry: e });
  for (const d of Object.values(S.docs)) {
    if (!movesGoods(d)) continue; // an invoice made from a challan — the goods already left on the challan
    for (const i of d.items)
      if (i.pid) add(i.pid, { date: d.date, created: d.created || '', kind: 'sale', qty: Number(i.qty || 0), id: d.id, doc: d });
  }
  // a purchase bill with items brings those goods in — no separate Stock In entry is needed for it
  for (const p of Object.values(S.purchases))
    for (const i of p.items || [])
      if (i.pid)
        add(i.pid, {
          date: p.date,
          created: p.created || '',
          kind: 'in',
          qty: Number(i.qty || 0),
          id: p.id,
          pur: p,
          entry: { head: 'Purchase bill ' + (p.ref || p.no || ''), party: p.supplier, note: '' },
        });
  for (const pid in idx) idx[pid].sort((a, b) => moveKey(a).localeCompare(moveKey(b)));
  return idx;
}

// Book stock of one product from its moves. A physical count is a checkpoint: the book stock becomes the counted
// quantity and the difference (counted − book) is kept as that count's shortage / excess.
function stockOf(moves) {
  let bal = 0,
    inQty = 0,
    saleQty = 0,
    outQty = 0,
    tracked = false,
    started = false;
  const counts = [],
    rows = [];
  for (const m of moves || []) {
    if (m.kind === 'count') {
      // the very first count (nothing entered before it) is the opening stock, not a shortage
      counts.push({ id: m.id, date: m.date, counted: m.qty, book: started ? q2(bal) : null, diff: started ? q2(m.qty - bal) : null });
      bal = m.qty;
      inQty = saleQty = outQty = 0;
      started = tracked = true;
    } else if (m.kind === 'in') {
      bal += m.qty;
      inQty += m.qty;
      started = tracked = true;
    } else if (m.kind === 'out') {
      bal -= m.qty;
      outQty += m.qty;
      tracked = true;
    } else {
      bal -= m.qty;
      saleQty += m.qty;
    }
    rows.push({ ...m, bal: q2(bal) });
  }
  return {
    tracked,
    bal: q2(bal),
    inQty: q2(inQty),
    saleQty: q2(saleQty),
    outQty: q2(outQty),
    counts,
    lastCount: counts[counts.length - 1] || null,
    rows,
  };
}

// products whose LAST physical count was short of the book stock
function stockShortages(idx) {
  idx = idx || stockIndex();
  const out = [];
  for (const p of Object.values(S.products)) {
    const lc = stockOf(idx[p.id]).lastCount;
    if (lc && lc.diff !== null && lc.diff < -0.005)
      out.push({ pid: p.id, name: p.name, short: -lc.diff, date: lc.date, value: stockValue(p, -lc.diff) });
  }
  return out.sort((a, b) => b.value - a.value);
}

// Gaps in a number series, e.g. DC-0007 missing between DC-0001 and DC-0042. `next` is the number the next new
// bill will get, so numbers deleted at the END of the series are caught as well.
function numberGaps(nos, prefix, next) {
  const re = new RegExp('^' + String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)$');
  const used = new Set();
  for (const no of nos) {
    const m = re.exec(no || '');
    if (m) used.add(Number(m[1]));
  }
  if (!used.size) return null;
  let min = Infinity,
    max = -Infinity;
  used.forEach((n) => {
    if (n < min) min = n;
    if (n > max) max = n;
  });
  if (Number(next || 0) - 1 > max) max = Number(next) - 1;
  const miss = [];
  for (let n = min; n <= max && miss.length < 500; n++) if (!used.has(n)) miss.push(n);
  return { min, max, miss };
}

/* ---------- screen ---------- */
function renderStock() {
  if (!isView('stock')) return;
  const idx = stockCache.idx;
  const q = $('skSearch').value.toLowerCase(),
    f = $('skFilter').value;
  const all = Object.values(S.products)
    .map((p) => ({ p, s: stockOf(idx[p.id]) }))
    .sort((a, b) => a.p.name.localeCompare(b.p.name));
  const tracked = all.filter((x) => x.s.tracked);
  const rolls = tracked.filter((x) => x.p.unit === 'roll');
  const sh = stockCache.short;
  $('sk-n').textContent = tracked.length;
  $('sk-rolls').textContent = fx(rolls.reduce((a, x) => a + x.s.bal, 0));
  $('sk-sqft').textContent = fx(rolls.reduce((a, x) => a + x.s.bal * x.p.sqft, 0)) + ' sq.ft';
  $('sk-val').textContent = inr(tracked.reduce((a, x) => a + stockValue(x.p, x.s.bal), 0));
  $('sk-short').textContent = sh.length;
  $('sk-short-val').textContent = sh.length ? inr(sh.reduce((a, x) => a + x.value, 0)) + ' at sale rate' : '';

  const isBad = (s) => s.tracked && (s.bal < -0.005 || (s.lastCount && s.lastCount.diff !== null && s.lastCount.diff < -0.005));
  const list = all.filter(
    (x) =>
      (f === 'all' || (f === 'short' ? isBad(x.s) : x.s.tracked)) && (!q || (x.p.name + ' ' + (x.p.type || '')).toLowerCase().includes(q)),
  );
  $('skEmpty').hidden = !S.ready || tracked.length > 0;
  $('skTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map(({ p, s }) => {
          const u = unitWord(p),
            lc = s.lastCount;
          const cnt = !lc
            ? '<span class="muted">not counted yet</span>'
            : `<span class="num">${fmtD(lc.date)} · ${fx(lc.counted)}</span> ` +
              (lc.diff === null
                ? '<span class="chip dim">Opening</span>'
                : lc.diff < -0.005
                  ? `<span class="chip bad">Short ${fx(-lc.diff)}</span>`
                  : lc.diff > 0.005
                    ? `<span class="chip warn">Excess ${fx(lc.diff)}</span>`
                    : '<span class="chip good">Matches</span>');
          const book = !s.tracked
            ? '<span class="muted">not tracked</span>'
            : `<b style="${s.bal < -0.005 ? 'color:var(--bad)' : ''}">${fx(s.bal)}</b> ${u}` +
              (p.unit === 'roll' ? `<div class="small muted">${fx(s.bal * p.sqft)} sq.ft</div>` : '') +
              (s.bal < -0.005 ? '<div><span class="chip bad">Stock In missing?</span></div>' : '');
          return `<tr><td><b>${esc(p.name)}</b><div class="small muted">${esc(p.type || '')}${p.type ? ' · ' : ''}in ${u}</div></td><td>${cnt}</td><td class="r num">${s.inQty ? fx(s.inQty) : ''}</td><td class="r num">${s.saleQty ? fx(s.saleQty) : ''}</td><td class="r num">${s.outQty ? fx(s.outQty) : ''}</td><td class="r num">${book}</td><td><button class="sm" onclick="openStockHistory('${p.id}')">History</button></td></tr>`;
        })
        .join('')
    : tracked.length || f === 'all'
      ? '<tr><td colspan="7" class="muted">Nothing matches.</td></tr>'
      : '';

  const ent = Object.values(S.stock)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.created || '').localeCompare(String(a.created || '')))
    .slice(0, 100);
  const KIND_CHIP = {
    in: '<span class="chip good">Stock In</span>',
    out: '<span class="chip warn">Stock Out</span>',
    count: '<span class="chip dim">Count</span>',
  };
  $('skMoves').querySelector('tbody').innerHTML = ent.length
    ? ent
        .map((e) => {
          const p = S.products[e.pid];
          let det = [e.head, e.party, e.note].filter(Boolean).map(esc).join(' · ');
          if (e.kind === 'count') {
            const c = stockOf(idx[e.pid]).counts.find((c) => c.id === e.id);
            det =
              !c || c.diff === null
                ? 'Opening count'
                : `book ${fx(c.book)} → counted ${fx(c.counted)} ` +
                  (c.diff < -0.005
                    ? `<span class="chip bad">short ${fx(-c.diff)}</span>`
                    : c.diff > 0.005
                      ? `<span class="chip warn">excess ${fx(c.diff)}</span>`
                      : '<span class="chip good">matches</span>');
          }
          return `<tr><td class="num">${fmtD(e.date)}</td><td>${KIND_CHIP[e.kind] || ''}</td><td>${esc(p ? p.name : e.name || '?')}</td><td class="r num">${fx(e.qty)} ${unitWord(p)}</td><td class="small">${det}</td><td class="small">${esc(e.by || '')}</td><td><div class="row" style="flex-wrap:nowrap">${e.kind !== 'count' ? `<button class="sm" onclick="openStockEntry('${e.kind}','${e.id}')">Edit</button>` : ''}<button class="sm danger" onclick="askDelete('stock','${e.id}')">×</button></div></td></tr>`;
        })
        .join('')
    : '<tr><td colspan="7" class="muted">No stock entries yet.</td></tr>';

  // number check: a missing number means a saved bill / receipt was deleted
  const s = settings(),
    pad = (n) => String(n).padStart(4, '0');
  const series = [
    [
      'Challans',
      s.prefix,
      Object.values(S.docs)
        .filter((d) => d.kind === 'DC')
        .map((d) => d.no),
      s.next,
    ],
    [
      'Invoices',
      s.iprefix,
      Object.values(S.docs)
        .filter((d) => d.kind === 'INV')
        .map((d) => d.no),
      s.inext,
    ],
    ['Receipts', s.rprefix, Object.values(S.payments).map((p) => p.no), s.rnext],
  ];
  $('skGaps').innerHTML =
    series
      .map(([label, prefix, nos, next]) => {
        const g = numberGaps(nos, prefix, next);
        if (!g) return `<div><b>${label}:</b> none yet</div>`;
        const range = `${esc(prefix)}-${pad(g.min)} to ${esc(prefix)}-${pad(g.max)}`;
        return g.miss.length
          ? `<div><b>${label}:</b> ${range} — <b style="color:var(--bad)">${g.miss.length} number${g.miss.length > 1 ? 's' : ''} missing</b>: ${g.miss
              .slice(0, 15)
              .map((n) => esc(prefix) + '-' + pad(n))
              .join(', ')}${g.miss.length > 15 ? '…' : ''}</div>`
          : `<div><b>${label}:</b> ${range} — no gaps</div>`;
      })
      .join('') +
    '<div style="margin-top:6px">A missing number means a saved bill or receipt was deleted. The Activity Log shows who deleted it and when.</div>';
}

/* ---------- stock in / stock out ---------- */
const findProduct = (name) => Object.values(S.products).find((p) => p.name.toLowerCase() === String(name).trim().toLowerCase());

function stockUnitHint() {
  const p = findProduct($('f-prod').value);
  $('f-unit').textContent = p ? '(' + unitWord(p) + ') · book stock ' + fx(stockOf(stockCache.idx[p.id]).bal) : '';
}

function openStockEntry(kind, id) {
  const e = id ? S.stock[id] : null;
  if (e) kind = e.kind;
  const isIn = kind === 'in';
  const heads = isIn ? STOCK_IN_HEADS : STOCK_OUT_HEADS;
  const prodName = e ? S.products[e.pid]?.name || e.name || '' : '';
  modal(`<h3>${e ? 'Edit ' : ''}${isIn ? 'Stock In — goods received in the godown' : 'Stock Out — not a sale'}</h3>
    ${isIn ? '<p class="help">For goods that arrive without a purchase bill (opening stock, return from a party). A purchase bill with items (Purchases screen) adds its goods to stock by itself — do not enter it here again.</p>' : '<p class="help">Only for goods that leave without a challan for a known reason (damage, sample, own use). Anything sold must go on a challan.</p>'}
    <div class="grid">
      <label><span class="req">Date</span><input type="date" id="f-date" value="${e ? e.date : today()}"></label>
      <label><span>${isIn ? 'Source' : 'Reason'}</span><select id="f-head">${heads.map((h) => `<option${e && e.head === h ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
      <label class="wide"><span class="req">Product</span><input id="f-prod" list="f-prodlist" value="${esc(prodName)}" placeholder="Type to search…" autocomplete="off" oninput="stockUnitHint()"><datalist id="f-prodlist">${Object.values(
        S.products,
      )
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => `<option value="${esc(p.name)}">`)
        .join('')}</datalist></label>
      <label><span class="req">Quantity</span><input type="number" id="f-qty" min="0" step="any" value="${e ? e.qty : ''}"><span class="small muted" id="f-unit"></span></label>
      <label><span>${isIn ? 'Supplier / bill no.' : 'Taken by / given to'}</span><input id="f-party" value="${esc(e?.party || '')}"></label>
      <label class="wide"><span>Note</span><input id="f-note" value="${esc(e?.note || '')}"></label>
    </div>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end"><button onclick="closeModal()">Cancel</button><button class="pri" id="f-save">Save</button></div></div>`);
  stockUnitHint();
  $('f-save').onclick = async () => {
    const st = $('f-status');
    st.className = 'status err';
    const p = findProduct($('f-prod').value),
      qty = q2($('f-qty').value);
    if (!p) {
      st.textContent = 'Pick a product from the list';
      return;
    }
    if (qty <= 0) {
      st.textContent = 'Enter the quantity';
      return;
    }
    const eid = id || uid('sk');
    const doc = {
      id: eid,
      kind,
      date: $('f-date').value || today(),
      pid: p.id,
      name: p.name,
      qty,
      head: $('f-head').value,
      party: $('f-party').value.trim(),
      note: $('f-note').value.trim(),
      by: e?.by || whoAmI(),
      created: e?.created || new Date().toISOString(),
    };
    if (e && e.sample) doc.sample = true;
    $('f-save').disabled = true;
    if (await write('stock', eid, doc, 'f-status')) {
      S.stock[eid] = doc;
      closeModal();
      toast((isIn ? 'Stock In' : 'Stock Out') + ' saved · ' + fx(qty) + ' ' + unitWord(p));
      renderAll();
    } else if ($('f-save')) $('f-save').disabled = false;
  };
  setTimeout(() => $('f-prod') && !e && $('f-prod').focus(), 50);
}

/* ---------- physical count ---------- */
function openStockCount() {
  modal(`<h3>Physical Count — what is actually in the godown</h3>
    <p class="help">Count the rolls on the floor and type the number against each product. Leave a product blank to skip it. The app compares your count with the book stock and shows any shortage.</p>
    <div class="row"><label><span>Count date</span><input type="date" id="f-date" value="${today()}" onchange="fillCountRows()"></label><label style="flex:1"><span>Search</span><input type="search" id="f-q" placeholder="Product…" oninput="filterCountRows()"></label></div>
    <div class="tablewrap" style="max-height:46vh;overflow:auto"><table class="count-table" style="min-width:0"><thead><tr><th>Product</th><th class="r">Book stock</th><th class="r">Counted</th></tr></thead><tbody id="f-rows"></tbody></table></div>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end"><button onclick="closeModal()">Cancel</button><button class="pri" id="f-save" onclick="saveStockCount()">Save count</button></div></div>`);
  fillCountRows();
}

function fillCountRows() {
  const date = $('f-date').value || today();
  const keep = {};
  document.querySelectorAll('#f-rows input').forEach((i) => (keep[i.dataset.pid] = i.value));
  const idx = stockIndex();
  const cut = date + '|' + new Date().toISOString(); // book stock as it stands at the end of the count date
  const list = Object.values(S.products)
    .map((p) => ({ p, s: stockOf((idx[p.id] || []).filter((m) => moveKey(m) <= cut)) }))
    .sort((a, b) => b.s.tracked - a.s.tracked || a.p.name.localeCompare(b.p.name));
  $('f-rows').innerHTML =
    list
      .map(
        ({ p, s }) =>
          `<tr data-name="${esc(p.name.toLowerCase())}"><td>${esc(p.name)}<div class="small muted">${unitWord(p)}</div></td><td class="r num">${s.tracked ? fx(s.bal) : '<span class="muted">—</span>'}</td><td class="r"><input type="number" min="0" step="any" data-pid="${p.id}" value="${esc(keep[p.id] || '')}" placeholder="${unitWord(p)}"></td></tr>`,
      )
      .join('') || '<tr><td colspan="3" class="muted">Add your products first (Products screen).</td></tr>';
  filterCountRows();
}

function filterCountRows() {
  const q = $('f-q').value.toLowerCase().trim();
  document.querySelectorAll('#f-rows tr').forEach((tr) => (tr.hidden = !!q && !(tr.dataset.name || '').includes(q)));
}

async function saveStockCount() {
  const st = $('f-status'),
    date = $('f-date').value || today(),
    base = Date.now(),
    list = [];
  document.querySelectorAll('#f-rows input').forEach((inp) => {
    const p = S.products[inp.dataset.pid];
    if (inp.value === '' || !p || Number(inp.value) < 0) return;
    const n = list.length,
      id = uid('sk') + n;
    // one millisecond apart so the entries of one count keep their order
    list.push({
      col: 'stock',
      id,
      doc: {
        id,
        kind: 'count',
        date,
        pid: p.id,
        name: p.name,
        qty: q2(inp.value),
        by: whoAmI(),
        created: new Date(base + n).toISOString(),
      },
    });
  });
  if (!list.length) {
    st.className = 'status err';
    st.textContent = 'Type the counted quantity for at least one product';
    return;
  }
  $('f-save').disabled = true;
  if (!(await writeMany(list, 'f-status'))) {
    $('f-save').disabled = false;
    return;
  }
  const idx = stockIndex();
  const res = list
    .map((x) => ({ p: S.products[x.doc.pid], c: stockOf(idx[x.doc.pid]).counts.find((c) => c.id === x.id) }))
    .filter((r) => r.c);
  const short = res.filter((r) => r.c.diff !== null && r.c.diff < -0.005);
  logEvent(
    'add',
    'stock',
    'Physical count on ' +
      fmtD(date) +
      ': ' +
      list.length +
      ' product' +
      (list.length > 1 ? 's' : '') +
      ' counted' +
      (short.length ? ' — SHORT: ' + short.map((r) => r.p.name + ' ' + fx(-r.c.diff)).join(', ') : ' — no shortage'),
  );
  renderAll();
  const chipOf = (c) =>
    c.diff === null
      ? '<span class="chip dim">Opening stock</span>'
      : c.diff < -0.005
        ? `<span class="chip bad">Short ${fx(-c.diff)}</span>`
        : c.diff > 0.005
          ? `<span class="chip warn">Excess ${fx(c.diff)}</span>`
          : '<span class="chip good">Matches</span>';
  modal(`<h3>Count saved · ${fmtD(date)}</h3>
    ${short.length ? `<div class="banner bad"><span>${short.length} product${short.length > 1 ? 's are' : ' is'} short — about ${inr(short.reduce((a, r) => a + stockValue(r.p, -r.c.diff), 0))} at sale rate. These goods left the godown without a challan or a Stock Out entry.</span></div>` : '<div class="banner" style="background:var(--accent-soft);color:var(--accent)"><span>No shortage in this count.</span></div>'}
    <div class="tablewrap"><table style="min-width:0"><thead><tr><th>Product</th><th class="r">Book stock</th><th class="r">Counted</th><th>Result</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.p.name)}</td><td class="r num">${r.c.book === null ? '—' : fx(r.c.book)}</td><td class="r num">${fx(r.c.counted)}</td><td>${chipOf(r.c)}</td></tr>`).join('')}</tbody></table></div>
    <div class="row end"><button class="pri" onclick="closeModal()">Close</button></div>`);
}

/* ---------- one product's stock history ---------- */
function openStockHistory(pid) {
  const p = S.products[pid];
  if (!p) return;
  const s = stockOf(stockCache.idx[pid]);
  const rowOf = (m) => {
    let what,
      inQ = '',
      outQ = '';
    if (m.kind === 'sale') {
      what = `${esc(m.doc.no)} · ${esc(cname(m.doc.cust))}`;
      outQ = fx(m.qty);
    } else if (m.kind === 'in') {
      what =
        'Stock In' +
        [m.entry.head, m.entry.party, m.entry.note]
          .filter(Boolean)
          .map((x) => ' · ' + esc(x))
          .join('');
      inQ = fx(m.qty);
    } else if (m.kind === 'out') {
      what =
        'Stock Out' +
        [m.entry.head, m.entry.party, m.entry.note]
          .filter(Boolean)
          .map((x) => ' · ' + esc(x))
          .join('');
      outQ = fx(m.qty);
    } else {
      const c = s.counts.find((c) => c.id === m.id);
      what =
        `<b>Physical count: ${fx(m.qty)}</b> ` +
        (c.diff === null
          ? '<span class="chip dim">Opening stock</span>'
          : c.diff < -0.005
            ? `<span class="chip bad">book ${fx(c.book)} · short ${fx(-c.diff)}</span>`
            : c.diff > 0.005
              ? `<span class="chip warn">book ${fx(c.book)} · excess ${fx(c.diff)}</span>`
              : '<span class="chip good">matches book</span>');
    }
    return `<tr><td class="num">${fmtD(m.date)}</td><td class="small">${what}</td><td class="r num">${inQ}</td><td class="r num">${outQ}</td><td class="r num"><b>${fx(m.bal)}</b></td></tr>`;
  };
  modal(`<h3>${esc(p.name)} — stock history</h3><p class="help">Quantities in ${unitWord(p)}. Book stock now: <b>${fx(s.bal)}</b>.</p>
    <div class="tablewrap" style="max-height:60vh;overflow:auto"><table style="min-width:0"><thead><tr><th>Date</th><th>Particulars</th><th class="r">In</th><th class="r">Out</th><th class="r">Balance</th></tr></thead><tbody>${s.rows.map(rowOf).join('') || '<tr><td colspan="5" class="muted">No movements yet.</td></tr>'}</tbody></table></div>
    <div class="row end"><button onclick="closeModal()">Close</button></div>`);
}

/* ---------- Excel ---------- */
function stockXLSX() {
  const idx = stockIndex();
  const sum = [
    [
      'Product',
      'Type',
      'Unit',
      'Last count date',
      'Last count qty',
      'Last count difference',
      'Stock in since',
      'Sold since (challan)',
      'Other out since',
      'Book stock now',
      'Sq.ft',
      'Value at sale rate',
    ],
  ];
  for (const p of Object.values(S.products).sort((a, b) => a.name.localeCompare(b.name))) {
    const s = stockOf(idx[p.id]);
    if (!s.tracked) continue;
    const lc = s.lastCount;
    sum.push([
      p.name,
      p.type || '',
      unitWord(p),
      lc ? fmtD(lc.date) : '',
      lc ? lc.counted : '',
      lc && lc.diff !== null ? lc.diff : '',
      s.inQty,
      s.saleQty,
      s.outQty,
      s.bal,
      p.unit === 'roll' ? q2(s.bal * p.sqft) : '',
      Math.round(stockValue(p, s.bal)),
    ]);
  }
  const ent = [['Date', 'Type', 'Product', 'Qty', 'Unit', 'Source / reason', 'Party', 'Note', 'Entered by']];
  for (const e of Object.values(S.stock).sort((a, b) => moveKey(a).localeCompare(moveKey(b)))) {
    const p = S.products[e.pid];
    ent.push([
      fmtD(e.date),
      { in: 'Stock In', out: 'Stock Out', count: 'Physical count' }[e.kind] || e.kind,
      p ? p.name : e.name || '',
      e.qty,
      unitWord(p),
      e.head || '',
      e.party || '',
      e.note || '',
      e.by || '',
    ]);
  }
  xlsxSave('stock_' + today() + '.xlsx', [
    { name: 'Stock', rows: [...firmRows('Stock Register', 'As on ' + fmtD(today())), ...sum] },
    { name: 'Entries', rows: ent },
  ]);
}
