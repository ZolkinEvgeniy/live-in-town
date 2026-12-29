(() => {
  'use strict';
  const M=TownModel,$=id=>document.getElementById(id),get=M.byId;
  const labels={project:'Обзор проекта',scenes:'Сцены',addresses:'Адреса на карте',devices:'Устройства дома',people:'Персонажи',groups:'Сюжетные группы',quests:'Задания',sms:'СМС',mail:'FreeMail',flags:'Глобальные метки',codes:'Коды посылок'};
  const modes={auto:'Автостарт задания',click:'Нажатие на персонажа',accept:'По принятию',fact:'Скрытый факт по команде',scene:'Автоматический разговор',spot:'Нажатие на область сцены'};
  const commands={finish:'Завершить задание',accept:'Принять поручение',flag:'Установить метку',deliver:'Доставить письмо'};
  const stages={new:'Не начато',active:'В процессе',paused:'На паузе',done:'Закончено',accepted:'Принято',delivered:'Доставлено',read:'Прочитано'};
  const arts={
    exhibition:'Библиотека · выставочный зал','gallery-poster':'Афиша выставки','gallery-map':'Карта историй',
    'gallery-ruth':'Рут у будки','gallery-flowers':'Клумба у вокзала','gallery-bell':'Колокольчик',
    'gallery-george':'Портрет Джорджа','album-print':'Снимок из фотоальбома',
    george:"Джордж", "station-square":"Вокзальная площадь", "station-ticket-office-george":"Касса вокзала",
    'police-station':'Полицейский участок', sophie:'Софи', officer:'Полицейский',
    home:'Дом',counter:'Стойка',table:'Столик у окна',pickup:'Почта',studio:'Фотомастерская',
    'library-counter':'Библиотека · стойка','library-reading-room':'Библиотека · читальный зал','library-shelves':'Библиотека · стеллажи',
    ruth:'Рут',nina:'Нина',grocery:'Продуктовый магазин','grocery-checkout':'Касса Лены','nina-grocery':'Нина · магазин',
    barista:'Бариста',mia:'Мия',clerk:'Сотрудник',player:'Алекс',
    none:'Фон сцены', 'town-map':'Осенняя карта',
    'mia-counter':'Мия · стойка', 'mia-table':'Мия · столик', 'mia-studio':'Мия · фотомастерская',
    'old-gazebo':'Старый снимок беседки', 'alex-gazebo':'Фотография Алекса',
    gazebo:'Беседка у реки', 'mia-gazebo':'Мия · беседка', 'gazebo-books':'Книги · беседка', 'gazebo-camera':'Фотоаппарат · беседка',
    workshop:'Веломастерская', 'sophie-workshop':'Софи · веломастерская', 'workshop-foreground':'Стойка · веломастерская',
    lena:'Лена', 'sophie-gazebo':'Софи · сидит на скамейке',
    'gazebo-parking-plan':'План на столе · беседка',
    coffee:'Чашка на стойке', 'post-parcel':'Посылка · почта', 'studio-parcel':'Посылка · фотомастерская',
    'mail-unread':'Конверт компьютера', 'sms-unread':'Конверт телефона'
  };
  let p,base,revision,type='project',selected=0,dirty=false,tab='edit',uid=0,placementScene=0;
  let graphState={}, closeGraph,author;
  let storyView=false, storyGroup=0, storyState={}, closeStoryGraph;
  const token=sessionStorage.getItem('town.editor.preview') || globalThis.crypto?.randomUUID?.() || String(Date.now());
  sessionStorage.setItem('town.editor.preview',token);
  const first=t=>p[t][0]?.id||0, thing=()=>type==='project'?p:get(p[type],selected);
  const e=(tag,cls='',text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const btn=(text,click,cls='')=>{const n=e('button',cls,text);n.onclick=click;return n;};
  const status=(msg,error=false)=>{$('status').textContent=msg;$('status').classList.toggle('error',error);};
  function changed(){dirty=true;status('Есть несохранённые изменения');author?.projectChanged();}
  function modify(fn){fn();changed();render();}
  function container(parent,cls='grid'){const n=e('div',cls);parent.append(n);return n;}
  function group(parent,title,open=false){
    const d=e('details','slab');d.open=open;d.append(e('summary','',title));
    const body=container(d,'body');parent.append(d);return body;
  }
  function field(parent,title,input){
    const label=e('label','field',title);label.append(input);parent.append(label);return input;
  }
  function input(parent,title,obj,key,kind='text'){
    const n=e(kind==='textarea'?'textarea':'input');
    if(kind!=='textarea')n.type=kind;
    if(kind==='checkbox')n.checked=obj[key];else n.value=obj[key]??'';
    if(kind==='number')n.step='any';
    n.oninput=()=>{obj[key]=kind==='checkbox'?n.checked:kind==='number'?n.valueAsNumber:n.value;changed();};
    n.onchange=()=>{if(key==='name' && obj===thing()){nav();const h=$('card-title');if(h)h.textContent=obj[key];}if(kind==='number')refreshArt();};
    return field(parent,title,n);
  }
  function options(parent,title,value,items,set){
    const n=e('select');for(const [v,label] of items){const o=e('option','',label);o.value=v;n.append(o);}n.value=value;
    n.onchange=()=>set(n.value);return field(parent,title,n);
  }
  function choice(parent,title,obj,key,values,dict,after){
    return options(parent,title,obj[key],values.map(v=>[v,dict[v]||v]),v=>modify(()=>{obj[key]=v;after?.();}));
  }
  function ref(parent,title,obj,key,rows,zero){
    const n=e('input'),dl=e('datalist');dl.id='refs-'+(++uid);n.setAttribute('list',dl.id);n.type='search';
    const data=rows.map(r=>[r.id,r.name||r.phrase?.en||'']);if(zero)data.unshift([0,zero]);
    const format=r=>'#'+r[0]+' · '+r[1];
    for(const r of data){const o=e('option');o.value=format(r);dl.append(o);}
    const original=()=>{const r=data.find(r=>r[0]===obj[key]);return r?format(r):String(obj[key]);};
    n.value=original();n.onfocus=()=>n.select();
    n.onchange=()=>{
      const value=n.value.trim().toLowerCase(),found=data.find(r=>format(r).toLowerCase()===value||r[1].toLowerCase()===value||String(r[0])===value.replace(/^#/,''));
      if(found){obj[key]=found[0];n.value=format(found);changed();refreshArt();}
      else{n.value=original();status('Выберите ссылку по номеру или названию из списка.',true);}
    };
    field(parent,title,n);parent.append(dl);
  }
  function area(parent,a,title='Область нажатия · %'){
    const grid=container(group(parent,title));
    for(const [k,label] of Object.entries({x:'Слева',y:'Сверху',w:'Ширина',h:'Высота'}))input(grid,label,a,k,'number');
  }
  function visual(parent,item){
    const asset=TownArt.location(item.image) || (item.print && {file:arts[item.image],area:M.area()});
    if(!asset)return;
    const box=group(parent,'Размещение изображения');
    box.append(e('p','muted',asset.file));
    box.append(btn(item.visual?'Вернуть исходное размещение':'Задать свои координаты',()=>modify(()=>{
      if(item.visual)delete item.visual;else item.visual=structuredClone(M.slotArea(item)||asset.area);
    })));
    if(item.visual)area(box,item.visual,'Положение изображения · %');
  }
  function phrase(parent,label,v,source){
    const box=group(parent,label, true),grid=container(box);
    const english=input(grid,'Английский',v,'en','textarea');
    input(grid,'Русский перевод',v,'ru','textarea');
    const lookup=btn('Справочник ↗',()=>{
      const selection=english.value.slice(english.selectionStart,english.selectionEnd).trim();
      const text=selection || english.value.trim();
      window.open('reference.html#'+new URLSearchParams({[selection?'q':'line']:text}),'_blank','noopener');
    });
    lookup.title='Найти выделенный фрагмент или разобрать всю английскую реплику';
    box.append(lookup);
    if(source){
      english.dataset.phraseSource=AuthorModel.sourceId(source);
      box.append(btn('Разметка словаря',()=>author?.markup(source,english)));
    }
    const help=group(box,'Подсказка и произношение');
    input(help,'Пояснение выражения',v,'hint');input(help,'Произношение (пусто — по тексту)',v,'say');
  }
  function condition(parent,label,c,depth=0){
    const box=group(parent,label,depth>0),key=Object.keys(c)[0];
    const kinds={all:'Все условия · И',any:'Любое условие · ИЛИ',quest:'Задание',sms:'СМС',flag:'Метка',scene:'Текущая сцена'};
    options(box,'Проверка',key,Object.entries(kinds),v=>modify(()=>{
      for(const k of Object.keys(c))delete c[k];
      if(v==='all'||v==='any')c[v]=[];else{
        c[v]=first(({quest:'quests',sms:'sms',flag:'flags',scene:'scenes'})[v]);
        if(v==='quest'||v==='sms')c.stage='done';
      }
    }));
    if(c.all||c.any){
      const list=c.all||c.any;
      if(!list.length)box.append(e('small','muted',key==='all'?'Пустая группа И всегда выполнена.':'Пустая группа ИЛИ никогда не выполнена.'));
      list.forEach((child,i)=>{condition(box,'Условие '+(i+1),child,depth+1);box.append(btn('Убрать условие '+(i+1),()=>modify(()=>list.splice(i,1))));});
      box.append(btn('+ Условие',()=>modify(()=>list.push({quest:first('quests'),stage:'done'}))));return;
    }
    ref(box,'Проверяемая карточка',c,key,p[({quest:'quests',sms:'sms',flag:'flags',scene:'scenes'})[key]]);
    if(c.stage)choice(box,'Состояние',c,'stage',key==='quest'?['new','accepted','active','paused','done']:['delivered','read','done'],stages);
  }
  function list(parent,label,items,make,draw,summary,ordered=false,removalProblem){
    const box=group(parent,label+' ('+items.length+')',true);
    items.forEach((item,i)=>{
      const section=group(box,summary(item,i));draw(section,item,i);
      const bar=container(section,'bar');
      if(ordered && i)bar.append(btn('↑ Выше',()=>modify(()=>{[items[i-1],items[i]]=[items[i],items[i-1]];})));
      bar.append(btn('Убрать',()=>{
        const problem=removalProblem?.(item);
        if(problem){status(problem,true);return;}
        modify(()=>items.splice(i,1));
      },'danger'));
    });
    box.append(btn('+ Добавить',()=>modify(()=>items.push(make())),'add'));
  }
  function effects(parent,item){
    list(parent,'Команды',item.commands,()=>({id:M.take(p,'commands'),type:'finish',target:first('quests')}),(b,c)=>{
      choice(b,'Действие',c,'type',Object.keys(commands),commands,()=>{c.target=first(M.targetType[c.type]);});
      ref(b,'Цель',c,'target',p[M.targetType[c.type]]);
    },c=>'#'+c.id+' · '+commands[c.type],true);
  }
  function node(speaker){return {id:M.take(p,'nodes'),speaker,phrase:M.phrase(),to:0,commands:[],answers:[]};}
  function newDialog(person){const n=node(person);return {version:1,start:n.id,nodes:[n]};}
  function dialog(parent,r){
    const d=r.dialog;
    if(!d){parent.append(btn('Создать диалог',()=>modify(()=>r.dialog=newDialog(r.person))));return;}
    const box=group(parent,'Диалог · версия '+d.version,true);
    ref(box,'Начальная реплика',d,'start',d.nodes);
    if(d.alternateStart){
      condition(box,'Условие другого начала',d.alternateStart.when);
      ref(box,'Начальная реплика по условию',d.alternateStart,'node',d.nodes);
    }
    list(box,'Реплики',d.nodes,()=>node(r.person),(b,n)=>{
      b.parentElement.dataset.graphSource='node-'+n.id;
      ref(b,'Кто говорит',n,'speaker',p.people.filter(w=>w.id===r.person || r.participants?.includes(w.id)),p.hero);
      if(n.recipe)phrase(b,'Карточка рецепта',n.recipe);
      photoPicker(b,n);
      phrase(b,'Реплика',n.phrase,{kind:type==='sms'?'sms':'quest',id:r.id,node:n.id});ref(b,'Далее без выбора',n,'to',d.nodes,'Конец разговора');effects(b,n);
      list(b,'Ответы игрока',n.answers,()=>({id:M.take(p,'answers'),phrase:M.phrase(),to:0,when:M.empty(),fallback:false,commands:[]}),(ab,a)=>{
        ab.parentElement.dataset.graphSource='answer-'+a.id;
        photoPicker(ab,a);
        phrase(ab,'Ответ',a.phrase,{kind:type==='sms'?'sms':'quest',id:r.id,node:n.id,answer:a.id});ref(ab,'Следующая реплика',a,'to',d.nodes,'Конец разговора');input(ab,'Запасной ответ',a,'fallback','checkbox');
        condition(ab,'Условие видимости',a.when);effects(ab,a);
      },a=>'#'+a.id+' · '+a.phrase.en,true);
    },n=>'#'+n.id+' · '+n.phrase.en,true,removed=>{
      if(d.alternateStart?.node===removed.id)return 'Реплика выбрана для начала диалога по условию.';
      if(d.start===removed.id)return 'Реплика #'+removed.id+' указана в поле «Начальная реплика».';
      for(const n of d.nodes.filter(n=>n!==removed)){
        if(n.to===removed.id)return 'Реплика #'+n.id+' ссылается на #'+removed.id+' в поле «Далее без выбора».';
        const a=n.answers.find(a=>a.to===removed.id);
        if(a)return 'Ответ #'+a.id+' реплики #'+n.id+' ведёт к реплике #'+removed.id+'.';
      }
    });
  }
  const art=(b,title,r,k,group)=>choice(b,title,r,k,M.art[group],arts);
  const placement=()=>({scene:first('scenes'),image:'none',area:M.area(),scale:1,layer:2,priority:0,when:M.empty()});
  function defaults(t){
    const r={id:M.take(p,t),name:'Новая карточка'};
    if(t==='codes')r.value='000';
    if(t==='scenes')Object.assign(r,{art:'table',exit:true,doors:[],props:[]});
    if(t==='addresses')Object.assign(r,{entry:first('scenes'),area:M.area(),when:M.empty()});
    if(t==='people')Object.assign(r,{idle:M.phrase(),avatar:'mia',placements:[placement()]});
    if(['quests','sms','mail'].includes(t))Object.assign(r,{group:first('groups'),when:M.empty(),person:first('people')});
    if(t==='quests')Object.assign(r,{mode:'click',pause:{any:[]},priority:0,hidden:false,journal:'',participants:[],scene:first('scenes'),dialog:newDialog(r.person)});
    if(t==='sms')r.dialog=newDialog(r.person);
    if(t==='mail')Object.assign(r,{mode:'condition',target:0,body:M.phrase(),subject:M.phrase()});
    return r;
  }
  function select(t,id,initialTab='edit'){
    if(storyView)hideStoryGraph();
    type=t;selected=id;placementScene=0;tab=initialTab;graphState={};render(true);
  }
  function nav(){
    const root=$('library'),q=$('search').value.trim().toLowerCase(),expanded=[...root.querySelectorAll('details[open]')].map(d=>d.dataset.type);
    root.replaceChildren(btn(labels.project,()=>select('project',0),'navrow '+(type==='project'?'active':'')));
    root.append(btn('Фотоальбом',()=>select('album',0),'navrow '+(type==='album'?'active':'')));
    for(const [t,label] of Object.entries(labels)){
      if(t==='project')continue;
      const rows=p[t].filter(r=>(r.name+' #'+r.id).toLowerCase().includes(q));if(q&&!rows.length)continue;
      const d=e('details');d.dataset.type=t;d.open=!!q||type===t||expanded.includes(t);d.append(e('summary','',label+' · '+p[t].length));
      for(const r of rows)d.append(btn(r.name+'  #'+r.id,()=>select(t,r.id),'navrow '+(t===type&&selected===r.id?'active':'')));
      if(t!=='devices')d.append(btn('+ Добавить',()=>{const r=defaults(t);p[t].push(r);changed();select(t,r.id);},'add'));
      root.append(d);
    }
  }
  function pictureId(){
    const r=thing();
    if(type==='project'||type==='addresses')return 0;
    if(type==='devices')return 1;
    if(type==='scenes')return selected;
    if(type==='quests' && r.mode==='spot')return r.scene;
    if(type==='people')return placementScene || r.placements[0]?.scene;
    return null;
  }
  function refreshArt(){
    const host=$('layout-preview');if(!host)return;host.replaceChildren();
    const id=pictureId(),scene=get(p.scenes,id),layers=[];
    if(id===0)for(const a of p.addresses)layers.push({...a,label:a.name});
    if(scene){
      for(const a of scene.props)layers.push({...a,label:arts[a.image]});
      const {notes,panels}=M.exhibition(scene,()=>true);
      layers.push(...notes,...panels);
      for(const d of scene.doors)layers.push({...d,label:d.name,layer:1});
      for(const q of p.quests.filter(q=>q.mode==='spot' && q.scene===id))layers.push({area:q.area,label:q.name});
      if(id===1)for(const d of p.devices)layers.push({...d,label:d.name});
      for(const person of p.people)for(const a of person.placements.filter(a=>a.scene===id&&!a.dialogOnly))layers.push({...a,label:person.name});
    }
    const artFrame=e('div','art-frame');
    artFrame.setAttribute('role','img');host.append(artFrame);
    const artKey=scene?.art||p.mapArt;
    host.classList.toggle('gallery-preview',artKey==='exhibition');
    TownArt.render(artFrame,artKey,layers,'Изображение и слои сцены',p,scene?.markers,scene?.backdrop);
    for(const layer of layers){
      if(!layer.area||layer.board)continue;
      const outline=e('div','outline');
      TownArt.place(outline,layer.area,artKey);
      outline.append(e('small','',layer.label));host.append(outline);
    }
  }
  function exitMode(root,obj){
    options(root,'При выходе',obj.onExit||'resume',[['resume','Продолжить с места остановки'],['restart','Начать сначала']],value=>modify(()=>{obj.onExit=value;}));
  }
  function photoPicker(parent,line){
    const box=group(parent,'Фотографии ('+M.photos(line).length+')');
    for(const entry of M.album(p)){
      const check=e('input');check.type='checkbox';check.checked=M.photos(line).includes(entry.id);
      check.onchange=()=>modify(()=>{
        const chosen=new Set(M.photos(line));
        if(check.checked)chosen.add(entry.id);else chosen.delete(entry.id);
        line.photos=[...chosen];delete line.photo;
        if(line.cover && !chosen.has(line.cover))delete line.cover;
      });
      field(box,entry.name,check);
    }
    if(!M.album(p).length)box.append(e('p','muted','Добавьте фотографии в фотоальбом.'));
  }
  async function importPhoto(file){
    const url=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=url;await image.decode();
      const ratio=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
      return {id,name:file.name,data:canvas.toDataURL('image/jpeg',0.85)};
    }finally{URL.revokeObjectURL(url);}
  }
  function removePhoto(entry){
    for(const scene of p.scenes){
      if(scene.props.some(item=>item.print===entry.id) ||
        scene.cards?.some(card=>[card,...card.sections].some(part=>part.photos.includes(entry.id)))){
        status('Снимок используется в сцене «'+scene.name+'». Сначала уберите его из экспозиции.',true);
        return;
      }
    }
    const references=[];
    for(const owner of [...p.quests,...p.sms]){
      for(const node of owner.dialog?.nodes||[]){
        for(const line of [node,...node.answers]){
          if(M.photos(line).includes(entry.id))references.push({owner,line});
        }
      }
    }
    if(references.length){
      const names=[...new Set(references.map(ref=>ref.owner.name))].join(', ');
      if(!confirm('Этот снимок используется в диалогах ('+names+'). Удалить «'+entry.name+'» из альбома и всех связанных реплик и ответов?'))return;
    }
    modify(()=>{
      for(const {line} of references){
        line.photos=M.photos(line).filter(id=>id!==entry.id);delete line.photo;
      }
      p.album=M.album(p).filter(photo=>photo.id!==entry.id);
    });
  }
  function albumForm(root){
    root.append(e('h2','','Фотоальбом'));
    const upload=e('input');upload.type='file';upload.multiple=true;
    upload.accept='image/jpeg,image/png,image/webp';
    field(root,'Добавить фотографии',upload);
    upload.onchange=async()=>{
      const additions=[];
      upload.disabled=true;
      try{
        for(const file of Array.from(upload.files))additions.push(await importPhoto(file));
        if(additions.length)modify(()=>{p.album=[...M.album(p),...additions];});
      }catch{status('Не удалось прочитать изображение. Выберите файл JPEG, PNG или WebP.',true);}
      finally{upload.disabled=false;upload.value='';}
    };
    const gallery=container(root,'album-gallery');
    for(const entry of M.album(p)){
      const card=container(gallery,'album-card'),image=TownArt.photo(entry);
      if(image)card.append(image);
      card.append(e('span','',entry.name));
      const back=e('textarea');back.rows=2;back.value=TownArt.inscription(entry);
      back.placeholder='Пустое поле отключает переворот';
      field(card,'Надпись на обороте',back);
      back.oninput=()=>{
        p.album=M.album(p).map(photo=>photo.id===entry.id?{...photo,inscription:back.value}:photo);
        changed();
      };
      card.append(btn('Удалить',()=>removePhoto(entry),'danger'));
    }
  }
  const propName=item=>get(M.album(p),item.print)?.name||arts[item.image];
  const cardName=card=>'#'+card.id+' · '+card.title.ru;
  function propForm(box,scene,item){
    const album=M.album(p);
    const images=M.art.prop.filter(image=>(image!=='album-print'||album.length) && (scene.art!=='exhibition'||image!=='gallery-map'));
    choice(box,'Изображение',item,'image',images,arts,()=>{
      if(item.image==='album-print')item.print=album[0].id;
      else delete item.print;
    });
    if(item.image==='album-print'){
      options(box,'Фотоальбом',item.print,album.map(entry=>[entry.id,entry.name]),v=>modify(()=>{item.print=v;}));
    }
    if(scene.art==='exhibition'){
      const available=M.slots.filter(slot=>!scene.props.some(other=>other!==item && other.slot===slot.id));
      options(box,'Место',item.slot||'',[['','Свободное размещение'],...available.map(slot=>[slot.id,slot.name])],v=>modify(()=>{
        if(v)item.slot=v;else delete item.slot;
        delete item.visual;delete item.area;
      }));
    }
    visual(box,item);
    const fallback=item.slot?'Без истории':item.print?'Увеличить фотографию':item.image==='gallery-map'?'Открыть карту':
      item.image==='gallery-poster'?'Увеличить афишу':'Без действия';
    options(box,item.slot?'История под изображением тумбы':'При нажатии',item.card||0,[[0,fallback],...(scene.cards||[]).map(card=>[card.id,cardName(card)])],v=>modify(()=>{
      if(+v)item.card=+v;else delete item.card;
    }));
    if(!item.slot && (item.card||item.print||item.image==='gallery-map'||item.image==='gallery-poster')){
      box.append(btn(item.area?'Использовать границы изображения':'Изменить область нажатия',()=>modify(()=>{
        if(item.area)delete item.area;else item.area=structuredClone(TownArt.propArea(item));
      })));
      if(item.area)area(box,item.area);
    }
  }
  function focusProp(scene,item){
    const section=$('form').querySelector('[data-prop="'+scene.props.indexOf(item)+'"]');
    for(let n=section;n && n!==$('form');n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
    section.firstElementChild.focus();
    section.scrollIntoView({block:'center'});
  }
  function availablePlots(scene,card){
    return p.groups.filter(plot=>!scene.cards.some(c=>c!==card && c.board && c.group===plot.id))
      .map(plot=>[plot.id,plot.name]);
  }
  function addPrint(scene,slot,addStory){
    const picker=e('dialog','print-picker');
    const header=container(picker,'bar');
    header.append(e('h3','',slot.name),btn('Закрыть',()=>picker.close()));
    let plot;
    if(addStory){
      const plots=availablePlots(scene);
      plot=options(picker,'Сюжет',0,[[0,'Выберите сюжет'],...plots],value=>{gallery.hidden=!Number(value);});
      picker.append(e('p','muted',plots.length?'Выберите сюжет и один снимок для стенда.':'Все сюжеты уже представлены на стендах.'));
    }else picker.append(e('p','muted','Выберите изображение экспоната. Связанные фотографии добавляются в карточке истории.'));
    const gallery=container(picker,'print-options');
    gallery.hidden=!!addStory;
    for(const entry of M.album(p)){
      if(addStory && scene.cards.some(c=>c.board && M.cover(c)===entry.id))continue;
      const image=TownArt.photo(entry);
      if(!image)continue;
      const select=btn(entry.name,()=>{
        if(addStory){picker.close();addStory(entry,Number(plot.value));return;}
        const prop={image:'album-print',print:entry.id,slot:slot.id,layer:3,when:M.empty()};
        picker.close();modify(()=>scene.props.push(prop));focusProp(scene,prop);
      });
      image.loading='lazy';image.alt='';select.prepend(image);gallery.append(select);
    }
    if(!gallery.children.length)picker.append(e('p','','Нет свободных снимков. Добавьте фотографию в альбом.'));
    picker.onclose=()=>picker.remove();
    document.body.append(picker);picker.showModal();
  }
  function displaySlots(parent,scene){
    const box=group(parent,'Места на тумбах');
    box.append(e('p','muted','На каждой тумбе один экспонат. Нажмите на него, чтобы выбрать историю. Снимки из её карточки появятся под изображением тумбы.'));
    const stands=container(box,'slot-grid');
    for(const slot of M.slots){
      const item=scene.props.find(prop=>prop.slot===slot.id);
      const title=slot.name+' · '+(item?propName(item):'Добавить из фотоальбома');
      const cell=btn('',()=>item?focusProp(scene,item):addPrint(scene,slot),'slot');
      cell.title=title;cell.setAttribute('aria-label',title);
      if(item){
        const img=item.print?TownArt.photo(get(M.album(p),item.print)):e('img');
        if(!item.print)img.src=TownArt.src(TownArt.location(item.image).file);
        img.alt='';cell.append(img);
      }else cell.append(e('span','','+'));
      container(stands,'stand').append(e('strong','','Тумба '+slot.id.slice(5)),cell);
    }
  }
  function exhibitionForm(root,scene){
    if(!scene.cards){
      root.append(btn('+ Экспозиция',()=>modify(()=>{scene.cards=[];scene.markers=[];})));
      return;
    }
    const box=group(root,'Экспозиция',true);
    const part=()=>({title:{...M.phrase(),en:'New story',ru:'Новая история'},text:M.phrase(),photos:[],when:M.empty()});
    const createCard=()=>({id:Math.max(0,...scene.cards.map(c=>c.id))+1,...part(),sections:[]});
    function editStory(card){
      const row=$('form').querySelector('[data-story-id="'+card.id+'"]');
      for(let node=row;node && node!==$('form');node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;
      for(const field of row.querySelectorAll(':scope > .body > details textarea'))field.closest('details').open=true;
      row.scrollIntoView({block:'start'});row.firstElementChild.focus({preventScroll:true});
    }
    if(scene.art==='exhibition'){
      const wall=group(box,'Фотостенды',true);
      wall.append(e('p','muted','У каждого сюжета один снимок на одном из двух стендов. Нажмите на снимок, чтобы изменить его или перенести на другой стенд.'));
      const previews=container(wall,'board-previews');
      for(const board of M.exhibition(scene,()=>true).panels){
        const col=container(previews,'board-column');
        col.append(e('h3','',board.name+' · '+board.cards.length));
        const surface=container(col,'board-sample');
        TownArt.pinPhotos(surface,board,p,editStory);
        col.append(btn('+ Из фотоальбома',()=>addPrint(scene,board,(entry,plot)=>{
          const card=createCard();
          card.board=board.id;card.photos=[entry.id];card.group=plot;
          card.title.en='';card.title.ru=get(p.groups,plot).name;
          card.text.en='';card.text.ru='';
          modify(()=>scene.cards.push(card));editStory(card);
        })));
      }
      displaySlots(box,scene);
    }
    function section(parent,row){
      condition(parent,'Когда показывать',row.when);
      phrase(parent,'Название истории',row.title);
      phrase(parent,'Подпись',row.text);photoPicker(parent,row);
      const compare=input(parent,'Сравнить первые два снимка',row,'compare','checkbox');
      const fields=container(parent);
      fields.hidden=!row.compare;
      compare.onchange=()=>{fields.hidden=!compare.checked;};
      const labels=row.compareLabels||['',''];
      M.comparisonLabels().forEach((fallback,i)=>{
        const name=get(M.album(p),row.photos[i])?.name||'Снимок не выбран';
        const caption=input(fields,'Подпись кнопки '+(i+1)+' · '+name,labels,i);
        caption.placeholder=fallback;
        caption.addEventListener('input',()=>{
          if(labels.some(label=>label.trim()))row.compareLabels=labels;
          else delete row.compareLabels;
        });
      });
    }
    list(box,'Карточки историй',scene.cards,createCard,(b,card)=>{
      b.parentElement.dataset.storyId=card.id;
      if(scene.art==='exhibition'){
        options(b,'Фотостенд',card.board||0,[[0,'Не размещать'],...M.boards.map(row=>[row.id,row.name])],v=>modify(()=>{
          if(+v)card.board=+v;else delete card.board;
        }));
        if(card.board){
          options(b,'Сюжет',card.group||0,[[0,'Выберите сюжет'],...availablePlots(scene,card)],v=>modify(()=>{
            if(+v)card.group=+v;else delete card.group;
          }));
          if(card.photos.length)options(b,'Снимок на стенде',M.cover(card),card.photos.map(id=>[id,get(M.album(p),id).name]),v=>modify(()=>{card.cover=v;}));
          else b.append(e('p','muted','Добавьте снимок в разделе «Фотографии» этой карточки.'));
        }
      }
      section(b,card);
      list(b,'Дополнительные разделы',card.sections,part,section,row=>row.title.ru,true);
    },cardName,false,card=>{
      if(scene.props.some(item=>item.card===card.id)||scene.markers.some(marker=>marker.cards.includes(card.id))||scene.notes?.includes(card.id))
        return 'Сначала отсоедините историю от предметов, записок и отметок карты.';
    });
    if(scene.art==='exhibition'){
      const boxNotes=group(box,'Стенд записок · '+(scene.notes?.length||0)+' из 6');
      boxNotes.append(e('p','muted','Выберите карточку для каждой записки. На листке виден английский заголовок, по нажатию открывается история. Доступность задаётся условием карточки.'));
      for(const card of scene.cards){
        const check=e('input');check.type='checkbox';check.checked=!!scene.notes?.includes(card.id);
        check.disabled=!check.checked && scene.notes?.length>=6;
        check.onchange=()=>modify(()=>{
          scene.notes=check.checked?[...(scene.notes||[]),card.id]:scene.notes.filter(id=>id!==card.id);
        });
        field(boxNotes,cardName(card),check);
      }
    }
    if(!scene.props.some(item=>item.image==='gallery-map'))return;
    list(box,'Отметки карты',scene.markers,()=>({name:'Новое место',x:50,y:50,cards:[]}),(b,marker)=>{
      input(b,'Название места',marker,'name');
      const grid=container(b);
      input(grid,'Слева на карте · %',marker,'x','number');input(grid,'Сверху на карте · %',marker,'y','number');
      b.append(e('p','muted','Выберите истории места. Игрок увидит только доступные ему карточки.'));
      for(const card of scene.cards){
        const check=e('input');check.type='checkbox';check.checked=marker.cards.includes(card.id);
        check.onchange=()=>modify(()=>{
          if(check.checked)marker.cards.push(card.id);else marker.cards=marker.cards.filter(id=>id!==card.id);
        });
        field(b,cardName(card),check);
      }
    },marker=>marker.name);
  }
  function form(root){
    if(type==='album'){albumForm(root);return;}
    const r=thing();root.append(e('small','over',type==='project'?'ПРОЕКТ':labels[type]+' / #'+r.id));
    const heading=e('h2','',r.name);heading.id='card-title';root.append(heading);
    if(type==='people' && r.placements.length>1){
      const ids=new Set(r.placements.map(a=>a.scene));
      options(root,'Посмотреть размещение в сцене',pictureId(),p.scenes.filter(s=>ids.has(s.id)).map(s=>[s.id,s.name]),v=>{placementScene=Number(v);refreshArt();});
    }
    if(pictureId()!=null){const preview=e('div','scene-preview');preview.id='layout-preview';root.append(preview);refreshArt();}
    input(root,'Название',r,'name');
    if(type==='groups'){
      const links=container(root,'bar');
      links.append(btn('Показать на графе сюжетов',()=>openStoryGraph(r.id)));
      for(const t of ['mail','quests','sms'])for(const child of p[t].filter(x=>x.group===r.id))
        links.append(btn(labels[t]+' #'+child.id+' · '+child.name,()=>select(t,child.id)));
    }
    if(type==='project'){
      input(root,'Имя героя',p,'hero');art(root,'Рисунок карты',p,'mapArt','map');
      if(p.ending){const end=group(root,'Финал прототипа');input(end,'Текст после завершения',p.ending,'text');condition(end,'Условие финала',p.ending.when);}
      return;
    }
    if(type==='codes'){
      input(root,'Цифры кода',r,'value');
      root.append(e('p','muted','Вставьте {code:'+r.id+'} для показа цифрами или {digits:'+r.id+'} для записи по-английски. Письма, реплики и журнал используют одно значение.'));
    }
    if(r.group!==undefined)ref(root,'Сюжетная группа',r,'group',p.groups);
    if(type==='addresses'){
      if(r.id!==1)ref(root,'Входная сцена',r,'entry',p.scenes);
      area(root,r.area);
    }
    if(type==='devices'){
      art(root,'Изображение уведомления',r,'image','device');visual(root,r);
      input(root,'Слой',r,'layer','number');area(root,r.area);
    }
    if(type==='scenes'){
      art(root,'Рисунок сцены',r,'art','scene');input(root,'Есть выход на карту',r,'exit','checkbox');
      list(root,'Внутренние переходы',r.doors,()=>({id:M.take(p,'doors'),name:'Перейти',area:M.area(),to:first('scenes')}),(b,d)=>{
        input(b,'Название действия',d,'name');ref(b,'Куда ведёт',d,'to',p.scenes);area(b,d.area);
        if(d.when)condition(b,'Когда доступен переход',d.when);
        b.append(btn(d.when?'Убрать условие перехода':'Добавить условие перехода',()=>modify(()=>{
          if(d.when)delete d.when;else d.when=M.empty();
        })));
      },d=>d.name);
      const ex=r.exercise;
      if(ex){
        const box=group(root,'Мини-игра · выбор предмета',true);
        input(box,'Название',ex,'name');exitMode(box,ex);
        if(ex.when)condition(box,'Когда доступен поиск',ex.when);
        if(ex.shelfSize)input(box,'Книг на полке',ex,'shelfSize','number');
        phrase(box,'Инструкция',ex.prompt);phrase(box,'Подсказка при ошибке',ex.wrong);
        list(box,'Варианты',ex.options,()=>({phrase:M.phrase(),color:'green',correct:false}),(b,o)=>{
          phrase(b,'Название предмета',o.phrase);
          if(o.reaction)phrase(b,'Реакция на выбор',o.reaction);
          if(o.recipes)list(b,'Рецепты',o.recipes,()=>({title:M.phrase(),text:M.phrase()}),(box,recipe)=>{
            phrase(box,'Название рецепта',recipe.title);phrase(box,'Отрывок',recipe.text);
          },recipe=>recipe.title.en);
          choice(b,'Цвет',o,'color',['red','green','blue'],{red:'Красный',green:'Зелёный',blue:'Синий'});
          input(b,'Правильный ответ',o,'correct','checkbox');
        },o=>o.phrase.en);
        ref(box,'Завершаемое задание',ex,'quest',p.quests.filter(q=>q.mode==='fact'));
        ref(box,'Сцена после успеха',ex,'destination',p.scenes);
        ref(box,'Кто принимает предмет',ex,'person',p.people);phrase(box,'Финальная реплика',ex.success);
        box.append(btn('Убрать мини-игру',()=>modify(()=>delete r.exercise)));
      }else root.append(btn('+ Мини-игра выбора',()=>modify(()=>{
        const result=defaults('quests');
        Object.assign(result,{name:'Выбрать предмет · результат',mode:'fact',scene:0,person:0,journal:'Предмет выбран.'});
        delete result.dialog;
        p.quests.push(result);
        r.exercise={name:'Выбрать предмет',onExit:'restart',prompt:M.phrase(),wrong:M.phrase(),success:M.phrase(),
          options:[{phrase:M.phrase(),color:'red',correct:false},{phrase:M.phrase(),color:'green',correct:true}],
          quest:result.id,destination:r.id,person:first('people')};
      })));
      exhibitionForm(root,r);
      list(root,'Предметы',r.props,()=>({image:'coffee',layer:3,when:M.empty()}),(b,item,i)=>{
        b.parentElement.dataset.prop=i;
        propForm(b,r,item);
        input(b,'Слой',item,'layer','number');condition(b,'Когда показать',item.when);
        const localNodes=p.quests.filter(q=>q.scene===r.id).flatMap(q=>q.dialog?.nodes||[]);
        if(localNodes.length)for(const [key,title] of [['during','Показывать только во время реплик'],['hideDuring','Скрывать во время реплик']]){
          const settings=group(b,title);
          for(const node of localNodes){
            const check=e('input');check.type='checkbox';check.checked=Boolean(item[key]?.includes(node.id));
            field(settings,'#'+node.id+' · '+node.phrase.en,check);
            check.onchange=()=>{
              const during=new Set(item[key]);
              if(check.checked)during.add(node.id);else during.delete(node.id);
              if(during.size)item[key]=[...during];else delete item[key];
              changed();
            };
          }
        }
      },item=>[get(M.slots,item.slot)?.name,propName(item)].filter(Boolean).join(' · '));
    }
    if(type==='people'){
      art(root,'Аватар',r,'avatar','portrait');phrase(root,'Обычная реплика',r.idle);
      list(root,'Размещения',r.placements,placement,(b,a)=>{
        ref(b,'Сцена',a,'scene',p.scenes);art(b,'Изображение',a,'image','person');visual(b,a);const grid=container(b);
        input(b,'Оставаться до выхода из сцены',a,'stayUntilExit','checkbox');
        input(b,'Только аватар в диалоге',a,'dialogOnly','checkbox');
        input(grid,'Приоритет',a,'priority','number');input(grid,'Слой',a,'layer','number');input(grid,'Масштаб',a,'scale','number');area(b,a.area);condition(b,'Условие размещения',a.when);
      },a=>get(p.scenes,a.scene)?.name+' · приоритет '+a.priority);
    }
    if(r.when && !(type==='mail'&&r.mode==='command'))condition(root,'Условие открытия',r.when);
    if(type==='quests'){
      if(r.dialogWhen)condition(root,'Когда доступен разговор',r.dialogWhen);
      choice(root,'Способ старта',r,'mode',Object.keys(modes),modes,()=>{
        if(r.mode==='spot')r.area??=M.area();
        else if(!r.person)r.person=first('people');
        if(r.mode!=='fact' && !r.scene)r.scene=first('scenes');
        if(!r.dialog&&r.mode!=='fact')r.dialog=newDialog(r.person);
      });
      input(root,'Скрытое задание',r,'hidden','checkbox');input(root,'Запись журнала',r,'journal','textarea');
      if(r.mode!=='fact'){
        const grid=container(root);ref(grid,'Сцена',r,'scene',p.scenes);
        ref(grid,'Инициатор',r,'person',p.people,r.mode==='spot'?p.hero:undefined);
        input(grid,'Приоритет',r,'priority','number');
        if(r.mode==='spot')area(root,r.area);
        const parts=group(root,'Дополнительные участники');
        for(const w of p.people){const l=e('label'),c=e('input');c.type='checkbox';c.checked=r.participants.includes(w.id);c.onchange=()=>modify(()=>{r.participants=c.checked?[...r.participants,w.id]:r.participants.filter(id=>id!==w.id);});l.append(c,w.name+' ');parts.append(l);}
        condition(root,'Условие паузы',r.pause);dialog(root,r);
      }
    }
    if(type==='sms'||type==='mail')ref(root,'Отправитель',r,'person',p.people);
    if(r.dialog)exitMode(root,r.dialog);
    if(type==='sms'){
      options(root,'Место доставки СМС',r.deliveryScene??1,[[0,'Любая сцена'],...p.scenes.map(s=>[s.id,s.name])],v=>modify(()=>{r.deliveryScene=Number(v);}));
      dialog(root,r);
    }
    if(type==='mail'){
      choice(root,'Доставка',r,'mode',['condition','command'],{condition:'По условию',command:'По команде'});
      phrase(root,'Тема письма',r.subject,{kind:'mail',id:r.id,node:1});phrase(root,'Текст письма',r.body,{kind:'mail',id:r.id,node:2});ref(root,'Задание для кнопки «Принять»',r,'target',p.quests,'Без принятия');
    }
    const bar=container(root,'bar divider');
    if(['quests','sms'].includes(type))bar.append(btn('Создать независимую копию',()=>{
      const copy=M.duplicate(p,type,r);changed();select(type,copy.id);status('Создана копия #'+copy.id+'. Реплик: '+(copy.dialog?.nodes.length||0)+'. Самоссылки обновлены, внешние цели сохранены.');}));
    if(type!=='devices' && !(['scenes','addresses'].includes(type)&&r.id===1))bar.append(btn('Удалить карточку',()=>{
      const draft=structuredClone(p);draft[type]=draft[type].filter(x=>x.id!==r.id);
      try{M.validate(draft);}catch(err){status(err.message,true);return;}
      if(confirm('Удалить «'+r.name+'» из проекта?')){p=draft;changed();select('project',0);}
    },'danger'));
  }
  function testView(){
    const root=$('test');root.replaceChildren();const frame=e('iframe');frame.title='Изолированное прохождение';
    function launch(reset){
      try{
        const draft=M.validate(M.prepare(structuredClone(p),base),base,true);
        window.townPreview={token,draft,learning:author?.preview()};
        try{sessionStorage.setItem('town.draft.'+token,JSON.stringify(draft));}catch{sessionStorage.removeItem('town.draft.'+token);}
        if(reset)sessionStorage.removeItem('town.test.'+token);
        frame.src='../game/?preview='+token+'&run='+Date.now();
      }catch(error){status(error.message,true);}
    }
    const row=container(root,'bar previewbar');row.append(btn('Начать тест заново',()=>launch(true)),btn('Обновить проект в тесте',()=>launch(false)));
    root.append(frame);launch(false);
  }
  function openDialogueEntry(key){
    tab='edit';render(true);
    const entry=[...$('form').querySelectorAll('[data-graph-source]')].find(item=>item.dataset.graphSource===key);
    if(!entry)return;
    for(let parent=entry;parent && parent!==$('form');parent=parent.parentElement){
      if(parent.tagName==='DETAILS')parent.open=true;
    }
    entry.firstElementChild.focus();
    entry.scrollIntoView({block:'center'});
  }
  function hideStoryGraph(){
    storyView=false;closeStoryGraph?.();closeStoryGraph=undefined;
    $('story-graph').replaceChildren();$('story-graph').hidden=true;
    document.querySelector('.layout').hidden=false;
    $('story-graph-open').setAttribute('aria-pressed','false');
  }
  function openStoryGraph(group=0){
    if(group)storyState={};
    storyView=true;storyGroup=group;
    closeGraph?.();closeGraph=undefined;
    document.querySelector('.layout').hidden=true;
    $('story-graph').hidden=false;
    $('story-graph-open').setAttribute('aria-pressed','true');
    render();
    window.scrollTo(0,0);
  }
  function render(fresh=false){
    if(storyView){
      const root=$('story-graph');
      closeStoryGraph?.();root.replaceChildren();
      closeStoryGraph=TownStoryGraph.mount(root,{
        project:p,stages,openCard:select,initialGroup:storyGroup,state:storyState,
        close:()=>{hideStoryGraph();render(true);$('story-graph-open').focus();}
      });
      return;
    }
    const formRoot=$('form'), graphRoot=$('graph');
    const canGraph=(type==='quests'||type==='sms')&&Boolean(thing()?.dialog);
    const open=fresh?null:[...formRoot.querySelectorAll('details')].map(d=>d.open);
    closeGraph?.();closeGraph=undefined;
    if(tab==='graph'&&!canGraph)tab='edit';
    nav();formRoot.replaceChildren();graphRoot.replaceChildren();
    if(tab!=='test')$('test').replaceChildren();
    $('test').hidden=tab!=='test';formRoot.hidden=tab!=='edit';graphRoot.hidden=tab!=='graph';
    $('graph-tab').hidden=!canGraph;
    for(const [id,mode] of [['edit-tab','edit'],['graph-tab','graph'],['preview-tab','test']]){
      $(id).classList.toggle('active',tab===mode);
      $(id).setAttribute('aria-pressed',String(tab===mode));
    }
    if(tab==='edit'){
      form(formRoot);
      if(open)formRoot.querySelectorAll('details').forEach((d,i)=>{if(i<open.length)d.open=open[i];});
    }else if(tab==='graph'){
      closeGraph=TownDialogueGraph.mount(graphRoot,{
        project:p,owner:thing(),type,state:graphState,commands,stages,openDialogueEntry,openCard:select
      });
    }else testView();
  }
  $('search').oninput=()=>nav();
  $('story-graph-open').onclick=()=>{
    if(storyView){hideStoryGraph();render(true);}
    else openStoryGraph();
  };
  $('edit-tab').onclick=()=>{tab='edit';render(true);};
  $('graph-tab').onclick=()=>{tab='graph';render(true);};
  $('preview-tab').onclick=()=>{tab='test';render(true);};
  $('save').onclick=async()=>{
    if(author?.manages())return author.save();
    const save=$('save');
    try{
      const draft=M.validate(M.prepare(structuredClone(p),base),base);
      save.disabled=true;document.querySelector('.layout').inert=true;$('story-graph').inert=true;
      if(townStandalone){
        localStorage.setItem(M.browserProjectKey,JSON.stringify(draft));
        p=draft;
      }else{
        const response=await fetch('../api/town',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data:draft})});
        if(!response.ok)throw Error(await response.text());
        const result=await response.json();p=result.data;revision=result.revision;
      }
      base=structuredClone(p);dirty=false;render();
      await author?.refresh();
      status(townStandalone?'Проект сохранён в браузере':'Проект сохранён и проверен');
    }catch(err){status(err.message,true);}finally{
      save.disabled=false;document.querySelector('.layout').inert=false;$('story-graph').inert=false;
    }
  };
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  $('export-project').onclick=()=>{
    try{
      const draft=M.validate(M.prepare(structuredClone(p),base),base);
      const url=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)+'\n'],{type:'application/json'}));
      const download=e('a');download.href=url;download.download='live-in-town.json';download.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    }catch(err){status(err.message,true);}
  };
  async function openProject(){
    if(townStandalone)p=M.readBrowserProject(localStorage,townProject,ninaCheckoutUpdate) || structuredClone(townProject);
    else{
      const response=await fetch('../api/town');
      if(!response.ok)throw Error(await response.text());
      const result=await response.json();p=result.data;revision=result.revision;
    }
    base=structuredClone(p);render(true);
    author=await AuthorStudio.mount({
      token,project:()=>p,replace(value){p=value;if(!['project','album'].includes(type)&&!thing()){type='project';selected=0;}render(true);},
      saved(){dirty=false;},published(value){base=structuredClone(value);dirty=false;},
      goto(s,selection){
        select(s.kind==='quest'?'quests':s.kind,s.id);
        if(s.kind!=='mail')openDialogueEntry(s.answer?'answer-'+s.answer:'node-'+s.node);
        const area=$('form').querySelector('[data-phrase-source="'+CSS.escape(AuthorModel.sourceId(s))+'"]');
        if(!area)return;
        if(selection?.text && area.value.startsWith(selection.text,selection.start)){
          area.focus({preventScroll:true});
          area.setSelectionRange(selection.start,selection.start+selection.text.length);
          area.scrollIntoView({block:'center'});
        }else if(s.kind==='mail')area.scrollIntoView({block:'center'});
      },
      test(){tab='test';render(true);}
    });
    for(const id of ['save','export-project','edit-tab','preview-tab','story-graph-open'])$(id).disabled=false;
    status(townStandalone?'Проект открыт · сохранение в браузере':'Проект открыт');
  }
  openProject().catch(err=>status(err.message,true));
})();
