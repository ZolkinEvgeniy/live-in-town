// В браузер передаём только лексические данные. Сцены, упражнения и профили не нужны.
const fs = require('node:fs');
const path = require('node:path');

function referenceData(dictionary) {
  const entries = new Map(), topics = new Map(), meanings = [], projectIds = [];
  for (const file of ['dictionary/nina.json', 'reference/en-us.json']) {
    const pack = dictionary && file.startsWith('dictionary/') ? structuredClone(dictionary) :
      JSON.parse(fs.readFileSync(path.join(__dirname, '../content', file), 'utf8'));
    if (pack.version !== 1 || pack.locale !== 'en-US') throw Error('Несовместимый словарь ' + file);
    for (const topic of pack.topics) {
      const old = topics.get(topic.id);
      if (old) continue; // Переименованная автором тема сохраняет свой ID.
      topics.set(topic.id, topic);
    }
    for (const e of pack.entries) {
      if (e.kind === 'pattern') continue;
      const existing = entries.get(e.id);
      if (!existing) entries.set(e.id, e);
      else {
        // Проект может содержать уже подтверждённую запись справочника.
        if (existing.kind !== e.kind) continue;
        const groups=e.groups.filter(g=>!existing.groups.some(other=>other.id===g.id || other.role===g.role));
        if (!groups.length)continue;
        existing.groups.push(...groups);
        existing.voices.push(...e.voices.filter(v=>!existing.voices.some(x=>x.id===v.id)));
      }
    }
    for (const {parts, disabled, ...m} of pack.meanings) {
      if (!entries.get(m.entryId)?.groups.some(g=>g.id===m.groupId) || meanings.some(x=>x.id===m.id)) continue;
      meanings.push(m);
      if (file.startsWith('dictionary/')) projectIds.push(m.id);
    }
  }
  const extra = JSON.parse(fs.readFileSync(path.join(__dirname,'../content/reference/pronoun-forms.json'),'utf8'));
  for (const {meaningId,id,en,features,ipa} of extra) {
    const m = meanings.find(value=>value.id===meaningId);
    const e = entries.get(m.entryId);
    const group = e.groups.find(g=>g.id===m.groupId);
    if(group.forms.some(f=>f.id===id))continue;
    const voice = e.voices.find(v=>v.ipa===ipa) || {id:id+'.us',ipa};
    if (!e.voices.includes(voice)) e.voices.push(voice);
    group.forms.push({id,en,features,voiceId:voice.id});
    m.formIds.push(id);
  }
  return {version:1, locale:'en-US', entries:[...entries.values()], meanings, topics:[...topics.values()], projectIds};
}

function referenceBundle() {
  return 'const editorLexicon = ' + JSON.stringify(referenceData()) + ';\n';
}
module.exports = {referenceData, referenceBundle};
