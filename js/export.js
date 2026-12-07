/* Flex Khata — Excel exports and day report */

/* ---------- export ---------- */
const xl = (name, rows, sheet) => xlsxSave(name.replace(/\.csv$/, '.xlsx'), [{ name: sheet || 'Sheet1', rows }]);
function exportCustomers() {
  const L = allLedgers();
  xl(
    'customers_' + today() + '.xlsx',
    [
      [
        'Company',
        'Group',
        'Contact',
        'Phone',
        'GSTIN',
        'City',
        'Address',
        'Credit days',
        'Opening',
        'Sq.ft bought',
        'Total Debit',
        'Total Credit',
        'Balance',
        'Oldest due (days)',
        'Status',
        'Note',
      ],
      ...Object.values(S.customers).map((c) => {
        const l = L[c.id];
        return [
          c.company,
          GROUPS[partyGroup(c)],
          c.name,
          c.phone,
          c.gst,
          c.city,
          c.addr,
          c.credit ?? settings().credit,
          c.opening || 0,
          l.sqft,
          l.debit,
          l.credit,
          l.bal,
          l.pending.length ? l.days : 0,
          l.status,
          c.note,
        ];
      }),
    ],
    'Parties',
  );
}
function exportProducts() {
  xl(
    'products_' + today() + '.xlsx',
    [
      ['Product', 'Type', 'HSN', 'Description', 'Sold by', 'Width m', 'Length m', 'Sq.ft per roll', 'Rate', 'Roll price'],
      ...Object.values(S.products).map((p) => [
        p.name,
        p.type,
        p.hsn,
        p.desc || '',
        p.unit,
        p.widthM || '',
        p.lengthM || '',
        p.unit === 'roll' ? p.sqft : '',
        p.rate,
        p.unit === 'roll' ? p.sqft * p.rate : '',
      ]),
    ],
    'Products',
  );
}
function docRows(list) {
  return [
    [
      'Type',
      'No',
      'Date',
      'Party',
      'GSTIN',
      'Vehicle',
      'Item',
      'Description',
      'HSN',
      'Qty',
      'Unit',
      'Sq.ft/unit',
      'Total sq.ft',
      'Rate',
      'Amount',
      'Doc total',
      'Against challan',
      'Note',
      'Entered by',
    ],
    ...list.flatMap((d) =>
      d.items.map((i) => [
        KIND[d.kind],
        d.no,
        fmtD(d.date),
        cname(d.cust),
        S.customers[d.cust]?.gst || '',
        d.vehicle,
        i.name,
        i.desc || '',
        i.hsn,
        i.qty,
        i.unit,
        i.per || '',
        i.sqft,
        i.rate,
        i.amount,
        d.total,
        d.fromChallan ? S.docs[d.fromChallan]?.no || '' : '',
        d.note,
        d.by || '',
      ]),
    ),
  ];
}
function exportDocs(all) {
  const f = all ? '' : $('chalFrom').value,
    t = all ? '' : $('chalTo').value;
  xl(
    'bills_' + today() + '.xlsx',
    docRows(
      Object.values(S.docs)
        .filter((d) => (!f || d.date >= f) && (!t || d.date <= t))
        .sort((a, b) => a.date.localeCompare(b.date)),
    ),
    'Bills',
  );
}
function exportPayments() {
  xl(
    'payments_' + today() + '.xlsx',
    [
      ['Date', 'Party', 'Mode', 'Against bills', 'Note', 'Amount', 'Entered by'],
      ...Object.values(S.payments)
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((p) => [
          fmtD(p.date),
          cname(p.cust),
          p.mode,
          (p.against || []).map((a) => agName(a.id) + ' ' + a.amount).join('; '),
          p.note,
          p.amount,
          p.by || '',
        ]),
    ],
    'Payments',
  );
}
function exportAllLedgers() {
  const sheets = [];
  const sum = [['Party', 'Group', 'Phone', 'Total Debit', 'Total Credit', 'Balance', 'Oldest due days']];
  for (const c of Object.values(S.customers).sort((a, b) => a.company.localeCompare(b.company))) {
    const l = partyLedger(c.id);
    sum.push([c.company, GROUPS[partyGroup(c)], c.phone || '', l.debit, l.credit, l.bal, l.pending.length ? l.days : 0]);
    sheets.push({
      name: c.company.replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31),
      rows: [
        [c.company],
        [],
        ['Date', 'Particulars', 'Debit', 'Credit', 'Balance'],
        ...l.rows.map((r) => [fmtD(r.date), r.label, r.debit || '', r.credit || '', r.bal]),
        ['', 'Closing Balance', l.debit, l.credit, l.bal],
      ],
    });
  }
  xlsxSave('all_ledgers_' + today() + '.xlsx', [{ name: 'Summary', rows: sum }, ...sheets]);
}
function exportDayReport() {
  const f = $('ex-from').value || today(),
    t = $('ex-to').value || f;
  const ds = Object.values(S.docs)
    .filter((d) => d.date >= f && d.date <= t)
    .sort((a, b) => a.date.localeCompare(b.date));
  const pm = Object.values(S.payments)
    .filter((p) => p.date >= f && p.date <= t)
    .sort((a, b) => a.date.localeCompare(b.date));
  xlsxSave('day_report_' + f + (t !== f ? '_' + t : '') + '.xlsx', [
    {
      name: 'Bills',
      rows: [
        ...firmRows('Day Report - Challans & Invoices', fmtD(f) + (t !== f ? ' to ' + fmtD(t) : '')),
        ...docRows(ds),
        [
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          'TOTAL SQ.FT',
          ds.filter(movesGoods).reduce((a, d) => a + docSqft(d), 0),
          'TOTAL',
          ds.filter(movesGoods).reduce((a, d) => a + d.total, 0),
        ],
      ],
    },
    {
      name: 'Payments',
      rows: [
        ...firmRows('Day Report - Payments', fmtD(f) + (t !== f ? ' to ' + fmtD(t) : '')),
        ['Date', 'Party', 'Mode', 'Against', 'Note', 'Amount'],
        ...pm.map((p) => [fmtD(p.date), cname(p.cust), p.mode, (p.against || []).map((a) => agName(a.id)).join(', '), p.note, p.amount]),
        ['', '', '', '', 'TOTAL', pm.reduce((a, p) => a + p.amount, 0)],
      ],
    },
  ]);
}
