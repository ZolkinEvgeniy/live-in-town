const fs = require('node:fs');
const path = require('node:path');
const {root, revision, readTown} = require('./project');

// Одни и те же материалы на локальном сервере и в автономной сборке.
function learningData() {
  const read = file => JSON.parse(fs.readFileSync(path.join(root, 'content', file + '.json'), 'utf8'));
  const data = {
    exercises:read('training/exercises'), dictionary:read('dictionary/nina'), training:read('training/nina')
  };
  const {sources,sourceId}=require('../apps/editor/author-model');
  const ids=new Set(data.dictionary.examples.filter(e=>e.source).map(e=>sourceId(e.source)));
  // Только текст источника. Сюжетные команды в учебный модуль не передаются.
  const lines=sources(readTown());
  for(const line of lines)if(line.rehearsal)ids.add(sourceId({...line.source,answer:undefined}));
  data.lines=lines.filter(l=>l.group===data.training.storyGroupId || ids.has(l.id) || l.rehearsal);
  return {...data, version:revision(data)};
}
const learningBundle = () => 'const townLearningData = ' + JSON.stringify(learningData()) + ';\n';
module.exports = {learningData,learningBundle};
