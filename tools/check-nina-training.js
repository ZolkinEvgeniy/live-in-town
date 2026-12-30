// Проверка учебного материала. Встречи игрока и результаты в этот файл не входят.
const assert = require('node:assert/strict');
const dictionary = require('../content/dictionary/nina.json');
const training = require('../content/training/nina.json');
const town = require('../content/town.json');

function index(rows, field = 'id') {
  const map = new Map();
  for (const row of rows) {
    const key = row[field];
    assert(key && !map.has(key), 'Пустой или повторный ' + field + ' ' + key);
    map.set(key, row);
  }
  return map;
}
const clean = s => s.trim().toLowerCase().replaceAll('ё', 'е').replaceAll('’', "'")
  .replace(/\s+/gu, ' ').replace(/[.!?…]+$/u, '');
const entries = index(dictionary.entries);
const meanings = index(dictionary.meanings);
const examples = index(dictionary.examples);
const items = index(training.items, 'meaningId');
const options = index(training.options);
const pairs = index(training.pairs, 'meaningId');
const boards = index(training.boards);
const excluded = index(training.ineligible, 'meaningId');
const used = new Set();
const info = new Map();
assert.equal(training.version, 1);
assert.equal(training.dictionaryId, 'nina');
assert.equal(training.storyGroupId, 3);
assert.equal(training.locale, dictionary.locale);
assert.equal(items.size + excluded.size, meanings.size);
for (const m of meanings.values()) {
  const id = m.id;
  const entry = entries.get(m.entryId);
  const group = entry.groups.find(g => g.id === m.groupId);
  const primary = m.translations.find(t => t.primary);
  const sources = dictionary.examples.filter(x => x.meaningId === id && x.source && x.practice !== false);
  const reason = !sources.length ? 'noStoryExample' : !primary.practice ? 'primaryNotForPractice' : null;
  if (reason) {
    assert.equal(excluded.get(id)?.reason, reason, id);
    assert(!items.has(id), id);
    continue;
  }
  const item = items.get(id);
  assert(item && !excluded.has(id), id);
  assert.deepEqual([...item.exampleIds].sort(), sources.map(x => x.id).sort(), id);
  assert(item.cards.includes('en-ru') && item.cards.includes('ru-en'), id);
  assert(!m.disabled?.includes('1'), id);
  const form = group.forms.find(f => f.id === item.formId);
  if (item.formId) assert(form && m.formIds.includes(form.id), id);
  const voice = entry.voices.find(v => v.id === (form?.voiceId || m.voiceId));
  assert.equal(!!item.useFilledExample, entry.kind === 'pattern', id);
  if (!item.useFilledExample) assert(voice?.ipa, 'Нет транскрипции ' + id);
  const ts = index(m.translations);
  assert.equal(item.translationIds[0], primary.id, id);
  assert.equal(new Set(item.translationIds).size, item.translationIds.length, id);
  for (const tid of item.translationIds) assert(ts.get(tid)?.practice, tid);
  const en = new Set([entry.en, form?.en, ...(m.spellings || []), ...(item.excludeEn || []),
    ...group.forms.flatMap(f => [f.en, ...(f.alternatives || [])])].filter(Boolean).map(clean));
  const ru = new Set(m.translations.map(t => clean(t.ru)));
  if (item.useFilledExample) {
    for (const ex of sources) {
      assert(ex.bindings && ex.ru && !/[{}]/.test(ex.en + ex.ru), ex.id);
      en.add(clean(ex.en));
      ru.add(clean(ex.ru));
    }
  }
  info.set(id, {en, ru, role:group.role, entry, ts});
}

for (const [id, item] of items) {
  if (!item.choices) {
    assert(item.cardsOnlyReason, id);
    continue;
  }
  const target = info.get(id);
  for (const direction of ['2', '3']) {
    assert(!meanings.get(id).disabled?.includes(direction), id);
    const wrong = item.choices[direction];
    assert.equal(wrong.length, 3, id);
    const seenEn = new Set(target.en), seenRu = new Set(target.ru);
    for (const key of wrong) {
      const option = options.get(key);
      assert(option, 'Нет варианта ' + key);
      used.add(key);
      let {en, ru, role} = option;
      if (option.meaningId) {
        const other = info.get(option.meaningId);
        assert(other && option.meaningId !== id && other.entry.kind !== 'pattern', key);
        assert(other.ts.get(option.translationId)?.practice, key);
        en = other.entry.en;
        ru = other.ts.get(option.translationId).ru;
        role = other.role;
        assert(!dictionary.synonyms.some(s => s.confirmed && s.ends.includes(id) &&
          s.ends.includes(option.meaningId)), id + ' — синоним ' + key);
      }
      assert.equal(role, target.role, id + ' — грамматическая роль ' + key);
      assert(en?.trim() && ru?.trim() && !/[{}]/.test(en + ru), key);
      assert(!seenEn.has(clean(en)) && !seenRu.has(clean(ru)), id + ' — совпадение ' + key);
      seenEn.add(clean(en));
      seenRu.add(clean(ru));
    }
  }
}
assert.equal(used.size, options.size, 'Есть неиспользуемые варианты');

