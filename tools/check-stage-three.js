// Сквозной маршрут 3.8. Можно передать путь к town.json из временной мастерской.
const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const {learningData}=require('./learning-data');
const A=require('../apps/editor/author-model');
const O=require('../apps/editor/town-operations');
const Stories=require('../apps/editor/town-story-operations');
const E=require('../apps/game/town-engine');
const Learning=require('../apps/game/learning');
const Store=require('../apps/game/learning-store');
const games=p=>M.byId(p.scenes,9).exercises;
const roundTrip=value=>JSON.parse(JSON.stringify(value));

function testTown(){
  const original=readTown();
  assert.equal(M.byId(original.devices,3)?.kind,'notebook');
  const withoutBook=structuredClone(original);
  withoutBook.devices=withoutBook.devices.filter(d=>d.id!==3);
  assert.throws(()=>M.validate(withoutBook,original),/блокнот/);
  assert.doesNotThrow(()=>M.validate(withoutBook));
  const plan=O.prepareExercise(original,{task:13,scene:9,name:'Зелёный фрукт'},1);
  const p=O.commitExercise(original,plan,1);
  const [book,fruit]=games(p);
  book.onExit=fruit.onExit='resume';
  book.options.push({id:M.take(p,'exerciseOptions'),correct:false,color:'green',
    phrase:{...M.phrase(),en:'Summer Salads',ru:'Летние салаты'}});
  return M.validate(M.prepare(p,original),original);
}

function copyAndRemove(state){
  const copy=Stories.prepare(state,{id:3,action:'copy',name:'Контрольное поручение'},1);
  assert.deepEqual(copy.blockers,[]);
  const double=Stories.commit(state,copy,1);
  const extra=games(double.town).filter(ex=>M.byId(double.town.quests,ex.quest).group===copy.destination);
  assert.equal(extra.length,2);
  assert.equal(new Set(games(double.town).map(ex=>ex.quest)).size,4);
  assert.equal(A.sources(double.town).filter(l=>l.group===copy.destination && l.rehearsal).length,2);
  const removal=Stories.prepare(double,{action:'remove',id:copy.destination},2);
  assert.deepEqual(removal.blockers,[]);
  const restored=Stories.commit(double,removal,2);
  assert.deepEqual(restored.town.next,double.town.next);
  assert.deepEqual({...restored,town:{...restored.town,next:state.town.next}},state);
  return restored.town;
}

