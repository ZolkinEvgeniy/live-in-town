// Ссылки читаются из полей текущей редакции. Пути с индексами нужны только для показа.
const TownStoryLinks=((M,order)=>{
  'use strict';
  const cards={quests:'Задание',sms:'СМС',mail:'Письмо'};
  function analyze(p){
    const objects=[],links=[],nodes=new Map(),targets=new Map();
    const register=(type,row,group,scene)=>targets.set((scene?scene+'/':'')+type+'/'+row.id,{type,id:row.id,name:row.name,group});
    for(const result of M.storyResults(p))register('results',result,result.group);
    for(const flag of p.flags)register('flags',flag,M.ownerGroup(p,flag.owner));
    for(const type of Object.keys(cards))for(const row of p[type]){
      register(type,row,row.group);
      for(const node of row.dialog?.nodes??[])nodes.set(node.id,row.group);
    }
    function link(from,path,type,id){
      if(!id)return;
      const to=targets.get((type==='cards'?from.id+'/':'')+type+'/'+id)??{type,id};
      links.push({from,path,to});
    }
    function condition(from,path,c){
      if(!c)return;
      for(const key of ['all','any'])c[key]?.forEach((child,i)=>condition(from,path+'.'+key+'['+i+']',child));
      for(const [key,type] of [['quest','quests'],['sms','sms'],['flag','flags'],['result','results']])
        if(c[key])link(from,path+'.'+key,type,c[key]);
    }
    function owned(type,id,part,name,row){
      const obj={type,id,part,name,owner:row.owner,group:M.ownerGroup(p,row.owner)};
      objects.push(obj);
      condition(obj,'when',row.when);
      return obj;
    }
    for(const flag of p.flags)owned('flags',flag.id,'','Метка · '+flag.name,flag);
    for(const person of p.people)for(const rule of person.placements){
      const obj=owned('people',person.id,'placement/'+rule.id,'Размещение №'+rule.id+' · '+person.name,rule);
      obj.placement={person:person.id,id:rule.id,scene:rule.scene};
    }
    for(const scene of p.scenes){
      const item=(part,name,row)=>owned('scenes',scene.id,part,scene.name+' · '+name,row);
      for(const door of scene.doors)item('door/'+door.id,'переход №'+door.id+' · '+door.name,door);
      for(const ex of scene.exercises??[]){
        const obj=item('exercise/'+ex.id,'мини-игра №'+ex.id+' · '+ex.name,ex);
        condition(obj,'visibleWhen',ex.visibleWhen);
        link(obj,'quest','quests',ex.quest);
      }
      for(const card of scene.cards??[]){
        register('cards',{id:card.id,name:card.title.ru},card.group,scene.id);
        const from={type:'scenes',id:scene.id,part:'card/'+card.id,name:scene.name+' · '+card.title.ru,group:card.group};
        if(card.group)objects.push({...from,owner:{type:'groups',id:card.group}});
        condition(from,'when',card.when);
        card.sections.forEach((section,i)=>condition(from,'sections['+i+'].when',section.when));
      }
      scene.props.forEach((prop,i)=>{
        const obj=item('prop/'+i,'предмет №'+(i+1),prop);
        obj.image=prop.image;
        link(obj,'card','cards',prop.card);
        for(const key of ['during','hideDuring'])prop[key]?.forEach((id,j)=>{
          links.push({from:obj,path:key+'['+j+']',to:{type:'nodes',id,group:nodes.get(id)}});
        });
      });
      const stand={type:'scenes',id:scene.id,name:scene.name};
      scene.notes?.forEach((id,i)=>link(stand,'notes['+i+']','cards',id));
      scene.markers?.forEach((marker,i)=>marker.cards.forEach((id,j)=>link(stand,'markers['+i+'].cards['+j+']','cards',id)));
    }
    for(const preset of p.testHistories??[]){
      const obj=owned('project',0,'history/'+preset.id,'Предыстория · '+preset.name,preset);
      obj.test=true;
      for(const [key,type] of Object.entries(M.presetRefs))
        preset[key]?.forEach((id,i)=>link(obj,key+'['+i+']',type,id));
    }
    for(const address of p.addresses)condition({type:'addresses',id:address.id,name:address.name},'when',address.when);
    condition({type:'project',id:0,name:'Финал'},'ending.when',p.ending?.when);
    for(const [type,label] of Object.entries(cards))for(const row of p[type]){
      const from={type,id:row.id,name:label+' №'+row.id+' · '+row.name,group:row.group};
      for(const key of ['when','pause','dialogWhen'])condition(from,key,row[key]);
      for(const goal of row.goals??[])link(from,'goals#'+goal.quest,'quests',goal.quest);
      if(type==='mail')link(from,'target','quests',row.target);
      condition(from,'dialog.alternateStart.when',row.dialog?.alternateStart?.when);
      for(const node of row.dialog?.nodes??[])for(const part of [node,...node.answers]){
        const path='dialog.nodes#'+node.id+(part===node?'':'.answers#'+part.id);
        condition(from,path+'.when',part.when);
        for(const cmd of part.commands)link(from,path+'.commands#'+cmd.id+'.target',M.targetType[cmd.type],cmd.target);
      }
    }
    const consumers=id=>links.filter(l=>l.to.type==='results' && l.to.id===id);
    // Сохраняем один кратчайший путь до каждой связанной истории. Взаимные
    // ссылки разных эпизодов допустимы и сами по себе не доказывают тупик.
    const dependents=new Map();
    for(const {from,to} of links){
      if(from.test || !from.group || !to.group || from.group===to.group)continue;
      if(!dependents.has(to.group))dependents.set(to.group,new Set());
      dependents.get(to.group).add(from.group);
    }
    function indirectPaths(id){
      const routes=new Map([[id,[id]]]);
      for(const [group,path] of routes)for(const next of dependents.get(group)??[])
        if(!routes.has(next))routes.set(next,[...path,next]);
      return [...routes.values()].filter(path=>path.length>2);
    }
    function impact(id){
      const incoming=[],outgoing=[],tests=[];
      for(const l of links){
        if(l.to.group!==id && l.from.group!==id)continue;
        if(l.from.test)tests.push(l);
        else if(l.from.group!==l.to.group)(l.to.group===id?incoming:outgoing).push(l);
      }
      // Пробное исключение из графа запуска. Этот срез нельзя сохранять как проект.
      const keep=row=>M.ownerGroup(p,row.owner)!==id;
      const draft={...p,groups:p.groups.filter(g=>g.id!==id),flags:p.flags.filter(keep),
        people:p.people.map(r=>({...r,placements:r.placements.filter(keep)})),
        scenes:p.scenes.map(s=>({...s,doors:s.doors.filter(keep),exercises:s.exercises?.filter(keep)}))};
      for(const type of Object.keys(cards))draft[type]=p[type].filter(row=>row.group!==id);
      const lost=order.lostEntries(p,draft);
      return {owned:objects.filter(o=>o.group===id),incoming,outgoing,tests,indirect:indirectPaths(id),lost};
    }
    return {objects,links,consumers,impact};
  }
  // Записи остаются в сценах. Карточка задания получает те же объекты и причины связи.
  function exercises(p,task,location){
    if(location && !location.exercises?.length)return [];
    const {links}=analyze(p);
    const sources=new Map(),names=new Map(),uses=new Map(),conditions=new Map();
    function add(index,key,row){
      if(!index.has(key))index.set(key,[]);
      index.get(key).push(row);
    }
    for(const result of M.storyResults(p)){
      sources.set(result.id,result.source);
      add(names,result.source,result);
    }
    const source=to=>to.type==='quests'?to.id:to.type==='results'?sources.get(to.id):undefined;
    for(const link of links){
      const id=source(link.to);
      if(id)add(uses,id,link);
      if(link.from.part?.startsWith('exercise/') && link.path!=='quest')add(conditions,link.from.part,link);
    }
    const rows=[];
    for(const scene of location?[location]:p.scenes)for(const ex of scene.exercises??[]){
      const part='exercise/'+ex.id;
      const own=task && ex.owner?.type==='quests' && ex.owner.id===task.id;
      const gates=conditions.get(part)??[];
      const dependencies=(uses.get(ex.quest)??[]).filter(l=>!(l.from.part===part && l.path==='quest'));
      const named=names.get(ex.quest)??[];
      const reasons=[];
      if(own)reasons.push('Владелец');
      if(task?.id===ex.quest)reasons.push('Факт победы');
      if(task && gates.some(l=>source(l.to)===task.id))reasons.push('Условие мини-игры');
      if(task && dependencies.some(l=>l.from.type==='quests' && l.from.id===task.id))
        reasons.push('Задание использует факт');
      if(task && !reasons.length)continue;
      const blocks=own || task?.id===ex.quest || task && gates.some(l=>l.to.type==='quests' && l.to.id===task.id);
      rows.push({scene,ex,part,own,reasons,blocks,dependencies,named});
    }
    return rows;
  }
  return {analyze,exercises};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('./town-story-order'):TownStoryOrder);
if(typeof module!=='undefined')module.exports=TownStoryLinks;
