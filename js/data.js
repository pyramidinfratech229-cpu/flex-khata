/* Flex Khata — saving, deleting, who-is-allowed, activity log, file download */

/* ---------- who is using the app ---------- */
// the PIN user if users are set up, else the cloud login email, else blank
const whoAmI = () => (curUser ? curUser.name : Store.user ? Store.user.email : '');
// Admin rights: everyone when no users (or no Admin user) are set up; otherwise only a logged-in Admin
function canAdmin() {
  const us = users();
  return !us.length || !us.some((u) => u.role === 'Admin') || !!(curUser && curUser.role === 'Admin');
}

/* ---------- saving ---------- */
function storeErrorText(e) {
  const code = (e && (e.code || e.name)) || '';
  if (code === 'permission-denied') return 'Not saved — this login is not allowed to change the books.';
  if (code === 'QuotaExceededError' || code === 'resource-exhausted') return 'Not saved — storage is full. Export and remove old data.';
  return 'Save failed: ' + (code || (e && e.message) || 'unknown error');
}
function showStoreError(statusId, e) {
  console.error(e);
  const st = statusId && $(statusId);
  if (st) {
    st.className = 'status err';
    st.textContent = storeErrorText(e);
  } else toast(storeErrorText(e));
}
function clearStatus(statusId) {
  const st = statusId && $(statusId);
  if (st) {
    st.className = 'status';
    st.textContent = '';
  }
}
// keep the in-memory copy in step straight away (cloud snapshots arrive a moment later)
function applyToState(list) {
  for (const x of list) {
    if (x.col === 'meta') continue;
    if (x.doc === undefined) delete S[x.col][x.id];
    else S[x.col][x.id] = x.doc;
  }
}

// Save one record. Returns true / false; on failure the reason is shown in the status line (or a toast).
async function write(col, id, doc, statusId, opts) {
  const before = col === 'meta' ? null : S[col] && S[col][id];
  try {
    await Store.set(col, id, doc);
    clearStatus(statusId);
    if (!(opts && opts.silent) && col !== 'meta' && col !== 'log') logChange(before ? 'edit' : 'add', col, before, doc);
    return true;
  } catch (e) {
    showStoreError(statusId, e);
    return false;
  }
}

// Save a NEW numbered record (challan, invoice, receipt, purchase entry). The number is taken and the counter
// moved in the same step; `apply(doc, n)` writes the number into the record.
async function writeNumbered(col, id, doc, key, apply, statusId) {
  try {
    const n = await Store.setNumbered(col, id, doc, key, apply);
    S.settings = Object.assign({}, S.settings || {}, { [key]: n + 1 });
    clearStatus(statusId);
    logChange('add', col, null, doc);
    return true;
  } catch (e) {
    showStoreError(statusId, e);
    return false;
  }
}

// Save / delete many records together, without one log line each (the caller writes one summary line).
async function writeMany(list, statusId) {
  try {
    await Store.put(list);
    applyToState(list);
    clearStatus(statusId);
    return true;
  } catch (e) {
    showStoreError(statusId, e);
    return false;
  }
}

/* ---------- activity log ---------- */
const LOG_NAMES = {
  customers: 'Party',
  products: 'Product',
  docs: 'Bill',
  payments: 'Payment',
  purchases: 'Purchase bill',
  stock: 'Stock entry',
  cash: 'Cash entry',
};

function logEvent(action, col, text, refId) {
  const id = 'lg_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const by = [curUser ? curUser.name : '', Store.user ? Store.user.email : ''].filter(Boolean).join(' · ');
  const entry = { id, ts: new Date().toISOString(), by, action, col, ref: refId || '', text: String(text).slice(0, 600) };
  Store.set('log', id, entry).catch((e) => console.warn('Activity log entry not saved', e));
}

