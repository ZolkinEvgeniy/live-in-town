// Только контрольные пакеты. Ничего не распаковываем и не записываем в проект.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {crc32} = require('node:zlib');
const {isDeepStrictEqual: same} = require('node:util');
const {readTown, town, revision, artDir} = require('../../tools/project');
const {create} = require('../../apps/game/town-engine');
const dictionary = require('../../content/dictionary/nina.json');
const training = require('../../content/training/nina.json');
const original = readTown();
const root = path.join(__dirname, 'packages');
const read = file => fs.readFileSync(path.join(root, file));
const sha = data => require('node:crypto').createHash('sha256').update(data).digest('hex');

// У эталонных ZIP нет сжатия, комментариев и дополнительных полей.
// Сверяем обе таблицы имён и каждый байт с папкой, включая manifest.json.
function compareZip(name, files) {
  const zip = read(name + '.zip');
  const end = zip.length - 22;
  const u32 = n => zip.readUInt32LE(n);
  const u16 = n => zip.readUInt16LE(n);
  assert.equal(u32(end), 0x06054b50);
  assert.equal(u16(end + 10), files.length);
  let directory = u32(end + 16), offset = 0;
  for (const file of files.sort()) {
    const bytes = read(name + '/' + file);
    assert.equal(u32(directory), 0x02014b50);
    assert.equal(u32(directory + 42), offset);
    assert.equal(u32(offset), 0x04034b50);
    for (const [header, start] of [[directory + 10, directory + 46], [offset + 8, offset + 30]]) {
      assert.equal(u16(header), 0);
      assert.equal(u32(header + 6), crc32(bytes));
      assert.equal(u32(header + 10), bytes.length);
      assert.equal(u32(header + 14), bytes.length);
      assert.equal(zip.toString('utf8', start, start + u16(header + 18)), file);
    }
    directory += 46 + file.length;
    offset += 30 + file.length;
    assert(zip.subarray(offset, offset + bytes.length).equals(bytes), file);
    offset += bytes.length;
  }
  assert.equal(offset, u32(end + 16));
  assert.equal(directory, end);
}

const packages = new Map(), ids = new Set();
const names = fs.readdirSync(root);
for (const name of new Set(names.map(file => file.replace(/\.(zip|json)$/, '')))) {
  const folder = names.includes(name);
  const p = JSON.parse(read(name + (folder ? '/manifest.json' : '.json')));
  if (folder && names.includes(name + '.json')) assert.deepEqual(p, JSON.parse(read(name + '.json')));
  assert.equal(p.formatVersion, 1);
  assert.equal(p.id, 'lit.test.' + name);
  assert(!ids.has(p.id));
  ids.add(p.id);
  for (const field of ['title','description','author','created']) assert(p[field]?.trim(), name);
  assert(['full','partial','update'].includes(p.kind));
  assert(p.changes.length && new Set(p.changes.map(c => c.id)).size === p.changes.length);
  if (folder) compareZip(name, ['manifest.json', ...p.files.map(f => f.path)]);
  else assert.deepEqual(p.files, []);
  const files = new Map();
  for (const file of p.files) {
    assert(/^assets\/[a-z-]+\.(jpg|png)$/.test(file.path));
    const bytes = read(name + '/' + file.path);
    assert.equal(bytes.length, file.bytes);
    assert.equal(sha(bytes), file.sha256);
    assert(p.changes.some(c => (c.value?.sha256 ?? c.value) === file.sha256));
    files.set(file.path, bytes);
  }
  const number = Number(name.slice(0, 2));
  assert(!packages.has(number));
  packages.set(number, {...p, files});
}
assert.equal(packages.size, 16);
assert.equal(names.filter(n => n.endsWith('.zip')).length, 6);
assert(names.includes('02-translation.json') && names.includes('02-translation'));

