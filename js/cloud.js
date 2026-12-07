/* Flex Khata — sign-in screen for cloud sync (used only when a Firebase config is set in js/config.js) */

function authErrorText(e) {
  const code = (e && e.code) || '';
  if (
    [
      'auth/invalid-credential',
      'auth/wrong-password',
      'auth/user-not-found',
      'auth/invalid-email',
      'auth/invalid-login-credentials',
    ].includes(code)
  )
    return 'Wrong email or password';
  if (code === 'auth/too-many-requests') return 'Too many attempts — wait a few minutes and try again';
  if (code === 'auth/network-request-failed') return 'No internet connection';
  if (code === 'auth/user-disabled') return 'This login has been disabled';
  return (e && e.message) || 'Could not sign in';
}

function showCloudSignIn(msg) {
  $('authHost').innerHTML = `<div class="login"><form class="card" onsubmit="cloudSignIn();return false">
    <div class="brand" style="color:var(--fg)">Flex Khata<small class="muted">Sign in to open the accounts</small></div>
    <label><span>Email</span><input type="email" id="au-email" autocomplete="username"></label>
    <label><span>Password</span><input type="password" id="au-pass" autocomplete="current-password"></label>
    <div class="form-foot"><span class="status err" id="au-status">${esc(msg || '')}</span><button class="pri" id="au-go" type="submit">Sign in</button></div>
    <a href="#" class="small" onclick="cloudForgot();return false">Forgot password?</a>
  </form></div>`;
}

async function cloudSignIn() {
  const st = $('au-status'),
    email = $('au-email').value.trim(),
    pass = $('au-pass').value;
  st.className = 'status err';
  if (!email || !pass) {
    st.textContent = 'Enter the email and password';
    return;
  }
  $('au-go').disabled = true;
  st.className = 'status';
  st.textContent = 'Signing in…';
  try {
    await Store.signIn(email, pass); // the screen closes when the login is confirmed (see boot.js)
  } catch (e) {
    if (!$('au-status')) return;
    $('au-status').className = 'status err';
    $('au-status').textContent = authErrorText(e);
    $('au-go').disabled = false;
  }
}

async function cloudForgot() {
  const st = $('au-status'),
    email = $('au-email').value.trim();
  if (!email) {
    st.className = 'status err';
    st.textContent = 'Type your email first';
    return;
  }
  try {
    await Store.resetPassword(email);
    st.className = 'status';
    st.textContent = 'Password reset email sent to ' + email;
  } catch (e) {
    st.className = 'status err';
    st.textContent = authErrorText(e);
  }
}

async function cloudSignOut() {
  try {
    sessionStorage.removeItem('fk_user');
  } catch (e) {
    /* nothing stored */
  }
  curUser = null;
  await Store.signOut();
}
