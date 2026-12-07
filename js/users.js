/* Flex Khata — users and PIN login */

/* ---------- users & login ---------- */
let curUser = null,
  usersDraft = null,
  usersBase = '[]';
function users() {
  return settings().users || [];
}
function renderUsers() {
  if (!usersDraft) usersDraft = users().map((u) => ({ ...u }));
  $('u-role').value = usersDraft.some((u) => u.role === 'Admin') ? 'Staff' : 'Admin';
  $('usersTable').querySelector('tbody').innerHTML = usersDraft.length
    ? usersDraft
        .map(
          (u, i) =>
            `<tr><td>${esc(u.name)}</td><td class="num">${'•'.repeat(String(u.pin).length)} <span class="small muted">(${esc(u.pin)})</span></td><td>${esc(u.role || 'Staff')}</td><td><button class="sm danger" onclick="usersDraft.splice(${i},1);renderUsers()">×</button></td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No users — no login asked.</td></tr>';
}
function addUser() {
  const n = $('u-name').value.trim(),
    p = $('u-pin').value.trim();
  const st = $('u-status');
  st.className = 'status err';
  if (!n) {
    st.textContent = 'Enter a name';
    return;
  }
  if (!/^\d{4,6}$/.test(p)) {
    st.textContent = 'PIN must be 4–6 digits';
    return;
  }
  if (usersDraft.some((u) => u.name.toLowerCase() === n.toLowerCase())) {
    st.textContent = 'Name already added';
    return;
  }
  usersDraft.push({ name: n, pin: p, role: $('u-role').value });
  $('u-name').value = '';
  $('u-pin').value = '';
  st.textContent = '';
  renderUsers();
}
async function saveUsers() {
  const st = $('u-status');
  if (!canAdmin()) {
    st.className = 'status err';
    st.textContent = 'Only an Admin can change users';
    return;
  }
  if (usersDraft.length && !usersDraft.some((u) => u.role === 'Admin')) {
    st.className = 'status err';
    st.textContent = 'Make at least one user an Admin';
    return;
  }
  const s = settings();
  s.users = usersDraft;
  if (await write('meta', 'settings', s, 'u-status')) {
    S.settings = s;
    usersBase = JSON.stringify(s.users);
    logEvent(
      'edit',
      'settings',
      'Users changed: ' + (s.users.map((u) => u.name + ' (' + (u.role || 'Staff') + ')').join(', ') || 'no users, login is off'),
    );
    toast('Users saved');
    const me = curUser && s.users.find((u) => u.name === curUser.name);
    if (!s.users.length) {
      curUser = null;
    } else if (!me) {
      curUser = null;
      try {
        sessionStorage.removeItem('fk_user');
      } catch (e) {}
      showLogin();
    } else {
      curUser = { name: me.name, role: me.role || 'Staff' };
    }
    renderAll();
  }
}
function showLogin() {
  const us = users();
  if (!us.length) {
    $('loginHost').innerHTML = '';
    return;
  }
  loginIdx = -1;
  try {
    const saved = JSON.parse(sessionStorage.getItem('fk_user') || 'null');
    const su = saved && us.find((u) => u.name === saved.name && u.pin === saved.pin);
    if (su) {
      curUser = { name: su.name, role: su.role || 'Staff' };
      $('loginHost').innerHTML = '';
      renderAll();
      return;
    }
  } catch (e) {}
  $('loginHost').innerHTML =
    `<div class="login"><div class="card"><div class="brand" style="color:var(--fg)">${esc(settings().name)}<small class="muted">Flex Khata · who is this?</small></div><div class="users">${us.map((u, i) => `<button data-i="${i}" onclick="loginPick(${i},this)">${esc(u.name)} <span class="small muted">· ${esc(u.role || 'Staff')}</span></button>`).join('')}</div><label><span>PIN</span><input type="password" id="login-pin" inputmode="numeric" maxlength="6" class="num" onkeydown="if(event.key==='Enter')loginGo()"></label><div class="form-foot"><span class="status err" id="login-status"></span><button class="pri" onclick="loginGo()">Login</button></div></div></div>`;
  if (us.length === 1) loginPick(0, document.querySelector('.login .users button')); // only one user: no need to pick the name
}
let loginIdx = -1;
function loginPick(i, btn) {
  loginIdx = i;
  document.querySelectorAll('.login .users button').forEach((b) => b.classList.toggle('on', b === btn));
  $('login-pin').focus();
}
function loginGo() {
  const us = users();
  const u = us[loginIdx];
  const pin = $('login-pin').value.trim();
  if (!u) {
    $('login-status').textContent = 'Pick your name';
    return;
  }
  if (pin !== String(u.pin)) {
    $('login-status').textContent = 'Wrong PIN';
    $('login-pin').value = '';
    return;
  }
  curUser = { name: u.name, role: u.role || 'Staff' };
  try {
    sessionStorage.setItem('fk_user', JSON.stringify({ name: u.name, pin: u.pin }));
  } catch (e) {}
  $('loginHost').innerHTML = '';
  logEvent('info', 'login', u.name + ' logged in');
  toast('Welcome, ' + u.name);
  renderAll();
}
function logout() {
  curUser = null;
  try {
    sessionStorage.removeItem('fk_user');
  } catch (e) {}
  showLogin();
  renderAll();
}
