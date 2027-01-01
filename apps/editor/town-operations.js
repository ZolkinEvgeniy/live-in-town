// Операции редактора работают с текущей редакцией контента, без DOM и профиля игрока.
const TownOperations=((M,links,order)=>{
  'use strict';
  const conflict='Редакция изменилась. Проверьте последствия ещё раз.';
  function checkVersion(expected,current){
    if(expected==null || expected!==current)throw Error(conflict);
  }
  function results(project){
    const map=new Map();
    for(const result of M.storyResults(project)){
      if(map.has(result.id))throw Error('Повтор результата №'+result.id);
      map.set(result.id,result);
    }
    return map;
  }
  // В пакет могут одновременно входить новые задания, условия и несколько замен.
  // Находим замены по постоянному ID только после сборки выбранных предложений.
  function review(before,after,version){
    const previous=results(before),changes=[];
    for(const [id,result] of results(after)){
      const old=previous.get(id);
      if(!old)continue;
      if(old.group!==result.group)throw Error('Результат №'+id+' должен остаться в исходной истории.');
      if(old.source===result.source)continue;
      const path='groups#'+result.group+'.results#'+id+'.source';
      const quest=M.byId(after.quests,result.source);
      if(!quest || quest.group!==result.group)throw Error(path+' · Выберите задание или факт этой истории.');
      changes.push({id,group:result.group,from:old.source,to:result.source,path,name:result.name});
    }
    if(!changes.length)return null;
    const index=links.analyze(after);
    for(const change of changes)change.users=index.consumers(change.id);
    return {version,changes,lost:order.lostEntries(before,after)};
  }
  // Копируем только изменённые ветки. В исходный проект ничего не записываем.
  function propose(project,changes){
    const current=results(project),sources=new Map();
    for(const {id,group,from,to} of changes){
      const row=current.get(id);
      if(!row || row.group!==group || row.source!==from)throw Error(conflict);
      if(sources.has(id))throw Error('Повтор замены результата №'+id);
      sources.set(id,to);
    }
    return {...project,groups:project.groups.map(g=>!g.results?.some(r=>sources.has(r.id))?g:{
      ...g,results:g.results.map(r=>sources.has(r.id)?{...r,source:sources.get(r.id)}:r)
    })};
  }
  function prepare(project,changes,version){
    return review(project,propose(project,changes),version);
  }
  function commit(project,plan,version,candidate){
    checkVersion(plan.version,version);
    const next=candidate??propose(project,plan.changes);
    const checked=review(project,next,version);
    const signature=p=>JSON.stringify(p?.changes.map(({id,group,from,to})=>[id,group,from,to]));
    if(signature(checked)!==signature(plan))throw Error(conflict);
    if(checked.lost.length)throw Error('Замена закрывает шаги по графу ('+checked.lost.length+').');
    const inverse=checked.changes.map(({id,group,from,to})=>({id,group,from:to,to:from}));
    return {next,inverse};
  }
  const cardTypes={quest:'quests',fact:'quests',mail:'mail',sms:'sms'};
  function node(project,speaker){
    return {id:M.take(project,'nodes'),speaker,phrase:M.phrase(),to:0,commands:[],answers:[]};
  }
  function dialog(project,speaker){
    const first=node(project,speaker);
    return {version:1,start:first.id,nodes:[first]};
  }
  function opening(p,{group,kind,gate='off',after}){
    if(kind==='fact'||gate==='always'||kind==='mail' && gate==='command')return M.empty();
    if(gate==='off')return {any:[]};
    if(gate==='quest' && M.byId(p.quests,after)?.group===group)return {quest:after,stage:'done'};
    if(gate==='result' && M.byId(M.storyResults(p),after))return {result:after};
    throw Error('Выберите задание своей истории или существующий результат.');
  }
  // Предложение использует копию счётчиков. Отказ не расходует ID.
  function prepareCard(p,request,version){
    const {kind,group,person,scene,target=0}=request;
    if(!Object.hasOwn(cardTypes,kind))throw Error('Выберите вид карточки.');
    const type=cardTypes[kind],name=request.name?.trim();
    if(!M.byId(p.groups,group))throw Error('Выберите существующую историю.');
    if(!name)throw Error('Заполните название карточки.');
    if(kind!=='fact' && !M.byId(p.people,person))throw Error('Выберите персонажа.');
    if((kind==='quest'||kind==='sms' && scene!==0) && !M.byId(p.scenes,scene))throw Error('Выберите сцену.');
    const draft={next:{...p.next}};
    const row={id:M.take(draft,type),name,group,when:opening(p,request)};
    if(type==='quests'){
      const fact=kind==='fact';
      Object.assign(row,{mode:fact?'fact':'click',hidden:fact,scene:fact?0:scene,person:fact?0:person,
        participants:[],journal:'',priority:0,pause:{any:[]}});
    }else row.person=person;
    if(kind==='sms')row.deliveryScene=scene;
    if(kind==='quest'||kind==='sms')row.dialog=dialog(draft,person);
    if(kind==='mail'){
      const quest=M.byId(p.quests,target);
      if(target!==0 && (quest?.group!==group || quest.mode==='fact'))throw Error('Выберите поручение этой истории.');
      Object.assign(row,{mode:request.gate==='command'?'command':'condition',subject:M.phrase(),body:M.phrase(),target});
    }
    if(M.byId(p[type],row.id)||!Number.isSafeInteger(draft.next[type]))throw Error('Проверьте счётчик карточек.');
    const warnings=[];
    if(kind==='quest' && !M.byId(p.people,person).placements.some(a=>a.scene===scene))
      warnings.push('У персонажа нет размещения в этой сцене. Его можно добавить из задания.');
    if(kind==='fact')warnings.push('Факт устанавливается командой завершения или мини-игрой. В журнале он скрыт.');
    else if(row.when.any)warnings.push('Условие открытия выключено. Настройте его в карточке, когда подготовите текст.');
    else if(row.mode==='command')warnings.push('Письмо будет ждать команды доставки.');
    else if(row.when.all)warnings.push('Условие выполнено с начала игры. Замените текст заготовки перед выпуском.');
    if(kind==='quest')warnings.push('Для завершения задания добавьте команду в нужную реплику или ответ.');
    return {version,card:{action:'create',type,row,request:{...request}},warnings};
  }
  function commitCard(p,plan,version){
    checkVersion(plan.version,version);
    const {type,row,action,request}=plan.card;
    const current=M.byId(p[type],row.id);
    let next;
    if(action==='remove'){
      if(!current || current.group!==row.group)throw Error(conflict);
      next={...p,[type]:p[type].filter(r=>r.id!==row.id)};
    }else{
      if(current || !M.byId(p.groups,row.group))throw Error(conflict);
      const counters={...p.next};
      if(action==='create'){
        const fresh=prepareCard(p,request,version).card;
        if(fresh.type!==type || JSON.stringify(fresh.row)!==JSON.stringify(row))throw Error(conflict);
        counters[type]=row.id+1;
        if(row.dialog)counters.nodes=row.dialog.start+1;
      }else if(action!=='restore')throw Error('Неизвестная операция с карточкой.');
      next={...p,next:counters,[type]:[...p[type],structuredClone(row)]};
    }
    // Удалённые номера не выдаём новым карточкам. Повтор возвращает прежнюю запись.
    const inverse={type,row:structuredClone(current??row),action:action==='remove'?'restore':'remove'};
    return {next,inverse};
  }
  // Сначала пробуем свободное место рядом с центром иллюстрации.
  function exerciseArea(p,scene){
    const occupied=[...scene.exercises??[],...scene.doors,...scene.props,
      ...p.quests.filter(q=>q.mode==='spot' && q.scene===scene.id),
      ...p.people.flatMap(person=>person.placements.filter(a=>a.scene===scene.id && !a.dialogOnly))];
    for(const y of [35,4,66])for(const x of [40,18,62,0,80]){
      const area={x,y,w:20,h:30};
      if(!occupied.some(row=>row.area && M.overlaps(area,row.area)))return area;
    }
    return M.area();
  }
  // Из образца переносим только содержимое выбора. Все связи с миром задаются заново.
  function choiceContent(p,template,draft){
    if(template){
      const source=p.scenes.flatMap(s=>s.exercises??[]).find(ex=>ex.id===template);
      if(!source)throw Error('Образец мини-игры не найден.');
      const {presentation,shelfSize,prompt,wrong,success,options}=source;
      const content=structuredClone({presentation:presentation??'items',prompt,wrong,success,options});
      if(shelfSize)content.shelfSize=shelfSize;
      for(const o of content.options)o.id=M.take(draft,'exerciseOptions');
      return content;
    }
    const phrase=(en,ru)=>({...M.phrase(),en,ru});
    return {
      presentation:'items',
      prompt:phrase('Choose the green fruit.','Выбери зелёный фрукт.'),
      wrong:phrase('Check the color.','Проверь цвет.'),
      success:phrase('That’s the one!','Вот он!'),
      options:[
        {id:M.take(draft,'exerciseOptions'),phrase:phrase('Apple','Яблоко'),color:'red',correct:false},
        {id:M.take(draft,'exerciseOptions'),phrase:phrase('Pear','Груша'),color:'green',correct:true}
      ]
    };
  }
  function prepareExercise(p,request,version){
    const task=request.task===undefined?null:M.byId(p.quests,request.task);
    if(request.task!==undefined && (!task || task.mode==='fact'))throw Error('Выберите задание с местом встречи.');
    const group=task?task.group:request.group;
    if(!M.byId(p.groups,group))throw Error('Выберите историю мини-игры.');
    const scene=M.byId(p.scenes,request.scene??task?.scene);
    if(!scene)throw Error('Выберите сцену мини-игры.');
    const person=request.person??(task?.person||p.people[0]?.id);
    if(!M.byId(p.people,person))throw Error('Выберите, кто принимает предмет.');
    const name=request.name?.trim();
    if(!name)throw Error('Укажите название мини-игры.');
    const gate=request.gate??(task?'active':'always');
    if(gate!=='always' && (!task || !['active','done','accepted'].includes(gate)))
      throw Error('Проверьте условие запуска.');
    const draft={next:{...p.next}};
    let fact;
    if(request.result){
      fact=M.byId(p.quests,request.result);
      if(fact?.mode!=='fact' || fact.group!==group)throw Error('Выберите факт из этой истории.');
    }else{
      fact=prepareCard(p,{kind:'fact',group,name:name+' · результат'},version).card.row;
      draft.next.quests=fact.id+1;
    }
    const ex={
      id:M.take(draft,'exercises'),name,area:exerciseArea(p,scene),
      owner:task?{type:'quests',id:task.id}:{type:'groups',id:group},
      ...(gate==='always'?{}:{when:{quest:task.id,stage:gate}}),
      quest:fact.id,person,destination:scene.id,onExit:'restart',
      ...choiceContent(p,request.template,draft)
    };
    const overlap=(scene.exercises??[]).filter(o=>M.overlaps(ex.area,o.area));
    const shared=p.scenes.flatMap(s=>s.exercises??[]).filter(o=>o.quest===fact.id);
    return {version,request:{...request},scene:scene.id,ex,fact,createFact:!request.result,
      counters:draft.next,overlap:overlap.map(o=>o.id),shared:shared.map(o=>o.id)};
  }
  function commitExercise(p,plan,version){
    checkVersion(plan.version,version);
    const fresh=prepareExercise(p,plan.request,version);
    if(JSON.stringify(fresh)!==JSON.stringify(plan))throw Error(conflict);
    const {ex,fact,createFact,scene,counters}=fresh;
    const next={...p,next:counters,quests:createFact?[...p.quests,fact]:p.quests,
      scenes:p.scenes.map(s=>s.id===scene?{...s,exercises:[...s.exercises??[],ex]}:s)};
    return next;
  }
  function history(project,record){
    const name=record.name.trim();
    if(!name)throw Error('Укажите название предыстории.');
    const saved={...record,name};
    for(const [field,type] of Object.entries(M.presetRefs)){
      const ids=record[field]??[];
      if(ids.some(id=>!M.byId(project[type],id)))throw Error('Проверьте ссылки предыстории · '+field);
      if(ids.length)saved[field]=[...new Set(ids)];
      else delete saved[field];
    }
    if(saved.accepted?.some(id=>saved.finished?.includes(id)))throw Error('Задание нельзя одновременно принять и завершить.');
    return saved;
  }
  return {prepare,review,commit,checkVersion,prepareCard,commitCard,prepareExercise,commitExercise,node,dialog,cardTypes,history};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('./town-story-links'):TownStoryLinks,
   typeof module!=='undefined'?require('./town-story-order'):TownStoryOrder);
if(typeof module!=='undefined')module.exports=TownOperations;
