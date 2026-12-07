/* Flex Khata — settings, dashboard alerts, backup and restore */

/* ---------- settings ---------- */
async function saveSettings() {
  const st = $('st-status');
  if (!canAdmin()) {
    st.className = 'status err';
    st.textContent = 'Only an Admin can change settings.';
    return;
  }
  const old = settings();
  // A number counter is written only if it was changed on this screen — otherwise the latest value is kept,
  // so saving the firm details never pulls a counter back while someone else is billing.
  const counter = (elId, key) => {
    const el = $(elId),
      v = Math.max(1, Number(el.value || 1));
    return String(v) === el.dataset.shown ? old[key] : v;
  };
  const s = Object.assign({}, old, {
    name: $('st-name').value.trim() || 'My Firm',
    addr: $('st-addr').value.trim(),
    phone: $('st-phone').value.trim(),
    gst: $('st-gst').value.trim(),
    prefix: $('st-prefix').value.trim() || 'DC',
    next: counter('st-next', 'next'),
    iprefix: $('st-iprefix').value.trim() || 'INV',
    inext: counter('st-inext', 'inext'),
    rprefix: $('st-rprefix').value.trim() || 'RC',
    rnext: counter('st-rnext', 'rnext'),
    credit: Number($('st-credit').value || 0),
    bank: $('st-bank').value.trim(),
    note: $('st-note').value.trim(),
    holders: $('st-holders')
      .value.split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  });
  if (await write('meta', 'settings', s, 'st-status')) {
    S.settings = s;
    const ch = ['name', 'prefix', 'next', 'iprefix', 'inext', 'rprefix', 'rnext', 'credit', 'holders']
      .filter((k) => String(old[k] ?? '') !== String(s[k] ?? ''))
      .map((k) => k + ' ' + (String(old[k] ?? '') || '—') + ' → ' + (String(s[k] ?? '') || '—'));
    logEvent('edit', 'settings', 'Settings saved' + (ch.length ? ' — ' + ch.join('; ') : ''));
    toast('Settings saved');
    document.activeElement.blur();
    renderAll();
    if (!chEditing) $('ch-no').value = nextNo(chKind);
    if (!pmEditing) $('pm-no').value = nextRcNo();
  }
}

/* ---------- dashboard alerts ---------- */
function lastBackup() {
  try {
    return localStorage.getItem('fk_last_backup');
  } catch (e) {
    return null;
  }
}

function renderAlerts() {
  const out = [];
  if (Store.volatile)
    out.push(
      '<div class="banner bad"><span>This browser is blocking storage — entries will be lost when the page is closed. Open the app in a normal (not private) Chrome or Edge window.</span></div>',
    );
  const sh = stockCache.short;
  if (sh.length)
    out.push(
      `<div class="banner bad"><span>Stock check: ${sh.length} product${sh.length > 1 ? 's' : ''} short in the last physical count (${sh
        .slice(0, 3)
        .map((x) => esc(x.name) + ' −' + fx(x.short))
        .join(
          ', ',
        )}${sh.length > 3 ? '…' : ''}) — about ${inr(sh.reduce((a, x) => a + x.value, 0))} at sale rate.</span><button class="sm" onclick="go('stock')">Open Stock</button></div>`,
    );
  if (Store.mode === 'local' && !Store.volatile && S.ready && Object.keys(S.docs).length + Object.keys(S.payments).length > 0) {
    const last = lastBackup(),
      days = last ? daysBetween(last, today()) : null;
    if (days === null || days >= 7)
      out.push(
        `<div class="banner"><span>All data is kept in this browser on this computer. Last backup: ${last ? fmtD(last) + ' (' + days + ' days ago)' : 'never'}.</span><button class="sm" onclick="exportBackup()">Backup now</button></div>`,
      );
  }
  $('dashAlerts').innerHTML = out.join('');
}

