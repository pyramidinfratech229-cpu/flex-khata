/* Flex Khata — Tally-format reports */

/* ---------- reports (Tally format) ---------- */
let rpType = 'recv',
  rpCust = null,
  rpData = null;
function setReport(t) {
  rpType = t;
  document.querySelectorAll('#rpSeg button').forEach((b) => b.classList.toggle('on', b.dataset.r === t));
  $('rp-party-wrap').hidden = t !== 'ledger';
  $('rp-sort-wrap').hidden = !(t === 'recv' || t === 'pay');
  $('rp-view-wrap').hidden = !(t === 'sales' || t === 'purchase');
  renderReport();
}
const fyStart = () => {
  const d = new Date();
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return y + '-04-01';
};
const MONTHS = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
const fmtTally = (s) => {
  const d = new Date(s + 'T00:00');
  return (
    d.getDate() +
    '-' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] +
    '-' +
    String(d.getFullYear()).slice(2)
  );
};
function renderReport() {
  const s = settings(),
    f = $('rp-from').value || fyStart(),
    t = $('rp-to').value || today(),
    sort = $('rp-sort').value,
    T = today();
  let title = '',
    sub = '',
    head = [],
    rows = [],
    foot = [],
    align = [];
  const srt = (a, b) =>
    sort === 'party'
      ? a.party.localeCompare(b.party) || a.date.localeCompare(b.date)
      : sort === 'overdue'
        ? b.od - a.od
        : sort === 'amount'
          ? b.amt - a.amt
          : a.date.localeCompare(b.date) || a.party.localeCompare(b.party);
  if (rpType === 'recv') {
    title = 'Bills Receivable';
    head = ['Date', 'Ref. No.', "Party's Name", 'Pending Amount', 'Due on', 'Overdue by days'];
    align = ['', '', '', 'r', '', 'r'];
    const L = allLedgers();
    const items = [];
    for (const [cid, l] of Object.entries(L)) {
      if (!isDebtorLedger(l)) continue; // suppliers are in Bills Payable
      for (const p of l.pending) {
        if (p.date < f || p.date > t) continue;
        const due = new Date(p.date);
        due.setDate(due.getDate() + l.creditDays);
        const dueS = due.toISOString().slice(0, 10);
        items.push({
          date: p.date,
          ref: p.no,
          party: cname(cid),
          amt: p.left,
          due: dueS,
          od: Math.max(0, daysBetween(dueS, T)),
          id: p.id,
          cid,
        });
      }
    }
    items.sort(srt);
    rows = items.map((i) => [fmtTally(i.date), i.ref, i.party, inr(i.amt), fmtTally(i.due), i.od || '']);
    foot = ['', '', 'Grand Total', inr(items.reduce((a, i) => a + i.amt, 0)), '', ''];
    rpData = {
      head,
      rows: items.map((i) => [fmtD(i.date), i.ref, i.party, i.amt, fmtD(i.due), i.od]),
      total: items.reduce((a, i) => a + i.amt, 0),
    };
    rows = rows.map((r, i) =>
      r.concat([
        `<button class="sm" onclick="${items[i].id && S.docs[items[i].id] ? `viewDoc('${items[i].id}')` : `go('ledger','${items[i].cid}')`}">View</button>`,
      ]),
    );
    head = head.concat(['']);
  } else if (rpType === 'pay') {
    title = 'Bills Payable';
    head = ['Date', 'Ref. No.', "Party's Name", 'Pending Amount', 'Due on', 'Overdue by days', ''];
    align = ['', '', '', 'r', '', 'r', ''];
    const items = Object.values(S.purchases)
      .filter((p) => puPending(p) > 0.5 && p.date >= f && p.date <= t)
      .map((p) => ({
        date: p.date,
        ref: p.ref,
        party: p.supplier,
        amt: puPending(p),
        due: p.due || p.date,
        od: Math.max(0, daysBetween(p.due || p.date, T)),
        id: p.id,
      }))
      .sort(srt);
    rows = items.map((i) => [
      fmtTally(i.date),
      i.ref,
      i.party,
      inr(i.amt),
      fmtTally(i.due),
      i.od || '',
      `<button class="sm" onclick="editPurchase('${i.id}')">Edit</button>`,
    ]);
    foot = ['', '', 'Grand Total', inr(items.reduce((a, i) => a + i.amt, 0)), '', '', ''];
    rpData = {
      head: head.slice(0, 6),
      rows: items.map((i) => [fmtD(i.date), i.ref, i.party, i.amt, fmtD(i.due), i.od]),
      total: items.reduce((a, i) => a + i.amt, 0),
    };
  } else if (rpType === 'ledger') {
    if (rpCust && !S.customers[rpCust]) {
      rpCust = null; // the party was deleted meanwhile
      $('rp-cust').value = '';
    }
    title = rpCust ? cname(rpCust) : 'Ledger Account';
    sub = rpCust
      ? 'Ledger Account<br>' + esc([S.customers[rpCust].addr, S.customers[rpCust].city].filter(Boolean).join(', '))
      : 'Select a party above';
    head = ['Date', 'Particulars', 'Vch Type', 'Vch No.', 'Debit', 'Credit'];
    align = ['', '', '', '', 'r', 'r'];
    if (rpCust) {
      const l = partyLedger(rpCust);
      sub += '<br>' + GROUPS[l.group];
      const all = l.rows;
      const before = all.filter((r) => r.date < f).reduce((a, r) => a + r.debit - r.credit, 0);
      const inR = all.filter((r) => r.date >= f && r.date <= t);
      const items = inR.map((r) =>
        r.type === 'payment'
          ? { d: r.date, p: 'By ' + S.payments[r.id].mode, vt: 'Receipt', vn: '', dr: '', cr: r.credit, id: r.id, type: 'payment' }
          : r.type === 'purchase'
            ? { d: r.date, p: 'By Purchase', vt: 'Purchase', vn: r.no, dr: '', cr: r.credit, id: r.id, type: 'purchase' }
            : r.type === 'paid'
              ? { d: r.date, p: 'To Cash / Bank', vt: 'Payment', vn: '', dr: r.debit, cr: '', id: r.id, type: 'paid' }
              : r.type === 'opening'
                ? {
                    d: r.date,
                    p: r.debit ? 'To Opening' : 'By Opening',
                    vt: 'Opening',
                    vn: r.no,
                    dr: r.debit || '',
                    cr: r.credit || '',
                    id: r.id,
                    type: 'opening',
                  }
                : {
                    d: r.date,
                    p: 'To Sales',
                    vt: S.docs[r.id].kind === 'INV' ? 'Sales' : 'Challan',
                    vn: r.no,
                    dr: r.debit,
                    cr: '',
                    id: r.id,
                    type: r.type,
                  },
      );
      rows = [];
      if (before) rows.push([fmtTally(f), 'Opening Balance', '', '', before > 0 ? inr(before) : '', before < 0 ? inr(-before) : '', '']);
      rows = rows.concat(
        items.map((i) => [
          fmtTally(i.d),
          i.p,
          i.vt,
          i.vn,
          i.dr ? inr(i.dr) : '',
          i.cr ? inr(i.cr) : '',
          i.type === 'doc'
            ? `<button class="sm" onclick="viewDoc('${i.id}')">View</button><button class="sm" onclick="editDoc('${i.id}')">Edit</button>`
            : i.type === 'payment'
              ? `<button class="sm" onclick="viewPayment('${i.id}')">View</button><button class="sm" onclick="editPayment('${i.id}')">Edit</button>`
              : i.type === 'purchase' || i.type === 'paid'
                ? `<button class="sm" onclick="editPurchase('${i.id}')">Edit</button>`
                : '',
        ]),
      );
      const dr = items.reduce((a, i) => a + (i.dr || 0), 0) + (before > 0 ? before : 0),
        cr = items.reduce((a, i) => a + (i.cr || 0), 0) + (before < 0 ? -before : 0);
      const close = dr - cr;
      rows.push(['', 'Closing Balance', '', '', close < 0 ? inr(-close) : '', close > 0 ? inr(close) : '', '']);
      foot = ['', '', '', '', inr(Math.max(dr, cr)), inr(Math.max(dr, cr)), ''];
      head = head.concat(['']);
      align = align.concat(['']);
      rpData = { head: head.slice(0, 6), rows: rows.map((r) => r.slice(0, 6)), total: null };
    }
  } else if ($('rp-view').value === 'all') {
    // voucher-wise: every bill in the period
    const isSales = rpType === 'sales';
    title = isSales ? 'Sales Register' : 'Purchase Register';
    sub = 'All entries';
    if (isSales) {
      head = ['Date', 'Vch No.', "Party's Name", 'Vch Type', 'Sq.ft', 'Amount', ''];
      align = ['', '', '', '', 'r', 'r', ''];
      const items = Object.values(S.docs)
        .filter((d) => isDebit(d) && d.date >= f && d.date <= t)
        .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
      const vt = (d) => (d.kind === 'INV' ? 'Sales' : 'Challan (unbilled)');
      rows = items.map((d) => [
        fmtTally(d.date),
        d.no,
        cname(d.cust),
        vt(d),
        fx(docSqft(d)),
        inr(d.total),
        `<button class="sm" onclick="viewDoc('${d.id}')">View</button>`,
      ]);
      const tot = items.reduce((a, d) => a + d.total, 0),
        sq = items.reduce((a, d) => a + docSqft(d), 0);
      foot = ['', '', 'Grand Total', '', fx(sq), inr(tot), ''];
      rpData = {
        head: head.slice(0, 6),
        rows: items.map((d) => [fmtD(d.date), d.no, cname(d.cust), vt(d), docSqft(d), d.total]),
        total: tot,
      };
    } else {
      head = ['Date', 'Vch No.', "Party's Name", 'Supplier Bill No.', 'Items', 'Sq.ft', 'Amount', 'Paid', 'Pending', ''];
      align = ['', '', '', '', '', 'r', 'r', 'r', 'r', ''];
      const items = Object.values(S.purchases)
        .filter((p) => p.date >= f && p.date <= t)
        .sort((a, b) => a.date.localeCompare(b.date) || String(a.no || '').localeCompare(String(b.no || '')));
      const itemsOf = (p) => ((p.items || []).length ? p.items.map((i) => i.name + ' ×' + i.qty).join(', ') : p.note || '');
      rows = items.map((p) => [
        fmtTally(p.date),
        p.no || '',
        p.supplier,
        p.ref !== p.no ? p.ref : '',
        `<span class="small">${esc(itemsOf(p))}</span>`,
        purSqft(p) ? fx(purSqft(p)) : '',
        inr(p.amount),
        inr(p.paid || 0),
        inr(puPending(p)),
        `<button class="sm" onclick="editPurchase('${p.id}')">Edit</button>`,
      ]);
      const tot = items.reduce((a, p) => a + Number(p.amount || 0), 0);
      foot = [
        '',
        '',
        'Grand Total',
        '',
        '',
        fx(items.reduce((a, p) => a + purSqft(p), 0)),
        inr(tot),
        inr(items.reduce((a, p) => a + Number(p.paid || 0), 0)),
        inr(items.reduce((a, p) => a + puPending(p), 0)),
        '',
      ];
      rpData = {
        head: head.slice(0, 9),
        rows: items.map((p) => [
          fmtD(p.date),
          p.no || '',
          p.supplier,
          p.ref !== p.no ? p.ref : '',
          itemsOf(p),
          purSqft(p) || '',
          p.amount,
          p.paid || 0,
          puPending(p),
        ]),
        total: tot,
      };
    }
  } else {
    const isSales = rpType === 'sales';
    title = isSales ? 'Sales Register' : 'Purchase Register';
    sub = 'Monthly Summary';
    head = ['Particulars', isSales ? 'Debit' : 'Debit', isSales ? 'Credit' : 'Credit', 'Closing Balance'];
    align = ['', 'r', 'r', 'r'];
    const src = isSales
      ? Object.values(S.docs)
          .filter(isDebit)
          .map((d) => ({ date: d.date, amt: d.total }))
      : Object.values(S.purchases).map((p) => ({ date: p.date, amt: p.amount }));
    const fy = Number(f.slice(0, 4));
    const start = f.slice(5) < '04-01' ? fy - 1 : fy;
    const m = {};
    for (const x of src) {
      if (x.date < f || x.date > t) continue;
      const k = x.date.slice(0, 7);
      m[k] = (m[k] || 0) + x.amt;
    }
    let cum = 0,
      tot = 0;
    rows = MONTHS.map((name, i) => {
      const y = i < 9 ? start : start + 1;
      const k = y + '-' + String(((i + 3) % 12) + 1).padStart(2, '0');
      const v = m[k] || 0;
      cum += v;
      tot += v;
      return [name + ' ' + y, isSales ? '' : v ? inr(v) : '', isSales ? (v ? inr(v) : '') : '', v || cum ? inr(cum) : ''];
    });
    foot = ['Grand Total', isSales ? '' : inr(tot), isSales ? inr(tot) : '', inr(tot)];
    rpData = { head, rows: rows.map((r) => r.map((x) => String(x).replace(/[₹,]/g, ''))), total: tot };
  }
  $('rp-head').innerHTML =
    `<div style="font-weight:700;font-size:18px">${esc(s.name)}</div><div class="small muted">${esc(s.addr).replace(/\n/g, '<br>')}${s.phone ? '<br>Contact : ' + esc(s.phone) : ''}</div><div style="font-weight:700;margin-top:8px">${title}</div>${sub ? '<div class="small">' + sub + '</div>' : ''}<div class="small muted">${fmtTally(f)} to ${fmtTally(t)}</div>`;
  const tb = $('rp-table');
  tb.querySelector('thead').innerHTML = '<tr>' + head.map((x, i) => `<th class="${align[i] || ''}">${x}</th>`).join('') + '</tr>';
  tb.querySelector('tbody').innerHTML = rows.length
    ? rows
        .map(
          (r) => '<tr>' + r.map((x, i) => `<td class="${align[i] || ''} ${i !== 1 && i !== 2 ? 'num' : ''}">${x}</td>`).join('') + '</tr>',
        )
        .join('')
    : `<tr><td colspan="${head.length}" class="muted">Nothing in this period.</td></tr>`;
  tb.querySelector('tfoot').innerHTML = foot.length
    ? '<tr style="font-weight:700;border-top:2px solid var(--fg)">' +
      foot.map((x, i) => `<td class="${align[i] || ''} num">${x}</td>`).join('') +
      '</tr>'
    : '';
  rpData.title = title;
  rpData.sub = sub;
  rpData.period = fmtTally(f) + ' to ' + fmtTally(t);
  rpData.foot = foot.slice(0, rpData.head.length).map((x) => String(x).replace(/<[^>]+>/g, ''));
}
