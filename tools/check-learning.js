const assert = require('node:assert/strict');
const {learningData} = require('./learning-data');
const Catalog = require('../apps/game/learning-catalog');
const Store = require('../apps/game/learning-store');
const Learning = require('../apps/game/learning');

async function checkLearning() {
  const data = learningData();
  const catalog = Catalog.create(data), t = catalog.tables;
  assert.deepEqual([...t.exercises.keys()],['1','2','3','4a','4b','6','7','8','9','10','11','13','15']);
  const enabled = data.exercises.filter(x=>x.enabled).map(x=>x.id);
  assert.deepEqual(enabled,['1','2','3','4a','4b']);
  const records = new Map(), storage = {
    getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value)
  };
  const open = (key,source=data) => Learning.connect(source,Store.temporary(storage,key));
  const db = await open('main');
  const board = t.boards.get('nina.recipe');
  const ids = board.meaningIds;
  const targets = ids.map(meaningId=>{
    const item=t.items.get(meaningId);
    return {meaningId,formId:item.formId,translationId:item.translationIds[0],exampleId:item.exampleIds[0]};
  });
  const lines=targets.map(target=>({source:t.examples.get(target.exampleId).source}));
  const single = (exerciseId,target) => {
    const row={exerciseId,targets:[target],direction:exerciseId==='3'?'ru-en':'en-ru'};
    if (exerciseId!=='1') row.optionIds=[...t.items.get(target.meaningId).choices[exerciseId],target.translationId];
    return row;
  };
  const rotate = n => ids.slice(n).concat(ids.slice(0,n));
  const pairs = (exerciseId,n) => ({exerciseId,targets,boardId:board.id,layout:{left:rotate(n),right:rotate(n+1)}});
  const tasks=['1','2','3'].flatMap(id=>targets.map(target=>single(id,target)));
  tasks.push(pairs('4a',0),pairs('4b',2));
  for (const id of t.exercises.keys()) if (!enabled.includes(id)) {
    await assert.rejects(db.start([[{exerciseId:id,targets:[targets[0]]}]]),/недоступно/);
  }
  assert.throws(()=>Catalog.validateRound(t,[pairs('4a',0),pairs('4b',0)]),/Позиции/);
  assert.throws(()=>Catalog.validateRound(t,[{...tasks[0],targets:[{...targets[0],exampleId:targets[1].exampleId}]}]),/Чужой пример/);
  await assert.rejects(db.start([tasks]),/не открыт/);
  await assert.rejects(db.mark('ground.earth','known'),/не открыто/);
  assert.deepEqual(await db.encounter([{...lines[0],phrase:{en:'Edited draft',ru:''}}]),[]);
  await db.encounter(lines);
  const count=(await db.rows('encounters')).length;
  await db.encounter(lines);
  assert.equal((await db.rows('encounters')).length,count);
  assert.equal((await db.rows('progress')).filter(p=>p.id==='ground.earth').length,0);
  await assert.rejects(db.start([tasks],'quick'),/Отметка/);
  for (const target of targets) await db.mark(target.meaningId,'studying',target.exampleId);
  let s=await db.start([tasks],'quick');
  await assert.rejects(db.start([tasks]),/незавершённая/);
  const original = s;
  s=await db.checkpoint(s,{revealed:true});
  await assert.rejects(db.record(original,{meaningId:ids[0],type:'rating',rating:'hard'}),/изменилась/);
  const reopened=await open('main');
  assert.deepEqual(await reopened.resume(),s);
  const changed=await open('main',{...data,version:'changed'});
  await assert.rejects(changed.checkpoint(s,{}),/версия материалов/);
  const send = async (target,type,extra={})=>{
    s=await reopened.record(s,{meaningId:target.meaningId,type,...extra});
  };
  for (const target of targets) await send(target,'rating',{rating:'remember'});
  await send(targets[0],'error',{answer:tasks[5].optionIds[0],input:{disabled:[0]}});
  await send(targets[0],'help',{help:'context'});
  assert.deepEqual(await reopened.resume(),s);
  for (const target of targets) await send(target,'correct');
  for (const target of targets) await send(target,'correct');
  await send(targets[0],'error',{otherMeaningId:ids[2]});
  for (const target of targets) await send(target,'correct');
  for (const target of targets) await send(target,'correct');
  assert.equal(s.completed,25);
  assert.equal(s.state,'summary');
  await reopened.finish(s);
  assert.equal(await db.resume(),null);
  const results=await db.rows('results','sessionId',s.id);
  assert.equal(results.length,25);
  assert.equal((await db.rows('attempts','sessionId',s.id)).length,28);
  assert.equal(results.filter(r=>r.outcome==='rated').length,5);
  assert.equal(results.filter(r=>r.obvious && r.outcome==='neutral').length,2);
  assert.equal(results.find(r=>r.exerciseId==='2' && r.meaningId===ids[0]).outcome,'assisted');
  assert.equal(results.find(r=>r.exerciseId==='4a' && r.meaningId===ids[0]).outcome,'failure');
  assert.equal(results.find(r=>r.exerciseId==='4a' && r.meaningId===ids[2]).outcome,'failure');
  assert.equal(results.find(r=>r.exerciseId==='4b' && r.meaningId===ids[0]).outcome,'success');
  assert.equal((await db.rows('skills','meaningId',ids[0])).length,5);
  const progress=async id=>(await db.rows('progress')).find(p=>p.id===id);
  assert.equal((await progress(ids[0])).streak,0); // Смешанный итог.
  assert.equal((await progress(ids[1])).streak,1);
  const target=targets[1];
  s=await db.start([[single('2',target)],[single('3',target)]]);
  await send(target,'correct');
  assert.equal(s.round,1);
  await send(target,'skip');
  assert.equal(s.skipped,1);
  await db.finish(s);
  assert.equal((await progress(target.meaningId)).additional,true);
  assert.equal((await db.rows('mastery','exerciseId','3')).find(m=>m.meaningId===target.meaningId).total,1);
  const test = await open('preview');
  assert.deepEqual(await test.rows('progress'),[]);
  await test.encounter(lines);
  await test.reset();
  assert.deepEqual(await test.rows('encounters'),[]);
  assert.equal((await db.rows('encounters')).length,count);
  // Будущие режимы проходят общий цикл только на отдельной синтетической копии.
  const future = structuredClone(data);
  future.training.materials=[];
  const extra=[];
  for (const e of future.exercises.filter(e=>!e.enabled)) {
    e.enabled=true;
    future.training.materials.push({exerciseId:e.id,meaningId:target.meaningId,settings:{levels:[1]}});
    extra.push({exerciseId:e.id,direction:e.directions?.[0],targets:[target],level:1,data:{parts:['a','b']}});
  }
  const lab=await Learning.connect(future,Store.temporary(storage,'lab'),{audioAvailable:()=>true});
  await lab.encounter(lines);
  let trial=await lab.start([extra]);
  for (const task of extra) {
    trial=await lab.checkpoint(trial,{text:'a',selected:[1]});
    assert.deepEqual((await lab.resume()).input,trial.input);
    trial=await lab.record(trial,{type:'correct',meaningId:target.meaningId,answer:'test'});
  }
  await lab.finish(trial);
  assert.equal((await lab.rows('mastery')).length,8);
  assert.equal((await db.content('exercises','15')).enabled,false);
  console.log('Проверены БД тренажёра, 13 режимов хранения, план на 25 шагов, пауза, раздельные результаты и тестовый профиль.');
}
checkLearning().catch(error=>{console.error(error);process.exitCode=1;});
