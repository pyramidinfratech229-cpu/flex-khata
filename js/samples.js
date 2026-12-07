/* Flex Khata — sample data (Settings > Sample data)

   A few "(Sample)" parties, flex rolls, bills, payments, stock and cash entries so a new user can see how the
   screens work. Sample bills use their own S- numbers and never touch the real number counters. */

async function loadSamples() {
  if (!canAdmin()) {
    toast('Only an Admin can load sample data');
    return;
  }
  const st = $('st-sample-status');
  $('st-sample-load').disabled = true;
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const at = (n, h) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(h, 0, 0, 0);
    return d.toISOString();
  };
  const list = [];
  const put = (col, doc) => list.push({ col, id: doc.id, doc });

  // parties
  const C = [
    { id: 'c_s1', company: '(Sample) Shree Ganesh Digital', name: 'Rakesh', phone: '90000 00001', city: 'Turbhe', credit: 15, opening: 0 },
    { id: 'c_s2', company: '(Sample) Om Sai Printers', name: 'Suresh', phone: '90000 00002', city: 'Vashi', credit: 7, opening: 0 },
    { id: 'c_s3', company: '(Sample) Pixel Point Advertising', name: 'Imran', phone: '90000 00003', city: 'Nerul', credit: 30, opening: 0 },
    { id: 'c_s4', company: '(Sample) New Era Signs', name: 'Deepak', phone: '90000 00004', city: 'Panvel', credit: 15, opening: 12000 },
    {
      id: 'c_s5',
      company: '(Sample) Flex Supplier Pvt. Ltd.',
      name: 'Mehta',
      phone: '90000 00005',
      city: 'Bhiwandi',
      credit: 30,
      opening: 0,
      group: 'creditor',
    },
  ];
  for (const c of C) put('customers', { gst: '', addr: '', note: '', openingDate: day(60), created: day(60), sample: true, ...c });

  // products — a 10 ft roll is 3.20 m × 70 m = 2411 sq.ft, priced per sq.ft
  const P = {
    flex: {
      id: 'p_s1',
      name: '(Sample) Normal Flex 10 ft Roll 280 GSM',
      type: 'Flex',
      hsn: '3921',
      desc: '3.20 m x 70 m, 280 GSM',
      unit: 'roll',
      sqft: 2411,
      rate: 5.5,
      widthM: 3.2,
      lengthM: 70,
    },
    star: {
      id: 'p_s2',
      name: '(Sample) Star Flex 10 ft Roll 340 GSM',
      type: 'Star Flex',
      hsn: '3921',
      desc: '3.20 m x 70 m, 340 GSM',
      unit: 'roll',
      sqft: 2411,
      rate: 7,
      widthM: 3.2,
      lengthM: 70,
    },
    back: {
      id: 'p_s3',
      name: '(Sample) Backlit Flex 10 ft Roll',
      type: 'Backlit',
      hsn: '3921',
      desc: '3.20 m x 70 m',
      unit: 'roll',
      sqft: 2411,
      rate: 11,
      widthM: 3.2,
      lengthM: 70,
    },
    cut: {
      id: 'p_s4',
      name: '(Sample) Flex cut piece',
      type: 'Flex',
      hsn: '3921',
      desc: '',
      unit: 'sqft',
      sqft: 1,
      rate: 7.5,
      widthM: 0,
      lengthM: 0,
    },
    eye: {
      id: 'p_s5',
      name: '(Sample) Eyelets (pkt 100)',
      type: 'Accessory',
      hsn: '8308',
      desc: '',
      unit: 'pcs',
      sqft: 0,
      rate: 150,
      widthM: 0,
      lengthM: 0,
    },
  };
  for (const p of Object.values(P)) put('products', { sample: true, ...p });

  // bills — same arithmetic as the challan screen: rolls × sq.ft per roll × rate
  const item = (p, qty) => {
    const per = p.unit === 'roll' ? p.sqft : p.unit === 'sqft' ? 1 : 0;
    const { sqft, amount } = lineCalc(p.unit, qty, per, p.rate);
    return {
      pid: p.id,
      name: p.name,
      desc: p.desc,
      hsn: p.hsn,
      unit: p.unit,
      qty,
      per,
      sqft,
      rate: p.rate,
      amount,
    };
  };
  const bill = (id, kind, no, cust, ago, items, extra) => {
    const sub = items.reduce((a, i) => a + i.amount, 0);
    put('docs', {
      id,
      kind,
      no,
      by: '',
      date: day(ago),
      cust,
      vehicle: '',
      addr: '',
      note: 'Goods received in good condition.',
      items,
      sub,
      disc: 0,
      freight: 0,
      total: Math.round(sub * 100) / 100,
      created: at(ago, 11),
      ...extra,
    });
  };
  bill('dc_s1', 'DC', 'S-DC-01', 'c_s1', 40, [item(P.flex, 2)]);
  bill('inv_s1', 'INV', 'S-INV-01', 'c_s2', 20, [item(P.star, 1), item(P.eye, 5)]);
  bill('dc_s2', 'DC', 'S-DC-02', 'c_s3', 10, [item(P.flex, 3)], { billed: 'inv_s2' });
  bill('inv_s2', 'INV', 'S-INV-02', 'c_s3', 5, [item(P.flex, 3)], { fromChallan: 'dc_s2' });
  bill('inv_s3', 'INV', 'S-INV-03', 'c_s1', 3, [item(P.cut, 500)]);
  bill('dc_s3', 'DC', 'S-DC-03', 'c_s4', 0, [item(P.back, 1)]);

  // payments
  const pay = (id, no, cust, ago, amount, mode, against, note) =>
    put('payments', {
      id,
      no,
      by: '',
      cust,
      date: day(ago),
      amount,
      mode,
      note: note || '',
      against,
      created: at(ago, 16),
      ...(mode === 'Cash' ? { recvBy: 'Office' } : {}),
    });
  pay('pm_s1', 'S-RC-01', 'c_s1', 25, 10000, 'Cash', [{ id: 'dc_s1', amount: 10000 }]);
  pay('pm_s2', 'S-RC-02', 'c_s2', 12, 17627, 'UPI', [{ id: 'inv_s1', amount: 17627 }], 'UPI ref sample');
  pay('pm_s3', 'S-RC-03', 'c_s3', 2, 15000, 'Cash', []);

  // supplier bills (Sundry Creditor): an older one entered by amount, and one with items — its 10 rolls go into
  // stock by themselves
  put('purchases', {
    id: 'pu_s1',
    no: 'S-PB-01',
    cust: 'c_s5',
    supplier: '(Sample) Flex Supplier Pvt. Ltd.',
    ref: 'LP/01234',
    by: '',
    date: day(30),
    due: day(15),
    items: [],
    sub: 0,
    amount: 450000,
    paid: 200000,
    note: '30 rolls, before the app',
    created: at(30, 12),
    sample: true,
  });
  const buy = (p, qty, rate) => ({ ...item(p, qty), rate, amount: lineCalc(p.unit, qty, item(p, qty).per, rate).amount });
  const puItems = [buy(P.flex, 10, 4.2)];
  put('purchases', {
    id: 'pu_s2',
    no: 'S-PB-02',
    cust: 'c_s5',
    supplier: '(Sample) Flex Supplier Pvt. Ltd.',
    ref: 'LP/01301',
    by: '',
    date: day(15),
    due: day(-15),
    items: puItems,
    sub: puItems[0].amount,
    amount: puItems[0].amount,
    paid: 0,
    note: '',
    created: at(15, 10),
    sample: true,
  });

  // godown: opening count, the purchase bill above (10 rolls in), and yesterday's count — 1 roll of Normal Flex short on purpose
  const stock = (id, kind, p, ago, qty, hour, extra) =>
    put('stock', { id, kind, date: day(ago), pid: p.id, name: p.name, qty, by: '', created: at(ago, hour), sample: true, ...extra });
  stock('sk_s1', 'count', P.flex, 45, 20, 9);
  stock('sk_s2', 'count', P.star, 45, 10, 9);
  stock('sk_s3', 'count', P.back, 45, 6, 9);
  stock('sk_s4', 'count', P.eye, 45, 40, 9);
  stock('sk_s6', 'count', P.flex, 1, 24, 19);
  stock('sk_s7', 'count', P.star, 1, 9, 19);

  // cash book: one expense paid from the office cash
  put('cash', {
    id: 'cs_s1',
    kind: 'out',
    date: day(5),
    amount: 2500,
    holder: 'Office',
    head: 'Expense',
    party: 'Tempo',
    note: 'Freight',
    by: '',
    created: at(5, 17),
    sample: true,
  });

  if (await writeMany(list)) {
    logEvent('info', 'sample', 'Sample data loaded (' + list.length + ' records)');
    st.textContent = list.length + ' sample records added';
  } else st.textContent = '';
  if (document.activeElement) document.activeElement.blur(); // let the Settings screen refresh its buttons
  renderAll();
}

async function removeSamples() {
  if (!canAdmin()) {
    toast('Only an Admin can remove sample data');
    return;
  }
  const st = $('st-sample-status');
  $('st-sample').disabled = true;
  const isSample = (col, d) =>
    d.sample ||
    ((col === 'docs' || col === 'payments' || col === 'purchases') && S.customers[d.cust]?.sample) ||
    (col === 'stock' && S.products[d.pid]?.sample);
  const list = [];
  for (const col of ['stock', 'cash', 'docs', 'payments', 'purchases', 'customers', 'products'])
    for (const d of Object.values(S[col])) if (isSample(col, d)) list.push({ col, id: d.id, doc: undefined });
  if (await writeMany(list)) {
    if (list.length) logEvent('delete', 'sample', list.length + ' sample records removed');
    st.textContent = list.length + ' sample records removed';
  }
  if (document.activeElement) document.activeElement.blur();
  renderAll();
}
