/* Shared by the editor, the game and the local project server. */
const TownModel = (() => {
  const types = ['groups','flags','codes','addresses','scenes','devices','people','quests','sms','mail'];
  const counted = [...types,'doors','nodes','answers','commands'];
  const byId = (list,id) => list.find(item => item.id === id);
  const targetType = {finish:'quests',accept:'quests',flag:'flags',deliver:'mail'};
  const art = {
    scene:['home','counter','table','pickup','studio','library-counter','library-reading-room','library-shelves','grocery','gazebo','workshop',
      'grocery-checkout','police-station','station-square','station-ticket-office-george'],
    portrait:['barista','mia','clerk','player','ruth','nina','lena','sophie','officer','george'],
    person:['none','mia-counter','mia-table','mia-studio','ruth','nina','nina-grocery','mia-gazebo','sophie-workshop','sophie-gazebo'],
    prop:['coffee','post-parcel','studio-parcel','gazebo-books','gazebo-camera','workshop-foreground',
      'gazebo-parking-plan'],
    device:['none','mail-unread','sms-unread'],
    photo:['none','old-gazebo','alex-gazebo'],
    map:['town-map']
  };
  const defaultAlbum = [
    {id:'phone-booth-1985',name:'Девушка у будки'},
    {id:'phone-booth-back',name:'Оборот снимка'},
    {id:'phone-booth-bird-detail',name:'Птица на старом снимке'},
    {id:'phone-booth-place-today',name:'Фотография Алекса на площади'},
    {id:'station-1985',name:'Архивный снимок Джорджа'},
    {id:'station-lamps-detail',name:'Два фонаря'},
    {id:'station-then-and-now',name:'Тогда и сейчас'},
    {id:'station-today',name:'Площадь сегодня'},
    {id:'two-phone-booths',name:'Две будки'},
    {id:'young-ruth-closeup',name:'Девушка с чемоданом'},
    {id:'grocery-phone-booth',name:'Снимок Лены'},
    {id:'old-gazebo',name:'Старый снимок беседки'},
    {id:'alex-gazebo',name:'Фотография Алекса'},
    {id:'sophie-notice',name:'Объявление о парковке'},
    {id:'sophie-path',name:'Вход на тропу'},
    {id:'sophie-draft',name:'Первый набросок Софи'},
    {id:'sophie-final',name:'Исправленное предложение Софи'},
    {id:'school-bell-clue',name:'Снимок полицейского'},
    {id:'school-bell-before',name:'Вчерашний снимок Нины'},
    {id:'school-bell-station-box',name:'Снимок школьного стола'},
    {id:'school-bell-open-box',name:'Ящик Джорджа'},
    {id:'school-bell-george',name:'Джордж у двери вокзала'}
  ];
  const album = project => project.album ?? defaultAlbum;
  const photos = line => line.photos ?? (line.photo && line.photo!=='none'?[line.photo]:[]);
  const empty = () => ({all:[]});
  const phrase = () => ({en:'Hello!',ru:'Привет!',hint:'',say:''});
  const area = () => ({x:35,y:35,w:20,h:30});
  const browserProjectKey = 'town.project.v3';
  function readBrowserProject(storage,bundled,changes){
    try{
      const latest=storage.getItem(browserProjectKey);
      if(latest)return validate(JSON.parse(latest));
      const raw=storage.getItem('town.project.v2');
      if(!raw)return null;
      const saved=validate(JSON.parse(raw));
      // Only update drafts containing the retired meeting with Nina in the shop.
      const oldMeeting=byId(saved.quests,19);
      if(oldMeeting?.person!==5 || oldMeeting.scene!==10 || byId(bundled.scenes,10)?.art!=='grocery-checkout')return saved;
      const child=(parent,key)=>typeof key==='number'?parent?.find(item=>item.id===key):parent?.[key];
      for(const {path,before} of changes){
        const key=path.at(-1),parents=path.slice(0,-1);
        const parent=parents.reduce(child,saved);
        if(!parent)continue;
        const previous=child(parent,key);
        if(JSON.stringify(previous)!==JSON.stringify(before))continue;
        const value=path.reduce(child,bundled);
        if(Array.isArray(parent)){
          if(value!==undefined)parent.push(structuredClone(value));
          else if(previous)parent.splice(parent.indexOf(previous),1);
        }else if(value===undefined)delete parent[key];
        else parent[key]=structuredClone(value);
      }
      const nina=byId(saved.people,5);
      nina.placements=nina.placements.filter(place=>place.scene!==10);
      for(const [type,next] of Object.entries(bundled.next))saved.next[type]=Math.max(saved.next[type]||1,next);
      return validate(saved);
    }catch{
      // An incompatible draft stays in storage. Open the packaged scenario.
      return null;
    }
  }
  const digits = ['zero','one','two','three','four','five','six','seven','eight','nine'];
  function expand(text,codes) {
    return text.replace(/\{(code|digits):(\d+)\}/g,(_,kind,id)=>{
      const code=byId(codes,Number(id));
      if(!code)throw Error('Отсутствует код #'+id);
      return kind==='code'?code.value:[...code.value].map(d=>digits[Number(d)]).join(' ');
    });
  }
  function playable(project) {
    const p=structuredClone(project);
    function resolve(obj){
      if(!obj || typeof obj!=='object')return;
      for(const [key,v] of Object.entries(obj)){
        if(['en','ru','say','hint','journal'].includes(key) && typeof v==='string')obj[key]=expand(v,p.codes);
        else if(v && typeof v==='object')resolve(v);
      }
    }
    resolve(p);return p;
  }
  const take = (p,type) => { const n=p.next[type] || 1; p.next[type]=n+1; return n; };
  function entities(p,visit) {
    for (const type of types) for (const row of p[type]) {
      visit(type,row);
      for (const d of row.doors || []) visit('doors',d);
      for (const node of row.dialog?.nodes || []) {
        visit('nodes',node);
        for (const a of node.answers) visit('answers',a);
        for (const branch of [node,...node.answers]) for (const c of branch.commands) visit('commands',c);
      }
    }
  }
  function structure(d) {
    if (!d) return '';
    const commands = list => list.map(c=>[c.id,c.type,c.target]);
    return JSON.stringify([d.start,d.alternateStart,d.nodes.map(n=>[n.id,n.speaker,n.to,commands(n.commands),
      n.answers.map(a=>[a.id,a.to,a.fallback,commands(a.commands)])])]);
  }
  function prepare(p,old) {
    const prior = new Map();
    entities(old,(type,row)=>{if(type==='commands') prior.set(row.id,row);});
    entities(p,(type,row)=>{
      const was=prior.get(row.id);
      if(type==='commands' && was && (was.type!==row.type || was.target!==row.target)) row.id=take(p,type);
    });
    for(const type of ['quests','sms']) for(const row of p[type]) if(row.dialog) {
      const d=byId(old[type],row.id)?.dialog;
      row.dialog.version=d ? d.version + Number(structure(row.dialog)!==structure(d)) : 1;
    }
    return p;
  }
  function validate(p,old) {
    const fail = (where,msg) => { throw Error(where+' · '+msg); };
    const albumRows=album(p);
    if(!Array.isArray(albumRows))fail('Фотоальбом','Ожидается список фотографий.');
    const photoIds=new Set();
    for(const entry of albumRows){
      if(!entry || typeof entry.id!=='string' || !entry.id || photoIds.has(entry.id) || !entry.name?.trim())fail('Фотоальбом','Проверьте название и идентификатор снимка.');
      if(!defaultAlbum.some(item=>item.id===entry.id) && (typeof entry.data!=='string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(entry.data)))fail('Фотоальбом','Отсутствует изображение JPEG.');
      if(entry.inscription!==undefined && typeof entry.inscription!=='string')fail('Фотоальбом','Надпись на обороте должна быть текстом.');
      photoIds.add(entry.id);
    }
    if(p.version!==1 || !p.name?.trim() || !p.hero?.trim() || !art.map.includes(p.mapArt)) fail('Проект','Проверьте название, героя, карту и версию.');
    const ids={}, previous={};
    for(const type of counted){ids[type]=new Set();previous[type]=new Set();}
    if(old) entities(old,(t,r)=>previous[t].add(r.id));
    for(const type of types) if(!Array.isArray(p[type])) fail(type,'Ожидается список.');
    entities(p,(t,r)=>{
      if(!Number.isSafeInteger(r.id)||r.id<1||ids[t].has(r.id)) fail(t,'Недопустимый или повторный ID '+r.id);
      if(old && r.id<(old.next[t]||1) && !previous[t].has(r.id)) fail(t,'ID уже зарезервирован: '+r.id);
      ids[t].add(r.id);
    });
    for(const t of counted) if(!Number.isSafeInteger(p.next[t]||1)||(p.next[t]||1)<=Math.max(0,...ids[t]) || old && (p.next[t]||1)<(old.next[t]||1)) fail(t,'Проверьте счётчик ID.');
    const ref=(type,id,path,optional=false)=>{if(!(optional && id===0) && !ids[type].has(id)) fail(path,'Нет ссылки '+type+' #'+id);};
    const choice=(value,list,path)=>{if(!list.includes(value))fail(path,'Недопустимое значение '+value);};
    function condition(c,path) {
      if(!c || typeof c!=='object')fail(path,'Ожидается условие.');
      if('all' in c || 'any' in c) {
        const list=c.all??c.any;
        if(!Array.isArray(list))fail(path,'Укажите список условий.');
        list.forEach((child,i)=>condition(child,path+' ['+(i+1)+']'));
      } else if('quest' in c) {ref('quests',c.quest,path);choice(c.stage,['new','accepted','active','paused','done'],path);}
      else if('sms' in c) {ref('sms',c.sms,path);choice(c.stage,['delivered','read','done'],path);}
      else if('scene' in c)ref('scenes',c.scene,path);
      else if('flag' in c)ref('flags',c.flag,path);
      else fail(path,'Неизвестное условие.');
    }
    const rect=(a,path)=>{
      if(!a || ![a.x,a.y,a.w,a.h].every(Number.isFinite) || a.x<0 || a.y<0 || a.w<=0 || a.h<=0 || a.x+a.w>100.001 || a.y+a.h>100.001)fail(path,'Область должна помещаться в сцену (0–100%).');
    };
    const checkText=(v,path)=>{try{expand(v,p.codes);}catch(error){fail(path,error.message);}};
    const line=(v,path)=>{
      if(!v?.en?.trim() || !v.ru?.trim() || typeof v.say!=='string' || typeof v.hint!=='string')fail(path,'Заполните английскую фразу и перевод.');
      for(const field of ['en','ru','hint','say'])checkText(v[field],path+' / '+field);
    };
    const number=(v,path)=>{if(!Number.isFinite(v))fail(path,'Введите число.');};
    for(const type of types) for(const r of p[type]) {
      const path=type+' #'+r.id+' «'+r.name+'»';
      if(!r.name?.trim())fail(path,'Заполните название.');
      if(['addresses','quests','sms','mail'].includes(type))condition(r.when,path+' / условие');
      if(type==='codes' && (typeof r.value!=='string' || !/^\d+$/.test(r.value)))fail(path,'Код должен содержать цифры.');
      if(r.area || type==='quests' && r.mode==='spot')rect(r.area,path+' / область');
      if(['quests','sms','mail'].includes(type))ref('groups',r.group,path+' / сюжет');
      if(type==='addresses'){ref('scenes',r.entry,path+' / вход'); rect(r.area,path);}
      if(type==='devices'){rect(r.area,path);number(r.layer,path);choice(r.image,art.device,path+' / значок');if(r.visual)rect(r.visual,path+' / размещение значка');}
      if(type==='scenes'){
        if(r.art==='gazebo-sophie')r.art='gazebo';
        if(r.props.some(item=>item.image==='gazebo-table'))r.props=r.props.filter(item=>item.image!=='gazebo-table');
        choice(r.art,art.scene,path);
        if(r.exercise){
          const ex=r.exercise;
          if(!ex.name?.trim())fail(path,'Назовите упражнение.');
          if(ex.when)condition(ex.when,path);
          if(ex.shelfSize!==undefined && !(Number.isInteger(ex.shelfSize)&&ex.shelfSize>0))fail(path,'Укажите число книг на полке.');
          choice(ex.onExit,['resume','restart'],path);
          ref('quests',ex.quest,path);ref('people',ex.person,path);ref('scenes',ex.destination,path);
          if(byId(p.quests,ex.quest).mode!=='fact')fail(path,'Выберите задание-факт для результата.');
          for(const key of ['prompt','wrong','success'])line(ex[key],path);
          if(!Array.isArray(ex.options)||ex.options.length<2||ex.options.filter(o=>o.correct===true).length!==1)fail(path,'Нужны два или более вариантов и один правильный ответ.');
          for(const o of ex.options){choice(o.color,['red','green','blue'],path);line(o.phrase,path);if(o.reaction)line(o.reaction,path);for(const recipe of o.recipes||[]){line(recipe.title,path);line(recipe.text,path);}}
        }
        for(const d of r.doors){
          ref('scenes',d.to,path+' / переход '+d.name);rect(d.area,path);
          if(!d.name?.trim())fail(path,'Назовите переход.');
          if(d.when)condition(d.when,path+' / условие перехода');
        }
        for(const item of r.props){
          if(item.image==='seated-parking-plan')item.image='gazebo-parking-plan';
          choice(item.image,art.prop,path);
          condition(item.when,path+' / предмет');
          if(item.visual)rect(item.visual,path+' / размещение предмета');
          number(item.layer,path);
          for(const field of ['during','hideDuring'])if(item[field]!==undefined){
            const localNodes=p.quests.filter(q=>q.scene===r.id).flatMap(q=>q.dialog?.nodes||[]);
            const nodes=item[field];
            if(!Array.isArray(nodes) || !nodes.length || nodes.some(id=>!byId(localNodes,id)))fail(path,'Выберите реплики заданий этой сцены для настройки видимости предмета.');
          }
        }
      }
      if(type==='people'){
        choice(r.avatar,art.portrait,path);line(r.idle,path);if(!r.placements.length)fail(path,'Добавьте базовое размещение.');
        for(const a of r.placements)if(a.stayUntilExit!==undefined && typeof a.stayUntilExit!=='boolean')fail(path,'Проверьте настройку размещения до выхода из сцены.');
        for(const place of r.placements){
          if(place.image==='sophie-seated')place.image='sophie-gazebo';
          const box=place.area;
          if(place.image==='mia-gazebo' && !place.visual && box?.w===23){
            const original = box.x===22 && box.y===25 && box.h===69;
            const sharedGazebo = box.x===30 && box.y===34 && box.h===66;
            if(original || sharedGazebo)place.area={x:29,y:36,w:24,h:64};
          }
        }
        for(const a of r.placements){ref('scenes',a.scene,path+' / размещение');choice(a.image,art.person,path);rect(a.area,path);if(a.visual)rect(a.visual,path+' / изображение');condition(a.when,path+' / размещение');number(a.layer,path);number(a.priority,path);if(!(a.scale>0 && Number.isFinite(a.scale)))fail(path,'Масштаб должен быть положительным.');}
      }
      if(type==='mail'){
        choice(r.mode,['condition','command'],path);ref('people',r.person,path+' / отправитель');ref('quests',r.target,path+' / принять',true);line(r.subject,path);line(r.body,path);
      }
      if(type==='quests'){
        if(r.dialogWhen)condition(r.dialogWhen,path);
        choice(r.mode,['auto','click','accept','fact','scene','spot'],path);condition(r.pause,path+' / пауза');number(r.priority,path);
        ref('scenes',r.scene,path+' / сцена',r.mode==='fact');ref('people',r.person,path+' / инициатор',r.mode==='fact'||r.mode==='spot');
        for(const person of r.participants)ref('people',person,path+' / участник');
        if(typeof r.journal!=='string')fail(path,'Проверьте журнал.');
        checkText(r.journal,path+' / журнал');
      }
      if(r.dialog?.onExit!==undefined)choice(r.dialog.onExit,['restart','resume'],path);
      if(type==='sms' && r.deliveryScene!==undefined)ref('scenes',r.deliveryScene,path,true);
      if(type==='sms')ref('people',r.person,path+' / отправитель');
      if(type==='sms' || type==='quests' && r.mode!=='fact') {
        const d=r.dialog;
        if(!d || !d.nodes?.length || !Number.isSafeInteger(d.version))fail(path,'Создайте диалог.');
        const own=new Set(d.nodes.map(n=>n.id));
        if(!own.has(d.start))fail(path,'Начальная реплика отсутствует.');
        if(d.alternateStart){
          condition(d.alternateStart.when,path);
          if(!own.has(d.alternateStart.node))fail(path,'Проверьте начальную реплику по условию.');
        }
        for(const n of d.nodes){
          if(n.recipe)line(n.recipe,path);
          const np=path+' / реплика #'+n.id;
          ref('people',n.speaker,np+' / говорящий',true);
          if(n.speaker && n.speaker!==r.person && !(r.participants||[]).includes(n.speaker))fail(np,'Говорящий должен участвовать в диалоге.');
          for(const b of [n,...n.answers]){
            const ids=photos(b);
            if(!Array.isArray(ids) || ids.some(id=>!photoIds.has(id)) || new Set(ids).size!==ids.length)fail(np,'Проверьте ссылки на фотоальбом.');
            const bp=b===n?np:np+' / ответ #'+b.id;
            line(b.phrase,bp);
            if(b.to!==0 && !own.has(b.to))fail(bp,'Переход должен вести в реплику этого диалога.');
            if(b!==n)condition(b.when,bp);
            for(const c of b.commands){
              choice(c.type,Object.keys(targetType),bp);ref(targetType[c.type],c.target,bp+' / команда #'+c.id);
            }
          }
        }
      }
    }
    for(const [from,to] of Object.entries(p.sceneRedirects||{})){
      if(!/^\d+$/.test(from) || Number(from)<1 || ids.scenes.has(Number(from)))fail('Переходы сохранений','Исходная сцена должна быть удалена.');
      ref('scenes',to,'Переход сохранения из сцены #'+from);
    }
    if(p.ending)condition(p.ending.when,'Проект / условие финала');
    if(!ids.scenes.has(1)||byId(p.addresses,1)?.entry!==1 || p.addresses.filter(a=>a.entry===1).length!==1 || p.devices.length!==2 || byId(p.devices,1)?.kind!=='mail'||byId(p.devices,2)?.kind!=='sms')fail('Дом','Сохраните одну домашнюю сцену, один адрес дома и оба встроенных устройства.');
    return p;
  }
  function duplicate(p,type,row) {
    const copy=structuredClone(row);copy.id=take(p,type);copy.name+=' (копия)';
    if(copy.dialog){
      const links=new Map(copy.dialog.nodes.map(n=>[n.id,take(p,'nodes')]));
      if(copy.dialog.alternateStart)copy.dialog.alternateStart.node=links.get(copy.dialog.alternateStart.node);
      copy.dialog.start=links.get(copy.dialog.start);copy.dialog.version=1;
      for(const n of copy.dialog.nodes){
        n.id=links.get(n.id);
        for(const b of [n,...n.answers]){
          if(b!==n)b.id=take(p,'answers');
          b.to=links.get(b.to)||0;
          for(const c of b.commands){c.id=take(p,'commands');if(targetType[c.type]===type && c.target===row.id)c.target=copy.id;}
        }
      }
    }
    const remap=v=>{if(!v || typeof v!=='object')return;
      if(type==='quests' && v.quest===row.id)v.quest=copy.id;
      if(type==='sms' && v.sms===row.id)v.sms=copy.id;
      Object.values(v).forEach(remap);};
    remap(copy);p[type].push(copy);return copy;
  }
  return {types,art,album,photos,empty,phrase,area,take,byId,targetType,validate,prepare,duplicate,playable,digits,browserProjectKey,readBrowserProject};
})();
if(typeof module!=='undefined') module.exports=TownModel;
