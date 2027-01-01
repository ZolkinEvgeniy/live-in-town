(() => {
  'use strict';
  const M=TownModel,$=id=>document.getElementById(id),get=M.byId;
  const labels={project:'Обзор проекта',scenes:'Сцены',addresses:'Адреса на карте',devices:'Устройства дома',people:'Персонажи',groups:'Сюжетные группы',quests:'Задания',sms:'СМС',mail:'FreeMail',flags:'Глобальные метки',codes:'Коды посылок'};
  const modes={auto:'Автостарт задания',click:'Нажатие на персонажа',accept:'По принятию',fact:'Скрытый факт по команде',scene:'Автоматический разговор',spot:'Нажатие на область сцены'};
  const commands={finish:'Завершить задание',accept:'Принять поручение',flag:'Установить метку',deliver:'Доставить письмо'};
  const stages={new:'Не начато',active:'В процессе',paused:'На паузе',done:'Закончено',accepted:'Принято',delivered:'Доставлено',read:'Прочитано'};
  const arts=TownResources.names;
  let p,base,type='project',selected=0,dirty=false,tab='edit',uid=0,placementScene=0;
  let graphState={}, closeGraph,author,placementOrigin,localRevision;
  let storyView=false, storyGroup=0, storyState={}, closeStoryGraph;
  const historySelection=new Map();
  const token=sessionStorage.getItem('town.editor.preview') || globalThis.crypto?.randomUUID?.() || String(Date.now());
  sessionStorage.setItem('town.editor.preview',token);
  const first=t=>p[t][0]?.id||0, thing=()=>type==='project'?p:get(p[type],selected);
  const e=(tag,cls='',text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const btn=(text,click,cls='')=>{const n=e('button',cls,text);n.onclick=click;return n;};
  const status=(msg,error=false)=>{$('status').textContent=msg;$('status').classList.toggle('error',error);};
  function changed(group,label){dirty=true;status('Есть несохранённые изменения');author?.projectChanged(group,label);}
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
    let session;
    n.addEventListener('focus',()=>session=Symbol());
    n.oninput=()=>{
      obj[key]=kind==='checkbox'?n.checked:kind==='number'?n.valueAsNumber:n.value;
      changed(kind==='checkbox'?null:session,'поле «'+title+'»');
    };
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
  function ref(parent,title,obj,key,rows,zero,after){
    const n=e('input'),dl=e('datalist');dl.id='refs-'+(++uid);n.setAttribute('list',dl.id);n.type='search';
    const data=rows.map(r=>[r.id,r.name||r.phrase?.en||'']);if(zero)data.unshift([0,zero]);
    const format=r=>'#'+r[0]+' · '+r[1];
    for(const r of data){const o=e('option');o.value=format(r);dl.append(o);}
    n.placeholder='Выберите из списка';
    const original=()=>{const r=data.find(r=>r[0]===obj[key]);return r?format(r):obj[key]===0?'':String(obj[key]);};
    n.value=original();n.onfocus=()=>n.select();
    n.onchange=()=>{
      const value=n.value.trim().toLowerCase(),found=data.find(r=>format(r).toLowerCase()===value||r[1].toLowerCase()===value||String(r[0])===value.replace(/^#/,''));
      if(found){obj[key]=found[0];n.value=format(found);changed();refreshArt();after?.();}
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
  function suggestedTarget(collection,condition=false){
    if(!['quests','sms','mail'].includes(type))return first(collection);
    if(!condition && collection===type)return selected;
    const groupId=thing().group;
    const own=p[collection].find(r=>(r.group??M.ownerGroup(p,r.owner))===groupId &&
      (collection!==type || r.id!==selected));
    return own?.id??0;
  }
  function condition(parent,label,c,depth=0,sceneId){
    const box=group(parent,label,depth>0),key=Object.keys(c)[0];
    if(!depth && !box.parentElement.dataset.part){
      const field=['when','pause','dialogWhen'].find(k=>thing()?.[k]===c);
      if(field)box.parentElement.dataset.part=field;
    }
    const kinds={all:'Все условия · И',any:'Любое условие · ИЛИ',quest:'Задание',sms:'СМС',flag:'Метка',scene:'Текущая сцена'};
    const results=M.storyResults(p);
    if(results.length||key==='result')kinds.result='Результат истории';
    options(box,'Проверка',key,Object.entries(kinds),v=>modify(()=>{
      for(const k of Object.keys(c))delete c[k];
      if(v==='result')c.result=results[0].id;
      else if(v==='all'||v==='any')c[v]=[];else{
        c[v]=v==='scene'?(sceneId||thing()?.scene||first('scenes')):suggestedTarget(({quest:'quests',sms:'sms',flag:'flags'})[v],true);
        if(v==='quest'||v==='sms')c.stage='done';
      }
    }));
    if(c.all||c.any){
      const list=c.all||c.any;
      if(!list.length)box.append(e('small','muted',key==='all'?'Пустая группа И всегда выполнена.':'Пустая группа ИЛИ никогда не выполнена.'));
      list.forEach((child,i)=>{condition(box,'Условие '+(i+1),child,depth+1,sceneId);box.append(btn('Убрать условие '+(i+1),()=>modify(()=>list.splice(i,1))));});
      box.append(btn('+ Условие',()=>modify(()=>list.push({quest:suggestedTarget('quests',true),stage:'done'}))));return;
    }
    if(key==='result'){
      const items=results.map(r=>[r.id,get(p.groups,r.group).name+' · '+r.name+' (#'+r.id+')']);
      options(box,'Результат истории',c.result,items,v=>modify(()=>{c.result=Number(v);}));
      return;
    }
    ref(box,'Проверяемая карточка',c,key,p[({quest:'quests',sms:'sms',flag:'flags',scene:'scenes'})[key]]);
    if(c.stage)choice(box,'Состояние',c,'stage',key==='quest'?['new','accepted','active','paused','done']:['delivered','read','done'],stages);
  }
  const deferred=new WeakMap();
  function expandNode(node){
    const fill=deferred.get(node);
    if(fill){deferred.delete(node);fill();}
  }
  function list(parent,label,items,make,draw,summary,ordered=false,removalProblem,lazy=false){
    const box=group(parent,label+' ('+items.length+')',true);
    items.forEach((item,i)=>{
      const section=group(box,summary(item,i));
      if(lazy){
        const node=section.parentElement;
        node.dataset.graphSource='node-'+item.id;
        deferred.set(node,()=>{
          const actions=section.lastElementChild;
          draw(section,item,i);
          section.append(actions);
        });
        node.ontoggle=()=>{if(node.open && node.isConnected)expandNode(node);};
      }else draw(section,item,i);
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
  function goalFields(root,q){
    const goals=q.goals??[];
    const box=group(root,'Цели до разговора ('+goals.length+')',!!goals.length);
    box.append(e('p','muted','Разговор откроется после завершения всех целей в любом порядке. Дополнительные условия разговора сохранятся.'));
    if(q.hidden || !q.journal?.trim())box.append(e('p','muted','Чтобы игрок видел список, заполните запись журнала и снимите отметку «Скрытое задание».'));
    const targets=p.quests.filter(t=>t.group===q.group && t.id!==q.id);
    const unused=targets.filter(t=>!goals.some(g=>g.quest===t.id));
    const option=t=>[t.id,'№'+t.id+' · '+t.name+(t.mode==='fact'?' (факт)':'')];
    goals.forEach((g,i)=>{
      const row=container(box,'body'),current=get(targets,g.quest);
      const choices=current?[current,...unused].map(option):[[g.quest,'Нет цели №'+g.quest],...unused.map(option)];
      options(row,'Выполнить',g.quest,choices,value=>modify(()=>{g.quest=Number(value);}));
      input(row,'Подсказка в журнале',g,'text');
      const bar=container(row,'bar');
      if(current)bar.append(btn('Открыть №'+g.quest,()=>select('quests',g.quest)));
      if(i)bar.append(btn('↑ Выше',()=>modify(()=>{[goals[i-1],goals[i]]=[g,goals[i-1]];})));
      bar.append(btn('Убрать цель',()=>modify(()=>{
        goals.splice(i,1);
        if(!goals.length)delete q.goals;
      }),'danger'));
    });
    if(!unused.length){
      box.append(e('p','muted','Для новой цели создайте ещё одно задание или скрытый факт в этой истории.'));
      return;
    }
    const target=options(box,'Задание или факт этой истории',0,[[0,'Выберите цель'],...unused.map(option)],
      value=>{add.disabled=!Number(value);});
    const add=btn('+ Добавить цель',()=>modify(()=>{
      const t=get(unused,Number(target.value));
      (q.goals??=[]).push({quest:t.id,text:t.name});
    }),'add');
    add.disabled=true;
    box.append(add);
  }
  function effects(parent,item){
    list(parent,'Команды',item.commands,()=>({id:M.take(p,'commands'),type:'finish',target:suggestedTarget('quests')}),(b,c)=>{
      choice(b,'Действие',c,'type',Object.keys(commands),commands,()=>{c.target=suggestedTarget(M.targetType[c.type]);});
      ref(b,'Цель',c,'target',p[M.targetType[c.type]]);
    },c=>'#'+c.id+' · '+commands[c.type],true);
  }
  const node=speaker=>TownOperations.node(p,speaker);
  const newDialog=person=>TownOperations.dialog(p,person);
  function dialog(parent,r){
    const d=r.dialog;
    if(!d){parent.append(btn('Создать диалог',()=>modify(()=>r.dialog=newDialog(r.person))));return;}
    const box=group(parent,'Диалог · версия '+d.version,true);
    function checkRemoval(node,answer){
      const draft=structuredClone(p),dialog=get(draft[type],r.id).dialog;
      if(answer){
        const line=get(dialog.nodes,node.id);
        line.answers=line.answers.filter(a=>a.id!==answer.id);
      }else dialog.nodes=dialog.nodes.filter(n=>n.id!==node.id);
      if(author.removalBlocked(draft))return 'Сначала исправьте зависимости в других материалах.';
    }
    ref(box,'Начальная реплика',d,'start',d.nodes);
    if(d.alternateStart){
      condition(box,'Условие другого начала',d.alternateStart.when);
      ref(box,'Начальная реплика по условию',d.alternateStart,'node',d.nodes);
      box.append(btn('Убрать другое начало',()=>modify(()=>delete d.alternateStart)));
    }else box.append(btn('+ Другое начало по условию',()=>modify(()=>{
      d.alternateStart={when:{any:[]},node:d.nodes.find(n=>n.id!==d.start)?.id??d.start};
    })));
    list(box,'Реплики',d.nodes,()=>node(r.person),(b,n)=>{
      ref(b,'Кто говорит',n,'speaker',p.people.filter(w=>w.id===r.person || r.participants?.includes(w.id)),p.hero);
      if(n.recipe)phrase(b,'Карточка рецепта',n.recipe);
      photoPicker(b,n);
      phrase(b,'Реплика',n.phrase,{kind:type==='sms'?'sms':'quest',id:r.id,node:n.id});ref(b,'Далее без выбора',n,'to',d.nodes,'Конец разговора');effects(b,n);
      list(b,'Ответы игрока',n.answers,()=>({id:M.take(p,'answers'),phrase:M.phrase(),to:0,when:M.empty(),fallback:false,commands:[]}),(ab,a)=>{
        ab.parentElement.dataset.graphSource='answer-'+a.id;
        photoPicker(ab,a);
        phrase(ab,'Ответ',a.phrase,{kind:type==='sms'?'sms':'quest',id:r.id,node:n.id,answer:a.id});ref(ab,'Следующая реплика',a,'to',d.nodes,'Конец разговора');input(ab,'Запасной ответ',a,'fallback','checkbox');
        input(ab,'Задача для репетиции на русском (необязательно)',a,'rehearsal');
        condition(ab,'Условие видимости',a.when);effects(ab,a);
      },a=>'#'+a.id+' · '+a.phrase.en,true,a=>checkRemoval(n,a));
    },n=>'#'+n.id+' · '+n.phrase.en,true,removed=>{
      if(d.alternateStart?.node===removed.id)return 'Реплика выбрана для начала диалога по условию.';
      if(d.start===removed.id)return 'Реплика #'+removed.id+' указана в поле «Начальная реплика».';
      for(const n of d.nodes.filter(n=>n!==removed)){
        if(n.to===removed.id)return 'Реплика #'+n.id+' ссылается на #'+removed.id+' в поле «Далее без выбора».';
        const a=n.answers.find(a=>a.to===removed.id);
        if(a)return 'Ответ #'+a.id+' реплики #'+n.id+' ведёт к реплике #'+removed.id+'.';
      }
      return checkRemoval(removed);
    },true);
  }
  const art=(b,title,r,k,group)=>choice(b,title,r,k,M.art[group],arts);
  const placement=()=>({id:M.take(p,'placements'),owner:{type:'world'},scene:first('scenes'),image:'none',area:M.area(),scale:1,layer:2,priority:0,when:M.empty()});
  function defaults(t){
    const r={id:M.take(p,t),name:'Новая карточка'};
    if(t==='codes')r.value='000';
    if(t==='flags')r.owner={type:'world'};
    if(t==='scenes')Object.assign(r,{art:'table',exit:true,doors:[],props:[]});
    if(t==='addresses')Object.assign(r,{entry:first('scenes'),area:M.area(),when:M.empty()});
    if(t==='people')Object.assign(r,{idle:M.phrase(),avatar:'mia',placements:[]});
    return r;
  }
  function select(t,id,initialTab='edit',scene=0,origin){
    if(storyView)hideStoryGraph();
    placementOrigin=origin;
    type=t;selected=id;placementScene=scene;tab=initialTab;graphState={};render(true);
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
      if(t!=='devices')d.append(btn('+ Добавить',()=>{
        if(['quests','mail','sms'].includes(t)){
          const groupId=type==='groups'?selected:thing()?.group;
          return createStoryCard(t==='quests'?'quest':t,groupId,true);
        }
        const r=defaults(t);p[t].push(r);changed();select(t,r.id);
      },'add'));
      root.append(d);
    }
  }
  function pictureId(){
    const r=thing();
    if(type==='project'||type==='addresses')return 0;
    if(type==='devices')return 1;
    if(type==='scenes')return selected;
    if(type==='quests' && r.mode==='spot')return r.scene;
    if(type==='people')return r.placements.find(a=>a.scene===placementScene)?.scene ?? r.placements[0]?.scene;
    return null;
  }
  function refreshArt(){
    const host=$('layout-preview');if(host)drawScene(host,pictureId());
  }
  function drawScene(host,id,active){
    host.replaceChildren();
    const scene=get(p.scenes,id),layers=[];
    if(id===0)for(const a of p.addresses)layers.push({...a,label:a.name});
    if(scene){
      for(const a of scene.props)layers.push({...a,label:arts[a.image]});
      const {notes,panels}=M.exhibition(scene,()=>true);
      layers.push(...notes,...panels);
      for(const ex of scene.exercises??[])layers.push({area:ex.area,label:ex.name+' №'+ex.id});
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
      const outline=e('div',layer.area===active?.area?'outline exercise-selected':'outline');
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
      let session;
      back.onfocus=()=>session=Symbol();
      back.oninput=()=>{
        p.album=M.album(p).map(photo=>photo.id===entry.id?{...photo,inscription:back.value}:photo);
        changed(session,'подпись фотографии');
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
        const prop={owner:{type:'world'},image:'album-print',print:entry.id,slot:slot.id,layer:3,when:M.empty()};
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
      b.parentElement.dataset.part='card/'+card.id;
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
      boxNotes.parentElement.dataset.part='notes';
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
    if(!scene.markers.length && !scene.props.some(item=>item.image==='gallery-map'))return;
    list(box,'Отметки карты',scene.markers,()=>({name:'Новое место',x:50,y:50,cards:[]}),(b,marker,i)=>{
      b.parentElement.dataset.part='marker/'+i;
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
  function ownerName(owner){
    if(!owner)return 'Владелец не указан';
    if(owner.type==='world')return 'Общий мир';
    const title=owner.type==='groups'?'История':'Задание';
    return title+' №'+owner.id+' · '+(get(p[owner.type]??[],owner.id)?.name??'нет карточки');
  }
  function objectOwner(box,rule,label,part,allowWorld=true){
    if(part)box.parentElement.dataset.part=part;
    const selectOwner=e('select');
    function add(parent,owner){
      const option=e('option','',ownerName(owner));
      option.value=owner?JSON.stringify(owner):'';parent.append(option);
      option.selected=owner?.type===rule.owner?.type && owner?.id===rule.owner?.id;
    }
    if(!rule.owner)add(selectOwner,undefined);
    if(allowWorld || rule.owner?.type==='world')add(selectOwner,{type:'world'});
    for(const key of ['groups','quests']){
      const section=e('optgroup');section.label=labels[key];
      for(const row of p[key])add(section,{type:key,id:row.id});
      selectOwner.append(section);
    }
    if(rule.owner && rule.owner.type!=='world' && !get(p[rule.owner.type]??[],rule.owner.id))add(selectOwner,rule.owner);
    selectOwner.onchange=()=>modify(()=>{
      if(!selectOwner.value)delete rule.owner;
      else rule.owner=JSON.parse(selectOwner.value);
    });
    field(box,label,selectOwner);
    box.append(e('small','muted','Владелец определяет принадлежность. Условия в игре задаются отдельно.'));
  }
  function placementCondition(c){
    const parts=c.all??c.any;
    if(parts){
      if(!parts.length)return c.all?'Всегда':'Никогда';
      const terms=parts.map(placementCondition);
      return terms.length===1?terms[0]:'('+terms.join(c.all?' И ':' ИЛИ ')+')';
    }
    if(c.result)return 'Результат «'+(get(M.storyResults(p),c.result)?.name??c.result)+'»';
    if(c.scene)return 'В сцене «'+(get(p.scenes,c.scene)?.name??c.scene)+'»';
    if(c.flag)return 'Метка «'+(get(p.flags,c.flag)?.name??c.flag)+'»';
    return (c.quest?'Задание №'+c.quest:'СМС №'+c.sms)+' · '+(stages[c.stage]??c.stage);
  }
  function impactText(impact){
    const numbers=ids=>ids.map(id=>'№'+id).join(', ');
    const lines=[];
    for(const other of impact.competitors){
      const target='№'+other.id+' «'+(get(p.scenes,other.scene)?.name??other.scene)+'»';
      const description=other.higher?'Преимущество у правила '+target:'Это правило имеет преимущество перед '+target;
      lines.push(description+(other.affected.length?'. Могут стать недоступны встречи '+numbers(other.affected):''));
    }
    return lines.length?'Возможное совпадение условий. '+lines.join('. ')+'.':'';
  }
  function choosePlacement(card,person){
    const picker=e('dialog','placement-picker');
    const existing=person.placements.filter(rule=>rule.scene===card.scene);
    const config={reuse:existing[0]?.id,owner:'groups',period:'meeting',local:true};
    const heading=e('h2','',person.name+' · '+get(p.scenes,card.scene).name);
    heading.id='placement-title';picker.setAttribute('aria-labelledby',heading.id);picker.append(heading);
    picker.append(e('p','muted','Задание №'+card.id+' · '+card.name));
    if(existing.length)options(picker,'Размещение',config.reuse,[
      ...existing.map(rule=>[rule.id,'Использовать №'+rule.id+' · '+ownerName(rule.owner)]),
      [0,'Создать новое размещение']
    ],v=>{config.reuse=Number(v);update();});
    const fields=container(picker,'placement-fields');
    const defaults=M.planPlacement(p,card.id,person.id,{}).rule;
    const grid=container(fields);
    options(grid,'Владелец размещения',config.owner,[
      ['groups','История · '+get(p.groups,card.group).name],['quests','Задание · '+card.name],['world','Общий мир']
    ],v=>{config.owner=v;update();});
    options(grid,'Период появления',config.period,[
      ['meeting','По условиям старта задания'],['until','До завершения задания'],
      ['after','После другого задания и до завершения этого'],['always','Всегда']
    ],v=>{config.period=v;update();});
    const after=options(fields,'После завершения',0,[[0,'Выберите задание'],...p.quests.filter(q=>q.id!==card.id).map(q=>[q.id,'№'+q.id+' · '+q.name])],
      v=>{config.after=Number(v);update();});
    const view=container(fields);
    options(view,'Изображение',defaults.image,M.art.person.map(key=>[key,arts[key]??key]),v=>{config.image=v;update();});
    const priority=e('input');priority.type='number';priority.step='any';priority.value=defaults.priority;
    priority.oninput=()=>{config.priority=priority.valueAsNumber;update();};
    field(view,'Приоритет размещения',priority);
    for(const [key,label,value] of [['local','Только при посещении этой сцены',true],['dialogOnly','Только аватар в диалоге',!!defaults.dialogOnly]]){
      const check=e('input');check.type='checkbox';check.checked=value;
      check.onchange=()=>{config[key]=check.checked;update();};
      const line=e('label','placement-check');line.append(check,label);fields.append(line);
    }
    const summary=container(picker,'placement-summary');
    summary.setAttribute('aria-live','polite');
    const actions=container(picker,'bar');
    const apply=btn('',()=>{
      const id=M.addPlacement(p,card.id,person.id,config);
      picker.close();
      if(config.reuse)status('Размещение №'+id+' уже доступно для этой встречи. Условия и приоритеты сохранены.');
      else{
        changed();render();
        status('Добавлено размещение №'+id+' · '+person.name+'. Проверьте положение и область нажатия.');
      }
      $('form').querySelector('[data-rule="'+id+'"]')?.focus();
    },'primary');
    actions.append(btn('Отмена',()=>picker.close()),apply);
    function update(){
      fields.hidden=!!config.reuse;
      after.parentElement.hidden=config.period!=='after';
      summary.replaceChildren();
      apply.disabled=false;apply.textContent=config.reuse?'Использовать существующее':'Создать размещение';
      try{
        const {rule,impact,reuse}=M.planPlacement(p,card.id,person.id,config);
        summary.append(e('strong','',ownerName(rule.owner)),e('p','',placementCondition(rule.when)));
        if(reuse)summary.append(e('p','muted','Встреча уже использует присутствие персонажа в этой сцене. Все применимые правила продолжают действовать. Копия не создаётся.'));
        else if(config.period==='meeting')summary.append(e('p','muted','Условие создаётся один раз. После изменения условий старта проверьте его снова.'));
        const others=impact.meetings.filter(id=>id!==card.id);
        if(others.length)summary.append(e('p','','Другие встречи в этой сцене · '+others.map(id=>'№'+id).join(', ')));
        const risk=impactText(impact);
        if(risk)summary.append(e('p','danger',risk));
      }catch(error){apply.disabled=true;summary.append(e('p','danger',error.message));}
    }
    update();picker.onclose=()=>picker.remove();document.body.append(picker);picker.showModal();
  }
  function openPlacement(rule){
    const origin={type,id:selected,name:thing().name};
    select('people',rule.person,'edit',rule.scene,origin);
    const section=$('form').querySelector('[data-placement="'+rule.id+'"]');
    section.open=true;
    section.querySelector('summary').focus();
    section.scrollIntoView({block:'start'});
  }
  function placementBackLink(box){
    const origin=placementOrigin;
    if(!origin || !get(p[origin.type],origin.id))return;
    box.prepend(btn('Вернуться · '+origin.name+' #'+origin.id,()=>select(origin.type,origin.id)));
  }
  function placementUsage(box,rule,place){
    const usage=container(box,'placement-usage');
    const show=row=>{
      usage.replaceChildren();
      if(!row)return;
      function links(title,refs){
        if(!refs.length)return;
        const bar=container(usage,'bar');
        bar.append(e('strong','',title));
        for(const ref of refs){
          const card=get(p[ref.type],ref.id);
          const label=ref.type==='quests'?'Задание':labels[ref.type];
          const link=btn(label+' #'+ref.id,()=>select(ref.type,ref.id));
          link.disabled=!card;
          link.title=[card?.name,get(p.groups,card?.group)?.name,...(ref.paths??[])].filter(Boolean).join(' · ');
          bar.append(link);
        }
      }
      links('Условие проверяет',row.links);
      links('Встречи в этой сцене',row.meetings.map(id=>({type:'quests',id})));
      if(row.meetings.length>1)usage.append(e('small','muted','Это общее правило. Изменение может затронуть несколько разговоров.'));
      const risk=impactText(M.placementImpact(p,row.person,place));
      if(risk)usage.append(e('p','danger',risk));
    };
    show(rule);
    box.addEventListener('change',event=>{
      if(!['search','number'].includes(event.target.type))return;
      show(M.placementRelations(p).find(r=>r.id===rule.id));
    });
  }
  function cardPlacements(root,card){
    const host=container(root,'card-placements');
    function update(){
      host.replaceChildren();
      const required=type==='quests'?M.meetingPeople(card):[];
      const owned=rule=>type==='quests' && rule.owner?.type==='quests' && rule.owner.id===card.id;
      const rules=M.placementRelations(p).filter(rule=>owned(rule) || type==='quests' && rule.meetings.includes(card.id)
        || rule.links.some(link=>link.type===type && link.id===card.id));
      if(!rules.length && !required.length)return;
      const box=group(host,'Появление персонажей',true);
      for(const id of required){
        const person=get(p.people,id);
        if(!person)continue;
        const found=rules.some(rule=>rule.person===id && rule.meetings.includes(card.id));
        const controls=container(box,'bar');
        if(!found)controls.append(e('span','danger',person.name+' · нет размещения в сцене встречи'));
        const action=btn((found?'Выбрать или создать · ':'Создать размещение · ')+person.name,()=>choosePlacement(card,person));
        action.disabled=!get(p.scenes,card.scene)||!get(p.groups,card.group);
        controls.append(action);
      }
      for(const rule of rules){
        const row=container(box,'bar');
        const meeting=type==='quests' && rule.meetings.includes(card.id);
        const checked=rule.links.some(link=>link.type===type && link.id===card.id);
        const title=get(p.people,rule.person).name+' · '+(get(p.scenes,rule.scene)?.name??'#'+rule.scene);
        const button=btn(title+' · приоритет '+rule.priority+' · #'+rule.id,()=>openPlacement(rule));
        button.dataset.rule=rule.id;row.append(button);
        const notes=[ownerName(rule.owner)];
        if(owned(rule) && !meeting)notes.push('Владелец этого правила встречу здесь не требует');
        if(meeting)notes.push('Участник встречи');
        if(checked)notes.push(type==='sms'?'Зависит от СМС':'Зависит от задания');
        if(rule.meetings.length>1)notes.push('Встреч в сцене · '+rule.meetings.length);
        row.append(e('small','muted',notes.join(' · ')));
      }
      if(rules.length)box.append(e('small','muted','Нажмите на имя, чтобы изменить общее правило в карточке персонажа.'));
    }
    update();
    return update;
  }
  function openStoryObject(obj,path=''){
    if(obj.placement)return openPlacement(obj.placement);
    select(obj.type,obj.id);
    if(/^(node|answer)-\d+$/.test(obj.part))return openDialogueEntry(obj.part);
    const entry=path.match(/answers#(\d+)/)??path.match(/nodes#(\d+)/);
    if(entry)return openDialogueEntry((entry[0].startsWith('answers')?'answer-':'node-')+entry[1]);
    const marker=path.match(/^markers\[(\d+)\]/);
    const part=obj.part || (marker?'marker/'+marker[1]:path.split(/[.\[]/)[0]);
    if(!part)return;
    const section=[...$('form').querySelectorAll('[data-part]')].find(d=>d.dataset.part===part);
    if(!section)return;
    for(let d=section;d;d=d.parentElement.closest('details'))d.open=true;
    section.querySelector('summary').focus();
    section.scrollIntoView({block:'start'});
  }
  const groupName=id=>id?get(p.groups,id)?.name??'История №'+id:'Общий мир';
  const objectName=obj=>obj.name+(obj.image?' · '+(arts[obj.image]??obj.image):'');
  const targetNames={...labels,results:'Результат',nodes:'Реплика',cards:'Карточка выставки'};
  function showLinks(box,links){
    for(const {from,to,path} of links){
      const row=container(box,'bar');
      row.append(btn(objectName(from),()=>openStoryObject(from,path)));
      row.append(e('small','muted',groupName(from.group)+' · '+path+' → '+groupName(to.group)+' · '+
        targetNames[to.type]+' №'+to.id+(to.name?' · '+to.name:'')));
    }
  }
  function showLost(box,entries){
    for(const groupId of new Set(entries.map(l=>l.group))){
      const affected=entries.filter(l=>l.group===groupId);
      const row=container(group(box,groupName(groupId)+' ('+affected.length+')'),'bar');
      for(const entry of affected)row.append(btn(entry.kind+' №'+entry.number+' · '+entry.title,()=>openStoryObject(entry)));
    }
  }
  function sourcePicker(item,result,id){
    const sources=p.quests.filter(q=>q.group===id);
    const choices=sources.map(q=>[q.id,(q.mode==='fact'?'Факт':'Задание')+' №'+q.id+' · '+q.name]);
    if(!sources.some(q=>q.id===result.source))choices.unshift([result.source,'Источник №'+result.source+' вне истории']);
    const picker=options(item,'Источник результата',result.source,choices,value=>{
      const source=Number(value);
      pending.replaceChildren();
      if(source===result.source)return;
      picker.value=result.source;
      const request={id:result.id,group:id,from:result.source,to:source};
      let plan;
      try{plan=TownOperations.prepare(p,[request],author.version());}
      catch(error){pending.append(e('strong','',error.message));return;}
      const {lost,changes:[{users}]}=plan;
      if(lost.length){
        pending.append(e('strong','','Замена на №'+source+' закрывает шаги по графу ('+lost.length+'). Источник оставлен прежним.'));
        return showLost(pending,lost);
      }
      const affected=[...new Set(users.map(l=>groupName(l.from.group)))].join(', ');
      pending.append(e('strong','','Сменить источник с №'+result.source+' на №'+source+' · '+get(sources,source).name+'?'),
        e('p','muted','Доступные шаги сохраняются. Условие будет проверяться по текущему прогрессу. Ссылок '+users.length+'. '+affected));
      const apply=btn('Заменить источник',async()=>{
        apply.disabled=true;
        try{await author.commitOperation(plan,()=>apply.isConnected);}
        catch(error){pending.replaceChildren(e('strong','',error.message));}
      },'primary');
      container(pending,'bar').append(apply,btn('Отмена',()=>pending.replaceChildren()));
    });
    const pending=container(item,'operation-preview');
    pending.setAttribute('aria-live','polite');
  }
  function graphChecks(root,analysis){
    try{M.validate(structuredClone(p),undefined,true);}catch(error){
      root.append(e('p','danger','Проверка сюжетов недоступна. '+error.message));
      return;
    }
    const issues=TownStoryCheck.inspect(p,analysis);
    if(!issues.length){
      root.append(e('p','muted','Проверка сюжетов не выявила тупиков и циклов без выхода.'));
      return;
    }
    for(const [level,title] of [['critical','Критические ошибки'],['warning','Проверить вручную']]){
      const rows=issues.filter(i=>i.level===level);
      if(!rows.length)continue;
      const box=group(root,title+' ('+rows.length+')',level==='critical');
      for(const issue of rows){
        const row=container(box,'story-check');
        const text=container(row,'');
        text.append(e('small','muted',groupName(issue.group)),e('div',level==='critical'?'danger':'',issue.message));
        const [part,id]=issue.part.split(/[-/]/);
        const name={node:'реплику',answer:'ответ',exercise:'мини-игру'}[part];
        row.append(btn(name?'Открыть '+name+' №'+id:'Открыть карточку №'+issue.id,()=>openStoryObject(issue)));
      }
    }
  }
  function graphSources(root,analysis){
    graphChecks(root,analysis);
    const results=M.storyResults(p);
    if(!results.length)return;
    const state=storyState,box=group(root,'Источники результатов',!!state.sourcesOpen);
    box.parentElement.ontoggle=()=>{state.sourcesOpen=box.parentElement.open;};
    const row=container(box),initial=get(results,state.result)??results.find(r=>r.group===storyGroup)??results[0];
    options(row,'Результат истории',initial.id,results.map(r=>[r.id,groupName(r.group)+' · '+r.name+' (#'+r.id+')']),draw);
    const editor=container(row,''),links=container(box,'');
    function draw(id){
      const result=get(results,Number(id));
      state.result=result.id;
      editor.replaceChildren();links.replaceChildren();
      sourcePicker(editor,result,result.group);
      showLinks(links,TownStoryLinks.analyze(p).consumers(result.id));
    }
    draw(initial.id);
  }
  function storyDependencies(root,id){
    const story=get(p.groups,id),index=TownStoryLinks.analyze(p);
    const {owned,incoming,outgoing,tests,indirect,lost}=index.impact(id);
    const results=story.results??[],sources=p.quests.filter(q=>q.group===id);
    const box=group(root,'Результаты истории ('+results.length+')',true);
    box.append(e('small','muted','Результат выполнен, когда завершено выбранное задание или установлен факт. Ссылки используют постоянный номер результата.'));
    for(const result of results){
      const users=index.consumers(result.id);
      const item=group(box,'№'+result.id+' · '+result.name+' · ссылок '+users.length);
      item.parentElement.dataset.result=result.id;
      item.parentElement.dataset.part='result/'+result.id;
      input(item,'Название результата',result,'name').onchange=()=>{
        item.parentElement.querySelector('summary').textContent='№'+result.id+' · '+result.name+' · ссылок '+users.length;
      };
      sourcePicker(item,result,id);
      if(users.length){
        item.append(e('small','muted','Для удаления сначала замените все ссылки на результат.'));
        showLinks(item,users);
      }else item.append(btn('Удалить результат',()=>modify(()=>results.splice(results.indexOf(result),1)),'danger'));
    }
    const add=btn('+ Результат истории',()=>{
      const result={id:M.take(p,'results'),name:'Новый результат',source:sources[0].id};
      modify(()=>{(story.results??=[]).push(result);});
      const section=$('form').querySelector('[data-result="'+result.id+'"]');
      section.open=true;section.querySelector('input').select();
    });
    add.disabled=!sources.length;box.append(add);
    if(!sources.length)box.append(e('small','muted','Сначала добавьте задание или факт в эту историю.'));
    const other=owned.filter(o=>!o.placement);
    const list=group(root,'Объекты истории и предыстории ('+other.length+')');
    for(const obj of other){
      container(list,'bar').append(btn(objectName(obj),()=>openStoryObject(obj)),e('small','muted',ownerName(obj.owner)));
    }
    const report=group(root,'Связи и последствия удаления или отключения');
    report.append(e('p','muted','Пробный расчёт без карточек и правил этой истории. При удалении нужно разобрать входящие ссылки. При отключении часть шагов может потерять доступ. Проект не изменяется.'));
    for(const [title,links] of [['Входящие ссылки',incoming],['Исходящие ссылки',outgoing]]){
      const section=group(report,title+' ('+links.length+')');
      showLinks(section,links);
    }
    if(indirect.length){
      const paths=group(report,'Косвенные связи ('+indirect.length+')');
      paths.append(e('small','muted','Один кратчайший путь от этой истории к каждой следующей. При наличии другого пути шаг может остаться доступным.'));
      for(const path of indirect)paths.append(btn(path.map(groupName).join(' → '),()=>select('groups',path.at(-1))));
    }
    const presets=new Set(tests.map(l=>l.from));
    const histories=group(report,'Затронутые предыстории ('+presets.size+')');
    for(const preset of presets){
      const refs=tests.filter(l=>l.from===preset);
      showLinks(group(histories,preset.name+' ('+refs.length+')'),refs);
    }
    const steps=group(report,'Потеряют доступ по графу ('+lost.length+')',true);
    steps.append(e('small','muted','Включая косвенные последствия. Граф проверяет открытие шагов, отдельные ветки диалогов нужно пройти в тесте.'));
    showLost(steps,lost);
  }
  function createStoryCard(kind,groupId,chooseGroup=false){
    if(!p.groups.length)return status('Сначала создайте сюжетную группу.',true);
    if(!author)return status('Дождитесь загрузки редактора.',true);
    TownStoryCards.create(p,kind,groupId,chooseGroup,{e,btn,field,options,container,author});
  }
  function editHistory(groupId,existing){
    TownStoryCards.editHistory(p,groupId,existing,{e,btn,field,container,group,save:next=>modify(()=>{
      if(existing)p.testHistories[p.testHistories.indexOf(existing)]=next;
      else (p.testHistories??=[]).push(next);
      historySelection.set(groupId,next.id);
    })});
  }
  function launchStep(preset,key){
    try{
      const draft=M.validate(M.prepare(structuredClone(p),base),base,true);
      const test=TownEngine.createSceneTest(M.playable(draft),1,null,preset && TownOperations.history(p,preset));
      const [type,rawId]=key.split('/'),id=Number(rawId);
      const screen=test.storyView(type,id);
      if(!screen)throw Error('Шаг недоступен. Проверьте условия и предысторию.');
      tab='test';render(true,{world:test.s,screen});
    }catch(error){status(error.message,true);}
  }
  function storyForm(root,id){
    author?.editions.card(root,id);
    const {cards,world,placements}=M.storyScope(p,id);
    const name=(type,id)=>get(p[type],id)?.name??('#'+id);
    container(root,'bar').append(btn('Показать на графе сюжетов',()=>openStoryGraph(id)),
      btn('Скопировать историю',()=>author.storyAction(id,'copy')),
      btn('Удалить историю',()=>author.storyAction(id,'remove'),'danger'));
    TownStoryCards.mount(root,cards,{e,btn,group,container,open:select,create:kind=>createStoryCard(kind,id)});
    TownStoryCards.testPanel(root,p,id,{e,btn,group,options,container,selection:historySelection,
      edit:preset=>editHistory(id,preset),launch:launchStep});
    storyDependencies(root,id);
    if(world.people.length || world.scenes.length){
      const shared=group(root,'Общий мир',true);
      shared.append(e('p','muted','Персонажи и места действия из карточек. Изменения здесь видны всем историям.'));
      for(const type of ['people','scenes']){
        if(!world[type].length)continue;
        const row=container(shared,'bar');
        row.append(e('strong','',labels[type]));
        for(const target of world[type]){
          const link=btn(name(type,target),()=>select(type,target));
          link.disabled=!get(p[type],target);
          row.append(link);
        }
      }
    }
    if(!placements.length)return;
    const rules=group(root,'Появление персонажей ('+placements.length+')',true);
    rules.append(e('p','muted','Здесь видны собственные размещения истории и правила, которые проверяют её задания или СМС.'));
    for(const place of placements){
      const row=container(rules,'bar');
      const title=name('people',place.person)+' · '+name('scenes',place.scene)+' · приоритет '+place.priority+' · #'+place.id;
      row.append(btn(title,()=>openPlacement(place)));
      row.append(e('small','muted',ownerName(place.owner)));
      for(const ref of place.links){
        const card=get(p[ref.type],ref.id);
        const source=card && card.group!==id?' · '+name('groups',card.group):'';
        const link=btn((ref.type==='quests'?'Задание':'СМС')+' #'+ref.id+source,()=>select(ref.type,ref.id));
        link.disabled=!card;
        row.append(link);
      }
    }
  }
  function exerciseFields(box,collection,r,ex,inScene){
    const games=r.exercises,index=games.indexOf(ex);
    objectOwner(box,ex,'Владелец мини-игры','exercise/'+ex.id,false);
    const name=input(box,'Название',ex,'name');exitMode(box,ex);
    area(box,ex.area);
    const conflicts=e('p','muted');
    const updateConflicts=()=>{
      const hits=games.filter(o=>o!==ex && M.overlaps(ex.area,o.area));
      conflicts.textContent=hits.length?'Пересечение с '+hits.map(o=>'№'+o.id+' · '+o.name).join(', ')+
        '. В общей точке игрок увидит список.':'';
    };
    collection.addEventListener('input',updateConflicts);updateConflicts();box.append(conflicts);
    for(const [key,title] of [['visibleWhen','Условие появления'],['when','Условие запуска']]){
      if(ex[key])condition(box,title,ex[key],0,r.id);
      box.append(btn((ex[key]?'Убрать · ':'+ ')+title,()=>modify(()=>{
        if(ex[key])delete ex[key];else ex[key]=M.empty();
      })));
    }
    box.append(e('p','muted','Без отдельного условия появления игра видна только при доступном запуске.'));
    const books=ex.presentation==='books';
    options(box,'Оформление выбора',books?'books':'items',[['items','Предметы'],['books','Книги']],
      value=>modify(()=>{ex.presentation=value;}));
    if(ex.shelfSize!==undefined){
      const size=input(box,books?'Книг на полке':'Предметов на странице',ex,'shelfSize','number');
      size.min=1;size.step=1;
    }
    box.append(btn(ex.shelfSize!==undefined?'Показать все сразу':books?'+ Разделить на полки':'+ Разделить на страницы',()=>modify(()=>{
      if(ex.shelfSize!==undefined)delete ex.shelfSize;
      else ex.shelfSize=Math.min(3,Math.max(1,ex.options.length-1));
    })));
    phrase(box,'Инструкция',ex.prompt);phrase(box,'Подсказка при ошибке',ex.wrong);
    list(box,'Варианты',ex.options,()=>({id:M.take(p,'exerciseOptions'),phrase:M.phrase(),color:'green',correct:false}),(b,o)=>{
      phrase(b,'Название предмета',o.phrase);
      if(o.reaction)phrase(b,'Реакция на выбор',o.reaction);
      b.append(btn(o.reaction?'Убрать реакцию':'+ Реакция на выбор',()=>modify(()=>{
        if(o.reaction)delete o.reaction;else o.reaction=M.phrase();
      })));
      const detail=()=>({title:M.phrase(),text:M.phrase()});
      if(o.recipes?.length)list(b,'Подробности предмета',o.recipes,detail,(box,recipe)=>{
        phrase(box,'Заголовок',recipe.title);phrase(box,'Описание',recipe.text);
      },recipe=>recipe.title.en,true);
      else b.append(btn('+ Подробности предмета',()=>modify(()=>{o.recipes=[detail()];})));
      choice(b,'Цвет',o,'color',['red','green','blue'],{red:'Красный',green:'Зелёный',blue:'Синий'});
      input(b,'Правильный ответ',o,'correct','checkbox');
    },o=>'№'+o.id+' · '+o.phrase.en,true);
    const owner=M.exerciseGroup(p,ex);
    const facts=p.quests.filter(q=>q.mode==='fact' && q.group===owner);
    ref(box,'Завершаемый факт',ex,'quest',facts,null,()=>render());
    if(!M.exerciseFact(p,ex))box.append(e('p','error',!owner?'Выберите историю или задание для мини-игры.':
      facts.length?'Выберите факт победы из истории №'+owner+'.':
        'В истории №'+owner+' пока нет фактов. Добавьте скрытый факт в её карточке.'));
    const shared=p.scenes.flatMap(s=>s.exercises??[]).filter(o=>o!==ex && o.quest===ex.quest);
    if(shared.length)box.append(e('p','error','Общий факт с '+shared.map(o=>'№'+o.id+' · '+o.name).join(', ')+
      '. Победа в любой из этих игр закроет все игры с этим фактом.'));
    ref(box,'Сцена после успеха',ex,'destination',p.scenes,null,()=>render());
    if(books)box.append(e('p','muted','После выбора книги финальную реплику произносит главный герой.'));
    ref(box,'Кто принимает предмет',ex,'person',p.people);
    phrase(box,'Финальная реплика',ex.success);
    if(inScene && index>0)box.append(btn('↑ Выше',()=>modify(()=>{[games[index-1],games[index]]=[ex,games[index-1]];})));
    box.append(btn('Убрать мини-игру',()=>{
      const draft=structuredClone(p);
      get(draft.scenes,r.id).exercises.splice(index,1);
      if(author.removalBlocked(draft))return;
      modify(()=>games.splice(index,1));
      status('Мини-игра убрана. Факт №'+ex.quest+' остался в проекте.');
    },'danger'));
    return name;
  }
  function exerciseCards(root,context){
    TownExerciseCards.mount(root,p,context,{
      e,btn,container,field,options,group,ownerName,conditionName:placementCondition,showLinks,status,
      version:()=>author.version(),open:openStoryObject,fields:exerciseFields,preview:drawScene,
      commit(plan){
        p=TownOperations.commitExercise(p,plan,author.version());
        changed();
        openStoryObject({type,id:selected,part:'exercise/'+plan.ex.id});
        status('Создана мини-игра №'+plan.ex.id+' · факт №'+plan.fact.id+'. Проверьте тексты и варианты ответа.');
      }
    });
  }
  function form(root){
    if(type==='album'){albumForm(root);return;}
    const r=thing();root.append(e('small','over',type==='project'?'ПРОЕКТ':labels[type]+' / #'+r.id));
    const heading=e('h2','',r.name);heading.id='card-title';root.append(heading);
    if(r.group && get(p.groups,r.group))root.append(btn('К истории · '+groupName(r.group),()=>select('groups',r.group)));
    if(type==='people' && r.placements.length>1){
      const ids=new Set(r.placements.map(a=>a.scene));
      options(root,'Посмотреть размещение в сцене',pictureId(),p.scenes.filter(s=>ids.has(s.id)).map(s=>[s.id,s.name]),v=>{placementScene=Number(v);refreshArt();});
    }
    if(pictureId()!=null){const preview=e('div','scene-preview');preview.id='layout-preview';root.append(preview);refreshArt();}
    input(root,'Название',r,'name');
    if(type==='groups')storyForm(root,r.id);
    if(type==='flags')objectOwner(root,r,'Владелец метки');
    if(type==='project'){
      input(root,'Имя героя',p,'hero');art(root,'Рисунок карты',p,'mapArt','map');
      const histories=group(root,'Тестовые предыстории ('+(p.testHistories?.length??0)+')');
      for(const preset of p.testHistories??[]){
        const box=group(histories,preset.name);
        objectOwner(box,preset,'Владелец предыстории','history/'+preset.id);
        box.append(btn('Изменить предысторию',()=>editHistory(M.ownerGroup(p,preset.owner),preset)));
        box.append(e('small','muted','Используется только при тестировании. ID '+preset.id));
      }
      if(p.ending){const end=group(root,'Финал прототипа');end.parentElement.dataset.part='ending';input(end,'Текст после завершения',p.ending,'text');condition(end,'Условие финала',p.ending.when);}
      return;
    }
    if(type==='codes'){
      input(root,'Цифры кода',r,'value');
      root.append(e('p','muted','Вставьте {code:'+r.id+'} для показа цифрами или {digits:'+r.id+'} для записи по-английски. Письма, реплики и журнал используют одно значение.'));
    }
    if(r.group!==undefined)ref(root,'Сюжетная группа',r,'group',p.groups,undefined,()=>render());
    if(type==='addresses'){
      if(r.id!==1)ref(root,'Входная сцена',r,'entry',p.scenes);
      area(root,r.area);
    }
    if(type==='devices'){
      if(r.kind==='notebook')root.append(e('p','muted','Открывает «Мой словарь». На компьютере видны те же слова и отметки.'));
      else{art(root,'Изображение уведомления',r,'image','device');visual(root,r);}
      input(root,'Слой',r,'layer','number');area(root,r.area);
    }
    if(type==='scenes'){
      art(root,'Рисунок сцены',r,'art','scene');input(root,'Есть выход на карту',r,'exit','checkbox');
      list(root,'Внутренние переходы',r.doors,()=>({id:M.take(p,'doors'),owner:{type:'world'},name:'Перейти',area:M.area(),to:first('scenes')}),(b,d)=>{
        objectOwner(b,d,'Владелец перехода','door/'+d.id);
        input(b,'Название действия',d,'name');ref(b,'Куда ведёт',d,'to',p.scenes);area(b,d.area);
        if(d.when)condition(b,'Когда доступен переход',d.when);
        b.append(btn(d.when?'Убрать условие перехода':'Добавить условие перехода',()=>modify(()=>{
          if(d.when)delete d.when;else d.when=M.empty();
        })));
      },d=>d.name);
      exerciseCards(root,{scene:r});
      exhibitionForm(root,r);
      list(root,'Предметы',r.props,()=>({owner:{type:'world'},image:'coffee',layer:3,when:M.empty()}),(b,item,i)=>{
        objectOwner(b,item,'Владелец предмета','prop/'+i);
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
      root.append(e('p','muted','Базовое место необязательно. Без размещений персонаж не появляется в сценах. Для появления только по сюжету задайте условие.'));
      const tie=e('p','muted');
      root.append(tie);
      function showTies(){
        const priorities=new Set(r.placements.map(rule=>rule.priority));
        tie.hidden=priorities.size===r.placements.length;
        tie.textContent='Есть размещения с одинаковым приоритетом. Если одновременно подходят несколько правил с наивысшим приоритетом, выбирается меньшее по ID.';
      }
      showTies();
      const rules=new Map(M.placementRelations(p).map(rule=>[rule.id,rule]));
      const title=a=>(get(p.scenes,a.scene)?.name??'#'+a.scene)+' · приоритет '+a.priority+' · #'+a.id;
      list(root,'Размещения',r.placements,placement,(b,a)=>{
        b.parentElement.dataset.placement=a.id;
        placementBackLink(b);
        objectOwner(b,a,'Владелец размещения');
        placementUsage(b,rules.get(a.id),a);
        const updateTitle=()=>{b.parentElement.querySelector('summary').textContent=title(a);};
        ref(b,'Сцена',a,'scene',p.scenes,undefined,()=>{placementScene=a.scene;render();});
        art(b,'Изображение',a,'image','person');visual(b,a);const grid=container(b);
        input(b,'Оставаться до выхода из сцены',a,'stayUntilExit','checkbox');
        input(b,'Только аватар в диалоге',a,'dialogOnly','checkbox');
        input(grid,'Приоритет',a,'priority','number').addEventListener('input',()=>{showTies();updateTitle();});
        input(grid,'Слой',a,'layer','number');input(grid,'Масштаб',a,'scale','number');area(b,a.area);condition(b,'Условие размещения',a.when);
      },title,false,a=>{
        const {meetings}=M.placementImpact(p,r.id,a);
        if(!meetings.length)return;
        const last=!r.placements.some(other=>other!==a && other.scene===a.scene);
        const effect=last?'Это последнее размещение для встреч':'Проверьте оставшиеся условия для встреч';
        if(!confirm(effect+' '+meetings.map(id=>'№'+id).join(', ')+'. Убрать размещение №'+a.id+'?'))return 'Размещение оставлено без изменений.';
      });
    }
    if(type==='quests')exerciseCards(root,{task:r});
    const updatePlacements=(type==='quests'||type==='sms')?cardPlacements(root,r):undefined;
    if(r.when && r.mode!=='fact' && !(type==='mail'&&r.mode==='command')){
      if(r.when.any?.length===0)root.append(e('p','muted','Условие открытия выключено. Добавьте проверку в группу ИЛИ или выберите пустую группу И для доступа с начала игры.'));
      condition(root,'Условие открытия',r.when);
    }
    if(type==='quests'){
      if(r.mode!=='fact'){
        goalFields(root,r);
        if(r.dialogWhen)condition(root,'Когда доступен разговор',r.dialogWhen);
        root.append(btn(r.dialogWhen?'Убрать условие разговора':'+ Условие разговора',()=>modify(()=>{
          if(r.dialogWhen)delete r.dialogWhen;else r.dialogWhen=M.empty();
        })));
      }
      if(r.goals?.length)root.append(e('p','muted','Чтобы превратить задание в скрытый факт, сначала уберите его цели.'));
      choice(root,'Способ старта',r,'mode',Object.keys(modes).filter(k=>k!=='fact'||!r.goals?.length),modes,()=>{
        if(r.mode==='spot')r.area??=M.area();
        else if(!r.person)r.person=first('people');
        if(r.mode!=='fact' && !r.scene)r.scene=first('scenes');
        if(!r.dialog&&r.mode!=='fact')r.dialog=newDialog(r.person);
      });
      input(root,'Скрытое задание',r,'hidden','checkbox');input(root,'Запись журнала',r,'journal','textarea');
      if(r.mode!=='fact'){
        const grid=container(root);ref(grid,'Сцена',r,'scene',p.scenes,undefined,updatePlacements);
        ref(grid,'Инициатор',r,'person',p.people,r.mode==='spot'?p.hero:undefined,updatePlacements);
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
    if(!['devices','groups'].includes(type) && !(['scenes','addresses'].includes(type)&&r.id===1))bar.append(btn('Удалить карточку',()=>{
      if(type==='quests'){
        const blockers=TownStoryLinks.exercises(p,r).filter(row=>row.blocks);
        if(blockers.length){
          const {scene,part}=blockers[0];
          openStoryObject({type:'scenes',id:scene.id,part});
          status('Карточка №'+r.id+' нужна мини-играм ('+blockers.length+'). Проверьте владельца, условия и факт победы.',true);
          return;
        }
      }
      const draft=structuredClone(p);draft[type]=draft[type].filter(x=>x.id!==r.id);
      try{
        M.validate(draft,undefined,true);
        if(author.removalBlocked(draft))return;
      }catch(err){status(err.message,true);return;}
      if(confirm('Удалить «'+r.name+'» из проекта?')){p=draft;changed();select('project',0);}
    },'danger'));
  }
  function testView(seed){
    const testToken=seed?token+'.story.'+selected:token;
    const root=$('test');root.replaceChildren();const frame=e('iframe');frame.title='Изолированное прохождение';
    function launch(reset){
      try{
        const draft=M.validate(M.prepare(structuredClone(p),base),base,true);
        window.townPreview={token:testToken,draft,learning:author?.preview()};
        try{sessionStorage.setItem('town.draft.'+testToken,JSON.stringify(draft));}catch{sessionStorage.removeItem('town.draft.'+testToken);}
        if(reset && seed)sessionStorage.setItem('town.test.'+testToken,JSON.stringify(seed));
        else if(reset)sessionStorage.removeItem('town.test.'+testToken);
        frame.src='../game/?preview='+testToken+'&run='+Date.now();
      }catch(error){status(error.message,true);}
    }
    const row=container(root,'bar previewbar');row.append(btn(seed?'Повторить с шага':'Начать тест заново',()=>launch(true)),btn('Обновить проект в тесте',()=>launch(false)));
    root.append(frame);launch(!!seed);
  }
  function openDialogueEntry(key){
    tab='edit';render(true);
    const number=Number(key.split('-')[1]);
    const id=key.startsWith('answer-')?thing()?.dialog?.nodes.find(n=>get(n.answers,number))?.id:number;
    const owner=$('form').querySelector('[data-graph-source="node-'+id+'"]');
    if(!owner)return;
    expandNode(owner);
    const entry=key.startsWith('answer-')?owner.querySelector('[data-graph-source="answer-'+number+'"]'):owner;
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
  // Вставка вложенного условия не должна менять раскрытие соседних разделов.
  function formSections(root){
    const sections=new Map(),paths=new Map(),positions=new Map();
    for(const node of root.querySelectorAll('details')){
      const {placement,result,graphSource,part}=node.dataset;
      const parent=paths.get(node.parentElement.closest('details'))??'form';
      const title=node.firstElementChild.textContent.replace(/ \(\d+\)$/,'').replace(/предысторий \d+$/,'предысторий');
      const label=placement?'placement/'+placement:result?'result/'+result:graphSource??part??title;
      const path=parent+'/'+label,index=positions.get(path)??0;
      const key=path+'/'+index;
      paths.set(node,key);sections.set(key,node);positions.set(path,index+1);
    }
    return sections;
  }
  function render(fresh=false,seed){
    author?.operationHistory();
    if(storyView){
      const root=$('story-graph');
      closeStoryGraph?.();root.replaceChildren();
      closeStoryGraph=TownStoryGraph.mount(root,{
        project:p,stages,openCard:select,openStoryObject,initialGroup:storyGroup,state:storyState,graphSources,
        close:()=>{hideStoryGraph();render(true);$('story-graph-open').focus();}
      });
      return;
    }
    const formRoot=$('form'), graphRoot=$('graph');
    const canGraph=(type==='quests'||type==='sms')&&Boolean(thing()?.dialog);
    const open=fresh?null:formSections(formRoot);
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
      if(open){
        // Восстановить содержимое до поиска вложенных секций и ответов.
        for(const node of open.values())if(node.open && node.dataset.graphSource?.startsWith('node-')){
          const next=formRoot.querySelector('[data-graph-source="'+node.dataset.graphSource+'"]');
          if(next)expandNode(next);
        }
      }
      if(open)for(const [key,node] of formSections(formRoot)){
        if(open.has(key))node.open=open.get(key).open;
      }
    }else if(tab==='graph'){
      closeGraph=TownDialogueGraph.mount(graphRoot,{
        project:p,owner:thing(),type,state:graphState,commands,stages,openDialogueEntry,openCard:select
      });
    }else testView(seed);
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
    if(!townStandalone || author?.manages())return author.save();
    const save=$('save');
    try{
      const draft=M.validate(M.prepare(structuredClone(p),base),base);
      if(!author.canSaveTown(draft))return;
      save.disabled=true;document.querySelector('.layout').inert=true;$('story-graph').inert=true;
      if(localStorage.getItem(M.browserProjectKey)!==localRevision)throw Error('Проект изменён в другой вкладке. Скачайте свои правки и обновите страницу.');
      const raw=JSON.stringify(draft);
      localStorage.setItem(M.browserProjectKey,raw);
      localRevision=raw;
      p=draft;
      base=structuredClone(p);dirty=false;render();
      await author?.refresh();
      status('Проект сохранён в браузере');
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
    if(townStandalone){
      localRevision=localStorage.getItem(M.browserProjectKey);
      p=M.readBrowserProject(localStorage,townProject,ninaCheckoutUpdate) || structuredClone(townProject);
    }
    else{
      const response=await fetch('../api/town');
      if(!response.ok)throw Error(await response.text());
      const result=await response.json();p=result.data;
    }
    base=structuredClone(p);render(true);
    author=await AuthorStudio.mount({
      openStoryObject,
      storyChange(value,id,message){
        p=value;dirty=true;
        if(get(p.groups,id))select('groups',id);else select('project',0);
        status(message+' · сохраните рабочую редакцию.');
      },
      localCurrent:()=>localStorage.getItem(M.browserProjectKey)===localRevision,
      validateCardChange(value){M.validate(structuredClone(value),base,true);},
      operation(value,card){
        p=value;dirty=true;
        if(card){
          const {row,action}=card;
          if(action==='remove')select('groups',row.group);
          else select(card.type,row.id);
          status((action==='remove'?'Создание отменено':'Карточка создана')+' · '+row.name+' №'+row.id+'. Есть несохранённые изменения.');
        }else{render();status('Источник изменён. Есть несохранённые изменения.');}
      },
      token,project:()=>p,openCard:select,replace(value,keep=false){p=M.upgradeDraft(value,base);if(!['project','album'].includes(type)&&!thing()){type='project';selected=0;}render(!keep);},
      saved(){dirty=false;status('Изменения сохранены');},published(value){base=structuredClone(value);dirty=false;},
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
    if(!townStandalone)$('save').textContent='Сохранить черновик';
    for(const id of ['save','export-project','edit-tab','preview-tab','story-graph-open'])$(id).disabled=false;
    status(townStandalone?'Проект открыт · сохранение в браузере':'Проект открыт');
  }
  openProject().catch(err=>status(err.message,true));
})();
