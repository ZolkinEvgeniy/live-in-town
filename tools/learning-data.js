const fs = require('node:fs');
const path = require('node:path');
const {root, revision, readTown} = require('./project');

// Одни и те же материалы на локальном сервере и в автономной сборке.
function learningData() {
  const read = file => JSON.parse(fs.readFileSync(path.join(root, 'content', file + '.json'), 'utf8'));
  const data = {
    exercises:read('training/exercises'), dictionary:read('dictionary/nina'), training:read('training/nina')
  };
  const group = data.training.storyGroupId;
  // Только текст источника. Сюжетные команды в учебный модуль не передаются.
  data.lines = [];
  for (const q of readTown().quests.filter(q => q.group === group)) {
    for (const n of q.dialog?.nodes ?? []) {
      const id = ['quest',q.id,n.id].join('/');
      data.lines.push({id, group, speaker:n.speaker, ...n.phrase});
      for (const a of n.answers) data.lines.push({id:id+'/'+a.id, group, speaker:0, ...a.phrase});
    }
  }
  return {...data, version:revision(data)};
}
const learningBundle = () => 'const townLearningData = ' + JSON.stringify(learningData()) + ';\n';
module.exports = {learningData,learningBundle};
