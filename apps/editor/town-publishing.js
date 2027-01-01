// Один и тот же состав выпуска рассчитывается в мастерской и на сервере.
const TownPublishing=((M,R,G,A)=>{
  'use strict';
  const copy=structuredClone,get=M.byId;
  const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
  function shared(p,id){
    const scenes=new Set(),people=new Set(),photos=new Set(),part=R.slice(p,id);
    for(const q of [...part.quests,...part.sms,...part.mail]){
      if(q.scene)scenes.add(q.scene);
      if(q.deliveryScene)scenes.add(q.deliveryScene);
      if(q.person)people.add(q.person);
      for(const person of q.participants??[])people.add(person);
    }
    for(const person of part.people){
      people.add(person.id);
      for(const placement of person.placements)scenes.add(placement.scene);
    }
    for(const scene of part.scenes){
      scenes.add(scene.id);
      for(const ex of scene.exercises??[]){scenes.add(ex.destination);people.add(ex.person);}
      for(const door of scene.doors??[])scenes.add(door.to);
    }
    for(const ref of G.uses(p))if(ref.type==='photo' && ref.group===id)photos.add(ref.id);
    return {scenes,people,photos};
  }
  function world(p,type,row){
    const item=copy(row);
    for(const key of type==='people'?['placements']:['exercises','doors','cards','props']){
      if(item[key])item[key]=item[key].filter(o=>!R.group(p,key,o));
    }
    if(type==='scenes'){
      const cards=new Set(item.cards?.map(c=>c.id));
      for(const marker of item.markers??[])marker.cards=marker.cards.filter(n=>cards.has(n));
      if(item.notes)item.notes=item.notes.filter(n=>cards.has(n));
    }
    return item;
  }
  function examples(state,id){
    const p=state.town;
    return state.dictionary.examples.filter(e=>{
      const s=e.source;
      return s && get(p[s.kind==='quest'?'quests':s.kind]??[],s.id)?.group===id;
    });
  }
  // Соседние черновики и их счётчики не входят в проверенную редакцию.
  function additions(live,state,rows){
    const missing=new Set();
    for(const row of rows){
      missing.add(row.meaningId);
      for(const binding of Object.values(row.bindings??{}))missing.add(binding.meaningId);
    }
    const ids=new Set();
    for(const key of missing){
      if(get(live.dictionary.meanings,key))continue;
      const m=get(state.dictionary.meanings,key);
      if(m && !get(live.dictionary.entries,m.entryId))ids.add(m.entryId);
    }
    return [...ids];
  }
  // Переносятся только новые входы в новые сцены этой истории.
  function newAddresses(p,scenes,live){
    return p.addresses.filter(a=>scenes.has(a.entry) && !get(live.scenes,a.entry) && !get(live.addresses,a.id));
  }
  function scope(state,id,live=state){
    const p=state.town,{scenes,people,photos}=shared(p,id);
    const rows=examples(state,id),keys=new Set(rows.map(e=>e.id)),links=[];
    function add(label,list){
      const ids=list?.filter(k=>keys.has(k));
      if(ids?.length)links.push([label,ids]);
    }
    for(const m of state.dictionary.meanings)for(const tr of m.translations)add([m.id,tr.id],tr.exampleIds);
    for(const t of state.training.items)add(t.meaningId,t.exampleIds);
    for(const pair of state.dictionary.synonyms)for(const dir of pair.directions)add([pair.id,dir.from],dir.contextIds);
    const entries=additions(live,state,rows);
    const added=entries.length?{}:null;
    if(added){
      const selected=A.release(live,{...state,releaseIds:entries});
      for(const set of ['dictionary','training'])for(const [key,list] of Object.entries(selected[set])){
        if(!Array.isArray(list))continue;
        const previous=new Set((live[set][key]??[]).map(A.stable));
        const changed=list.filter(row=>!previous.has(A.stable(row)));
        if(changed.length)added[set+'/'+key]=changed;
      }
    }
    return {part:R.slice(p,id),rows,links,added,addresses:newAddresses(p,scenes,live.town),
      photos:M.album(p).filter(r=>photos.has(r.id)),
      scenes:p.scenes.filter(r=>scenes.has(r.id)).map(r=>get(live.town.scenes,r.id)?{id:r.id,backdrop:r.backdrop}:world(p,'scenes',r)),
      people:p.people.filter(r=>people.has(r.id) && !get(live.town.people,r.id)).map(r=>world(p,'people',r))};
  }
  function combineLearning(next,state,id){
    const was=examples(next,id),fresh=examples(state,id),before=new Set(was.map(e=>e.id)),after=new Set(fresh.map(e=>e.id));
    const d=next.dictionary;
    const every=new Set([...before,...after]);
    const replace=(old,rows,key)=>{
      if(!old[key] && !rows?.[key])return;
      const keep=(rows?.[key]??[]).filter(k=>after.has(k));
      const values=(old[key]??[]).filter(k=>!every.has(k) || keep.includes(k));
      if(keep.length || old[key]?.some(k=>every.has(k)))old[key]=[...new Set(values.concat(keep))];
    };
    const byId=new Map(fresh.map(e=>[e.id,e]));
    d.examples=d.examples.filter(e=>!before.has(e.id) || after.has(e.id)).map(e=>{
      if(!before.has(e.id))return e;
      const example=byId.get(e.id);byId.delete(e.id);return copy(example);
    });
    d.examples.push(...copy([...byId.values()]));
    for(const m of d.meanings)for(const tr of m.translations)replace(tr,get(get(state.dictionary.meanings,m.id)?.translations??[],tr.id),'exampleIds');
    const tasks=new Map(state.training.items.map(t=>[t.meaningId,t]));
    for(const t of next.training.items)replace(t,tasks.get(t.meaningId),'exampleIds');
    for(const pair of d.synonyms)for(const dir of pair.directions)
      replace(dir,get(state.dictionary.synonyms,pair.id)?.directions.find(x=>x.from===dir.from),'contextIds');
  }
  function structure(part){
    // Тексты, иллюстрации и версия диалога не задают порядок событий.
    for(const q of part.quests)q.goals?.sort((a,b)=>a.quest-b.quest);
    return JSON.parse(JSON.stringify(part,(k,v)=>['phrase','name','journal','version','photos','photo','rehearsal',
      'inscription','prompt','wrong','success','reaction','recipes','title','text','testHistories'].includes(k)?undefined:v));
  }
  function compatibility(before,after,id){
    if(!get(before.groups,id))return {kind:'new',changes:[]};
    const a=structure(R.slice(before,id)),b=structure(R.slice(after,id)),changes=[];
    const labels={groups:'Результаты',flags:'Метка',quests:'Задание',sms:'СМС',mail:'Письмо',people:'Размещение',scenes:'Объекты сцены'};
    for(const type of Object.keys(labels)){
      const ids=new Set([...a[type],...b[type]].map(r=>r.id));
      for(const key of ids){
        const old=get(a[type],key),row=get(b[type],key);
        if(!A.same(old,row))changes.push(labels[type]+' №'+key+' · '+(!row?'удалено':!old?'добавлено':'изменены правила'));
      }
    }
    return {kind:changes.length?'review':'compatible',changes};
  }
  function catalog(p){
    const refs=G.uses(p);
    const rows=new Map([...G.byId].map(([key,{id,type,name,file}])=>[key,{id,type,name,file}]));
    for(const {row,type} of G.custom(p)){
      const key=type+'/'+row.id;
      rows.set(key,{type,id:row.id,name:row.name??get(p.scenes,row.id)?.name,
        file:G.file(row) || (row.data?'В рабочей редакции':rows.get(key)?.file),path:row.path});
    }
    for(const row of rows.values())row.refs=refs.filter(r=>r.type===row.type && r.id===row.id);
    return [...rows.values()];
  }
  function merge(live,state,id){
    const p=state.town,part=R.slice(p,id);
    requireThat(part.groups.length===1,'История отсутствует в рабочей редакции.');
    const next=copy(live),town=next.town,changed=[];
    const {scenes,people,photos}=shared(p,id);
    for(const [type,ids] of [['scenes',scenes],['people',people]]){
      for(const key of ids){
        const old=get(town[type],key),row=get(p[type],key);
        requireThat(row,'Отсутствует объект общего мира · '+type+' №'+key);
        if(!old){
          town[type].push(world(p,type,row));
          changed.push('Новый объект · '+row.name);
        }else if(type==='scenes' && !A.same(old.backdrop,row.backdrop)){
          if(row.backdrop)old.backdrop=copy(row.backdrop);else delete old.backdrop;
          changed.push('Фон · '+row.name);
        }
      }
    }
    for(const address of newAddresses(p,scenes,live.town)){
      town.addresses.push(copy(address));
      changed.push('Новый адрес · '+address.name);
    }
    for(const key of photos){
      const old=get(M.album(town),key),row=get(M.album(p),key);
      requireThat(row,'Нет фотографии '+key);
      if(A.same(old,row))continue;
      town.album??=copy(M.album(town));
      if(!old)town.album.push(copy(row));
      else town.album[town.album.findIndex(o=>o.id===key)]=copy(row);
      changed.push('Фото · '+row.name);
    }
    combineLearning(next,state,id);
    const own=examples(state,id),releaseIds=additions(live,state,own);
    if(releaseIds.length){
      const selected=A.release(next,{...state,releaseIds});
      for(const e of selected.dictionary.examples)if(e.source && !get(next.dictionary.examples,e.id))
        throw Error('Новая словарная запись содержит пример из другой истории · '+e.id+'. Разделите примеры или выпустите проект целиком.');
      next.dictionary=selected.dictionary;
      next.training=selected.training;
      for(const key of releaseIds)changed.push('Новая словарная запись · '+key);
    }
    R.install(town,id,part);
    const report=compatibility(live.town,town,id);
    // Общие счётчики не дают соседним черновикам занять выданные номера.
    for(const [key,n] of Object.entries(p.next))town.next[key]=Math.max(town.next[key]??1,n);
    return {next,changed,report};
  }
  function ids(p){
    const found={};
    const add=(type,row,value=true)=>{(found[type]??={})[row.id]=value;};
    M.entities(p,(type,row)=>add(type,row));
    for(const person of p.people)for(const rule of person.placements)add('placements',rule,person.id);
    return found;
  }
  function reserve(town,draft,old){
    const active=ids(town),before=ids(old),reserved={};
    for(const [type,rows] of Object.entries(ids(draft)))for(const [key,value] of Object.entries(rows)){
      if(!active[type]?.[key] && !before[type]?.[key] &&
        (+key>=(old.next[type]??1) || old.publication?.reserved?.[type]?.[key]))(reserved[type]??={})[key]=value;
    }
    town.publication.reserved=reserved;
  }
  function advance(town,old,id,choice,learning){
    const info=town.publication??={},versions=info.versions??={};
    const prior=get(old.groups,id),to=prior?R.version(old,id)+1:1;
    const report=compatibility(old,town,id);
    if(report.kind==='review'){
      const {kind,from,target}=choice??{};
      requireThat(['old','map','point'].includes(kind),'Выберите продолжение начатой истории.');
      const item={to,kind};
      if(kind==='old'){
        item.old=R.slice(old,id);
        if(learning)item.learning=learning;
      }
      else{
        const q=get(town.quests,target);
        requireThat(q?.group===id && q.mode!=='fact' && q.dialog,'Выберите задание для продолжения в этой истории.');
        item.target=target;
        item.removed=old.quests.filter(q=>q.group===id && !get(town.quests,q.id)).map(q=>q.id);
        if(kind==='map'){
          const original=get(old.quests,from);
          requireThat(original?.group===id && original.mode!=='fact','Выберите исходное задание этой истории.');
          item.from=from;
        }
      }
      ((info.history??={})[id]??=[]).push(item);
    }
    versions[id]=to;
    return report;
  }
  function dependencies(p,id){
    const groups=new Map();
    for(const link of R.dependencies(p,id)){
      // Результат может одновременно открывать встречу и нужное для неё размещение.
      const key=JSON.stringify([link.owner,link.source,link.condition,link.owner?link.field:link.key]);
      const separate=groups.get(key)?.links.some(l=>/^(quests|mail|sms)\//.test(l.key)) &&
        /^(quests|mail|sms)\//.test(link.key);
      if(separate){groups.set(link.key,{...link,links:[link]});continue;}
      if(!groups.has(key))groups.set(key,{...link,key,links:[]});
      groups.get(key).links.push(link);
    }
    return [...groups.values()];
  }
  function control(p,{id,action,mode,decisions={},restore=true}){
    requireThat(get(p.groups,id),'История ещё не опубликована.');
    const pub=p.publication??={},stops=pub.stops??={};
    if(action==='enable'){
      requireThat(stops[id],'Отдельного отключения у этой истории нет.');
      if(restore)delete stops[id];
      else{stops[id].mode='enabled';stops[id].together=[];}
      return;
    }
    requireThat(action==='disable' && ['soft','full'].includes(mode),'Выберите режим отключения.');
    const stop={mode,edits:[],together:[]},deps=dependencies(p,id);
    for(const key of Object.keys(decisions))requireThat(deps.some(d=>d.key===key),'Связь изменилась. Откройте отчёт заново.');
    for(const dep of deps){
      const {kind,target}=decisions[dep.key]??{kind:'keep'};
      if(kind==='keep')continue;
      if(kind==='together'){
        requireThat(dep.owner && get(p.groups,dep.owner),'Общий мир нельзя отключить вместе с историей.');
        if(!stop.together.includes(dep.owner))stop.together.push(dep.owner);
        continue;
      }
      requireThat(['remove','replace'].includes(kind),'Неизвестный способ обработки зависимости.');
      let value=null;
      if(kind==='replace'){
        const q=get(p.quests,target);
        requireThat(q && q.group!==id && q.id!==dep.quest,'Укажите другое задание или скрытый факт.');
        value={quest:q.id,stage:'done'};
      }
      const event=dep.links[0].key.match(/^(quests|sms|mail)\/\d+/)?.[0];
      for(const {key,owner} of dep.links)stop.edits.push({key,owner,value,...(event?{event}:{})});
    }
    delete stops[id];
    const other=R.overrides(p);
    for(const e of stop.edits)requireThat(!other.has(e.key) || A.same(other.get(e.key),e.value),'Для этой связи уже задана другая временная правка.');
    stops[id]=stop;
  }
  return {scope,merge,advance,reserve,compatibility,dependencies,control,catalog,shared};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('../game/town-release'):TownRelease,
   typeof module!=='undefined'?require('../game/town-resources'):TownResources,
   typeof module!=='undefined'?require('./author-model'):AuthorModel);
if(typeof module!=='undefined')module.exports=TownPublishing;
