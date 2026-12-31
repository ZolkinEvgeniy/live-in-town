// Те же объёмы и методика, что в аудите. Тестовые слова существуют только в памяти.
const {performance}=require('node:perf_hooks');
const assert=require('node:assert/strict');
const {learningData}=require('./learning-data');
const {readTown,revision}=require('./project');
const A=require('../apps/editor/author-model');
function sample(size){
  const state=A.initial(learningData(),readTown()),d=state.dictionary;
  for(let n=d.meanings.length;n<size;n++){
    const id='sample.'+n,en='sample '+n,ru='образец '+n;
    d.entries.push({id,kind:'word',en,voices:[{id:id+'.us',ipa:'/sæmpəl/'}],
      groups:[{id:id+'.noun',role:'noun',forms:[{id:id+'.base',en,features:['base'],voiceId:id+'.us'}]}]});
    d.meanings.push({id:id+'.sense',entryId:id,groupId:id+'.noun',voiceId:id+'.us',formIds:[id+'.base'],
      grammar:[],translations:[{id:id+'.ru',ru,primary:true,display:true,practice:true}],topicIds:['spices']});
    d.examples.push({id:id+'.example',meaningId:id+'.sense',en:'A '+en+'.',ru:'Это '+ru+'.'});
  }
  return state;
}
function median(fn){
  for(let i=0;i<3;i++)fn();
  const times=[];
  for(let i=0;i<9;i++){
    const start=performance.now();fn();times.push(performance.now()-start);
  }
  return +times.sort((a,b)=>a-b)[4].toFixed(2);
}
if(require.main===module){
  console.log(process.version,'· медиана, мс');
  for(const n of [0,1500,3000,5000]){
    const s=sample(n),base=revision(s),added=s.dictionary.entries.filter(e=>e.id.startsWith('sample.')).length;
    assert.deepEqual(A.inspect(s).filter(i=>i.level==='critical'),[]);
    const stats={meanings:s.dictionary.meanings.length,inspect:median(()=>A.inspect(s)),
      copy:median(()=>structuredClone(s)),sync:median(()=>A.sync(s)),bytes:Buffer.byteLength(JSON.stringify(s)),
      draftBytes:Buffer.byteLength(JSON.stringify({revision:revision([base,null]),base,state:s,publish:false}))};
    const reviewer=A.reviewer(),{ix}=reviewer.update(s);
    const example=s.dictionary.examples.at(-1),m=ix.by.meaning.get(example.meaningId);
    const original=m.translations[0].ru;
    let issues;
    stats.edit=median(()=>{
      m.translations[0].ru=m.translations[0].ru? '':original;
      reviewer.field(m.entryId);
      issues=reviewer.update(s).issues;
    });
    assert.deepEqual(issues,A.inspect(s));
    stats.search=median(()=>{
      let count=0;
      for(const row of s.dictionary.meanings)if(ix.match(row,'sample').rank<4)count++;
      assert(count>=added);
    });
    console.log(JSON.stringify(stats));
  }
}
module.exports={sample,median};
