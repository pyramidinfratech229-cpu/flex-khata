// Cloud-sync tests — run with:  npm run test:cloud
//
// They need the Firebase login emulator running in another terminal:
//     npx firebase-tools emulators:start --only auth --project demo-flexkhata
// and are skipped when it is not there.
//
// What is real and what is a stand-in:
//   login            real Firebase Auth SDK against the emulator
//   database, 1-4    tests/fake-firestore.js (two tabs = two devices on one database)
//   database, 5      the real Firestore SDK with NO server, i.e. the app working offline on its device copy
// Not covered here: the security rules and real server sync — try those once on your own Firebase project.
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8124;
const URL = `http://127.0.0.1:${PORT}/`;
const AUTH = 'http://127.0.0.1:9099';
const USER = { email: 'owner@example.com', password: 'secret123' };
const config = (extra) =>
  `window.FLEX_KHATA_CONFIG = ${JSON.stringify({ firebase: { apiKey: 'fake-api-key', authDomain: 'demo-flexkhata.firebaseapp.com', projectId: 'demo-flexkhata', appId: '1:1:web:1' }, emulators: { auth: AUTH, ...extra } })};`;
let server,
  browser,
  haveEmulator = false;

const text = (page, sel) => page.locator(sel).innerText();
const go = async (page, view) => {
  await page.evaluate((v) => {
    location.hash = '#' + v;
  }, view);
  await page.waitForSelector(`#v-${view}.on`);
};
const formReady = (page, id) => page.waitForFunction((i) => document.activeElement && document.activeElement.id === i, id);
const pickParty = async (page, input, name) => {
  await page.fill(input, name.slice(0, 5));
  await page.locator(`${input}-list li`, { hasText: name }).first().click();
};

async function context({ fake, firestoreEmulator } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/js/config.js', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: config(firestoreEmulator ? { firestore: firestoreEmulator } : {}) }),
  );
  if (fake)
    await ctx.route('**/vendor/firebase/firebase-firestore-compat.js', (r) =>
      r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'fake-firestore.js'), 'utf8') }),
    );
  return ctx;
}
async function openPage(ctx, timeout = 10000) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(timeout);
  page.crashes = [];
  page.on('pageerror', (e) => page.crashes.push(e.message));
  await page.goto(URL);
  return page;
}
async function signIn(page, password = USER.password) {
  await page.waitForSelector('#authHost .login');
  await page.fill('#au-email', USER.email);
  await page.fill('#au-pass', password);
  await page.click('#au-go');
}

test.before(async () => {
  try {
    const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...USER, returnSecureToken: true }),
    });
    haveEmulator = r.ok || (await r.text()).includes('EMAIL_EXISTS');
  } catch (e) {
    haveEmulator = false;
  }
  if (!haveEmulator) return;
  server = spawn(process.execPath, [path.join(ROOT, 'tools', 'serve.js'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res) => server.stdout.once('data', res));
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: 'chrome' },
  );
});
test.after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});
const needsEmulator = (t) => {
  if (!haveEmulator) t.skip('Firebase login emulator is not running');
  return haveEmulator;
};

test('cloud: sign-in screen, wrong password, then in', async (t) => {
  if (!needsEmulator(t)) return;
  const ctx = await context({ fake: true });
  const page = await openPage(ctx);
  await signIn(page, 'wrong-password');
  await page.waitForFunction(() => /Wrong email or password/.test(document.getElementById('au-status').textContent));
  await page.fill('#au-pass', USER.password);
  await page.click('#au-go');
  await page.waitForSelector('#authHost:empty', { state: 'attached' });
  await page.waitForFunction(() => S.ready === true);
  assert.match(await text(page, '#railFoot'), /Cloud sync/);
  assert.match(await text(page, '#railFoot'), /Sign out/);
  assert.equal(await page.evaluate(() => Store.user.email), USER.email);
  await go(page, 'export');
  assert.match(await text(page, '#dataInfo'), /cloud sync — signed in as owner@example.com/);
  assert.deepEqual(page.crashes, []);
  await ctx.close();
});

