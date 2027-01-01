// Срез истории содержит только её собственные строки. Общий мир остаётся одним.
const TownRelease=((M)=>{
  'use strict';
  const copy=structuredClone;
  const standalone=['groups','mail','sms','flags','testHistories','quests'];
  const nested={people:['placements'],scenes:['doors','props','exercises','cards']};
  function group(p,type,row){
    if(type==='groups')return row.id;
    if(['quests','sms','mail','cards'].includes(type))return row.group;
    return type==='exercises'?M.exerciseGroup(p,row):M.ownerGroup(p,row.owner);
  }
  function slice(p,id){
    const part={};
    const select=(type,list)=>copy((list??[]).filter(row=>group(p,type,row)===id));
    for(const type of standalone)part[type]=select(type,p[type]);
    for(const [type,keys] of Object.entries(nested)){
      part[type]=[];
      for(const row of p[type]){
        const record={id:row.id};
        for(const key of keys){
          const rows=select(key,row[key]);
          if(rows.length)record[key]=rows;
        }
        if(record.cards){
          const ids=new Set(record.cards.map(c=>c.id));
          record.notes=row.notes?.filter(n=>ids.has(n));
          record.markers=row.markers?.map(m=>({name:m.name,cards:m.cards.filter(n=>ids.has(n))})).filter(m=>m.cards.length);
        }
        if(Object.keys(record).length>1)part[type].push(record);
      }
    }
    return part;
  }
  // Меняем строки на прежних местах, не перетасовывая чужие объекты.
  function install(p,id,part){
    const own=(type,row)=>group(p,type,row)===id;
    function replace(row,key,source){
      const fresh=copy(source?.[key]??[]);
      if(!row[key] && !fresh.length)return;
      let i=0;
      const next=[];
      for(const old of row[key]??[]){
        if(!own(key,old))next.push(old);
        else if(i<fresh.length)next.push(fresh[i++]);
      }
      row[key]=next.concat(fresh.slice(i));
    }
    for(const [type,keys] of Object.entries(nested)){
      for(const item of part?.[type]??[])if(!M.byId(p[type],item.id))
        throw Error('Сначала добавьте объект общего мира · '+type+' №'+item.id);
      for(const row of p[type]){
        const source=M.byId(part?.[type]??[],row.id);
        const cards=new Set(row.cards?.filter(c=>own('cards',c)).map(c=>c.id));
        if(cards.size || source?.cards){
          const patch=(list,ids)=>[...new Set([...(list??[]).filter(n=>!cards.has(n) || ids?.includes(n)),...(ids??[])])];
          if(row.notes || source?.notes?.length)row.notes=patch(row.notes,source?.notes);
          for(const marker of row.markers??[])marker.cards=patch(marker.cards,source?.markers?.find(m=>m.name===marker.name)?.cards);
        }
        for(const key of keys)replace(row,key,source);
      }
    }
    // Для определения владельцев вложенных элементов нужны старые задания.
    for(const key of standalone)replace(p,key,part);
    return p;
  }
  function version(p,id){return p.publication?.versions?.[id]??1;}
  function inProgress(s,id){
    return s.quests[id]?.accepted || ['active','paused','done'].includes(s.quests[id]?.stage);
  }
  function started(p,id,s){
    if(!s)return false;
    const active=q=>inProgress(s,q.id);
    return p.quests.some(q=>q.group===id && active(q)) ||
      p.sms.some(m=>m.group===id && (s.sms[m.id]?.read || s.sms[m.id]?.done)) ||
      p.mail.some(m=>m.group===id && s.mail[m.id]?.read) ||
      p.scenes.some(scene=>scene.exercises?.some(ex=>group(p,'exercises',ex)===id && s.exerciseAttempts?.[ex.id])) ||
      p.flags.some(f=>group(p,'flags',f)===id && s.flags[f.id]);
  }
  // Каждый лист условия имеет свой адрес и ожидаемое значение. Расхождение
  // после правки исходной истории не должно затронуть соседнее условие.
  function conditions(p,visit){
    const results=M.storyResults(p);
    function scan(row,field,key,name,owner){
      if(!row[field])return;
      function walk(c,path){
        if(c.all || c.any){
          const op=c.all?'all':'any';
          const keep=c[op].map((v,i)=>walk(v,path+'/'+op+'/'+i)).filter(Boolean);
          if(c[op].length && !keep.length)return null;
          return keep.length===c[op].length && keep.every((v,i)=>v===c[op][i])?c:{[op]:keep};
        }
        const target=c.result?M.byId(results,c.result):c.quest?M.byId(p.quests,c.quest):c.sms?M.byId(p.sms,c.sms):c.flag?M.byId(p.flags,c.flag):null;
        const source=c.flag?M.ownerGroup(p,target?.owner):target?.group;
        if(!source || source===owner)return c;
        const change=visit({key:path+'|'+JSON.stringify(c),condition:c,source,owner,name,
          target:target.name,quest:c.result?target.source:c.quest,field});
        return change===undefined?c:change;
      }
      const next=walk(row[field],key+'/'+field)??(field==='pause'?{any:[]}:{all:[]});
      if(next!==row[field])row[field]=next;
    }
    for(const type of ['quests','mail','sms','addresses'])for(const r of p[type]){
      const key=type+'/'+r.id,name=r.name+' №'+r.id;
      for(const field of ['when','pause','dialogWhen'])scan(r,field,key,name,r.group);
      const d=r.dialog;
      if(d?.alternateStart)scan(d.alternateStart,'when',key+'/start',name+' · начало',r.group);
      for(const n of d?.nodes??[])for(const a of n.answers)
        scan(a,'when',key+'/answer/'+a.id,name+' · ответ №'+a.id,r.group);
    }
    for(const [type,keys] of Object.entries(nested))for(const r of p[type])for(const field of keys)
      (r[field]??[]).forEach((item,index)=>{
        const id=item.id??index,key=type+'/'+r.id+'/'+field+'/'+id,owner=group(p,field,item);
        const name=r.name+' · '+(item.name??item.title?.ru??item.image??'объект')+' №'+id;
        for(const k of ['when','visibleWhen'])scan(item,k,key,name,owner);
        item.sections?.forEach((section,i)=>scan(section,'when',key+'/section/'+i,name,owner));
      });
    if(p.ending)scan(p.ending,'when','ending','Финал');
  }
  function dependencies(p,root){
    const links=[];
    conditions(p,l=>{links.push(l);});
    const paths=new Map([[root,[root]]]);
    for(const [id,path] of paths)for(const link of links)
      if(link.source===id && link.owner && !paths.has(link.owner))paths.set(link.owner,[...path,link.owner]);
    return links.filter(l=>paths.has(l.source) && l.owner!==root).map(l=>({...l,path:paths.get(l.source)}))
      .sort((a,b)=>a.path.length-b.path.length);
  }
  function stops(p){
    const result=new Map();
    for(const [id,stop] of Object.entries(p.publication?.stops??{}))if(stop.mode!=='enabled')
      for(const key of [+id,...stop.together])if(result.get(key)!=='full')result.set(key,stop.mode);
    return result;
  }
  function overrides(p){
    const edits=new Map();
    for(const policy of Object.values(p.publication?.stops??{}))for(const edit of policy.edits)edits.set(edit.key,edit.value);
    return edits;
  }
  function continuation(p,id,change,s){
    if(change.kind==='old')return;
    const old=s.quests[change.from];
    if(change.kind==='map' && !old?.accepted && !['active','paused'].includes(old?.stage))return;
    const target=change.target;
    if(s.quests[target]?.stage==='done')return;
    if(change.kind==='map' && change.from!==target){
      if(old.stage==='done')return;
      s.quests[change.from]={...old,stage:'paused'};
      (s.superseded??={})[change.from]=target;
    }
    s.quests[target]={...s.quests[target],stage:'active',accepted:s.quests[target]?.accepted || 'update/'+id};
    delete s.positions['quests/'+target];
    const q=M.byId(p.quests,target);
    if(q && !q.hidden && q.journal && !s.journal.some(j=>j.id===target))s.journal.push({id:target,text:q.journal});
  }
  function forPlayer(project,s,preview=false){
    const hidden=new Set(),versions={},learningArchives=[];
    const paused={quests:new Set(),sms:new Set(),mail:new Set(),exercises:new Set()};
    if(preview || !project.publication)return {project,hidden,versions,paused,learningArchives};
    const p=copy(project),policies=stops(p);
    for(const g of project.groups){
      const id=g.id,changes=project.publication.history?.[id]??[];
      const begun=started(project,id,s) || s.storyVersions?.[id]!=null ||
        changes.some(c=>c.old?started(c.old,id,s):c.removed?.some(key=>inProgress(s,key)));
      let current=s.storyVersions?.[id]??s.seenVersions?.[id]??1;
      if(policies.get(id)==='full' || policies.has(id) && !begun){
        if(begun){
          versions[id]=current;
          // Этап мог исчезнуть из текущей версии, пока игрок остался на старой.
          const archive=changes.find(c=>c.to>current && c.old);
          const part=archive?.old??slice(project,id);
          if(archive?.learning)learningArchives.push(archive.learning);
          for(const type of ['quests','mail','sms'])for(const row of part[type])paused[type].add(row.id);
          for(const scene of part.scenes)for(const ex of scene.exercises??[])paused.exercises.add(ex.id);
        }
        hidden.add(id);continue;
      }
      if(!begun)continue;
      for(const change of changes){
        if(current>=change.to)continue;
        if(change.kind==='old'){
          install(p,id,change.old);
          if(change.learning)learningArchives.push(change.learning);
          break;
        }
        continuation(p,id,change,s);
        current=change.to;
      }
      versions[id]=current;
    }
    if(project.publication.versions){
      s.seenVersions={...project.publication.versions};
      s.storyVersions=versions;
    }
    const edits=overrides(project);
    for(const grant of s.storyPasses??[])if(!edits.has(grant.key))edits.set(grant.key,grant.value);
    if(edits.size)conditions(p,link=>edits.get(link.key));
    for(const id of hidden){
      const story=M.byId(p.groups,id);
      // Открытые результаты остаются доступны другим историям.
      install(p,id,{groups:[story]});
    }
    for(const q of p.quests)if(s.superseded?.[q.id])q.pause={all:[]};
    return {project:p,hidden,versions,paused,learningArchives};
  }
  // Запоминаем временный вход только после действия игрока. При возврате
  // исходных требований уже начатая ветка сохраняет встречи и размещения.
  function remember(p,s,id,event){
    if(!id || !p.publication?.stops)return;
    for(const stop of Object.values(p.publication.stops))for(const edit of stop.edits){
      if(edit.owner!==id || edit.event && edit.event!==event || s.storyPasses?.some(e=>e.key===edit.key))continue;
      (s.storyPasses??=[]).push(copy(edit));
    }
  }
  return {slice,install,group,version,started,conditions,dependencies,stops,overrides,forPlayer,remember};
})(typeof module!=='undefined'?require('./town-model'):TownModel);
if(typeof module!=='undefined')module.exports=TownRelease;
