const assert=require('node:assert/strict');
const {town:M}=require('./project');
const A=require('../apps/editor/author-model');
const C=require('../apps/editor/town-operations');
const O=require('../apps/editor/town-story-operations');
const E=require('../apps/game/town-engine');
const {live}=require('./author').workspace().load();
const initial=A.initial(live,live.town);
const original=structuredClone(initial);
const request=(id,action='copy')=>({id,action,name:'Вторая история'});
function run(state,options){
  const plan=O.prepare(state,options,1);
  assert.deepEqual(plan.blockers,[]);
  assert.throws(()=>O.commit(state,plan,2),/Редакция/);
  const next=O.commit(state,plan,1);
  M.validate(structuredClone(next.town),state.town);
  return {next,id:plan.destination};
}
function checkRemoval(state,copy,id){
  const {next}=run(copy,request(id,'remove'));
  // Все три набора данных восстанавливаются, но счётчики не возвращаются назад.
  assert.deepEqual(next.town.next,copy.town.next);
  assert.deepEqual({...next,town:{...next.town,next:state.town.next}},state);
}
for(const group of initial.town.groups){
  const {next,id}=run(initial,request(group.id));
  const p=next.town;
  assert.equal(M.storyScope(p,id).cards.length,M.storyScope(p,group.id).cards.length);
  assert(!require('../apps/editor/town-story-links').analyze(p).impact(id).outgoing.some(l=>l.to.group===group.id));
  const lines=new Set(A.sources(p).filter(l=>l.group===id).map(l=>l.id));
  const examples=next.dictionary.examples.slice(initial.dictionary.examples.length);
  assert(examples.every(e=>lines.has(A.sourceId(e.source))));
  assert.deepEqual(next.dictionary.entries,initial.dictionary.entries);
  if(group.id===3){
    assert(examples.length>0);
    const [original,copy]=M.byId(p.scenes,9).exercises;
    assert.equal(copy.owner.id,id);
    assert.notEqual(copy.quest,14);
    assert.notEqual(copy.id,original.id);
    assert(!copy.options.some(o=>M.byId(original.options,o.id)));
    assert(examples.some(e=>e.source.answer));
    assert(next.training.items.some(item=>item.exampleIds.some(i=>examples.some(e=>e.id===i))));
  }
  checkRemoval(initial,next,id);
}
assert(O.prepare(initial,request(3),1).notes.some(note=>note.includes('пересекается')));
const blocked=O.prepare(initial,request(7,'remove'),1);
assert(blocked.blockers.some(b=>b.path?.startsWith('markers[')));
assert.throws(()=>O.commit(initial,blocked,1),/зависимости/);
assert.deepEqual(initial,original);

// Контрольная история у стойки кафе. Штатные операции создают карточки,
// автор выбирает два ответа, отмечает знакомое слово и задаёт команды.
let sample=structuredClone(initial);
const p=sample.town,group=M.take(p,'groups');
p.groups.push({id:group,name:'Ещё чашку?'});
function add(kind,name,options={}){
  const plan=C.prepareCard(p,{kind,group,name,person:1,scene:2,...options},1);
  Object.assign(p,C.commitCard(p,plan,1).next);
  return p[plan.card.type].at(-1);
}
const q=add('quest','Предложение баристы',{gate:'always'});
const fact=add('fact','Гость согласился');
const sms=add('sms','Сообщение баристы',{scene:0,gate:'quest',after:q.id});
const letter=add('mail','Приглашение',{gate:'command',target:q.id});
const phrase=(en,ru)=>({...M.phrase(),en,ru});
const finish=target=>({id:M.take(p,'commands'),type:'finish',target});
const first=q.dialog.nodes[0];
first.phrase=phrase('Another cup?','Ещё чашку?');
for(const [en,ru,yes] of [['Yes, please.','Да, пожалуйста.',true],['No, thanks.','Нет, спасибо.',false]]){
  const last=C.node(p,1);
  last.phrase=yes?phrase('Here you are.','Вот, пожалуйста.'):phrase('All right.','Хорошо.');
  last.commands.push(finish(q.id));q.dialog.nodes.push(last);
  first.answers.push({id:M.take(p,'answers'),phrase:phrase(en,ru),to:last.id,when:M.empty(),fallback:false,
    commands:yes?[finish(fact.id)]:[]});
}
const result={id:M.take(p,'results'),name:'Ещё одна чашка',source:fact.id};
p.groups.at(-1).results=[result];
const alt=C.node(p,1);
alt.phrase=phrase('Enjoy your coffee!','Приятного кофепития!');
sms.dialog.nodes[0].phrase=phrase('See you soon!','До скорой встречи!');
sms.dialog.nodes.push(alt);sms.dialog.alternateStart={when:{result:result.id},node:alt.id};
const example={id:A.uid('example'),meaningId:'thanks.sense',formId:'thanks.base',en:'thanks',ru:'спасибо',
  source:{kind:'quest',id:q.id,node:first.id,answer:first.answers[1].id}};
