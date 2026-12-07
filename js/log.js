/* Flex Khata — activity log screen (the entries are written by logEvent() in data.js) */

const LOG_CHIP = { add: ['good', 'Added'], edit: ['warn', 'Edited'], delete: ['bad', 'Deleted'], info: ['dim', 'Info'] };
const fmtTs = (ts) => {
  const d = new Date(ts);
  if (isNaN(d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
};
const logSorted = () => Object.values(S.log).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));

function renderLog() {
  if (!isView('log')) return;
  const q = $('logSearch').value.toLowerCase(),
    a = $('logAction').value;
  const all = logSorted();
  const list = all.filter((e) => (!a || e.action === a) && (!q || ((e.by || '') + ' ' + e.text).toLowerCase().includes(q))).slice(0, 300);
  $('logEmpty').hidden = !S.ready || all.length > 0;
  $('logHint').hidden = users().length > 0 || Store.mode === 'cloud';
  $('logTable').querySelector('tbody').innerHTML = list.length
    ? list
        .map((e) => {
          const c = LOG_CHIP[e.action] || LOG_CHIP.info;
          return `<tr><td class="num small" style="white-space:nowrap">${fmtTs(e.ts)}</td><td>${esc(e.by || '—')}</td><td><span class="chip ${c[0]}">${c[1]}</span></td><td class="small">${esc(e.text)}</td></tr>`;
        })
        .join('')
    : all.length
      ? '<tr><td colspan="4" class="muted">Nothing matches.</td></tr>'
      : '';
  // cloud sync loads only the latest entries
  if (Store.mode === 'cloud' && all.length >= 500)
    $('logTable')
      .querySelector('tbody')
      .insertAdjacentHTML('beforeend', '<tr><td colspan="4" class="muted">Showing the latest 500 entries.</td></tr>');
}

function logXLSX() {
  xlsxSave('activity_log_' + today() + '.xlsx', [
    {
      name: 'Activity Log',
      rows: [
        ...firmRows('Activity Log', 'Exported ' + fmtD(today())),
        ['When', 'User', 'Action', 'Details'],
        ...logSorted().map((e) => [fmtTs(e.ts), e.by || '', (LOG_CHIP[e.action] || LOG_CHIP.info)[1], e.text]),
      ],
    },
  ]);
}