// "where is my data" line on the Export screen
function renderDataInfo() {
  const n = Store.cols.reduce((a, c) => a + Object.keys(S[c] || {}).length, 0);
  const last = lastBackup();
  $('dataInfo').innerHTML =
    Store.mode === 'cloud'
      ? `Where the data is: <b>cloud sync</b>${Store.user ? ' — signed in as ' + esc(Store.user.email) : ''}. The same books open on every device that signs in. A JSON backup now and then is still a good habit.`
      : Store.volatile
        ? '<b style="color:var(--bad)">This browser is blocking storage — nothing is being saved.</b>'
        : `Where the data is: <b>in this browser on this computer</b> (${n.toLocaleString('en-IN')} records). It is not on any server — if the browser data is cleared or the computer is lost, only a backup can bring it back. Last backup: <b>${last ? fmtD(last) : 'never'}</b>.`;
}

/* ---------- backup and restore ---------- */
function exportBackup() {
  const data = {
    app: 'flex-khata',
    version: 2,
    exported: new Date().toISOString(),
    settings: settings(),
    customers: S.customers,
    products: S.products,
    docs: S.docs,
    payments: S.payments,
    purchases: S.purchases,
    stock: S.stock,
    cash: S.cash,
    log: S.log,
  };
  dl('flex_khata_backup_' + today() + '.json', JSON.stringify(data, null, 1));
  try {
    localStorage.setItem('fk_last_backup', today());
  } catch (e) {
    /* reminder only */
  }
  renderAlerts();
  renderDataInfo();
}

// Restore never overwrites: it only adds records that are missing. Backups from the earlier version load too.
async function restoreBackup(inp) {
  const f = inp.files[0];
  if (!f) return;
  const st = $('ex-status');
  st.className = 'status';
  if (!canAdmin()) {
    st.className = 'status err';
    st.textContent = 'Only an Admin can restore a backup.';
    inp.value = '';
    return;
  }
  try {
    const j = JSON.parse(await f.text());
    // the cloud activity log cannot be rewritten, so it is restored only for the on-this-computer mode
    const cols = ['customers', 'products', 'docs', 'payments', 'purchases', 'stock', 'cash'].concat(Store.mode === 'cloud' ? [] : ['log']);
    const list = [];
    const okId = /^[A-Za-z0-9_.-]{1,80}$/; // ids are used inside the page, so only plain ones are accepted
    for (const col of cols)
      for (const [id, doc] of Object.entries(j[col] || {}))
        if (doc && typeof doc === 'object' && okId.test(id) && (doc.id === undefined || doc.id === id) && !S[col][id])
          list.push({ col, id, doc });
    let n = 0;
    for (let i = 0; i < list.length; i += 200) {
      st.textContent = 'Restoring… ' + n + ' of ' + list.length;
      const part = list.slice(i, i + 200);
      if (!(await writeMany(part, 'ex-status'))) {
        renderAll();
        return;
      }
      n += part.length;
    }
    // Firm settings: a fresh install takes them from the backup; otherwise only the number counters move forward.
    if (j.settings && typeof j.settings === 'object') {
      const cur = settings(),
        b = j.settings;
      const fresh = !S.settings || S.settings.name === undefined;
      const s = fresh ? Object.assign({}, cur, b) : Object.assign({}, cur);
      for (const k of ['next', 'inext', 'pnext', 'rnext']) s[k] = Math.max(Number(cur[k] || 1), Number(b[k] || 1));
      if (await write('meta', 'settings', s, 'ex-status')) S.settings = s;
    }
    st.className = 'status';
    st.textContent = n + ' records restored';
    if (n) logEvent('info', 'backup', n + ' records restored from the backup file ' + f.name);
    renderAll();
    if (!chEditing) $('ch-no').value = nextNo(chKind);
    if (!pmEditing) $('pm-no').value = nextRcNo();
    showLogin();
  } catch (e) {
    st.className = 'status err';
    st.textContent = 'Could not read file: ' + e.message;
  }
  inp.value = '';
}
