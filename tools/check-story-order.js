const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {readTown,root,town:TownModel} = require('./project');

const source=fs.readFileSync(path.join(root,'apps/editor/town-story-order.js'),'utf8');
const order=vm.runInNewContext(source+'\nTownStoryOrder',{TownModel});
const project=readTown();
const {entries,links}=order.analyze(project,{});
const level=key=>entries.get(key).level;
const dependency=(from,to)=>links.find(link=>link.from===from&&link.to===to);

assert.ok(level('mail/1')<level('quests/1'));
assert.ok(level('scenes/9')<level('quests/13'));
assert.equal(dependency('quests/15','quests/16')?.optional,true);
assert.equal(level('quests/54'),level('quests/56'));
assert.equal(level('quests/56'),level('quests/58'));
for(const key of ['quests/54','quests/56','quests/58']){
  assert.ok(level('quests/52')<level(key)&&level(key)<level('quests/53'));
  assert.equal(dependency(key,'quests/53')?.optional,false);
}
for(const key of ['quests/38','quests/43'])assert.equal(dependency(key,'sms/5')?.optional,false);
assert.equal(dependency('sms/5','quests/67')?.optional,false);
assert.equal(dependency('quests/75','quests/86')?.optional,false);

const cyclical=structuredClone(project);
TownModel.byId(cyclical.quests,54).when={quest:56,stage:'done'};
TownModel.byId(cyclical.quests,56).when={quest:54,stage:'done'};
const blocked=order.analyze(cyclical,{}).entries;
for(const key of ['quests/54','quests/56','quests/53'])assert.equal(blocked.get(key).level,undefined);

console.log('Проверены порядок на графе сюжетов, обязательные и альтернативные связи и цикл без входа.');
