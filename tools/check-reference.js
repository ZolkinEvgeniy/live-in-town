const assert = require('node:assert/strict');
const R = require('../apps/editor/reference');
const reference = require('./reference-data').referenceData();
const empty = R.empty();
const catalog = R.catalog(reference,empty);
const original = JSON.stringify(reference);
const ids = new Set();
const topics = new Set(reference.topics.map(t=>t.id));

function unique(obj) {
  assert.match(obj.id,/^[a-z][a-zA-Z0-9._-]*$/);
  assert(!ids.has(obj.id),'Повтор ID ' + obj.id);
  ids.add(obj.id);
}
for (const e of reference.entries) {
  unique(e);
  assert(e.en.trim() && e.groups.length,e.id);
  for (const v of e.voices) {
    unique(v);
    assert.match(v.ipa,/^\/.+\/$/,v.id);
    if ('say' in v) assert(v.say.trim(),v.id);
  }
  for (const g of e.groups) {
    unique(g);
    assert(R.roles[g.role],g.id);
    assert(reference.meanings.some(m=>m.groupId===g.id && m.entryId===e.id),g.id);
    for (const f of g.forms) {
      unique(f);
      assert(f.en.trim() && R.labels[f.features.join(' ')],f.id);
      assert(R.get(e.voices,f.voiceId),f.id);
    }
  }
}
for (const row of catalog.rows) {
  const {m,entry,group} = row;
  unique(m);
  assert(R.get(entry.voices,m.voiceId),m.id);
  assert.equal(m.translations.filter(t=>t.primary).length,1,m.id);
  for (const t of m.translations) {
    unique(t);
    assert(t.ru.trim(),t.id);
  }
  for (const topic of m.topicIds) assert(topics.has(topic),m.id);
  for (const id of m.formIds) assert(R.get(group.forms,id),id);
  const saved = R.confirmEntry(empty,R.draft(row,reference),reference.topics);
  assert.deepEqual(saved.meanings[0].formIds,m.formIds,m.id);
  assert.equal(saved.entries.length,1);
}
assert.equal(catalog.rows.length,reference.meanings.length);
const matched = (text,role) => catalog.search(text,role).filter(row=>row.score<=2);
const draft = (text,role) => R.draft(matched(text,role)[0],reference);
assert.equal(matched('  WENT  ')[0].entry.en,'go');
assert.equal(matched('children')[0].entry.en,'child');
assert.equal(matched('learnt')[0].entry.en,'learn');
assert.equal(matched('neighbour')[0].entry.en,'neighbor');
assert.equal(matched('colour')[0].entry.en,'color');
assert.equal(matched('more quickly')[0].entry.en,'quickly');
assert.equal(matched('gets up')[0].entry.en,'get up');
assert.equal(matched('her','pronoun')[0].entry.en,'she');
assert.equal(matched('books','noun')[0].entry.en,'book');
assert.equal(matched('books','verb')[0].entry.en,'book');
assert.equal(matched('books','adverb').length,0);
assert.equal(matched('goed').length,0);

