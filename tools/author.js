// Сохранение рабочей редакции отдельно от действующих файлов игры.
const fs=require('node:fs'),path=require('node:path');
const {root,revision,town}=require('./project');
const A=require('../apps/editor/author-model');
const files=['town.json','dictionary/nina.json','training/nina.json'];
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function workspace(dir=root){
  const paths=files.map(name=>path.join(dir,'content',name));
  const folder=path.join(dir,'.studio'),draft=path.join(folder,'workspace.json');
  function readLive(){
    const [town,dictionary,training]=paths.map(read);
    return {town,dictionary,training};
  }
  function load(){
    const live=readLive(),base=revision(live);
    const saved=fs.existsSync(draft)?read(draft):null;
    return {base,live,saved,revision:revision([base,saved])};
  }
  // Оба пути записи в игру проверяют итоговый комплект до изменения файлов.
  function checkedRelease(selected,before){
    const blocker=A.inspect(selected,before).find(i=>i.level==='critical');
    if(blocker)throw Error(blocker.message);
    const live={town:town.validate(town.prepare(selected.town,before.town),before.town),
      dictionary:selected.dictionary,training:selected.training};
    require('../apps/game/learning-catalog').create({...live,lines:A.sources(live.town),
      exercises:require('../content/training/exercises.json'),version:'check'});
    return live;
  }
  function saveTown({revision:expected,data}){
    const before=readLive();
    town.validate(before.town);
    if(expected!==revision(before.town))return null;
    const live=checkedRelease({...before,town:data},before);
    writeChanges([[paths[0],live.town]]);
    return {revision:revision(live.town),data:live.town};
  }
  function save(input){
    const before=load();
    if(input.revision!==before.revision || input.base!==before.base)return null;
    const {state,publish}=input;
    if(!state || !Array.isArray(state.history) || !state.town || state.dictionary?.version!==1 ||
       state.training?.version!==1)throw Error('Проверьте структуру редакции');
    if(A.duplicates(state.dictionary).length)throw Error('Сначала разрешите совпадения значений');
    const changes=[];
    let base=before.base;
    if(publish){
      if(state.phase!=='ready')throw Error('Сначала проверьте редакцию');
      const selected=A.release(before.live,state);
      const live=checkedRelease({...selected,town:structuredClone(selected.town)},before.live);
      if(before.saved?.state.phase!=='ready' || !A.same(before.saved.state,state))
        throw Error('Редакция изменилась после проверки. Сохраните и проверьте её заново.');
      if(!state.releaseIds?.length)state.town=live.town;
      const data=Object.values(live);
      paths.forEach((file,i)=>{if(!A.same(data[i],Object.values(before.live)[i]))changes.push([file,data[i]]);});
      base=revision(live);
      if(state.releaseIds?.length){
        const entries=new Map(live.dictionary.entries.map(e=>[e.id,e]));
        state.dictionary.entries=state.dictionary.entries.map(e=>state.releaseIds.includes(e.id)?entries.get(e.id)??e:e);
        for(const id of state.releaseIds)if(state.edits[id])state.edits[id].published=true;
        delete state.releaseIds;
        state.phase='draft';
      }else{
        state.dictionary=live.dictionary;
        for(const entry of Object.values(state.edits))entry.published=true;
        state.phase='published';
      }
    }
    fs.mkdirSync(folder,{recursive:true});
    const saved={base,state,at:new Date().toISOString()};
    changes.push([draft,saved]);
    writeChanges(changes);
    return {revision:revision([base,saved]),base,saved};
  }
  function writeChanges(changes){
    const old=new Map();
    try{
      for(const [file,value] of changes){
        fs.writeFileSync(file+'.tmp',JSON.stringify(value,null,2)+'\n');
      }
      for(const [file] of changes){
        old.set(file,fs.existsSync(file)?fs.readFileSync(file):null);
        fs.renameSync(file+'.tmp',file);
      }
    }catch(error){
      for(const [file,previous] of old)if(previous)fs.writeFileSync(file,previous);
      throw error;
    }finally{
      for(const [file] of changes)fs.rmSync(file+'.tmp',{force:true});
    }
  }
  return {load,save,saveTown};
}
function incoming(){
  const folder=path.join(root,'content','incoming');
  if(!fs.existsSync(folder))return [];
  const result=[];
  let size=0;
  function collect(dir,group,prefix=''){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      if(entry.isSymbolicLink() || entry.name.startsWith('.'))continue;
      const full=path.join(dir,entry.name);
      if(entry.isDirectory())collect(full,group,prefix+entry.name+'/');
      else if(entry.isFile()){
        if((size+=fs.statSync(full).size)>32*1024*1024)throw Error('Папка входящих больше 32 МБ. Загрузите пакет вручную.');
        group.files.push({name:entry.name,path:prefix+entry.name,data:fs.readFileSync(full).toString('base64')});
      }
    }
  }
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
    if(entry.isSymbolicLink() || entry.name.startsWith('.'))continue;
    const file=path.join(folder,entry.name),group={name:entry.name,files:[]};
    if(entry.isDirectory())collect(file,group);
    else if(entry.isFile() && /\.(zip|json)$/i.test(file)){
      if((size+=fs.statSync(file).size)>32*1024*1024)throw Error('Загрузите большой пакет вручную.');
      group.files.push({name:entry.name,data:fs.readFileSync(file).toString('base64')});
    }
    if(group.files.length)result.push(group);
  }
  return result;
}
module.exports={workspace,incoming};
