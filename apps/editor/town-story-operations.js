// Одна правка объединяет сюжет, источники словаря и ссылки учебных материалов.
// Все изменения до подтверждения выполняются на отдельных копиях данных.
const TownStoryOperations=((M,A,links,operations)=>{
  'use strict';
  const types=['quests','sms','mail'];
  const content=({town,dictionary,training})=>({town,dictionary,training});
  const own=(p,id,row)=>M.ownerGroup(p,row.owner)===id;
  const cards=(p,id)=>types.flatMap(type=>p[type].filter(row=>row.group===id));
  function duplicate(p,id,name,report){
    const group=M.byId(p.groups,id);
    if(!name || p.groups.some(g=>g.name.trim()===name))throw Error('Укажите новое название истории.');
    const maps=new Map();
    function allocate(type,old){
      if(!maps.has(type))maps.set(type,new Map());
      const map=maps.get(type);
      if(map.has(old))throw Error('Номер повторяется · '+type+' №'+old);
      const next=M.take(p,type);map.set(old,next);return next;
    }
    const ref=(type,value)=>maps.get(type)?.get(value)??value;
    // Сначала выдаём все номера, включая ссылки вперёд и циклы диалога.
    const dest=allocate('groups',id);
    for(const result of group.results??[])allocate('results',result.id);
    for(const flag of p.flags)if(own(p,id,flag))allocate('flags',flag.id);
    for(const type of types)for(const row of p[type])if(row.group===id){
      allocate(type,row.id);
      for(const node of row.dialog?.nodes??[]){
        allocate('nodes',node.id);
        for(const answer of node.answers)allocate('answers',answer.id);
        for(const part of [node,...node.answers])for(const cmd of part.commands)allocate('commands',cmd.id);
      }
    }
    function condition(c){
      if(!c)return;
      for(const child of c.all??c.any??[])condition(child);
      for(const [key,type] of Object.entries({quest:'quests',sms:'sms',flag:'flags',result:'results'}))
        if(c[key])c[key]=ref(type,c[key]);
    }
    function clone(row){
      const copy=structuredClone(row);
      if(copy.owner)copy.owner.id=ref(copy.owner.type,copy.owner.id);
      condition(copy.when);
      return copy;
    }
    const story=structuredClone(group);
    story.id=dest;story.name=name;
    for(const result of story.results??[]){
      result.id=ref('results',result.id);result.source=ref('quests',result.source);
    }
    p.groups.push(story);
    for(const type of types)for(const row of p[type].filter(r=>r.group===id)){
      const copy=clone(row);
      copy.id=ref(type,row.id);copy.group=dest;
      condition(copy.pause);condition(copy.dialogWhen);
      for(const goal of copy.goals??[])goal.quest=ref('quests',goal.quest);
      if(type==='mail')copy.target=ref('quests',copy.target);
      const d=copy.dialog;
      if(d){
        d.version=1;d.start=ref('nodes',d.start);
        if(d.alternateStart){
          d.alternateStart.node=ref('nodes',d.alternateStart.node);
          condition(d.alternateStart.when);
        }
        for(const node of d.nodes)for(const part of [node,...node.answers]){
          part.id=ref(part===node?'nodes':'answers',part.id);
          part.to=ref('nodes',part.to);condition(part.when);
          for(const cmd of part.commands){
            cmd.id=ref('commands',cmd.id);cmd.target=ref(M.targetType[cmd.type],cmd.target);
          }
        }
      }
      p[type].push(copy);
    }
    function append(rows,transform){
      for(const row of rows.filter(r=>own(p,id,r))){
        const copy=clone(row);transform(copy);rows.push(copy);
      }
    }
    append(p.flags,r=>r.id=ref('flags',r.id));
    for(const person of p.people)append(person.placements,r=>r.id=M.take(p,'placements'));
    for(const scene of p.scenes){
      append(scene.doors,r=>r.id=M.take(p,'doors'));
      append(scene.exercises??[],ex=>{
        ex.id=M.take(p,'exercises');
        for(const option of ex.options)option.id=M.take(p,'exerciseOptions');
        condition(ex.visibleWhen);
        const result=ref('quests',ex.quest);
        if(result===ex.quest)report.notes.push('У мини-игры №'+ex.id+' общий результат с оригиналом · факт №'+result+'. Победа закроет обе игры.');
        ex.quest=result;
        const overlaps=scene.exercises.filter(other=>M.overlaps(other.area,ex.area));
        if(overlaps.length)report.notes.push(scene.name+' · область мини-игры №'+ex.id+' пересекается с '+overlaps.map(o=>'№'+o.id).join(', ')+'. Проверьте размещение.');
      });
      const local=new Map();
      for(const card of scene.cards?.filter(c=>c.group===id)??[]){
        const copy=clone(card);
        copy.id=Math.max(0,...scene.cards.map(c=>c.id))+1;copy.group=dest;
        for(const section of copy.sections)condition(section.when);
        if(copy.board){
          delete copy.board;
          report.notes.push('У снимка уже есть стенд. Выберите для копии другой снимок и стенд в сцене «'+scene.name+'».');
        }
        local.set(card.id,copy.id);scene.cards.push(copy);
      }
      append(scene.props,r=>{
        if(local.has(r.card))r.card=local.get(r.card);
        for(const key of ['during','hideDuring'])if(r[key])r[key]=r[key].map(n=>ref('nodes',n));
        if(r.slot){
          const free=M.slots.find(s=>!scene.props.some(item=>item.slot===s.id));
          if(!free)throw Error('Освободите место для экспоната в сцене «'+scene.name+'».');
          r.slot=free.id;report.notes.push('Место для копии экспоната · '+free.name);
        }
      });
    }
    append(p.testHistories??[],h=>{
      h.id='story-'+dest+'-'+h.id;
      if(p.testHistories.some(existing=>existing.id===h.id))throw Error('Номер предыстории уже занят.');
      h.name=name+' · '+h.name;
      for(const [key,type] of Object.entries(M.presetRefs))if(h[key])h[key]=h[key].map(v=>ref(type,v));
    });
    report.destination=dest;
    return ref;
  }
  function remove(p,id){
    // До удаления заданий определяем принадлежность вложенных объектов.
    const keep=r=>!own(p,id,r);
    for(const person of p.people)person.placements=person.placements.filter(keep);
    for(const scene of p.scenes){
      scene.doors=scene.doors.filter(keep);scene.props=scene.props.filter(keep);
      if(scene.cards)scene.cards=scene.cards.filter(c=>c.group!==id);
      if(scene.exercises)scene.exercises=scene.exercises.filter(keep);
    }
    p.flags=p.flags.filter(keep);
    if(p.testHistories)p.testHistories=p.testHistories.filter(keep);
    for(const type of types)p[type]=p[type].filter(row=>row.group!==id);
    p.groups=p.groups.filter(g=>g.id!==id);
  }
  function examples(next,selected,ref,report){
    const {dictionary:d,training:h}=next,ids=new Map();
    for(const example of selected){
      if(!ref){ids.set(example.id,null);continue;}
      const copy=structuredClone(example),s=copy.source;
      copy.id=A.uid('example');
      s.id=ref(s.kind==='quest'?'quests':s.kind,s.id);
      if(s.kind!=='mail')s.node=ref('nodes',s.node);
      if(s.answer)s.answer=ref('answers',s.answer);
      d.examples.push(copy);ids.set(example.id,copy.id);
    }
    // Сохраняем ограничения перевода, контексты синонимов и состав упражнений.
    function adjust(row,key){
      if(!row[key]?.some(id=>ids.has(id)))return;
      row[key]=ref?[...row[key],...row[key].filter(id=>ids.has(id)).map(id=>ids.get(id))]:
        row[key].filter(id=>!ids.has(id));
    }
    for(const m of d.meanings)for(const tr of m.translations)adjust(tr,'exampleIds');
    for(const pair of d.synonyms)for(const dir of pair.directions){
      // Пустой список снимает ограничение и разрешает синоним во всех контекстах.
      if(!ref && dir.contextIds?.length && dir.contextIds.every(id=>ids.has(id)))
        report.blockers.push({message:'Выберите другой контекст синонима · '+dir.from,meaning:dir.from});
      adjust(dir,'contextIds');
    }
    for(const item of h.items)adjust(item,'exampleIds');
    if(!ref){
      for(const row of h.materials??[]){
        if([row,row.settings].some(r=>r && (ids.has(r.exampleId)||r.exampleIds?.some(id=>ids.has(id)))))
          report.blockers.push({message:'Замените пример в материале упражнения №'+row.exerciseId,meaning:row.meaningId});
      }
      for(const link of d.homophones)if(ids.has(link.exampleId))report.blockers.push({
        message:'Замените пример омофона «'+link.answer+'».',meaning:link.meaningId});
      d.examples=d.examples.filter(e=>!ids.has(e.id));
    }
  }
  function prepare(state,request,version){
    const {id,action}=request,p=state.town,group=M.byId(p.groups,id);
    if(!group || !['copy','remove'].includes(action))throw Error('Выберите историю и действие.');
    const index=links.analyze(p),owned=index.objects.filter(o=>o.group===id);
    const lines=new Set(A.sources(p).filter(l=>l.group===id).map(l=>l.id));
    const selected=state.dictionary.examples.filter(e=>e.source && lines.has(A.sourceId(e.source)));
    const outgoing=index.links.filter(l=>l.from.group===id && l.to.group!==id);
    const report={id,action,version,group:group.name,owned,outgoing,blockers:[],notes:[],
      cards:cards(p,id).length,results:group.results?.length??0,examples:selected.length};
    if(state.releaseIds?.length)report.notes.push('Для выпуска изменений истории выберите «Весь проект» при проверке редакции.');
    if(action==='remove'){
      for(const link of index.links)if(link.to.group===id && link.from.group!==id)
        report.blockers.push({message:link.from.name+' · '+link.path+' → '+(link.to.name??'№'+link.to.id),from:link.from,path:link.path});
      if(state.training.storyGroupId===id)report.blockers.push({message:'История указана в настройках тренажёра.'});
    }else{
      if(owned.some(o=>o.placement))report.notes.push('Размещения будут скопированы. Проверьте приоритеты у общих персонажей.');
      if(owned.some(o=>o.part?.startsWith('card/')))report.notes.push('Отметки карты и записки общего зала сохраняют прежние ссылки.');
    }
    const next=structuredClone(content(state));
    try{
      let ref;
      if(action==='copy')ref=duplicate(next.town,id,request.name?.trim(),report);
      else remove(next.town,id);
      examples(next,selected,ref,report);
      for(const lost of A.removalImpact(p,next.town,next.dictionary).lost)
        report.blockers.push({message:'Пропадёт путь · '+lost.kind+' №'+lost.number+' · '+lost.title,from:lost});
      if(!report.blockers.length){
        M.validate(next.town,p,true);
        const errors=A.inspect({...state,...next}).filter(i=>i.level==='critical');
        for(const error of errors)report.blockers.push({message:error.message,meaning:error.meaningId});
      }
    }catch(error){report.blockers.push({message:error.message});}
    if(!report.blockers.length)report.next=next;
    return report;
  }
  function commit(state,plan,version){
    operations.checkVersion(plan.version,version);
    if(!plan.next || plan.blockers.length)throw Error('Сначала исправьте зависимости истории.');
    return {...state,...plan.next,phase:'draft'};
  }
  return {prepare,commit,content};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('./author-model'):AuthorModel,
   typeof module!=='undefined'?require('./town-story-links'):TownStoryLinks,
   typeof module!=='undefined'?require('./town-operations'):TownOperations);
if(typeof module!=='undefined')module.exports=TownStoryOperations;