// Минимальный стенд для сравнения по ID и версии одного поля.
const tables = {
  entry: dictionary.entries, meaning: dictionary.meanings, topic: dictionary.topics,
  voice: dictionary.entries.flatMap(e => e.voices),
  translation: dictionary.meanings.flatMap(m => m.translations),
  example: dictionary.examples, training: training.items, option: training.options,
  group: original.groups, scene: original.scenes, address: original.addresses,
  person: original.people, quest: original.quests,
  node: original.quests.flatMap(q => q.dialog?.nodes ?? []),
  avatar: town.art.portrait.map(id => ({id})), layer: town.art.person.map(id => ({id})),
  photo: town.album(original), background: []
};
tables.answer = tables.node.flatMap(n => n.answers);
const base = new Map();
const keyOf = c => c.type + ':' + c.key;
for (const [type, rows] of Object.entries(tables)) {
  for (const row of rows) base.set(type + ':' + (row.id ?? row.meaningId), row);
}
const fieldPath = {translation:'ru',voice:'ipa say',training:'choices.2',answer:'to',
  node:'phrase.ru',photo:'sha256',background:'sha256'};
function field(db, change) {
  assert(fieldPath[change.type].split(' ').includes(change.field));
  const parts = change.field.split('.');
  const key = parts.pop();
  const obj = parts.reduce((value, part) => value[part], db.get(keyOf(change)));
  return {obj, key};
}
function write(db, c) {
  if (!c.field) {
    assert.equal(c.value.id, c.key);
    db.set(keyOf(c), structuredClone(c.value));
    if (c.type === 'quest') for (const node of db.get(keyOf(c)).dialog.nodes) db.set('node:' + node.id, node);
    return;
  }
  const {obj, key} = field(db, c);
  if (c.value === null) delete obj[key];
  else obj[key] = structuredClone(c.value);
}
function compare(db, p) {
  for (const dep of p.dependencies) assert(db.has(dep), 'Нет зависимости ' + dep);
  const seen = new Set();
  return p.changes.map(c => {
    const target = keyOf(c) + '/' + (c.field ?? '');
    assert(!seen.has(target), 'Повтор цели ' + target);
    seen.add(target);
    const row = db.get(keyOf(c));
    if (!c.field) return !row ? 'add' : same(row, c.value) ? 'same' : 'conflict';
    assert(row, 'Нет цели ' + target);
    const {obj, key} = field(db, c);
    if (same(obj[key] ?? null, c.value)) return 'same';
    if (!c.baseVersion) return 'unknown';
    assert.equal(c.baseVersion, revision(c.base));
    return same(obj[key] ?? null, c.base) ? 'update' : 'conflict';
  });
}
function apply(db, number, expected, skip = []) {
  const p = packages.get(number);
  const report = compare(db, p);
  assert.equal(report.join(' '), expected, p.title);
  const next = structuredClone(db), accepted = new Set();
  p.changes.forEach((c, i) => {
    if (report[i] === 'same') accepted.add(c.id);
    if (!['add','update'].includes(report[i]) || skip.includes(c.id)) return;
    for (const dep of c.requires ?? []) assert(accepted.has(dep), 'Нужно принять ' + dep);
    write(next, c);
    accepted.add(c.id);
  });
  for (const [file, bytes] of p.files) {
    const target = [...next.values()].find(v => v.path === file);
    if (target?.sha256 === sha(bytes)) next.set('file:' + file, bytes.toString('base64'));
  }
  return next;
}

const pear = apply(base, 1, 'add add add add');
const pearMeaning = pear.get('meaning:pear.noun.sense');
const noun = pear.get('entry:' + pearMeaning.entryId).groups.find(g => g.id === pearMeaning.groupId);
for (const id of ['one', 'many']) {
  const ex = pear.get('example:practice.pear.' + id);
  assert.equal(ex.meaningId, pearMeaning.id);
  assert(pearMeaning.formIds.includes(ex.formId));
  assert(ex.en.includes(noun.forms.find(f => f.id === ex.formId).en));
}
assert.deepEqual(apply(pear, 1, 'same same same same'), pear);
assert.throws(() => apply(base, 1, 'add add add add', ['sense']), /Нужно принять sense/);
assert(!base.has('entry:pear'));
assert.throws(() => compare(base, packages.get(14)), /Повтор цели entry:pear/);

