const assert = require('node:assert/strict');
const {learningData} = require('./learning-data');
const Catalog = require('../apps/game/learning-catalog');
const Dictionary = require('../apps/game/dictionary');
const Store = require('../apps/game/learning-store');
const Learning = require('../apps/game/learning');

async function checkDictionary() {
  const data=learningData(), catalog=Catalog.create(data), t=catalog.tables;
  for (const e of t.examples.values()) {
    if (e.source) assert(Dictionary.highlights(t.lines.get(e.sourceId),e),e.id);
    if (e.bindings) {
      const m=t.meanings.get(e.meaningId);
      assert(Dictionary.filled(t,t.entries.get(m.entryId),m,e),e.id);
    }
  }
  assert.equal(Dictionary.highlights({en:'tea or tea'},{en:'tea'}),null);
  const slot=t.entries.get('have-any').slots[0];
  assert(!Dictionary.fitsSlot(t,slot,{meaningId:'stick.sense',formId:'stick.pl'}));
  const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const open=()=>Learning.connect(data,Store.temporary(storage,'player'));
  const db=await open();
  const show=async (id,node,answer)=>{
    await db.encounter([{source:{kind:'quest',id,node,answer}}]);
    return db.dictionary();
  };
  const clean=await db.dictionary();
  assert.deepEqual(clean.search(),[]);
  await assert.rejects(db.select('ground.earth'),/не открыто/);
  const first=await show(13,132);
  const ground='ground-cinnamon.sense';
  assert.equal(first.search('GROUND')[0].id,'ground');
  assert.equal(first.search('молотый',{role:'adjective'})[0].id,'ground');
  assert.deepEqual(first.search('земля'),[]);
  assert.equal(first.card('ground.earth'),null);
  assert.equal(first.card(ground,'lena.ground'),null);
  assert.equal(first.search('корица в порошке')[0].id,'ground-cinnamon');
  assert.deepEqual(first.eligible(ground,'2').translationIds,['ground-cinnamon.ru']);
  assert(!first.eligible(ground,'4a').ready);
  assert(!first.eligible(ground,'15').ready);
  assert(!first.eligible(ground,'1').directions.includes('audio-ru'));
  assert.equal(first.search('корица')[0].id,'cinnamon');
  assert.equal(first.card('cinnamon.sense').expressions.length,1);
  assert.equal(first.card(ground).parts.length,2);
  assert.deepEqual(first.forSource('quest/42/137'),[]);
  await db.toggleMark(ground,'studying','nina.request');
  await db.select(ground);
  await db.select(ground);
  const second=await show(42,136,56);
  assert.equal(second.sections().studying,1);
  assert.equal(second.search('',{selected:true}).length,1);
  assert.equal(second.search('Do you have any cinnamon?')[0].meanings[0].exampleId,'alex.ask');
  assert.equal(second.search('do you have any')[0].id,'have-any');
  assert.equal(second.search('У вас есть корица?')[0].id,'have-any');
  assert.equal(second.search('{product}').length,0);
  assert.equal(second.card('have-any.sense').en,'Do you have any …?');
  assert.equal(second.card('have-any.sense').voice.say,'Do you have any cinnamon?');
  assert.equal(second.eligible('have-any.sense','1').ru,'У вас есть корица?');
  assert.equal(second.card('cinnamon-sticks.sense'),null);
  const third=await show(42,137);
  const hits=third.forSource('quest/42/137');
  const repeated=hits.find(x=>x.id==='cinnamon.sense').highlights;
  assert.equal(repeated.length,2);
  assert.equal(repeated[1].ru,null);
  assert.equal(repeated[1].en.start,t.lines.get('quest/42/137').en.lastIndexOf('cinnamon'));
  const example=third.card('cinnamon.sense').examples.filter(e=>e.id==='quest/42/137');
  assert.equal(example.length,1);
  assert.equal(example[0].ru,t.lines.get('quest/42/137').ru);
  assert.equal(third.card('stick.sense','lena.plural').voice.say,'sticks');
  assert(third.card('stick.sense').forms.some(f=>f.id==='stick.pl' && f.current));
  const filtered=third.search('sticks',{role:'noun',grammar:['countable'],features:['plural'],topicId:'food',storyId:3});
  assert.equal(filtered[0].id,'stick');
  assert.equal(third.search('палочка',{role:'verb'}).length,0);
  await show(42,137,57);
  await show(42,137,57);
  const restored=await (await open()).dictionary();
  assert.equal(restored.card(ground).examples.filter(e=>e.source).length,3);
  assert.equal(restored.card(ground).exampleId,'nina.request');
  assert.equal(restored.eligible(ground,'3').target.exampleId,'nina.request');
  assert.equal(restored.eligible(ground,'3',{exampleId:'nina.41.135.ground-cinnamon'}).ready,false);
  assert.equal(restored.search('',{selected:true,status:'studying'}).length,1);
  assert.equal((await db.toggleMark(ground,'known')).status,'known');
  assert.equal((await db.toggleMark(ground,'known')).status,'seen');
  const target=restored.eligible(ground,'1').target;
  await assert.rejects(db.start([[{exerciseId:'1',direction:'audio-ru',targets:[target]}]]),/noDirection/);
  const task={exerciseId:'1',direction:'en-ru',targets:[target]};
  const s=await db.start([[task]],'manual',{fromSelection:true});
  await db.finish(await db.record(s,{type:'rating',rating:'hard',meaningId:ground}));
  assert.deepEqual((await db.dictionary()).search('',{selected:true}),[]);
  await db.toggleMark(ground,'studying');
  assert.equal((await db.rows('results','meaningId',ground)).length,1);

  const fullProfile={
    progress:[...t.meanings.keys()].map(id=>({id,status:'seen'})),
    encounters:[...t.examples.values()].filter(e=>e.source)
  };
  const all=Dictionary.view(catalog,fullProfile,true);
  {
    const id='work.verb.sense',old='work.properties.sense';
    assert.deepEqual(all.search('work',{role:'verb'}).find(g=>g.id==='work').meanings.map(m=>m.id),[id]);
    assert.equal(t.meanings.has(old),false);
    assert.equal([...t.examples.values()].filter(e=>e.meaningId===id).length,5);
    // Даже при открытых дополнительных переводах пустой список исключает все примеры.
    const restricted=structuredClone(data);
    const practice=restricted.dictionary.examples.find(e=>e.id==='practice.nina.work-person');
    practice.en='I work with people who work from home.';
    practice.ru='Я работаю с людьми, которые работают из дома.';
    practice.markup=[{en:'work',occurrence:2,ru:'работают'},{en:'work',occurrence:1}];
    const card=Dictionary.view(Catalog.create(restricted),fullProfile,true).card(id);
    const examples=card.examples.filter(e=>e.id===practice.id);
    assert.equal(examples.length,1);
    const highlights=examples[0].highlights;
    assert.deepEqual(highlights.map(h=>h.en.start),[practice.en.indexOf('work'),practice.en.lastIndexOf('work')]);
    assert.equal(highlights[0].ru,null);
    assert.equal(highlights[1].ru.start,practice.ru.indexOf('работают'));
    const device=restricted.dictionary.meanings.find(m=>m.id===id).translations.find(tr=>tr.id==='work.properties.ru.1');
    const profile={...fullProfile,progress:[{id,status:'seen',additional:true}]};
    const allowed=()=>Dictionary.view(Catalog.create(restricted),profile,true)
      .eligible(id,'1',{exampleId:'nina.12.48.work.properties'}).translationIds;
    device.exampleIds=[];
    assert.deepEqual(allowed(),['work.verb.ru']);
    delete device.exampleIds;
    assert.deepEqual(allowed(),['work.verb.ru','work.properties.ru.1']);
    const saved=Store.temporary(storage,'work-profile');
    await saved.run(['progress','encounters','state'],true,tx=>{
      for(const [key,ex,time] of [[id,'nina.12.50.work.verb',2],[old,'nina.12.48.work.properties',1]]){
        tx.put('progress',{id:key,status:key===old?'studying':'seen',firstSeen:time,lastSeen:time,
          changedAt:key===old?3:0,lastExampleId:ex,additional:key===old,streak:1,recent:[],translations:[]});
        tx.put('encounters',{...t.examples.get(ex),meaningId:key,lastSeen:time});
      }
      tx.put('state',{id:'selection',ids:[old,id]});
    });
    for(let i=0;i<2;i++){
      const session=await Learning.connect(data,saved);
      const view=await session.dictionary();
      assert.equal((await session.rows('progress')).length,1);
      assert.equal(view.card(id).status,'studying');
      assert.equal(view.card(id).selected,true);
      assert.deepEqual(view.eligible(id,'1',{exampleId:'nina.12.50.work.verb'}).translationIds,['work.verb.ru']);
      assert.deepEqual(view.eligible(id,'1',{exampleId:'nina.12.48.work.properties'}).translationIds,['work.verb.ru','work.properties.ru.1']);
    }
  }
  assert.equal(all.search('SAW')[0].id,'see');
  assert.deepEqual(all.search('read')[0].meanings[0].formIds,['read.base','read.past','read.participle']);
  assert.equal(all.search('фотография')[0].id,'photo');
  assert.equal(all.card('read.sense').forms.find(f=>f.id==='read.past').voice.say,'red');
  assert.equal(all.card('read.sense').forms.find(f=>f.id==='read.base').voice.say,'reed');
  assert.equal(all.card('two.sense'),null);
  const count=id=>[...t.meanings.keys()].filter(m=>all.eligible(m,id).ready).length;
  assert.deepEqual(['1','2','3','4a','4b'].map(count),[283,243,243,101,101]);
  assert.equal([...t.meanings.keys()].filter(m=>all.eligible(m,'1').directions?.includes('audio-ru')).length,110);
  for (const b of t.boards.keys()) for (const id of ['4a','4b']) assert(all.board(b,id).ready,b);
  const short=structuredClone(data);
  short.training.items.find(i=>i.meaningId==='cinnamon.sense').choices['2'].pop();
  const partial=Dictionary.view(Catalog.create(short),fullProfile);
  assert.equal(partial.eligible('cinnamon.sense','2').reason,'invalidChoices');
  assert(partial.eligible('cinnamon.sense','3').ready);
  assert(partial.eligible('cinnamon.sense','1').ready);
  // Синтетическая направленная связь проверяет видимость независимо от наполнения истории.
  const linked=structuredClone(data);
  linked.dictionary.synonyms.push({id:'test',confirmed:true,ends:['stick.sense','cinnamon.sense'],
    directions:[{from:'cinnamon.sense',show:true,contextIds:['lena.second']}]});
  const linkedCatalog=Catalog.create(linked);
  const both=Dictionary.view(linkedCatalog,fullProfile);
  assert.equal(both.card('cinnamon.sense').synonyms[0].id,'stick.sense');
  assert.deepEqual(both.card('stick.sense').synonyms,[]);
  for (const hidden of ['lena.second','stick.sense']) {
    const subset=Dictionary.view(linkedCatalog,{...fullProfile,encounters:fullProfile.encounters.filter(e=>
      e.id!==hidden && e.meaningId!==hidden)});
    assert.deepEqual(subset.card('cinnamon.sense').synonyms,[]);
  }
  console.log('Проверено ядро словаря: открытие по репликам, поиск, формы, конструкции, личные отметки, выбор и пригодность для пяти упражнений.');
}
checkDictionary().catch(error=>{console.error(error);process.exitCode=1;});