test("cloud: two devices see each other's entries and never share a bill number", async (t) => {
  if (!needsEmulator(t)) return;
  const ctx = await context({ fake: true });
  const a = await openPage(ctx);
  await signIn(a);
  await a.waitForSelector('#authHost:empty', { state: 'attached' });
  const b = await openPage(ctx); // same browser = already signed in, like a second device with the same login
  await b.waitForFunction(() => Store.user && S.ready === true);

  // device A: party, product, first challan
  await go(a, 'customers');
  await a.click('#v-customers button:has-text("+ New Customer")');
  await formReady(a, 'f-company');
  await a.fill('#f-company', 'Cloud Party');
  await a.click('#f-save');
  await a.waitForSelector('#modalHost:empty', { state: 'attached' });
  await go(a, 'products');
  await a.click('#v-products button:has-text("+ New Product")');
  await formReady(a, 'f-pname');
  await a.fill('#f-pname', 'Cloud Roll');
  await a.fill('#f-hsn', '3921');
  await a.fill('#f-sqft', '2411');
  await a.fill('#f-rate', '6');
  await a.click('#f-save');
  await a.waitForSelector('#modalHost:empty', { state: 'attached' });

  const bill = async (page, qty) => {
    await go(page, 'challan');
    await pickParty(page, '#ch-cust', 'Cloud Party');
    const line = page.locator('#ch-lines .line').first();
    await line.locator('.l-name').fill('Cloud');
    await line.locator('ul li', { hasText: 'Cloud Roll' }).first().click();
    await line.locator('.l-qty').fill(String(qty));
    await page.click('#ch-save');
    await page.waitForFunction(() => /saved/.test(document.getElementById('ch-status').textContent));
    return text(page, '#ch-status');
  };
  assert.match(await bill(a, 1), /DC-0001 saved/);

  // device B has it, with the next number moved on
  await b.waitForFunction(() => Object.keys(S.docs).length === 1 && Object.keys(S.customers).length === 1);
  await go(b, 'challan');
  assert.equal(await b.inputValue('#ch-no'), 'DC-0002');
  assert.match(await bill(b, 2), /DC-0002 saved/);
  await a.waitForFunction(() => Object.keys(S.docs).length === 2);
  assert.equal(await a.inputValue('#ch-no'), 'DC-0003');

  // two saves started at the same moment → still two different numbers (the number is taken inside a transaction,
  // and the losing save is run again with the next number — on a real server the same happens across devices)
  const both = await a.evaluate(() => {
    const save = async (id) => {
      const d = {
        id,
        kind: 'DC',
        no: '',
        date: today(),
        cust: Object.keys(S.customers)[0],
        items: [],
        sub: 0,
        disc: 0,
        freight: 0,
        total: 0,
        created: new Date().toISOString(),
      };
      await writeNumbered('docs', d.id, d, 'next', (x, n) => {
        x.no = fmtNo('DC', n);
      });
      return d.no;
    };
    return Promise.all([save('race_1'), save('race_2')]);
  });
  assert.deepEqual(both.slice().sort(), ['DC-0003', 'DC-0004']);

  // what went to the database: plain documents under the same names as the on-this-computer version
  const stored = await a.evaluate(() => JSON.parse(localStorage.getItem('fake-firestore')));
  assert.equal(stored['meta/settings'].next, 5);
  assert.ok(Object.keys(stored).some((k) => k.startsWith('customers/')));
  assert.equal(Object.keys(stored).filter((k) => k.startsWith('docs/')).length, 4);
  const firstDoc = Object.values(stored).find((d) => d.no === 'DC-0001');
  assert.equal(firstDoc.total, 14466); // 1 × 2411 × 6
  assert.equal(firstDoc.by, USER.email); // no PIN users → the login email is recorded
  // the activity log carries the login as well
  await go(b, 'log');
  assert.match(await text(b, '#logTable tbody'), /owner@example\.com\s+Added\s+Bill: DC-0001/);

  // sign out on A: its screen is emptied; B (other tab, same login) is signed out by Firebase too
  await a.click('#railFoot a:has-text("Sign out")');
  await a.waitForSelector('#authHost .login');
  assert.equal(await a.evaluate(() => Object.keys(S.docs).length), 0);
  assert.deepEqual(a.crashes.concat(b.crashes), []);
  await ctx.close();
});

