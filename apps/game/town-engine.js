const TownEngine = (() => {
  const get = (rows,id) => rows.find(row=>row.id===id);
  function create(project,saved) {
    const resultSources=new Map(project.groups.flatMap(g=>(g.results??[]).map(r=>[r.id,r.source])));
    const s=saved?.version===1 ? structuredClone(saved) : {version:1,scene:1,quests:{},sms:{},mail:{},flags:{},addresses:{},positions:{},executed:{},queue:{},tick:0,journal:[],log:[],automatic:null};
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
    const here=(q,sceneId=s.scene)=>(!q.dialogWhen || test(q.dialogWhen,sceneId)) && q.scene===sceneId &&
      (q.mode==='spot' || present(q.person,sceneId)) && q.participants.every(id=>present(id,sceneId));
    function open(q,sceneId=s.scene) {
      if(stage(q.id)==='done'||q.mode==='fact')return false;
      const accepted=s.quests[q.id]?.accepted;
      return q.mode==='accept'?Boolean(accepted):Boolean(accepted)||test(q.when,sceneId);
    }
    const eligible=(q,sceneId=s.scene)=>open(q,sceneId) && !test(q.pause,sceneId) && stage(q.id)!=='paused';
    function record(q) {
      if(q.hidden || !q.journal.trim() || s.journal.some(j=>j.id===q.id))return;
      s.journal.push({id:q.id,text:q.journal});
    }
    function accept(id,source) {
      const q=get(project.quests,id);
      if(!q || stage(id)==='done')return;
      const progress=getQuest(id);
      if(!progress.accepted){progress.accepted=source;record(q);}
    }
    function settle() {
      // Calculate logical starts and pauses before delivering anything or promoting queued topics.
      const snapshots=new Set();
      for(;;){
        const before=JSON.stringify(s.quests);
        if(snapshots.has(before))throw Error('Цикл условий паузы в проекте.');
        snapshots.add(before);
        for(const q of project.quests){
          const st=stage(q.id);
          if(st==='done')continue;
          if(st==='active' && test(q.pause))getQuest(q.id).stage='paused';
          if(st==='paused' && !test(q.pause))getQuest(q.id).stage='active';
          if(st==='new' && ['auto','scene'].includes(q.mode) && open(q) && !test(q.pause)){
            getQuest(q.id).stage='active';record(q);
          }
        }
        if(JSON.stringify(s.quests)===before)break;
      }
      for(const a of project.addresses)if(test(a.when))s.addresses[a.id]=true;
      for(const m of project.mail)if(m.mode==='condition' && test(m.when))s.mail[m.id] ||= {read:false,accepted:false};
      for(const m of project.sms){
        const deliveryScene=m.deliveryScene??1;
        if((deliveryScene===0 || deliveryScene===s.scene) && test(m.when)){
          s.sms[m.id] ||= {delivered:true,read:false,done:false};
        }
      }
      const retained={};
      for(const person of project.people){
        const current=placement(person);
        const visible=current?.scene===s.scene?current:retainedPlacement(person);
        if(visible?.stayUntilExit)retained[person.id]=visible.id;
      }
      if(Object.keys(retained).length)s.visitPlacementIds=retained;
      else delete s.visitPlacementIds;
      const tick=++s.tick;
      for(const q of project.quests){
        if(eligible(q))s.queue[q.id] ??= tick;
        if(stage(q.id)==='done')delete s.queue[q.id];
      }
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
    function topics(person) {
      return project.quests.filter(q=>q.mode!=='spot' && q.person===person && q.dialog && here(q) && eligible(q))
        .sort((a,b)=>Number(!!s.positions['quests/'+b.id])-Number(!!s.positions['quests/'+a.id]) || b.priority-a.priority || s.queue[a.id]-s.queue[b.id] || a.id-b.id);
    }
    function allowed(type,id) {
      if(type==='sms')return s.sms[id]?.delivered && !s.sms[id]?.done;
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
    function advance(type,id,answerId=0){
      const key=type+'/'+id,node=current(type,id);
      if(!node)return false;
      const a=answerId?get(answers(node),answerId):null;
      if(answerId && !a || !answerId && node.answers.length)return false;
      const pos=s.positions[key];
      if(a)pos.choices.push(a.id);
      const commands=[...node.commands,...(a?.commands || [])];
      const deferred=type==='sms' || get(project[type],id).dialog.onExit==='restart';
      if(deferred)pos.pending.push(...commands.map(c=>c.id));
      else commands.forEach(c=>command(c,key));
      const to=a?a.to:node.to;
      if(to)pos.node=to;
      else{
        if(deferred){
          const lookup=new Map();
          for(const n of get(project[type],id).dialog.nodes)for(const b of [n,...n.answers])for(const c of b.commands)lookup.set(c.id,c);
          for(const cid of pos.pending)if(lookup.has(cid))command(lookup.get(cid),key);
          if(type==='sms')s.sms[id].done=true;
        }
        delete s.positions[key];
      }
      settle();return true;
    }
    function abandon(type,id){
      if(get(project[type],id)?.dialog?.onExit==='restart')delete s.positions[type+'/'+id];
    }
    function resetAttempts(){
      for(const key of Object.keys(s.positions)){
        const [type,id]=key.split('/');
        if(!s.positions[key].bookmarked)abandon(type,Number(id));
      }
      for(const id of Object.keys(s.exercises||{})){
        if(!s.exercises[id].bookmarked && get(project.scenes,Number(id))?.exercise?.onExit!=='resume')delete s.exercises[id];
      }
    }
    function checkExercise(index){
      const exercise=get(project.scenes,s.scene)?.exercise;
      if(!exercise || exercise.when && !test(exercise.when) || stage(exercise.quest)==='done' || !exercise.options[index]?.correct)return false;
      getQuest(exercise.quest).stage='done';
      record(get(project.quests,exercise.quest));
      resetAttempts();
      if(s.exercises)delete s.exercises[s.scene];
      enterScene(exercise.destination);return true;
    }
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
      for(const id of reachable){
        const ex=get(project.scenes,id)?.exercise;
        if(ex && stage(ex.quest)!=='done' && (!ex.when || test(ex.when,id)))
          add('exercise',get(project.quests,ex.quest),id,ex.name,s.exercises?.[id]);
      }
      return entries.sort((a,b)=>Number(b.resume)-Number(a.resume));
    }
    function enterStory(type,id){
      const entry=storyEntries().find(e=>e.type===type && e.id===id);
      if(!entry)return false;
      enterScene(entry.scene);
      if(type==='mail')return readMail(id);
      if(type==='exercise'){
        s.exercises ||= {};
        (s.exercises[entry.scene] ||= {}).bookmarked=true;
        return true;
      }
      if(!begin(type,id))return false;
      s.positions[type+'/'+id].bookmarked=true;
      return true;
    }
    function move(to){
      const scene=get(project.scenes,s.scene);
      const valid = s.scene===0 ? project.addresses.some(a=>a.entry===to && s.addresses[a.id]) :
        to===0 ? scene?.exit : scene?.doors.some(d=>d.to===to && (!d.when || test(d.when)));
      if(!valid)return false;
      resetAttempts();enterScene(to);return true;
    }
    function readMail(id,agree=false){
      const m=get(project.mail,id), status=s.mail[id];
      if(s.scene!==1 || !status || !m)return false;
      status.read=true;
      if(agree && m.target && !status.accepted){accept(m.target,'mail/'+id);status.accepted=true;}
      settle();return true;
    }
    if(s.scene!==0 && !get(project.scenes,s.scene))s.scene=project.sceneRedirects?.[s.scene] || 1;
    for(const key of Object.keys(s.positions)){
      const [type,id]=key.split('/'), d=get(project[type]||[],Number(id))?.dialog;
      if(!d || type==='quests' && stage(Number(id))==='done')delete s.positions[key];
      else if(d.version!==s.positions[key].version || !get(d.nodes,s.positions[key].node))
        s.positions[key]={node:startNode(d),version:d.version,choices:[],pending:[],...(s.positions[key].bookmarked?{bookmarked:true}:{})};
    }
    resetAttempts();
    for(const id of Object.keys(s.mail))if(!get(project.mail,+id))delete s.mail[id];
    for(const id of Object.keys(s.sms))if(!get(project.sms,+id))delete s.sms[id];
    if(project.retiredQuests)s.journal=s.journal.filter(j=>!project.retiredQuests.includes(j.id));
    for(const j of s.journal){const q=get(project.quests,j.id);if(q)j.text=q.journal;}
    settle();
    return {s,storyEntries,enterStory,enterScene,abandon,checkExercise,stage,test,placement,visiblePlacement,topics,begin,current,answers,advance,move,readMail,settle,allowed};
  }
  function createSceneTest(project,destination,saved,preset){
    const test=create(project,saved);
    for(const id of preset?.acceptedMail || [])test.readMail(id,true);
    for(const id of preset?.finished || []){
      const q=get(project.quests,id);
      if(!q)continue;
      test.s.quests[id]={...test.s.quests[id],stage:'done'};
      if(!q.hidden && q.journal && !test.s.journal.some(j=>j.id===id))test.s.journal.push({id,text:q.journal});
    }
    for(const id of preset?.flags || [])test.s.flags[id]=true;
    for(const id of preset?.accepted || [])test.s.quests[id]={stage:'new',accepted:'preview'};
    for(const id of preset?.answered || [])test.s.sms[id]={delivered:true,read:true,done:true};
    test.enterScene(destination);
    return test;
  }
  return {create,createSceneTest};
})();
if(typeof module!=='undefined') module.exports=TownEngine;