const translated = apply(base, 2, 'update');
assert.equal(translated.get('translation:ground-cinnamon.powder').ru, 'порошок корицы');
assert.equal(translated.get('translation:ground-cinnamon.ru').ru, 'молотая корица');
assert.deepEqual(apply(translated, 2, 'same'), translated);
assert.deepEqual(apply(base, 13, 'unknown'), base);
function manual(db, edits = require('./inputs/author.json')) {
  const result = structuredClone(db);
  for (const edit of edits.changes) write(result, edit);
  return result;
}
const author = manual(base);
const mixed = apply(author, 3, 'add update conflict', ['tts']);
const branch = mixed.get('meaning:stick.branch');
assert.equal(branch.entryId, 'stick');
assert.equal(branch.translations[0].ru, 'палка');
assert(![...mixed.values()].some(e => e.meaningId === branch.id)); // Рекомендация добавить пример.
mixed.delete('meaning:stick.branch');
assert.deepEqual(mixed, author, 'Изменились ручной перевод или озвучка');

// Локальная ошибка упражнения и предупреждение имеют разный срок жизни.
function cinnamonIssues(db) {
  const issues = [], item = db.get('training:cinnamon.sense');
  assert.deepEqual(item.cards, ['en-ru','ru-en','audio-ru']);
  for (const n of [2,3]) {
    const ids = item.choices[n].filter(id => db.has('option:' + id));
    if (new Set(ids).size < 3) issues.push('error:choices.' + n);
  }
  if (!db.get('voice:cinnamon.us').ipa) issues.push('warning:voice.cinnamon.us.ipa');
  return issues;
}
const gaps = apply(base, 4, 'update update');
const history = cinnamonIssues(gaps);
const choices = apply(gaps, 5, 'update');
const request = require('./inputs/for-ai.json');
const [issue] = request.issues;
assert.equal(request.scope, 'active');
assert.equal(request.issues.length, 1);
assert.deepEqual(cinnamonIssues(choices), [issue.level + ':' + issue.id]);
assert.equal(issue.state, 'active');
assert.deepEqual(issue.context.entry, choices.get('entry:cinnamon'));
assert.deepEqual(issue.context.meaning, choices.get('meaning:cinnamon.sense'));
assert.deepEqual(issue.context.phraseText, choices.get('answer:' + issue.context.answer).phrase);
function checkReply(request, number) {
  const [issue] = request.issues, reply = packages.get(number);
  const schema = request.responseSchema.properties;
  assert.equal(issue.context.locale, 'en-US');
  assert.equal(issue.context.phraseEntry.en, 'ground cinnamon');
  assert.equal(issue.context.story.id, 3);
  assert.deepEqual(reply.dependencies, schema.dependencies.const);
  assert.equal(reply.changes.length, 1);
  const response = reply.changes[0], fields = schema.changes.items.properties;
  for (const [key, value] of Object.entries(issue.target)) {
    assert.equal(response[key], value);
    assert.equal(fields[key].const, value);
  }
  assert.match(response.value, new RegExp(fields.value.pattern));
}
checkReply(request, 6);
const repaired = apply(choices, 6, 'update');
const manualIPA = manual(choices, require('./inputs/author-ipa.json'));
assert.deepEqual(apply(manualIPA, 6, 'conflict'), manualIPA);
assert.deepEqual(cinnamonIssues(repaired), []);
assert.deepEqual(repaired, base);
assert.deepEqual(history, ['error:choices.2','warning:voice.cinnamon.us.ipa']);
assert.deepEqual(cinnamonIssues(apply(repaired, 4, 'update update')), history);

// D273. Замечание относится к прилагательному, но голос общий с существительным.
const edits = require('./inputs/ground.json');
const groundRequest = require('./inputs/ground-for-ai.json');
const context = groundRequest.issues[0].context;
const before = manual(base, edits.beforeExport);
assert.deepEqual(context.entry, before.get('entry:ground'));
assert.deepEqual(context.meaning, before.get('meaning:ground.sense'));
assert.deepEqual(context.sharedWith, before.get('meaning:ground.earth'));
assert.equal(context.meaning.voiceId, context.sharedWith.voiceId);
assert.deepEqual(context.phraseText, before.get('node:137').phrase);
checkReply(groundRequest, 16);
assert.deepEqual(apply(before, 16, 'update'), base);
const after = manual(before, edits.afterExport);
assert.deepEqual(apply(after, 16, 'conflict'), after);

