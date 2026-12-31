const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const {learningData}=require('./learning-data');
const A=require('../apps/editor/author-model');
const E=require('../apps/game/town-engine');
const {inspect}=require('../apps/editor/town-story-check');
const cup=()=>structuredClone(require('../tests/routes/cup-town.json'));
const critical=p=>inspect(p).filter(i=>i.level==='critical');
const one=(p,code)=>assert.deepEqual(critical(p).map(i=>i.code),[code]);

// В городе есть повторная попытка после неверного выбора книги.
const town=readTown(),before=structuredClone(town);
assert.deepEqual(critical(town),[]);
assert.deepEqual(town,before);
{
  // СМС из аудита. Наличие перехода у реплики не заменяет выбор ответа.
  const p=structuredClone(town),node=M.byId(p.sms,4).dialog.nodes[0];
  node.answers[0].when={any:[]};
  const game=E.createSceneTest(p,1,null,{finished:[36]});
  assert(game.begin('sms',4));
  assert.deepEqual(game.answers(game.current('sms',4)),[]);
  assert.equal(game.advance('sms',4),false);
  one(p,'noAnswer');
  const state=A.initial(learningData(),p);
  const issue=A.inspect(state).find(i=>i.field==='story.noAnswer.node-117');
  assert.equal(issue.level,'critical');
  assert.equal(issue.cardType,'sms');
  assert.equal(issue.key,4);
  assert.match(issue.message,/№48/);
}
{
  const p=cup(),q=p.quests[0],[start,yes,no]=q.dialog.nodes;
  start.to=yes.id;
  for(const a of start.answers)a.when={quest:88,stage:'done'};
  one(p,'noAnswer'); // нужный факт выдаёт только первый из этих ответов
  p.sms[0].when={all:[]};
  for(const a of start.answers)a.when={sms:p.sms[0].id,stage:'read'};
  assert.deepEqual(critical(p),[]);
  assert(inspect(p).some(i=>i.code==='waitAnswer' && i.level==='warning'));
  start.answers[1].fallback=true;
  start.answers[1].when={all:[]};
  assert.deepEqual(inspect(p),[]);
  const game=E.createSceneTest(p,2);
  assert(game.begin('quests',q.id));
  assert.deepEqual(game.answers(game.current('quests',q.id)).map(a=>a.id),[147]);
  start.answers[0].when={quest:q.id,stage:'done'};
  start.answers[1].when={any:[]};
  one(p,'noAnswer');
  q.dialog.alternateStart={when:{all:[]},node:no.id};
  assert(critical(p).length===0);
  assert(inspect(p).some(i=>i.code==='orphan' && i.part==='node-452'));
}
{
  const p=cup(),q=p.quests[0],[start,yes,no]=q.dialog.nodes;
  yes.commands=[];yes.to=start.id;
  assert.deepEqual(inspect(p),[]); // можно выйти через вторую ветку
  no.to=yes.id;
  assert.deepEqual(inspect(p),[]); // немедленная команда завершает задание
  q.dialog.onExit='restart';
  one(p,'dialogCycle'); // отложенная команда ждёт выхода
  assert.match(critical(p)[0].message,/№452 → №454 → №452/);
  no.to=0;
  start.answers[1].fallback=true;
  one(p,'dialogCycle'); // постоянный обычный ответ скрывает запасной
  start.answers[0].when={quest:88,stage:'new'};
  assert.deepEqual(inspect(p),[]);
}
{
  const p=cup(),a=p.quests[0],b=M.duplicate(p,'quests',a);
  a.mode=b.mode='auto';
  a.when={quest:b.id,stage:'active'};b.when={quest:a.id,stage:'active'};
  one(p,'dependency');
  assert.match(critical(p)[0].message,/№87.*№89.*№87/);
  a.when={any:[a.when,{all:[]}]};
  assert.deepEqual(inspect(p),[]);
  a.when=b.when={all:[]};
  a.pause={quest:b.id,stage:'active'};b.pause={quest:a.id,stage:'active'};
  assert.throws(()=>E.create(p),error=>error.stages.repeated && error.stages.ids.join()==='87,89');
  one(p,'pauseCycle');
  const first=inspect(p);
  p.quests.reverse();
  assert.deepEqual(inspect(p),first);
  a.mode=b.mode='click';
  assert(inspect(p).some(i=>i.code==='pauseCycle' && i.level==='warning'));
  assert.deepEqual(critical(p),[]);
  a.pause={all:[a.pause,{any:[]}]};
  assert.deepEqual(inspect(p),[]);
}
{
  const p=structuredClone(town),ex=M.byId(p.scenes,9).exercises[0];
  const gate=ex.when;
  ex.visibleWhen={quest:ex.quest,stage:'done'};
  one(p,'gate');
  assert.equal(critical(p)[0].part,'exercise/'+ex.id);
  delete ex.visibleWhen;
  const result=M.byId(p.groups,3).results[0];
  result.source=ex.quest;
  ex.when={result:result.id};
  one(p,'gate');
  assert(critical(p)[0].message.includes(result.name));
  ex.when={any:[ex.when,gate]};
  assert.deepEqual(critical(p),[]);
}
{
  const p=cup(),q=p.quests[0];
  q.dialogWhen={quest:q.id,stage:'done'};
  one(p,'gate');
  delete q.dialogWhen;
  q.when={quest:q.id,stage:'done'};
  one(p,'gate');
}
console.log('Проверены тупики диалогов, условия запуска, циклы стадий и повтор мини-игры.');
