// Обе карточки работают с исходной записью сцены. Только окно создания хранит черновик.
const TownExerciseCards=(()=>{
  'use strict';
  const M=TownModel;
  function create(p,task,scene,groupId,ui){
    const {e,btn,container,field,options,ownerName,conditionName,version,commit}=ui;
    const revision=version();
    const request={group:groupId,scene:scene?.id??task?.scene,gate:task?.mode==='accept'?'accepted':task?'active':'always',result:0};
    if(task)request.task=task.id;
    const picker=e('dialog','placement-picker story-create');
    picker.setAttribute('aria-label','Создание мини-игры');
    picker.append(e('h2','','Новая мини-игра'),e('p','muted',task?
      'Владелец · задание №'+task.id+' · '+task.name:'История · '+M.byId(p.groups,groupId).name));
    const name=field(picker,'Название мини-игры',e('input'));
    name.autofocus=true;name.required=true;name.placeholder='Название действия в игре';
    name.oninput=update;
    const examples=p.scenes.flatMap(s=>(s.exercises??[]).map(ex=>[ex.id,ex.name+' №'+ex.id+' · '+s.name]));
    options(picker,'Образец выбора',0,[[0,'Два предмета · фрукты'],...examples],
      value=>{request.template=Number(value);update();});
    const grid=container(picker);
    if(task){
      options(grid,'Сцена мини-игры',request.scene,[[0,'Выберите сцену'],...p.scenes.map(s=>[s.id,s.name+' №'+s.id])],
        value=>{request.scene=Number(value);update();});
      options(grid,'Когда можно играть',request.gate,[
        ['active','Пока задание в процессе'],['done','После завершения задания'],
        ['accepted','После принятия поручения'],['always','Сразу после входа в сцену']
      ],value=>{request.gate=value;update();});
    }
    const facts=p.quests.filter(q=>q.mode==='fact' && q.group===groupId);
    options(picker,'Результат победы',0,[[0,'Создать отдельный скрытый факт'],...facts.map(f=>[f.id,'№'+f.id+' · '+f.name])],
      value=>{request.result=Number(value);update();});
    const summary=container(picker,'placement-summary');
    summary.setAttribute('aria-live','polite');
    let plan;
    const apply=btn('Создать и открыть',()=>{
      if(!plan)return;
      try{
        commit(plan);
        picker.close();
      }catch(error){
        apply.disabled=true;
        summary.replaceChildren(e('strong','danger',error.message));
      }
    },'primary');
    container(picker,'bar').append(btn('Отмена',()=>picker.close()),apply);
    function update(){
      request.name=name.value;
      plan=null;apply.disabled=true;summary.replaceChildren();
      if(!name.value.trim()){
        summary.append(e('p','','Укажите название. После создания откроются варианты ответа, тексты и область нажатия.'));
        return;
      }
      try{
        plan=TownOperations.prepareExercise(p,request,revision);
        const {ex,fact,createFact,shared,overlap}=plan;
        summary.append(e('strong','',M.byId(p.scenes,plan.scene).name+' · '+ownerName(ex.owner)),
          e('p','','Запуск · '+(ex.when?conditionName(ex.when):'без условий')),
          e('p','',(createFact?'Новый скрытый факт':'Существующий факт')+' №'+fact.id+' · '+fact.name),
          e('p','muted','Вариантов · '+ex.options.length+'. '+(request.template?
            'Тексты и оформление будут скопированы. Условия, место и результат задаются заново.':'Замените пример выбора цвета своими текстами.')),
          e('p','muted',request.gate==='done' || request.gate==='active' && !['auto','scene'].includes(task?.mode)?
            'Для такого запуска используйте факт победы в следующем задании. Если добавить его в цели этого разговора, получится замкнутая зависимость.':
            'Победа установит факт. Чтобы открыть разговор после победы, добавьте факт в список целей задания.'));
        if(request.gate==='active' && !['auto','scene'].includes(task?.mode))
          summary.append(e('p','muted','Задание станет активным после начала разговора. Если он сразу завершает задание, выберите запуск после завершения.'));
        if(shared.length)summary.append(e('p','danger','Общий факт с мини-играми №'+shared.join(', №')+'. Победа в любой закроет все игры с этим фактом.'));
        if(overlap.length)summary.append(e('p','muted','Область пересекается с играми №'+overlap.join(', №')+'. Проверьте размещение.'));
        apply.disabled=false;
      }catch(error){summary.append(e('p','danger',error.message));}
    }
    update();picker.onclose=()=>picker.remove();document.body.append(picker);picker.showModal();
  }
  function mount(root,p,{task,scene},ui){
    const {e,btn,group,options,container,open,fields,showLinks,preview,conditionName}=ui;
    const rows=TownStoryLinks.exercises(p,task,scene);
    if(task?.mode==='fact' && !rows.length)return;
    const collection=group(root,'Мини-игры ('+rows.length+')',true);
    if(task && task.mode!=='fact'){
      collection.append(btn('+ Мини-игра из задания',()=>create(p,task,null,task.group,ui),'add'));
    }
    function draw(row){
      const {ex,scene:location,part,dependencies,named,reasons}=row;
      const title=()=>'№'+ex.id+' · '+ex.name+(task?' · '+location.name:'');
      const box=group(collection,title(),!!scene && rows.length===1);
      const section=box.parentElement;
      section.dataset.part=part;
      const fact=M.byId(p.quests,ex.quest),links=container(box,'bar');
      if(task){
        box.prepend(e('small','muted',reasons.join(' · ')));
        links.append(btn('Открыть в сцене · '+location.name,()=>open({type:'scenes',id:location.id,part})));
      }
      if(ex.owner?.type==='quests' && ex.owner.id!==task?.id && M.byId(p.quests,ex.owner.id))
        links.append(btn('К заданию №'+ex.owner.id,()=>open({type:'quests',id:ex.owner.id,part})));
      if(fact && fact.id!==task?.id)
        links.append(btn('Факт №'+fact.id+' · '+fact.name,()=>open({type:'quests',id:fact.id})));
      const summary=e('p','muted');
      const describe=()=>{
        summary.textContent='Запуск · '+(ex.when?conditionName(ex.when):'без условий')+
          ' · После победы · '+(M.byId(p.scenes,ex.destination)?.name??'проверьте сцену');
      };
      describe();box.append(summary);
      box.addEventListener('change',describe);
      if(named.length || dependencies.length){
        const usage=group(box,'Связи факта №'+ex.quest+' ('+(named.length+dependencies.length)+')');
        for(const result of named)
          usage.append(btn('Результат истории · '+result.name,()=>open({type:'groups',id:result.group,part:'result/'+result.id})));
        showLinks(usage,dependencies);
      }
      const name=fields(box,collection,location,ex,!!scene);
      name.addEventListener('input',()=>{section.firstElementChild.textContent=title();});
      if(task){
        const host=e('div','scene-preview');
        summary.after(host);
        const refresh=()=>{if(section.open)preview(host,location.id,ex);};
        section.ontoggle=refresh;
        box.addEventListener('change',event=>{
          if(event.target.type==='number' || event.target===name)refresh();
        });
      }
    }
    if(task){
      for(const owned of [true,false]){
        const subset=rows.filter(row=>Boolean(row.own)===owned);
        if(!subset.length)continue;
        collection.append(e('h3','exercise-heading',owned?'Принадлежат заданию':'Связаны через условия или результат'));
        if(!owned)collection.append(e('p','muted','Изменения затронут исходную игру. Владельца можно проверить в её настройках.'));
        for(const row of subset)draw(row);
      }
    }else{
      for(const row of rows)draw(row);
      const owner=options(collection,'История новой мини-игры','',
        [['','Выберите историю'],...p.groups.map(g=>[g.id,g.name+' №'+g.id])],()=>{});
      collection.append(btn('+ Мини-игра выбора',()=>{
        if(!owner.value){ui.status('Выберите историю для мини-игры и её результата.',true);owner.focus();return;}
        create(p,null,scene,Number(owner.value),ui);
      },'add'));
    }
  }
  return {mount};
})();