const broken = apply(base, 7, 'update');
assert(!broken.get('quest:42').dialog.nodes.some(n => n.id === broken.get('answer:56').to));
const invalid = structuredClone(original);
invalid.quests = invalid.quests.map(q => q.id === 42 ? broken.get('quest:42') : q);
assert.throws(() => town.validate(invalid, original), /переход|реплик|шаг|ветк|ответ|диалог/i);

const missing = db => [...db.values()].filter(v => v.path && !db.has('file:' + v.path)).map(v => v.path);
function asset(db, key) {
  const row = db.get(key);
  const bytes = Buffer.from(db.get('file:' + row.path), 'base64');
  assert.equal(sha(bytes), row.sha256);
  return bytes;
}
function preview(db, incomplete = false) {
  const project = structuredClone(original);
  for (const [type, table] of Object.entries({group:'groups',address:'addresses',scene:'scenes',person:'people',quest:'quests'})) {
    project[table].push(structuredClone(db.get(type + ':9001')));
    project.next[table] = 9002;
  }
  project.next.nodes = 9004;
  project.next.commands = 9002;
  const quest = project.quests.at(-1), node = quest.dialog.nodes[0];
  const ex = db.get('example:test.girl.photo');
  assert.deepEqual(ex.source, {kind:'quest', id:quest.id, node:node.id});
  assert(db.get('meaning:' + ex.meaningId).formIds.includes(ex.formId));
  assert(node.phrase.en.includes(ex.en) && node.phrase.ru.includes(ex.ru));
  assert.equal(node.photo, 'test.girl');
  const picture = db.get('photo:' + node.photo);
  if (incomplete) {
    // Только для прохождения доступного текста без JPEG в текущей модели.
    delete node.photo;
  } else {
    assert.deepEqual(missing(db), []);
    const png = asset(db, 'background:' + quest.scene);
    assert(png.equals(fs.readFileSync(path.join(artDir,'cafe-window/background.png'))));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [972,706]);
    const photo = asset(db, 'photo:' + node.photo);
    assert.equal(photo.readUInt16BE(), 0xffd8);
    project.album = [...town.album(project), {id:picture.id, name:picture.name,
      data:'data:image/jpeg;base64,' + photo.toString('base64')}];
  }
  town.validate(project, original);
  const game = create(project);
  assert(game.move(0) && game.move(quest.scene));
  assert.equal(game.topics(quest.person)[0].id, quest.id);
  assert(game.begin('quests', quest.id));
  for (const id of [9001,9002,9003]) {
    assert.equal(game.current('quests', quest.id).id, id);
    assert(game.advance('quests', quest.id));
  }
  assert.equal(game.stage(quest.id), 'done');
}
const additions = 'add add add add add add add add';
const full = apply(base, 8, additions);
preview(full);
const draft = apply(base, 9, additions);
assert.deepEqual(missing(draft), ['assets/window.png','assets/girl.jpg']);
preview(draft, true);
const pending = apply(manual(draft), 15, 'update conflict');
assert.deepEqual(missing(pending), ['assets/girl.jpg']);
assert.deepEqual(pending.get('translation:ground-cinnamon.powder'), author.get('translation:ground-cinnamon.powder'));
assert.deepEqual(apply(pending, 15, 'same conflict'), pending);
assert.throws(() => compare(base, packages.get(10)), /Нет зависимости group:9001/);
const restored = apply(draft, 10, 'update update');
assert.deepEqual(restored, full);
preview(restored);
assert.deepEqual(apply(restored, 10, 'same same'), restored);
const revised = apply(restored, 11, 'update update');
assert.notEqual(revised.get('node:9001').phrase.ru, full.get('node:9001').phrase.ru);
assert.notEqual(revised.get('photo:test.girl').sha256, full.get('photo:test.girl').sha256);
preview(revised);
const album = apply(base, 12, 'add');
assert.equal(asset(album, 'photo:test.lamps').readUInt16BE(), 0xffd8);
for (const [key, row] of base) assert.deepEqual(album.get(key), row);
assert.deepEqual(original, readTown());
console.log('Проверены 16 пакетов импорта, 6 ZIP, конфликты, исправления и прохождение тестовой истории.');
