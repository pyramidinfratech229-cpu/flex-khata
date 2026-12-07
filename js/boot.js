/* Flex Khata — start-up: wire the screens, open storage, show the data */

// "Add to Home screen" on phones — only when the app is opened from a web address, not from a file
if (location.protocol.startsWith('http') && document.querySelector('link[rel="icon"][href^="icons/"]')) {
  for (const [rel, href] of [
    ['manifest', 'manifest.webmanifest'],
    ['apple-touch-icon', 'icons/icon-192.png'],
  ]) {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = href;
    document.head.appendChild(l);
  }
}

buildNav();
$('pm-date').value = today();
$('pm-cancel').hidden = true;
$('ex-from').value = today();
$('ex-to').value = today();
$('pu-date').value = today();
$('rp-from').value = fyStart();
$('rp-to').value = today();
$('cb-from').value = today().slice(0, 8) + '01';
$('cb-to').value = today();
attachPicker('ch-cust', 'ch-cust-list', (id) => {
  chCust = id;
  showChBal();
});
attachPicker('pm-cust', 'pm-cust-list', (id) => {
  pmCust = id;
  showPmBal();
});
attachPicker('lg-cust', 'lg-cust-list', (id) => {
  if (id) selectLedger(id);
});
attachPicker('rp-cust', 'rp-cust-list', (id) => {
  rpCust = id;
  renderReport();
});
attachPicker(
  'pu-sup',
  'pu-sup-list',
  (id) => {
    puCust = id;
    showPuBal();
  },
  { group: 'creditor' },
);
resetDoc();
resetPayment();
resetPurchase();
route();

(async () => {
  // several collections often change together — redraw once
  let pending = 0;
  const redraw = () => {
    if (pending) return;
    pending = setTimeout(() => {
      pending = 0;
      renderAll();
      if (pmCust) showPmBal();
      if (chCust) showChBal();
    }, 0);
  };
  for (const col of Store.cols)
    Store.on(col, (map) => {
      S[col] = map;
      S.ready = true;
      redraw();
    });

  let loginShown = false;
  Store.on('meta/settings', (s) => {
    S.settings = s;
    renderAll();
    if (!chEditing) $('ch-no').value = nextNo(chKind);
    if (!puEditing) $('pu-no').value = nextPuNo();
    if (!pmEditing) $('pm-no').value = nextRcNo();
    if (!loginShown) {
      loginShown = true;
      showLogin(); // PIN login, if users are set up
    }
  });

  // cloud sync only: show / hide the sign-in screen
  let denied = '';
  Store.on('auth', (user) => {
    loginShown = false;
    curUser = null;
    $('loginHost').innerHTML = '';
    if (user) {
      denied = '';
      $('authHost').innerHTML = '';
    } else {
      S.ready = false;
      showCloudSignIn(denied);
    }
    renderAll();
  });
  Store.on('error', (e) => {
    console.error('storage', e);
    if (e.late) toast(storeErrorText(e));
    else if (e.code === 'permission-denied' && !denied) {
      // signed in, but the security rules do not list this email
      denied = (Store.user ? Store.user.email : 'This login') + ' is not on the access list. Ask the owner to add it.';
      Store.signOut();
    }
  });

  // the footer line says "offline" while there is no internet (cloud sync)
  window.addEventListener('online', renderAll);
  window.addEventListener('offline', renderAll);

  try {
    await Store.init();
  } catch (e) {
    console.error(e);
    $('dashAlerts').innerHTML =
      `<div class="banner bad"><span>The app could not start its storage: ${esc(e.message || e)}. Check js/config.js and that all files were copied.</span></div>`;
    S.ready = true;
  }
  renderAll();
})();
