/* Shared by the editor, the game and the local project server. */
const TownModel = (() => {
  const types = ['groups','flags','codes','addresses','scenes','devices','people','quests','sms','mail'];
  const counted = [...types,'doors','nodes','answers','commands','results','exercises','exerciseOptions'];
  const overlaps=(a,b)=>a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h;
  const byId = (list,id) => list.find(item => item.id === id);
  const targetType = {finish:'quests',accept:'quests',flag:'flags',deliver:'mail'};
  const storyTypes = ['mail','quests','sms'];
  const presetRefs={finished:'quests',accepted:'quests',answered:'sms',acceptedMail:'mail',flags:'flags'};
  const storyResults=project=>project.groups.flatMap(group=>(group.results??[]).map(result=>({...result,group:group.id})));

  // Цели ограничивают встречу, сохраняя исходные правила старта и паузы.
  function dialogCondition(q){
    if(!q.goals?.length)return q.dialogWhen;
    const all=q.goals.map(g=>({quest:g.quest,stage:'done'}));
    if(q.dialogWhen)all.push(q.dialogWhen);
    return {all};
  }

  function meetingPeople(quest){
    if(quest.mode==='fact'||!quest.dialog)return [];
    return [...new Set([quest.mode==='spot'?0:quest.person,...(quest.participants??[])].filter(Boolean))];
  }

  // Владелец задаёт область правки. Доступность определяется отдельно.
  function ownerGroup(project,owner){
    if(owner?.type==='groups')return owner.id;
    if(owner?.type==='quests')return byId(project.quests,owner.id)?.group;
  }

  // В старых карточках без владельца принадлежность задавал сам факт.
  function exerciseGroup(project,ex){
    return ex.owner===undefined?byId(project.quests,ex.quest)?.group:ownerGroup(project,ex.owner);
  }
  function exerciseFact(project,ex){
    const fact=byId(project.quests,ex.quest);
    if(fact?.mode==='fact' && fact.group===exerciseGroup(project,ex))return fact;
  }

  const placementOrder=(a,b)=>b.priority-a.priority || a.id-b.id;
  function choosePlacement(person,matches){
    let best;
    for(const rule of person.placements)
      if(matches(rule) && (!best || placementOrder(rule,best)<0))best=rule;
    return best;
  }
  function placementImpact(project,personId,rule){
    const person=byId(project.people,personId);
    // Исключаем заведомо разные сцены. Пересечение сюжетных условий требует прохождения.
    function possible(c,scene){
      if(c.all)return c.all.every(part=>possible(part,scene));
      if(c.any)return c.any.some(part=>possible(part,scene));
      return !c.scene || c.scene===scene;
    }
    const meetings=[],competitors=[];
    const byScene=new Map();
    for(const q of project.quests){
      if(!meetingPeople(q).includes(personId))continue;
      if(q.scene===rule.scene)meetings.push(q.id);
      if(!byScene.has(q.scene))byScene.set(q.scene,[]);
      byScene.get(q.scene).push(q.id);
    }
    for(const other of person.placements){
      if(other.id===rule.id)continue;
      const higher=placementOrder(other,rule)<0;
      const scene=higher?rule.scene:other.scene;
      if(!possible(rule.when,scene) || !possible(other.when,scene))continue;
      const affected=other.scene===rule.scene?[]:byScene.get(scene)??[];
      competitors.push({id:other.id,scene:other.scene,higher,affected});
    }
    return {meetings,competitors};
  }

  // Предложение для формы. До подтверждения счётчик и данные проекта не меняются.
  function planPlacement(project,questId,personId,settings={}){
    const q=byId(project.quests,questId),person=byId(project.people,personId);
    if(!q || !person || !meetingPeople(q).includes(personId) || !byId(project.scenes,q.scene))
      throw Error('Выберите участника разговора и сцену встречи.');
    const existing=person.placements.filter(r=>r.scene===q.scene);
    if(settings.reuse){
      const rule=byId(existing,settings.reuse);
      if(!rule)throw Error('Для этой встречи нет такого размещения.');
      return {reuse:true,rule:structuredClone(rule),impact:placementImpact(project,personId,rule)};
    }
    const ownerType=settings.owner??'groups';
    const owner=ownerType==='world'?{type:'world'}:ownerType==='quests'?{type:'quests',id:q.id}:{type:'groups',id:q.group};
    if(owner.type!==ownerType || owner.type==='groups' && !byId(project.groups,q.group))
      throw Error('Проверьте владельца размещения.');
    const stage=value=>({quest:q.id,stage:value});
    const open={any:[stage('new'),stage('active')]};
    const all=settings.local===false?[]:[{scene:q.scene}];
    switch(settings.period??'meeting'){
      case 'meeting':{
        // У заданий по нажатию сама встреча может быть первым действием.
        if(['auto','scene'].includes(q.mode))all.push(stage('active'));
        else{
          const gate=q.mode==='accept'?stage('accepted'):{any:[structuredClone(q.when),stage('accepted')]};
          all.push({any:[{all:[stage('new'),gate]},stage('active')]});
        }
        break;
      }
      case 'after':
        if(settings.after===q.id || !byId(project.quests,settings.after))throw Error('Выберите другое задание для начала периода.');
        all.push({quest:settings.after,stage:'done'},open);
        break;
      case 'until':all.push(open);break;
      case 'always':break;
      default:throw Error('Выберите период появления.');
    }
    const source=existing[0]??person.placements.find(r=>!r.dialogOnly);
    const image=settings.image??source?.image??'none',priority=settings.priority??1;
    if(!art.person.includes(image)||!Number.isFinite(priority))throw Error('Проверьте изображение и приоритет.');
    const rule={id:project.next.placements,owner,scene:q.scene,image,
      area:structuredClone(source?.area??area()),scale:source?.scale??1,layer:source?.layer??2,priority,when:{all}};
    if(source?.visual && image===source.image)rule.visual=structuredClone(source.visual);
    if(settings.dialogOnly??existing[0]?.dialogOnly)rule.dialogOnly=true;
    return {reuse:false,rule,impact:placementImpact(project,personId,rule)};
  }

  function addPlacement(project,questId,personId,settings){
    const {rule,reuse}=planPlacement(project,questId,personId,settings);
    if(!reuse){
      rule.id=take(project,'placements');
      byId(project.people,personId).placements.push(rule);
    }
    return rule.id;
  }

  // Позиция в массиве нужна только для пути к полю текущей редакции.
  function placementRelations(project){
    const results=storyResults(project);
    const meetings=new Map(),rules=[];
    for(const quest of project.quests)for(const person of meetingPeople(quest)){
      const key=person+'/'+quest.scene;
      if(!meetings.has(key))meetings.set(key,[]);
      meetings.get(key).push(quest.id);
    }
    const targets={quest:'quests',sms:'sms',scene:'scenes',flag:'flags'};
    for(const person of project.people)person.placements.forEach((place,index)=>{
      const refs=new Map();
      function collect(condition,path){
        if(!condition)return;
        if(condition.result){
          const result=byId(results,condition.result);
          if(result){
            const key='quests/'+result.source;
            if(!refs.has(key))refs.set(key,{type:'quests',id:result.source,paths:[]});
            refs.get(key).paths.push(path+'.result');
          }
          return;
        }
        for(const op of ['all','any'])if(Array.isArray(condition[op]))
          return condition[op].forEach((child,i)=>collect(child,path+'.'+op+'['+i+']'));
        const field=Object.keys(targets).find(key=>condition[key]);
        if(!field)return;
        const type=targets[field],id=condition[field],key=type+'/'+id;
        if(!refs.has(key))refs.set(key,{type,id,paths:[]});
        refs.get(key).paths.push(path+'.'+field);
      }
      collect(place.when,'placements['+index+'].when');
      rules.push({person:person.id,id:place.id,scene:place.scene,priority:place.priority,
        owner:place.owner,ownerGroup:ownerGroup(project,place.owner),
        links:[...refs.values()],meetings:meetings.get(person.id+'/'+place.scene)??[]});
    });
    return rules;
  }

  // Состав истории задаёт group. Ссылки на общий мир и условия размещений
  // нужны для навигации, по ним нельзя определять владельца при удалении.
  function storyScope(project,id){
    const story=byId(project.groups,id);
    if(!story)return null;
    const cards=[],people=new Set(),scenes=new Set();
    const members={quests:new Set(),sms:new Set()};
    for(const type of storyTypes)for(const row of project[type]){
      if(row.group!==id)continue;
      const fact=type==='quests' && row.mode==='fact';
      cards.push({type,id:row.id,name:row.name,fact});
      members[type]?.add(row.id);
      if(fact)continue;
      if(row.person)people.add(row.person);
      for(const participant of row.participants??[])people.add(participant);
      const scene=type==='quests'?row.scene:type==='sms'?(row.deliveryScene??1):1;
      if(scene)scenes.add(scene);
    }

    const placements=placementRelations(project)
      .filter(place=>place.ownerGroup===id || place.links.some(link=>members[link.type]?.has(link.id)))
      .map(place=>({...place,links:place.links.filter(link=>members[link.type])}));
    return {id,name:story.name,cards,world:{people:[...people],scenes:[...scenes]},placements};
  }
  const resources=typeof module!=='undefined'?require('./town-resources'):TownResources;
  const {art,album:defaultAlbum}=resources;
  const album = project => project.album ?? defaultAlbum;
  const photos = line => line.photos ?? (line.photo && line.photo!=='none'?[line.photo]:[]);
  const comparisonLabels = part => ['Тогда','Сейчас'].map((fallback,i)=>part?.compareLabels?.[i]?.trim() || fallback);
  const empty = () => ({all:[]});
  const phrase = () => ({en:'Hello!',ru:'Привет!',hint:'',say:''});
  const area = () => ({x:35,y:35,w:20,h:30});
  // Only the plinths have named slots. Each story group has one board print.
  const box=(x,y,w,h)=>({x:x*100/972,y:y*100/706,w:w*100/972,h:h*100/706});
  // The poster ends at x=241 and the notes frame begins at x=818.
  const boards=[1,2].map((id,i)=>({
    id,name:'Фотостенд '+id,area:box(284+i*(224+43),159,224,220)
  }));
  const cover=card=>card.cover||card.photos[0];
  const displays=[
    {id:'notes',name:'Стенд записок',art:'note-board',area:box(813,280,148,174)}
  ];
  const slots=[];
  for(const [i,x,y,name] of [[1,168,543,'слева'],[2,479,543,'в центре'],[3,789,543,'справа'],
    [4,329,472,'сзади слева'],[5,630,472,'сзади справа']]){
    const scale=i>3 ? .85 : 1, label='Тумба '+i+' · '+name;
    const display='stand-'+i;
    displays.push({id:display,name:'Тумба '+i,art:'plinth',area:box(x-70*scale,y-90*scale,140*scale,151*scale)});
    slots.push({id:'base-'+i,name:label,display,area:box(x-28*scale,y-84*scale,56*scale,88*scale),
      detail:box(321,84,330,375)});
  }
  const slotArea=item=>byId(slots,item.slot)?.area;
  function displayGroups(items){
    return displays.map(display=>({
      ...display,items:items.filter(item=>item.display===display.id)
    })).filter(group=>group.items.length || group.id==='notes');
  }
  function exhibition(scene,test){
    const cards=(scene?.cards||[]).filter(card=>test(card.when)).map(card=>({
      ...card,sections:card.sections.filter(section=>test(section.when))
    }));
    const markers=(scene?.markers||[]).map(marker=>({
      ...marker,cards:marker.cards.map(id=>byId(cards,id)).filter(Boolean)
    })).filter(marker=>marker.cards.length);
    const notes=(scene?.notes||[]).flatMap((id,i)=>{
      const card=byId(cards,id);
      if(!card)return [];
      return [{card:id,display:'notes',note:card.title.en,layer:2,
        visual:box(832+54*(i%2),305+42*Math.floor(i/2),45,33),
        detail:box(87+282*(i%3),93+283*Math.floor(i/3),236,206)}];
    });
    const panels=scene?.art==='exhibition'?boards.map(board=>({
      ...board,board:board.id,layer:2,cards:cards.filter(card=>card.board===board.id)
    })):[];
    return {cards,markers,notes,panels};
  }
  const browserProjectKey = 'town.project.v3';
  // Only migrate local editor drafts. New projects must pass the current schema.
  function migratePhotoBoards(saved,bundled){
    for(const scene of saved.scenes){
      if(scene.art!=='exhibition'||!scene.props.some(item=>item.slot?.startsWith('wall-')||item.image==='gallery-map'))continue;
      scene.cards??=[];scene.markers??=[];
      const retained=[];
      for(const item of scene.props){
        if(item.image==='gallery-map')continue;
        if(!item.slot?.startsWith('wall-')){retained.push(item);continue;}
        const print=item.print||({'gallery-ruth':'phone-booth-1985','gallery-flowers':'phone-booth-place-today'})[item.image];
        const entry=byId(album(saved),print);
        let card=byId(scene.cards,item.card);
        if(!card && entry){
          const caption=entry.inscription||entry.name;
          card={id:Math.max(0,...scene.cards.map(c=>c.id))+1,photos:[],sections:[],when:item.when,
            title:{...phrase(),en:'From the photo album',ru:'Из фотоальбома'},
            text:{...phrase(),en:caption,ru:entry.name}};
          scene.cards.push(card);
        }
        if(card && entry && !card.photos.includes(print))card.photos.push(print);
        if(card?.photos.length)card.board??=1;
        else{
          item.visual??=area();delete item.slot;retained.push(item);
        }
      }
      scene.props=retained;
      // Keep any text the author changed in the draft.
      const original=new Map([
        [364,['Mia and I can put the photos next to the map. One story for each place.','Мы с Мией можем повесить снимки рядом с картой. По истории для каждого места.']],
        [448,['Welcome! Every pin on this map has a story.','Добро пожаловать! За каждой отметкой на карте есть история.']],
        [449,['Look at the two photos of the station. Can you see what changed?','Посмотри на два снимка вокзала. Видишь, что изменилось?']],
        [450,['If you remember a place on the map, you can leave a note.','Если помните какое-нибудь место на карте, можете оставить записку.']]
      ]);
      for(const q of saved.quests)for(const node of q.dialog?.nodes||[]){
        const old=original.get(node.id);
        if(!old||old[0]!==node.phrase.en||old[1]!==node.phrase.ru)continue;
        const updated=byId(byId(bundled.quests,q.id)?.dialog?.nodes||[],node.id);
        if(updated)Object.assign(node.phrase,{en:updated.phrase.en,ru:updated.phrase.ru});
      }
    }
    // Older drafts had no plot links. Keep ambiguous cards in the editor
    // until the author assigns them instead of inventing new plots.
    for(const scene of saved.scenes.filter(s=>s.art==='exhibition')){
      // Retire the sloping photo surface. Keep existing album entries and captions.
      const oldPrints=scene.props.filter(item=>item.slot?.startsWith('print-'));
      for(const item of oldPrints){
        const base=scene.props.find(prop=>prop.slot===item.slot.replace('print-','base-'));
        const card=byId(scene.cards||[],item.card||base?.card);
        if(card && item.print && ![card,...card.sections].some(part=>part.photos.includes(item.print))){
          card.photos.push(item.print);
        }
      }
      if(oldPrints.length){
        scene.props=scene.props.filter(item=>!oldPrints.includes(item));
        const line=byId(byId(saved.quests,85)?.dialog?.nodes||[],432)?.phrase;
        const replacement=byId(byId(bundled.quests,85)?.dialog?.nodes||[],432)?.phrase;
        if(replacement && line?.en.endsWith('I’ll put it next to the bell.') && line.ru.endsWith('Поставлю его рядом с колокольчиком.')){
          line.en=replacement.en;line.ru=replacement.ru;
        }
      }
      const used=new Set(),prints=new Set();
      for(const card of scene.cards||[]){
        if(!card.board)continue;
        if(card.board===3)card.board=2;
        const plot=card.group??byId(saved.quests,card.when?.quest)?.group??byId(storyResults(saved),card.when?.result)?.group;
        if(!plot||used.has(plot)||prints.has(cover(card))){
          delete card.board;
          continue;
        }
        card.group=plot;
        used.add(plot);prints.add(cover(card));
      }
    }
    return saved;
  }
  // Только для старых авторских копий. Сохраняем порядок правил и выделяем
  // отдельный диапазон для локальных правок, не угадывая связь с текущей игрой.
  function upgradePlacementIds(saved,bundled){
    if(saved.next.placements===undefined && saved.people.every(person=>person.placements.every(rule=>rule.id===undefined))){
      saved.next.placements=bundled.next.placements;
      for(const person of saved.people)for(const rule of person.placements)
        rule.id=take(saved,'placements');
    }
    return saved;
  }
  function upgradeDraft(saved,bundled){
    upgradePlacementIds(saved,bundled);
    if(saved.next.exercises===undefined && saved.scenes.some(s=>s.exercise) && !saved.scenes.some(s=>s.exercises)){
      saved.next.exercises=bundled.next.exercises??1;
      saved.next.exerciseOptions=bundled.next.exerciseOptions??1;
      for(const scene of saved.scenes)if(scene.exercise){
        const ex=scene.exercise;
        ex.id=take(saved,'exercises');
        ex.area={x:25,y:35,w:50,h:32};
        for(const option of ex.options)option.id=take(saved,'exerciseOptions');
        scene.exercises=[ex];
        delete scene.exercise;
      }
    }
    return saved;
  }
  function readBrowserProject(storage,bundled,changes){
    const readDraft=raw=>upgradeDraft(JSON.parse(raw),bundled);
    try{
      const latest=storage.getItem(browserProjectKey);
      if(latest)return validate(migratePhotoBoards(readDraft(latest),bundled));
      const raw=storage.getItem('town.project.v2');
      if(!raw)return null;
      const saved=validate(readDraft(raw));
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
    resolve(p);
    for(const q of p.quests)for(const goal of q.goals??[])goal.text=expand(goal.text,p.codes);
    return p;
  }
  const take = (p,type) => { const n=p.next[type] || 1; p.next[type]=n+1; return n; };
  // При импорте сначала резервируем все явные ID пакета, затем выдаём новые.
  // Старые пакеты могут прислать нового персонажа целиком без ID размещений.
  function placementIds(p,old,importing=false){
    const previous=new Map(),people=new Map(),seen=new Set(),pending=[];
    const first=old?.next.placements??1;
    let next=p.next.placements;
    if(!Number.isSafeInteger(next)||next<first)throw Error('Проверьте счётчик ID размещений.');
    for(const person of old?.people??[]){
      people.set(person.id,person);
      for(const rule of person.placements)previous.set(rule.id,person.id);
    }
    for(const person of p.people){
      const path='Персонаж #'+person.id+' · размещения';
      if(!Array.isArray(person.placements))throw Error(path+' · ожидается список.');
      const prior=people.get(person.id);
      const start=pending.length;
      for(const rule of person.placements){
        if(!rule || typeof rule!=='object' || Array.isArray(rule))throw Error(path+' · проверьте запись.');
        const id=rule.id;
        if(id===undefined && old && (!prior || importing)){
          pending.push(rule);
          continue;
        }
        if(!Number.isSafeInteger(id)||id<1||seen.has(id))throw Error(path+' · недопустимый или повторный ID '+id);
        if(id<first && previous.get(id)!==person.id && old?.publication?.reserved?.placements?.[id]!==person.id)
          throw Error(path+' · ID уже зарезервирован: '+id);
        if(importing)next=Math.max(next,id+1);
        if(id>=next || !Number.isSafeInteger(next))throw Error(path+' · проверьте счётчик ID.');
        seen.add(id);
      }
      if(prior && pending.length>start && prior.placements.some(rule=>!seen.has(rule.id)))
        throw Error(path+' · сохраните ID существующих правил. Удаление и добавление без ID выполните отдельно.');
    }
    if(!Number.isSafeInteger(next+pending.length))throw Error('Исчерпаны ID размещений.');
    p.next.placements=next;
    for(const rule of pending)rule.id=take(p,'placements');
  }
  function exerciseRows(p,visit){
    for(const scene of p.scenes){
      const path='Сцена №'+scene.id+' · мини-игры';
      if('exercise' in scene || scene.exercises!==undefined && !Array.isArray(scene.exercises))
        throw Error(path+' · нужен список exercises.');
      for(const ex of scene.exercises??[]){
        if(!ex || !Array.isArray(ex.options) || ex.options.some(o=>!o || typeof o!=='object'))
          throw Error(path+' · проверьте список вариантов.');
        visit('exercises',ex);
        for(const option of ex.options)visit('exerciseOptions',option);
      }
    }
  }
  function entities(p,visit) {
    exerciseRows(p,visit);
    for (const type of types) for (const row of p[type]) {
      visit(type,row);
      if(type==='groups')for(const result of row.results??[])visit('results',result);
      for (const d of row.doors || []) visit('doors',d);
      for (const node of row.dialog?.nodes || []) {
        visit('nodes',node);
        for (const a of node.answers) visit('answers',a);
        for (const branch of [node,...node.answers]) for (const c of branch.commands) visit('commands',c);
      }
    }
  }
  function structure(d,sources) {
    if (!d) return '';
    const commands = list => list.map(c=>[c.id,c.type,c.target]);
    return JSON.stringify([d.start,d.alternateStart,d.onExit??'resume',d.nodes.map(n=>[n.id,n.speaker,n.to,commands(n.commands),
      n.answers.map(a=>[a.id,a.to,a.when,a.fallback,commands(a.commands)])])],
      (key,value)=>key==='result'?[value,sources.get(value)]:value);
  }
  function prepare(p,old) {
    const sources=project=>new Map(storyResults(project).map(r=>[r.id,r.source]));
    const before=sources(old),after=sources(p);
    const prior = new Map();
    entities(old,(type,row)=>{if(type==='commands') prior.set(row.id,row);});
    entities(p,(type,row)=>{
      const was=prior.get(row.id);
      if(type==='commands' && was && (was.type!==row.type || was.target!==row.target)) row.id=take(p,type);
    });
    for(const type of ['quests','sms']) for(const row of p[type]) if(row.dialog) {
      const d=byId(old[type],row.id)?.dialog;
      row.dialog.version=d ? d.version + Number(structure(row.dialog,after)!==structure(d,before)) : 1;
    }
    return p;
  }
  function validate(p,old,draft=false) {
    const fail = (where,msg) => { throw Error(where+' · '+msg); };
    const albumRows=album(p);
    if(!Array.isArray(albumRows))fail('Фотоальбом','Ожидается список фотографий.');
    const photoIds=new Set();
    for(const entry of albumRows){
      if(!entry || typeof entry.id!=='string' || !entry.id || photoIds.has(entry.id) || !entry.name?.trim())fail('Фотоальбом','Проверьте название и идентификатор снимка.');
      if(!(draft && entry.path && !entry.sha256) && !defaultAlbum.some(item=>item.id===entry.id) && !resources.file(entry) && (typeof entry.data!=='string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(entry.data)))fail('Фотоальбом','Отсутствует изображение JPEG.');
      if(entry.inscription!==undefined && typeof entry.inscription!=='string')fail('Фотоальбом','Надпись на обороте должна быть текстом.');
      photoIds.add(entry.id);
    }
    if(p.version!==1 || !p.name?.trim() || !p.hero?.trim() || !art.map.includes(p.mapArt)) fail('Проект','Проверьте название, героя, карту и версию.');
    const ids={}, previous={};
    for(const type of counted){ids[type]=new Set();previous[type]=new Set();}
    if(old) entities(old,(t,r)=>previous[t].add(r.id));
    for(const type of types) if(!Array.isArray(p[type])) fail(type,'Ожидается список.');
    for(const group of p.groups)if(group.results!==undefined && (!Array.isArray(group.results) || group.results.some(r=>!r || typeof r!=='object')))
      fail('История #'+group.id,'Проверьте список результатов.');
    placementIds(p,old);
    entities(p,(t,r)=>{
      if(!Number.isSafeInteger(r.id)||r.id<1||ids[t].has(r.id)) fail(t,'Недопустимый или повторный ID '+r.id);
      if(old && r.id<(old.next[t]||1) && !previous[t].has(r.id) && !old.publication?.reserved?.[t]?.[r.id]) fail(t,'ID уже зарезервирован: '+r.id);
      ids[t].add(r.id);
    });
    for(const t of counted) if(!Number.isSafeInteger(p.next[t]||1)||(p.next[t]||1)<=Math.max(0,...ids[t]) || old && (p.next[t]||1)<(old.next[t]||1)) fail(t,'Проверьте счётчик ID.');
    const ref=(type,id,path,optional=false)=>{if(!(optional && id===0) && !ids[type].has(id)) fail(path,'Нет ссылки '+type+' #'+id);};
    const choice=(value,list,path)=>{if(!list.includes(value))fail(path,'Недопустимое значение '+value);};
    function checkOwner(owner,path){
      if(owner===undefined)return; // Старые материалы не содержат владельца.
      const field=path+' / владелец';
      if(!owner || !['world','groups','quests'].includes(owner.type))fail(field,'Выберите мир, историю или задание.');
      if(owner.type==='world'){
        if(owner.id!==undefined)fail(field,'Для общего мира ID не нужен.');
      }else ref(owner.type,owner.id,field);
    }
    for(const preset of p.testHistories??[])checkOwner(preset.owner,'Предыстория '+preset.id);
    function condition(c,path) {
      if(!c || typeof c!=='object')fail(path,'Ожидается условие.');
      if('result' in c){
        if(Object.keys(c).length!==1)fail(path,'Результат истории задаётся одной ссылкой.');
        return ref('results',c.result,path+' / результат истории');
      }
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
    function checkPhotos(ids,path){
      if(!Array.isArray(ids) || ids.some(id=>!photoIds.has(id)) || new Set(ids).size!==ids.length)fail(path,'Проверьте ссылки на фотоальбом.');
    }
    for(const type of types) for(const r of p[type]) {
      const path=type+' #'+r.id+' «'+r.name+'»';
      if(!r.name?.trim())fail(path,'Заполните название.');
      if(type==='flags')checkOwner(r.owner,path);
      if(type==='groups'){
        const names=new Set();
        for(const result of r.results??[]){
          const field=path+' / результат #'+result.id;
          const name=typeof result.name==='string' && result.name.trim().toLowerCase();
          if(!name || names.has(name))fail(field,'Укажите уникальное название результата внутри истории.');
          names.add(name);
          if(byId(p.quests,result.source)?.group!==r.id)fail(field,'Выберите задание или факт этой истории.');
        }
      }
      if(['addresses','quests','sms','mail'].includes(type))condition(r.when,path+' / условие');
      if(type==='codes' && (typeof r.value!=='string' || !/^\d+$/.test(r.value)))fail(path,'Код должен содержать цифры.');
      if(r.area || type==='quests' && r.mode==='spot')rect(r.area,path+' / область');
      if(storyTypes.includes(type))ref('groups',r.group,path+' / сюжет');
      if(type==='addresses'){ref('scenes',r.entry,path+' / вход'); rect(r.area,path);}
      if(type==='devices'){rect(r.area,path);number(r.layer,path);choice(r.image,art.device,path+' / значок');if(r.visual)rect(r.visual,path+' / размещение значка');}
      if(type==='scenes'){
        if(r.art==='gazebo-sophie')r.art='gazebo';
        if(r.props.some(item=>item.image==='gazebo-table'))r.props=r.props.filter(item=>item.image!=='gazebo-table');
        choice(r.art,art.scene,path);
        for(const ex of r.exercises??[]){
          const label=path+' / мини-игра №'+ex.id;
          checkOwner(ex.owner,label);
          rect(ex.area,label);
          if(ex.visibleWhen)condition(ex.visibleWhen,label+' / появление');
          if(!ex.name?.trim())fail(label,'Назовите мини-игру.');
          if(ex.when)condition(ex.when,label+' / доступность');
          if(ex.presentation!==undefined)choice(ex.presentation,['items','books'],label);
          if(ex.shelfSize!==undefined && !(Number.isSafeInteger(ex.shelfSize)&&ex.shelfSize>0))fail(label,'Укажите число предметов на странице.');
          choice(ex.onExit,['resume','restart'],label);
          ref('quests',ex.quest,label);ref('people',ex.person,label);ref('scenes',ex.destination,label);
          const fact=byId(p.quests,ex.quest),group=exerciseGroup(p,ex);
          if(fact.mode!=='fact')fail(label,'Выберите задание-факт для результата.');
          if(!group)fail(label,'Назначьте мини-игре историю или задание этой истории.');
          if(!exerciseFact(p,ex))fail(label,'Факт №'+ex.quest+' принадлежит истории №'+fact.group+
            '. Выберите факт истории №'+group+' для победы в мини-игре.');
          for(const key of ['prompt','wrong','success'])line(ex[key],label);
          if(ex.options.length<2||ex.options.filter(o=>o.correct===true).length!==1||ex.options.some(o=>typeof o.correct!=='boolean'))fail(label,'Нужны два или более вариантов и один правильный ответ.');
          for(const o of ex.options){
            const item=label+' / вариант №'+o.id;
            choice(o.color,['red','green','blue'],item);
            line(o.phrase,item);
            if(o.reaction)line(o.reaction,item);
            for(const recipe of o.recipes??[]){line(recipe.title,item);line(recipe.text,item);}
          }
        }
        for(const d of r.doors){
          checkOwner(d.owner,path+' / переход #'+d.id);
          ref('scenes',d.to,path+' / переход '+d.name);rect(d.area,path);
          if(!d.name?.trim())fail(path,'Назовите переход.');
          if(d.when)condition(d.when,path+' / условие перехода');
        }
        const cards=new Set(),occupied=new Set(),plots=new Set(),prints=new Set();
        if((r.cards!==undefined||r.markers!==undefined)&&(!Array.isArray(r.cards)||!Array.isArray(r.markers)))
          fail(path,'Проверьте списки карточек и отметок экспозиции.');
        for(const card of r.cards||[]){
          if(!Number.isSafeInteger(card.id)||card.id<1||cards.has(card.id))fail(path,'Проверьте номера карточек экспозиции.');
          cards.add(card.id);
          if(!Array.isArray(card.sections))fail(path,'Проверьте разделы карточки.');
          if(card.board!==undefined && (r.art!=='exhibition'||!byId(boards,card.board)))
            fail(path,'Проверьте фотостенд истории #'+card.id+'.');
          if((card.board||card.cover!==undefined) && (!card.photos?.length||!card.photos.includes(cover(card))))
            fail(path,'Выберите снимок из фотографий истории #'+card.id+' для стенда.');
          if(card.group!==undefined)ref('groups',card.group,path+' / сюжет карточки #'+card.id);
          if(card.board){
            if(!card.group)fail(path,'Выберите сюжет для снимка в карточке #'+card.id+'.');
            if(plots.has(card.group))fail(path,'Сюжет «'+byId(p.groups,card.group).name+'» уже представлен на фотостенде.');
            if(prints.has(cover(card)))fail(path,'Снимок карточки #'+card.id+' уже представляет другой сюжет.');
            plots.add(card.group);prints.add(cover(card));
          }
          for(const part of [card,...card.sections]){
            const subject=path+' / история #'+card.id;
            condition(part.when,subject);line(part.title,subject);line(part.text,subject);checkPhotos(part.photos,subject);
            if(part.compare!==undefined && typeof part.compare!=='boolean')fail(subject,'Проверьте настройку сравнения снимков.');
            if(part.compare && part.photos.length<2)fail(subject,'Для сравнения выберите хотя бы два снимка.');
            const labels=part.compareLabels;
            if(labels!==undefined && (!Array.isArray(labels)||labels.length!==2||labels.some(label=>typeof label!=='string')))
              fail(subject,'Проверьте подписи двух кнопок сравнения снимков.');
          }
        }
        if(r.notes!==undefined && (!Array.isArray(r.notes)||r.notes.length>6||r.notes.some(id=>!cards.has(id))||new Set(r.notes).size!==r.notes.length))
          fail(path,'Выберите до шести разных историй для стенда записок.');
        for(const marker of r.markers||[]){
          if(!marker.name?.trim()||![marker.x,marker.y].every(n=>Number.isFinite(n)&&n>=0&&n<=100))fail(path,'Проверьте название и координаты отметки.');
          if(!Array.isArray(marker.cards)||!marker.cards.length||marker.cards.some(id=>!cards.has(id))||new Set(marker.cards).size!==marker.cards.length)fail(path,'Выберите истории для отметки «'+marker.name+'».');
        }
        for(const item of r.props){
          checkOwner(item.owner,path+' / предмет '+item.image);
          if(item.image==='seated-parking-plan')item.image='gazebo-parking-plan';
          choice(item.image,art.prop,path);
          if(item.image==='album-print')checkPhotos([item.print],path+' / отпечаток');
          else if(item.print!==undefined)fail(path,'Выберите изображение «Снимок из фотоальбома».');
          if(item.slot){
            if(r.art!=='exhibition'||!slotArea(item)||occupied.has(item.slot))fail(path,'Место экспоната недоступно или уже занято.');
            occupied.add(item.slot);
          }
          if(item.card && !cards.has(item.card))fail(path,'Проверьте ссылку предмета на карточку истории.');
          if(item.area)rect(item.area,path+' / область нажатия предмета');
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
        choice(r.avatar,art.portrait,path);line(r.idle,path);
        for(const a of r.placements){
          checkOwner(a.owner,path+' / размещение #'+a.id);
          if(a.stayUntilExit!==undefined && typeof a.stayUntilExit!=='boolean')fail(path,'Проверьте настройку размещения до выхода из сцены.');
          if(a.dialogOnly!==undefined && typeof a.dialogOnly!=='boolean')fail(path,'Проверьте показ аватара в диалоге.');
        }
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
        if(r.goals!==undefined){
          if(!Array.isArray(r.goals) || r.mode==='fact')fail(path,'Список целей доступен только у задания с диалогом.');
          const seen=new Set();
          for(const goal of r.goals){
            const label=path+' / цель №'+goal?.quest;
            ref('quests',goal?.quest,label);
            if(goal.quest===r.id || seen.has(goal.quest))fail(label,'Цель не должна повторяться или ссылаться на само задание.');
            if(byId(p.quests,goal.quest).group!==r.group)fail(label,'Выберите цель из этой истории.');
            if(typeof goal.text!=='string' || !goal.text.trim())fail(label,'Заполните подсказку для журнала.');
            checkText(goal.text,label);
            seen.add(goal.quest);
          }
        }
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
            checkPhotos(photos(b),np);
            const bp=b===n?np:np+' / ответ #'+b.id;
            line(b.phrase,bp);
            if(b.to!==0 && !own.has(b.to))fail(bp,'Переход должен вести в реплику этого диалога.');
            if(b!==n)condition(b.when,bp);
            if(b.rehearsal!==undefined && (b===n || typeof b.rehearsal!=='string'))fail(bp,'Проверьте задачу для репетиции ответа.');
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
    if(!ids.scenes.has(1)||byId(p.addresses,1)?.entry!==1 || p.addresses.filter(a=>a.entry===1).length!==1 ||
        byId(p.devices,1)?.kind!=='mail'||byId(p.devices,2)?.kind!=='sms')
      fail('Дом','Сохраните домашнюю сцену, один адрес дома, компьютер и телефон.');
    // В ранних проектах и контрольных городах блокнота ещё нет.
    if(p.devices.length!==2 && !(p.devices.length===3 && byId(p.devices,3)?.kind==='notebook') ||
        old && byId(old.devices,3)?.kind==='notebook' && !byId(p.devices,3))
      fail('Дом','Сохраните блокнот с номером 3.');
    return p;
  }
  function duplicate(p,type,row) {
    const copy=structuredClone(row);copy.id=take(p,type);copy.name+=' (копия)';
    if(type==='people')for(const rule of copy.placements)rule.id=take(p,'placements');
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
  return {types,art,album,photos,comparisonLabels,boards,cover,slots,slotArea,displayGroups,exhibition,empty,phrase,area,take,byId,targetType,dialogCondition,meetingPeople,placementRelations,placementIds,upgradePlacementIds,upgradeDraft,exerciseRows,overlaps,entities,
    ownerGroup,exerciseGroup,exerciseFact,placementOrder,choosePlacement,placementGroup:ownerGroup,presetRefs,placementImpact,planPlacement,addPlacement,storyScope,storyResults,validate,prepare,duplicate,playable,digits,browserProjectKey,readBrowserProject};
})();
if(typeof module!=='undefined') module.exports=TownModel;