const chicken = matched('chicken','noun');
const bird = R.draft(chicken.find(r=>r.m.grammar.includes('countable')),reference);
const meat = R.draft(chicken.find(r=>r.m.grammar.includes('uncountable')),reference);
assert.equal(R.autoForms(bird).length,2);
assert.equal(R.autoForms(meat).length,1);
// Одного совпадения заголовка недостаточно для переноса грамматики.
const fresh=R.manual('Chicken','noun');
const lookup=()=>catalog.matchMeaning(fresh.entry,fresh.group,fresh.m);
assert.equal(lookup(),undefined);
fresh.m.translations[0].ru='  КУРЯТИНА ';
assert.equal(lookup().m.id,meat.m.id);
R.setGrammar(fresh.group,fresh.m,lookup().m.grammar);
const [single,multiple]=fresh.group.forms;
assert.deepEqual(fresh.m.formIds,[single.id]);
fresh.m.translations[0].ru='курица';
assert.equal(lookup().m.id,bird.m.id);
R.setGrammar(fresh.group,fresh.m,lookup().m.grammar);
assert.deepEqual(fresh.m.formIds,[single.id,multiple.id]);
R.setGrammar(fresh.group,fresh.m,['plural']);
assert.deepEqual(fresh.m.formIds,[multiple.id]);
fresh.group.role='verb';
assert.equal(lookup(),undefined);
fresh.group.role='noun';
fresh.entry.kind='phrase';
assert.equal(lookup(),undefined);
fresh.entry.kind='word';
fresh.m.translations[0].ru='другой перевод';
assert.equal(lookup(),undefined);
const ambiguous=R.catalog(reference,empty);
ambiguous.rows.push({...bird,m:{...bird.m,id:'other.chicken'}});
assert.equal(ambiguous.matchMeaning(bird.entry,bird.group,bird.m),undefined);
const adjective=R.manual('new','adjective');
adjective.m.formIds.shift();
R.setGrammar(adjective.group,adjective.m,['nonGradable']);
assert.deepEqual(adjective.m.formIds,[]);
R.setGrammar(adjective.group,adjective.m,[]);
assert.deepEqual(adjective.m.formIds,adjective.defaults.slice(1));
for(const {group,m,origin} of catalog.rows)if(origin==='reference')for(const tag of m.grammar??[]){
  assert(R.grammarOptions[group.role]?.includes(tag) && R.grammarLabels[tag],m.id+' · '+tag);
}
assert.equal(matched('chickens').length,1);
bird.m.formIds.pop();
let saved = R.confirmEntry(empty,bird,reference.topics);
saved = R.confirmEntry(saved,meat,reference.topics);
assert.equal(saved.entries.length,1);
assert.equal(saved.entries[0].groups[0].forms.length,2);
const edited = R.catalog(reference,JSON.parse(JSON.stringify(saved)));
assert.equal(edited.search('chickens').length,0);
const restored = R.draft(edited.rows.find(r=>r.m.id===bird.m.id),reference);
assert.equal(R.autoForms(restored).length,2);
assert.equal(restored.m.formIds.length,1);

const read = draft('read','verb');
const readVoices = read.group.forms.filter(f=>f.en==='read').map(f=>R.get(read.entry.voices,f.voiceId));
assert.deepEqual(readVoices.map(v=>v.say),['reed','red','red']);
readVoices[1].say = 'red test';
assert.equal(readVoices[0].say,'reed');
assert.equal(draft('cinnamon').entry.voices[0].say,undefined);
assert.deepEqual(matched('bow').map(r=>R.get(r.entry.voices,r.m.voiceId).ipa).sort(),
  ['/baʊ/','/baʊ/','/boʊ/','/boʊ/'].sort());
assert.equal(R.americanVoice([{lang:'en-GB'}]),null);
assert.equal(R.americanVoice([{lang:'en-GB'},{lang:'en-US'}]).lang,'en-US');
const manual = R.manual('whisk','verb');
assert.deepEqual(manual.group.forms.map(f=>f.en),['whisk','','','','']);
assert.throws(()=>R.confirmEntry(empty,manual,reference.topics),/перевод/);
R.primary(manual.m).ru = 'взбивать';
assert.equal(R.confirmEntry(empty,manual,reference.topics).entries[0].groups[0].forms.length,1);
const matches = catalog.recognize('Yes. Ground cinnamon or cinnamon sticks?');
assert.deepEqual(matches.filter(x=>x.en==='cinnamon').map(x=>x.start),[12,24]);
assert(matches.some(x=>x.en==='Ground cinnamon'));
assert(matches.some(x=>x.en==='cinnamon sticks'));
assert(matches.some(x=>x.en==='sticks' && x.row.entry.en==='stick'));
assert(!catalog.recognize('stationery').some(x=>x.row.entry.en==='station'));
assert.equal(empty.entries.length,0);
assert.equal(JSON.stringify(reference),original);
console.log('Проверен справочник en-US. Записей ' + reference.entries.length +
  ', значений ' + reference.meanings.length + '. Проверены формы, произношения и подтверждение.');
