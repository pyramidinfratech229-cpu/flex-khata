// Stand-in for the Firestore SDK, used ONLY by tests/cloud.test.js.
// It keeps the documents in localStorage, so two tabs of one test browser behave like two devices on the same
// database: a write in one tab reaches the listeners in the other. It implements just the calls js/store.js makes.
(function () {
  const KEY = 'fake-firestore';
  const read = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const save = (docs) => localStorage.setItem(KEY, JSON.stringify(docs));
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const denied = () => localStorage.getItem(KEY + '-denied') === '1';
  const refuse = () => Promise.reject(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
  let listeners = [];
  const notify = () => listeners.forEach((l) => l());
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) notify();
  });

  const listen = (fire) => {
    const l = () => setTimeout(fire, 0);
    listeners.push(l);
    l();
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  };
  const writeDoc = (docs, path, data, opts) => {
    docs[path] = opts && opts.merge ? Object.assign({}, docs[path] || {}, clone(data)) : clone(data);
  };

  function docRef(path) {
    return {
      path,
      id: path.split('/').pop(),
      set(data, opts) {
        if (denied()) return refuse();
        const docs = read();
        writeDoc(docs, path, data, opts);
        save(docs);
        notify();
        return Promise.resolve();
      },
      delete() {
        if (denied()) return refuse();
        const docs = read();
        delete docs[path];
        save(docs);
        notify();
        return Promise.resolve();
      },
      onSnapshot(cb, err) {
        return listen(() => {
          if (denied()) {
            if (err) err({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });
            return;
          }
          const d = read()[path];
          cb({ exists: d !== undefined, id: path.split('/').pop(), data: () => clone(d) });
        });
      },
    };
  }
  function query(col, order, lim) {
    return {
      doc: (id) => docRef(col + '/' + id),
      orderBy: (field, dir) => query(col, [field, dir], lim),
      limit: (n) => query(col, order, n),
      onSnapshot(cb, err) {
        return listen(() => {
          if (denied()) {
            if (err) err({ code: 'permission-denied', message: 'Missing or insufficient permissions.' });
            return;
          }
          const all = read();
          let docs = Object.keys(all)
            .filter((k) => k.startsWith(col + '/'))
            .map((k) => ({ id: k.slice(col.length + 1), data: () => clone(all[k]) }));
          if (order)
            docs.sort((a, b) => String(a.data()[order[0]]).localeCompare(String(b.data()[order[0]])) * (order[1] === 'desc' ? -1 : 1));
          if (lim) docs = docs.slice(0, lim);
          cb({ docs, forEach: (fn) => docs.forEach(fn) });
        });
      },
    };
  }
  const db = {
    settings() {},
    useEmulator() {},
    enablePersistence: () => Promise.resolve(),
    collection: (c) => query(c),
    doc: (p) => docRef(p),
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push((docs) => writeDoc(docs, ref.path, data, opts));
        },
        delete(ref) {
          ops.push((docs) => {
            delete docs[ref.path];
          });
        },
        commit() {
          if (denied()) return refuse();
          const docs = read();
          ops.forEach((o) => o(docs));
          save(docs);
          notify();
          return Promise.resolve();
        },
      };
    },
    runTransaction(fn) {
      if (denied()) return refuse();
      const attempt = () => {
        const snap = read();
        const seen = {};
        const ops = [];
        const tx = {
          get: (ref) => {
            seen[ref.path] = JSON.stringify(snap[ref.path]);
            return Promise.resolve({ exists: snap[ref.path] !== undefined, data: () => clone(snap[ref.path]) });
          },
          set: (ref, data, opts) => {
            ops.push((docs) => writeDoc(docs, ref.path, data, opts));
          },
        };
        return Promise.resolve(fn(tx)).then((result) => {
          const fresh = read();
          // like Firestore: if a document this transaction read was changed meanwhile, run the whole thing again
          for (const p in seen) if (JSON.stringify(fresh[p]) !== seen[p]) return attempt();
          ops.forEach((o) => o(fresh));
          save(fresh);
          notify();
          return result;
        });
      };
      return attempt();
    },
  };
  window.firebase.firestore = () => db;
})();
