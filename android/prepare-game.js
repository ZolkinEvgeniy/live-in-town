// Package the standalone game for the stock WebView shipped with Android 10.
const fs = require('node:fs');
const path = require('node:path');
const {transformSync} = require('esbuild');

const [source, destination] = process.argv.slice(2);
fs.cpSync(source, destination, {recursive:true});
for (const name of fs.readdirSync(destination).filter(name => name.endsWith('.js'))) {
  const file = path.join(destination, name);
  const {code} = transformSync(fs.readFileSync(file, 'utf8'), {target:'chrome74', charset:'utf8'});
  fs.writeFileSync(file, code);
}
fs.copyFileSync(path.join(__dirname, 'webview-compat.js'), path.join(destination, 'webview-compat.js'));
const entry = path.join(destination, 'index.html');
fs.writeFileSync(entry, fs.readFileSync(entry, 'utf8').replace('<head>', '<head><script src="webview-compat.js"></script>'));
