// Builds dist/Flex-Khata.html — the whole app in ONE file that runs by double-click, with no internet.
// (Styles, scripts, fonts and the PDF / Excel libraries are placed inside the page.)
// The single file always works in "this computer" mode; cloud sync needs the full folder on a web host.
//   npm run build
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const b64 = (p) => fs.readFileSync(path.join(root, p)).toString('base64');
const safeJs = (code) => code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

let html = read('index.html');
let count = 0;

// fonts: only the Latin files that the screens actually need (other scripts fall back to the system font)
const KEEP = /(mukta-latin-(400|600|700)|ibm-plex-mono-latin(-ext)?-(400|600))-normal\.woff2/;
const fontCss = read('css/fonts.css')
  .split('\n')
  .filter((l) => KEEP.test(l))
  .map((l) => l.replace(/url\(\.\.\/fonts\/([^)]+)\)/, (m, f) => `url(data:font/woff2;base64,${b64('fonts/' + f)})`))
  .join('\n');

html = html.replace('<link rel="stylesheet" href="css/fonts.css">', () => {
  count++;
  return `<style>\n${fontCss}\n</style>`;
});
html = html.replace('<link rel="stylesheet" href="css/app.css">', () => {
  count++;
  return `<style>\n${read('css/app.css')}\n</style>`;
});
html = html.replace('<link rel="icon" href="icons/icon.svg" type="image/svg+xml">', () => {
  count++;
  return `<link rel="icon" href="data:image/svg+xml;base64,${b64('icons/icon.svg')}">`;
});
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  count++;
  const code =
    src === 'js/config.js'
      ? '/* single-file build: data stays on this computer */\nwindow.FLEX_KHATA_CONFIG = { firebase: null };'
      : read(src);
  return `<script>\n${safeJs(code)}\n</script>`;
});

if (/<script src=|<link rel="stylesheet"/.test(html)) throw new Error('something was not inlined');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'Flex-Khata.html'), html);
console.log(`dist/Flex-Khata.html written — ${count} files inlined, ${(html.length / 1024).toFixed(0)} KB`);
