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
  let draft;
  try{if(preview && parent!==window && parent.townPreview?.token===preview)draft=parent.townPreview;}catch{}
  const sourceProject=TownModel.playable(draft?.draft || (preview && read('town.draft.'+preview)) || editedProject || townProject);
  const createGame=world=>TownEngine.create(sourceProject,world,{preview:Boolean(preview)});
  let snapshot=read(key),game=createGame(snapshot?.world),project=game.project;
  const unreadIn=type=>project[type].some(m=>game.s[type][m.id] && !game.s[type][m.id].read);
  let learningError='',lastLine='';
  function reportLearningError(error){
    learningError='Учебный прогресс не сохранён';
    $('save-note').textContent=learningError;
    console.error(learningError,error);
  }
  async function openLearning(){
    const testKey=key+'.learning';
    if(preview && !snapshot?.learning)storage.removeItem(testKey);
    const db=preview?LearningStore.temporary(storage,testKey):await LearningStore.open(indexedDB);
    return TownLearning.connect(draft?.learning || townLearningData,db,{
      audioAvailable:()=>!!englishVoice(),archives:game.learningArchives
    });
  }
  let learning;
  function connectLearning(){
    learning=window.townLearning=openLearning();
    learning.catch(reportLearningError);
  }
  connectLearning();
  let lastEncounter;
  function recordLines(shown){
    const saved=learning.then(async db=>{await db.encounter(shown);return db;});
    saved.catch(reportLearningError);
    return saved;
  }
  function remember(id,node,answers,kind){
    const line=[kind,id,node.id,...answers.map(a=>a.id)].join('/');
    if(line===lastLine)return lastEncounter;
    lastLine=line;
    const source={kind,id,node:node.id};
    const shown=[{source,phrase:node.phrase},...answers.map(a=>({
      source:{...source,answer:a.id},phrase:a.phrase
    }))];
    lastEncounter={shown,saved:recordLines(shown)};
    return lastEncounter;
  }
  let screen=game.restored(snapshot?.screen), prefs=snapshot?.prefs || {sound:true};
  let underPhone=snapshot?.underPhone && game.restored(snapshot.underPhone);
  let autoFocus=false;
  const scene=()=>find(project.scenes,game.s.scene);
  const exhibits=()=>TownModel.exhibition(scene(),game.test);
  const person=id=>find(project.people,id);
  const currentTask=()=>game.s.journal.filter(j=>j.text && find(project.quests,j.id) && game.stage(j.id)!=='done').at(-1);
  function save(){
    try{storage.setItem(key,JSON.stringify({world:game.s,screen,prefs,underPhone,learning:true}));$('save-note').textContent=learningError || (preview?'Тестовое сохранение':'Прогресс сохранён');}
    catch{$('save-note').textContent='Хранилище браузера недоступно';}
  }
  function silence(){window.speechSynthesis?.cancel();}
  function englishVoice(){return TownDictionary.americanVoice(window.speechSynthesis?.getVoices() || []);}
  function speech(text){
    silence();
    if(!prefs.sound || !window.speechSynthesis)return;
    const panel=document.querySelector('dialog[open]');
    panel?.querySelector('.audio-note')?.remove();
    function unavailable(message){
      if(!panel){$('save-note').textContent=message;return;}
      if(!panel.open)return;
      const notice=el('p','audio-note',message);
      notice.setAttribute('role','status');
      panel.querySelector('header')?.after(notice);
    }
    const line=new SpeechSynthesisUtterance(text.replace(/\b\d{2,}\b/g,num=>[...num].map(i=>TownModel.digits[+i]).join(' ')));
    line.lang='en-US';line.rate=.85;
    const voice=englishVoice();
    if(!voice){unavailable('Голос en-US недоступен');return;}
    line.voice=voice;
    line.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))unavailable('Озвучка недоступна');};
    speechSynthesis.speak(line);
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
  const notebook=TownNotebook.create({
    dialog:$('notebook'),el,button,icon,silence,speech,
    sound:()=>prefs.sound && Boolean(window.speechSynthesis),learning:()=>learning,
    storyName:id=>find(project.groups,id)?.name??'История №'+id,
    speaker:id=>id===0?project.hero:person(id)?.name,
    train:step=>{
      if(game.s.scene!==1)return;
      if(screen.kind!=='mail')show('mail');
      conversations(step);
    }
  });
  function lineCard(line,select,header,answerHelp,encounter,index=0){
    const box=el('div',select?'choice':'phrase');
    const en=select?button(line.en,select,'answer'):el('p','english',line.en);en.lang='en';box.append(en);
    const tools=el('div','tools'),help=el('div','help');help.hidden=true;
    const listen=button('',()=>speech(line.say||line.en),'listen');listen.disabled=!prefs.sound || !window.speechSynthesis;
    listen.append(icon('speaker'));
    listen.setAttribute('aria-label','Послушать: '+line.en);
    if(answerHelp)answerHelp.push({line,help});else helpControls(tools,[{line,help}]);
    if(encounter){
      const {source}=encounter.shown[index];
      encounter.saved.then(db=>{
        if(!box.isConnected || !db.hasExamples(source,line))return;
        const words=button('',()=>notebook.line(source,line),'words-toggle');
        words.setAttribute('aria-label','Словарь: '+line.en);
        words.title='Слова и выражения';
        words.append(icon('open-book'));tools.insertBefore(words,listen);
      }).catch(reportLearningError);
    }
    tools.append(listen);
    (header||box).append(tools);box.append(help);return box;
  }
  const resumeView=()=>screen.kind==='dialog'?screen:screen.resume;
  function showCard(card,mapOffset){
    show('card',{id:card.id,resume:resumeView(),display:screen.display,mapOffset});
  }
  function openMap(markers,offset=0){
    const atlas=$('story-atlas'),map=$('atlas-map'),list=$('atlas-stories'),back=$('atlas-back');
    const img=el('img');
    img.src=TownArt.src(TownArt.location('gallery-map').file);img.alt='Карта города';
    img.width=720;img.height=1440;
    map.replaceChildren(img);
    function closeList(){
      list.hidden=true;list.replaceChildren();
      back.textContent=screen.kind==='dialog'?'К разговору':'В зал';
    }
    closeList();
    back.onclick=()=>list.hidden?atlas.close():closeList();
    atlas.oncancel=event=>{if(!list.hidden){event.preventDefault();closeList();}};
    function open(card){
      const offset=$('atlas-scroll').scrollTop;
      atlas.close();showCard(card,offset);
    }
    for(const marker of markers){
      const pin=button(marker.name,()=>{
        if(marker.cards.length===1)return open(marker.cards[0]);
        list.replaceChildren(el('h2','',marker.name));list.hidden=false;
        for(const card of marker.cards){
          const option=button('',()=>open(card),'story-option');
          option.append(el('strong','',card.title.en),el('span','muted',card.title.ru));
          list.append(option);
        }
        back.textContent='К карте';
        list.querySelector('button').focus({preventScroll:true});
      },'map-marker');
      pin.style.left=marker.x+'%';pin.style.top=marker.y+'%';
      if(marker.x<20)pin.style.transform='translate(0,-50%)';
      if(marker.x>80)pin.style.transform='translate(-100%,-50%)';
      map.append(pin);
    }
    atlas.showModal();
    $('atlas-scroll').scrollTop=offset;
  }
  function exhibitAction(item,collection){
    const card=find(collection.cards,item.card);
    if(card)return {card:card.id,label:card.title.ru,fn:()=>showCard(card)};
    if(item.image==='gallery-map')return {label:'Карта историй',fn:()=>openMap(collection.markers)};
    if(item.image==='gallery-poster')return {label:'Афиша',fn:()=>{
      const poster=el('img');poster.src=TownArt.src(TownArt.location(item.image).file);
      poster.alt='The Town in Stories · Nina and Mia';viewPhoto(poster);
    }};
    if(item.print){
      const entry=find(TownModel.album(project),item.print);
      return {label:entry.name,fn:()=>viewPhoto(TownArt.photo(entry),TownArt.inscription(entry))};
    }
    return {};
  }
  function exercisePin(event,item,items){
    const bounds=event.currentTarget.getBoundingClientRect(),r=item.area;
    const x=r.x+r.w*(event.clientX-bounds.left)/bounds.width;
    const y=r.y+r.h*(event.clientY-bounds.top)/bounds.height;
    const matches=items.filter(a=>{
      if(a.kind!=='exercise')return false;
      const b=a.area;
      return !event.detail?TownModel.overlaps(r,b):x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h;
    });
    if(matches.length<2)return item.fn();
    const menu=el('div','menu');
    for(const a of matches){
      const b=button(a.label,()=>{$('modal').close();a.fn();});
      b.disabled=a.locked;menu.append(b);
    }
    modal('Выберите мини-игру').append(menu);
  }
  function actions(collection){
    const list=[],add=(kind,label,area,fn,extras={})=>list.push({kind,label,area,fn,layer:1,...extras});
    if(!scene()){
      for(const a of project.addresses)if(game.s.addresses[a.id])add('building',a.name,a.area,()=>move(a.entry));
    }else{
      const activeNode=screen.kind==='dialog'?game.current(screen.type,screen.id)?.id:undefined;
      for(const item of scene().props){
        if(item.card && !find(collection.cards,item.card))continue;
        if(!game.test(item.when) || item.during && !item.during.includes(activeNode) || item.hideDuring?.includes(activeNode))continue;
        const slot=find(TownModel.slots,item.slot);
        list.push({...item,kind:'prop',display:slot?.display,detail:slot?.detail,
          area:item.area||TownArt.propArea(item),...exhibitAction(item,collection)});
      }
      if(scene().art==='exhibition'){
        for(const board of collection.panels){
          list.push({...board,kind:'prop',label:board.name,fn:()=>show('board',{board:board.id,resume:resumeView()})});
        }
        for(const note of collection.notes)list.push({...note,kind:'prop',...exhibitAction(note,collection)});
      }
      const games=game.exercise.list();
      for(const {ex,enabled} of games){
        const label=games.some(row=>row.ex!==ex && row.ex.name===ex.name)?ex.name+' №'+ex.id:ex.name;
        add('exercise',enabled?label:label+' · пока недоступно',ex.area,()=>{
          const view=game.exercise.open(ex.id);
          if(view)show(view.kind,view);
        },{locked:!enabled});
      }
      for(const d of scene().doors){
        if(d.when && !game.test(d.when))continue;
        const doorIcons={'library-counter':'arrow-left','library-reading-room':'armchair','library-shelves':'books'};
        add('door',d.name,d.area,()=>move(d.to),{icon:doorIcons[find(project.scenes,d.to)?.art]});
      }
      for(const q of project.quests){
        if(q.mode==='spot' && game.allowed('quests',q.id))add('spot',q.name,q.area,()=>begin('quests',q.id),{layer:3});
        if(q.mode==='scene' && game.allowed('quests',q.id))
          add('resume','Продолжить · '+q.name,null,()=>begin('quests',q.id));
      }
      if(game.s.scene===1)for(const d of project.devices){
        if(d.kind==='notebook'){
          add('device',d.name,d.area,notebook.home,{layer:d.layer});
          continue;
        }
        const unread=unreadIn(d.kind);
        add('device',d.name,d.area,()=>d.kind==='sms'?openPhone():show(d.kind),{layer:d.layer,image:unread?d.image:'none',visual:d.visual,unread});
      }
      for(const p of project.people){
        const at=game.visiblePlacement(p);
        if(at?.scene===game.s.scene && !at.dialogOnly)add('person',p.name,at.area,()=>talk(p),at);
      }
    }
    return list.sort((a,b)=>a.layer-b.layer);
  }
  function galleryView(actions){
    const groups=TownModel.displayGroups(actions);
    const group=find(groups,screen.display);
    if(group){
      const list=group.items.map(item=>({...item,visual:item.detail,area:item.detail}));
      return {art:group.art,name:group.name,group,list};
    }
    const list=actions.map(item=>item.display?{...item,fn:null}:item);
    for(const display of groups){
      const first=display.items.find(item=>item.card);
      const label=display.art==='plinth' && first?display.name+' · '+first.label:display.name;
      list.push({kind:'prop',area:display.area,label,fn:()=>show('display',{display:display.id,resume:resumeView()})});
    }
    return {art:scene().art,name:scene().name,list};
  }
  function returnToHall(){
    if(screen.resume)show('dialog',screen.resume);
    else show('world');
  }
  function displayPanel(panel,group,list){
    const header=el('div','row card-nav');
    header.append(el('h2','',group.name),button(screen.resume?'К разговору':'В зал',returnToHall,'back'));
    panel.append(header);
    if(!list.length){
      panel.append(el('p','topic','На стенде пока нет записок.'));
      return;
    }
    const menu=el('div','menu'),shown=new Set();
    for(const item of list){
      if(!item.fn || item.card && shown.has(item.card))continue;
      if(item.card)shown.add(item.card);
      menu.append(button(item.label,item.fn));
    }
    panel.append(menu);
  }
  function move(to){if(game.move(to)){underPhone=null;show('world');}}
  function show(kind,extra={},options){silence();screen={kind,...extra};autoFocus=true;navigate(options);}
  function begin(type,id){if(game.begin(type,id))show('dialog',{type,id});}
  function talk(p){const q=game.topics(p.id)[0];if(q)begin('quests',q.id);else show('idle',{id:p.id});}
  function title(panel,kicker,label){
    panel.append(el('div','eyebrow',kicker),el('h2','',label));
  }
  function world(panel,list) {
    title(panel,'ДЕЙСТВИЯ',scene()?'Что сделать?':'Куда пойти?');
    const menu=el('div','menu');
    const shown=new Set();
    for(const a of list.filter(a=>a.fn)){
      if(a.card && shown.has(a.card))continue;
      if(a.card)shown.add(a.card);
      const b=button('',a.fn);
      b.disabled=Boolean(a.locked);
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
    const previous=underPhone||{kind:'world'};
    underPhone=null;show(previous.kind,previous,{leaving:screen});$('phone').focus({preventScroll:true});
  }
  function leave(){
    if(screen.kind==='board')return returnToHall();
    if(screen.kind==='photoStory'){
      const {board,resume}=screen;
      return show('board',{board,resume});
    }
    if(screen.kind==='card' && screen.display){
      const {display,resume}=screen;
      return show('display',{display,resume});
    }
    if(screen.kind==='card' && screen.mapOffset!==undefined){
      const offset=screen.mapOffset;
      returnToHall();openMap(exhibits().markers,offset);return;
    }
    if(screen.kind==='card'||screen.kind==='display')return returnToHall();
    if(screen.kind==='sms'){closePhone();return;}
    if(screen.kind==='dialog')return show(screen.type==='sms'?'sms':'world',{},{leaving:screen});
    show('world',{},{leaving:screen});
  }
  function exercisePanel(panel){
    const view=screen;
    const {ex,choices:options,shelf,shelves,chosen,previous,next,feedback}=game.exercise.panel(view);
    const instruction=el('section','speech-card');
    instruction.append(el('h2','',ex.name),lineCard(ex.prompt));panel.append(instruction);
    const books=ex.presentation==='books';
    const choices=el('div',books?'book-options':'book-options item-options');
    const colors={green:'Green',red:'Red',blue:'Blue'};
    for(const option of options){
      const b=button(option.phrase.en,()=>{
        if(!game.exercise.select(view,option.id))return;
        render();$('pins').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      },'book '+option.color);
      b.prepend(el('small','',colors[option.color]));
      b.setAttribute('aria-pressed',String(chosen===option));
      choices.append(b);
    }
    $('pins').append(choices);
    const selection=el('section','reply-card');
    selection.append(el('h2','',books?(chosen?'Выбранная книга':'Выберите книгу на стеллаже'):
      (chosen?'Выбранный предмет':'Выберите предмет')));
    if(shelves>1){
      const nav=el('div','actions');
      for(const delta of [-1,1]){
        const label=books?'полка':'страница';
        const arrow=button(delta<0?'← Предыдущая '+label:'Следующая '+label+' →',()=>{
          if(game.exercise.turn(view,delta))render();
        });
        arrow.disabled=delta<0?!previous:!next;nav.append(arrow);
      }
      instruction.append(el('p','', (books?'Полка ':'Страница ')+(shelf+1)+' из '+shelves),nav);
    }
    if(chosen){
      selection.append(lineCard(chosen.phrase));
      for(const recipe of chosen.recipes||[])selection.append(lineCard(recipe.title),lineCard(recipe.text));
    }
    panel.append(selection);
    if(feedback)selection.append(lineCard(feedback));
    const confirm=button(books?'Взять книгу':'Проверить',()=>{
      const result=game.exercise.confirm(view);
      if(result?.kind==='handoff')show(result.kind,result);
      else if(result)render();
    },'primary');
    confirm.disabled=!chosen;
    selection.append(confirm,button('Выйти',leave));
  }
  async function conversations(stepId){
    const body=modal('Мои разговоры');
    const page=el('section','rehearsal','Загружаем разговоры…');
    body.append(page);
    try{
      const db=await learning,groups=await db.conversations();
      if(!page.isConnected || !$('modal').open)return;
      const selected=groups.find(g=>g.steps.some(s=>s.id===stepId));
      if(selected){
        const pending=selected.steps.findIndex(s=>s.pending);
        play(selected.steps,pending<0?0:pending);
        return;
      }
      page.replaceChildren(el('h3','','Разговор с пропущенной ролью'));
      if(!groups.length)page.append(el('p','muted','Здесь появятся знакомые реплики после встреч в городе.'));
      for(const {title,steps} of groups){
        const pending=steps.findIndex(s=>s.pending);
        const start=pending>=0?pending:Math.max(0,steps.findIndex(s=>!s.last));
        const repeat=steps.filter(s=>s.repeat);
        page.append(button((pending>=0 || start?'Продолжить · ':'')+title,()=>play(steps,start),'primary'));
        if(repeat.length && pending<0)page.append(button('Повторить трудные реплики · '+repeat.length,()=>play(repeat,0)));
      }
      function play(steps,index){
        silence();
        const step=steps[index];
        if(!step){
          const rated=steps.filter(s=>s.last);
          page.replaceChildren(el('h3','','Репетиция завершена'),el('p','','Ответ до образца · '+rated.filter(s=>s.last.beforeModel).length+
            ' из '+rated.length+'. С подсказкой · '+rated.filter(s=>s.last.help).length+'.'),
            el('p','','По самооценке с трудом · '+rated.filter(s=>s.last.selfRating==='hard').length+'.'),
            button('Мои разговоры',()=>conversations()),button('К компьютеру',()=>$('modal').close()),
            button('Вернуться в сюжет',()=>{$('modal').close();leave();},'primary'));
          return;
        }
        page.replaceChildren(el('small','meta','Реплика '+(index+1)+' из '+steps.length),lineCard(step.cue),
          el('strong','',step.task));
        const row=el('div','actions');
        function option(text,action){
          row.append(button(text,async()=>{
            for(const b of row.children)b.disabled=true;
            try{
              const next=await db.rehearse(step.id,action);
              if(!page.isConnected || !$('modal').open)return;
              steps[index]=next;
              play(steps,next.pending?index:index+1);
            }catch(error){reportLearningError(error);page.append(button('Открыть заново',conversations));}
          }));
        }
        if(step.model){
          page.append(el('p','meta','Образец'),lineCard(step.model),el('p','','Как получилось?'));
          option('Легко','easy');option('С трудом','hard');
        }else{
          page.append(el('p','muted','Ответьте вслух и сверьтесь с образцом. Микрофон не нужен.'));
          option('Я ответил · сверить','spoken');option('Нужна подсказка','help');
        }
        page.append(row);
      }
    }catch(error){reportLearningError(error);page.textContent='Не удалось открыть разговоры.';}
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
    panel.append(menu);
    if(mail){
      const study=el('div','study-menu');
      const dictionary=button('Мой словарь',notebook.home);
      dictionary.prepend(icon('open-book'));
      study.append(dictionary,button('Мои разговоры',()=>conversations()));
      panel.append(study);
    }
    panel.append(button('Закрыть',leave,'back'));
  }
  function letter(panel){
    const m=find(project.mail,screen.id);
    const shown=[m.subject,m.body].map((phrase,i)=>({source:{kind:'mail',id:m.id,node:i+1},phrase}));
    const encounter={shown,saved:recordLines(shown)};
    title(panel,'КОМПЬЮТЕР','FreeMail');
    panel.append(el('div','speaker','От: '+person(m.person).name),
      ...shown.map(({phrase},i)=>lineCard(phrase,null,null,null,encounter,i)));
    const row=el('div','actions');
    if(m.target){
      const accepted=game.s.mail[m.id].accepted;
      const b=button(accepted?'Поручение принято':'Принять',()=>{game.readMail(m.id,true);render();},'primary');b.disabled=accepted;row.append(b);
    }
    row.append(button('К письмам',()=>show('mail')),button('Закрыть',leave));panel.append(row);
  }
  function viewPhoto(image,inscription,pair,index=0){
    const compare=$('photo-compare');
    compare.replaceChildren();compare.hidden=!pair;
    if(pair)for(const [i,{entry,label}] of pair.entries()){
      const toggle=button(label,()=>{
        viewPhoto(TownArt.photo(entry),TownArt.inscription(entry),pair,i);
        compare.children[i].focus({preventScroll:true});
      });
      toggle.setAttribute('aria-pressed',String(i===index));
      compare.append(toggle);
    }
    $('photo-return').textContent=screen.kind==='dialog'?'Вернуться к разговору':['card','photoStory'].includes(screen.kind)?'К истории':'Вернуться';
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
    if(!$('photo-viewer').open)$('photo-viewer').showModal();
  }
  $('photo-return').onclick=()=>$('photo-viewer').close();
  function appendPhotos(host,line,seen){
    const ids=TownModel.photos(line);
    const album=TownModel.album(project);
    const pair=line.compare && ids.length>=2?TownModel.comparisonLabels(line).map((label,i)=>({
      label,entry:find(album,ids[i])
    })):null;
    for(const [index,id] of ids.entries()){
      if(seen?.has(id))continue;
      const entry=find(album,id);
      if(!entry)continue;
      const image=TownArt.photo(entry);
      if(!image){if(preview && entry.path)host.append(el('div','speech-card','Ожидается фотография · '+entry.path));continue;}
      seen?.add(id);
      const comparison=pair?.[index];
      const thumbnail=button(comparison?.label||'Рассмотреть снимок',
        ()=>viewPhoto(image,TownArt.inscription(entry).trim(),comparison?pair:null,index),'photo-thumbnail');
      thumbnail.prepend(image);
      host.append(thumbnail);
    }
  }
  function exhibitPanel(panel,card,list){
    panel.setAttribute('aria-label','История экспоната');
    const nav=el('div','row card-nav');
    const back=screen.display==='notes'?'К запискам':screen.mapOffset!==undefined?'К карте':null;
    if(back)nav.append(button(back,leave,'back'));
    else nav.append(el('span','eyebrow',scene().name));
    nav.append(button(screen.resume?'К разговору':scene().art==='exhibition'?'В зал':'Закрыть',returnToHall,'back'));
    panel.append(nav);
    storyArticles(panel,card,list);
  }
  function storyArticles(panel,card,list,layout='inline'){
    for(const part of [card,...card.sections]){
      const article=el('article','exhibit-card'),heading=el('div','row');
      const title=el('h2','',part.title.en);title.lang='en';
      const translation=el('div','help',part.title.ru);translation.hidden=true;
      const tools=el('div','tools'),text=el('p','english',part.text.en),help=el('div','help');
      text.lang='en';help.hidden=true;
      helpControls(tools,[{line:part.title,help:translation},{line:part.text,help}]);
      const read=button('',()=>speech((part.title.say||part.title.en)+'. '+(part.text.say||part.text.en)),'listen');
      read.disabled=!prefs.sound || !window.speechSynthesis;
      read.append(icon('speaker'));read.setAttribute('aria-label','Послушать: '+part.title.en);
      tools.append(read);heading.append(title,tools);
      if(layout==='text'){
        article.append(heading,translation,text,help);panel.append(article);continue;
      }
      const photos=el('div','exhibit-photos');
      const ids=new Set(part.photos);
      if(part===card)for(const item of list){
        if(item.card===card.id && item.print && !card.sections.some(s=>s.photos.includes(item.print)))ids.add(item.print);
      }
      if(layout==='story' && part===card && ids.size){
        storyPhoto(photos,{...part,photos:[...ids]});
        article.append(photos,heading,translation,text,help);
      }else{
        appendPhotos(photos,{...part,photos:[...ids]});
        article.append(heading,translation,photos,text,help);
      }
      panel.append(article);
    }
  }
  function storyPhoto(host,card){
    const album=TownModel.album(project);
    const photo=button('',()=>viewPhoto(TownArt.photo(current),TownArt.inscription(current)),'story-print');
    const choices=el('div','print-choices');
    let current;
    function select(id){
      current=find(album,id);
      photo.replaceChildren(TownArt.photo(current));
      photo.setAttribute('aria-label','Увеличить · '+current.name);
      for(const b of choices.children)b.setAttribute('aria-pressed',String(b.dataset.id===id));
    }
    const labels=card.compare?TownModel.comparisonLabels(card):[];
    if(card.photos.length>1)card.photos.forEach((id,i)=>{
      const label=labels[i]||'Фото '+(i+1);
      const change=button(label,()=>select(id));
      change.dataset.id=id;choices.append(change);
    });
    host.append(photo,choices);select(TownModel.cover(card));
  }
  function plinthPanel(panel,view,collection){
    panel.setAttribute('aria-label','История экспоната');
    const item=view.list[0],card=find(collection.cards,item.card);
    if(!card){
      if(item.print)appendPhotos(panel,{photos:[item.print]});
      return;
    }
    const parts=[card,...card.sections];
    const photos=el('div','exhibit-photos plinth-photos');
    const seen=new Set();
    for(const part of parts)appendPhotos(photos,part,seen);
    if(item.print)appendPhotos(photos,{photos:[item.print]},seen);
    panel.append(photos);
    storyArticles(panel,card,[],'text');
  }
  function photoRoom(collection){
    const host=$('photo-room'),story=screen.kind==='photoStory';
    const board=find(collection.panels,screen.board);
    if(!board)return returnToHall();
    const card=story && find(board.cards,screen.id);
    if(story && !card)return leave();
    const title=story?card.title.ru:board.name;
    $('name').textContent=title;host.setAttribute('aria-label',title);
    const surface=el('div',story?'story-page':'cork');
    surface.tabIndex=-1;
    const exit=button(story?'Вернуться':'В зал',leave,'primary room-back');
    exit.prepend(icon('arrow-left'));
    host.replaceChildren(surface,exit);
    if(story)storyArticles(surface,card,[],'story');
    else{
      surface.append(el('h2','board-plaque',board.name));
      if(!board.cards.length)surface.append(el('p','empty-board','Здесь пока нет фотографий'));
      else TownArt.pinPhotos(surface,board,project,selected=>{
        show('photoStory',{id:selected.id,board:board.id,resume:screen.resume});
      });
    }
    if(autoFocus){surface.focus({preventScroll:true});autoFocus=false;}
    save();
  }
  function conversation(panel){
    const {type,id}=screen,owner=find(project[type],id),node=game.current(type,id);
    panel.setAttribute('aria-label',type==='sms'?'Переписка':'Разговор');
    const who=person(node.speaker),row=el('div','row');
    row.append(TownArt.avatar(who?.avatar||'player'),el('span','speaker',who?.name||project.hero));
    const speechCard=el('div',who?'speech-card':'speech-card hero');
    const answers=game.answers(node),encounter=remember(id,node,answers,type==='sms'?'sms':'quest');
    speechCard.append(row,lineCard(node.phrase,null,row,null,encounter));panel.append(speechCard);
    appendPhotos(speechCard,node);
    if(node.recipe){
      const details=el('details');details.open=true;
      details.append(el('summary','','Рецепт'),lineCard(node.recipe));panel.append(details);
    }
    const next=answer=>{
      silence();game.advance(type,id,answer);
      if(!game.current(type,id))show(type==='sms'?'sms':'world');else{autoFocus=true;render();}
    };
    if(answers.length){
      const responses=el('div','reply-card'), speaker=el('div','row');
      speaker.append(TownArt.avatar('player'),el('span','speaker',project.hero));responses.append(speaker);
      const answerHelp=[],tools=el('div','tools');
      for(const [index,a] of answers.entries()){
        const card=lineCard(a.phrase,()=>next(a.id),null,answerHelp,encounter,index+1);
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
  function reconcileScreen(collection){
    if((screen.kind==='board'||screen.kind==='photoStory') && screen.board===3)screen.board=2;
    if(scene()?.art==='exhibition' && (screen.display==='wall'||screen.mapOffset!==undefined)){
      const card=find(collection.cards,screen.id);
      if(screen.kind==='card' && card?.board)screen={kind:'photoStory',id:card.id,board:card.board,resume:screen.resume};
      else if(screen.display==='wall')screen={kind:'board',board:1,resume:screen.resume};
      else screen=screen.resume||{kind:'world'};
    }
    if(screen.kind==='card' && !find(collection.cards,screen.id))screen=screen.resume||{kind:'world'};
    if(screen.kind==='dialog' && !game.current(screen.type,screen.id) ||
       ['letter','mail'].includes(screen.kind) && game.s.scene!==1 ||
       screen.kind==='letter' && !find(project.mail,screen.id) ||
       screen.kind==='idle' && game.visiblePlacement(person(screen.id)||{placements:[]})?.scene!==game.s.scene)screen={kind:'world'};
  }
  function navigate(options){
    reconcileScreen(exhibits());
    screen=game.transition(screen,{...options,blocked:Boolean(document.querySelector('dialog[open]'))});
    render();
  }
  function render(){
    const collection=exhibits();
    const all=actions(collection);
    const view=scene()?.art==='exhibition'?galleryView(all):{art:scene()?.art||project.mapArt,name:scene()?.name||'Карта района',list:all};
    if(screen.display && !view.group)return returnToHall();
    const plinth=view.art==='plinth';
    if(plinth && screen.kind==='card')screen={kind:'display',display:screen.display,resume:screen.resume};
    const dedicated=screen.kind==='board'||screen.kind==='photoStory';
    $('photo-room').hidden=!dedicated;
    document.querySelector('main').classList.toggle('viewing-photos',dedicated);
    if(dedicated)return photoRoom(collection);
    $('photo-room').replaceChildren();
    const {list,art:artKey,name}=view,free=screen.kind==='world';
    $('name').textContent=name;
    TownArt.render($('town-art'),artKey,list,name,project,collection.markers,scene()?.backdrop);
    const pins=$('pins');pins.replaceChildren();
    const inspecting=screen.kind==='display'||screen.kind==='card'||(screen.kind==='dialog' && screen.type==='quests' && find(project.quests,screen.id)?.mode==='scene');
    for(const a of list.filter(a=>!plinth && a.fn && a.area && (free || a.kind==='door'||inspecting && a.kind==='prop'))){
      const b=button('',a.fn,'pin '+a.kind),r=a.area;
      let caption=a.label;
      if(a.kind==='exercise'){
        const others=list.filter(other=>other!==a && other.kind==='exercise' && TownModel.overlaps(r,other.area));
        const same=others.filter(({area})=>['x','y','w','h'].every(k=>area[k]===r[k]));
        if(same.some(other=>list.indexOf(other)<list.indexOf(a)))continue;
        if(same.length)caption='Мини-игры · '+(same.length+1);
        b.disabled=a.locked && !others.some(o=>!o.locked);
        b.onclick=event=>exercisePin(event,a,list);
      }
      TownArt.place(b,r,artKey);b.style.zIndex=String(10+list.indexOf(a));
      b.setAttribute('aria-label',caption+(a.unread?' · новое сообщение':''));const label=el('span','pin-label',caption);
      if(a.icon)label.prepend(icon(a.icon));
      if(a.kind!=='prop')b.append(label);
      pins.append(b);
    }
    $('plinth-back').hidden=!plinth;
    $('journal').hidden=$('phone').hidden=plinth;
    $('map').hidden=plinth||!scene()?.exit;$('map').onclick=()=>move(0);
    const panel=$('panel');panel.replaceChildren();panel.setAttribute('aria-label','Взаимодействие');
    if(screen.kind==='world')world(panel,list);
    if(plinth)plinthPanel(panel,view,collection);
    else if(screen.kind==='display')displayPanel(panel,view.group,list);
    if(screen.kind==='card')exhibitPanel(panel,find(collection.cards,screen.id),all);
    $('phone').onclick=openPhone;
    const unread=unreadIn('sms');
    $('phone').classList.toggle('unread',unread);
    $('phone').setAttribute('aria-label',unread?'Телефон, есть непрочитанные сообщения':'Телефон');
    if(screen.kind==='exercise')exercisePanel(panel);
    if(screen.kind==='handoff'){
      const {ex,reaction}=game.exercise.result(screen),who=person(ex.person);
      const books=ex.presentation==='books';
      panel.append(TownArt.avatar(books?'player':who.avatar),el('h2','',books?project.hero:who.name),...(reaction?[lineCard(reaction)]:[]),lineCard(ex.success),button('Закрыть',leave));
    }
    if(screen.kind==='mail'||screen.kind==='sms')device(panel);
    if(screen.kind==='letter')letter(panel);
    if(screen.kind==='dialog')conversation(panel);
    else lastLine='';
    if(screen.kind==='idle'){const p=person(screen.id);title(panel,'РАЗГОВОР',p.name);panel.append(lineCard(p.idle),button('Закрыть',leave));}
    save();if(preview)inspect();
    if(autoFocus){
      panel.tabIndex=-1;panel.focus({preventScroll:true});
      if(free || inspecting)window.scrollTo(0,0);
      else if(panel.getBoundingClientRect().top>window.innerHeight-100)
        panel.querySelector('h2')?.scrollIntoView({block:'nearest'});
      autoFocus=false;
    }
  }
  function modal(title){
    $('modal').querySelector('.audio-note')?.remove();
    $('modal-title').textContent=title;$('modal-body').replaceChildren();
    if(!$('modal').open)$('modal').showModal();
    return $('modal-body');
  }
  $('dismiss').onclick=()=>$('modal').close();
  window.CornerCafe = {
    back(){
      if($('notebook').open){notebook.back();return true;}
      if($('story-atlas').open){$('atlas-back').click();return true;}
      for(const id of ['photo-viewer','modal']){
        if($(id).open){$(id).close();return true;}
      }
      if(screen.kind==='world')return false;
      leave();
      return true;
    },
    pause(){silence();save();}
  };
  $('plinth-back').prepend(icon('arrow-left'));
  $('plinth-back').onclick=returnToHall;
  $('journal').onclick=()=>{
    const body=modal('Журнал');
    const entries=game.s.journal.filter(j=>j.text).reverse().map(j=>({
      text:j.text,goals:game.goals(j.id),stage:find(project.quests,j.id) || game.stage(j.id)==='done'?game.stage(j.id):
        game.hidden.has(find(sourceProject.quests,j.id)?.group)?'paused':'unavailable'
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
        if(j.goals.length){
          const count=j.goals.filter(g=>g.done).length;
          row.append(el('small','','Выполнено целей · '+count+' из '+j.goals.length));
          const list=el('ul','task-goals');
          for(const goal of j.goals){
            const item=el('li',goal.done?'complete':'');
            item.append(el('span','',goal.done?'✓':'○'),el('span','',goal.text));
            item.firstChild.setAttribute('aria-label',goal.done?'Выполнено':'Осталось');
            list.append(item);
          }
          row.append(list);
        }
      }
      body.append(section);
    }
  };
  $('modal').addEventListener('close',()=>{
    if(screen.kind==='world' && !$('modal').open)navigate();
  });
  $('stories').onclick=()=>{
    const body=modal('Сюжеты'),entries=game.storyEntries();
    for(const group of project.groups){
      if(game.hidden.has(group.id))continue;
      const options=entries.filter(entry=>entry.group===group.id);
      const section=el('section','menu');
      section.append(el('h3','',group.name));
      if(!options.length)section.append(el('p','muted','Сейчас нет доступных действий.'));
      for(const entry of options){
        const location=find(project.scenes,entry.scene)?.name;
        const place=entry.type==='sms'?'Телефон':location;
        const b=button('',()=>{
          const next=game.storyView(entry.type,entry.id,screen,underPhone);
          if(!next)return;
          underPhone=null;$('modal').close();
          show(next.kind,next);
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
      const test=TownEngine.createSceneTest(sourceProject,Number(destination.value),history.value==='current'?game.s:undefined,preset);
      if(preview){
        game=test;project=game.project;underPhone=null;$('modal').close();show('world');return;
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
      body.replaceChildren(el('p','','Сбросить прогресс этого прохождения?'),button('Сбросить',async event=>{
        event.currentTarget.disabled=true;
        const archived=game.learningArchives.length>0;
        try{
          const db=await learning;
          await db.reset();
          if(archived)db.close();
        }catch(error){reportLearningError(error);}
        silence();game=createGame();project=game.project;underPhone=null;lastLine='';
        if(archived)connectLearning();
        $('modal').close();show('world');
      },'primary'),button('Отмена',()=>$('modal').close()));
    });body.append(reset);
  };
  const describe=c=>c.all?c.all.map(describe).join(' И ')||'Всегда':c.any?c.any.map(describe).join(' ИЛИ ')||'Никогда':
    (c.result?find(TownModel.storyResults(project),c.result)?.name:c.quest?find(project.quests,c.quest)?.name:c.sms?find(project.sms,c.sms)?.name:c.flag?find(project.flags,c.flag)?.name:find(project.scenes,c.scene)?.name)+' '+(c.stage||'');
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
      if(t==='flags')game.s.flags[id]=st==='on';game.settle();navigate();
    }));
    if(screen.kind==='dialog'){
      const n=game.current(screen.type,screen.id),visible=game.answers(n);
      for(const a of n.answers)root.append(el('p','',a.phrase.en+' · '+(visible.includes(a)?'Доступно':'Скрыто')+' · '+(a.fallback?'Запасной ответ':describe(a.when))));
    }
    for(const c of game.s.log.slice(-6))root.append(el('p','',c.source+' → '+c.type+' #'+c.target+' (команда '+c.id+')'));
  }
  window.addEventListener('pagehide',silence);navigate({restore:true});
})();