function describeRec(col, d) {
  if (!d) return '';
  switch (col) {
    case 'customers':
      return d.company;
    case 'products':
      return d.name + ' @ ₹' + fx(d.rate);
    case 'docs':
      return d.no + ' (' + KIND[d.kind] + ') · ' + cname(d.cust) + ' · ' + inr(d.total) + ' · ' + fmtD(d.date);
    case 'payments':
      return (
        (d.no || 'Payment') +
        ' · ' +
        cname(d.cust) +
        ' · ' +
        inr(d.amount) +
        ' · ' +
        d.mode +
        (d.mode === 'Cash' && d.recvBy ? ' (with ' + d.recvBy + ')' : '') +
        ' · ' +
        fmtD(d.date)
      );
    case 'purchases':
      return (d.ref || d.no) + ' · ' + d.supplier + ' · ' + inr(d.amount);
    case 'stock':
      return (
        ({ in: 'Stock In', out: 'Stock Out', count: 'Physical count' }[d.kind] || d.kind) +
        ' · ' +
        (d.name || '') +
        ' · ' +
        fx(d.qty) +
        (d.head ? ' · ' + d.head : '') +
        ' · ' +
        fmtD(d.date)
      );
    case 'cash':
      return (
        ({ in: 'Cash In', out: 'Cash Out', transfer: 'Handover' }[d.kind] || d.kind) +
        ' · ' +
        inr(d.amount) +
        ' · ' +
        d.holder +
        (d.kind === 'transfer' ? ' → ' + d.to : '') +
        (d.head ? ' · ' + d.head : '') +
        ' · ' +
        fmtD(d.date)
      );
    default:
      return d.id || '';
  }
}

// what changed between two versions of a record, in words
function changedFields(a, b) {
  const skip = ['created', 'by', 'id', 'sub'];
  const show = (v) => (v === undefined || v === null || v === '' ? '—' : v);
  const out = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (skip.includes(k) || JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    if (k === 'items')
      out.push(
        'items changed (' + a.items.length + ' → ' + b.items.length + ' lines, ' + fx(docSqft(a)) + ' → ' + fx(docSqft(b)) + ' sq.ft)',
      );
    else if (k === 'against') out.push('bill allocation changed');
    else if (k === 'cust') out.push('party ' + cname(a[k]) + ' → ' + cname(b[k]));
    else if ((a[k] && typeof a[k] === 'object') || (b[k] && typeof b[k] === 'object')) out.push(k + ' changed');
    else out.push(k + ' ' + show(a[k]) + ' → ' + show(b[k]));
  }
  return out;
}

function logChange(action, col, before, after) {
  let text = (LOG_NAMES[col] || col) + ': ' + describeRec(col, after || before);
  if (action === 'edit' && before && after) {
    const ch = changedFields(before, after);
    if (!ch.length) return; // saved again with nothing changed
    text += ' — ' + ch.join('; ');
  }
  logEvent(action, col, text, (after || before).id);
}