const placed = new Set();
for (const board of boards.values()) {
  const ids = board.meaningIds;
  assert.equal(ids.length, 5, board.id);
  assert.equal(new Set(ids).size, 5, board.id);
  for (const id of ids) {
    placed.add(id);
    const pair = pairs.get(id), item = items.get(id), target = info.get(id);
    assert(pair && item?.choices && !item.useFilledExample, board.id + ' — ' + id);
    assert(!meanings.get(id).disabled?.some(x => ['4a', '4b'].includes(x)), id);
    assert(pair.translationIds.includes(item.translationIds[0]), id);
    for (const tid of pair.translationIds) {
      assert(item.translationIds.includes(tid), tid);
      const ru = clean(target.ts.get(tid).ru);
      for (const otherId of ids) {
        const other = info.get(otherId);
        assert.equal(other.ru.has(ru), otherId === id, board.id + ' — ' + ru);
        assert.equal(other.en.has(clean(target.entry.en)), otherId === id, board.id + ' — ' + id);
      }
    }
  }
}
assert.equal(placed.size, pairs.size);

// Доступность проверяем по фактическим источникам, а не по всей истории.
function available(seen, boardId) {
  return boards.get(boardId).meaningIds.every(id => items.get(id).exampleIds.some(key => {
    const s = examples.get(key).source;
    return s?.kind==='quest' && seen.has([s.id, s.node, s.answer].filter(Boolean).join('/'));
  }));
}
const basic = new Set(['12/46', '12/48', '13/76', '13/132']);
assert(available(basic, 'nina.recipe'));
assert(!available(basic, 'nina.reading'));
const choices = new Set(['12/52', '13/76', '42/136/56', '42/137']);
assert(!available(choices, 'nina.reading'));
choices.add('42/138/60');
assert(available(choices, 'nina.reading'));
assert(!available(choices, 'nina.tea'));
assert(available(new Set(['42/142','13/77','12/46','42/137']), 'nina.tea'));
assert(!available(new Set(['42/141','13/77','12/46','42/137']), 'nina.tea'));

// Консервативная проверка веток. Считаем только выбранные ответы Алекса.
// Проверяем совместимость реплик внутри диалогов, без симуляции состояния квестов.
function walk(seen, questId, answers = []) {
  const {dialog} = town.quests.find(q => q.id === questId);
  let next = dialog.start, step = 0;
  const visited = new Set();
  while (next) {
    const state = next + '/' + step;
    assert(!visited.has(state), 'Цикл в маршруте ' + questId + '/' + state);
    visited.add(state);
    const node = dialog.nodes.find(n => n.id === next);
    const key = questId + '/' + node.id;
    seen.add(key);
    if (node.answers.length) {
      const answer = node.answers.find(a => a.id === answers[step]);
      assert(answer, 'Проверьте маршрут ' + key);
      seen.add(key + '/' + answer.id);
      step++;
      next = answer.to;
    } else {
      next = node.to;
    }
  }
  assert.equal(step, answers.length);
}
const remaining = new Set(boards.keys());
for (const start of [27, 28, 29]) {
  for (const study of [24, 25, 26]) {
    for (const library of [21, 22, 23]) {
      const early = new Set();
      walk(early, 11);
      walk(early, 12, [start, study, library, 20]);
      walk(early, 15, [17]);
      walk(early, 16);
      walk(early, 17);
      for (const hobby of [32, 33, 34]) {
        const recipe = new Set(early);
        walk(recipe, 13, [36, 37, 35, hobby, 55]);
        walk(recipe, 41);
        for (const order of [[58], [60, 59], [62, 61], [64, 63]]) {
          const route = new Set(recipe);
          walk(route, 42, [56, 57, ...order]);
          walk(route, 43);
          for (const id of remaining) if (available(route, id)) remaining.delete(id);
        }
      }
    }
  }
}
assert.deepEqual([...remaining], [], 'Пятёрки без общего маршрута по диалогам');
console.log('Проверены материалы «Яблоки для Нины». Карточек ' + items.size +
  ', заданий на каждое направление ' + training.items.filter(i => i.choices).length +
  ', полей для каждого вида пар ' + boards.size + '.');
