const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {learningData}=require('./learning-data');
const {workspace}=require('./author');
const A=require('../apps/editor/author-model');
const P=require('../apps/editor/material-package');
const {town,root,readTown}=require('./project');
const location=path.join(root,'tests/import/packages');
function file(name,relative){
  const b=fs.readFileSync(path.join(location,name));
  return {name,path:relative,size:b.length,arrayBuffer:()=>b};
}
async function check(){
  const state=A.initial(learningData(),readTown()),packages=new Map();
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
  assert.equal(A.get(A.tables(changed).translation,'ground-cinnamon.powder').ru,'порошок корицы');
  const manual=structuredClone(state);
  A.get(A.tables(manual).translation,'ground-cinnamon.powder').ru='Мой перевод';
  assert.deepEqual(result(manual,3),['add','update','conflict']);
  const mixed=apply(manual,3,[['tts','revise']]);
  assert.equal(mixed.accepted,1);
  assert.equal(A.get(A.tables(mixed.next).translation,'ground-cinnamon.powder').ru,'Мой перевод');
  const gaps=apply(state,4).next,choices=apply(gaps,5).next;
  const levels=s=>A.inspect(s).filter(i=>i.entryId==='cinnamon').map(i=>i.level).sort();
  assert.deepEqual(levels(gaps),['error','warning']);
  assert.deepEqual(levels(choices),['warning']);
  assert.deepEqual(levels(apply(choices,6).next),[]);
  const broken=apply(state,7).next;
  const jump=A.inspect(broken).find(i=>i.level==='critical');
  assert.deepEqual(jump.source,{kind:'quest',id:42,node:136,answer:56});
  assert.equal(A.current(broken,jump).to,999999);
  const complete=apply(state,8).next,partial=apply(state,9).next;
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
    const ready=server.save({...saved,state:{...updated,phase:'ready'}});
    assert.throws(()=>server.save({...ready,state:{...changed,phase:'ready'},publish:true}),/после проверки/);
    const published=server.save({...ready,state:{...updated,phase:'ready'},publish:true});
    assert.equal(published.base,server.load().base);
    assert.equal(server.load().saved.state.phase,'published');
  }finally{
    assert.equal(path.dirname(fs.realpathSync(folder)),fs.realpathSync(os.tmpdir()));
    assert(path.basename(folder).startsWith('town-author-'));
    fs.rmSync(folder,{recursive:true,force:true});
  }
  console.log('Проверен импорт 16 пакетов в редакторе, контроль версий и публикация на копии проекта.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
