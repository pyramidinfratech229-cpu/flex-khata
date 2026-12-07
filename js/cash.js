/* Flex Khata — cash book

   Every cash payment from a party is recorded in the name of the person who received it ("Cash received by").
   The cash stays in that person's name until an entry here moves it: handed over to someone else, deposited
   in the bank, or spent. So the books always say who should be holding how much cash. */

/* ---------- calculations ---------- */
const CASH_OUT_HEADS = ['Expense', 'Supplier payment', 'Salary / wages', 'Partner drawings', 'Bank deposit', 'Other'];
const CASH_IN_HEADS = ['Opening cash', 'Bank withdrawal', 'Capital from partner', 'Other income', 'Other'];

// everyone who can hold cash: "Office" (the cash box), the app users, the extra names from Settings, and any name already used
function cashHolders() {
  const set = new Set(['Office']);
  users().forEach((u) => set.add(u.name));
  (settings().holders || []).forEach((h) => set.add(h));
  for (const p of Object.values(S.payments)) if (p.mode === 'Cash') set.add(p.recvBy || p.by || 'Office');
  for (const e of Object.values(S.cash)) {
    if (e.holder) set.add(e.holder);
    if (e.kind === 'transfer' && e.to) set.add(e.to);
  }
  return [...set];
}

// every cash movement, oldest first. A handover gives two rows: out of one person's hand, into the other's.
function cashRows() {
  const rows = [];
  const tail = (e) => (e.party ? ' · ' + e.party : '') + (e.note ? ' · ' + e.note : '');
  for (const p of Object.values(S.payments)) {
    if (p.mode !== 'Cash') continue;
    rows.push({
      date: p.date,
      created: p.created || '',
      holder: p.recvBy || p.by || 'Office',
      inAmt: Number(p.amount || 0),
      outAmt: 0,
      label: 'Receipt' + (p.no ? ' ' + p.no : '') + ' · ' + cname(p.cust),
      src: 'payment',
      id: p.id,
    });
  }
  for (const e of Object.values(S.cash)) {
    const b = { date: e.date, created: e.created || '', src: 'cash', id: e.id, by: e.by || '' };
    const amt = Number(e.amount || 0);
    if (e.kind === 'in') rows.push({ ...b, holder: e.holder, inAmt: amt, outAmt: 0, label: (e.head || 'Cash in') + tail(e) });
    else if (e.kind === 'out') rows.push({ ...b, holder: e.holder, inAmt: 0, outAmt: amt, label: (e.head || 'Cash out') + tail(e) });
    else if (e.kind === 'transfer') {
      rows.push({
        ...b,
        holder: e.holder,
        inAmt: 0,
        outAmt: amt,
        label: 'Handed over to ' + e.to + (e.note ? ' · ' + e.note : ''),
        transfer: true,
      });
      rows.push({
        ...b,
        holder: e.to,
        inAmt: amt,
        outAmt: 0,
        label: 'Received from ' + e.holder + (e.note ? ' · ' + e.note : ''),
        transfer: true,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || String(a.created).localeCompare(String(b.created)) || b.outAmt - a.outAmt);
  return rows;
}

// { person: { in, out, bal } }
function cashByHolder(rows) {
  const o = {};
  for (const r of rows || cashRows()) {
    const h = (o[r.holder] = o[r.holder] || { in: 0, out: 0, bal: 0 });
    h.in += r.inAmt;
    h.out += r.outAmt;
    h.bal += r.inAmt - r.outAmt;
  }
  return o;
}

/* ---------- screen ---------- */
let cbData = null; // what is on screen, for PDF / Excel

function renderCash() {
  if (!isView('cash')) return;
  const rows = cashRows(),
    by = cashByHolder(rows),
    t = today(),
    holders = cashHolders();
  $('cb-total').textContent = inr(Object.values(by).reduce((a, h) => a + h.bal, 0));
  $('cb-in').textContent = inr(rows.filter((r) => r.date === t && !r.transfer).reduce((a, r) => a + r.inAmt, 0));
  $('cb-out').textContent = inr(rows.filter((r) => r.date === t && !r.transfer).reduce((a, r) => a + r.outAmt, 0));
  $('cbHolders').querySelector('tbody').innerHTML = holders
    .map((h) => {
      const x = by[h] || { in: 0, out: 0, bal: 0 };
      return `<tr><td><b>${esc(h)}</b></td><td class="r num">${inr(x.in)}</td><td class="r num">${inr(x.out)}</td><td class="r num"><b style="${x.bal < -0.5 ? 'color:var(--bad)' : ''}">${inr(x.bal)}</b>${x.bal < -0.5 ? ' <span class="chip bad">check</span>' : ''}</td></tr>`;
    })
    .join('');

  const sel = $('cb-holder'),
    who = holders.includes(sel.value) ? sel.value : '';
  sel.innerHTML =
    '<option value="">Everyone</option>' + holders.map((h) => `<option${h === who ? ' selected' : ''}>${esc(h)}</option>`).join('');
  const f = $('cb-from').value || t.slice(0, 8) + '01',
    to = $('cb-to').value || t;
  const mine = rows.filter((r) => !who || r.holder === who);
  const open = mine.filter((r) => r.date < f).reduce((a, r) => a + r.inAmt - r.outAmt, 0);
  let bal = open,
    tin = 0,
    tout = 0;
  const out = [],
    data = [];
  out.push(
    `<tr><td class="num">${fmtD(f)}</td><td><b>Opening balance</b></td><td></td><td></td><td></td><td class="r num"><b>${inr(open)}</b></td><td></td></tr>`,
  );
  data.push([fmtD(f), 'Opening balance', '', '', '', Math.round(open)]);
  for (const r of mine) {
    if (r.date < f || r.date > to) continue;
    bal += r.inAmt - r.outAmt;
    tin += r.inAmt;
    tout += r.outAmt;
    const act =
      r.src === 'payment'
        ? `<button class="sm" onclick="viewPayment('${r.id}')">View</button>`
        : `<div class="row" style="flex-wrap:nowrap"><button class="sm" onclick="openCashEntry('','${r.id}')">Edit</button><button class="sm danger" onclick="askDelete('cash','${r.id}')">×</button></div>`;
    out.push(
      `<tr><td class="num">${fmtD(r.date)}</td><td class="small">${esc(r.label)}${r.by ? ' <span class="muted">· by ' + esc(r.by) + '</span>' : ''}</td><td>${esc(r.holder)}</td><td class="r num">${r.inAmt ? inr(r.inAmt) : ''}</td><td class="r num">${r.outAmt ? inr(r.outAmt) : ''}</td><td class="r num"><b>${inr(bal)}</b></td><td>${act}</td></tr>`,
    );
    data.push([fmtD(r.date), r.label, r.holder, r.inAmt || '', r.outAmt || '', Math.round(bal)]);
  }
  $('cbTable').querySelector('tbody').innerHTML = out.join('');
  $('cbTable').querySelector('tfoot').innerHTML =
    `<tr style="font-weight:700;border-top:2px solid var(--fg)"><td></td><td>Closing balance</td><td></td><td class="r num">${inr(tin)}</td><td class="r num">${inr(tout)}</td><td class="r num">${inr(bal)}</td><td></td></tr>`;
  cbData = { who, from: f, to, rows: data, tin, tout, close: bal };
}

/* ---------- cash out / handover / other cash in ---------- */
function openCashEntry(kind, id) {
  const e = id ? S.cash[id] : null;
  if (e) kind = e.kind;
  const holders = cashHolders();
  const me = e ? e.holder : curUser?.name || 'Office';
  if (!holders.includes(me)) holders.push(me);
  const opts = (sel) => holders.map((h) => `<option${h === sel ? ' selected' : ''}>${esc(h)}</option>`).join('');
  const heads = kind === 'in' ? CASH_IN_HEADS : CASH_OUT_HEADS;
  const title = { out: 'Cash Out / Expense', transfer: 'Handover — cash given to another person', in: 'Other Cash In' }[kind];
  modal(`<h3>${e ? 'Edit · ' : ''}${title}</h3>
    ${kind === 'in' ? '<p class="help">Only for cash that is not a party payment (opening cash, bank withdrawal…). Party payments are entered on the Payment screen.</p>' : ''}
    <div class="grid">
      <label><span class="req">Date</span><input type="date" id="f-date" value="${e ? e.date : today()}"></label>
      <label><span class="req">Amount (₹)</span><input type="number" id="f-amt" min="0" step="1" value="${e ? e.amount : ''}"></label>
      <label><span class="req">${kind === 'in' ? 'Received by' : kind === 'transfer' ? 'From (who gives)' : 'Paid from (whose cash)'}</span><select id="f-holder" onchange="cashHolderHint()">${opts(me)}</select><span class="small muted" id="f-hold"></span></label>
      ${
        kind === 'transfer'
          ? `<label><span class="req">To (who receives)</span><select id="f-to">${opts(e ? e.to : holders.find((h) => h !== me) || '')}</select></label>`
          : `<label><span>Head</span><select id="f-head">${heads.map((h) => `<option${e && e.head === h ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
      <label class="wide"><span>${kind === 'in' ? 'Received from' : 'Paid to'}</span><input id="f-party" value="${esc(e?.party || '')}"></label>`
      }
      <label class="wide"><span>Note</span><input id="f-note" value="${esc(e?.note || '')}"></label>
    </div>
    <div class="form-foot"><span class="status" id="f-status"></span><div class="row end"><button onclick="closeModal()">Cancel</button><button class="pri" id="f-save">Save</button></div></div>`);
  cashHolderHint();
  $('f-save').onclick = async () => {
    const st = $('f-status');
    st.className = 'status err';
    const amount = q2($('f-amt').value),
      holder = $('f-holder').value;
    if (amount <= 0) {
      st.textContent = 'Enter the amount';
      return;
    }
    const eid = id || uid('cs');
    const doc = {
      id: eid,
      kind,
      date: $('f-date').value || today(),
      amount,
      holder,
      note: $('f-note').value.trim(),
      by: e?.by || whoAmI(),
      created: e?.created || new Date().toISOString(),
    };
    if (kind === 'transfer') {
      doc.to = $('f-to').value;
      if (!doc.to || doc.to === holder) {
        st.textContent = 'Pick a different person to receive the cash';
        return;
      }
    } else {
      doc.head = $('f-head').value;
      doc.party = $('f-party').value.trim();
    }
    if (e && e.sample) doc.sample = true;
    $('f-save').disabled = true;
    if (await write('cash', eid, doc, 'f-status')) {
      S.cash[eid] = doc;
      closeModal();
      toast(inr(amount) + ' ' + { out: 'cash out', transfer: 'handed over to ' + doc.to, in: 'cash in' }[kind] + ' saved');
      renderAll();
    } else if ($('f-save')) $('f-save').disabled = false;
  };
  setTimeout(() => $('f-amt') && !e && $('f-amt').focus(), 50);
}

function cashHolderHint() {
  const h = $('f-holder').value,
    x = cashByHolder()[h];
  $('f-hold').textContent = h + ' is holding ' + inr(x ? x.bal : 0) + ' now';
}

/* ---------- PDF / Excel ---------- */
function cashTitle() {
  return 'Cash Book' + (cbData.who ? ' — ' + cbData.who : '');
}
function cashPDF() {
  if (!cbData) return;
  tablePDF({
    title: cashTitle(),
    period: fmtD(cbData.from) + ' to ' + fmtD(cbData.to),
    head: ['Date', 'Particulars', 'Person', 'Cash in', 'Cash out', 'Balance'],
    rows: cbData.rows.map((r) => [r[0], r[1], r[2], r[3] === '' ? '' : rs2(r[3]), r[4] === '' ? '' : rs2(r[4]), rs2(r[5])]),
    foot: ['', 'Closing balance', '', rs2(cbData.tin), rs2(cbData.tout), 'Rs ' + rs2(cbData.close)],
    right: [3, 4, 5],
    widths: { 1: 70 },
    name: 'cash_book_' + cbData.from + '_' + cbData.to + '.pdf',
  });
}
function cashXLSX() {
  if (!cbData) return;
  const by = cashByHolder();
  xlsxSave('cash_book_' + cbData.from + '_' + cbData.to + '.xlsx', [
    {
      name: 'Cash Book',
      rows: [
        ...firmRows(cashTitle(), fmtD(cbData.from) + ' to ' + fmtD(cbData.to)),
        ['Date', 'Particulars', 'Person', 'Cash in', 'Cash out', 'Balance'],
        ...cbData.rows,
        ['', 'Closing balance', '', cbData.tin, cbData.tout, Math.round(cbData.close)],
      ],
    },
    {
      name: 'Cash with each person',
      rows: [
        ['Person', 'Cash received', 'Given / spent', 'Holding now'],
        ...cashHolders().map((h) => [
          h,
          Math.round((by[h] || {}).in || 0),
          Math.round((by[h] || {}).out || 0),
          Math.round((by[h] || {}).bal || 0),
        ]),
      ],
    },
  ]);
}
