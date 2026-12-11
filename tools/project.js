const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const dialogFile = path.join(root, 'content/districts/old-town/cafe/first-order.json');
const base = JSON.parse(fs.readFileSync(path.join(root,'content/phrases.json'),'utf8'));
const effects = ['', 'coffee', 'tea', 'correctCoffee', 'toGo', 'receipt', 'correctReceipt'];
const read = () => JSON.parse(fs.readFileSync(dialogFile,'utf8'));
const revision = data => crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
function validate(data) {
  if (data.version !== 1 || !Array.isArray(data.nodes) || !data.nodes.length) throw Error('Сценарий должен содержать шаги.');
  const ids = new Set(), validId = id => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(id) && !(id in Object.prototype);
  for (const n of data.nodes) {
    if (!validId(n.id) || ids.has(n.id) || ['wrongDoor','receipt','receiptToGo','corrected','served'].includes(n.id)) throw Error('Недопустимый или повторный ID шага: '+n.id);
    ids.add(n.id);
  }
  if (!ids.has('welcome')) throw Error('Нужен начальный шаг welcome.');
  for (const [key,line] of Object.entries(data.lines)) {
    if (!validId(key) || key in base || !line || typeof line.en !== 'string' || !line.en.trim()) throw Error('Проверьте фразу '+key);
    if (![line.ru,line.phrase,line.meaning].every(v => typeof v === 'string' && v.trim())) throw Error('Заполните перевод и обе части подсказки: '+key);
    for (const value of Object.values(line)) if (typeof value !== 'string') throw Error('Поля фразы должны быть текстом.');
  }
  for (const n of data.nodes) {
    if (!Object.hasOwn(data.lines,n.line) || !n.speaker?.trim() || !n.task?.trim() || !Array.isArray(n.answers) || !n.answers.length) throw Error('Заполните реплику, инструкцию и ответы шага '+n.id);
    for (const a of n.answers) {
      if (!Object.hasOwn(data.lines,a.line) || !effects.includes(a.effect) || !(ids.has(a.to) || a.to === 'receipt')) throw Error('Проверьте ответ и переход в '+n.id);
      if (['receipt','correctReceipt'].includes(a.effect) !== (a.to === 'receipt')) throw Error('Переход к чеку требует действия выдачи чека.');
    }
  }
}
function bundle(data) {
  validate(data);
  return 'const lines = '+JSON.stringify({...base,...data.lines})+';\nconst firstOrder = '+JSON.stringify(data.nodes)+';\n';
}
const town = require('../apps/game/town-model');
const townFile = path.join(root,'content/town.json');
const readTown = () => town.validate(JSON.parse(fs.readFileSync(townFile,'utf8')));
const artDir = path.join(root,'content/art');
const layers = JSON.parse(fs.readFileSync(path.join(artDir,'layers.json'),'utf8'));
const images = [
  layers.map.background,
  ...['alex','barista','clerk','mia','ruth','nina','lena','sophie','officer','george'].map(name=>'portraits/'+name+'.png'),
  ...Object.values(layers.photos).map(photo=>photo.file),
  ...Object.values(layers.scenes).flatMap(scene=>[scene.background,...Object.values(scene.layers).map(item=>item.file)])
];
const iconDir = path.join(root,'apps/game/icons');
const icons = Object.fromEntries(fs.readdirSync(iconDir).filter(file=>file.endsWith('.svg')).map(file=>[
  path.basename(file,'.svg'), fs.readFileSync(path.join(iconDir,file),'utf8')
]));
const assetsBundle = () => 'const townLayers = '+JSON.stringify(layers)+';\nconst townIcons = '+JSON.stringify(icons)+';\n';
const ninaUpdate = require('../content/updates/nina-checkout.json');
const townBundle = (standalone=false) => 'const townStandalone = '+standalone+';\nconst townProject = '+JSON.stringify(readTown())+';\nconst ninaCheckoutUpdate = '+JSON.stringify(ninaUpdate)+';\n';
module.exports = {root,read,revision,validate,bundle,town,townFile,readTown,townBundle,artDir,images,assetsBundle};

