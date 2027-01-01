const TownEngine = ((Exercise,Release,M) => {
  const get = (rows,id) => rows.find(row=>row.id===id);
  function journal(s,q){
    if(q.hidden || !q.journal.trim() || s.journal.some(j=>j.id===q.id))return;
    s.journal.push({id:q.id,text:q.journal});
  }
  function create(source,saved,{preview=false}={}) {
    const s=saved?.version===1 ? structuredClone(saved) : {version:1,scene:1,quests:{},sms:{},mail:{},flags:{},addresses:{},positions:{},executed:{},queue:{},tick:0,journal:[],log:[],automatic:null};
    const {project,hidden,paused}=Release.forPlayer(source,s,preview);
    const remember=(id,event)=>{if(!preview)Release.remember(source,s,id,event);};
    const quests=[...project.quests].sort((a,b)=>a.id-b.id);
    const meetings=new Map(quests.map(q=>[q.id,M.dialogCondition(q)]));
    const resultSources=new Map(project.groups.flatMap(g=>(g.results??[]).map(r=>[r.id,r.source])));
    const getQuest=id=>s.quests[id] ||= {stage:'new',accepted:null};
    const stage=id=>s.quests[id]?.stage || 'new';
    function test(c,sceneId=s.scene) {
      if(c.all)return c.all.every(part=>test(part,sceneId));
      if(c.any)return c.any.some(part=>test(part,sceneId));
      if(c.result)return stage(resultSources.get(c.result))==='done';
      if(c.quest)return c.stage==='accepted'?Boolean(s.quests[c.quest]?.accepted):stage(c.quest)===c.stage;
      if(c.sms)return Boolean(s.sms[c.sms]?.[c.stage]);
      if(c.scene)return sceneId===c.scene;
      return Boolean(s.flags[c.flag]);
    }
    // Старое поле содержало индексы массива. Они не являются ID размещений.
    delete s.visitPlacements;
    function placement(person,sceneId=s.scene){
      let best;
      for(const rule of person.placements){
        if(!test(rule.when,sceneId))continue;
        if(!best || rule.priority>best.priority || rule.priority===best.priority && rule.id<best.id)best=rule;
      }
      return best;
    }
    function retainedPlacement(person){
      const id=s.visitPlacementIds?.[person.id];
      if(!id)return;
      const rule=get(person.placements,id);
      if(rule?.stayUntilExit && rule.scene===s.scene)return rule;
    }
    function visiblePlacement(person){
      const current=placement(person);
      if(current?.scene===s.scene)return current;
      return retainedPlacement(person)??current;
    }
    const present=(id,sceneId)=>{const p=get(project.people,id);return p && placement(p,sceneId)?.scene===sceneId;};
    const here=(q,sceneId=s.scene)=>(!meetings.get(q.id) || test(meetings.get(q.id),sceneId)) && q.scene===sceneId &&
      (q.mode==='spot' || present(q.person,sceneId)) && q.participants.every(id=>present(id,sceneId));
    function open(q,sceneId=s.scene) {
      if(stage(q.id)==='done'||q.mode==='fact')return false;
      const accepted=s.quests[q.id]?.accepted;
      return q.mode==='accept'?Boolean(accepted):Boolean(accepted)||test(q.when,sceneId);
    }
    const eligible=(q,sceneId=s.scene)=>open(q,sceneId) && !test(q.pause,sceneId) && stage(q.id)!=='paused';
    function goals(id){
      const rows=get(project.quests,id)?.goals??[];
      return rows.map(({quest,text})=>({quest,text,done:stage(quest)==='done'}));
    }
    const record=q=>journal(s,q);
    function accept(id,source) {
      const q=get(project.quests,id);
      if(!q || stage(id)==='done')return;
      remember(q.group,'quests/'+id);
      const progress=getQuest(id);
      if(!progress.accepted){progress.accepted=source;record(q);}
    }
    // Условия одного прохода видят одинаковые стадии. Одновременные записи
    // попадают в журнал по ID, порядок команд автора при этом сохраняется.
    function settleStages(){
      const seen=new Map(),history=[];
      for(;;){
        const changes=[];
        for(const q of quests){
          const current=stage(q.id);
          if(current==='active' && test(q.pause))changes.push([q,'paused']);
          if(current==='paused' && !test(q.pause))changes.push([q,'active']);
          if(current==='new' && (q.mode==='auto'||q.mode==='scene') && open(q) && !test(q.pause))
            changes.push([q,'active']);
        }
        if(!changes.length)return;
        const key=quests.map(q=>stage(q.id)).join(',');
        if(seen.has(key) || seen.size>4*quests.length+16){
          const reason=seen.has(key)?'Цикл условий паузы':'Не удалось стабилизировать стадии';
          const ids=[...new Set(history.slice(seen.get(key)??0).flat())].sort((a,b)=>a-b);
          const error=Error(reason+' · задания '+ids.map(id=>'№'+id).join(', '));
          error.stages={repeated:seen.has(key),ids};
          throw error;
        }
        seen.set(key,history.length);
        history.push(changes.map(([q])=>q.id));
        for(const [q,next] of changes){
          if(stage(q.id)==='new')record(q);
          getQuest(q.id).stage=next;
        }
      }
    }
    function deliver(){
      for(const a of project.addresses)if(test(a.when))s.addresses[a.id]=true;
      for(const m of project.mail)if(m.mode==='condition' && test(m.when))s.mail[m.id] ||= {read:false,accepted:false};
      const pending=project.sms.filter(m=>!s.sms[m.id] &&
        (m.deliveryScene===0 || (m.deliveryScene??1)===s.scene) && test(m.when));
      for(const m of pending)s.sms[m.id]={delivered:true,read:false,done:false};
      return pending.length>0;
    }
    function retainPlacements(){
      const retained={};
      for(const person of project.people){
        const current=placement(person);
        const visible=current?.scene===s.scene?current:retainedPlacement(person);
        if(visible?.stayUntilExit)retained[person.id]=visible.id;
      }
      if(Object.keys(retained).length)s.visitPlacementIds=retained;
      else delete s.visitPlacementIds;
    }
    function updateQueue(){
      let tick;
      for(const q of quests){
        if(s.queue[q.id]==null && eligible(q)){
          tick??=++s.tick;
          s.queue[q.id]=tick;
        }
        if(stage(q.id)==='done')delete s.queue[q.id];
      }
    }
    function settle(){
      // Доставка СМС может открыть другие сообщения, адреса и задания.
      // Каждый новый проход требует хотя бы одной впервые доставленной СМС.
      do{settleStages();}while(deliver());
      retainPlacements();
      updateQueue();
    }
    function command(c,source) {
      if(s.executed[c.id])return;
      if(c.type==='finish')getQuest(c.target).stage='done';
      if(c.type==='accept')accept(c.target,source);
      if(c.type==='flag')s.flags[c.target]=true;
      if(c.type==='deliver')s.mail[c.target] ||= {read:false,accepted:false};
      s.executed[c.id]=true;
      s.log.push({id:c.id,type:c.type,target:c.target,source});
    }
    const meetingOrder=(a,b)=>b.priority-a.priority || s.queue[a.id]-s.queue[b.id] || a.id-b.id;
    function topics(person) {
      return quests.filter(q=>q.mode!=='spot' && q.person===person && q.dialog && here(q) && eligible(q))
        .sort((a,b)=>Number(!!s.positions['quests/'+b.id])-Number(!!s.positions['quests/'+a.id]) || meetingOrder(a,b));
    }
    function allowed(type,id) {
      if(type==='sms')return !!get(project.sms,id) && s.sms[id]?.delivered && !s.sms[id]?.done;
      const q=get(project.quests,id);
      return q && eligible(q) && here(q);
    }
    function startNode(dialog){
      const alternate=dialog.alternateStart;
      return alternate && test(alternate.when)?alternate.node:dialog.start;
    }
    function begin(type,id){
      if(!allowed(type,id))return false;
      const owner=get(project[type],id), d=owner.dialog,key=type+'/'+id;
      if(!d)return false;
      remember(owner.group,type+'/'+id);
      if(owner.mode==='scene')(s.automatic??={})[id]=true;
      if(type==='sms')s.sms[id].read=true;
      else if(stage(id)==='new'){getQuest(id).stage='active';record(owner);}
      s.positions[key] ||= {node:startNode(d),version:d.version,choices:[],pending:[]};
      settle();return true;
    }
    function current(type,id) {
      const pos=s.positions[type+'/'+id], owner=get(project[type],id);
      if(!pos || !owner?.dialog || !allowed(type,id))return null;
      return get(owner.dialog.nodes,pos.node);
    }
    function answers(node){
      const eligible=node.answers.filter(a=>test(a.when));
      const ordinary=eligible.filter(a=>!a.fallback);
      return ordinary.length?ordinary:eligible.filter(a=>a.fallback);
    }
    function applyCommands(type,id,commands,finished){
      const key=type+'/'+id,dialog=get(project[type],id).dialog;
      if(type!=='sms' && dialog.onExit!=='restart'){
        for(const c of commands)command(c,key);
        return;
      }
      const pending=s.positions[key].pending;
      pending.push(...commands.map(c=>c.id));
      if(!finished)return;
      const lookup=new Map();
      for(const n of dialog.nodes)for(const part of [n,...n.answers])for(const c of part.commands)lookup.set(c.id,c);
      for(const id of pending)if(lookup.has(id))command(lookup.get(id),key);
    }
    function advance(type,id,answerId=0){
      const key=type+'/'+id,node=current(type,id);
      if(!node)return false;
      const a=answerId?get(answers(node),answerId):null;
      if(answerId && !a || !answerId && node.answers.length)return false;
      const pos=s.positions[key];
      if(a)pos.choices.push(a.id);
      const commands=[...node.commands,...(a?.commands || [])];
      const to=a?a.to:node.to;
      applyCommands(type,id,commands,!to);
      if(to)pos.node=to;
      else{
        if(type==='sms')s.sms[id].done=true;
        delete s.positions[key];
      }
      settle();return true;
    }
    function abandon(type,id){
      if(get(project[type],id)?.dialog?.onExit==='restart')delete s.positions[type+'/'+id];
    }
    // Восстановление экрана под телефоном не перехватывает управление.
    function restored(view){
      if(!view)return {kind:'world'};
      if(view.kind==='dialog' && !current(view.type,view.id))return {kind:'world'};
      if(view.kind==='exercise' && !exercise.panel(view))return {kind:'world'};
      if(view.kind==='handoff' && !exercise.result(view))return {kind:'world'};
      return view;
    }
    // Вызывается после действия или загрузки. Отрисовка не запускает встречи.
    function transition(view,{blocked=false,restore=false,leaving}={}){
      if(leaving?.kind==='exercise')exercise.leave(leaving);
      if(view.kind==='exercise'||view.kind==='handoff')view=restored(view);
      if(leaving?.kind==='dialog'){
        abandon(leaving.type,leaving.id);
        if(leaving.type==='quests' && get(quests,leaving.id)?.mode==='scene'){
          s.holdAutomatic=true;
          return view;
        }
      }
      if(blocked || restore && s.holdAutomatic)return view;
      delete s.holdAutomatic;
      if(view.kind!=='world')return view;
      const next=quests.filter(q=>q.mode==='scene' && q.dialog && !s.automatic?.[q.id] &&
        !s.positions['quests/'+q.id] && allowed('quests',q.id)).sort(meetingOrder)[0];
      if(next && begin('quests',next.id))return {kind:'dialog',type:'quests',id:next.id};
      return view;
    }
    function resetDialogs(){
      for(const key of Object.keys(s.positions)){
        const [type,id]=key.split('/');
        if(!s.positions[key].bookmarked)abandon(type,Number(id));
      }
    }
    const exercise=Exercise.create({
      state:s,scenes:project.scenes,test,stage,
      paused:paused.exercises,
      begin:ex=>remember(Release.group(project,'exercises',ex)),
      finish(ex){
        getQuest(ex.quest).stage='done';
        record(get(project.quests,ex.quest));
        resetDialogs();
        enterScene(ex.destination);
      }
    });
    function enterScene(to){
      if(s.scene!==to)delete s.visitPlacementIds;
      s.scene=to;
      settle();
    }
    function storyEntries(){
      const reachable=new Set(project.addresses.filter(a=>s.addresses[a.id]).map(a=>a.entry));
      if(s.scene)reachable.add(s.scene);
      for(const id of reachable){
        for(const door of get(project.scenes,id)?.doors || []){
          if(!door.when || test(door.when,id))reachable.add(door.to);
        }
      }
      const entries=[];
      function add(type,owner,scene,label,resume){
        entries.push({type,id:owner.id,group:owner.group,scene,label,resume:Boolean(resume)});
      }
      for(const q of project.quests){
        if(q.dialog && reachable.has(q.scene) && here(q,q.scene) && eligible(q,q.scene))
          add('quests',q,q.scene,q.name,s.positions['quests/'+q.id]);
      }
      for(const m of project.mail){
        if(s.mail[m.id] && !s.mail[m.id].accepted && reachable.has(1))add('mail',m,1,m.subject.ru,s.mail[m.id].read);
      }
      for(const m of project.sms){
        if(allowed('sms',m.id))add('sms',m,s.scene,m.name,s.positions['sms/'+m.id]);
        else if(!s.sms[m.id]){
          const destination=m.deliveryScene===0?s.scene:m.deliveryScene??1;
          if(reachable.has(destination) && test(m.when,destination))add('sms',m,destination,m.name,false);
        }
      }
      for(const scene of reachable)for(const {ex,enabled,resume} of exercise.list(scene)){
        if(!enabled)continue;
        const group=ex.owner?.type==='groups'?ex.owner.id:
          get(project.quests,ex.owner?.type==='quests'?ex.owner.id:ex.quest)?.group;
        add('exercise',{id:ex.id,group},scene,ex.name,resume);
      }
      const kinds={quests:0,mail:1,sms:2,exercise:3};
      return entries.sort((a,b)=>Number(b.resume)-Number(a.resume)||kinds[a.type]-kinds[b.type]||a.id-b.id);
    }
    function bookmark(view){
      if(view?.kind==='exercise')return exercise.leave(view,true);
      const attempt=view?.kind==='dialog'?s.positions[view.type+'/'+view.id]:null;
      if(attempt)attempt.bookmarked=true;
    }
    function storyView(type,id,...leaving){
      const entry=storyEntries().find(e=>e.type===type && e.id===id);
      if(!entry)return null;
      const previous=structuredClone(s);
      for(const view of leaving)bookmark(view);
      enterScene(entry.scene);
      if(type==='mail' && readMail(id))return {kind:'letter',id};
      if(type==='exercise'){
        const view=exercise.open(id,true);
        if(view)return view;
      }else if(type!=='mail' && begin(type,id)){
        s.positions[type+'/'+id].bookmarked=true;
        return {kind:'dialog',type,id};
      }
      // Пересчёт по прибытии мог закрыть выбранную встречу.
      for(const key of Object.keys(s))delete s[key];
      Object.assign(s,previous);
      return null;
    }
    const enterStory=(type,id)=>Boolean(storyView(type,id));
    function move(to){
      const scene=get(project.scenes,s.scene);
      const valid = s.scene===0 ? project.addresses.some(a=>a.entry===to && s.addresses[a.id]) :
        to===0 ? scene?.exit : scene?.doors.some(d=>d.to===to && (!d.when || test(d.when)));
      if(!valid)return false;
      resetDialogs();exercise.reset(true);enterScene(to);return true;
    }
    function readMail(id,agree=false){
      const m=get(project.mail,id), status=s.mail[id];
      if(s.scene!==1 || !status || !m)return false;
      remember(m.group,'mail/'+id);
      status.read=true;
      if(agree && m.target && !status.accepted){accept(m.target,'mail/'+id);status.accepted=true;}
      settle();return true;
    }
    if(s.scene!==0 && !get(project.scenes,s.scene))s.scene=project.sceneRedirects?.[s.scene] || 1;
    for(const key of Object.keys(s.positions)){
      const [type,id]=key.split('/'), d=get(project[type]||[],Number(id))?.dialog;
      if(!d && paused[type]?.has(Number(id)))continue;
      if(!d || type==='quests' && stage(Number(id))==='done')delete s.positions[key];
      else if(d.version!==s.positions[key].version || !get(d.nodes,s.positions[key].node))
        s.positions[key]={node:startNode(d),version:d.version,choices:[],pending:[],...(s.positions[key].bookmarked?{bookmarked:true}:{})};
    }
    resetDialogs();exercise.reset();
    for(const type of ['sms','mail'])for(const id of Object.keys(s[type]))
      if(!paused[type].has(+id) && !get(source[type],+id) && !get(project[type],+id))delete s[type][id];
    if(project.retiredQuests)s.journal=s.journal.filter(j=>!project.retiredQuests.includes(j.id));
    for(const j of s.journal){const q=get(project.quests,j.id);if(q)j.text=q.journal;}
    settle();
    return {s,project,hidden,storyEntries,storyView,enterStory,enterScene,restored,transition,abandon,exercise,goals,stage,test,placement,visiblePlacement,topics,begin,current,answers,advance,move,readMail,settle,allowed};
  }
  function createSceneTest(project,destination,saved,preset){
    const test=create(project,saved,{preview:true});
    for(const id of preset?.acceptedMail || [])test.readMail(id,true);
    for(const id of preset?.finished || []){
      const q=get(project.quests,id);
      if(!q)continue;
      test.s.quests[id]={...test.s.quests[id],stage:'done'};
      journal(test.s,q);
    }
    for(const id of preset?.flags || [])test.s.flags[id]=true;
    for(const id of preset?.accepted || []){
      const q=get(project.quests,id);
      if(!q || test.stage(id)==='done')continue;
      const row=test.s.quests[id]??={stage:'new'};
      row.accepted??='preview';
      journal(test.s,q);
    }
    for(const id of preset?.answered || [])test.s.sms[id]={delivered:true,read:true,done:true};
    test.enterScene(destination);
    return test;
  }
  return {create,createSceneTest};
})(typeof module!=='undefined'?require('./town-exercise'):TownExercise,
   typeof module!=='undefined'?require('./town-release'):TownRelease,
   typeof module!=='undefined'?require('./town-model'):TownModel);
if(typeof module!=='undefined') module.exports=TownEngine;