test('cloud: a login that the database refuses is told so and signed out', async (t) => {
  if (!needsEmulator(t)) return;
  const ctx = await context({ fake: true });
  const page = await openPage(ctx);
  await page.evaluate(() => localStorage.setItem('fake-firestore-denied', '1'));
  await signIn(page);
  await page.waitForFunction(() => /is not on the access list/.test((document.getElementById('au-status') || {}).textContent || ''));
  assert.match(await text(page, '#au-status'), /owner@example\.com is not on the access list/);
  assert.equal(await page.evaluate(() => Store.user), null);
  assert.deepEqual(page.crashes, []);
  await ctx.close();
});

test('cloud: the real Firestore SDK starts, and the app takes entries with no connection (kept on the device)', async (t) => {
  if (!needsEmulator(t)) return;
  // real SDK pointed at a port where nothing is listening = "internet is down"
  const ctx = await context({ firestoreEmulator: ['127.0.0.1', 8999] });
  const page = await openPage(ctx, 60000);
  await signIn(page);
  await page.waitForSelector('#authHost:empty', { state: 'attached' });
  await page.waitForFunction(() => S.ready === true); // first answer comes from the (empty) device copy
  assert.equal(await page.evaluate(() => typeof firebase.firestore().runTransaction), 'function');
  assert.match(await page.evaluate(() => firebase.SDK_VERSION), /^\d+\.\d+\.\d+$/);

  await go(page, 'customers');
  await page.click('#v-customers button:has-text("+ New Customer")');
  await formReady(page, 'f-company');
  await page.fill('#f-company', 'Offline Party');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });
  await go(page, 'products');
  await page.click('#v-products button:has-text("+ New Product")');
  await formReady(page, 'f-pname');
  await page.fill('#f-pname', 'Offline Roll');
  await page.fill('#f-hsn', '3921');
  await page.fill('#f-sqft', '2411');
  await page.fill('#f-rate', '5');
  await page.click('#f-save');
  await page.waitForSelector('#modalHost:empty', { state: 'attached' });

  await go(page, 'challan');
  await pickParty(page, '#ch-cust', 'Offline Party');
  const line = page.locator('#ch-lines .line').first();
  await line.locator('.l-name').fill('Offline');
  await line.locator('ul li', { hasText: 'Offline Roll' }).first().click();
  await line.locator('.l-qty').fill('2');
  await page.click('#ch-save');
  await page.waitForFunction(() => /saved/.test(document.getElementById('ch-status').textContent));
  assert.match(await text(page, '#ch-status'), /DC-0001 saved/);
  assert.equal(await page.inputValue('#ch-no'), 'DC-0002');
  await go(page, 'dashboard');
  assert.equal(await text(page, '#t-out'), '₹24,110'); // 2 × 2411 × 5

  // close and reopen: still signed in, and the entries come back from the device copy
  await page.reload();
  await page.waitForFunction(
    () =>
      Store.user &&
      S.ready === true &&
      Object.keys(S.docs).length === 1 &&
      Object.keys(S.customers).length === 1 &&
      S.settings &&
      S.settings.next === 2,
  );
  assert.equal(await text(page, '#t-out'), '₹24,110');
  assert.equal(await page.inputValue('#ch-no'), 'DC-0002');
  assert.deepEqual(page.crashes, []);
  await ctx.close();
});
