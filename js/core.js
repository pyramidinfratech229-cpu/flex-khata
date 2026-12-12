/* Flex Khata — shared state, small helpers, navigation, pop-ups */

/* ---------- state ---------- */
const S = {
  customers: {},
  products: {},
  docs: {},
  payments: {},
  purchases: {},
  stock: {},
  cash: {},
  log: {},
  settings: null,
  ready: false,
};
const VIEWS = [
  ['dashboard', 'Dashboard'],
  ['customers', 'Parties'],
  ['products', 'Products'],
  ['challan', 'Challan / Invoice'],
  ['payment', 'Payment'],
  ['ledger', 'Ledger'],
  ['purchases', 'Purchases'],
  ['stock', 'Stock'],
  ['cash', 'Cash Book'],
  ['reports', 'Reports'],
  ['export', 'Export'],
  ['log', 'Activity Log'],
  ['settings', 'Settings'],
];
const TAB_VIEWS = ['dashboard', 'challan', 'payment', 'ledger', 'reports']; // bottom tab bar on phones; every other screen is under "More"
const isView = (v) => !!document.getElementById('v-' + v)?.classList.contains('on');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const fx = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const fmtD = (s) => (s ? s.split('-').reverse().join('/') : '');
const daysBetween = (a, b) => Math.floor((new Date(b) - new Date(a)) / 864e5);
const uid = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DEF_SETTINGS = {
  name: 'My Firm',
  addr: '',
  phone: '',
  gst: '',
  prefix: 'DC',
  next: 1,
  iprefix: 'INV',
  inext: 1,
  rprefix: 'RC',
  rnext: 1,
  pnext: 1,
  credit: 15,
  bank: '',
  note: 'Goods received in good condition.',
};
const settings = () => Object.assign({}, DEF_SETTINGS, S.settings || {});
const KIND = { DC: 'Delivery Challan', INV: 'Cash Invoice' };
const UNITS = { roll: 'per roll', sqft: 'per sq.ft', pcs: 'per piece' };
// Tally groups: a party who takes goods on credit is a Sundry Debtor (customer); one we buy from on credit is a
// Sundry Creditor (supplier). Older records have no group and are debtors.
const GROUPS = { debtor: 'Sundry Debtors', creditor: 'Sundry Creditors' };
const isCreditor = (c) => !!c && c.group === 'creditor';
const partyGroup = (c) => (isCreditor(c) ? 'creditor' : 'debtor');
const docSqft = (d) => (d.items || []).reduce((a, i) => a + Number(i.sqft || 0), 0);
// the unit word printed on a line: "roll" only when the sq.ft is known; a standee, frame or any item typed
// without sq.ft is counted in pieces
function unitLabel(i) {
  return i.unit === 'sqft' ? 'sq.ft' : i.unit === 'roll' && Number(i.sqft) > 0 ? 'roll' : 'pcs';
}
const isDebit = (d) => d.kind === 'INV' || !d.billed; // an unbilled challan counts; once invoiced, the invoice counts
// goods leave the godown once: on the challan. An invoice made from a challan moves nothing more, so sq.ft and
// quantity totals skip it (otherwise every challan that is later invoiced would be counted twice).
const movesGoods = (d) => !(d.kind === 'INV' && d.fromChallan && S.docs[d.fromChallan]);

/* ---------- nav ---------- */
// the claude.ai artifact viewer keeps #settings for itself, so the Settings screen lives at #setup
// (an old #settings link still opens it)
const HASH_OF = { settings: 'setup' };
const VIEW_OF = { setup: 'settings' };
const hashOf = (v) => HASH_OF[v] || v;
let pendingArg;
function go(v, arg) {
  pendingArg = arg;
  if ('#' + hashOf(v) === location.hash) route();
  else location.hash = '#' + hashOf(v);
}
function route() {
  const h = (location.hash || '#dashboard').slice(1);
  const v = VIEW_OF[h] || h;
  const ok = VIEWS.some((x) => x[0] === v) ? v : 'dashboard';
  document.querySelectorAll('.main>section').forEach((s) => s.classList.toggle('on', s.id === 'v-' + ok));
  document.querySelectorAll('#railNav a,#tabBar a').forEach((a) => a.classList.toggle('on', a.dataset.v === ok));
  const tm = $('tabMore');
  if (tm) tm.classList.toggle('on', !TAB_VIEWS.includes(ok));
  window.scrollTo(0, 0);
  if (ok === 'ledger' && pendingArg) selectLedger(pendingArg);
  if (ok === 'payment' && pendingArg) {
    if (pmEditing) resetPayment();
    pmCust = pendingArg;
    $('pm-cust').value = cname(pendingArg);
    showPmBal();
  }
  pendingArg = undefined;
  renderAll();
}
function buildNav() {
  const mk = (v) => `<a href="#${hashOf(v[0])}" data-v="${v[0]}">${v[1]}<span class="pill" data-pill="${v[0]}" hidden></span></a>`;
  $('railNav').innerHTML = VIEWS.map(mk).join('');
  $('tabBar').innerHTML =
    [
      ['dashboard', 'Home'],
      ['challan', 'Bill'],
      ['payment', 'Payment'],
      ['ledger', 'Ledger'],
      ['reports', 'Reports'],
    ]
      .map(mk)
      .join('') + '<a href="#" id="tabMore" onclick="openMore();return false">More</a>';
}
function openMore() {
  modal(
    `<h3>More</h3><div class="moregrid">${VIEWS.filter((v) => !TAB_VIEWS.includes(v[0]))
      .map((v) => `<button onclick="closeModal();go('${v[0]}')">${v[1]}</button>`)
      .join(
        '',
      )}</div><div class="row end">${curUser ? `<button onclick="closeModal();logout()">Logout ${esc(curUser.name)}</button>` : ''}${Store.mode === 'cloud' && Store.user ? '<button onclick="closeModal();cloudSignOut()">Sign out</button>' : ''}<button onclick="closeModal()">Close</button></div>`,
  );
}
window.addEventListener('hashchange', route);

/* ---------- ui helpers ---------- */
function modal(html) {
  $('modalHost').innerHTML = `<div class="modal" onclick="if(event.target===this)closeModal()"><div class="card">${html}</div></div>`;
}
function closeModal() {
  $('modalHost').innerHTML = '';
}
let toastT;
function toast(m) {
  $('toastHost').innerHTML = `<div class="toast">${esc(m)}</div>`;
  clearTimeout(toastT);
  toastT = setTimeout(() => ($('toastHost').innerHTML = ''), 2600);
}
function copyText(t) {
  const done = () => toast('Copied — paste it into WhatsApp');
  // older browsers / plain http pages have no clipboard API: select-and-copy, or show the text to copy by hand
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    ta.remove();
    if (ok) done();
    else
      modal(
        `<h3>Copy this text</h3><textarea style="min-height:200px">${esc(t)}</textarea><div class="row end"><button onclick="closeModal()">Close</button></div>`,
      );
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done).catch(fallback);
  else fallback();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});
