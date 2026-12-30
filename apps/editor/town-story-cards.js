// В форме создания меняется только локальная заявка. Проект получает готовую
// карточку после проверки версии и подтверждения автором.
const TownStoryCards=(()=>{
  'use strict';
  const kinds={quest:'Задание',fact:'Скрытый факт',mail:'Письмо',sms:'СМС'};
  const headings={quest:'Задания',fact:'Скрытые факты',mail:'Письма FreeMail',sms:'СМС'};
  const kindOf=card=>card.fact?'fact':card.type==='quests'?'quest':card.type;
  const get=TownModel.byId;
  function mount(parent,cards,{e,btn,group,container,open,create}){
    const own=group(parent,'Карточки истории ('+cards.length+')',true);
    const actions=container(own,'bar');
    for(const [kind,label] of Object.entries(kinds))actions.append(btn('+ '+label,()=>create(kind),'add'));
    if(!cards.length){
      own.append(e('p','muted','Добавьте первое задание, факт или сообщение. Все новые карточки получат эту историю.'));
      return;
    }
    const columns=container(own,'story-cards');
    for(const [kind,title] of Object.entries(headings)){
      const members=cards.filter(card=>kindOf(card)===kind);
      if(!members.length)continue;
      const column=container(columns,'story-kind');
      column.append(e('h3','',title+' · '+members.length));
      for(const row of members)column.append(btn('№'+row.id+' · '+row.name,()=>open(row.type,row.id),'navrow'));
    }
  }
  function create(project,kind,groupId,chooseGroup,{e,btn,field,options,container,author}){
    const picker=e('dialog','placement-picker story-create');
    const title=e('h2','',kinds[kind]);
    picker.setAttribute('aria-label','Создание карточки истории');
    picker.append(title);
    const version=author.version();
    const request={kind,group:get(project.groups,groupId)?.id??project.groups[0].id,gate:'off'};
    if(chooseGroup){
      options(picker,'История',request.group,project.groups.map(r=>[r.id,r.name+' №'+r.id]),v=>{
        request.group=Number(v);configure();
      });
    }else picker.append(e('p','muted','История №'+groupId+' · '+get(project.groups,groupId).name));
    const name=field(picker,'Название карточки',e('input'));
    name.autofocus=true;name.required=true;
    name.placeholder='Как найти карточку в редакторе';
    const settings=container(picker,''),summary=container(picker,'placement-summary');
    summary.setAttribute('aria-live','polite');
    const submit=btn('Создать и открыть',async()=>{
      if(!plan)return;
      submit.disabled=true;
      const confirmed=plan;
      try{
        if(await author.commitOperation(confirmed,()=>picker.open && plan===confirmed))picker.close();
      }catch(error){summary.replaceChildren(e('strong','danger',error.message));}
    },'primary');
    container(picker,'bar').append(btn('Отмена',()=>picker.close()),submit);
    let plan;
    function update(){
      submit.disabled=true;plan=null;
      summary.replaceChildren();
      request.name=name.value;
      if(!name.value.trim()){
        summary.append(e('span','muted','Укажите название для просмотра настроек.'));
        return;
      }
      try{
        plan=TownOperations.prepareCard(project,request,version);
        const row=plan.card.row;
        summary.append(e('strong','',get(project.groups,row.group).name+' · '+kinds[kind]+' №'+row.id));
        if(row.dialog)summary.append(e('p','','Начальная реплика №'+row.dialog.start+' · '+get(project.people,row.person).name));
        for(const warning of plan.warnings)summary.append(e('p','',warning));
        submit.disabled=false;
      }catch(error){summary.append(e('strong','danger',error.message));}
    }
    function configure(){
      settings.replaceChildren();
      const own=project.quests.filter(q=>q.group===request.group);
      const meeting=own.find(q=>q.mode!=='fact' && q.person);
      const sender=[...project.sms,...project.mail].find(m=>m.group===request.group);
      request.person=meeting?.person??sender?.person??project.people[0]?.id;
      request.gate='off';request.target=0;delete request.after;
      if(kind==='fact'){
        settings.append(e('p','muted','Без персонажа, сцены и диалога. Состояние факта можно проверять в условиях.'));
        update();return;
      }
      const row=container(settings);
      const people=project.people.map(r=>[r.id,r.name+' №'+r.id]);
      const scenes=project.scenes.map(r=>[r.id,r.name+' №'+r.id]);
      options(row,kind==='quest'?'Инициатор':'Отправитель',request.person,people,v=>{
        request.person=Number(v);update();
      });
      if(kind==='quest'||kind==='sms'){
        request.scene=kind==='sms'?1:meeting?.scene??get(project.people,request.person)?.placements[0]?.scene??project.scenes[0]?.id;
        if(kind==='sms')scenes.unshift([0,'Любая сцена']);
        options(row,kind==='quest'?'Сцена встречи':'Место доставки СМС',request.scene,scenes,v=>{
          request.scene=Number(v);update();
        });
      }else{
        const targets=own.filter(q=>q.mode!=='fact').map(q=>[q.id,'№'+q.id+' · '+q.name]);
        options(row,'Кнопка «Принять»',0,[[0,'Без поручения'],...targets],v=>{request.target=Number(v);update();});
      }
      const gates=[['off','Позже · условие выключено'],['always','С начала игры']];
      if(kind==='mail')gates.push(['command','По команде доставки']);
      if(own.length)gates.push(['quest','После задания или факта этой истории']);
      const results=TownModel.storyResults(project);
      if(results.length)gates.push(['result','По результату истории']);
      options(settings,kind==='quest'?'Когда открыть задание':'Когда доставить',request.gate,gates,v=>{
        request.gate=v;delete request.after;
        details.replaceChildren();
        if(v==='quest'||v==='result'){
          const items=v==='quest'?own.map(q=>[q.id,'№'+q.id+' · '+q.name]):
            results.map(r=>[r.id,get(project.groups,r.group).name+' · '+r.name+' №'+r.id]);
          request.after=items[0][0];
          options(details,v==='quest'?'После завершения':'Результат истории',request.after,items,id=>{
            request.after=Number(id);update();
          });
        }
        update();
      });
      const details=container(settings,'');
      update();
    }
    name.oninput=update;
    configure();picker.onclose=()=>picker.remove();
    document.body.append(picker);picker.showModal();
  }
  function editHistory(project,groupId,existing,{e,btn,field,container,group,save}){
    const picker=e('dialog','placement-picker story-create');
    const record=existing?structuredClone(existing):{
      id:'test-'+(globalThis.crypto?.randomUUID?.()??Date.now()),owner:{type:'groups',id:groupId},name:''
    };
    picker.append(e('h2','',existing?'Изменить предысторию':'Новая предыстория'),
      e('p','muted','Только для проверки сюжета. Можно выбрать события из других историй.'));
    const name=field(picker,'Название предыстории',e('input'));
    name.autofocus=true;name.value=record.name;
    const labels={finished:'Завершённые задания и факты',accepted:'Принятые задания',
      answered:'Завершённые СМС',acceptedMail:'Принятие доступных писем',flags:'Установленные метки'};
    for(const [key,type] of Object.entries(TownModel.presetRefs)){
      const chosen=new Set(record[key]??[]);
      const title=()=>labels[key]+' ('+chosen.size+')';
      const list=group(picker,title());
      const rows=project[type].filter(r=>key!=='accepted'||r.mode!=='fact'||chosen.has(r.id))
        .map(r=>({id:r.id,name:r.name,group:r.group??TownModel.ownerGroup(project,r.owner)}));
      for(const id of chosen)if(!get(rows,id))rows.push({id,name:'Нет карточки'});
      for(const row of rows.sort((a,b)=>Number(b.group===groupId)-Number(a.group===groupId))){
        const label=e('label','placement-check'),check=e('input');
        check.type='checkbox';check.checked=chosen.has(row.id);
        const owner=get(project.groups,row.group)?.name;
        label.append(check,e('span','','№'+row.id+' · '+row.name+(owner?' · '+owner:'')));
        list.append(label);
        check.onchange=()=>{
          if(check.checked)chosen.add(row.id);else chosen.delete(row.id);
          record[key]=[...chosen];list.parentElement.firstChild.textContent=title();
        };
      }
    }
    const error=e('p','danger');error.setAttribute('role','alert');picker.append(error);
    container(picker,'bar').append(btn('Отмена',()=>picker.close()),btn('Применить предысторию',()=>{
      try{
        const next=TownOperations.history(project,{...record,name:name.value});
        save(next);picker.close();
      }catch(err){error.textContent=err.message;}
    },'primary'));
    picker.onclose=()=>picker.remove();document.body.append(picker);picker.showModal();
  }
  function testPanel(root,project,id,{e,btn,group,options,container,edit,launch,selection}){
    const personal=(project.testHistories??[]).filter(h=>TownModel.ownerGroup(project,h.owner)===id);
    const box=group(root,'Проверить историю · предысторий '+personal.length);
    const grid=container(box),actions=container(box,'bar');
    const last=selection.get(id);
    const selected=options(grid,'Предыстория',last===''||get(personal,last)?last:personal[0]?.id??'',
      [['','Начало игры'],...personal.map(h=>[h.id,h.name])],refresh);
    const steps=container(grid,''),info=e('p','muted');
    const change=btn('Изменить предысторию',()=>edit(get(personal,selected.value)));
    const run=btn('Запустить с шага',()=>{
      const preset=get(personal,selected.value);
      launch(preset,step.value);
    },'primary');
    actions.append(btn('+ Предыстория',()=>edit()),change,run);box.append(info);
    let step;
    function refresh(){
      selection.set(id,selected.value);
      change.disabled=!selected.value;
      steps.replaceChildren();run.disabled=true;
      try{
        const preset=get(personal,selected.value);
        const test=TownEngine.createSceneTest(project,1,null,preset && TownOperations.history(project,preset));
        const types={quests:'Задание',mail:'Письмо',sms:'СМС',exercise:'Мини-игра'};
        const entries=test.storyEntries().filter(entry=>entry.group===id);
        const rows=entries.map(r=>[r.type+'/'+r.id,types[r.type]+' №'+r.id+' · '+r.label]);
        step=options(steps,'Доступный шаг',rows[0]?.[0]??'',rows,()=>{});
        run.disabled=step.disabled=!rows.length;
        info.textContent=rows.length?'Запустится отдельное тестовое прохождение. Обычный предпросмотр сохранится.':
          'Для этой предыстории нет доступных шагов. Проверьте условия открытия и размещения.';
      }catch(error){info.textContent=error.message;}
    }
    box.parentElement.ontoggle=()=>{if(box.parentElement.open)refresh();};
  }
  return {mount,create,editHistory,testPanel};
})();
