// Проверка сюжетных путей использует данные проекта и изолированный запуск ядра.
const TownStoryCheck=((M,E,order)=>{
  'use strict';
  // Компоненты сильной связности. Самоссылка тоже образует цикл.
  function cycles(edges){
    const index=new Map(),low=new Map(),stack=[],active=new Set(),found=[];
    function visit(key){
      index.set(key,index.size);low.set(key,index.get(key));
      stack.push(key);active.add(key);
      for(const to of edges.get(key)??[]){
        if(!index.has(to)){
          visit(to);low.set(key,Math.min(low.get(key),low.get(to)));
        }else if(active.has(to))low.set(key,Math.min(low.get(key),index.get(to)));
      }
      if(low.get(key)!==index.get(key))return;
      const group=new Set();
      let item;
      do{
        item=stack.pop();group.add(item);active.delete(item);
      }while(item!==key);
      if(group.size>1 || edges.get(key)?.has(key))found.push(group);
    }
    for(const key of edges.keys())if(!index.has(key))visit(key);
    return found;
  }
  // Для отчёта нужен реальный путь по рёбрам, а не порядок обхода компоненты.
  function chain(edges,group,start,label){
    const queue=[start],prev=new Map([[start,null]]);
    for(const key of queue)for(const to of edges.get(key)??[]){
      if(to===start){
        const path=[start];
        for(let k=key;k!=null;k=prev.get(k))path.push(k);
        return path.reverse().map(label).join(' → ');
      }
      if(group.has(to) && !prev.has(to)){prev.set(to,key);queue.push(to);}
    }
  }
  const number=id=>'№'+id;
  function inspect(p,graph=order.analyze(p,{},false)){
    const issues=[],locked=new Set(),{truth}=graph;
    const exercises=new Map(p.scenes.flatMap(s=>(s.exercises??[]).map(ex=>[ex.id,ex])));
    const target=(type,row,part)=>({type,id:row.id,part,group:row.group});
    function report(level,at,code,message){
      issues.push({level,code,message,...at});
    }
    function checkDialogue(type,row){
      const {dialog,id}=row,key=type+'/'+id;
      if(!dialog || !graph.reachable(key))return;
      const label=(type==='sms'?'СМС':'Задание')+' №'+id+' «'+row.name+'»';
      const {alternate,routes}=graph.dialogue(type,row,locked);
      const nodes=new Map(dialog.nodes.map(n=>[n.id,n]));
      const edges=new Map(),visited=new Set(),normalEnd=new Set();
      const todo=new Set();
      if(alternate!==true)todo.add(dialog.start);
      if(alternate!==false)todo.add(dialog.alternateStart.node);
      for(const nodeId of todo){
        const node=nodes.get(nodeId);
        if(!node)continue;
        visited.add(nodeId);
        const here=target(type,row,'node-'+nodeId);
        const heading=label+' · реплика №'+nodeId;
        const possible=new Set();
        edges.set(nodeId,possible);
        const {answers,transitions}=routes(node);
        if(node.answers.length){
          const waits=answers.map(({a})=>number(a.id)+' · '+graph.describe(a.when)).join(' / ');
          if(!transitions.length){
            report('critical',here,'noAnswer',heading+' · ни один ответ не может появиться. '+waits+'. Измените условия или добавьте запасной ответ без условия.');
          }else{
            if(!answers.some(item=>item.value===true)){
              report('warning',here,'waitAnswer',heading+' · возможна пауза без ответов. '+waits+'. Проверьте ожидание события или добавьте запасной ответ.');
            }
            for(const {a,value} of answers)if(value===false){
              report('warning',target(type,row,'answer-'+a.id),'hiddenAnswer',heading+' · ответ №'+a.id+' недоступен. Проверьте условие «'+graph.describe(a.when)+'».');
            }
          }
        }
        for(const {to} of transitions){
          if(!to)normalEnd.add(nodeId);
          else{possible.add(to);todo.add(to);}
        }
      }
      for(const group of cycles(edges)){
        if([...group].some(id=>normalEnd.has(id)||[...edges.get(id)].some(to=>!group.has(to))))continue;
        const first=Math.min(...group);
        report('critical',target(type,row,'node-'+first),'dialogCycle',label+' · цикл реплик без выхода '+chain(edges,group,first,number)+'. Добавьте переход к завершению или ответ с выходом.');
      }
      for(const node of dialog.nodes)if(!visited.has(node.id)){
        report('warning',target(type,row,'node-'+node.id),'orphan',label+' · нет перехода к реплике №'+node.id+' из возможных начал разговора. Проверьте начальные реплики и переходы.');
      }
    }
    const blocked=new Set();
    function checkEntry(entry,condition,context,part,what){
      if(!condition || truth(condition,context)!==false)return;
      if(truth(condition,{})===false)return;
      const self=truth(condition,{scene:context.scene})!==false;
      const cause=self?'условие ждёт собственного результата (№'+context.quest+')':'условие не выполняется в сцене №'+context.scene;
      report('critical',target(entry.type,entry,part),'gate',entry.kind+' №'+entry.number+' «'+entry.title+'» · '+what+' · '+cause+'. Проверьте «'+graph.describe(condition)+'».');
      blocked.add(entry.key);
    }
    for(const entry of graph.entries.values()){
      if(entry.type==='scenes'){
        const ex=exercises.get(entry.number);
        const context={quest:ex.quest,scene:entry.id};
        checkEntry(entry,ex.visibleWhen,context,entry.part,'появление');
        if(!blocked.has(entry.key))checkEntry(entry,ex.when,context,entry.part,'запуск');
      }
      if(entry.type==='quests'){
        const q=M.byId(p.quests,entry.id);
        for(const message of entry.placementWarnings??[])
          report('warning',target('quests',entry,'when'),'placement','Задание №'+q.id+' · '+message);
        for(const conflict of entry.placementConflicts??[]){
          const {message,blocked:always}=conflict;
          report(always?'critical':'warning',target('quests',entry,'when'),'placement',
            'Задание №'+q.id+' «'+q.name+'» · '+(always?'встреча недоступна':'проверьте один из путей к встрече')+
            '. Выигрывает другое размещение · '+message+'. Проверьте условия и приоритет.');
          if(always)blocked.add(entry.key);
        }
        checkEntry(entry,M.dialogCondition(q),{quest:q.id,scene:q.scene},'dialogWhen','разговор');
        if(!blocked.has(entry.key) && q.mode!=='accept' && !graph.reachable('quests/'+q.id+'/accepted'))
          checkEntry(entry,q.when,{quest:q.id},'when','запуск');
      }
    }
    const waits=graph.waiting();
    function entryFor(key){
      return graph.entries.get(key)??graph.entries.get(key.split('/').slice(0,2).join('/'));
    }
    function step(key){
      const entry=entryFor(key);
      if(entry){
        const stage=key.split('/')[2];
        const suffix={done:' (завершение)',active:' (старт)',accepted:' (принятие)',delivered:' (доставка)',read:' (прочтение)'};
        return entry.kind+' №'+entry.number+(suffix[stage]??'');
      }
      const [type,id]=key.split('/');
      return ({flags:'Метка',access:'Сцена',quests:'Факт'})[type]+' №'+id;
    }
    for(const group of cycles(waits)){
      if(graph.hasExternalStart(group))continue;
      // Например, ответ сам выдаёт факт, которого ждёт для появления.
      for(const key of group)locked.add(key);
      const members=[...group].filter(k=>graph.entries.has(k) || /^quests\/\d+\/active$/.test(k));
      if(!members.length || members.some(k=>blocked.has(entryFor(k)?.key)))continue;
      const key=members.sort()[0],entry=entryFor(key);
      if(!entry)continue;
      const path=chain(waits,group,key,step).split(' → ').filter((s,i,a)=>s!==a[i-1]).join(' → ');
      report('critical',target(entry.type,entry,entry.part??'when'),'dependency',entry.title+' · замкнутая зависимость без начального пути. '+path+'. Добавьте независимый способ запуска или получения результата.');
      for(const k of members)blocked.add(entryFor(k)?.key);
    }
    for(const entry of graph.entries.values())if(entry.level===undefined && !blocked.has(entry.key)){
      report('warning',target(entry.type,entry,entry.part??'when'),'unreachable',
        entry.kind+' №'+entry.number+' «'+entry.title+'» · граф не нашёл путь от начала игры. Проверьте условия, место встречи и команды.');
    }
    for(const q of p.quests)if(q.mode!=='fact')checkDialogue('quests',q);
    for(const sms of p.sms)checkDialogue('sms',sms);
    checkPauses(p,report,truth);
    return issues;
  }

  function checkPauses(p,report,truth){
    const edges=new Map();
    function dependencies(c,set){
      if(truth(c,{})!==undefined)return;
      if(c.quest && ['active','paused'].includes(c.stage))set.add(c.quest);
      for(const child of c.all??c.any??[])dependencies(child,set);
    }
    for(const q of p.quests)if(q.mode!=='fact'){
      const set=new Set();
      dependencies(q.pause,set);edges.set(q.id,set);
    }
    const groups=cycles(edges);
    if(!groups.length)return;
    let repeated=[];
    try{E.create(p,undefined,{preview:true});}catch(error){
      if(!error.stages)throw error;
      if(error.stages.repeated)repeated=error.stages.ids;
    }
    for(const group of groups){
      const id=Math.min(...group),q=M.byId(p.quests,id);
      const confirmed=[...group].some(key=>repeated.includes(key));
      const reason=confirmed?'При старте игры повторяются одни и те же стадии.':'Проверьте, могут ли эти условия сработать одновременно.';
      report(confirmed?'critical':'warning',{type:'quests',id,part:'pause',group:q.group},'pauseCycle',
        'Цикл условий паузы '+chain(edges,group,id,number)+'. '+reason+' Измените одну из проверок стадии.');
    }
  }
  return {inspect};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('../game/town-engine'):TownEngine,
   typeof module!=='undefined'?require('./town-story-order'):TownStoryOrder);
if(typeof module!=='undefined')module.exports=TownStoryCheck;
