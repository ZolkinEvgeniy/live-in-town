// Этап 5. Быстрый путь обязан вернуть те же объекты, поля и порядок замечаний.
const assert=require('node:assert/strict');
const {sample}=require('./bench-editor');
const A=require('../apps/editor/author-model');
const History=require('../apps/editor/editor-history');
const Stories=require('../apps/editor/town-story-operations');
const O=require('../apps/editor/town-operations');
const M=require('../apps/game/town-model');
const copy=structuredClone,get=M.byId;
function mixed(){
  const initial=sample(0),j=History.create(),snapshots=[initial];
  let s=copy(initial);
  j.reset(s);
  function step(label,options={}){
    j.record(s,{label,...options});
    assert.equal(j.peek(true).label,label);
    snapshots.push(copy(s));
  }
  const text=get(s.town.quests,43).dialog.nodes[0].phrase,group=Symbol();
  text.ru+='!';j.record(s,{area:'town',group});
  text.ru+='!';step('реплика',{area:'town',group});
  const m=s.dictionary.meanings[0],entry=m.entryId,field={area:'field',entry,group:Symbol()};
  m.spellings=['one'];s.edits[entry]={at:'1'};
  j.record(s,field);
  m.spellings.push('two');j.record(s,field);
  m.spellings[1]='second';s.edits[entry].at='2';step('поле',field);
  assert(JSON.stringify(j.peek(true)).length<800);
  const plan=O.prepare(s.town,[{id:2,group:3,from:13,to:43}],1);
  s.town=O.commit(s.town,plan,1).next;
  step('источник',{area:'town'});
  for(const item of s.dictionary.meanings.slice(0,12))item.level='A1';
  s.decisions.example={state:'later'};
  step('массовая правка');
  const story=Stories.prepare(s,{action:'copy',id:3,name:'Проверка отмены'},2);
  assert.deepEqual(story.blockers,[]);
  s=Stories.commit(s,story,2);step('копия');
  const card=O.prepareCard(s.town,{kind:'fact',group:3,name:'Контрольный факт'},3);
  s.town=O.commitCard(s.town,card,3).next;
  step('новая карточка',{area:'town'});
  const lesson=O.prepareExercise(s.town,{task:13,scene:9,name:'Ещё один выбор'},4);
  s.town=O.commitExercise(s.town,lesson,4);
  step('мини-игра',{area:'town'});
  s.history.unshift({id:'batch',changes:[{key:'entry'}]});
  s.dictionary.examples[0].ru='Тест';
  s.training.items[0].translationIds=[];
  s.town.name='Смешанный импорт';step('пакет');
  const next=copy(s.town.next);
  for(const back of [true,false]){
    const order=back?snapshots.slice(0,-1).reverse():snapshots.slice(1);
    for(const expected of order){
      s=j.replay(s,back);
      assert.deepEqual(s.town.next,next);
      assert.deepEqual({...s,town:{...s.town,next:expected.town.next}},expected);
    }
    assert(!j.peek(back));
  }
  s=j.replay(s,true);s.town.hero='Другой герой';
  assert.throws(()=>j.replay(s,true),/вне истории/);
  j.record(s,{area:'town'});assert(!j.peek(false));
  j.reset(s);assert(!j.peek(true) && !j.peek(false));
  for(let n=0;n<65;n++){s.town.name=String(n);j.record(s,{area:'town'});}
  let count=0;
  while(j.peek(true)){s=j.replay(s,true);count++;}
  assert.equal(count,60);assert.equal(s.town.name,'4');
}
function compare(size){
  const s=sample(size),base=copy(s),baseline=A.indexes(base),review=A.reviewer();
  function verify(entry){
    const fresh=review.update(s,base);
    assert.deepEqual(fresh.issues,A.inspect(s,base));
    assert.strictEqual(review.update(s,base).issues,fresh.issues);
    if(entry)assert.deepEqual(A.fieldChanges(baseline,fresh.ix,entry),A.entryChanges(base,s).get(entry));
    return fresh.ix;
  }
  const ix=verify(),m=s.dictionary.meanings.at(-1),tr=m.translations[0],id=m.entryId;
  assert.equal(ix.match(m,tr.ru,'all').rank,0);
  assert.equal(ix.match(m,m.id,'id').rank,0);
  assert.equal(ix.match(m,'sample','id').rank,4);
  const prior=tr.ru;
  for(const ru of ['','другое значение',prior]){
    tr.ru=ru;review.field(id);
    assert.strictEqual(verify(id),ix);
    assert.equal(ix.match(m,'другое значение').rank,ru==='другое значение'?0:4);
  }
  const row=ix.by.entry.get(id),other=s.dictionary.meanings.at(-2);
  row.en=ix.by.entry.get(other.entryId).en;
  tr.ru=other.translations[0].ru;review.field(id);verify(id);
  assert(review.update(s,base).issues.some(i=>i.field==='duplicate'));
  row.voices[0].ipa='';row.groups[0].forms[0].en='';review.field(id);verify(id);
  const example=ix.by.example.get('alex.ask'),owner=ix.entryOf({type:'example',key:example.id});
  const source=A.sourceId(example.source);
  assert(ix.bySource.get(source).includes(example));
  const answer=get(get(s.town.quests,42).dialog.nodes,136).answers.find(a=>a.id===56);
  answer.phrase.en='Other text';review.story();
  const next=verify();
  assert.equal(next.lines.get(source).en,'Other text');
  assert(review.update(s,base).issues.some(i=>i.key===example.id && i.field==='en'));
  example.en='Other text';review.field(owner);verify(owner);
  assert(!review.update(s,base).issues.some(i=>i.key===example.id && i.field==='en'));
  delete answer.phrase.ru;review.story();verify();
  s.dictionary.examples.push(copy(example));review.reset();verify();
  s.dictionary.examples.pop();review.reset();verify();
  const manual=copy(s);
  for(const item of manual.training.items){
    const value=get(manual.dictionary.meanings,item.meaningId);
    if(!value)continue;
    const allowed=value.translations.filter(t=>t.practice);
    item.translationIds=[...new Set([allowed.find(t=>t.primary)?.id,...item.translationIds.filter(k=>get(allowed,k))].filter(Boolean))];
    item.exampleIds=manual.dictionary.examples.filter(e=>e.meaningId===value.id && e.source && e.practice!==false).map(e=>e.id);
  }
  A.sync(s);assert.deepEqual(s.training,manual.training);
}
mixed();
for(const size of [1500,5000])compare(size);
console.log('Проверены общая отмена и повтор, индексы, поиск и совпадение проверок на 1 500 и 5 000 значений.');