async function route(project,first,preview,open){
  let p=structuredClone(project),db=await open();
  const [book,fruit]=games(p);
  const wrongBook=book.options.find(o=>o.phrase.en==='Summer Salads');
  assert.equal(book.options.length,7);
  assert.equal(fruit.name,'Зелёный фрукт');
  assert.deepEqual(fruit.owner,{type:'quests',id:13});
  assert.notEqual(book.quest,fruit.quest);
  let game=preview?E.createSceneTest(p,9,null,p.testHistories.find(h=>h.id==='recipe-requested')):E.create(p);
  const story=id=>game.storyView('quests',id);
  // Одно прохождение с выбором у кассы, другое с отложенным выбором дома.
  const atCheckout=first==='book';
  async function checkout(lines){
    const node=lines[0].source.node,choice=node===136?lines[1]:lines[0];
    const {source,phrase}=choice;
    assert(db.hasExamples(source,phrase));
    assert(!db.hasExamples(source,{...phrase,en:'A different line.'}));
    const before=structuredClone(game.s);
    const index=await db.dictionary();
    const key=node===136?'quest/42/136/56':'quest/42/137';
    const items=index.forSource(key);
    const target=items.find(i=>i.entryId===(node===136?'have-any':'ground-cinnamon'));
    const hit=target.highlights[0];
    assert.equal(hit.id,node===136?'alex.ask':'lena.ground');
    assert.equal(index.preview(target.id,hit.id).voice.say,node===136?'Do you have any cinnamon?':'ground cinnamon');
    const card=index.card(target.id,hit.id);
    assert(card.examples.some(e=>e.id===key && e.storyId===3 && e.en===phrase.en));
    if(node===136){
      assert.equal((await db.conversations())[0].steps.length,1);
      assert.deepEqual(index.forSource('quest/42/137'),[]);
    }else{
      const spice=items.find(i=>i.entryId==='cinnamon');
      assert.equal(spice.highlights.length,2);
      assert.equal(card.parts.find(i=>i.en==='ground').ru,'молотый');
      assert.deepEqual(index.search('земля'),[]);
      assert.equal(items.find(i=>i.entryId==='cinnamon-sticks').status,'seen');
      await db.toggleMark(spice.id,'known',spice.highlights[0].id);
    }
    if(atCheckout){
      await db.toggleMark(target.id,'studying',hit.id);
      db=await open();
      assert.equal((await db.dictionary()).forSource(key).find(i=>i.id===target.id).status,'studying');
    }
    assert.deepEqual(game.s,before);
  }
  function restart(view){
    const snapshot=roundTrip({world:game.s,view});
    game=E.create(p,snapshot.world);
    return game.transition(game.restored(snapshot.view),{restore:true});
  }
  async function talk(id){
    assert(story(id),'Недоступно задание №'+id);
    for(let i=0,node;(node=game.current('quests',id));i++){
      assert(i<40);
      const answers=game.answers(node),source={kind:'quest',id,node:node.id};
      const lines=[{source,phrase:node.phrase},...answers.map(a=>({source:{...source,answer:a.id},phrase:a.phrase}))];
      await db.encounter(lines);
      if(id===42 && [136,137].includes(node.id))await checkout(lines);
      assert(game.advance('quests',id,answers[0]?.id));
    }
  }
  if(!preview)await talk(12);
  assert.equal(game.stage(13),'active');
  const ids=()=>game.storyEntries().filter(e=>e.type==='exercise').map(e=>e.id);
  const ruth=()=>game.storyEntries().some(e=>e.type==='quests' && e.id===18);
  assert(!ruth());
  assert.deepEqual(ids(),[book.id,fruit.id]);
  let view=game.storyView('exercise',book.id);
  for(let i=0;i<2;i++)assert(game.exercise.turn(view,1));
  assert(game.exercise.select(view,wrongBook.id));
  assert.equal(game.exercise.confirm(view),view);
  view=game.storyView('exercise',fruit.id,view);
  assert(game.exercise.select(view,fruit.options[0].id));
  assert.equal(game.exercise.confirm(view),view);
  view=restart(view);
  assert.equal(game.exercise.panel(view).feedback.en,'Check the color.');
  const order=first==='book'?[book,fruit]:[fruit,book];
  for(const [index,ex] of order.entries()){
    view=game.storyView('exercise',ex.id,view);
    const panel=game.exercise.panel(view);
    assert.equal(panel.chosen.id,ex===book?wrongBook.id:fruit.options[0].id);
    assert.equal(panel.feedback.en,ex.wrong.en);
    if(ex===book){
      assert.equal(panel.shelf,2);
      for(let i=0;i<2;i++)assert(game.exercise.turn(view,-1));
    }
    assert(game.exercise.select(view,ex.options.find(o=>o.correct).id));
    const result=game.exercise.confirm(view);
    assert.equal(game.exercise.confirm(view),null);
    view=restart(result);
    assert.equal(game.exercise.result(view).ex.id,ex.id);
    assert.equal(game.stage(ex.quest),'done');
    assert.equal(ruth(),game.stage(14)==='done');
    assert.equal(game.stage(13),'active');
    assert.deepEqual(ids(),index?[]:[order[1].id]);
    if(!index)assert.equal(game.stage(order[1].quest),'new');
  }
  assert.deepEqual(await db.conversations(),[]);
  await assert.rejects(db.rehearse('quest/42/136/56','help'),/откройте/);
  await talk(13);
  assert(!ruth());
  await talk(42);
  assert(game.move(0) && game.move(1));
  const before=structuredClone(game.s);
  const steps=async()=>(await db.conversations())[0].steps;
  const [a,b]=await steps();
  assert.equal(a.model,null);
  assert.equal(b.model,null);
  assert(!('commands' in a.cue));
  const home=await db.dictionary(),byStory=home.search('',{storyId:3});
  assert.deepEqual(byStory.filter(g=>['cinnamon','cinnamon-sticks','ground-cinnamon'].includes(g.id)).map(g=>g.en),
    ['cinnamon','cinnamon sticks','ground cinnamon']);
  assert.equal(home.sections().studying,atCheckout?2:0);
  assert.equal(home.search('корица',{status:'known'})[0].id,'cinnamon');
  assert(home.facets('noun').grammar.includes('uncountable'));
  for(const key of ['have-any','ground-cinnamon']){
    const target=byStory.find(g=>g.id===key).meanings[0];
    if(!atCheckout)await db.toggleMark(target.id,'studying',home.preview(target.id).exampleId);
  }
  db=await open();
  const computer=await db.dictionary();
  assert.equal(computer.sections().studying,2);
  assert.deepEqual(computer.search('КОРИЦА',{status:'studying',topicId:'spices'}).map(g=>g.id),['ground-cinnamon']);
  if(atCheckout)assert.equal(computer.card('ground-cinnamon.sense').exampleId,'lena.ground');
  await assert.rejects(db.rehearse(a.id,'easy'),/образец/);
  assert.equal((await db.rehearse(a.id,'spoken')).pending.beforeModel,true);
  assert.equal((await steps())[0].model.en,'Hi. Do you have any cinnamon?');
  await db.rehearse(a.id,'easy');
  await db.rehearse(b.id,'help');
  db=await open();
  const dictionary=await db.dictionary();
  assert.equal(dictionary.search('do you have any',{status:'studying'})[0].id,'have-any');
  assert.equal(dictionary.search('ground cinnamon',{status:'studying'})[0].id,'ground-cinnamon');
  assert.deepEqual(dictionary.search('sticks',{status:'studying'}),[]);
  assert.equal((await steps())[1].model.en,'Ground cinnamon, please. A small packet.');
  await db.rehearse(b.id,'hard');
  assert.deepEqual((await steps()).filter(s=>s.repeat).map(s=>s.id),[b.id]);
  assert.deepEqual((await steps()).map(s=>[s.last.beforeModel,s.last.help,s.last.selfRating]),
    [[true,false,'easy'],[false,true,'hard']]);
  const completed=await steps();
  await db.toggleMark('ground-cinnamon.sense','known');
  assert.equal((await db.dictionary()).card('ground-cinnamon.sense').status,'known');
  await db.toggleMark('ground-cinnamon.sense','known');
  db=await open();
  assert.equal((await db.dictionary()).card('ground-cinnamon.sense').status,'seen');
  assert.deepEqual(await steps(),completed);
  assert.deepEqual(game.s,before);
  restart({kind:'mail'});
  assert.deepEqual(game.s,before);
  assert(!story(42));
  assert.equal(game.stage(40),'done');
  assert.equal(game.stage(13),'active');
  await talk(43);
  assert.equal(game.stage(13),'done');
  assert(!ruth());
  const purchases=game.s.log.filter(c=>c.source==='quests/42').map(c=>c.target);
  assert.deepEqual(purchases,[40,42]);
  return [book.quest,fruit.quest,13,39,40,42,43].map(id=>[id,game.stage(id)]);
}

async function check(p){
  const data=learningData(),state=A.initial(data,p),before=structuredClone(state);
  assert.deepEqual(A.inspect(state).filter(i=>i.level==='critical'),[]);
  const restored=copyAndRemove(state);
  assert.deepEqual(state,before);
  const records=new Map(),storage={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)};
  const catalog=A.learning(state,data.exercises,'stage-3');
  const open=key=>()=>Learning.connect(catalog,Store.temporary(storage,key));
  const normal=await route(p,'fruit',false,open('player'));
  const player=records.get('player');
  assert.deepEqual(await route(restored,'book',true,open('preview')),normal);
  assert.equal(records.get('player'),player);
  assert.deepEqual(await route(restored,'book',false,open('other')),normal);
  assert.deepEqual(await route(p,'fruit',true,open('other-preview')),normal);
  console.log('Проверены обе очередности на стеллажах, возврат к попыткам, удаление копии, выбор выражений у кассы и дома, репетиция и передача корицы без повторной покупки.');
}
const file=require.main===module && process.argv[2];
check(file?M.validate(JSON.parse(require('node:fs').readFileSync(file,'utf8'))):testTown())
  .catch(error=>{console.error(error);process.exitCode=1;});
