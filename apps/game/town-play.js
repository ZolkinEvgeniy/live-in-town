(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
  const button=(label,fn,cls)=>{const b=el('button',cls,label);b.onclick=fn;return b;};
  const find=(rows,id)=>rows.find(r=>r.id===id);
  const preview=new URLSearchParams(location.search).get('preview');
  const storage=preview?sessionStorage:localStorage, key=preview?'town.test.'+preview:'town.player.v1';
  const read=k=>{try{return JSON.parse(storage.getItem(k));}catch{return null;}};
  const editedProject=townStandalone && TownModel.readBrowserProject(localStorage);
  const project=TownModel.playable((preview && read('town.draft.'+preview)) || editedProject || townProject);
  let snapshot=read(key),game=TownEngine.create(project,snapshot?.world);
  let screen=snapshot?.screen || {kind:'world'}, prefs=snapshot?.prefs || {sound:true};
  let autoFocus=false;
  const scene=()=>find(project.scenes,game.s.scene);
  const person=id=>find(project.people,id);
  const currentTask=()=>game.s.journal.filter(j=>j.text && find(project.quests,j.id) && game.stage(j.id)!=='done').at(-1);
  function save(){
    try{storage.setItem(key,JSON.stringify({world:game.s,screen,prefs}));$('save-note').textContent=preview?'Тестовое сохранение':'Прогресс сохранён';}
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
  function lineCard(line,select){
    const box=el('div',select?'choice':'phrase');
    const en=select?button(line.en,select,'answer'):el('p','english',line.en);en.lang='en';box.append(en);
    const tools=el('div','tools'),help=el('div','help');help.hidden=true;
    const listen=button('▷ Послушать',()=>speech(line.say||line.en));listen.disabled=!prefs.sound || !window.speechSynthesis;
    listen.setAttribute('aria-label','Послушать: '+line.en);
    let level=0;
    const translate=button(line.hint?'Подсказка':'Перевод',()=>{
      level++;const max=line.hint?2:1;
      if(level>max)level=0;
      help.hidden=!level;help.textContent=level===1&&line.hint?line.hint:line.ru;
      translate.textContent=!level?(line.hint?'Подсказка':'Перевод'):level<max?'Полный перевод':'Скрыть перевод';
      translate.setAttribute('aria-expanded',String(!!level));translate.focus();
    });
    translate.setAttribute('aria-expanded','false');tools.append(listen,translate);box.append(tools,help);return box;
  }
  function actions(){
    const list=[],add=(kind,label,area,fn,extras={})=>list.push({kind,label,area,fn,layer:1,...extras});
    if(!scene()){
      for(const a of project.addresses)if(game.s.addresses[a.id])add('building',a.name,a.area,()=>move(a.entry));
    }else{
      const activeNode=screen.kind==='dialog'?game.current(screen.type,screen.id)?.id:undefined;
      for(const item of scene().props){
        if(game.test(item.when) && (!item.during || item.during.includes(activeNode)))list.push({...item,kind:'prop'});
      }
      for(const d of scene().doors)add('door',d.name,d.area,()=>move(d.to));
      if(game.s.scene===1)for(const d of project.devices){
        const unread=Object.values(game.s[d.kind]).some(s=>!s.read);
        add('device',d.name,d.area,()=>show(d.kind),{layer:d.layer,image:unread?d.image:'none',visual:d.visual,unread});
      }
      for(const p of project.people){
        const at=game.placement(p);
        if(at?.scene===game.s.scene)add('person',p.name,at.area,()=>talk(p),at);
      }
    }
    return list.sort((a,b)=>a.layer-b.layer);
  }
  function move(to){if(game.move(to))show('world');}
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
  const leave=()=>show('world');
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
  function conversation(panel){
    const {type,id}=screen,owner=find(project[type],id),node=game.current(type,id);
    title(panel,type==='sms'?'ПЕРЕПИСКА':'РАЗГОВОР',type==='sms'?person(owner.person).name:owner.name);
    const who=person(node.speaker),row=el('div','row');
    row.append(TownArt.avatar(who?.avatar||'player'),el('span','speaker',who?.name||project.hero));
    const speechCard=el('div','speech-card');
    speechCard.append(row,lineCard(node.phrase));panel.append(speechCard);
    const next=answer=>{
      silence();game.advance(type,id,answer);
      if(!game.current(type,id))show(type==='sms'?'sms':'world');else{autoFocus=true;render();}
    };
    const answers=game.answers(node);
    if(answers.length){
      const responses=el('div','reply-card'), speaker=el('div','row');
      speaker.append(TownArt.avatar('player'),el('span','speaker',project.hero));responses.append(speaker);
      for(const a of answers)responses.append(lineCard(a.phrase,()=>next(a.id)));
      panel.append(responses);
    }
    const nav=el('div','actions');
    if(!node.answers.length)nav.append(button(node.to?'Далее':'Завершить',()=>next(0),'primary'));
    nav.append(button('Отложить',leave));panel.append(nav);
  }
  function reconcileScreen(){
    if(screen.kind==='dialog' && !game.current(screen.type,screen.id) ||
       ['letter','sms','mail'].includes(screen.kind) && game.s.scene!==1 ||
       screen.kind==='letter' && !find(project.mail,screen.id) ||
       screen.kind==='idle' && game.placement(person(screen.id)||{placements:[]})?.scene!==game.s.scene)screen={kind:'world'};
    if(screen.kind==='world' && !$('modal').open){
      const auto=project.quests.filter(q=>q.mode==='scene' && game.allowed('quests',q.id) && !game.s.positions['quests/'+q.id]).sort((a,b)=>b.priority-a.priority || game.s.queue[a.id]-game.s.queue[b.id] || a.id-b.id)[0];
      if(auto && !game.s.automatic?.[auto.id]){
        game.s.automatic ||= {};game.s.automatic[auto.id]=true;game.begin('quests',auto.id);screen={kind:'dialog',type:'quests',id:auto.id};
      }
    }
  }
  function render(){
    reconcileScreen();const list=actions(),free=screen.kind==='world',name=scene()?.name||'Карта района';
    $('name').textContent=name;$('scene-caption').textContent=scene()?'Старый город  /  '+name:'Старый город  /  Адреса';
    TownArt.render($('town-art'),scene()?.art||project.mapArt,list,name);
    const pins=$('pins');pins.replaceChildren();
    if(free)for(const a of list.filter(a=>a.fn)){
      const b=button('',a.fn,'pin'),r=a.area;
      TownArt.place(b,r);b.style.zIndex=String(10+list.indexOf(a));
      b.setAttribute('aria-label',a.label+(a.unread?' · новое сообщение':''));b.append(el('span','',a.label));pins.append(b);
    }
    $('map').hidden=!free || !scene()?.exit;$('map').onclick=()=>move(0);
    const panel=$('panel');panel.replaceChildren();
    if(screen.kind==='world')world(panel,list);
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
  $('journal').onclick=()=>{
    const body=modal('Журнал');
    if(!game.s.journal.some(j=>j.text))body.append(el('p','muted','Здесь появятся принятые поручения.'));
    for(const j of game.s.journal.filter(j=>j.text).slice().reverse()){
      const q=find(project.quests,j.id),row=el('div','entry');
      const status=!q?'Недоступно в этой версии':({new:'Принято',active:'В процессе',paused:'На паузе',done:'Закончено'})[game.stage(j.id)];
      row.append(el('small','',status),el('p','',j.text));body.append(row);
    }
  };
  $('settings').onclick=()=>{
    const body=modal('Настройки');
    for(const [k,label] of [['sound','Английская озвучка']]){
      const l=el('label'),c=el('input');c.type='checkbox';c.checked=prefs[k];c.onchange=()=>{prefs[k]=c.checked;silence();render();};
      l.append(c,' '+label);body.append(l);
    }
    const reset=button(preview?'Сбросить тестовое сохранение':'Начать заново',()=>{
      body.replaceChildren(el('p','','Сбросить прогресс этого прохождения?'),button('Сбросить',()=>{silence();game=TownEngine.create(project);screen={kind:'world'};$('modal').close();render();},'primary'),button('Отмена',()=>$('modal').close()));
    });body.append(reset);
  };
  const describe=c=>c.all?c.all.map(describe).join(' И ')||'Всегда':c.any?c.any.map(describe).join(' ИЛИ ')||'Никогда':
    (c.quest?find(project.quests,c.quest)?.name:c.sms?find(project.sms,c.sms)?.name:c.flag?find(project.flags,c.flag)?.name:find(project.scenes,c.scene)?.name)+' '+(c.stage||'');
  function inspect(){
    const root=$('inspector');root.hidden=false;root.replaceChildren(el('h3','','Условия предпросмотра'));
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
