// Четыре пограничных случая итогового аудита 11206d7.
// Все выпуски идут только в изолированные рабочие каталоги.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {root,town:M,revision}=require('./project'),{workspace}=require('./author');
const A=require('../apps/editor/author-model'),O=require('../apps/editor/town-operations');
const P=require('../apps/editor/town-publishing'),Order=require('../apps/editor/town-story-order');
const E=require('../apps/game/town-engine');
const Catalog=require('../apps/game/learning-catalog'),Learning=require('../apps/game/learning');
const Store=require('../apps/game/learning-store'),exercises=require('../content/training/exercises.json');
const copy=structuredClone,get=M.byId,q=(p,id)=>get(p.quests,id);

function studio(dir){
  for(const name of ['town.json','dictionary/nina.json','training/nina.json']){
    const dest=path.join(dir,'content',name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,'content',name),dest);
  }
  const server=workspace(dir),initial=server.load().live;
  let state=A.initial(copy(initial),copy(initial.town));
  function save(story,publish=false){
    const {revision,base}=server.load();
    assert(server.save({state:copy(state),base,revision,story,publish}));
    const data=server.load();
    state=data.saved.state;
    return data;
  }
  const act=(id,action)=>save({id,action,continuation:{kind:'old'}});
  function ready(id){act(id,'testing');return act(id,'ready');}
  function release(id){ready(id);return act(id,'publish').live;}
  return {initial,server,save,act,ready,release,get state(){return state;},get town(){return state.town;}};
}
function addGame(b,request){
  const plan=O.prepareExercise(b.town,{name:'Выбор',...request},1);
  b.state.town=O.commitExercise(b.town,plan,1);
  return get(b.town.scenes,request.scene).exercises.at(-1);
}
function choose(player,ex){
  const view=player.exercise.open(ex.id);
  assert(view && player.exercise.select(view,ex.options.find(o=>o.correct).id));
  return view;
}
function facts(b){
  const ex=addGame(b,{scene:1,group:1,gate:'always'}),own=ex.quest;
  const valid=copy(b.state);
  const player=E.create(b.town),view=choose(player,ex);
  const before=copy(player.s);
  // Даже если цель исчезла между выбором и подтверждением, попытка сохраняется.
  const fact=q(b.town,own);
  b.town.quests=b.town.quests.filter(r=>r.id!==own);
  assert.equal(player.exercise.confirm(view),null);
  assert.deepEqual(player.s,before);
  b.town.quests.push(fact);
  ex.quest=14;
  assert.equal(player.exercise.open(ex.id),null);
  assert.throws(()=>M.validate(b.town),/Факт №14.*истории №3.*истории №1/);
  const pack={p:{dependencies:[],changes:[{id:'choice',type:'scene',key:1,field:'exercises',
    baseVersion:1,base:get(valid.town.scenes,1).exercises,value:[ex]}]}};
  assert.throws(()=>A.prepareImport(valid,pack,new Map()),/факт победы/);
  for(const mode of ['soft','full']){
    const invalid=copy(b.town);
    // Отключение применяется к копии, до открытия игры новым игроком.
    P.control(invalid,{id:3,action:'disable',mode});
    const hidden=E.create(invalid);
    assert(!q(hidden.project,14));
    assert(!hidden.exercise.open(ex.id));
    assert.equal(hidden.stage(14),'new');
  }
  ex.owner={type:'world'};
  assert.throws(()=>M.validate(b.town),/Назначьте мини-игре/);
  ex.owner={type:'groups',id:1};
  assert.throws(()=>b.ready(1),/Факт №14/);
  assert.deepEqual(b.server.load().live,b.initial);
  get(b.town.scenes,1).exercises[0].quest=own;
  const second=addGame(b,{scene:1,group:1,gate:'always',result:own});
  b.release(1);
  for(const mode of ['soft','full']){
    const off=b.save({id:3,action:'disable',mode}).live.town;
    const g=E.create(off),attempt=choose(g,second);
    assert.equal(g.exercise.confirm(attempt).quest,own);
    assert.equal(g.exercise.confirm(attempt),null);
    assert(!g.exercise.open(ex.id));
    const on=b.save({id:3,action:'enable'}).live.town;
    assert.equal(E.create(on,g.s).stage(own),'done');
  }
}

