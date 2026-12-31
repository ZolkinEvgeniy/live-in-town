// Этап 4. Работаем с настоящими файлами редактора в отдельной временной папке.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {root,town:M}=require('./project'),{workspace}=require('./author');
const G=require('./resources'),P=require('../apps/editor/town-publishing');
const A=require('../apps/editor/author-model'),S=require('../apps/editor/town-story-operations');
const E=require('../apps/game/town-engine'),R=require('../apps/game/town-release');
const {learningData}=require('./learning-data');
const Learning=require('../apps/game/learning'),Store=require('../apps/game/learning-store');
const copy=structuredClone,get=M.byId,q=(p,id)=>get(p.quests,id);
function talk(g,id){
  assert(g.enterStory('quests',id),'Не открыть №'+id);
  for(let n,i=0;(n=g.current('quests',id));i++){
    assert(i<40 && g.advance('quests',id,g.answers(n)[0]?.id));
  }
}
function bought(p){
  const g=E.createSceneTest(p,8,null,{flags:[2],finished:[12,14],accepted:[13]});
  talk(g,13);talk(g,42);
  assert.equal(g.stage(40),'done');
  return g.s;
}
function purchase(g){
  assert.deepEqual(g.s.log.filter(c=>c.source==='quests/42').map(c=>c.target),[40,42]);
  assert.equal(g.stage(40),'done');
  assert(!g.enterStory('quests',42));
}
function resume(p,s){
  const g=E.create(p,s);
  purchase(g);talk(g,43);purchase(g);
  assert.equal(g.stage(13),'done');
}
async function check(dir){
  for(const name of ['town.json','dictionary/nina.json','training/nina.json']){
    const dest=path.join(dir,'content',name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,'content',name),dest);
  }
  const server=workspace(dir),initial=server.load().live;
  let state=A.initial(initial,initial.town),live=initial;
  function act(story){
    const {revision,base}=server.load();
    const res=server.save({state:copy(state),base,revision,story});
    assert(res);
    const opened=server.load();
    assert.equal(opened.revision,res.revision);
    live=opened.live;state=opened.saved.state;
    return opened.saved.reviews;
  }
  function release(id,continuation){
    for(const action of ['testing','ready','publish'])act({id,action,continuation});
  }
  for(const g of initial.town.groups)assert.deepEqual(P.merge(initial,state,g.id).next,initial);
  const old=initial.town,s=bought(old),working=E.create(old,s);
  assert(working.enterStory('quests',43));
  assert(working.advance('quests',43));
  const pos=copy(working.s.positions['quests/43']);
  const data=learningData(),records=new Map(),storage={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)};
  const open=()=>Learning.connect(A.learning(live,data.exercises,'version-'+R.version(live.town,3)),Store.temporary(storage,'player'));
  let db=await open();
  const line=q(old,42).dialog.nodes.find(r=>r.id===136);
  await db.encounter([{source:{kind:'quest',id:42,node:136},phrase:line.phrase},{source:{kind:'quest',id:42,node:136,answer:56},phrase:get(line.answers,56).phrase}]);
  await db.mark('have-any.sense','studying','alex.ask');
  const step=(await db.conversations())[0].steps[0];
  await db.rehearse(step.id,'spoken');await db.rehearse(step.id,'easy');
  async function profile(){
    db=await open();
    assert.equal((await db.dictionary()).search('do you have any',{status:'studying'})[0].id,'have-any');
    assert.equal((await db.conversations())[0].steps[0].last.selfRating,'easy');
  }
  const scene=get(state.town.scenes,8),png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const ref=G.put(dir,png,'png');
  assert.deepEqual(G.put(dir,png,'png'),ref);
  assert.throws(()=>G.put(dir,png,'jpg'));
  scene.backdrop={id:8,path:'new.png',data:'data:image/png;base64,'+png.toString('base64')};
  const phrase=p=>q(p,43).dialog.nodes[0].phrase;
  const ru=phrase(old).ru+'!';
  phrase(state.town).ru=ru;
  q(state.town,52).name='';
  get(state.town.scenes,11).backdrop={id:11,path:'draft.png'};
  act({id:3,action:'testing'});
  assert.deepEqual(live,initial);
  assert.equal(get(state.town.scenes,8).backdrop.resource,ref.resource);
  assert.equal(get(state.town.scenes,8).backdrop.data,undefined);
  assert.equal(phrase(E.createSceneTest(state.town,8).project).ru,ru);
  assert.equal(phrase(E.create(live.town).project).ru,phrase(old).ru);
  q(state.town,43).name='';
  assert.throws(()=>act({id:3,action:'ready'}),/тестирование/);
  assert(!act()?.[3]);
  act({id:3,action:'testing'});
  assert.throws(()=>act({id:3,action:'ready'}));
  assert.deepEqual(server.load().live,initial);
  q(state.town,43).name=q(old,43).name;
  act({id:3,action:'testing'});
  q(state.town,52).name='Черновик';
  assert.equal(act({id:6,action:'testing'})[3].phase,'testing');
  act({id:3,action:'ready'});
  const reviews=act({id:3,action:'publish'});
  assert.equal(reviews[6].phase,'testing');
  assert.equal(q(state.town,52).name,'Черновик');
  assert.deepEqual(q(live.town,52),q(old,52));
  assert.equal(get(live.town.scenes,11).backdrop,undefined);
  assert.equal(phrase(live.town).ru,ru);
  assert.equal(R.version(live.town,3),2);
  assert.deepEqual(G.verify(dir,live.town),['uploads/'+ref.resource]);
  assert.deepEqual(E.create(live.town,working.s).s.positions['quests/43'],pos);
  const file=path.join(dir,'content/art/uploads',ref.resource);
  fs.writeFileSync(file,'error');
  assert.throws(()=>G.verify(dir,live.town),/содержимое/);
  fs.writeFileSync(file,png);
  const on=()=>act({id:3,action:'enable'});
  for(const mode of ['soft','full']){
    act({id:3,action:'disable',mode});
    const p=live.town;
    assert(!E.create(p).enterStory('quests',12));
    assert(E.createSceneTest(p,1).enterStory('quests',12));
    if(mode==='soft')resume(p,s);
    else{
      const paused=E.create(p,s);
      assert(!paused.enterStory('quests',43));purchase(paused);
      assert.deepEqual(paused.s.log,s.log);
      const book=E.createSceneTest(old,9,null,old.testHistories.find(h=>h.id==='recipe-requested'));
      const view=book.storyView('exercise',1);book.exercise.turn(view,1);
      const frozen=E.create(p,book.s);
      assert(!frozen.storyView('exercise',1));
      assert.deepEqual(frozen.s.exerciseAttempts,book.s.exerciseAttempts);
      on();resume(live.town,paused.s);
      assert.deepEqual(E.create(live.town,frozen.s).s.exerciseAttempts,frozen.s.exerciseAttempts);
    }
    await profile();
    if(mode==='soft')on();
  }
  // Снятие одного пути не открывает остальные ветви вложенного условия.
  const nested=copy(old),address=get(nested.addresses,9);
  address.when={all:[{any:[{result:1},{result:3}]},{result:4}]};
  R.conditions(nested,l=>l.key.startsWith('addresses/9/') && l.source===2?null:undefined);
  assert.deepEqual(address.when,{all:[{any:[{result:3}]},{result:4}]});
  const links=P.dependencies(live.town,2),dep=links.find(d=>d.owner===6 && d.quest===38);
  assert.equal(dep.links.length,3);
  assert(links.some(d=>d.quest===53 && d.owner===8 && d.path.join('/')==='2/6'));
  const disable=(kind,target)=>act({id:2,action:'disable',mode:'full',decisions:{[dep.key]:{kind,target}}});
  disable('remove');
  const sophie=E.create(live.town);
  talk(sophie,52);
  assert.equal(sophie.stage(38),'new');
  assert(sophie.s.quests[53].accepted);
  const bell=q(sophie.project,76).when;
  assert(!sophie.test(bell));
  for(const id of [53,75]){
    const one=copy(sophie.s);one.quests[id]={stage:'done'};
    assert(!E.create(live.town,one).test(bell));
  }
  act({id:2,action:'enable'});
  assert(!E.create(live.town).enterStory('quests',52));
  const restored=E.create(live.town,sophie.s);
  assert.equal(restored.stage(52),'done');assert(restored.s.quests[53].accepted);
  disable('replace',12);
  assert(!E.create(live.town).enterStory('quests',52));
  const done=E.create(live.town);talk(done,12);assert(done.enterStory('quests',52));
  act({id:2,action:'enable',restore:false});
  assert(R.overrides(live.town).size);
  act({id:2,action:'enable'});
  disable('together');
  assert(E.create(live.town).hidden.has(6));
  act({id:2,action:'enable'});
  const before=live.town;
  q(state.town,43).when.all.push({quest:39,stage:'done'});
  assert.equal(P.merge(live,state,3).report.kind,'review');
  assert.throws(()=>release(3),/продолжение/);
  release(3,{kind:'old'});
  assert.deepEqual(q(E.create(live.town,s).project,43),q(before,43));
  assert.equal(q(E.create(live.town).project,43).when.all.length,3);
  resume(live.town,s);
  const archived=copy(before);
  archived.quests=archived.quests.filter(row=>row.id!==43);
  P.advance(archived,before,3,{kind:'old'});
  P.control(archived,{id:3,action:'disable',mode:'full'});
  const frozen=E.create(archived,working.s);
  assert(!frozen.enterStory('quests',43));
  assert.deepEqual(frozen.s.positions['quests/43'],pos);
  P.control(archived,{id:3,action:'enable'});
  assert.deepEqual(E.create(archived,frozen.s).s.positions['quests/43'],pos);
  resume(archived,frozen.s);
  for(const kind of ['map','point']){
    const p=copy(before);
    q(p,43).when={quest:40,stage:'done'};
    P.advance(p,before,3,{kind,from:13,target:43});
    const g=E.create(p,s);assert.equal(g.stage(43),'active');
    assert.equal(g.stage(13),kind==='map'?'paused':'active');
    assert(g.enterStory('quests',43));g.advance('quests',43);
    resume(p,g.s);
  }
  await profile();
  delete get(state.town.scenes,11).backdrop;
  const plan=S.prepare(state,{id:3,action:'copy',name:'Отдельная история'},1);
  state=S.commit(state,plan,1);
  const other=S.prepare(state,{id:3,action:'copy',name:'Следующая история'},2);
  state=S.commit(state,other,2);
  release(other.destination);
  assert(!get(live.town.groups,plan.destination));
  assert.equal(live.town.publication.reserved.groups[plan.destination],true);
  release(plan.destination);
  assert(get(live.town.groups,plan.destination));
  assert(live.dictionary.examples.length>initial.dictionary.examples.length);
  assert.equal(q(state.town,52).name,'Черновик');
  console.log('Проверены отдельный выпуск, фон и соседний черновик, отключение, Софи, три способа продолжения и учебный профиль.');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'town-publishing-'));
check(dir).catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  assert.equal(path.dirname(fs.realpathSync(dir)),fs.realpathSync(os.tmpdir()));
  assert(path.basename(dir).startsWith('town-publishing-'));
  fs.rmSync(dir,{recursive:true,force:true});
});
