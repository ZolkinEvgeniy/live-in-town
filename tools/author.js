// Сохранение рабочей редакции отдельно от действующих файлов игры.
const fs=require('node:fs'),path=require('node:path');
const {root,revision,town}=require('./project');
const A=require('../apps/editor/author-model');
const P=require('../apps/editor/town-publishing');
const R=require('../apps/game/town-release');
const Catalog=require('../apps/game/learning-catalog');
const graphics=require('./resources');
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
    const effective=structuredClone(selected.town),edits=R.overrides(effective);
    if(edits.size){
      R.conditions(effective,l=>{
        const value=edits.get(l.key);
        edits.delete(l.key);
        return value;
      });
      if(edits.size)throw Error('Изменилась временная связь. Сначала восстановите условия в разделе выпуска.');
      const invalid=A.inspect({...selected,town:effective},before).find(i=>i.level==='critical');
      if(invalid)throw Error(invalid.message);
    }
    const blocker=A.inspect(selected,before).find(i=>i.level==='critical');
    if(blocker)throw Error(blocker.message);
    const live={town:town.validate(town.prepare(selected.town,before.town),before.town),
      dictionary:selected.dictionary,training:selected.training};
    graphics.verify(dir,live.town);
    Catalog.create(materials(live));
    return live;
  }
  function materials(live){
    return {dictionary:live.dictionary,training:live.training,lines:A.sources(live.town),
      exercises:require('../content/training/exercises.json'),version:'check'};
  }
  function advance(live,old,id,choice){
    const learning=choice?.kind==='old'?Catalog.snapshot(materials(old),id):undefined;
    if(learning)learning.version=revision(learning);
    P.advance(live.town,old.town,id,choice,learning);
  }
  function saveTown({revision:expected,data}){
    const before=readLive();
    town.validate(before.town);
    if(expected!==revision(before.town))return null;
    if(!A.same(data.publication,before.town.publication))throw Error('Управляйте версиями в разделе выпуска историй.');
    if(before.town.publication && !A.same(data,before.town))throw Error('В проекте есть отдельные выпуски. Сохраните рабочую редакцию.');
    graphics.store(dir,data);
    const live=checkedRelease({...before,town:data},before);
    writeChanges([[paths[0],live.town]]);
    return {revision:revision(live.town),data:live.town};
  }
  // Старому прохождению всё ещё нужны сцены, персонажи и снимки общего мира.
  function checkArchives(live){
    const p=live.town;
    for(const [key,changes] of Object.entries(p.publication?.history??{})){
      if(!town.byId(p.groups,+key))continue;
      for(const row of changes)if(row.old){
        try{
          town.validate(R.install(structuredClone(p),+key,row.old));
          if(row.learning)Catalog.create(materials(live),[row.learning]);
        }
        catch(error){throw Error('Для прежней версии истории №'+key+' · '+error.message);}
      }
    }
  }
  function writeLive(changes,live,old){
    checkArchives(live);
    for(const [index,key] of ['town','dictionary','training'].entries())
      if(!A.same(live[key],old[key]))changes.push([paths[index],live[key]]);
    return revision(live);
  }
  function storyAction(before,state,request,reviews,changes){
    const {id,action,continuation}=request,old=before.live;
    if(!Number.isSafeInteger(id) || id<1)throw Error('Укажите историю.');
    const review=reviews[id];
    if(action==='disable' || action==='enable'){
      const live=structuredClone(old);
      P.control(live.town,request);
      // Проверяем временные условия в связном проекте, до скрытия карточек.
      checkedRelease(live,old);
      state.town.publication=structuredClone(live.town.publication);
      state.phase='draft';
      return writeLive(changes,live,old);
    }
    if(!['testing','ready','publish'].includes(action))throw Error('Неизвестный шаг выпуска.');
    const {next}=P.merge(old,state,id);
    // В проверяемый состав не входят счётчики незавершённых соседних историй.
    const stamp=revision({scope:P.scope(state,id,old),continuation});
    if(action!=='testing'){
      const expected=action==='ready'?'testing':'ready';
      if(review?.phase!==expected || stamp!==review.stamp)
        throw Error('Состав выпуска изменился. Верните историю на тестирование.');
      const live=checkedRelease(next,old);
      advance(live,old,id,continuation);
      if(action==='ready')checkArchives(live);
      if(action==='publish'){
        R.install(state.town,id,R.slice(live.town,id));
        state.town.next=structuredClone(live.town.next);
        P.reserve(live.town,state.town,old.town);
        state.town.publication=structuredClone(live.town.publication);
        state.phase='draft';
        delete reviews[id];
        return writeLive(changes,live,old);
      }
    }
    reviews[id]={phase:action,stamp,continuation};
    state.phase='draft';
    return before.base;
  }
  function save(input){
    const before=load();
    if(input.revision!==before.revision || input.base!==before.base)return null;
    const {state,publish,story}=input;
    if(!state || !Array.isArray(state.history) || !state.town || state.dictionary?.version!==1 ||
       state.training?.version!==1)throw Error('Проверьте структуру редакции');
    if(!story && A.duplicates(state.dictionary).length)throw Error('Сначала разрешите совпадения значений');
    if(!A.same(state.town.publication,before.live.town.publication))throw Error('Версии выпуска изменились. Обновите редакцию.');
    graphics.store(dir,state.town);
    const reviews=before.saved?.base===before.base?before.saved.reviews??{}:{};
    const changes=[];
    let base=before.base;
    if(story){
      if(publish)throw Error('Выберите один способ выпуска.');
      base=storyAction(before,state,story,reviews,changes);
    }else if(publish){
      if(state.phase!=='ready')throw Error('Сначала проверьте редакцию');
      const selected=A.release(before.live,state);
      const live=checkedRelease({...selected,town:structuredClone(selected.town)},before.live);
      if(before.saved?.state.phase!=='ready' || !A.same(before.saved.state,state))
        throw Error('Редакция изменилась после проверки. Сохраните и проверьте её заново.');
      if(!state.releaseIds?.length){
        for(const group of live.town.groups){
          const id=group.id;
          if(!town.byId(before.live.town.groups,id) || A.same(R.slice(before.live.town,id),R.slice(live.town,id)))continue;
          advance(live,before.live,id,state.continuations?.[id]);
        }
        const pub=live.town.publication;
        if(pub){
          pub.reserved={};
          for(const map of [pub.versions,pub.history,pub.stops])for(const id of Object.keys(map??{}))
            if(!town.byId(live.town.groups,+id))delete map[id];
          for(const stop of Object.values(pub.stops??{}))
            stop.together=stop.together.filter(id=>town.byId(live.town.groups,id));
        }
        state.town=live.town;
        for(const key of Object.keys(reviews))delete reviews[key];
      }
      base=writeLive(changes,live,before.live);
      if(state.releaseIds?.length){
        const entries=new Map(live.dictionary.entries.map(e=>[e.id,e]));
        state.dictionary.entries=state.dictionary.entries.map(e=>state.releaseIds.includes(e.id)?entries.get(e.id)??e:e);
        for(const id of state.releaseIds)if(state.edits[id])state.edits[id].published=true;
        delete state.releaseIds;
        state.phase='draft';
      }else{
        state.dictionary=live.dictionary;
        for(const entry of Object.values(state.edits))entry.published=true;
        delete state.continuations;
        state.phase='published';
      }
    }
    const updated={...before.live};
    for(const [file,value] of changes)updated[['town','dictionary','training'][paths.indexOf(file)]]=value;
    for(const [key,review] of Object.entries(reviews)){
      if(!town.byId(state.town.groups,+key) ||
        revision({scope:P.scope(state,+key,updated),continuation:review.continuation})!==review.stamp)delete reviews[key];
    }
    fs.mkdirSync(folder,{recursive:true});
    const saved={base,state,at:new Date().toISOString(),...(Object.keys(reviews).length?{reviews}:{})};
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
      for(const [file,previous] of old)if(previous)fs.writeFileSync(file,previous);else fs.rmSync(file,{force:true});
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