function talk(player,id){
  assert(player.enterStory('quests',id));
  for(let n,i=0;(n=player.current('quests',id));i++)
    assert(i<40 && player.advance('quests',id,player.answers(n)[0]?.id));
}
function shop(town){
  const start=E.createSceneTest(town,8,E.create(town).s,{finished:[12,14],flags:[2],accepted:[13]});
  const player=E.create(town,start.s);
  talk(player,13);
  player.enterScene(10);
  assert.equal(player.stage(39),'done');
  assert.equal(player.stage(40),'new');
  return player;
}
function placements(b){
  const t=b.town,lena=get(t.people,8),base=lena.placements[0];
  const rule={...copy(base),id:M.take(t,'placements'),scene:1,priority:10,
    owner:{type:'groups',id:3},when:{quest:39,stage:'done'}};
  const canBuy=()=>{
    const player=shop(t);
    const listed=player.storyEntries().some(e=>e.type==='quests' && e.id===42);
    assert.equal(player.begin('quests',42),listed);
    return listed;
  };
  const lost=()=>Order.lostEntries(b.initial.town,t).some(e=>e.type==='quests' && e.id===42);
  const errors=()=>A.inspect(b.state,b.initial).filter(i=>i.level==='critical');
  assert(canBuy());
  lena.placements.unshift(rule);
  assert(!canBuy() && lost());
  assert(errors().some(i=>i.key===42 && i.message.includes('Лена') &&
    i.message.includes('№'+rule.id) && i.message.includes('№'+base.id)));
  assert.throws(()=>b.server.saveTown({revision:revision(b.initial.town),data:copy(t)}),/Лена/);
  rule.priority=base.priority;
  assert(canBuy() && !lost()); // меньший ID, несмотря на обратный порядок
  rule.priority=10;
  rule.when={all:[{scene:1},{quest:39,stage:'done'}]};
  assert(canBuy() && !lost());
  rule.when={quest:39,stage:'done'};
  const task=q(t,42),original=task.when;
  task.when={any:[original,{quest:12,stage:'done'}]};
  assert(!lost());
  assert(!errors().length);
  assert(A.inspect(b.state).some(i=>i.level==='warning' && i.message.includes('Лена')));
  const early=E.createSceneTest(t,10,null,{finished:[12]});
  assert(early.begin('quests',42));
  task.when={any:Array.from({length:65},()=>original)};
  assert(A.inspect(b.state).some(i=>i.level==='warning' && i.message.includes('предпросмотре')));
  rule.when={all:[]};
  assert(lost());
  task.when={result:1};
  rule.when={quest:38,stage:'done'};
  assert(lost());
  rule.when={quest:39,stage:'done'};
  task.when=original;
  const fallback={...copy(base),id:M.take(t,'placements'),priority:20,when:copy(rule.when)};
  lena.placements.push(fallback);
  assert(canBuy() && !lost());
  lena.placements.pop();
  assert.throws(()=>b.ready(3),/Лена/);
  assert.deepEqual(b.server.load().live,b.initial);
}

function addresses(b){
  const t=b.town;
  const scene={...copy(t.scenes[0]),id:M.take(t,'scenes'),name:'Новая комната'};
  const addr={...copy(t.addresses[0]),id:M.take(t,'addresses'),name:'Проверенный вход',entry:scene.id};
  t.scenes.push(scene);t.addresses.push(addr);
  addGame(b,{scene:scene.id,task:13});
  assert.equal(b.ready(3).saved.reviews[3].phase,'ready');
  const scope=state=>P.scope(state,3,b.initial),stamp=copy(scope(b.state));
  const address=state=>get(state.town.addresses,addr.id);
  for(const change of [
    s=>address(s).name='Другая подпись',
    s=>address(s).area.x++,
    s=>address(s).when={flag:2},
    s=>s.town.addresses.push({...copy(addr),id:M.take(s.town,'addresses')}),
    s=>s.town.addresses.pop()
  ]){
    const sample=copy(b.state);
    change(sample);
    const reviewed=scope(sample);
    assert.notDeepEqual(reviewed,stamp);
    const published=P.merge(b.initial,sample,3).next;
    assert.deepEqual(published.town.addresses.filter(a=>a.entry===scene.id),reviewed.addresses);
  }
  q(b.town,52).name='Соседний черновик';
  assert.equal(b.save().saved.reviews[3].phase,'ready');
  address(b.state).name='Другая подпись';
  assert.throws(()=>b.act(3,'publish'),/Состав выпуска изменился/);
  assert(!b.save().saved.reviews?.[3]);
  assert.throws(()=>b.act(3,'publish'),/Состав выпуска изменился/);
  assert.deepEqual(b.server.load().live,b.initial);
  const published=b.release(3);
  assert.equal(address(published).name,'Другая подпись');
  assert.equal(q(published.town,52).name,q(b.initial.town,52).name);
}

