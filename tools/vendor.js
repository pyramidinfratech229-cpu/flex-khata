// Copies the third-party libraries and fonts out of node_modules into vendor/ and fonts/,
// so the app itself has no CDN links and works without internet.
//   npm install && npm run vendor
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const nm = (...p) => path.join(root, 'node_modules', ...p);
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
  fs.copyFileSync(from, path.join(root, to));
};

// PDF + Excel
copy(nm('jspdf', 'dist', 'jspdf.umd.min.js'), 'vendor/jspdf.umd.min.js');
copy(nm('jspdf-autotable', 'dist', 'jspdf.plugin.autotable.min.js'), 'vendor/jspdf.plugin.autotable.min.js');
copy(nm('xlsx', 'dist', 'xlsx.mini.min.js'), 'vendor/xlsx.mini.min.js');

// Firebase (loaded only when js/config.js has a firebase config)
for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'])
  copy(nm('firebase', f), 'vendor/firebase/' + f);

// Fonts: Mukta (text) and IBM Plex Mono (numbers) — woff2 only, with the same unicode-range split as the packages
const FONTS = [
  { pkg: 'mukta', family: 'Mukta', weights: [400, 500, 600, 700], subsets: ['devanagari', 'latin-ext', 'latin'] },
  { pkg: 'ibm-plex-mono', family: 'IBM Plex Mono', weights: [400, 500, 600], subsets: ['latin-ext', 'latin'] },
];
let css = '/* Flex Khata — bundled fonts (SIL Open Font License) */\n';
for (const f of FONTS) {
  for (const w of f.weights) {
    const src = fs.readFileSync(nm('@fontsource', f.pkg, w + '.css'), 'utf8');
    for (const block of src.split('@font-face').slice(1)) {
      const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block);
      const range = /unicode-range:\s*([^;]+);/.exec(block);
      if (!file || !range) continue;
      const subset = f.subsets.find((s) => file[1] === `${f.pkg}-${s}-${w}-normal.woff2`);
      if (!subset) continue;
      copy(nm('@fontsource', f.pkg, 'files', file[1]), 'fonts/' + file[1]);
      css += `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${w};font-display:swap;src:url(../fonts/${file[1]}) format('woff2');unicode-range:${range[1].trim()}}\n`;
    }
  }
}
fs.writeFileSync(path.join(root, 'css', 'fonts.css'), css);

const versions = ['jspdf', 'jspdf-autotable', 'xlsx', 'firebase', '@fontsource/mukta', '@fontsource/ibm-plex-mono'].map(
  (p) => p + ' ' + require(nm(...p.split('/'), 'package.json')).version,
);
fs.writeFileSync(
  path.join(root, 'vendor', 'VERSIONS.txt'),
  'Bundled third-party files (copied by tools/vendor.js):\n' + versions.join('\n') + '\n',
);
console.log('vendored:', versions.join(', '));