/* ---------- delete (Admin only, always recorded in the activity log) ---------- */
function askDelete(kind, id) {
  if (!canAdmin()) {
    toast('Only an Admin can delete. Ask the owner.');
    return;
  }
  const names = {
    customer: 'party (with all its bills, payments and purchase bills)',
    product: 'product',
    doc: 'bill',
    payment: 'payment',
    purchase: 'purchase bill',
    stock: 'stock entry',
    cash: 'cash entry',
  };
  modal(
    `<h3>Delete permanently?</h3><p>This ${names[kind]} will be deleted permanently. The deletion is recorded in the Activity Log.</p><div class="row end"><button onclick="closeModal()">No</button><button class="danger" id="f-del">Yes, delete</button></div>`,
  );
  $('f-del').onclick = async () => {
    $('f-del').disabled = true;
    try {
      const list = [];
      let text;
      if (kind === 'customer') {
        const c = S.customers[id];
        let nb = 0;
        let np = 0;
        for (const d of Object.values(S.docs))
          if (d.cust === id) {
            list.push({ col: 'docs', id: d.id, doc: undefined });
            nb++;
          }
        for (const p of Object.values(S.payments))
          if (p.cust === id) {
            list.push({ col: 'payments', id: p.id, doc: undefined });
            np++;
          }
        let npu = 0;
        for (const p of Object.values(S.purchases))
          if (p.cust === id) {
            list.push({ col: 'purchases', id: p.id, doc: undefined });
            npu++;
          }
        list.push({ col: 'customers', id, doc: undefined });
        text =
          'Party: ' +
          (c ? c.company : id) +
          ' — deleted together with ' +
          nb +
          ' bills and ' +
          np +
          ' payments' +
          (npu ? ' and ' + npu + ' purchase bills' : '');
      } else {
        const col = { product: 'products', doc: 'docs', payment: 'payments', purchase: 'purchases', stock: 'stock', cash: 'cash' }[kind];
        const d = S[col][id];
        if (!d) {
          closeModal();
          return;
        }
        // deleting an invoice that was made from a challan puts the challan back as "unbilled"
        if (kind === 'doc' && d.kind === 'INV' && d.fromChallan && S.docs[d.fromChallan]) {
          const dc = { ...S.docs[d.fromChallan] };
          delete dc.billed;
          list.push({ col: 'docs', id: dc.id, doc: dc });
        }
        list.push({ col, id, doc: undefined });
        text = (LOG_NAMES[col] || col) + ': ' + describeRec(col, d);
      }
      await Store.put(list);
      applyToState(list);
      logEvent('delete', list[list.length - 1].col, text, id);
      if (kind === 'customer') {
        if (lgCust === id) {
          lgCust = null;
          $('lg-cust').value = '';
        }
        if (rpCust === id) {
          rpCust = null;
          $('rp-cust').value = '';
        }
        if (pmCust === id) {
          pmCust = null;
          $('pm-cust').value = '';
        }
        if (chCust === id) {
          chCust = null;
          $('ch-cust').value = '';
        }
      }
      closeModal();
      toast('Deleted');
      renderAll();
    } catch (e) {
      console.error(e);
      toast('Delete failed: ' + (e.code || e.message));
      if ($('f-del')) $('f-del').disabled = false;
    }
  };
}

/* ---------- file download ---------- */
// Inside the claude.ai artifact viewer a plain <a download> click is ignored, so there the file goes through the
// viewer's own "downloads" service. Everywhere else (the HTML file in Chrome, a hosted copy) the normal link is used.
let dlService;
function artifactDownloads() {
  if (dlService === undefined) {
    const c = window.claude;
    dlService = c && typeof c.use === 'function' ? Promise.resolve(c.use('downloads')).catch(() => null) : null;
  }
  return dlService;
}
function linkDownload(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function saveFile(name, data, mime) {
  name = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_'); // a bill no. like DC/12 must not become a folder
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    const svc = await artifactDownloads();
    if (svc) {
      try {
        await svc.save({ filename: name, data: blob });
      } catch (e) {
        console.error(e);
        if (e && e.code === 'declined') toast('Download cancelled');
        else if (e && e.code === 'rate_limited') toast('Too many downloads at once — wait a moment and try again');
        else
          toast(
            'Download failed (' + ((e && (e.code || e.message)) || 'error') + '). Open the Flex Khata HTML file in Chrome to download.',
          );
        return false;
      }
    } else linkDownload(name, blob);
    toast(name + ' downloaded');
    return true;
  } catch (e) {
    console.error(e);
    toast('Download failed: ' + e.message);
    return false;
  }
}
const dl = (name, text) => saveFile(name, text, 'application/json');

// Excel sheet names: max 31 letters, no \ / ? * [ ] : and no two sheets with the same name
function sheetName(wb, n) {
  const base =
    String(n || 'Sheet')
      .replace(/[\\\/\?\*\[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
  let name = base;
  for (let i = 2; wb.SheetNames.includes(name); i++) {
    const suf = ' (' + i + ')';
    name = base.slice(0, 31 - suf.length) + suf;
  }
  return name;
}