sample.dictionary.examples.push(example);A.sync(sample);
const preset={id:'cup-test',owner:{type:'quests',id:q.id},name:'После кофе',finished:[fact.id],answered:[sms.id],acceptedMail:[letter.id]};
p.testHistories.push(preset);
function playBoth(state,id){
  const data=state.town;
  const [meeting,answer]=data.quests.filter(r=>r.group===id);
  const message=data.sms.find(r=>r.group===id);
  for(const yes of [true,false]){
    let game=E.createSceneTest(data,1);
    assert(game.enterStory('quests',meeting.id));
    const reply=game.answers(game.current('quests',meeting.id))[yes?0:1];
    assert(game.advance('quests',meeting.id,reply.id));
    assert.equal(game.stage(answer.id)==='done',yes);
    assert(!game.s.sms[message.id]);
    game=E.create(data,structuredClone(game.s));
    assert.equal(game.current('quests',meeting.id).phrase.en,yes?'Here you are.':'All right.');
    assert(game.advance('quests',meeting.id));
    assert.equal(game.stage(meeting.id),'done');
    assert(game.s.sms[message.id].delivered);
    assert(game.begin('sms',message.id));
    assert.equal(game.current('sms',message.id).phrase.en,yes?'Enjoy your coffee!':'See you soon!');
    assert(game.advance('sms',message.id));
    game=E.create(data,structuredClone(game.s));
    assert(!game.begin('sms',message.id));
    assert.deepEqual(game.s.log.map(c=>c.target),yes?[answer.id,meeting.id]:[meeting.id]);
    if(id!==group)assert.equal(game.stage(q.id),'new');
  }
}
playBoth(sample,group);
const {next:copy,id}=run(sample,request(group));
playBoth(copy,id);
// Ссылка материала или единственный контекст синонима требуют решения автора.
const annotated=structuredClone(copy),mark=annotated.dictionary.examples.at(-1);
annotated.dictionary.synonyms.push({ends:[mark.meaningId,'ground.sense'],directions:[{from:mark.meaningId,contextIds:[mark.id]}]});
annotated.dictionary.homophones.push({meaningId:mark.meaningId,answer:'thanks',exampleId:mark.id});
annotated.training.materials=[{meaningId:mark.meaningId,exerciseId:'6',settings:{exampleIds:[mark.id]}}];
const protectedRefs=O.prepare(annotated,request(id,'remove'),2).blockers;
for(const text of ['синонима','омофона','упражнения'])
  assert(protectedRefs.some(b=>b.message.includes(text) && b.meaning===mark.meaningId));
const copiedQuest=copy.town.quests.find(r=>r.group===id);
assert.equal(copy.town.mail.at(-1).target,copiedQuest.id);
assert.equal(copy.town.testHistories.at(-1).owner.id,copiedQuest.id);
assert.equal(copy.town.testHistories.at(-1).answered[0],copy.town.sms.at(-1).id);
const external=structuredClone(copy);
external.town.testHistories[0].finished=[copiedQuest.id];
assert(O.prepare(external,request(id,'remove'),2).blockers.some(b=>b.path==='finished[0]'));
const shared=structuredClone(copy);
shared.town.addresses[0].when={result:copy.town.groups.at(-1).results[0].id};
assert(O.prepare(shared,request(id,'remove'),2).blockers.some(b=>b.from?.type==='addresses' && b.path==='when.result'));
const dangling=structuredClone(copy);
dangling.town.quests.at(-1).when={quest:999999,stage:'done'};
assert(!O.prepare(dangling,{...request(id),name:'Третья история'},2).next);
copiedQuest.name='Изменённая копия';
assert.equal(M.byId(copy.town.quests,q.id).name,q.name);
checkRemoval(sample,copy,id);
console.log('Проверены копии семи историй, удаление, обе ветки нового разговора, возобновление, СМС и общий словарь.');
