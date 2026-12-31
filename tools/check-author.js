const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {learningData}=require('./learning-data');
const {workspace}=require('./author');
const A=require('../apps/editor/author-model');
const R=require('../apps/editor/reference');
const P=require('../apps/editor/material-package');
const {town,root,readTown,revision}=require('./project');
const location=path.join(root,'tests/import/packages');
function file(name,relative){
  const b=fs.readFileSync(path.join(location,name));
  return {name,path:relative,size:b.length,arrayBuffer:()=>b};
}
async function check(){
  const state=A.initial(learningData(),readTown()),packages=new Map();
  const replacement=await P.read([file('../inputs/result-source.json')]);
  assert.equal(A.prepareImport(state,replacement,new Map()).operation.changes[0].to,43);
  {
    const draft=structuredClone(state),h=draft.training;
    const item=h.items.find(i=>i.meaningId==='oven.sense');
    const errors=()=>A.inspect(draft).filter(i=>i.type==='training' && i.key===item.meaningId).map(i=>i.field);
    assert.deepEqual(errors(),[]);
    const original=item.choices['2'][0];
    item.choices['2'][0]='alt.adjective.fresh';
    assert.deepEqual(errors(),['choices.2']);
    item.choices['2'][0]=original;
    const option=A.get(h.options,original);
    option.en='ovens';
    assert.deepEqual(errors(),['choices.2','choices.3']);
    option.en='fridge';
    item.formId='missing';
    assert.deepEqual(errors(),['formId']);
  }
  {
    const d=state.dictionary,lines=A.sources(state.town);
    const hit=id=>{
      const x=A.get(d.examples,id),m=A.get(d.meanings,x.meaningId);
      const line=x.source && A.get(lines,A.sourceId(x.source));
      const [spans]=A.exampleHighlights(A.get(d.entries,m.entryId),x,line);
      return {line,spans};
    };
    const first=hit('nina.12.46.i'),second=hit('nina.12.46.i.2');
    assert.equal(first.spans.en.start,first.line.en.indexOf('I'));
    assert.equal(second.spans.en.start,first.line.en.lastIndexOf('I'));
    assert.notEqual(first.spans.en.start,second.spans.en.start);
    assert.equal(first.spans.ru,null);
    const binding=A.get(d.examples,'nina.12.46.i.2');
    A.checkSourceMark(d,second.line,binding,{en:'I',occurrence:2});
    assert.throws(()=>A.checkSourceMark(d,second.line,binding,{en:'I',occurrence:1}),/уже связано/);
    assert.throws(()=>A.checkSourceMark(d,second.line,binding,{en:'I',occurrence:3}),/вхождений/);
    const duplicate=structuredClone(state);
    A.get(duplicate.dictionary.examples,binding.id).occurrence=1;
    assert(A.inspect(duplicate).some(i=>i.type==='example' && i.key===binding.id && i.field==='occurrence'));
    const {line,spans}=hit('nina.12.48.i.me');
    assert.equal(line.ru.slice(spans.ru.start,spans.ru.end),'мне');
    const example=A.get(d.examples,'practice.nina.work-person'),entry=A.get(d.entries,'work');
    const mark=en=>A.exampleHighlights(entry,{...example,en});
    assert.deepEqual(mark('Work at the library.'),[{en:{start:0,end:4},ru:null}]);
    assert.deepEqual(mark('A worker.'),[]);
    assert.deepEqual(mark('I work at work.'),[]);
    assert.deepEqual(A.exampleHighlights({en:'a.b'},{en:'axb'}),[]);
    const draft=structuredClone(state),practice=A.get(draft.dictionary.examples,example.id);
    practice.en='I work with people who work from home.';
    practice.ru='Я работаю с людьми, которые работают из дома.';
    practice.markup={en:'work',occurrence:2,ru:'работают',ruOccurrence:1};
    const [chosen]=A.exampleHighlights(entry,practice);
    assert.equal(chosen.en.start,practice.en.lastIndexOf('work'));
    assert.equal(chosen.ru.start,practice.ru.indexOf('работают'));
    const invalid=()=>A.inspect(draft).some(i=>i.type==='example' && i.key===practice.id && i.level==='critical');
    assert(!invalid());
    draft.releaseIds=[entry.id];
    assert.deepEqual(A.get(A.release(state,draft).dictionary.examples,practice.id),practice);
    const single=practice.markup;
    practice.markup=[{en:'work',occurrence:1,ru:'работаю',ruOccurrence:1},single];
    assert(!invalid());
    const pairs=A.exampleHighlights(entry,practice);
    assert.deepEqual(pairs.map(h=>[h.en.start,practice.ru.slice(h.ru.start,h.ru.end)]),
      [[practice.en.indexOf('work'),'работаю'],[practice.en.lastIndexOf('work'),'работают']]);
    assert.deepEqual(A.release(state,draft).dictionary.examples.filter(x=>x.id===practice.id),[practice]);
    practice.markup.push({en:'work',occurrence:1});
    assert(invalid());
    practice.markup=[];
    assert(invalid());
    practice.markup=single;
    practice.markup.ruOccurrence=2;
    assert(invalid());
    delete practice.markup.ru;
    delete practice.markup.ruOccurrence;
    assert.equal(A.exampleHighlights(entry,practice)[0].ru,null);
    practice.en='I work at the library.';
    assert.deepEqual(A.exampleHighlights(entry,practice),[]);
    assert(invalid());
    delete practice.markup;
    assert(!invalid());
  }
  {
    const draft=structuredClone(state),d=draft.dictionary;
    const dir={from:'work.verb.sense',show:true,accept8:false,translationIds:['work.verb.ru'],contextIds:['nina.12.50.work.verb']};
    d.synonyms.push({id:'test.syn',ends:[dir.from,'work.sense'],confirmed:false,directions:[dir]});
    const sound={id:'test.hom',answer:'test',meaningId:dir.from,formId:'work.verb.base',exampleId:dir.contextIds[0],confirmed:false};
    d.homophones.push(sound);
    const problems=()=>A.inspect(draft).filter(i=>['test.syn','test.hom'].includes(i.key)).map(i=>i.type);
    assert.deepEqual(problems(),[]);
    dir.contextIds=['practice.nina.work-person'];
    sound.exampleId='nina.12.46.i';
    assert.deepEqual(problems(),['synonym','homophone']);
    dir.contextIds=[];dir.translationIds=['ground.ru'];
    sound.exampleId=undefined;sound.formId='i.base';
    assert.deepEqual(problems(),['synonym','homophone']);
  }
  {
    const draft=structuredClone(state),d=draft.dictionary;
    const pattern=A.get(d.entries,'request-items');
    const slot=pattern.slots[0];
    draft.releaseIds=[pattern.id];
    d.topics.push({id:'extra-parent',name:'Новая тема'},{id:'extra-child',parentId:'extra-parent',name:'Новая подтема'});
    slot.topicIds=['extra-child',...A.get(d.meanings,slot.meaningIds[0]).topicIds];
    const release=A.release(state,draft);
    assert(A.get(release.dictionary.topics,'extra-parent'));
    assert(A.get(release.dictionary.topics,'extra-child'));
    const invalid=()=>A.inspect(draft).some(i=>i.entryId===pattern.id && i.field==='slots');
    assert(!invalid());
    slot.topicIds.push('missing');
    assert(invalid());
  }
  {
    const draft=structuredClone(state),d=draft.dictionary;
    const verb=A.get(d.meanings,'work.verb.sense'),[main,device]=verb.translations;
    const examples=d.examples.filter(x=>x.meaningId===verb.id);
    const oven='nina.12.48.work.properties',test='practice.nina.work-device',person='practice.nina.work-person';
    assert.deepEqual(device.exampleIds,[oven,test]);
    A.setTranslationExample(main,examples,person,false);
    assert.deepEqual(main.exampleIds,examples.filter(x=>x.id!==person).map(x=>x.id));
    assert.deepEqual(device.exampleIds,[oven,test]);
    A.setTranslationExample(main,examples,person,true);
    assert(!Object.hasOwn(main,'exampleIds'));
    A.setTranslationExample(device,examples,test,false);
    assert.deepEqual(device.exampleIds,[oven]);
    A.setTranslationExample(device,examples,oven,false);
    assert.deepEqual(device.exampleIds,[]);
    assert.equal(device.practice,true);
    assert(!Object.hasOwn(main,'exampleIds'));
    assert(!A.inspect(draft).some(i=>i.field==='translations' && i.meaningId===verb.id));
    A.setTranslationExample(device,examples,oven,true);
    assert.deepEqual(device.exampleIds,[oven]);
    A.removeExample(d,A.get(examples,oven));
    A.sync(draft);
    assert.deepEqual(device.exampleIds,[]);
    assert(!A.inspect(draft).some(i=>i.field==='translations' && i.meaningId===verb.id));
    assert(!Object.hasOwn(main,'exampleIds'));
  }
  {
    const d=state.dictionary;
    assert.deepEqual(A.duplicates(d),[]);
    const base=A.get(d.meanings,'work.verb.sense');
    const added={...structuredClone(base),id:'copy.work',topicIds:['food'],translations:[
      {id:'copy.primary',ru:'  РАБОТАТЬ ',primary:true,practice:true,display:true},
      {id:'copy.alt',ru:'трудиться',primary:false,practice:true,display:true}]};
    const changes=[
      ['meaning',added],
      ['example',{id:'copy.example',en:'They work.',ru:'Они работают.',meaningId:added.id,formId:base.formIds[0]}],
      ['option',{id:'copy.option',meaningId:added.id,translationId:'copy.primary'}],
      ['training',{meaningId:added.id,cards:['en-ru'],translationIds:['copy.primary','copy.alt'],exampleIds:[]}]
    ].map(([type,value])=>({type,id:type,key:value.id??value.meaningId,value}));
    const pack={p:{kind:'partial',changes,dependencies:[]},assets:new Map()};
    assert.throws(()=>A.apply(state,pack,new Map()),/совпадения/);
    const draft=A.prepareImport(state,pack,new Map()).next;
    const [match]=A.duplicates(draft.dictionary);
    assert.equal(match.keep,base.id);
    assert(A.inspect(draft).some(x=>x.field==='duplicate'&&x.level==='critical'));
    const kept=A.resolveDuplicate(draft,match,'exception');
    assert.equal(A.duplicates(kept.dictionary).length,0);
    assert.equal(A.duplicates(A.release(state,{...kept,releaseIds:['work']}).dictionary).length,0);
    const merged=A.resolveDuplicate(draft,match,'merge');
    assert.equal(merged.dictionary.meanings.length,d.meanings.length);
    assert.equal(A.get(merged.dictionary.examples,'copy.example').meaningId,base.id);
    assert.equal(A.get(merged.training.options,'copy.option').translationId,'work.verb.ru');
    assert.equal(A.get(merged.training.options,'copy.option').meaningId,base.id);
    const m=A.get(merged.dictionary.meanings,base.id);
    assert(m.topicIds.includes('food') && m.topicIds.includes('work') && m.topicIds.includes('properties'));
    assert.equal(m.translations.length,3);
    assert(merged.training.items.find(x=>x.meaningId===base.id).translationIds.includes('copy.alt'));
    assert.equal(merged.training.items.length,state.training.items.length);
    assert.equal(A.duplicates(merged.dictionary).length,0);
    assert(!A.inspect(merged).some(x=>x.level==='critical'));
    assert.equal(base.translations.length,2);
    added.groupId='work.noun';
    assert.equal(A.duplicates(A.apply(state,pack,new Map()).next.dictionary).length,0);
  }
  {
    const training={items:[{translationIds:['item']}],options:[{translationId:'option'}],
      pairs:[{translationIds:['pair']}],materials:[{translationIds:['material']},{translationId:'target'},
        {settings:{translationIds:['settings']}}]};
    for(const id of ['item','option','pair','material','target','settings'])
      assert.equal(A.translationInTraining(training,id),true,id);
    assert.equal(A.translationInTraining(training,'free'),false);
    const id='ground-cinnamon.powder',other='ground-cinnamon.ru';
    const draft=structuredClone(state);
    const links=()=>A.translationLinks(draft.training,id);
    assert.deepEqual(links().map(link=>link.kind),['item','pair']);
    const [item,pair]=links();
    assert.equal(draft.training.boards.filter(b=>b.meaningIds.includes(pair.row.meaningId)).length,3);
    A.replaceTranslationLink(pair.row,id,other);
    assert.deepEqual(pair.row.translationIds,[other]);
    assert.deepEqual(links().map(link=>link.kind),['item']);
    A.replaceTranslationLink(item.row,id,other);
    assert.equal(A.translationInTraining(draft.training,id),false);
    assert.equal(A.translationInTraining(state.training,id),true);
    const option=A.get(draft.training.options,'ref.shelf.sense');
    A.replaceTranslationLink(option,'shelf.ru','shelf.ru.1');
    assert.equal(A.translationLinks(draft.training,'shelf.ru.1')[0].kind,'option');
    const material={meaningId:item.row.meaningId,exerciseId:'8',settings:{translationIds:[id,other]},translationIds:[id]};
    draft.training.materials=[material];
    assert.deepEqual(links(),[{kind:'material',row:material}]);
    A.replaceTranslationLink(material,id,other);
    assert.deepEqual(material.settings.translationIds,[other]);
    assert.equal(links().length,0);
    draft.releaseIds=['shelf','ground-cinnamon'];
    const released=A.release(state,draft);
    assert.equal(A.get(released.training.options,option.id).translationId,'shelf.ru.1');
    assert.deepEqual(released.training.materials,[material]);
  }
  {
    const d=state.dictionary;
    const earth=A.get(d.meanings,'ground.earth');
    const meaning=structuredClone(d.meanings.find(m=>m.entryId==='ground-cinnamon'));
    const [first,second]=meaning.translations;
    const order=view=>view.rows.map(t=>t.id);
    const opened=A.cardTranslations(meaning);
    first.primary=false;second.primary=true;
    assert.deepEqual(order(A.cardTranslations(meaning,opened)),[first.id,second.id]);
    const returned=A.cardTranslations(meaning,A.cardTranslations(earth,opened));
    assert.deepEqual(order(returned),[second.id,first.id]);
    const edited=structuredClone(meaning);
    edited.translations[0].primary=true;edited.translations[1].primary=false;
    edited.translations.push({...first,id:'extra'});
    const rerendered=A.cardTranslations(edited,returned);
    assert.deepEqual(order(rerendered),[second.id,first.id,'extra']);
    assert.equal(rerendered.rows[0],edited.translations[1]);
    assert.deepEqual(edited.translations.map(t=>t.id),[first.id,second.id,'extra']);
    edited.translations.splice(1,1);
    assert.deepEqual(order(A.cardTranslations(edited,rerendered)),[first.id,'extra']);
  }
  {
    const d=state.dictionary;
    const [ground,earth]=d.meanings.filter(m=>m.entryId==='ground');
    const items=[{m:ground,rank:0},{m:earth,rank:0}];
    assert.equal(A.preferredMeaning(items).id,'ground.sense');
    assert.equal(A.preferredMeaning(items,earth.id).id,'ground.earth');
    assert.equal(A.preferredMeaning(items,'removed'),ground);
    assert.equal(A.preferredMeaning([items[0]],earth.id),ground);
    const apple=d.meanings.find(m=>m.entryId==='apple'),cinnamon=d.meanings.find(m=>m.entryId==='cinnamon');
    const row=m=>({e:{id:m.entryId},items:[{m,rank:0}]});
    const rows=[row(apple),{e:{id:'ground'},items},row(cinnamon)];
    const last={ground:earth.id};
    const visit=A.reviewNeighbors;
    assert.deepEqual(visit(rows,ground),{previous:apple,next:cinnamon});
    assert.deepEqual(visit(rows,apple,'entries',last),{previous:undefined,next:earth});
    assert.deepEqual(visit(rows,apple,'meanings',last),{previous:undefined,next:ground});
    assert.deepEqual(visit(rows,ground,'meanings'),{previous:apple,next:earth});
    assert.deepEqual(visit(rows,earth,'meanings'),{previous:ground,next:cinnamon});
    for(const mode of ['entries','meanings']){
      assert.deepEqual(visit(rows,cinnamon,mode,last),{previous:earth,next:undefined});
      assert.deepEqual(visit([row(apple)],apple,mode),{previous:undefined,next:undefined});
      assert.deepEqual(visit([row(apple)],earth,mode,last,[apple,ground,earth]),{previous:apple,next:undefined});
      assert.deepEqual(visit([row(apple)],earth,mode),{next:apple});
    }
    assert.deepEqual(visit([rows[1]],ground,'entries'),{previous:undefined,next:undefined});
    assert.deepEqual(visit([rows[1]],ground,'meanings'),{previous:undefined,next:earth});
    assert.deepEqual(visit([],ground,'entries'),{});
    const order=[apple,ground,earth,cinnamon];
    assert.deepEqual(visit([row(apple),row(earth),row(cinnamon)],ground,'meanings',last,order),{previous:apple,next:earth});
    assert.deepEqual(visit([row(apple),row(cinnamon)],ground,'entries',last,order),{previous:apple,next:cinnamon});
    items[1].rank=2;
    assert.equal(visit(rows,apple,'entries',last).next,ground);
    assert.equal(visit(rows,cinnamon,'entries',last).previous,ground);
    assert.equal(A.preferredMeaning(items,earth.id),ground);
    assert.equal(A.preferredMeaning(items.slice().reverse(),earth.id),ground);
    const broken=structuredClone(state);
    A.get(broken.dictionary.meanings,earth.id).translations[0].ru='';
    const issue=A.inspect(broken).find(i=>i.meaningId===earth.id && i.field==='translations');
    assert(issue);
    assert.equal(A.entryMeaning(d,'ground',ground.id,issue),earth);
    assert.equal(A.entryMeaning(d,'ground',ground.id,{type:'form',key:earth.formIds[0]}),earth);
    assert.equal(A.entryMeaning(d,'ground',earth.id,{type:'voice',key:ground.voiceId}),earth);
    assert.equal(A.entryMeaning(d,'ground',earth.id),earth);
  }
  const lines=new Map(A.sources(state.town).map(l=>[l.id,l]));
  const categories=A.categoryIndex(state,lines);
  const topics=A.filterTopics(state.dictionary.topics);
  const direct=topics.find(t=>t.parentId==='food' && t.filterLabel);
  assert.equal(direct.name,'Без подтемы');
  assert(!state.dictionary.topics.some(t=>t.id===direct.id));
  const directFood=categories.get('topic:'+direct.id);
  assert.equal(directFood.entries.size,12);
  assert(directFood.entries.has('tea'));
  assert(!directFood.entries.has('apple-pie'));
  const tree=A.topicSelection(topics,['shopping']);
  assert.deepEqual(tree.toggle('food',true),['shopping','food']);
  for(const id of ['food','fruit','cooking','spices',direct.id]){
    assert.deepEqual(tree.status(id),{checked:true,partial:false});
  }
  const partialTopics=tree.toggle('cooking',false);
  assert.deepEqual(new Set(partialTopics),new Set(['shopping','fruit','spices',direct.id]));
  const restoredTree=A.topicSelection(topics,partialTopics);
  assert.deepEqual(restoredTree.status('food'),{checked:false,partial:true});
  assert.deepEqual(restoredTree.toggle('cooking',true),['shopping','food']);
  assert.deepEqual(restoredTree.toggle('food',false),['shopping']);
  assert.deepEqual(restoredTree.status('spices'),{checked:false,partial:false});
  assert.deepEqual(restoredTree.toggle('spices',true),['shopping','spices']);
  assert.deepEqual(restoredTree.toggle('food',true),['shopping','food']);
  const assigned=structuredClone(state);
  assigned.dictionary.meanings.find(m=>m.entryId==='tea').topicIds.push('fruit');
  const updatedIndex=A.categoryIndex(assigned,lines);
  assert.equal(updatedIndex.get('topic:'+direct.id).entries.size,11);
  assert.deepEqual(updatedIndex.get('topic:food'),categories.get('topic:food'));
  for(const [key,entries,meanings] of [['topic:quantity',8,10],['topic:numbers',26,28],['topic:spices',7,7]]){
    const category=categories.get(key);
    assert.deepEqual([category.entries.size,category.meanings.size],[entries,meanings],key);
  }
  const repeated=structuredClone(state);
  const example=repeated.dictionary.examples.find(e=>e.source);
  repeated.dictionary.examples.push({...example,id:'check.repeated'});
  const quantity=repeated.dictionary.meanings.find(m=>m.topicIds.includes('quantity'));
  quantity.topicIds.push('numbers');
  assert.deepEqual(A.categoryIndex(repeated,lines),categories);
  const names=fs.readdirSync(location);
  for(const name of names){
    const files=name.endsWith('.zip')||name.endsWith('.json')?[file(name)]:
      fs.readdirSync(path.join(location,name),{recursive:true}).filter(p=>fs.statSync(path.join(location,name,p)).isFile())
        .map(p=>file(name+'/'+p,p.split(path.sep).join('/')));
    const pack=await P.read(files),id=Number(name.slice(0,2));
    if(packages.has(id))assert.deepEqual(pack,packages.get(id));
    packages.set(id,pack);
  }
  assert.equal(packages.size,16);
  const apply=(s,n,choices=[])=>A.apply(s,packages.get(n),new Map(choices));
  const result=(s,n)=>A.compare(s,packages.get(n)).map(i=>i.status);
  const pear=apply(state,1);
  assert.equal(pear.accepted,4);
  const ref=require('./reference-data').referenceData(pear.next.dictionary);
  assert.equal(ref.meanings.filter(m=>m.id==='pear.noun.sense').length,1);
  assert.equal(apply(pear.next,1).accepted,0);
  assert.throws(()=>apply(state,1,[['sense','hold']]),/зависим/);
  const changed=apply(state,2).next;
  const malformed=structuredClone(packages.get(2));
  malformed.p.changes[0].value=['не строка'];
  assert.throws(()=>A.apply(state,malformed,new Map()),/структуру значения/);
  const brokenBoard=structuredClone(state);
  const board=brokenBoard.training.boards[0];
  board.meaningIds[1]=board.meaningIds[0];
  assert(A.inspect(brokenBoard).some(i=>i.type==='board' && i.key===board.id));
  assert(!A.inspect(state).some(i=>i.level==='error'));
  {
    const sample=structuredClone(state);
    const m=A.get(sample.dictionary.meanings,'ground.earth');
    sample.dictionary.examples=sample.dictionary.examples.filter(e=>e.meaningId!==m.id);
    sample.dictionary.homophones.push({id:'invalid.sound',meaningId:m.id,answer:''});
    sample.dictionary.synonyms.push({id:'broken.link',ends:['missing',m.id],directions:[]});
    delete A.get(sample.dictionary.entries,m.entryId).voices[0].ipa;
    const problems=A.inspect(sample).filter(i=>i.entryId===m.entryId);
    assert.deepEqual(problems.filter(i=>!i.meaningId).map(i=>i.type),['voice']);
    assert.equal(A.cardSection(problems.find(i=>i.type==='voice')),'forms');
    assert.equal(A.cardSection(problems.find(i=>i.field==='examples')),'examples');
    assert.equal(A.cardSection(problems.find(i=>i.type==='homophone')),'links');
    assert.equal(A.cardSection({type:'meaning',field:'topicIds'}),'topics');
    assert.equal(A.cardSection({type:'meaning',field:'slots'}),'special');
    assert.equal(A.cardSection({type:'meaning',field:'parts'}),'special');
    assert.equal(A.cardSection({type:'meaning',field:'translations'}),'properties');
    assert.equal(A.cardSection({type:'training',field:'choices.2'}),'training');
    assert.equal(A.cardSection({type:'example',field:'en'}),'examples');
    assert.equal(A.cardSection({type:'entry',field:'en'}),'properties');
    for(const key of ['invalid.sound','broken.link'])assert.equal(problems.find(i=>i.key===key).meaningId,m.id);
    assert(!problems.some(i=>i.meaningId==='ground.sense'));
  }
  assert.equal(A.get(A.tables(changed).translation,'ground-cinnamon.powder').ru,'порошок корицы');
  const manual=structuredClone(state);
  A.get(A.tables(manual).translation,'ground-cinnamon.powder').ru='Мой перевод';
  assert.deepEqual(result(manual,3),['add','update','conflict']);
  const mixed=apply(manual,3,[['tts','revise']]);
  assert.equal(mixed.accepted,1);
  assert.equal(A.get(A.tables(mixed.next).translation,'ground-cinnamon.powder').ru,'Мой перевод');
  const gaps=apply(state,4).next,choices=apply(gaps,5).next;
  assert.deepEqual(A.entryChanges(state,changed),new Map([['ground-cinnamon',new Set(['Переводы'])]]));
  assert.deepEqual(A.entryChanges(state,gaps),new Map([['cinnamon',new Set(['Транскрипция','Неверные варианты'])]]));
  assert(A.entryChanges(state,pear.next).get('pear').has('Новая запись'));
  {
    const draft=structuredClone(changed);
    draft.edits.ground={source:'manual'};
    assert.equal(A.entryChanges(changed,draft).size,0);
    const meanings=draft.dictionary.meanings.filter(m=>m.entryId==='ground');
    const originals=structuredClone(meanings);
    meanings[0].note='Уточнение';
    meanings[1].level=meanings[1].level==='A2'?'B1':'A2';
    assert.deepEqual(A.entryChanges(changed,draft),new Map([['ground',new Set(['Пометка значения','Уровень'])]]));
    draft.dictionary.meanings=draft.dictionary.meanings.map(m=>originals.find(o=>o.id===m.id)??m);
    assert.equal(A.entryChanges(changed,draft).size,0);
  }
  const levels=s=>A.inspect(s).filter(i=>i.entryId==='cinnamon').map(i=>i.level).sort();
  assert.deepEqual(levels(gaps),['error','warning']);
  assert.deepEqual(levels(choices),['warning']);
  assert.deepEqual(levels(apply(choices,6).next),[]);
  const broken=apply(state,7).next;
  const jump=A.inspect(broken).find(i=>i.level==='critical');
  assert.deepEqual(jump.source,{kind:'quest',id:42,node:136,answer:56});
  assert.equal(A.current(broken,jump).to,999999);
  const complete=apply(state,8).next,partial=apply(state,9).next;
  {
    const host=A.get(complete.town.people,9001);
    assert.equal(host.placements[0].id,state.town.next.placements);
    assert.equal(complete.town.next.placements,host.placements[0].id+1);
    assert.equal(apply(complete,8).accepted,0);
    const incoming=structuredClone(packages.get(8));
    const rules=incoming.p.changes.find(c=>c.type==='person').value.placements;
    const explicit=state.town.next.placements+100;
    rules.push({...structuredClone(rules[0]),id:explicit});
    const imported=A.apply(state,incoming,new Map()).next.town;
    assert.deepEqual(A.get(imported.people,9001).placements.map(r=>r.id),[explicit+1,explicit]);
    assert.equal(imported.next.placements,explicit+2);
    rules[0].id=explicit;
    assert.throws(()=>A.apply(state,incoming,new Map()),/повторный ID/);
    rules[0].id=state.town.people[0].placements[0].id;
    assert.throws(()=>A.apply(state,incoming,new Map()),/ID/);
    const patch={p:{kind:'patch',dependencies:[],changes:[{id:'move',type:'person',key:9001,
      field:'placements',baseVersion:1,base:host.placements,value:[{...host.placements[0],priority:9}]}]}};
    const updated=A.apply(complete,patch,new Map()).next;
    assert.equal(A.get(updated.town.people,9001).placements[0].id,host.placements[0].id);
    assert.equal(updated.town.next.placements,complete.town.next.placements);
    delete patch.p.changes[0].value[0].id;
    assert.throws(()=>A.apply(complete,patch,new Map()),/сохраните ID/);
  }
  const onlyPear=A.release(state,{...apply(partial,1).next,releaseIds:['pear']});
  assert(!A.get(onlyPear.town.groups,9001));
  assert(A.get(onlyPear.dictionary.entries,'pear'));
  assert.equal(A.inspect(partial).filter(i=>i.field==='sha256').length,2);
  town.validate(structuredClone(partial.town),state.town,true);
  assert.throws(()=>apply(state,10),/зависимости/);
  const restored=apply(partial,10).next;
  assert(A.same(restored,complete));
  assert.equal(apply(restored,10).accepted,0);
  const updated=apply(restored,11).next;
  assert.equal(A.get(A.tables(updated).node,9001).phrase.ru,'Взгляни на эту фотографию.');
  assert(!A.inspect(updated).some(i=>i.level==='critical'));
  assert.equal(apply(state,12).next.town.album.length,town.album(state.town).length+1);
  assert.deepEqual(result(state,13),['unknown']);
  assert.throws(()=>apply(state,14),/Повтор/);
  const split=apply(apply(manual,9).next,15);
  assert.equal(split.accepted,1);
  assert.deepEqual(result(split.next,15),['same','conflict']);
  const ground=A.get(A.tables(manual).voice,'ground.us');
  ground.ipa='/test/';
  assert.deepEqual(result(manual,16),['conflict']);
  delete ground.ipa;assert.equal(apply(manual,16).accepted,1);
  const translationDraft=structuredClone(state);
  const targetMeaning=A.get(translationDraft.dictionary.meanings,'ground-cinnamon.sense');
  const extraTranslation={id:'extra.test',ru:'  МОЛОТАЯ   Корица  ',primary:false,practice:false,display:true};
  targetMeaning.translations.push(extraTranslation);
  const groups=A.duplicateTranslations(targetMeaning);
  assert.deepEqual(groups,[[targetMeaning.translations[0],extraTranslation]]);
  assert.equal(A.duplicates(translationDraft.dictionary).length,0);
  const repeatIssue=A.inspect(translationDraft).find(i=>i.field==='duplicateTranslations');
  assert.equal(repeatIssue.level,'critical');
  assert.equal(repeatIssue.meaningId,targetMeaning.id);
  assert.equal(A.cardSection(repeatIssue),'properties');
  assert.deepEqual(A.duplicateTranslations({translations:['','  ','два','ДВА!'].map(ru=>({ru}))}),[]);
  assert.deepEqual(A.duplicateTranslations({translations:['а','б','а','Б','А'].map(ru=>({ru}))}).map(g=>g.length),[3,2]);
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'town-author-'));
  try{
    for(const name of ['town.json','dictionary/nina.json','training/nina.json']){
      const dest=path.join(folder,'content',name);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(path.join(root,'content',name),dest);
    }
    const server=workspace(folder),initial=server.load();
    const saved=server.save({...initial,state:partial});
    assert.equal(server.save({...initial,state:state}),null);
    assert.deepEqual(server.load().live.town,initial.live.town);
    assert.throws(()=>server.save({...saved,state:{...partial,phase:'ready'},publish:true}),/Ожидается/);
    assert.throws(()=>server.save({...saved,state:{...translationDraft,phase:'ready'},publish:true}),/повторяется перевод/);
    extraTranslation.ru='порошок корицы';
    assert(!A.inspect(translationDraft).some(i=>i.level==='critical'));
    const ready=server.save({...saved,state:{...updated,phase:'ready'}});
    assert.throws(()=>server.save({...ready,state:{...changed,phase:'ready'},publish:true}),/после проверки/);
    const published=server.save({...ready,state:{...updated,phase:'ready'},publish:true});
    assert.equal(published.base,server.load().base);
    assert.equal(server.load().saved.state.phase,'published');
    // Незадействованная форма не мешает выпуску и остаётся в черновике до публикации.
    const draft=structuredClone(server.load().saved.state),d=draft.dictionary;
    const {entry,group,m}=R.manual('sand','noun');
    m.translations[0].ru='песок';m.topicIds=[d.topics[0].id];
    d.entries.push(entry);d.meanings.push(m);
    const plural=group.forms.find(f=>f.features.includes('plural'));
    const invalid=()=>A.inspect(draft).some(i=>i.key===plural.id && i.level==='critical');
    assert(invalid());
    R.setGrammar(group,m,['uncountable']);
    assert(!invalid());
    const next=A.release(server.load().live,draft);
    assert.equal(A.get(next.dictionary.entries,entry.id).groups[0].forms.length,1);
    assert.equal(group.forms.length,2);
    const other=R.manual('sand','noun',entry).m;
    d.meanings.push(other);
    assert(invalid());
    d.meanings.pop();
    draft.phase='ready';draft.releaseIds=[entry.id];
    const review=server.save({...published,state:draft});
    assert.equal(A.get(review.saved.state.dictionary.entries,entry.id).groups[0].forms.length,2);
    server.save({...review,state:draft,publish:true});
    const after=server.load(),word=A.get(after.live.dictionary.entries,entry.id);
    assert.equal(word.groups[0].forms.length,1);
    assert(!A.get(word.voices,plural.voiceId));
    assert.deepEqual(A.get(after.saved.state.dictionary.entries,entry.id),word);
    const edited=structuredClone(after.saved.state),oldForm=A.get(edited.dictionary.entries,entry.id).groups[0].forms[0];
    oldForm.en='';
    A.get(edited.dictionary.meanings,m.id).formIds=[];
    assert(A.inspect(edited,after.live).some(i=>i.type==='form' && i.key===oldForm.id && i.level==='critical'));

    const separate=path.join(folder,'separate');
    fs.cpSync(path.join(folder,'content'),path.join(separate,'content'),{recursive:true});
    const isolated=workspace(separate);
    checkStoryChanges(isolated,isolated.load());
    const sample=server.load().live.town,version=revision(sample);
    const placementId=town.addPlacement(sample,52,10,{owner:'quests',period:'after',after:38,priority:3});
    const savedRule=town.byId(town.byId(sample.people,10).placements,placementId);
    assert.ok(server.saveTown({revision:version,data:sample}));
    const opened=server.load().live.town;
    assert.deepEqual(town.byId(town.byId(opened.people,10).placements,placementId),savedRule);
    const invalidOwner=structuredClone(opened);
    town.byId(town.byId(invalidOwner.people,10).placements,placementId).owner.id=99999;
    assert.throws(()=>server.saveTown({revision:revision(opened),data:invalidOwner}),/владелец/);
    assert.deepEqual(server.load().live.town,opened);
    const operations=require('../apps/editor/town-operations');
    let story=opened;
    const newCards={};
    for(const kind of ['quest','fact','mail','sms']){
      const request={kind,group:6,name:'Проверка · '+kind,person:10,scene:11};
      if(kind==='mail')request.target=newCards.quest;
      if(kind==='sms')Object.assign(request,{gate:'quest',after:newCards.fact});
      const plan=operations.prepareCard(story,request,1);
      newCards[kind]=plan.card.row.id;
      story=operations.commitCard(story,plan,1).next;
    }
    assert(server.saveTown({revision:revision(opened),data:story}));
    const reloaded=server.load().live.town;
    assert.equal(town.byId(reloaded.mail,newCards.mail).target,newCards.quest);
    assert.deepEqual(town.byId(reloaded.sms,newCards.sms).when,{quest:newCards.fact,stage:'done'});
    assert.deepEqual(town.storyScope(reloaded,1),town.storyScope(opened,1));
    assert.deepEqual(town.storyScope(reloaded,6),town.storyScope(story,6));
    assert.equal(town.storyScope(reloaded,6).cards.length,town.storyScope(opened,6).cards.length+4);
    // Составная правка проходит сохранение черновика и выпуск на временной копии.
    const stories=require('../apps/editor/town-story-operations');
    function publishStory(options){
      const current=server.load(),state=A.initial(current.live,current.live.town);
      const plan=stories.prepare(state,options,current.revision);
      assert.deepEqual(plan.blockers,[]);
      const next=stories.commit(state,plan,current.revision);
      next.phase='ready';
      const saved=server.save({...current,state:next});
      const reopened=server.load().saved.state;
      assert.deepEqual(reopened,next);
      assert(server.save({...saved,state:reopened,publish:true}));
      return server.load().live;
    }
    const origin=server.load().live;
    const double=publishStory({action:'copy',id:3,name:'Вторая встреча'});
    assert(double.dictionary.examples.length>origin.dictionary.examples.length);
    const restored=publishStory({action:'remove',id:double.town.groups.at(-1).id});
    assert.deepEqual(restored.dictionary,origin.dictionary);
    assert.deepEqual(restored.training,origin.training);
    assert.deepEqual({...restored.town,next:origin.town.next},origin.town);

  }finally{
    assert.equal(path.dirname(fs.realpathSync(folder)),fs.realpathSync(os.tmpdir()));
    assert(path.basename(folder).startsWith('town-author-'));
    fs.rmSync(folder,{recursive:true,force:true});
  }
  console.log('Проверен импорт 16 пакетов в редакторе, контроль версий и публикация на копии проекта.');
}
function checkStoryChanges(server,initial){
  const {live}=initial,original=live.town;
  const edit=()=>A.initial(live,original);
  const lost=state=>A.inspect(state,live).filter(i=>i.field==='reachability' && i.level==='critical');
  const saveTown=town=>server.saveTown({revision:revision(original),data:town});
  const invalidSource=edit();
  town.byId(invalidSource.town.groups,3).results[0].source=10;
  assert.throws(()=>saveTown(invalidSource.town),/Пропал путь/);
  assert.deepEqual(server.load(),initial);
  for(const id of [42,52]){
    const state=edit(),p=state.town;
    p.quests=p.quests.filter(q=>q.id!==id);
    const issues=lost(state);
    assert(issues.some(i=>i.type==='quest' && i.key===(id===42?43:53)),'Потерян путь после удаления №'+id);
    assert(issues.some(i=>i.type==='quest' && i.key===76),'Косвенная зависимость школьного звонка');
    assert(!issues.some(i=>i.key===id && i.type==='quest'));
    const report=A.removalImpact(original,p,state.dictionary);
    assert.equal(report.lost.length,issues.length);
    assert(report.presets.some(r=>r.id==='gallery-open'));
    assert.equal(report.sources.length,id===42?16:0);
    assert.throws(()=>saveTown(p),id===42?/пример/i:/№53/);
    assert.deepEqual(server.load(),initial);
  }
  const blocked=edit();
  // Карточки и предыстории сохранены, исчезла только команда принятия.
  const q=town.byId(blocked.town.quests,52);
  for(const n of q.dialog.nodes)for(const b of [n,...n.answers])
    b.commands=b.commands.filter(c=>!(c.type==='accept' && c.target===53));
  assert.throws(()=>saveTown(blocked.town),/№53/);
  const repaired=structuredClone(blocked);
  repaired.town.mail.push({...repaired.town.mail[0],id:town.take(repaired.town,'mail'),target:53});
  assert.deepEqual(lost(repaired),[]);
  const brokenText=edit();
  town.byId(brokenText.town.quests,42).dialog.nodes[0].answers[0].phrase.en='Is there cinnamon here?';
  assert.throws(()=>saveTown(brokenText.town),/пример/i);
  assert.deepEqual(server.load(),initial);
  assert.equal(server.saveTown({revision:'stale',data:original}),null);
  const draft=server.save({...initial,state:blocked});
  assert.deepEqual(server.load().live,live);
  blocked.phase='ready';
  const ready=server.save({...draft,state:blocked});
  assert.throws(()=>server.save({...ready,state:blocked,publish:true}),/№53/);
  assert.deepEqual(server.load().live,live);
  const example=live.dictionary.examples.find(e=>e.id==='nina.11.67.thanks');
  const added={...example,id:'barista.test.thanks',source:{kind:'quest',id:2,node:131}};
  blocked.dictionary.examples.push(added);
  A.sync(blocked);
  blocked.releaseIds=[town.byId(blocked.dictionary.meanings,added.meaningId).entryId];
  const partial=server.save({...ready,state:blocked});
  server.save({...partial,state:blocked,publish:true});
  const published=server.load();
  assert.deepEqual(published.live.town,original);
  assert(town.byId(published.live.dictionary.examples,added.id));
  assert(lost(published.saved.state).some(i=>i.key===53));
  const text=town.byId(repaired.town.quests,42).dialog.nodes[0].answers[0].phrase;
  text.en+='!';
  const written=saveTown(repaired.town);
  assert.equal(written.revision,revision(server.load().live.town));
  assert.deepEqual(server.load().live.dictionary,published.live.dictionary);
  assert.equal(saveTown(original),null);
  // У последней СМС нет зависимых шагов. Сравнение доступности само по
  // себе пропустило бы пустое ИЛИ у её единственного ответа.
  const current=server.load(),story=A.initial(current.live,current.live.town);
  const reply=town.byId(story.town.sms,7).dialog.nodes[0].answers[0];
  reply.when={any:[]};
  assert.throws(()=>server.saveTown({revision:written.revision,data:story.town}),/ни один ответ/);
  story.phase='ready';
  const withDeadEnd=server.save({...current,state:story});
  assert.throws(()=>server.save({...withDeadEnd,state:story,publish:true}),/ни один ответ/);
  assert.deepEqual(server.load().live,current.live);
  reply.when={flag:2};
  assert(A.inspect(story,current.live).some(i=>i.level==='warning' && i.field==='story.waitAnswer.node-368'));
  const pending=server.save({...withDeadEnd,state:story});
  assert.throws(()=>server.save({...pending,state:story,publish:true}),/продолжение/);
  story.continuations={[town.byId(story.town.sms,7).group]:{kind:'old'}};
  const waiting=server.save({...pending,state:story});
  assert(server.save({...waiting,state:story,publish:true}));
  assert.deepEqual(town.byId(server.load().live.town.sms,7).dialog.nodes[0].answers[0].when,{flag:2});
  console.log('Проверены защита маршрутов и примеров, сохранение черновика и независимый выпуск словарной записи.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
