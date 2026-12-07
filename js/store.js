/* Flex Khata — storage layer.

   local : everything is kept in this browser (IndexedDB) on this computer. No server, no internet.
   cloud : Firebase (Firestore + email login). The same books on every device that signs in.

   The rest of the app talks to storage only through:
     Store.on(key, fn)                       key = a collection name, 'meta/settings', 'auth' or 'error'
     Store.put([{col, id, doc}])             doc === undefined deletes; the whole list is saved together
     Store.set(col, id, doc) / Store.remove(col, id)
     Store.setNumbered(col, id, doc, counterKey, apply)   saves a new bill and moves its number counter in one step
*/
const Store = (() => {
  const COLS = ['customers', 'products', 'docs', 'payments', 'purchases', 'stock', 'cash', 'log'];
  const LOG_LIMIT = 500; // cloud mode loads only the latest log entries
  const cfg = window.FLEX_KHATA_CONFIG || {};
  const api = { mode: 'local', ready: false, volatile: false, user: null, cols: COLS };
  const subs = {};
  const mem = { meta: {} };
  COLS.forEach((c) => (mem[c] = {}));

  const emit = (key, val) =>
    (subs[key] || []).forEach((fn) => {
      try {
        fn(val);
      } catch (e) {
        console.error(e);
      }
    });
  const emitAll = () => {
    COLS.forEach((c) => emit(c, mem[c]));
    emit('meta/settings', mem.meta.settings || null);
  };

  /* ---------- local: IndexedDB ---------- */
  let idb = null;
  let chan = null;

  const openIdb = () =>
    new Promise((res, rej) => {
      let rq;
      try {
        rq = indexedDB.open('flex-khata-db', 1);
      } catch (e) {
        rej(e);
        return;
      }
      rq.onupgradeneeded = () => rq.result.createObjectStore('records');
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });

  const idbTx = (mode, fn) =>
    new Promise((res, rej) => {
      const tx = idb.transaction('records', mode);
      const out = fn(tx.objectStore('records'));
      tx.oncomplete = () => res(out);
      tx.onerror = tx.onabort = () => rej(tx.error || new Error('Storage error'));
    });

  async function localInit() {
    try {
      idb = await openIdb();
      idb.onversionchange = () => idb.close();
      const r = await idbTx('readonly', (os) => ({ k: os.getAllKeys(), v: os.getAll() }));
      r.k.result.forEach((key, i) => {
        const s = String(key);
        const at = s.indexOf('/');
        const col = s.slice(0, at);
        if (mem[col]) mem[col][s.slice(at + 1)] = r.v.result[i];
      });
      // ask the browser not to clear this data when the disk runs low
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (e) {
      console.warn('Browser storage is not available — entries will be lost when this page is closed.', e);
      idb = null;
      api.volatile = true;
    }
    try {
      // keep two open tabs of the app in step
      chan = new BroadcastChannel('flex-khata');
      chan.onmessage = (ev) => {
        if (Array.isArray(ev.data)) applyLocal(ev.data);
      };
    } catch (e) {
      chan = null;
    }
  }

  function applyLocal(list) {
    const touched = new Set();
    for (const x of list) {
      if (!mem[x.col]) continue;
      if (x.doc === undefined) delete mem[x.col][x.id];
      else mem[x.col][x.id] = x.doc;
      touched.add(x.col === 'meta' ? 'meta/' + x.id : x.col);
    }
    touched.forEach((k) => (k.startsWith('meta/') ? emit(k, mem.meta[k.slice(5)] || null) : emit(k, mem[k])));
  }

  async function localPut(list) {
    if (idb) {
      await idbTx('readwrite', (os) => {
        for (const x of list) {
          const k = x.col + '/' + x.id;
          if (x.doc === undefined) os.delete(k);
          else os.put(x.doc, k);
        }
      });
    }
    applyLocal(list);
    try {
      if (chan) chan.postMessage(list);
    } catch (e) {
      /* another tab will pick the change up on its next load */
    }
  }

  async function localSetNumbered(col, id, doc, key, apply) {
    const cur = mem.meta.settings || {};
    const n = Math.max(1, Number(cur[key] || 1));
    apply(doc, n);
    await localPut([
      { col, id, doc },
      { col: 'meta', id: 'settings', doc: Object.assign({}, cur, { [key]: n + 1 }) },
    ]);
    return n;
  }

  /* ---------- cloud: Firebase ---------- */
  let fs = null;
  let auth = null;
  let unsub = [];

  const loadScript = (src) =>
    new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });

  const ref = (col, id) => fs.collection(col).doc(id);

  const withTimeout = (p, ms) =>
    new Promise((res, rej) => {
      const t = setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
      p.then(
        (v) => {
          clearTimeout(t);
          res(v);
        },
        (e) => {
          clearTimeout(t);
          rej(e);
        },
      );
    });

  // A Firestore write only "finishes" when the server confirms it. With no internet the write is kept on the
  // device and sent later, so after a few seconds we treat it as saved-offline. A real refusal still rejects.
  // Once the server has not answered, the next saves wait only a moment until it answers again.
  let offlineUntil = 0;
  const looksOffline = () => navigator.onLine === false || Date.now() < offlineUntil;
  const settle = (p) =>
    new Promise((res, rej) => {
      let done = false;
      const t = setTimeout(
        () => {
          if (!done) {
            done = true;
            offlineUntil = Date.now() + 60000;
            res('queued');
          }
        },
        looksOffline() ? 700 : 4000,
      );
      p.then(
        () => {
          offlineUntil = 0;
          if (!done) {
            done = true;
            clearTimeout(t);
            res('saved');
          }
        },
        (e) => {
          if (!done) {
            done = true;
            clearTimeout(t);
            rej(e);
          } else emit('error', { code: e.code, message: e.message, late: true });
        },
      );
    });

  function stopListening() {
    unsub.forEach((u) => {
      try {
        u();
      } catch (e) {
        /* already stopped */
      }
    });
    unsub = [];
  }

  function startListening() {
    const fail = (col) => (err) => emit('error', { col, code: err.code, message: err.message });
    for (const col of COLS) {
      const q = col === 'log' ? fs.collection(col).orderBy('ts', 'desc').limit(LOG_LIMIT) : fs.collection(col);
      unsub.push(
        q.onSnapshot((snap) => {
          const o = {};
          snap.forEach((d) => {
            const x = d.data();
            if (x) o[x.id || d.id] = x;
          });
          mem[col] = o;
          emit(col, o);
        }, fail(col)),
      );
    }
    unsub.push(
      fs.doc('meta/settings').onSnapshot((s) => {
        mem.meta.settings = s.exists ? s.data() : null;
        emit('meta/settings', mem.meta.settings);
      }, fail('meta')),
    );
  }

  async function cloudInit() {
    const base = cfg.firebaseSdkPath || 'vendor/firebase/';
    await loadScript(base + 'firebase-app-compat.js');
    await loadScript(base + 'firebase-auth-compat.js');
    await loadScript(base + 'firebase-firestore-compat.js');
    const fb = window.firebase;
    fb.initializeApp(cfg.firebase);
    auth = fb.auth();
    fs = fb.firestore();
    try {
      fs.settings({ ignoreUndefinedProperties: true, merge: true });
    } catch (e) {
      console.warn(e);
    }
    if (cfg.emulators) {
      // developer option: point at the local Firebase emulators
      if (cfg.emulators.auth) auth.useEmulator(cfg.emulators.auth, { disableWarnings: true });
      if (cfg.emulators.firestore) fs.useEmulator(cfg.emulators.firestore[0], cfg.emulators.firestore[1]);
    }
    try {
      // keep a copy on the device so the app opens and takes entries without internet
      await fs.enablePersistence({ synchronizeTabs: true });
    } catch (e) {
      console.warn('Offline copy not enabled:', e && e.code);
    }
    auth.onAuthStateChanged((u) => {
      stopListening();
      api.user = u ? { email: u.email || '', uid: u.uid } : null;
      if (u) startListening();
      else {
        COLS.forEach((c) => (mem[c] = {}));
        mem.meta = {};
        emitAll();
      }
      emit('auth', api.user);
    });
  }

  async function cloudPut(list) {
    for (let i = 0; i < list.length; i += 400) {
      const b = fs.batch();
      for (const x of list.slice(i, i + 400)) {
        if (x.doc === undefined) b.delete(ref(x.col, x.id));
        else b.set(ref(x.col, x.id), x.doc);
      }
      await settle(b.commit());
    }
  }

  async function cloudSetNumbered(col, id, doc, key, apply) {
    const sref = fs.doc('meta/settings');
    if (!looksOffline()) {
      try {
        return await withTimeout(
          fs.runTransaction(async (tx) => {
            const s = await tx.get(sref);
            const n = Math.max(1, Number((s.exists ? s.data() : {})[key] || 1));
            apply(doc, n);
            tx.set(ref(col, id), doc);
            tx.set(sref, { [key]: n + 1 }, { merge: true });
            return n;
          }),
          15000,
        );
      } catch (e) {
        if (e && e.code === 'permission-denied') throw e;
        offlineUntil = Date.now() + 60000;
        console.warn('Number counter could not be locked on the server, using the local counter', e && e.code);
      }
    }
    // no internet: number from the counter this device knows; both writes wait on the device and sync later
    const n = Math.max(1, Number((mem.meta.settings || {})[key] || 1));
    apply(doc, n);
    const b = fs.batch();
    b.set(ref(col, id), doc);
    b.set(sref, { [key]: n + 1 }, { merge: true });
    await settle(b.commit());
    return n;
  }

  /* ---------- public ---------- */
  api.on = (key, fn) => {
    (subs[key] = subs[key] || []).push(fn);
  };

  api.init = async () => {
    if (cfg.firebase && cfg.firebase.apiKey) {
      api.mode = 'cloud';
      await cloudInit();
    } else {
      await localInit();
      emitAll();
    }
    api.ready = true;
  };

  api.put = (list) => (list.length ? (api.mode === 'cloud' ? cloudPut(list) : localPut(list)) : Promise.resolve());
  api.set = (col, id, doc) => api.put([{ col, id, doc }]);
  api.remove = (col, id) => api.put([{ col, id, doc: undefined }]);
  api.setNumbered = (col, id, doc, key, apply) =>
    api.mode === 'cloud' ? cloudSetNumbered(col, id, doc, key, apply) : localSetNumbered(col, id, doc, key, apply);

  api.signIn = (email, password) => auth.signInWithEmailAndPassword(email, password);
  api.signOut = () => auth.signOut();
  api.resetPassword = (email) => auth.sendPasswordResetEmail(email);

  api.label = () =>
    api.mode === 'cloud'
      ? 'Cloud sync' + (navigator.onLine === false ? ' · offline' : '')
      : api.volatile
        ? 'NOT SAVED — storage is blocked'
        : 'Saved on this computer';

  return api;
})();
