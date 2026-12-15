(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
  const button=(label,fn,cls)=>{const b=el('button',cls,label);b.onclick=fn;return b;};
  const find=(rows,id)=>rows.find(r=>r.id===id);
  const preview=new URLSearchParams(location.search).get('preview');
  const storage=preview?sessionStorage:localStorage, key=preview?'town.test.'+preview:'town.player.v1';
  const read=k=>{try{return JSON.parse(storage.getItem(k));}catch{return null;}};
  const editedProject=townStandalone && TownModel.readBrowserProject(localStorage,townProject,ninaCheckoutUpdate);
  const project=TownModel.playable((preview && read('town.draft.'+preview)) || editedProject || townProject);
  let snapshot=read(key),game=TownEngine.create(project,snapshot?.world);
  let screen=snapshot?.screen || {kind:'world'}, prefs=snapshot?.prefs || {sound:true};
  const exerciseAt=id=>find(project.scenes,id)?.exercise;
  function restored(view){
    if(view.kind==='exercise' && !game.s.exercises?.[game.s.scene]?.bookmarked && exerciseAt(game.s.scene)?.onExit!=='resume')return {kind:'world'};
    if(view.kind==='dialog' && !game.current(view.type,view.id))return {kind:'world'};
    return view;
  }
  screen=restored(screen);
  let underPhone=snapshot?.underPhone && restored(snapshot.underPhone);
  let autoFocus=false;
  const scene=()=>find(project.scenes,game.s.scene);
  const person=id=>find(project.people,id);
  const currentTask=()=>game.s.journal.filter(j=>j.text && find(project.quests,j.id) && game.stage(j.id)!=='done').at(-1);
  function save(){
    try{storage.setItem(key,JSON.stringify({world:game.s,screen,prefs,underPhone}));$('save-note').textContent=preview?'Тестовое сохранение':'Прогресс сохранён';}
    catch{$('save-note').textContent='Хранилище браузера недоступно';}
  }
  function silence(){window.speechSynthesis?.cancel();}
  function speech(text){
    silence();
    if(!prefs.sound || !window.speechSynthesis)return;
    const line=new SpeechSynthesisUtterance(text.replace(/\b\d{2,}\b/g,num=>[...num].map(i=>TownModel.digits[+i]).join(' ')));
    line.lang='en-US';line.rate=.85;
    const voice=speechSynthesis.getVoices().find(v=>/^en[-_]/i.test(v.lang));if(voice)line.voice=voice;
    line.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))$('save-note').textContent='Озвучка недоступна';};speechSynthesis.speak(line);
  }
  function icon(name){
    const wrapper=el('span','icon');
    wrapper.setAttribute('aria-hidden','true');
    wrapper.innerHTML=townIcons[name];
    return wrapper;
  }
  for(const name of ['map','journal','phone'])$(name).prepend(icon(name));
  function helpControls(tools,lines,answers=false){
    let active=null;
    const toggles=[];
    function add(kind,label,iconName,description){
      const toggle=button(label,()=>{
        active=active===kind?null:kind;
        for(const [field,control] of toggles)control.setAttribute('aria-expanded',String(active===field));
        for(const {line,help} of lines){
          const value=active && line[active]?.trim()?line[active]:'';
          help.textContent=value;
          help.hidden=!value;
        }
      },iconName?'hint-toggle':undefined);
      if(iconName)toggle.append(icon(iconName));
      toggle.setAttribute('aria-label',description);
      toggle.setAttribute('aria-expanded','false');
      toggles.push([kind,toggle]);
      tools.append(toggle);
    }
    if(lines.some(({line})=>line.hint?.trim()))add('hint','','lightbulb',answers?'Подсказки к ответам':'Подсказка');
    add('ru','RU',null,answers?'Перевод ответов':'Перевод');
  }
  function lineCard(line,select,header,answerHelp){
    const box=el('div',select?'choice':'phrase');
    const en=select?button(line.en,select,'answer'):el('p','english',line.en);en.lang='en';box.append(en);
    const tools=el('div','tools'),help=el('div','help');help.hidden=true;
    const listen=button('',()=>speech(line.say||line.en),'listen');listen.disabled=!prefs.sound || !window.speechSynthesis;
    listen.append(icon('speaker'));
    listen.setAttribute('aria-label','Послушать: '+line.en);
    if(answerHelp)answerHelp.push({line,help});else helpControls(tools,[{line,help}]);
    tools.append(listen);
    (header||box).append(tools);box.append(help);return box;
  }
  function actions(){
    const list=[],add=(kind,label,area,fn,extras={})=>list.push({kind,label,area,fn,layer:1,...extras});
    if(!scene()){
      for(const a of project.addresses)if(game.s.addresses[a.id])add('building',a.name,a.area,()=>move(a.entry));
    }else{
      const activeNode=screen.kind==='dialog'?game.current(screen.type,screen.id)?.id:undefined;
      for(const item of scene().props){
        if(game.test(item.when) && (!item.during || item.during.includes(activeNode)) && !item.hideDuring?.includes(activeNode))
          list.push({...item,kind:'prop'});
      }
      const ex=scene().exercise;
      if(ex && (!ex.when || game.test(ex.when)) && game.stage(ex.quest)!=='done')add('exercise',ex.name,{x:25,y:35,w:50,h:32},()=>show('exercise'));
      for(const d of scene().doors){
        if(d.when && !game.test(d.when))continue;
        const doorIcons={'library-counter':'arrow-left','library-reading-room':'armchair','library-shelves':'books'};
        add('door',d.name,d.area,()=>move(d.to),{icon:doorIcons[find(project.scenes,d.to)?.art]});
      }
      for(const q of project.quests){
        if(q.mode==='spot' && game.allowed('quests',q.id))add('spot',q.name,q.area,()=>begin('quests',q.id),{layer:3});
      }
      if(game.s.scene===1)for(const d of project.devices){
        const unread=Object.values(game.s[d.kind]).some(s=>!s.read);
        add('device',d.name,d.area,()=>d.kind==='sms'?openPhone():show(d.kind),{layer:d.layer,image:unread?d.image:'none',visual:d.visual,unread});
      }
      for(const p of project.people){
        const at=game.visiblePlacement(p);
        if(at?.scene===game.s.scene)add('person',p.name,at.area,()=>talk(p),at);
      }
    }
    return list.sort((a,b)=>a.layer-b.layer);
  }
  function move(to){if(game.move(to)){underPhone=null;show('world');}}
  function show(kind,extra={}){silence();screen={kind,...extra};autoFocus=true;render();}
  function begin(type,id){if(game.begin(type,id))show('dialog',{type,id});}
  function talk(p){const q=game.topics(p.id)[0];if(q)begin('quests',q.id);else show('idle',{id:p.id});}
  function title(panel,kicker,label){
    panel.append(el('div','eyebrow',kicker),el('h2','',label));
  }
  function world(panel,list) {
    title(panel,'ДЕЙСТВИЯ',scene()?'Что сделать?':'Куда пойти?');
    const menu=el('div','menu');
    for(const a of list.filter(a=>a.fn)){
      const b=button('',a.fn);
      b.append(el('span','',a.label),el('span',a.unread?'meta':'muted',a.unread?'✉ Новое':'↗'));menu.append(b);
    }
    panel.append(menu);
    const j=currentTask();
    if(j){const info=el('div','topic');info.append(el('small','meta','В журнале'),el('p','',j.text));panel.append(info);}
    else if(project.ending && game.test(project.ending.when)){
      const end=el('div','topic');end.append(el('small','meta','История завершена'),el('p','',project.ending.text));panel.append(end);
    }else if(!game.s.journal.length && game.s.scene===1 && project.mail.some(m=>game.s.mail[m.id] && !game.s.mail[m.id].accepted))
      panel.append(el('p','topic','На компьютере вас ждёт письмо.'));
  }
  function openPhone(){
    if(screen.kind==='sms' || screen.type==='sms'){closePhone();return;}
    underPhone=screen;show('sms');
  }
  function closePhone(){
    if(screen.type==='sms')game.abandon('sms',screen.id);
    const previous=underPhone||{kind:'world'};
    underPhone=null;show(previous.kind,previous);$('phone').focus({preventScroll:true});
  }
  function leave(){
    if(screen.kind==='sms'){closePhone();return;}
    if(screen.kind==='dialog'){
      game.abandon(screen.type,screen.id);
      if(screen.type==='sms'){show('sms');return;}
    }
    if(screen.kind==='exercise' && scene()?.exercise?.onExit==='restart' && game.s.exercises)delete game.s.exercises[game.s.scene];
    show('world');
  }
  function exercisePanel(panel){
    const ex=scene().exercise;
    game.s.exercises ||= {};
    const attempt=game.s.exercises[game.s.scene] ||= {};
    const instruction=el('section','speech-card');
    instruction.append(el('h2','',ex.name),lineCard(ex.prompt));panel.append(instruction);
    const choices=el('div','book-options');
    const colors={green:'Green',red:'Red',blue:'Blue'};
    const shelfSize=ex.shelfSize||ex.options.length;
    const shelf=attempt.shelf||0;
    ex.options.forEach((option,index)=>{
      if(Math.floor(index/shelfSize)!==shelf)return;
      const b=button(option.phrase.en,()=>{attempt.index=index;attempt.wrong=false;render();$('pins').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});},'book '+option.color);
      b.prepend(el('small','',colors[option.color]));
      b.setAttribute('aria-pressed',String(attempt.index===index));
      choices.append(b);
    });
    $('pins').append(choices);
    const selection=el('section','reply-card');
    const chosen=ex.options[attempt.index];
    selection.append(el('h2','',chosen?'Выбранная книга':'Выберите книгу на стеллаже'));
    if(ex.shelfSize){
      const shelves=Math.ceil(ex.options.length/shelfSize);
      const nav=el('div','actions');
      for(const delta of [-1,1]){
        const next=shelf+delta;
        const arrow=button(delta<0?'← Предыдущая полка':'Следующая полка →',()=>{
          attempt.shelf=next;delete attempt.index;attempt.wrong=false;render();
        });
        arrow.disabled=next<0||next>=shelves;nav.append(arrow);
      }
      instruction.append(el('p','', 'Полка '+(shelf+1)+' из '+shelves),nav);
    }
    if(chosen){
      selection.append(lineCard(chosen.phrase));
      for(const recipe of chosen.recipes||[])selection.append(lineCard(recipe.title),lineCard(recipe.text));
    }
    panel.append(selection);
    if(attempt.wrong)selection.append(lineCard(chosen?.reaction||ex.wrong));
    const confirm=button(ex.shelfSize?'Взять книгу':'Проверить',()=>{
      const origin=game.s.scene;
      if(game.checkExercise(attempt.index))show('handoff',{origin});
      else{attempt.wrong=true;render();}
    },'primary');
    confirm.disabled=!ex.options[attempt.index];
    selection.append(confirm,button('Выйти',leave));
  }
  function device(panel){
    const mail=screen.kind==='mail',list=mail?project.mail:project.sms;
    title(panel,mail?'КОМПЬЮТЕР':'ТЕЛЕФОН',mail?'FreeMail':'Сообщения');
    const menu=el('div','menu');
    for(const r of list){
      const status=game.s[screen.kind][r.id];if(!status || !mail&&status.done)continue;
      const b=button('',()=>{if(mail){game.readMail(r.id);show('letter',{id:r.id});}else begin('sms',r.id);});
      const text=el('span');text.append(el('strong','',person(r.person).name));
      const start=mail?r.subject.en:find(r.dialog.nodes,r.dialog.start).phrase.en;
      text.append(el('span','preview-text',start),el('span','meta',status.read?(mail?'Прочитано':'Продолжить'):'Новое'));
      b.append(TownArt.avatar(person(r.person).avatar),text);menu.append(b);
    }
    if(!menu.children.length)menu.append(el('p','muted','Сообщений пока нет.'));
    panel.append(menu,button('Закрыть',leave,'back'));
  }
  function letter(panel){
    const m=find(project.mail,screen.id);
    title(panel,'КОМПЬЮТЕР','FreeMail');
    panel.append(el('div','speaker','От: '+person(m.person).name),lineCard(m.subject),lineCard(m.body));
    const row=el('div','actions');
    if(m.target){
      const accepted=game.s.mail[m.id].accepted;
      const b=button(accepted?'Поручение принято':'Принять',()=>{game.readMail(m.id,true);render();},'primary');b.disabled=accepted;row.append(b);
    }
    row.append(button('К письмам',()=>show('mail')),button('Закрыть',leave));panel.append(row);
  }
  function viewPhoto(image,inscription){
    const stage=$('photo-stage'),flip=$('photo-flip');
    const front=image.cloneNode();
    stage.replaceChildren(front);
    flip.hidden=!inscription;
    flip.textContent='Перевернуть';
    flip.onclick=()=>{
      const showingFront=stage.firstChild===front;
      if(showingFront){
        const back=el('p','photo-back',inscription);
        back.lang='en';
        stage.replaceChildren(back);
      }else stage.replaceChildren(front);
      flip.textContent=showingFront?'Показать лицевую сторону':'Перевернуть';
    };
    $('photo-viewer').showModal();
  }
  $('photo-return').onclick=()=>$('photo-viewer').close();
  function appendPhotos(host,line){
    for(const id of TownModel.photos(line)){
      const entry=TownModel.album(project).find(photo=>photo.id===id);
      if(!entry)continue;
      const image=TownArt.photo(entry);
      if(!image)continue;
      const thumbnail=button('Рассмотреть снимок',()=>viewPhoto(image,TownArt.inscription(entry).trim()),'photo-thumbnail');
      thumbnail.prepend(image);
      host.append(thumbnail);
    }
  }
  function conversation(panel){
    const {type,id}=screen,owner=find(project[type],id),node=game.current(type,id);
    panel.setAttribute('aria-label',type==='sms'?'Переписка':'Разговор');
    const who=person(node.speaker),row=el('div','row');
    row.append(TownArt.avatar(who?.avatar||'player'),el('span','speaker',who?.name||project.hero));
    const speechCard=el('div',who?'speech-card':'speech-card hero');
    speechCard.append(row,lineCard(node.phrase,null,row));panel.append(speechCard);
    appendPhotos(speechCard,node);
    if(node.recipe){
      const details=el('details');details.open=true;
      details.append(el('summary','','Рецепт'),lineCard(node.recipe));panel.append(details);
    }
    const next=answer=>{
      silence();game.advance(type,id,answer);
      if(!game.current(type,id))show(type==='sms'?'sms':'world');else{autoFocus=true;render();}
    };
    const answers=game.answers(node);
    if(answers.length){
      const responses=el('div','reply-card'), speaker=el('div','row');
      speaker.append(TownArt.avatar('player'),el('span','speaker',project.hero));responses.append(speaker);
      const answerHelp=[],tools=el('div','tools');
      for(const a of answers){
        const card=lineCard(a.phrase,()=>next(a.id),null,answerHelp);
        appendPhotos(card,a);
        responses.append(card);
      }
      helpControls(tools,answerHelp,true);
      speaker.append(tools);
      panel.append(responses);
    }
    const nav=el('div','actions');
    if(answers.length===1)nav.append(button('Далее',()=>next(answers[0].id),'primary'));
    else if(!node.answers.length)nav.append(button(node.to?'Далее':'Завершить',()=>next(0),'primary'));
    nav.append(button(owner.dialog.onExit==='restart'?'Закрыть':'Отложить',leave));panel.append(nav);

  }
  function reconcileScreen(){
    if(screen.kind==='dialog' && !game.current(screen.type,screen.id) ||
       ['letter','mail'].includes(screen.kind) && game.s.scene!==1 ||
       screen.kind==='exercise' && (!scene()?.exercise || game.stage(scene().exercise.quest)==='done') ||
       screen.kind==='handoff' && !exerciseAt(screen.origin) ||
       screen.kind==='letter' && !find(project.mail,screen.id) ||
       screen.kind==='idle' && game.visiblePlacement(person(screen.id)||{placements:[]})?.scene!==game.s.scene)screen={kind:'world'};
    if(screen.kind==='world' && !$('modal').open){
      const auto=project.quests.filter(q=>q.mode==='scene' && game.allowed('quests',q.id) && !game.s.positions['quests/'+q.id]).sort((a,b)=>b.priority-a.priority || game.s.queue[a.id]-game.s.queue[b.id] || a.id-b.id)[0];
      if(auto && !game.s.automatic?.[auto.id]){
        game.s.automatic ||= {};game.s.automatic[auto.id]=true;game.begin('quests',auto.id);screen={kind:'dialog',type:'quests',id:auto.id};
      }
    }
  }
  function render(){
    reconcileScreen();const list=actions(),free=screen.kind==='world',name=scene()?.name||'Карта района';
    $('name').textContent=name;
    const artKey=scene()?.art||project.mapArt;
    TownArt.render($('town-art'),artKey,list,name);
    const pins=$('pins');pins.replaceChildren();
    for(const a of list.filter(a=>a.fn && (free || a.kind==='door'))){
      const b=button('',a.fn,'pin '+a.kind),r=a.area;
      TownArt.place(b,r,artKey);b.style.zIndex=String(10+list.indexOf(a));
      b.setAttribute('aria-label',a.label+(a.unread?' · новое сообщение':''));const label=el('span','pin-label',a.label);
      if(a.icon)label.prepend(icon(a.icon));
      b.append(label);pins.append(b);
    }
    $('map').hidden=!scene()?.exit;$('map').onclick=()=>move(0);
    const panel=$('panel');panel.replaceChildren();panel.setAttribute('aria-label','Взаимодействие');
    if(screen.kind==='world')world(panel,list);
    $('phone').onclick=openPhone;
    const unread=Object.values(game.s.sms).some(m=>!m.read);
    $('phone').classList.toggle('unread',unread);
    $('phone').setAttribute('aria-label',unread?'Телефон, есть непрочитанные сообщения':'Телефон');
    if(screen.kind==='exercise')exercisePanel(panel);
    if(screen.kind==='handoff'){
      const ex=exerciseAt(screen.origin),who=person(ex.person);
      panel.append(TownArt.avatar(ex.shelfSize?'player':who.avatar),el('h2','',ex.shelfSize?project.hero:who.name),...(ex.shelfSize?[lineCard(ex.options.find(o=>o.correct).reaction)]:[]),lineCard(ex.success),button('Закрыть',leave));
    }
    if(screen.kind==='mail'||screen.kind==='sms')device(panel);
    if(screen.kind==='letter')letter(panel);
    if(screen.kind==='dialog')conversation(panel);
    if(screen.kind==='idle'){const p=person(screen.id);title(panel,'РАЗГОВОР',p.name);panel.append(lineCard(p.idle),button('Закрыть',leave));}
    save();if(preview)inspect();
    if(autoFocus){
      panel.tabIndex=-1;panel.focus({preventScroll:true});
      if(free)window.scrollTo(0,0);
      else if(panel.getBoundingClientRect().top>window.innerHeight-100)
        panel.querySelector('h2')?.scrollIntoView({block:'nearest'});
      autoFocus=false;
    }
  }
  function modal(title){$('modal-title').textContent=title;$('modal-body').replaceChildren();if(!$('modal').open)$('modal').showModal();return $('modal-body');}
  $('dismiss').onclick=()=>$('modal').close();
  window.CornerCafe = {
    back(){
      for(const id of ['photo-viewer','modal']){
        if($(id).open){$(id).close();return true;}
      }
      if(screen.kind==='world')return false;
      leave();
      return true;
    },
    pause(){silence();save();}
  };
  $('journal').onclick=()=>{
    const body=modal('Журнал');
    const entries=game.s.journal.filter(j=>j.text).reverse().map(j=>({
      text:j.text,stage:find(project.quests,j.id)?game.stage(j.id):'unavailable'
    }));
    if(!entries.length)body.append(el('p','muted','Здесь появятся принятые поручения.'));
    const statuses={new:'Принято',active:'В процессе',paused:'На паузе',done:'Закончено',unavailable:'Недоступно в этой версии'};
    const groups=[
      {title:'Незавершённые',stages:['new','active','paused'],rowClass:'entry unfinished'},
      {title:'Завершённые',stages:['done'],rowClass:'entry'},
      {title:'Недоступные',stages:['unavailable'],rowClass:'entry'}
    ];
    for(const {title,stages,rowClass} of groups){
      const tasks=entries.filter(j=>stages.includes(j.stage));
      if(!tasks.length)continue;
      const section=el('section','journal-group');
      section.append(el('h3','',title));
      for(const j of tasks){
        const row=el('div',rowClass);
        row.append(el('small','',statuses[j.stage]),el('p','',j.text));section.append(row);
      }
      body.append(section);
    }
  };
  function bookmark(view){
    const attempt=view?.kind==='dialog'?game.s.positions[view.type+'/'+view.id]:
      view?.kind==='exercise'?game.s.exercises?.[game.s.scene]:null;
    if(attempt)attempt.bookmarked=true;
  }
  $('stories').onclick=()=>{
    const body=modal('Сюжеты'),entries=game.storyEntries();
    for(const group of project.groups){
      const options=entries.filter(entry=>entry.group===group.id);
      const section=el('section','menu');
      section.append(el('h3','',group.name));
      if(!options.length)section.append(el('p','muted','Сейчас нет доступных действий.'));
      for(const entry of options){
        const location=find(project.scenes,entry.scene)?.name;
        const place=entry.type==='sms'?'Телефон':location;
        const b=button('',()=>{
          bookmark(screen);bookmark(underPhone);
          if(!game.enterStory(entry.type,entry.id))return;
          underPhone=null;$('modal').close();
          if(entry.type==='exercise')show('exercise');
          else if(entry.type==='mail')show('letter',{id:entry.id});
          else show('dialog',{type:entry.type,id:entry.id});
        });
        b.append(el('span','',entry.label),el('small','meta',[entry.resume?'Продолжить':'',place].filter(Boolean).join(' · ')));
        section.append(b);
      }
      body.append(section);
    }
  };
  function sceneLauncher(){
    const body=modal('Запустить со сцены');
    function selector(label,options){
      const field=el('label','',label+' '),select=el('select');
      for(const [value,name] of options){
        const option=el('option','',name);option.value=value;select.append(option);
      }
      field.append(select);body.append(field);return select;
    }
    const destination=selector('Сцена',project.scenes.map(scene=>[scene.id,scene.name]));
    destination.value=game.s.scene || project.scenes[0].id;
    const histories=project.testHistories || [];
    const history=selector('Предыстория',[['current','Текущий прогресс'],['new','Начало игры'],
      ...histories.map(h=>[h.id,h.name])]);
    body.append(button('Запустить в тестовом сохранении',()=>{
      const preset=histories.find(h=>h.id===history.value);
      const test=TownEngine.createSceneTest(project,Number(destination.value),history.value==='current'?game.s:undefined,preset);
      if(preview){
        game=test;underPhone=null;$('modal').close();show('world');return;
      }
      const token='scene-launch';
      try{
        sessionStorage.setItem('town.test.'+token,JSON.stringify({world:test.s,prefs,screen:{kind:'world'}}));
      }catch{body.append(el('p','','Тестовое хранилище браузера недоступно.'));return;}
      const url=new URL(location.href);url.searchParams.set('preview',token);location.assign(url);
    },'primary'));
  }
  $('settings').onclick=()=>{
    const body=modal('Настройки');
    body.append(button('Запустить со сцены',sceneLauncher));
    if(preview==='scene-launch')body.append(button('Вернуться в игру',()=>{
      const url=new URL(location.href);url.searchParams.delete('preview');location.assign(url);
    }));
    for(const [k,label] of [['sound','Английская озвучка']]){
      const l=el('label'),c=el('input');c.type='checkbox';c.checked=prefs[k];c.onchange=()=>{prefs[k]=c.checked;silence();render();};
      l.append(c,' '+label);body.append(l);
    }
    const reset=button(preview?'Сбросить тестовое сохранение':'Начать заново',()=>{
      body.replaceChildren(el('p','','Сбросить прогресс этого прохождения?'),button('Сбросить',()=>{silence();game=TownEngine.create(project);underPhone=null;screen={kind:'world'};$('modal').close();render();},'primary'),button('Отмена',()=>$('modal').close()));
    });body.append(reset);
  };
  const describe=c=>c.all?c.all.map(describe).join(' И ')||'Всегда':c.any?c.any.map(describe).join(' ИЛИ ')||'Никогда':
    (c.quest?find(project.quests,c.quest)?.name:c.sms?find(project.sms,c.sms)?.name:c.flag?find(project.flags,c.flag)?.name:find(project.scenes,c.scene)?.name)+' '+(c.stage||'');
  function inspect(){
    const root=$('inspector');root.hidden=false;root.replaceChildren(el('h3','','Условия предпросмотра'));
    root.append(button('Запустить со сцены',sceneLauncher));
    const select=el('select');select.setAttribute('aria-label','Тестовое условие');
    const changes=[];
    for(const [type,rows] of [['quests',project.quests],['sms',project.sms],['flags',project.flags]])for(const r of rows){
      const stages=type==='quests'?['new','accepted','active','paused','done']:type==='sms'?['new','done']:['off','on'];
      for(const stage of stages){const o=el('option','',r.name+' · '+stage);o.value=changes.length;select.append(o);changes.push([type,r.id,stage]);}
    }
    root.append(select,button('Применить',()=>{
      const [t,id,st]=changes[+select.value];if(t==='quests')game.s.quests[id]={stage:st==='accepted'?'new':st,accepted:st==='accepted'?'preview':null};
      if(t==='sms'){if(st==='new')delete game.s.sms[id];else game.s.sms[id]={done:true,delivered:true,read:true};}
      if(t==='flags')game.s.flags[id]=st==='on';game.settle();render();
    }));
    if(screen.kind==='dialog'){
      const n=game.current(screen.type,screen.id),visible=game.answers(n);
      for(const a of n.answers)root.append(el('p','',a.phrase.en+' · '+(visible.includes(a)?'Доступно':'Скрыто')+' · '+(a.fallback?'Запасной ответ':describe(a.when))));
    }
    for(const c of game.s.log.slice(-6))root.append(el('p','',c.source+' → '+c.type+' #'+c.target+' (команда '+c.id+')'));
  }
  window.addEventListener('pagehide',silence);render();
})();
