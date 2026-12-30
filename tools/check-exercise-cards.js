const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const O=require('../apps/editor/town-operations');
const L=require('../apps/editor/town-story-links');
const stories=require('../apps/editor/town-story-operations');
const A=require('../apps/editor/author-model');
const E=require('../apps/game/town-engine');

const original=readTown(),before=structuredClone(original);
const request={task:13,name:'Карты'};
const prepare=settings=>O.prepareExercise(original,{...request,...settings},1);
const rows=(p,id)=>L.exercises(p,M.byId(p.quests,id));
const games=(p,id)=>M.byId(p.scenes,id).exercises;
const proposal=prepare({});
assert.equal(proposal.scene,8);
assert.equal(proposal.ex.destination,8);
assert.equal(proposal.ex.person,5);
assert.deepEqual(proposal.ex.owner,{type:'quests',id:13});
assert.deepEqual(proposal.ex.when,{quest:13,stage:'active'});
assert.equal(proposal.fact.group,3);
assert(proposal.fact.hidden && proposal.createFact);
assert.equal(proposal.fact.id,original.next.quests);
assert.equal(proposal.ex.quest,proposal.fact.id);
assert.throws(()=>O.commitExercise(original,proposal,2),/Редакция/);
for(const invalid of [{name:' '},{task:14},{task:999},{person:999},{scene:999},
  {gate:'other'},{result:13},{result:3},{result:999}])assert.throws(()=>prepare(invalid));
assert.deepEqual(original,before);
assert.equal(rows(original,13).length,1);
assert.deepEqual(rows(original,13)[0].reasons,['Задание использует факт']);
assert(!rows(original,13)[0].own);
assert(rows(original,14)[0].blocks);
assert(rows(original,14)[0].dependencies.some(l=>l.from.id===16 && l.path==='when.all[1].quest'));

const shared=prepare({result:14,gate:'done'});
assert.deepEqual(shared.shared,[1]);
const alternative=O.commitExercise(original,shared,1);
assert.equal(alternative.next.quests,original.next.quests);
assert.equal(alternative.quests.length,original.quests.length);
assert.deepEqual(games(alternative,8).at(-1).when,{quest:13,stage:'done'});
M.validate(alternative,original);

const first=prepare({scene:9});
const one=O.commitExercise(original,first,1);
assert.throws(()=>O.commitExercise(one,first,1),/Редакция/);
const second=O.prepareExercise(one,{task:13,scene:9,name:'Справочник'},2);
const p=O.commitExercise(one,second,2);
assert.deepEqual(original,before);
const [books,a,b]=games(p,9);
assert.equal(books.id,1);
assert.notEqual(a.id,b.id);
assert.notEqual(a.quest,b.quest);
assert(!M.overlaps(a.area,b.area));
assert.deepEqual(rows(p,13).filter(row=>row.own && row.blocks).map(row=>row.ex.id),[a.id,b.id]);
const linked=rows(p,13).find(row=>row.ex.id===b.id);
assert.equal(linked.ex,b);
linked.ex.name='Справочник растений';
assert.equal(games(p,9)[2].name,'Справочник растений');
b.options[1].phrase.en='Lime';
b.options[1].phrase.ru='Лайм';
assert.equal(rows(p,13).find(row=>row.ex.id===b.id).ex.options[1].phrase.ru,'Лайм');
M.validate(p,original);

const saved=JSON.parse(JSON.stringify(p));
const preset=saved.testHistories.find(h=>h.id==='recipe-requested');
const g=E.createSceneTest(saved,1,null,preset);
const steps=()=>g.storyEntries().filter(e=>e.group===3 && e.type==='exercise').map(e=>e.id);
assert.deepEqual(steps(),[1,a.id,b.id]);
for(const ex of [a,b]){
  const view=g.storyView('exercise',ex.id);
  assert.equal(g.s.scene,9);
  assert(g.exercise.select(view,ex.options[1].id));
  assert.equal(g.exercise.confirm(view).id,ex.id);
  assert.equal(g.stage(ex.quest),'done');
  assert.equal(g.stage(13),'active');
  assert.equal(g.stage(14),'new');
  assert(!g.s.journal.some(j=>j.id===ex.quest));
  if(ex===a)assert.deepEqual(steps(),[1,b.id]);
}
assert.deepEqual(steps(),[1]);

const state=A.initial(require('./learning-data').learningData(),p);
const plan=stories.prepare(state,{id:3,action:'copy',name:'Другая встреча'},3);
assert.deepEqual(plan.blockers,[]);
const copy=plan.next.town,duplicates=games(copy,9).slice(3);
assert.equal(duplicates.length,3);
const task=copy.quests.find(q=>q.group===plan.destination && q.name===M.byId(p.quests,13).name);
for(const ex of duplicates.slice(1)){
  assert.deepEqual(ex.owner,{type:'quests',id:task.id});
  assert.equal(ex.when.quest,task.id);
  assert.equal(M.byId(copy.quests,ex.quest).group,plan.destination);
  assert(!M.byId(games(p,9),ex.id));
}
const full={...state,...plan.next};
const removal=()=>stories.prepare(full,{action:'remove',id:plan.destination},4);
assert.deepEqual(games(removal().next.town,9),games(p,9));
// Внешняя игра проверяет именованный результат копии. Отчёт ведёт к её точному ID.
const story=M.byId(copy.groups,plan.destination);
const result={id:M.take(copy,'results'),name:'Найден справочник',source:duplicates[2].quest};
story.results.push(result);
games(copy,9)[0].visibleWhen={result:result.id};
M.validate(copy);
assert(rows(copy,result.source).some(row=>row.ex.id===1 && !row.own));
const blocked=removal();
assert(!blocked.next);
assert(blocked.blockers.some(issue=>issue.from?.part==='exercise/1' && issue.path==='visibleWhen.result'));
console.log('Проверены создание двух мини-игр из задания, общая форма, запуск из истории, копия и внешние ссылки.');
