/* Flex Khata — PDF and Excel output */

/* ---------- PDF & Excel engines ---------- */
const rs = (n) => 'Rs ' + Math.round(n || 0).toLocaleString('en-IN');
const rs2 = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function pdfStart() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  return doc;
}
function pdfHeader(doc, title, sub, period) {
  const s = settings();
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(s.name, W / 2, 14, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  let y = 19;
  for (const l of (s.addr || '').split('\n').filter(Boolean)) {
    doc.text(l, W / 2, y, { align: 'center' });
    y += 4;
  }
  if (s.phone) {
    doc.text('Contact : ' + s.phone, W / 2, y, { align: 'center' });
    y += 4;
  }
  if (s.gst) {
    doc.text('GSTIN : ' + s.gst, W / 2, y, { align: 'center' });
    y += 4;
  }
  y += 2;
  doc.setDrawColor(40);
  doc.line(14, y, W - 14, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, W / 2, y, { align: 'center' });
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (sub) {
    for (const l of String(sub).split('\n')) {
      doc.text(l, W / 2, y, { align: 'center' });
      y += 4;
    }
  }
  if (period) {
    doc.text(period, W / 2, y, { align: 'center' });
    y += 4;
  }
  return y + 2;
}
function pdfFooter(doc) {
  const n = doc.internal.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth(),
    H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Page ${i} of ${n}  ·  ${settings().name}  ·  ${fmtD(today())}`, W / 2, H - 6, { align: 'center' });
    doc.setTextColor(0);
  }
}
async function pdfSave(doc, name) {
  pdfFooter(doc);
  saveFile(name, doc.output('arraybuffer'), 'application/pdf');
}
function tablePDF({ title, sub, period, head, rows, foot, name, right = [], widths = {} }) {
  const doc = pdfStart();
  const y = pdfHeader(doc, title, sub, period);
  const cs = {};
  right.forEach((i) => (cs[i] = { halign: 'right' }));
  for (const k in widths) cs[k] = Object.assign(cs[k] || {}, { cellWidth: widths[k] });
  doc.autoTable({
    startY: y,
    head: [head],
    body: rows,
    foot: foot ? [foot] : undefined,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: [150, 150, 150], lineWidth: 0.2, textColor: 20 },
    headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: 'bold' },
    footStyles: { fillColor: [245, 245, 245], textColor: 20, fontStyle: 'bold' },
    columnStyles: cs,
    margin: { left: 14, right: 14 },
  });
  return pdfSave(doc, name);
}
async function xlsxSave(name, sheets) {
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sh.rows);
    ws['!cols'] = (sh.rows[0] || []).map((_, i) => ({
      wch: Math.min(45, Math.max(10, ...sh.rows.map((r) => String(r[i] ?? '').length + 2))),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName(wb, sh.name));
  }
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  saveFile(name, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
const firmRows = (title, period) => {
  const s = settings();
  return [
    [s.name],
    ...(s.addr ? s.addr.split('\n').map((l) => [l]) : []),
    ...(s.phone ? [['Contact : ' + s.phone]] : []),
    [title],
    ...(period ? [[period]] : []),
    [],
  ];
};

/* ---------- challan / invoice PDF ---------- */
function docPDF(d) {
  const s = settings(),
    cu = S.customers[d.cust] || {},
    isInv = d.kind === 'INV',
    L = custLedger(d.cust);
  const prevBal = L
    ? L.rows.filter((r) => !(r.type === 'doc' && r.id === d.id) && r.date <= d.date).reduce((a, r) => a + r.debit - r.credit, 0)
    : 0;
  const doc = pdfStart();
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(s.name, 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  let y = 21;
  for (const l of (s.addr || '').split('\n').filter(Boolean)) {
    doc.text(l, 14, y);
    y += 4;
  }
  if (s.phone) {
    doc.text('Ph: ' + s.phone, 14, y);
    y += 4;
  }
  if (s.gst) {
    doc.text('GSTIN: ' + s.gst, 14, y);
    y += 4;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(isInv ? 'CASH INVOICE' : 'DELIVERY CHALLAN', W - 14, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('No: ' + d.no, W - 14, 22, { align: 'right' });
  doc.text('Date: ' + fmtD(d.date), W - 14, 27, { align: 'right' });
  let ry = 32;
  if (d.fromChallan && S.docs[d.fromChallan]) {
    doc.text('Against challan: ' + S.docs[d.fromChallan].no, W - 14, ry, { align: 'right' });
    ry += 5;
  }
  if (d.vehicle) {
    doc.text('Vehicle: ' + d.vehicle, W - 14, ry, { align: 'right' });
    ry += 5;
  }
  y = Math.max(y, ry) + 4;
  doc.setDrawColor(40);
  doc.line(14, y, W - 14, y);
  y += 4;
  const bill = [
    cu.company,
    cu.name,
    ...(cu.addr || '').split('\n'),
    cu.city,
    cu.phone ? 'Ph: ' + cu.phone : '',
    cu.gst ? 'GSTIN: ' + cu.gst : '',
  ].filter(Boolean);
  const ship = (d.addr || cu.addr || '').split('\n').filter(Boolean);
  doc.autoTable({
    startY: y,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2, lineColor: [120, 120, 120], lineWidth: 0.2, textColor: 20 },
    head: [['Bill To', 'Ship To']],
    headStyles: { fillColor: [235, 235, 235], textColor: 20, fontStyle: 'bold' },
    body: [[bill.join('\n'), ship.join('\n') || '-']],
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 4;
  const body = d.items.map((i, n) => [
    n + 1,
    i.name + (i.desc ? '\n' + i.desc : ''),
    i.hsn,
    fx(i.qty) + ' ' + (i.unit === 'roll' ? 'roll' : i.unit === 'pcs' ? 'pcs' : 'sq.ft'),
    i.unit === 'roll' ? fx(i.per) : '',
    i.unit === 'pcs' ? '' : fx(i.sqft),
    rs2(i.rate),
    rs2(i.amount),
  ]);
  const foot = [['', 'Total sq.ft', '', '', '', fx(docSqft(d)), 'Sub-total', rs2(d.sub)]];
  if (d.disc) foot.push(['', '', '', '', '', '', 'Discount', '-' + rs2(d.disc)]);
  if (d.freight) foot.push(['', '', '', '', '', '', 'Freight / Other', rs2(d.freight)]);
  foot.push(['', '', '', '', '', '', 'TOTAL', 'Rs ' + rs2(d.total)]);
  doc.autoTable({
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: [120, 120, 120], lineWidth: 0.2, textColor: 20 },
    head: [['#', 'Item', 'HSN', 'Qty', 'Sq.ft/roll', 'Total sq.ft', 'Rate', 'Amount']],
    headStyles: { fillColor: [235, 235, 235], textColor: 20, fontStyle: 'bold' },
    body,
    foot,
    footStyles: { fillColor: [250, 250, 250], textColor: 20, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 60 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 5;
  if (isInv) {
    doc.autoTable({
      startY: y,
      theme: 'grid',
      tableWidth: 70,
      margin: { left: W - 14 - 70 },
      styles: { fontSize: 9, cellPadding: 1.8, lineColor: [40, 40, 40], lineWidth: 0.3, textColor: 20 },
      body: [
        ['Previous balance', rs2(prevBal)],
        ['This invoice', rs2(d.total)],
        [
          { content: 'Total due', styles: { fontStyle: 'bold' } },
          { content: 'Rs ' + rs2(prevBal + d.total), styles: { fontStyle: 'bold' } },
        ],
      ],
      columnStyles: { 1: { halign: 'right' } },
    });
    y = doc.lastAutoTable.finalY + 5;
  }
  doc.setFontSize(9);
  if (d.note) {
    const lines = doc.splitTextToSize(d.note, W - 28);
    doc.text(lines, 14, y);
    y += lines.length * 4 + 2;
  }
  if (isInv && s.bank) {
    doc.text('Payment: ' + s.bank, 14, y);
    y += 5;
  }
  doc.setTextColor(110);
  doc.setFontSize(8);
  doc.text(isInv ? 'Cash invoice - this is not a tax invoice.' : 'Delivery challan - not an invoice.', 14, y);
  doc.setTextColor(0);
  y += 4;
  const H = doc.internal.pageSize.getHeight();
  let sy = Math.max(y + 22, Math.min(H - 25, y + 22));
  if (sy > H - 12) {
    doc.addPage();
    sy = 40;
  }
  doc.setFontSize(9);
  doc.line(14, sy, 74, sy);
  doc.text("Receiver's signature", 44, sy + 5, { align: 'center' });
  doc.line(W - 74, sy, W - 14, sy);
  doc.text('For ' + s.name, W - 44, sy + 5, { align: 'center' });
  return doc;
}
async function downloadDoc(id) {
  const d = S.docs[id];
  if (!d) return;
  await pdfSave(docPDF(d), d.no + '.pdf');
}

/* ---------- payment receipt PDF ---------- */
async function receiptPDF(id) {
  const p = S.payments[id];
  if (!p) return;
  const L = custLedger(p.cust);
  const balAfter = L.rows.filter((r) => r.date <= p.date).reduce((a, r) => a + r.debit - r.credit, 0);
  const doc = pdfStart();
  let y = pdfHeader(doc, 'PAYMENT RECEIPT', '', '');
  const W = doc.internal.pageSize.getWidth();
  doc.autoTable({
    startY: y,
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 2.2, lineColor: [120, 120, 120], lineWidth: 0.2, textColor: 20 },
    body: [
      ['Receipt no.', p.no || '-'],
      ['Received from', cname(p.cust)],
      ['Date', fmtD(p.date)],
      ['Amount', { content: 'Rs ' + rs2(p.amount), styles: { fontStyle: 'bold' } }],
      ['Mode', p.mode],
      ['Reference / Note', p.note || '-'],
      ...(p.mode === 'Cash' ? [['Cash received by', p.recvBy || p.by || 'Office']] : []),
      ['Entered by', p.by || '-'],
    ],
    columnStyles: { 0: { cellWidth: 50, fontStyle: 'bold', fillColor: [240, 240, 240] } },
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 5;
  if ((p.against || []).length) {
    const used = p.against.reduce((s, a) => s + a.amount, 0);
    const body = p.against.map((a) => [
      agName(a.id),
      S.docs[a.id] ? fmtD(S.docs[a.id].date) : '',
      S.docs[a.id] ? rs2(S.docs[a.id].total) : '',
      rs2(a.amount),
    ]);
    if (p.amount - used > 0.5) body.push(['On account', '', '', rs2(p.amount - used)]);
    doc.autoTable({
      startY: y,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 1.8, lineColor: [120, 120, 120], lineWidth: 0.2, textColor: 20 },
      head: [['Against bill', 'Bill date', 'Bill amount', 'Adjusted']],
      headStyles: { fillColor: [235, 235, 235], textColor: 20, fontStyle: 'bold' },
      body,
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    y = doc.lastAutoTable.finalY + 5;
  }
  doc.setFontSize(10);
  doc.text('Balance after this payment: Rs ' + rs2(balAfter), 14, y);
  y += 25;
  doc.setFontSize(9);
  doc.line(W - 74, y, W - 14, y);
  doc.text('For ' + settings().name, W - 44, y + 5, { align: 'center' });
  await pdfSave(doc, 'Receipt_' + (p.no ? p.no + '_' : '') + cname(p.cust).replace(/[^\w]+/g, '_') + '_' + p.date + '.pdf');
}
function paymentsPDF() {
  const q = $('paySearch').value.toLowerCase();
  const list = Object.values(S.payments)
    .filter((p) => !q || (cname(p.cust) + ' ' + (p.note || '') + ' ' + p.mode + ' ' + (p.no || '')).toLowerCase().includes(q))
    .sort((a, b) => a.date.localeCompare(b.date));
  tablePDF({
    title: 'Payments Received',
    period: '',
    head: ['No.', 'Date', 'Party', 'Mode', 'Against', 'Note', 'Amount'],
    rows: list.map((p) => [
      p.no || '',
      fmtD(p.date),
      cname(p.cust),
      p.mode,
      (p.against || []).map((a) => agName(a.id)).join(', '),
      p.note || '',
      rs2(p.amount),
    ]),
    foot: ['', '', '', '', '', 'Total', rs2(list.reduce((a, p) => a + p.amount, 0))],
    right: [6],
    name: 'payments_' + today() + '.pdf',
  });
}

/* ---------- ledger PDF / Excel ---------- */
function ledgerRows(id) {
  const l = custLedger(id);
  return { l, rows: l.rows.map((r) => [fmtD(r.date), r.label, r.debit ? rs2(r.debit) : '', r.credit ? rs2(r.credit) : '', rs2(r.bal)]) };
}
function ledgerPDF() {
  if (!lgCust) return;
  const c = S.customers[lgCust];
  const { l, rows } = ledgerRows(lgCust);
  const sub = [c.company, [c.addr, c.city].filter(Boolean).join(', '), c.phone ? 'Ph: ' + c.phone : ''].filter(Boolean).join('\n');
  tablePDF({
    title: 'Ledger Account',
    sub,
    period: '',
    head: ['Date', 'Particulars', 'Debit', 'Credit', 'Balance'],
    rows,
    foot: ['', 'Closing Balance', rs2(l.debit), rs2(l.credit), 'Rs ' + rs2(l.bal)],
    right: [2, 3, 4],
    widths: { 1: 85 },
    name: 'Ledger_' + c.company.replace(/[^\w]+/g, '_') + '.pdf',
  });
}
function ledgerXLSX() {
  if (!lgCust) return;
  const c = S.customers[lgCust];
  const l = custLedger(lgCust);
  xlsxSave('Ledger_' + c.company.replace(/[^\w]+/g, '_') + '.xlsx', [
    {
      name: 'Ledger',
      rows: [
        ...firmRows('Ledger Account - ' + c.company),
        ['Date', 'Particulars', 'Debit', 'Credit', 'Balance'],
        ...l.rows.map((r) => [fmtD(r.date), r.label, r.debit || '', r.credit || '', r.bal]),
        ['', 'Closing Balance', l.debit, l.credit, l.bal],
      ],
    },
  ]);
}

/* ---------- purchases PDF / Excel ---------- */
function purchasesPDF() {
  const t = today();
  const list = Object.values(S.purchases).sort((a, b) => a.date.localeCompare(b.date));
  tablePDF({
    title: 'Purchase Bills',
    head: ['Date', 'Ref No.', 'Supplier', 'Amount', 'Paid', 'Pending', 'Due on', 'Overdue'],
    rows: list.map((p) => [
      fmtD(p.date),
      p.ref,
      p.supplier,
      rs2(p.amount),
      rs2(p.paid),
      rs2(puPending(p)),
      fmtD(p.due || p.date),
      puPending(p) > 0.5 ? Math.max(0, daysBetween(p.due || p.date, t)) : '',
    ]),
    foot: [
      '',
      '',
      'Total',
      rs2(list.reduce((a, p) => a + p.amount, 0)),
      rs2(list.reduce((a, p) => a + Number(p.paid || 0), 0)),
      rs2(list.reduce((a, p) => a + puPending(p), 0)),
      '',
      '',
    ],
    right: [3, 4, 5, 7],
    name: 'purchases_' + t + '.pdf',
  });
}
function purchasesXLSX() {
  exportPurchases();
}
function exportPurchases() {
  const list = Object.values(S.purchases).sort((a, b) => a.date.localeCompare(b.date));
  xlsxSave('purchases_' + today() + '.xlsx', [
    {
      name: 'Purchases',
      rows: [
        ...firmRows('Purchase Bills'),
        ['Date', 'Entry No', 'Supplier Ref', 'Supplier', 'Amount', 'Paid', 'Pending', 'Due on', 'Note', 'Entered by'],
        ...list.map((p) => [
          fmtD(p.date),
          p.no || '',
          p.ref,
          p.supplier,
          p.amount,
          p.paid || 0,
          puPending(p),
          fmtD(p.due || p.date),
          p.note || '',
          p.by || '',
        ]),
      ],
    },
  ]);
}

/* ---------- reports PDF / Excel ---------- */
function reportPDF() {
  if (!rpData) return;
  const strip = (x) =>
    String(x ?? '')
      .replace(/<[^>]+>/g, '')
      .replace(/₹/g, 'Rs ');
  const right = rpData.head.map((x, i) => (/Amount|Debit|Credit|Balance|days/i.test(x) ? i : -1)).filter((i) => i >= 0);
  tablePDF({
    title: rpData.title,
    sub: rpData.sub
      ? String(rpData.sub)
          .replace(/<br>/g, '\n')
          .replace(/<[^>]+>/g, '')
      : '',
    period: rpData.period,
    head: rpData.head,
    rows: rpData.rows.map((r) => r.map((x) => (typeof x === 'number' ? rs2(x) : strip(x)))),
    foot: rpData.foot && rpData.foot.some(Boolean) ? rpData.foot.map(strip) : null,
    right,
    name: rpData.title.replace(/\s+/g, '_') + '_' + today() + '.pdf',
  });
}
function reportXLSX() {
  if (!rpData) return;
  const strip = (x) =>
    typeof x === 'number'
      ? x
      : String(x ?? '')
          .replace(/<[^>]+>/g, '')
          .replace(/[₹,]/g, '')
          .trim();
  const num = (x) => {
    const s = strip(x);
    return s !== '' && !isNaN(Number(s)) ? Number(s) : s;
  };
  xlsxSave(rpData.title.replace(/\s+/g, '_') + '_' + today() + '.xlsx', [
    {
      name: rpData.title.slice(0, 31),
      rows: [
        ...firmRows(rpData.title, rpData.period),
        rpData.head,
        ...rpData.rows.map((r) => r.map(num)),
        ...(rpData.foot ? [rpData.foot.map(num)] : []),
      ],
    },
  ]);
}
function dayReportPDF() {
  const f = $('ex-from').value || today(),
    t = $('ex-to').value || f;
  const ds = Object.values(S.docs)
    .filter((d) => d.date >= f && d.date <= t)
    .sort((a, b) => a.date.localeCompare(b.date));
  const pm = Object.values(S.payments)
    .filter((p) => p.date >= f && p.date <= t)
    .sort((a, b) => a.date.localeCompare(b.date));
  const doc = pdfStart();
  let y = pdfHeader(doc, 'Day Report', '', fmtD(f) + (t !== f ? ' to ' + fmtD(t) : ''));
  doc.autoTable({
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.6, lineColor: [150, 150, 150], lineWidth: 0.2, textColor: 20 },
    head: [['Type', 'No', 'Party', 'Item', 'HSN', 'Qty', 'Sq.ft', 'Rate', 'Amount']],
    headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: 'bold' },
    body: ds.flatMap((d) =>
      d.items.map((i) => [
        d.kind === 'INV' ? 'Invoice' : 'Challan',
        d.no,
        cname(d.cust),
        i.name,
        i.hsn,
        fx(i.qty) + ' ' + (i.unit === 'roll' ? 'roll' : i.unit),
        i.unit === 'pcs' ? '' : fx(i.sqft),
        rs2(i.rate),
        rs2(i.amount),
      ]),
    ),
    foot: [
      // each delivery is added once: an invoice made from a challan is listed above but not added again
      [
        '',
        '',
        '',
        '',
        '',
        'Total sq.ft',
        fx(ds.filter(movesGoods).reduce((a, d) => a + docSqft(d), 0)),
        'Total',
        rs2(ds.filter(movesGoods).reduce((a, d) => a + d.total, 0)),
      ],
    ],
    footStyles: { fillColor: [245, 245, 245], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });
  y = doc.lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Payments received', 14, y);
  y += 3;
  doc.setFont('helvetica', 'normal');
  doc.autoTable({
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.6, lineColor: [150, 150, 150], lineWidth: 0.2, textColor: 20 },
    head: [['Date', 'Party', 'Mode', 'Against', 'Note', 'Amount']],
    headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: 'bold' },
    body: pm.map((p) => [
      fmtD(p.date),
      cname(p.cust),
      p.mode,
      (p.against || []).map((a) => agName(a.id)).join(', '),
      p.note || '',
      rs2(p.amount),
    ]),
    foot: [['', '', '', '', 'Total', rs2(pm.reduce((a, p) => a + p.amount, 0))]],
    footStyles: { fillColor: [245, 245, 245], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 5: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });
  pdfSave(doc, 'day_report_' + f + (t !== f ? '_' + t : '') + '.pdf');
}
