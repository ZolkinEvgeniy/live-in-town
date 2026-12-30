const assert = require('node:assert/strict');
const {readTown,town:TownModel} = require('./project');
const order=require('../apps/editor/town-story-order');
const project=readTown();
const {entries,links}=order.analyze(project,{});
const level=key=>entries.get(key).level;
const dependency=(from,to)=>links.find(link=>link.from===from&&link.to===to);

assert.ok(level('mail/1')<level('quests/1'));
assert.ok(level('exercise/1')<level('quests/13'));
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
assert.deepEqual(order.lostEntries(cyclical,structuredClone(cyclical)),[]);
const otherPath=structuredClone(project);
const target=TownModel.byId(otherPath.quests,76);
target.when={any:[target.when,{quest:75,stage:'done'}]};
otherPath.quests=otherPath.quests.filter(q=>q.id!==52);
// Одного другого условия задания мало, если сам участок ещё закрыт.
assert(order.lostEntries(project,otherPath).some(e=>e.type==='quests' && e.id===76));
TownModel.byId(otherPath.addresses,9).when.any.push({quest:75,stage:'done'});
const lost=order.lostEntries(project,otherPath);
assert(lost.some(e=>e.type==='quests' && e.id===53));
assert(!lost.some(e=>e.type==='quests' && e.id===76));
// Переход после мини-игры тоже открывает сцену, даже если туда нет двери.
const gateway=structuredClone(project);
const library=TownModel.byId(gateway.scenes,7);
library.doors=library.doors.filter(d=>d.to!==8);
assert(order.lostEntries(project,gateway).some(e=>e.type==='quests' && e.id===12));
const shelves=TownModel.byId(gateway.scenes,9);
shelves.exercises[0].destination=8;
shelves.exercises[0].when={all:[]};
assert(!order.lostEntries(project,gateway).some(e=>e.type==='quests' && e.id===12));

console.log('Проверены порядок на графе сюжетов, обязательные и альтернативные связи и цикл без входа.');
