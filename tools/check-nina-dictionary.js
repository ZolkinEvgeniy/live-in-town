// Словарь истории проверяем отдельно от профиля игрока и тестовых сохранений.
const assert = require('node:assert/strict');
const town = require('../content/town.json');
const data = require('../content/dictionary/nina.json');
const {sources,sourceId}=require('../apps/editor/author-model');

function index(items) {
  const map = new Map();
  for (const item of items) {
    assert.match(item.id, /^[a-z][a-zA-Z0-9._-]*$/);
    assert(!map.has(item.id), 'Повтор ID ' + item.id);
    map.set(item.id, item);
  }
  return map;
}

function lookup(map, id, context) {
  assert(map.has(id), context + ' — нет ссылки ' + id);
  return map.get(id);
}

// Номер относится к точному фрагменту, включая регистр, а не к номеру слова.
function checkSpan(text, span, occurrence, id) {
  assert(span && text, 'Пустой фрагмент ' + id);
  const count = text.split(span).length - 1;
  const n = occurrence ?? 1;
  assert(Number.isInteger(n) && n > 0 && n <= count, id + ' — не найдено «' + span + '» № ' + n);
  assert(count < 2 || occurrence, id + ' — нужно уточнить вхождение «' + span + '»');
}

const lines=new Map(sources(town).map(l=>[l.id,l]));
const nina=[...lines.values()].filter(l=>l.group===3 && l.source.kind==='quest');
assert(nina.length>0);
assert.equal(data.locale, 'en-US');
assert.equal(data.version, 1);
const topics = index(data.topics);
const entries = index(data.entries);
const meanings = index(data.meanings);
const examples = index(data.examples);
const groups = index(data.entries.flatMap(e => e.groups));
const forms = index([...groups.values()].flatMap(g => g.forms));
index(data.entries.flatMap(e => e.voices));
index(data.meanings.flatMap(m => m.translations));
for (const topic of topics.values()) {
  if (topic.parentId) lookup(topics, topic.parentId, topic.id);
}

function resolve(ref, id) {
  const meaning = lookup(meanings, ref.meaningId, id);
  if (ref.formId) assert(meaning.formIds.includes(ref.formId), id + ' — недопустимая форма ' + ref.formId);
  return meaning;
}

for (const entry of entries.values()) {
  const voices = index(entry.voices);
  for (const group of entry.groups) {
    for (const form of group.forms) {
      if (form.voiceId) lookup(voices, form.voiceId, form.id);
    }
  }
  for (const slot of index(entry.slots ?? []).values()) {
    assert(entry.en.includes('{' + slot.id + '}'), entry.id);
    for (const id of slot.meaningIds ?? []) lookup(meanings, id, entry.id);
    for (const id of slot.topicIds ?? []) lookup(topics, id, entry.id);
  }
}

for (const m of meanings.values()) {
  const entry = lookup(entries, m.entryId, m.id);
  const group = lookup(index(entry.groups), m.groupId, m.id);
  if (m.voiceId) lookup(index(entry.voices), m.voiceId, m.id);
  for (const id of m.formIds) lookup(index(group.forms), id, m.id);
  for (const id of m.topicIds) lookup(topics, id, m.id);
  assert.equal(m.translations.filter(t => t.primary).length, 1, m.id);
  for (const part of m.parts ?? []) {
    resolve(part, m.id);
    checkSpan(entry.en, part.en, part.occurrence, m.id);
  }
}

function fill(text, bindings, lang) {
  return text.replace(/\{([^}]+)\}/g, (_, key) => bindings[key][lang]);
}

const bySource = new Map();
for (const ex of examples.values()) {
  const m = resolve(ex, ex.id);
  const entry = entries.get(m.entryId);
  if (ex.source) {
    const key = sourceId(ex.source);
    const phrase = lookup(lines, key, ex.id);
    checkSpan(phrase.en, ex.en, ex.occurrence, ex.id);
    if (ex.ru) checkSpan(phrase.ru, ex.ru, ex.ruOccurrence, ex.id);
    if (!bySource.has(key)) bySource.set(key, new Set());
    bySource.get(key).add(m.id);
    const expected = ex.formId ? forms.get(ex.formId).en : entry.en;
    if (entry.kind !== 'pattern') assert.equal(ex.en.toLowerCase(), expected.toLowerCase(), ex.id);
  } else {
    assert(ex.en && ex.ru, ex.id);
  }
  if (entry.kind !== 'pattern') continue;
  assert.deepEqual(Object.keys(ex.bindings).sort(), entry.slots.map(s => s.id).sort(), ex.id);
  for (const slot of entry.slots) {
    const b = ex.bindings[slot.id];
    const target = resolve(b, ex.id);
    if (slot.meaningIds?.length) assert(slot.meaningIds.includes(target.id), ex.id);
    if (slot.topicIds?.length) {
      assert(target.topicIds.some(t => slot.topicIds.includes(t) || slot.topicIds.includes(topics.get(t).parentId)), ex.id);
    }
    const features = new Set([...(target.grammar ?? []), ...(forms.get(b.formId)?.features ?? [])]);
    if (slot.allowedFeatures?.length) assert(slot.allowedFeatures.some(set => set.every(f => features.has(f))), ex.id);
  }
  assert.equal(fill(entry.en, ex.bindings, 'en'), ex.en, ex.id);
  assert(m.translations.some(t => fill(t.ru, ex.bindings, 'ru') === ex.ru), ex.id);
}
for (const {id} of nina) assert(bySource.has(id), 'Нет разметки Нины для ' + id);
assert(bySource.get('quest/42/137').has('cinnamon-sticks.sense'));
assert(!bySource.get('quest/42/137').has('ground.earth'));
assert(bySource.get('quest/42/138/60').has('green-apples.sense'));
assert(bySource.get('quest/42/142').has('black-tea.sense'));
assert(!bySource.get('quest/42/141').has('black-tea.sense'));
console.log('Проверены источники словаря и разметка «Яблок для Нины». Записей ' + entries.size + ', значений ' + meanings.size + ', реплик и ответов Нины ' + nina.length + '.');