async function learning(b,whole){
  const seed=shop(b.town).s;
  const source={kind:'quest',id:42,node:136,answer:56};
  const line=t=>get(q(t,42).dialog.nodes,136),answer=t=>get(line(t).answers,56).phrase;
  const original=copy(answer(b.town));
  q(b.town,42).priority++;
  answer(b.town).en+=' I need some.';
  let live;
  if(whole){
    b.state.phase='ready';b.state.continuations={3:{kind:'old'}};
    b.save();live=b.save(undefined,true).live;
  }else live=b.release(3);
  const old=E.create(M.playable(live.town),seed),fresh=E.create(live.town);
  assert.deepEqual(answer(old.project),original);
  assert.equal(old.learningArchives.length,1);
  assert(!fresh.learningArchives.length);
  assert(!E.create(live.town,seed,{preview:true}).learningArchives.length);
  const contents=A.learning(live,exercises,'published');
  const historic=Catalog.create(contents,old.learningArchives),current=Catalog.create(contents);
  assert.notEqual(historic.version,current.version);
  assert.equal(historic.examplesFor(source,original).length,7);
  assert.equal(historic.examplesFor(source,{...original,ru:'Другой перевод'}).length,0);
  assert.equal(current.examplesFor(source,original).length,0);
  assert.equal(historic.examplesFor(source,answer(fresh.project)).length,0);
  assert.equal(current.examplesFor(source,answer(fresh.project)).length,7);
  assert(!old.learningArchives[0].lines.some(l=>l.commands || l.answers || l.to));
  // Удалённая привязка всё ещё нужна старому прохождению. ID источника тот же.
  const changed=copy(contents);
  changed.dictionary.examples=changed.dictionary.examples.filter(e=>e.id!=='alex.ask');
  changed.training.items.find(t=>t.meaningId==='have-any.sense').exampleIds=[];
  assert.equal(Catalog.create(changed).examplesFor(source,answer(fresh.project)).length,6);
  const kept=Catalog.create(changed,old.learningArchives);
  assert.equal(kept.examplesFor(source,original).length,7);
  assert.deepEqual(kept.tables.items.get('have-any.sense').exampleIds,['alex.ask']);
  assert.deepEqual(changed.training.items.find(t=>t.meaningId==='have-any.sense').exampleIds,[]);
  // Другой смысл в новой редакции не должен начисляться за прежнюю фразу.
  const reassigned=copy(contents);
  get(reassigned.dictionary.examples,'alex.ask').meaningId='cinnamon.sense';
  const prior=Catalog.create(reassigned,old.learningArchives);
  assert.equal(get(prior.examplesFor(source,original),'alex.ask').meaningId,'have-any.sense');
  assert.equal(get(reassigned.dictionary.examples,'alex.ask').meaningId,'cinnamon.sense');
  if(whole)return;
  const rows=new Map(),storage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)};
  const open=player=>Learning.connect(contents,Store.temporary(storage,'profile'),{archives:player.learningArchives});
  let db=await open(old);
  const seen=await db.encounter([{source:{kind:'quest',id:42,node:136},phrase:line(old.project).phrase},
    {source,phrase:answer(old.project)}]);
  assert(seen.includes('have-any.sense'));
  await db.mark('have-any.sense','studying','alex.ask');
  const step=(await db.conversations())[0].steps[0];
  assert.equal((await db.rehearse(step.id,'spoken')).model.en,original.en);
  await db.rehearse(step.id,'easy');
  talk(old,42);
  const off=b.save({id:3,action:'disable',mode:'full'}).live.town;
  const paused=E.create(off,old.s);
  assert(!q(paused.project,42));
  assert.equal(paused.learningArchives.length,1);
  const on=b.save({id:3,action:'enable'}).live.town;
  const resumed=E.create(on,paused.s);
  db=await open(resumed);
  assert.equal((await db.dictionary()).search('do you have any',{status:'studying'})[0].id,'have-any');
  assert.equal((await db.conversations())[0].steps[0].last.selfRating,'easy');
  assert(!resumed.enterStory('quests',42));
  assert.deepEqual(resumed.s.log.filter(c=>c.source==='quests/42').map(c=>c.target),[40,42]);
  assert(resumed.enterStory('quests',43));
}

async function check(){
  const temp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(temp,'town-stabilization-'));
  try{
    facts(studio(path.join(dir,'facts')));
    placements(studio(path.join(dir,'placements')));
    addresses(studio(path.join(dir,'addresses')));
    await learning(studio(path.join(dir,'story')),false);
    await learning(studio(path.join(dir,'whole')),true);
    console.log('Проверены принадлежность факта победы, конкурирующие размещения, новые адреса и обучение в прежней версии истории.');
  }finally{
    assert.equal(path.dirname(fs.realpathSync(dir)),temp);
    assert(path.basename(dir).startsWith('town-stabilization-'));
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
