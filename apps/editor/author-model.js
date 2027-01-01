// Сравнение и применение не зависят от DOM. Входящие данные не получают доступ к профилю.
const AuthorModel=((M,D,order,storyCheck,operations)=>{
  'use strict';
  const copy=structuredClone;
  const uid=prefix=>prefix+'.'+crypto.randomUUID();
  const stable=o=>JSON.stringify(o,(_,v)=>v && typeof v==='object' && !Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  const same=(a,b)=>stable(a)===stable(b);
  const assert=(ok,text)=>{if(!ok)throw Error(text);};
  const get=(rows,id)=>rows.find(r=>r.id===id);
  const names={entry:'Запись',meaning:'Значение',translation:'Перевод',example:'Пример',voice:'Произношение',form:'Форма',
    topic:'Тема',synonym:'Синоним',homophone:'Омофон',training:'Задание тренажёра',option:'Вариант',board:'Поле',pair:'Пара',
    quest:'Задание',group:'История',address:'Адрес',person:'Персонаж',scene:'Сцена',photo:'Фотография',
    background:'Фон',node:'Реплика',answer:'Ответ',sms:'СМС',mail:'Письмо',flag:'Метка'};
  const world={group:'groups',address:'addresses',scene:'scenes',person:'people',quest:'quests',sms:'sms',mail:'mail',flag:'flags'};
  const fields={
    entry:'en groups voices slots',meaning:'voiceId formIds translations grammar topicIds level note parts disabled spellings',
    voice:'ipa say',translation:'ru display practice primary note exampleIds',form:'en voiceId alternatives features',
    topic:'name parentId',example:'en ru formId practice occurrence ruOccurrence bindings source markup',
    training:'choices.2 choices.3 cards translationIds exampleIds context formId',pair:'translationIds',board:'meaningIds title',
    option:'en ru',photo:'sha256 name',background:'sha256',node:'phrase.en phrase.ru phrase.hint phrase.say to photo',
    answer:'phrase.en phrase.ru phrase.say phrase.hint to',quest:'name journal when dialog',group:'name results',
    scene:'name doors props exercises',flag:'name owner',address:'name when',person:'name placements',synonym:'directions confirmed',homophone:'confirmed answer'
  };
  function sources(town){
    const rows=[];
    for(const [kind,list] of [['quest',town.quests],['sms',town.sms]]){
      for(const q of list)for(const n of q.dialog?.nodes??[]){
        const add=(a,answer)=>rows.push({...a.phrase,...(answer && typeof a.rehearsal==='string' && a.rehearsal.trim()?{rehearsal:a.rehearsal.trim()}:{}),
          id:[kind,q.id,n.id,answer].filter(x=>x!=null).join('/'),
          source:{kind,id:q.id,node:n.id,...(answer?{answer}:{})},speaker:answer?0:n.speaker,group:q.group,title:q.name});
        add(n);for(const a of n.answers)add(a,a.id);
      }
    }
    for(const q of town.mail)for(const [node,phrase] of [[1,q.subject],[2,q.body]])rows.push({
      ...phrase,id:'mail/'+q.id+'/'+node,source:{kind:'mail',id:q.id,node},speaker:q.person,group:q.group,title:q.name
    });
    return rows;
  }
  const sourceId=s=>[s.kind,s.id,s.node,s.answer].filter(x=>x!=null).join('/');
  // Виртуальная строка существует только в фильтрах редактора.
  const directTopic=id=>'@direct:'+id;
  function filterTopics(topics){
    const children=new Map();
    for(const t of topics)if(t.parentId){
      if(!children.has(t.parentId))children.set(t.parentId,[]);
      children.get(t.parentId).push(t);
    }
    return topics.flatMap(t=>{
      if(t.parentId)return [];
      const branch=[t,...(children.get(t.id)??[])];
      const id=directTopic(t.id);
      if(children.has(t.id))branch.push({id,parentId:t.id,name:'Без подтемы',filterLabel:t.name+' · Без подтемы'});
      return branch;
    });
  }
  // Одно значение может встретиться в нескольких репликах истории или в двух подтемах.
  // Счётчики и фильтрация используют одни и те же множества идентификаторов.
  function categoryIndex(state,lines){
    const d=state.dictionary,index=new Map(),valid=new Map();
    const entries=new Map(d.entries.map(e=>[e.id,e]));
    const parents=new Map(d.topics.map(t=>[t.id,t.parentId]));
    const branches=new Set(d.topics.map(t=>t.parentId).filter(Boolean));
    function include(type,key,m){
      const id=type+':'+key;
      if(!index.has(id))index.set(id,{entries:new Set(),meanings:new Set()});
      const category=index.get(id);
      category.entries.add(m.entryId);category.meanings.add(m.id);
    }
    for(const m of d.meanings){
      const entry=entries.get(m.entryId),group=entry && get(entry.groups,m.groupId);
      if(!group)continue;
      valid.set(m.id,m);
      include('role',group.role,m);
      include('level',m.level||'unknown',m);
      for(const id of m.topicIds){
        include('topic',id,m);
        const parent=parents.get(id);
        if(parent)include('topic',parent,m);
        else if(branches.has(id) && !m.topicIds.some(child=>parents.get(child)===id))include('topic',directTopic(id),m);
      }
    }
    for(const example of d.examples){
      const m=valid.get(example.meaningId);
      const line=example.source && lines.get(sourceId(example.source));
      if(m && line?.group!=null)include('story',line.group,m);
    }
    return index;
  }
  // Полный выбор ветки храним одним ID родителя. Поиск по названиям
  // и сворачивание веток не меняют состав выбора.
  function topicSelection(topics,values){
    const parents=new Map(),children=new Map(),selected=new Set(values);
    for(const t of topics)if(t.parentId){
      parents.set(t.id,t.parentId);
      if(!children.has(t.parentId))children.set(t.parentId,[]);
      children.get(t.parentId).push(t.id);
    }
    for(const [id,parent] of parents)if(selected.has(parent))selected.delete(id);
    function status(id){
      const checked=selected.has(id)||selected.has(parents.get(id));
      const partial=!checked && (children.get(id)??[]).some(child=>selected.has(child));
      return {checked,partial};
    }
    function toggle(id,on,available=()=>true){
      const parent=parents.get(id);
      if(!parent){
        for(const child of children.get(id)??[])selected.delete(child);
        if(on)selected.add(id);else selected.delete(id);
      }else{
        const siblings=children.get(parent);
        if(selected.delete(parent)){
          for(const child of siblings)if(available(child))selected.add(child);
        }
        if(on)selected.add(id);else selected.delete(id);
        if(on && siblings.every(child=>selected.has(child)||!available(child))){
          for(const child of siblings)selected.delete(child);
          selected.add(parent);
        }
      }
      return [...selected];
    }
    return {status,toggle};
  }
  function tables(state){
    const {dictionary:d,training:h,town:t}=state;
    const node=[...t.quests,...t.sms,...t.mail].flatMap(q=>q.dialog?.nodes??[]);
    const rows={entry:d.entries,meaning:d.meanings,example:d.examples,topic:d.topics,synonym:d.synonyms,homophone:d.homophones,
      form:d.entries.flatMap(e=>e.groups.flatMap(g=>g.forms)),voice:d.entries.flatMap(e=>e.voices),
      translation:d.meanings.flatMap(m=>m.translations),training:h.items,option:h.options,board:h.boards,pair:h.pairs,
      node,answer:node.flatMap(n=>n.answers),photo:M.album(t),background:t.scenes.map(s=>s.backdrop).filter(Boolean),
      avatar:M.art.portrait.map(id=>({id})),layer:M.art.person.map(id=>({id}))};
    for(const [key,name] of Object.entries(world))rows[key]=t[name];
    return rows;
  }
  const indexKey=r=>r.id??r.meaningId;
  const key=c=>c.type+':'+c.key;
  const target=c=>key(c)+(c.field?'.'+c.field:'');
  function clean(r,type){
    if (!r)return r;
    if (type==='photo'||type==='background'){const {data,resource,...rest}=r;return rest;}
    if (type==='scene'){const {backdrop,...rest}=r;return rest;}
    return r;
  }
  // При повторной загрузке прежнего пакета учитываем локально выданные ID.
  // Сравниваем запись целиком, не переносим ID по порядку строк.
  function samePerson(current,value){
    if(!current || !Array.isArray(value?.placements) || !value.placements.every(r=>r && r.id===undefined))return false;
    return same({...current,placements:current.placements.map(({id,...fields})=>fields)},value);
  }
  function locate(row,field){
    const parts=field.split('.'),last=parts.pop();
    const parent=parts.reduce((o,k)=>o?.[k],row);
    assert(parent && typeof parent==='object','Нет поля '+field);
    return {parent,last};
  }
  function compare(state,pack){
    const {p}=pack,rows=tables(state),ids=new Set(),keys=new Set();
    const deps=new Set(Object.entries(rows).flatMap(([name,list])=>list.map(r=>name+':'+indexKey(r))));
    for(const dep of p.dependencies)assert(deps.has(dep),'Нет зависимости '+dep);
    const changes=p.changes.map(c=>{
      assert(c && typeof c==='object','Некорректное предложение');
      assert(typeof c.id==='string' && c.id && !ids.has(c.id) && !keys.has(target(c)),'Повтор ID или цели '+target(c));
      assert(Object.hasOwn(names,c.type) && (typeof c.key==='string' && /^[a-zA-Z0-9._-]+$/.test(c.key) ||
        Number.isSafeInteger(c.key) && c.key>0) && Object.hasOwn(c,'value'),'Неверная цель '+key(c));
      assert(!['__proto__','prototype','constructor'].includes(c.key) &&
        (c.requires===undefined || Array.isArray(c.requires)),'Некорректный ID или зависимости '+key(c));
      ids.add(c.id);keys.add(target(c));
      const row=rows[c.type].find(r=>indexKey(r)===c.key);
      let current=clean(row,c.type),status;
      if(c.field!==undefined){
        assert(row && typeof c.field==='string' && fields[c.type]?.split(' ').includes(c.field),'Неизвестный объект или поле '+target(c));
        const {parent,last}=locate(row,c.field);
        current=parent[last]??null;
        status=same(current,c.value)?'same':!c.baseVersion?'unknown':same(current,c.base)?'update':'conflict';
      }else{
        assert(c.value && indexKey(c.value)===c.key && !['node','answer','form','translation','voice'].includes(c.type),
          'Для вложенной записи нужен родитель '+key(c));
        const unchanged=same(current,c.value) || (c.type==='person' && samePerson(current,c.value));
        status=!row?'add':unchanged?'same':'conflict';
      }
      return {c,current,status};
    });
    for(const {c} of changes){
      assert(!c.field || !keys.has(key(c)),'Объект предложен целиком и по полям '+key(c));
      for(const dep of c.requires??[])assert(ids.has(dep) && dep!==c.id,'Нет предложения '+dep);
    }
    return changes;
  }
  function counters(town,previous){
    const used={exercises:new Set(),exerciseOptions:new Set()};
    const live={exercises:new Set(),exerciseOptions:new Set()};
    M.exerciseRows(previous,(type,row)=>live[type].add(row.id));
    M.exerciseRows(town,(type,{id})=>{
      assert(Number.isSafeInteger(id) && id>0 && Number.isSafeInteger(id+1) && !used[type].has(id) &&
        (id>=(previous.next[type]??1) || live[type].has(id)),type+' · неверный, повторный или зарезервированный ID '+id);
      used[type].add(id);
      town.next[type]=Math.max(town.next[type]??1,id+1);
    });
    const bump=(table,list)=>{for(const r of list)town.next[table]=Math.max(town.next[table]||1,r.id+1);};
    for(const type of M.types)bump(type,town[type]);
    const nodes=[...town.quests,...town.sms,...town.mail].flatMap(q=>q.dialog?.nodes??[]);
    const answers=nodes.flatMap(n=>n.answers);
    bump('nodes',nodes);bump('answers',answers);
    bump('commands',[...nodes,...answers].flatMap(n=>n.commands??[]));
    bump('doors',town.scenes.flatMap(s=>s.doors));
    bump('results',M.storyResults(town));
  }
  function write(state,c,assets){
    const rows=tables(state),list=rows[c.type],i=list.findIndex(r=>indexKey(r)===c.key);
    let row=list[i];
    if(c.field){
      const {parent,last}=locate(row,c.field);
      if(c.value===null)delete parent[last];else parent[last]=copy(c.value);
    }else{
      const old=row;
      row=copy(c.value);
      if(c.type==='background'){
        const scene=get(state.town.scenes,c.key);
        assert(scene,'Нет сцены '+c.key);scene.backdrop=row;
      }else{
        if(c.type==='scene' && old?.backdrop)row.backdrop=old.backdrop;
        if(i===-1)list.push(row);else list[i]=row;
      }
    }
    if(['photo','background'].includes(c.type) && (!c.field||c.field==='sha256')){
      delete row.data;delete row.resource;
      if(row.sha256){
        const asset=assets.get(row.path);
        assert(asset && asset.sha256===row.sha256 && asset.data.startsWith(c.type==='photo'?'data:image/jpeg;':'data:image/png;'),
          'Нет проверенного изображения '+row.path);
        row.data=asset.data;
      }else assert(row.path,'Укажите путь изображения');
    }
  }
  function prepareImport(state,pack,choices,version=0){
    const report=compare(state,pack),next=copy(state),done=new Set(),pending=[];
    for(const item of report){
      const {c,status}=item;
      const decision=choices.get(c.id)??(['add','update'].includes(status)?'accept':'hold');
      item.decision=status==='same'?'same':decision;
      if(status==='same')done.add(c.id);
      else if(decision==='accept'||decision==='replace'){
        assert(decision==='replace'||['add','update'].includes(status),'Сначала разрешите конфликт '+key(c));
        pending.push(c);
      }
    }
    const accepted=pending.length;
    if(pack.p.kind==='full' && accepted)assert(accepted+done.size===report.length,'Примите историю целиком в черновик');
    if(accepted){
      if(pending.some(c=>c.type==='photo'))next.town.album=copy(M.album(next.town));
      while(pending.length){
        const i=pending.findIndex(c=>(c.requires??[]).every(id=>done.has(id)));
        assert(i>=0,'Сначала включите зависимые предложения или отложите привязку');
        const c=pending.splice(i,1)[0];
        write(next,c,pack.assets);
        done.add(c.id);
      }
      checkShape(next,state.town);
      M.placementIds(next.town,state.town,true);
      counters(next.town,state.town);
      sync(next);
    }
    const operation=accepted?operations.review(state.town,next.town,version):null;
    return {next,report,accepted,operation,version};
  }
  function commitImport(state,prepared,version){
    operations.checkVersion(prepared.version,version);
    const {operation,next}=prepared;
    if(operation)operations.commit(state.town,operation,version,next.town);
    return next;
  }
  function apply(state,pack,choices){
    const result=prepareImport(state,pack,choices);
    assert(!duplicates(result.next.dictionary).length,'Сначала разрешите совпадения значений');
    commitImport(state,result,0);
    return result;
  }
  // Пунктуация может менять смысл фразы. Сравниваем только заполненные поля.
  const normalize=s=>s?.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
  function duplicateTranslations(m){
    const groups=new Map();
    for(const tr of m.translations){
      const key=normalize(tr.ru);
      if(!key)continue;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(tr);
    }
    return [...groups.values()].filter(group=>group.length>1);
  }
  function duplicates(d){
    const entries=new Map(d.entries.map(e=>[e.id,e])),seen=new Map(),matches=[];
    const exceptions=new Set((d.meaningExceptions??[]).map(stable));
    for(const m of d.meanings){
      const e=entries.get(m.entryId),role=e && get(e.groups,m.groupId)?.role;
      const en=normalize(e?.en),ru=normalize(D.primary(m)?.ru);
      if(!en||!role||!ru)continue;
      const key=JSON.stringify([en,role,ru]);
      if(!seen.has(key))seen.set(key,[]);
      const prior=seen.get(key);
      for(const id of prior){
        if(id===m.id)continue;
        const exception={ids:[id,m.id].sort(),en,role,ru};
        if(!exceptions.has(stable(exception)))matches.push({keep:id,other:m.id,exception});
      }
      prior.push(m.id);
    }
    return matches;
  }
  // Решения принимает автор на копии. Пакет не может сам подтвердить исключение.
  function resolveDuplicate(state,match,decision){
    const next=copy(state),{dictionary:d,training:h}=next;
    const {keep,other,exception}=match;
    assert(duplicates(d).some(x=>same(x.exception,exception)) && same([keep,other].sort(),exception.ids),
      'Состав совпадения изменился');
    if(decision==='exception'){
      (d.meaningExceptions??=[]).push(copy(exception));
      return next;
    }
    assert(decision==='merge','Выберите способ обработки совпадения');
    const a=get(d.meanings,keep),b=get(d.meanings,other);
    const entry=get(d.entries,a.entryId),source=get(d.entries,b.entryId);
    assert(entry.kind===source.kind && same(entry.slots,source.slots),'Разные типы или позиции конструкций. Проверьте записи вручную.');
    const group=get(entry.groups,a.groupId),origin=get(source.groups,b.groupId);
    const union=(x=[],y=[])=>[...new Set([...x,...y])];
    const translations=new Map(),forms=new Map();
    const joinNotes=(x,y)=>{if(y.note && x.note!==y.note)x.note=[x.note,y.note].filter(Boolean).join('\n');};
    for(const tr of b.translations){
      const old=tr.primary?D.primary(a):a.translations.find(t=>normalize(t.ru)===normalize(tr.ru));
      if(!old){a.translations.push({...tr,primary:false});continue;}
      translations.set(tr.id,old.id);
      old.display||=tr.display;old.practice||=tr.practice;
      if(old.exampleIds && tr.exampleIds)old.exampleIds=union(old.exampleIds,tr.exampleIds);
      else delete old.exampleIds;
      joinNotes(old,tr);
    }
    const voice=id=>{
      if(!id || entry===source)return id;
      const v=get(source.voices,id);
      if(!v)return id;
      const prior=entry.voices.find(x=>x.ipa===v.ipa && x.say===v.say);
      if(prior)return prior.id;
      const added={...v,id:uid('voice')};entry.voices.push(added);return added.id;
    };
    if(!a.voiceId && b.voiceId)a.voiceId=voice(b.voiceId);
    for(const id of b.formIds){
      const f=get(origin.forms,id);
      assert(f,'Отсутствует форма '+id);
      let existing=group===origin?f:group.forms.find(x=>normalize(x.en)===normalize(f.en) && same(x.features,f.features));
      if(!existing){
        existing={...f,id:uid('form'),voiceId:voice(f.voiceId)};
        group.forms.push(existing);
      }else if(f.alternatives)existing.alternatives=union(existing.alternatives,f.alternatives);
      forms.set(id,existing.id);
    }
    a.formIds=union(a.formIds,forms.values());
    for(const k of ['topicIds','grammar','spellings'])if(b[k])a[k]=union(a[k],b[k]);
    if(!a.level && b.level)a.level=b.level;
    joinNotes(a,b);
    const redirect=row=>{
      if(row.meaningId!==other)return;
      row.meaningId=keep;
      if(row.formId)row.formId=forms.get(row.formId)??row.formId;
      if(row.translationId)row.translationId=translations.get(row.translationId)??row.translationId;
    };
    const ids=list=>[...new Set(list.map(id=>translations.get(id)??id))];
    for(const m of d.meanings)for(const part of m.parts??[])redirect(part);
    if(b.parts)a.parts=[...new Map([...(a.parts??[]),...b.parts].map(p=>[stable(p),p])).values()];
    for(const ex of d.examples){
      redirect(ex);
      for(const binding of Object.values(ex.bindings??{}))redirect(binding);
    }
    for(const row of [...d.homophones,...h.options])redirect(row);
    for(const link of d.synonyms){
      link.ends=link.ends.map(id=>id===other?keep:id);
      for(const dir of link.directions){
        if(dir.from===other)dir.from=keep;
        if(dir.translationIds)dir.translationIds=ids(dir.translationIds);
      }
    }
    d.synonyms=d.synonyms.filter(s=>s.ends[0]!==s.ends[1]);
    for(const list of [h.items,h.pairs]){
      const from=list.find(x=>x.meaningId===other),to=list.find(x=>x.meaningId===keep);
      if(!from)continue;
      from.translationIds=ids(from.translationIds);
      if(!to){redirect(from);continue;}
      to.translationIds=union(to.translationIds,from.translationIds);
      if(from.cards){
        to.cards=union(to.cards,from.cards);
        if(from.choices)to.choices={...from.choices,...to.choices};
        if(!to.context && from.context)to.context=from.context;
        if(to.choices)delete to.cardsOnlyReason;
      }
      list.splice(list.indexOf(from),1);
    }
    for(const board of h.boards){
      assert(!(board.meaningIds.includes(other)&&board.meaningIds.includes(keep)),
        'Оба значения входят в поле «'+board.title+'». Сначала замените одну пару.');
      board.meaningIds=board.meaningIds.map(id=>id===other?keep:id);
    }
    for(const row of h.materials??[])if(row.meaningId===other){
      assert(!h.materials.some(t=>t.meaningId===keep && t.exerciseId===row.exerciseId),'Сначала согласуйте материалы упражнения '+row.exerciseId);
      redirect(row);
      if(row.translationIds)row.translationIds=ids(row.translationIds);
    }
    h.ineligible=h.ineligible.filter(x=>x.meaningId!==other && !(x.meaningId===keep && h.items.some(t=>t.meaningId===keep)));
    d.meanings=d.meanings.filter(x=>x!==b);
    if(entry!==source && !d.meanings.some(m=>m.entryId===source.id))d.entries=d.entries.filter(e=>e!==source);
    if(d.meaningExceptions)d.meaningExceptions=d.meaningExceptions.filter(x=>!x.ids.includes(other));
    for(const alias of d.mergedMeanings??[])if(alias.to===other){
      alias.to=keep;
      for(const [id,value] of Object.entries(alias.translations))alias.translations[id]=translations.get(value)??value;
      for(const [id,value] of Object.entries(alias.forms??{}))alias.forms[id]=forms.get(value)??value;
    }
    (d.mergedMeanings??=[]).push({from:other,to:keep,translations:Object.fromEntries(translations),forms:Object.fromEntries(forms)});
    sync(next);
    return next;
  }
  // Ошибки содержимого можно разбирать в черновике. Неверный тип поля
  // отсекаем до замены состояния, чтобы карточка оставалась редактируемой.
  function checkShape({dictionary:d,training:h,town},previous){
    const array=Array.isArray;
    for(const g of town.groups)if(g.results!==undefined)assert(array(g.results) && g.results.every(r=>
      Number.isSafeInteger(r?.id) && typeof r.name==='string' && Number.isSafeInteger(r.source)),
      'Проверьте структуру результатов истории №'+g.id);
    const priorGames=new Map(previous.scenes.flatMap(s=>(s.exercises??[]).map(ex=>[ex.id,ex])));
    M.exerciseRows(town,(type,row)=>{
      const obj=v=>v && typeof v==='object' && !array(v);
      if(type==='exercises'){
        assert(obj(row.area) && obj(row.prompt) && obj(row.success) && obj(row.wrong) &&
          (!row.when || obj(row.when)) && (!row.visibleWhen || obj(row.visibleWhen)),
          'Проверьте структуру мини-игры №'+row.id);
        // Незатронутый незаконченный черновик не мешает импорту других карточек.
        const old=priorGames.get(row.id);
        if(!old || !same(old,row) || M.exerciseFact(previous,old))
          assert(M.exerciseFact(town,row),'Мини-игра №'+row.id+' · выберите факт победы из её истории.');
      }
      else assert(obj(row.phrase) && (!row.reaction || obj(row.reaction)) &&
        (row.recipes===undefined || array(row.recipes) && row.recipes.every(r=>obj(r?.title) && obj(r.text))),
        'Проверьте вариант мини-игры №'+row.id);
    });
    const strings=v=>array(v) && v.every(x=>typeof x==='string');
    for(const e of d.entries){
      assert(typeof e.en==='string' && ['word','phrase','pattern'].includes(e.kind) &&
        array(e.voices) && array(e.groups) && array(e.slots??[]),'Проверьте структуру записи '+e.id);
      for(const slot of e.slots??[])assert(strings(slot.meaningIds??[]) && strings(slot.topicIds??[]) &&
        array(slot.allowedFeatures??[]) && (slot.allowedFeatures??[]).every(strings),'Проверьте ограничения позиции '+slot.id);
      for(const g of e.groups)assert(array(g.forms) && g.forms.every(f=>typeof f.en==='string' &&
        strings(f.features) && strings(f.alternatives??[])),'Проверьте формы '+e.id);
    }
    for(const m of d.meanings)assert(strings(m.formIds) && strings(m.topicIds) && strings(m.grammar??[]) &&
      strings(m.spellings??[]) && strings(m.disabled??[]) && array(m.parts??[]) && array(m.translations) &&
      m.translations.every(t=>typeof t.ru==='string' && strings(t.exampleIds??[])),'Проверьте структуру значения '+m.id);
    for(const s of d.synonyms)assert(strings(s.ends) && s.ends.length===2 && array(s.directions) &&
      s.directions.every(dir=>strings(dir.translationIds??[]) && strings(dir.contextIds??[])),'Проверьте связь '+s.id);
    for(const item of h.items)assert(strings(item.translationIds) && strings(item.cards) &&
      Object.values(item.choices??{}).every(strings),'Проверьте материал '+item.meaningId);
    for(const pair of h.pairs)assert(strings(pair.translationIds),'Проверьте пару '+pair.meaningId);
    for(const board of h.boards)assert(strings(board.meaningIds),'Проверьте поле '+board.id);
  }
  function byKey(rows,key){
    const map=new Map();
    for(const row of rows){
      const id=key(row);
      if(!map.has(id))map.set(id,[]);
      map.get(id).push(row);
    }
    return map;
  }
  // Индексы живут только в открытой мастерской и содержат ссылки на строки.
  // После добавления, удаления или смены владельца строим их заново.
  function indexes(state){
    const d=state.dictionary,rows=tables(state),by={},owners=new Map();
    for(const [type,list] of Object.entries(rows)){
      const map=by[type]=new Map();
      for(const row of list)if(!map.has(indexKey(row)))map.set(indexKey(row),row);
    }
    const lines=new Map(sources(state.town).map(l=>[l.id,l]));
    const meanings=byKey(d.meanings,m=>m.entryId),examples=byKey(d.examples,e=>e.meaningId);
    const bySource=byKey(d.examples.filter(e=>e.source),e=>sourceId(e.source));
    const dependents=new Map();
    const link=(key,id)=>{
      if(!key)return;
      if(!dependents.has(key))dependents.set(key,new Set());
      dependents.get(key).add(id);
    };
    for(const m of d.meanings){
      for(const tr of m.translations)owners.set('translation:'+tr.id,m.entryId);
      for(const part of m.parts??[])link(by.meaning.get(part.meaningId)?.entryId,m.entryId);
    }
    for(const e of d.entries){
      for(const v of e.voices)owners.set('voice:'+v.id,e.id);
      for(const g of e.groups)for(const f of g.forms)owners.set('form:'+f.id,e.id);
    }
    for(const e of d.examples)for(const binding of Object.values(e.bindings??{}))
      link(by.meaning.get(binding?.meaningId)?.entryId,by.meaning.get(e.meaningId)?.entryId);
    function entryOf(c){
      if(c.type==='entry')return c.key;
      if(['translation','form','voice'].includes(c.type))return owners.get(key(c));
      return by.meaning.get(c.type==='example'?by.example.get(c.key)?.meaningId:c.key)?.entryId;
    }
    function card(id){
      const entry=by.entry.get(id),items=meanings.get(id)??[];
      const ids=new Set(items.map(m=>m.id));
      return {entries:entry?[entry]:[],meanings:items,examples:items.flatMap(m=>examples.get(m.id)??[]),
        homophones:d.homophones.filter(h=>ids.has(h.meaningId)),synonyms:d.synonyms.filter(s=>s.ends.some(id=>ids.has(id)))};
    }
    const terms=new Map();
    function match(m,q,scope,raw=q){
      if(!q)return {rank:0,reason:''};
      const e=by.entry.get(m.entryId),group=e && get(e.groups,m.groupId);
      if(!group)return {rank:4};
      if(!terms.has(m.id)){
        const ex=examples.get(m.id)??[];
        const ids=[e.id,m.id,m.groupId,m.voiceId,...m.formIds,...m.translations.map(t=>t.id),...ex.map(x=>x.id)];
        const fields=[['Заголовок',e.en],['ID',e.id],['ID',m.id],...m.translations.map(t=>['Перевод',t.ru]),
          ...group.forms.filter(f=>m.formIds.includes(f.id)).flatMap(f=>[f.en,...(f.alternatives??[])].map(v=>['Форма',v])),
          ...(m.spellings??[]).map(v=>['Написание',v]),...ex.flatMap(x=>{
            const line=x.source && lines.get(sourceId(x.source));
            return [x.en,x.ru,line?.en,line?.ru].filter(Boolean).map(v=>['Пример',v]);
          })];
        terms.set(m.id,{ids,fields:fields.map(([kind,value])=>[kind,value,D.norm(value||'')])});
      }
      const {ids,fields}=terms.get(m.id);
      if(scope==='id')return ids.includes(raw)?{rank:0,reason:'ID · '+raw}:{rank:4};
      let rank=4,reason='';
      for(const [kind,value,v] of fields){
        if(scope==='examples' && kind!=='Пример')continue;
        const score=v===q?0:v.startsWith(q)?1:v.includes(q)?2:4;
        if(score<rank){rank=score;reason=kind+' · '+value;}
        if(!rank)break;
      }
      return {rank,reason};
    }
    const invalidate=id=>{for(const m of meanings.get(id)??[])terms.delete(m.id);};
    return {training:state.training,match,invalidate,rows,by,lines,meanings,examples,bySource,entryOf,card,dependents};
  }
  // Для ввода в поле сравниваем с сохранённой копией только одну запись.
  function fieldChanges(before,after,id){
    const subset=ix=>{
      const dictionary=ix.card(id),h=ix.training;
      const ids=new Set(dictionary.meanings.map(m=>m.id)),owned=row=>ids.has(row.meaningId);
      const items=h.items.filter(owned),used=new Set(items.flatMap(r=>Object.values(r.choices??{}).flat()));
      return {dictionary,training:{items,pairs:h.pairs.filter(owned),boards:h.boards.filter(b=>b.meaningIds.some(id=>ids.has(id))),
        options:h.options.filter(o=>owned(o)||used.has(o.id)),materials:h.materials?.filter(owned)}};
    };
    return entryChanges(subset(before),subset(after)).get(id);
  }
  function sync(state,ix){
    const {dictionary:d,training:h}=state;
    const meanings=ix?.by.meaning??new Map(d.meanings.map(m=>[m.id,m]));
    const examples=ix?.examples??byKey(d.examples,e=>e.meaningId);
    for(const item of h.items){
      const m=meanings.get(item.meaningId);
      if(!m)continue;
      const allowed=m.translations.filter(t=>t.practice);
      const main=allowed.find(t=>t.primary);
      item.translationIds=[...new Set([main?.id,...item.translationIds.filter(id=>get(allowed,id))].filter(Boolean))];
      item.exampleIds=(examples.get(m.id)??[]).filter(e=>e.source && e.practice!==false).map(e=>e.id);
    }
  }
  function owner(state,c){
    const d=state.dictionary;
    if(c.type==='entry')return c.key;
    if(c.type==='voice'||c.type==='form')return d.entries.find(e=>e.voices.some(v=>v.id===c.key)||e.groups.some(g=>get(g.forms,c.key)))?.id;
    const meaning=c.type==='translation'?d.meanings.find(m=>get(m.translations,c.key)):
      get(d.meanings,c.type==='example'?get(d.examples,c.key)?.meaningId:c.key);
    return meaning?.entryId;
  }
  // Ручное создание заранее добавляет поля форм. Не публикуем пустые заготовки,
  // снятые у всех значений, но оставляем их доступными до публикации.
  function unusedForms(state,live){
    const {dictionary:d,training:h}=state;
    const reserved=new Set(d.meanings.flatMap(m=>[...m.formIds,...(m.parts??[]).map(p=>p.formId)]));
    for(const row of [...d.examples,...d.homophones,...h.items,...(h.materials??[])]){
      reserved.add(row.formId);
      for(const binding of Object.values(row.bindings??{}))reserved.add(binding?.formId);
    }
    const ids=new Set();
    for(const e of d.entries)for(const g of e.groups)for(const f of g.forms)
      if(typeof f.id==='string' && f.id.startsWith('local.') && !f.en?.trim() && !f.alternatives?.length && !reserved.has(f.id))ids.add(f.id);
    if(ids.size && live)for(const e of live.dictionary.entries)
      for(const g of e.groups)for(const f of g.forms)ids.delete(f.id);
    return ids;
  }
  function missingPresets(town){
    const ids=Object.fromEntries(['quests','sms','mail','flags'].map(type=>[type,new Set(town[type].map(r=>r.id))]));
    const missing=[];
    for(const preset of town.testHistories??[]){
      for(const [field,type] of Object.entries(M.presetRefs)){
        for(const target of preset[field]??[])if(!ids[type].has(target))
          missing.push({id:preset.id,name:preset.name,field,type,target});
      }
    }
    return missing;
  }
  // Для удаления показываем только связи, которые исчезнут именно от этого действия.
  function removalImpact(before,after,dictionary){
    const remaining=new Set(sources(after).map(l=>l.id)),counts=new Map();
    for(const e of dictionary.examples)if(e.source){
      const id=sourceId(e.source);
      counts.set(id,(counts.get(id)??0)+1);
    }
    const removed=sources(before).filter(l=>!remaining.has(l.id) && counts.has(l.id));
    return {
      sources:removed.map(l=>({...l,count:counts.get(l.id)})),
      lost:order.lostEntries(before,after),
      presets:missingPresets(after).filter(r=>get(before[r.type],r.target))
    };
  }
  function inspect(state,live,ix=indexes(state),cache){
    const {dictionary:d,training:h,town:t}=state,{rows,lines,by,examples}=ix,issues=[];
    const reuse=(part,id,changed)=>{
      if(!cache)return false;
      if(!cache[part])cache[part]=new Map();
      const saved=cache[part];
      if(!changed && saved.has(id)){
        issues.push(...saved.get(id));return true;
      }
      saved.set(id,[]);
      active=saved.get(id);
      return false;
    };
    let active;
    const changed=id=>!cache?.changed || cache.changed.has(id);
    const add=(level,type,key,field,message,entryId,meaningId)=>{
      const item={id:[type,key,field].join('.'),type,key,field,level,message,entryId,meaningId};
      item.entryId??=ix.entryOf(item);
      active?.push(item);
      issues.push(item);
    };
    if(!reuse('global','ids',cache?.town))for(const [type,list] of Object.entries(rows)){
      const ids=new Set();
      for(const row of list){
        const id=indexKey(row);
        if(!id || ids.has(id))add('critical',type,id,'id','Отсутствует или повторяется ID');
        ids.add(id);
      }
    }
    if(!reuse('global','matches',cache?.changed?.size))for(const {other,exception} of duplicates(d)){
      const m=by.meaning.get(other);
      add('critical','meaning',other,'duplicate','Совпадают заголовок, часть речи и перевод «'+exception.ru+'». Объедините значения или подтвердите исключение.',m.entryId,other);
    }
    const markedSources=new Set();
    for(const e of d.examples){
      const m=by.meaning.get(e.meaningId);
      if(reuse('example',e.id,changed(m?.entryId)))continue;
      if(!m || e.formId && !m.formIds.includes(e.formId))add('critical','example',e.id,'meaningId','Не найдены значение или форма',m?.entryId,m?.id);
      const line=e.source && lines.get(sourceId(e.source));
      const invalidMarkup=e.markup!==undefined && (e.source || !D.practiceHighlights(e));
      if(!e.en || invalidMarkup || (e.source? !line || !D.highlights(line,e):!e.ru))
        add('critical','example',e.id,'en','Проверьте пример «'+e.en+'» и номер вхождения'+
          (e.source?' · '+sourceId(e.source):' в исходном тексте'),m?.entryId,m?.id);
      if(e.source){
        const key=sourceMarkKey(e);
        if(markedSources.has(key))add('critical','example',e.id,'occurrence','Вхождение уже связано с этим значением',m?.entryId,m?.id);
        markedSources.add(key);
      }
    }
    const unused=unusedForms(state,live);
    for(const e of d.entries){
      if(reuse('entry',e.id,changed(e.id)))continue;
      if(!e.en?.trim() || !ix.meanings.has(e.id))add('critical','entry',e.id,'en','Заполните заголовок и добавьте значение');
      for(const v of e.voices)if(!v.ipa?.trim())add('warning','voice',v.id,'ipa','Нет транскрипции en-US',e.id);
      for(const g of e.groups)for(const f of g.forms)if(!unused.has(f.id) && (!f.en?.trim() || !get(e.voices,f.voiceId)))
        add('critical','form',f.id,'en','Не заполнена форма или её произношение',e.id);
    }
    const slotTables={meanings:by.meaning,entries:by.entry,forms:by.form,topics:by.topic};
    for(const m of d.meanings){
      if(reuse('meaning',m.id,changed(m.entryId)))continue;
      const e=by.entry.get(m.entryId),g=e && get(e.groups,m.groupId);
      const problem=(field,message,level='critical')=>add(level,'meaning',m.id,field,message,m.entryId,m.id);
      if(!g || m.formIds.some(id=>!get(g.forms,id)) || m.voiceId && !get(e.voices,m.voiceId))problem('groupId','Проверьте грамматическую группу, формы и голос');
      else if(e.kind==='word' && !m.formIds.length)problem('groupId','Выберите хотя бы одну форму слова');
      if(!m.topicIds.length || m.topicIds.some(id=>!by.topic.get(id)))problem('topicIds','Выберите существующую тему');
      if(m.translations.filter(tr=>tr.primary).length!==1 || m.translations.some(tr=>!tr.ru?.trim()))problem('translations','Нужны переводы и один основной вариант');
      const repeats=duplicateTranslations(m);
      if(repeats.length){
        const words=repeats.map(([tr])=>'«'+tr.ru.trim()+'»').join(', ');
        problem('duplicateTranslations','В значении «'+(e?.en||m.id)+'» '+(repeats.length===1?'повторяется перевод ':'повторяются переводы ')+words+'. Исправьте или удалите повторы.');
      }
      if(m.translations.some(tr=>tr.exampleIds?.some(id=>by.example.get(id)?.meaningId!==m.id)))
        problem('translations','Проверьте привязку перевода к примерам');
      if(!examples.has(m.id))problem('examples','Добавьте пример употребления','recommendation');
      if(m.parts?.some(part=>!by.meaning.get(part.meaningId)||!e?.en.includes(part.en)))problem('parts','Проверьте состав выражения');
      if(e?.kind==='pattern' && (!e.slots?.length || e.slots.some(slot=>
        slot.topicIds?.some(id=>!slotTables.topics.has(id)) || slot.meaningIds?.some(id=>!slotTables.meanings.has(id))) ||
        examples.get(m.id)?.some(x=>!D.filled(slotTables,e,m,x))))problem('slots','Проверьте позиции, темы и подстановки');
    }
    active=null;
    for(const link of d.synonyms){
      const m=by.meaning.get(link.ends[0])??by.meaning.get(link.ends[1]);
      if(link.ends.some(id=>!by.meaning.get(id)) || link.ends[0]===link.ends[1])
        add('critical','synonym',link.id,'ends','Проверьте значения синонимов',m?.entryId,m?.id);
      const seen=new Set();
      for(const dir of link.directions){
        const from=by.meaning.get(dir.from);
        if(!from || !link.ends.includes(dir.from) || seen.has(dir.from) ||
          dir.translationIds?.some(id=>!get(from.translations,id)) ||
          dir.contextIds?.some(id=>!examples.get(from.id)?.some(x=>x.source && x.id===id))){
          add('critical','synonym',link.id,'directions','Проверьте направления, контексты и переводы синонимов',m?.entryId,m?.id);
          break;
        }
        seen.add(dir.from);
      }
    }
    const choiceTables={...slotTables,synonyms:d.synonyms,
      groups:new Map(d.entries.flatMap(e=>e.groups.map(g=>[g.id,g]))),
      translations:new Map(d.meanings.flatMap(m=>m.translations.map(t=>[t.id,{...t,meaningId:m.id}]))),
      items:by.training,options:by.option};
    for(const item of h.items){
      const m=choiceTables.meanings.get(item.meaningId);
      if(!m){add('critical','training',item.meaningId,'meaningId','Не найдено значение');continue;}
      const entry=choiceTables.entries.get(m.entryId);
      if(!entry || !get(entry.groups,m.groupId))continue;
      if(item.formId && !m.formIds.includes(item.formId))
        add('error','training',m.id,'formId','Выберите доступную форму для заданий',m.entryId,m.id);
      if(!item.choices)continue;
      const row=D.lexeme(entry,m,examples.get(m.id));
      for(const id of ['2','3']){
        if(m.disabled?.includes(id))continue;
        if(!D.choiceOptions(choiceTables,row,item.choices[id]))
          add('error','training',m.id,'choices.'+id,'№ '+id+' · нужны три разных неверных варианта той же части речи. Проверьте формы, переводы и синонимы.',m.entryId,m.id);
      }
    }
    for(const link of d.homophones){
      const m=by.meaning.get(link.meaningId);
      if(!m || !link.answer?.trim() || link.formId && !m.formIds.includes(link.formId) ||
        link.exampleId && by.example.get(link.exampleId)?.meaningId!==m.id)
        add('critical','homophone',link.id,'answer','Проверьте значение, написание, форму и контекст омофона',m?.entryId,link.meaningId);
    }
    for(const pair of h.pairs){
      const m=by.meaning.get(pair.meaningId);
      const item=choiceTables.items.get(pair.meaningId);
      if(!m || !pair.translationIds.length || pair.translationIds.some(id=>!get(m.translations,id)?.practice || !item?.translationIds.includes(id)))
        add('error','pair',pair.meaningId,'translationIds','Проверьте переводы пары',m?.entryId,m?.id);
    }
    for(const board of h.boards)if(board.meaningIds.length!==5 || new Set(board.meaningIds).size!==5 ||
      board.meaningIds.some(id=>!by.pair.has(id)))
      add('error','board',board.id,'meaningIds','Для поля нужны пять разных пар');
    if(reuse('global','story',cache?.town))return issues;
    for(const row of [...rows.background,...rows.photo])if(row.path && !row.data && !row.resource)
      add('critical',rows.photo.includes(row)?'photo':'background',row.id,'sha256','Ожидается файл '+row.path);
    const broken=[];
    for(const [kind,items] of [['quest',t.quests],['sms',t.sms]]){
      for(const q of items)if(q.dialog){
        const valid=new Set(q.dialog.nodes.map(n=>n.id));
        for(const node of q.dialog.nodes)for(const link of [node,...node.answers]){
          if(link.to===0 || valid.has(link.to))continue;
          const answer=link!==node;
          add('critical',answer?'answer':'node',link.id,'to',
            q.name+' · '+(answer?'Ответ ':'Реплика ')+link.id+' ведёт к отсутствующей реплике '+link.to);
          const source={kind,id:q.id,node:node.id,...(answer?{answer:link.id}:{})};
          issues.at(-1).source=source;
          broken.push(source);
        }
      }
    }
    // Проверяем остальные правила на копии с уже учтёнными обрывами.
    const check=copy(t);
    for(const s of broken){
      const node=get(get(s.kind==='quest'?check.quests:check.sms,s.id).dialog.nodes,s.node);
      (s.answer?get(node.answers,s.answer):node).to=0;
    }
    try{M.validate(check,undefined,true);}catch(error){
      add('critical','project','town','dialog',error.message);
      return issues;
    }
    const analysis=broken.length?null:order.analyze(check,{},false);
    if(live?.town && analysis && live.town!==t){
      for(const row of order.lostEntries(live.town,check,analysis)){
        const type={quests:'quest',scenes:'scene',sms:'sms',mail:'mail'}[row.type];
        const conflict=analysis.entries.get(row.type+'/'+row.id)?.placementConflicts?.find(c=>c.blocked);
        add('critical',type,row.id,'reachability',
          'Пропал путь к шагу «'+row.title+'» ('+row.kind+' №'+row.number+'). '+
          (conflict?'Выигрывает другое размещение · '+conflict.message+'.':'Проверьте условия открытия, команды и доступ к сцене.'));
        Object.assign(issues.at(-1),{cardType:row.type,story:row.group,part:row.part});
      }
    }
    if(analysis)for(const issue of storyCheck.inspect(check,analysis)){
      const {type,id,group,part,level,code,message}=issue;
      if((code==='unreachable' || code==='placement' && level==='critical') &&
        issues.some(i=>i.field==='reachability' && i.cardType===type && i.key===id && (i.part??'when')===part))continue;
      add(level,{quests:'quest',scenes:'scene',sms:'sms',mail:'mail'}[type],id,'story.'+code+'.'+part,message);
      Object.assign(issues.at(-1),{cardType:type,story:group,part});
    }
    for(const ref of missingPresets(check)){
      const type={quests:'Задание',sms:'СМС',mail:'Письмо',flags:'Метка'}[ref.type];
      add('critical','project',ref.id,'testHistories.'+ref.field+'.'+ref.target,
        'В предыстории «'+ref.name+'» осталась ссылка на удалённую карточку «'+type+' №'+ref.target+'».');
    }
    return issues;
  }
  // Узкий путь разрешён только для текстовых полей при неизменных ID.
  // Структурные операции, импорт и публикация всегда проходят полную проверку.
  function reviewer(){
    let cache,ix,issues,prior,base,fields=new Set(),town=false;
    function reset(){cache=ix=issues=undefined;fields.clear();town=false;}
    function update(state,live){
      if(prior!==state || live!==base)reset();
      if(issues && !town && !fields.size)return {issues,ix};
      if(!ix || town){
        const old=ix;
        ix=indexes(state);
        if(old)for(const [id,rows] of ix.bySource)if(!same(old.lines.get(id),ix.lines.get(id)))
          for(const row of rows)fields.add(ix.by.meaning.get(row.meaningId)?.entryId);
      }
      for(const id of fields)for(const owner of ix.dependents.get(id)??[])fields.add(owner);
      if(!cache)cache={};
      for(const id of fields)ix.invalidate(id);
      cache.town=town;
      cache.changed=fields;
      // Уже при первом обходе нельзя брать сохранённый результат одноимённой строки.
      if(Object.keys(ix.by).some(type=>ix.by[type].size!==ix.rows[type].length))cache=undefined;
      issues=inspect(state,live,ix,cache);
      prior=state;base=live;town=false;fields=new Set();
      return {issues,ix};
    }
    return {reset,update,field:id=>fields.add(id),story:()=>{town=true;}};
  }
  function cardSection({type,field}){
    if(field==='id')return 'info';
    if(type==='voice'||type==='form'||field==='groupId')return 'forms';
    if(type==='example'||field==='examples')return 'examples';
    if(type==='synonym'||type==='homophone')return 'links';
    if(type==='training'||type==='pair'||type==='board')return 'training';
    if(field==='topicIds')return 'topics';
    if(field==='slots'||field==='parts')return 'special';
    return 'properties';
  }
  function issueState(state,issue){
    const choice=state.decisions?.[issue.id];
    if(!choice)return 'active';
    if(choice.state==='until' && choice.snapshot!==stable(current(state,issue)))return 'active';
    return choice.state;
  }
  function current(state,issue){
    const row=tables(state)[issue.type]?.find(x=>indexKey(x)===issue.key);
    return clean(row,issue.type);
  }
  function exampleHighlights(entry,example,line){
    if(example.source)return line?[D.highlights(line,example)].filter(Boolean):[];
    if(example.markup!=null)return D.practiceHighlights(example)??[];
    // У учебного примера поля en и ru содержат целые предложения.
    // Выделяем только однозначное вхождение связанной формы или выражения.
    const form=example.formId && get(entry.groups.flatMap(g=>g.forms),example.formId);
    let fragment=example.formId?form?.en:entry.en;
    if(entry.kind==='pattern'){
      if(!example.bindings || !entry.slots.every(s=>example.bindings[s.id]?.en))return [];
      fragment=entry.en.replace(/\{([^{}]+)\}/g,(_,id)=>example.bindings[id]?.en??'');
    }
    if(!fragment?.trim() || !example.en)return [];
    const literal=fragment.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&');
    const word=String.raw`[\p{L}\p{M}\p{N}'’\-]`;
    const pattern=new RegExp('(?<!'+word+')'+literal+'(?!'+word+')','giu');
    const hit=pattern.exec(example.en);
    if(!hit || pattern.exec(example.en))return [];
    return [{en:{start:hit.index,end:hit.index+hit[0].length},ru:null}];
  }
  function setTranslationExample(tr,examples,id,enabled){
    const ids=examples.map(x=>x.id);
    const selected=new Set(tr.exampleIds??ids);
    if(enabled)selected.add(id);else selected.delete(id);
    // Отсутствие ограничения распространяется и на будущие примеры.
    // Пустой список, напротив, не разрешает ни одного примера.
    if(ids.length && selected.size===ids.length && ids.every(key=>selected.has(key)))delete tr.exampleIds;
    else tr.exampleIds=[...selected];
  }
  function sourceMarkKey(e){
    return JSON.stringify([sourceId(e.source),e.meaningId,e.en,e.occurrence??1]);
  }
  function checkSourceMark(d,line,example,mark){
    assert(line && D.highlights(line,mark),'Проверьте фрагменты и номера вхождений');
    const key=sourceMarkKey({...example,...mark});
    assert(!d.examples.some(x=>x.source && x.id!==example.id && sourceMarkKey(x)===key),
      'Это вхождение уже связано с выбранным значением');
  }
  function removeExample(d,example){
    const index=d.examples.indexOf(example);
    if(index<0)return;
    const m=get(d.meanings,example.meaningId);
    for(const tr of m?.translations??[])if(tr.exampleIds)
      tr.exampleIds=tr.exampleIds.filter(id=>id!==example.id);
    d.examples.splice(index,1);
  }
  // Считаем прямые ссылки. Один список переводов может обслуживать несколько упражнений.
  function translationLinks(training,id){
    const links=[];
    const uses=row=>row.translationIds?.includes(id);
    for(const row of training.items)if(uses(row))links.push({kind:'item',row});
    for(const row of training.pairs)if(uses(row))links.push({kind:'pair',row});
    for(const row of training.options)if(row.translationId===id)links.push({kind:'option',row});
    for(const row of training.materials??[])if(row.translationId===id || uses(row) || row.settings?.translationIds?.includes(id))
      links.push({kind:'material',row});
    return links;
  }
  function translationInTraining(training,id){
    return translationLinks(training,id).length>0;
  }
  function replaceTranslationLink(row,from,to){
    if(row.translationId===from)row.translationId=to;
    for(const target of [row,row.settings])if(target?.translationIds?.includes(from))
      target.translationIds=[...new Set(target.translationIds.map(id=>id===from?to:id))];
  }
  // До следующего открытия значения держим сверху тот перевод, который был
  // основным при входе. После отмены правок объекты могут замениться, ID остаются.
  function cardTranslations(m,previous){
    const firstId=previous?.meaningId===m.id?previous.firstId:D.primary(m)?.id;
    const rows=m.translations.slice();
    const index=rows.findIndex(t=>t.id===firstId);
    if(index>0)rows.unshift(...rows.splice(index,1));
    return {meaningId:m.id,firstId,rows};
  }
  // Запомненный выбор учитываем только среди одинаково точных совпадений.
  function preferredMeaning(items,previous){
    let best;
    for(const item of items){
      if(!best || item.rank<best.rank || (item.rank===best.rank && item.m.id===previous))best=item;
    }
    return best?.m;
  }
  function reviewNeighbors(rows,current,mode,lastMeaning={},previousOrder=[]){
    if(!rows.length || !current)return {};
    const byMeaning=mode==='meanings';
    const targets=byMeaning?rows.flatMap(row=>row.items.map(i=>i.m)):
      rows.map(row=>preferredMeaning(row.items,lastMeaning[row.e.id]));
    const key=m=>byMeaning?m.id:m.entryId;
    const index=targets.findIndex(m=>key(m)===key(current));
    if(index<0){
      // После правки текущее значение могло исчезнуть из выборки.
      const old=previousOrder.findIndex(m=>key(m)===key(current));
      if(old>=0){
        const available=new Map(targets.map(m=>[key(m),m]));
        function nearest(direction){
          for(let i=old+direction;i>=0 && i<previousOrder.length;i+=direction){
            const found=available.get(key(previousOrder[i]));
            if(found)return found;
          }
        }
        return {previous:nearest(-1),next:nearest(1)};
      }
      return {next:targets[0]};
    }
    return {previous:targets[index-1],next:targets[index+1]};
  }
  function entryMeaning(d,id,previous,issue){
    const entry=get(d.entries,id);
    if(!entry)return;
    const meanings=d.meanings.filter(m=>m.entryId===id);
    const related=m=>{
      if(issue?.meaningId)return m.id===issue.meaningId;
      if(issue?.type==='form')return m.formIds.includes(issue.key);
      if(issue?.type==='voice')return m.voiceId===issue.key || get(entry.groups,m.groupId)?.forms
        .some(f=>m.formIds.includes(f.id) && f.voiceId===issue.key);
      if(issue?.type==='homophone')return m.id===get(d.homophones,issue.key)?.meaningId;
      if(issue?.type==='synonym')return get(d.synonyms,issue.key)?.ends.includes(m.id);
      return false;
    };
    return preferredMeaning(meanings.map(m=>({m,rank:related(m)?0:1})),previous);
  }
  // Сравниваем содержимое записей с сохранённой редакцией. История, статусы и
  // время последнего редактирования остаются в проекте, но не меняют счётчик.
  function entryChanges(base,state){
    const changes=new Map();
    const mark=(id,label)=>{
      if(!id)return;
      if(!changes.has(id))changes.set(id,new Set());
      changes.get(id).add(label);
    };
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)||same(a,b);
    function compare(before,after,visit){
      const old=new Map(before.map(r=>[indexKey(r),r]));
      for(const row of after){
        const previous=old.get(indexKey(row));
        if(!equal(previous,row))visit(previous,row);
        old.delete(indexKey(row));
      }
      for(const previous of old.values())visit(previous,undefined);
    }
    function fields(id,a,b,labels,fallback){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
        if(!equal(a[k],b[k]))mark(id,labels[k]||fallback);
      }
    }
    const d=state.dictionary,prior=base.dictionary;
    compare(prior.entries,d.entries,(a,b)=>{
      if(!a||!b)return mark((a||b).id,a?'Удаление записи':'Новая запись');
      const {voices:oldVoices,...before}=a,{voices,...after}=b;
      fields(b.id,before,after,{en:'Заголовок',kind:'Тип записи',groups:'Грамматические группы и формы',
        slots:'Позиции конструкции'},'Свойства записи');
      compare(oldVoices,voices,(v,w)=>{
        if(!v||!w)mark(b.id,'Произношение');
        else fields(b.id,v,w,{ipa:'Транскрипция',say:'Текст для синтеза'},'Произношение');
      });
    });
    compare(prior.meanings,d.meanings,(a,b)=>{
      if(!a||!b)return mark((a||b).entryId,a?'Удаление значения':'Новое значение');
      if(a.entryId!==b.entryId)mark(a.entryId,'Перенос значения');
      fields(b.entryId,a,b,{groupId:'Часть речи',voiceId:'Произношение',formIds:'Формы',grammar:'Грамматика',
        translations:'Переводы',topicIds:'Темы',parts:'Состав выражения',note:'Пометка значения',
        spellings:'Другие написания',disabled:'Доступность упражнений',level:'Уровень'},'Свойства значения');
    });
    const owners=new Map([...prior.meanings,...d.meanings].map(m=>[m.id,m.entryId]));
    const byMeaning=(a,b,name)=>compare(a,b,(before,after)=>{
      for(const row of [before,after])if(row)mark(owners.get(row.meaningId),name);
    });
    byMeaning(prior.examples,d.examples,'Примеры и разметка');
    byMeaning(prior.homophones,d.homophones,'Омофоны');
    compare(prior.synonyms,d.synonyms,(a,b)=>{
      for(const id of [...(a?.ends??[]),...(b?.ends??[])])mark(owners.get(id),'Синонимы');
    });
    const h=state.training,old=base.training;
    compare(old.items,h.items,(a,b)=>{
      const id=owners.get((a||b).meaningId);
      if(!a||!b)return mark(id,'Материалы упражнений');
      fields(id,a,b,{choices:'Неверные варианты',cards:'Направления карточек',context:'Контекст задания',
        translationIds:'Переводы в заданиях',exampleIds:'Примеры в заданиях'},'Материалы упражнений');
    });
    byMeaning(old.pairs,h.pairs,'Пары');
    compare(old.boards,h.boards,(a,b)=>{
      for(const id of [...(a?.meaningIds??[]),...(b?.meaningIds??[])])mark(owners.get(id),'Поля пар');
    });
    const options=new Set();
    compare(old.options,h.options,(a,b)=>{
      options.add((a||b).id);
      for(const row of [a,b])if(row)mark(owners.get(row.meaningId),'Неверные варианты');
    });
    const materials=rows=>(rows??[]).map(r=>({...r,id:r.exerciseId+'/'+r.meaningId}));
    byMeaning(materials(old.materials),materials(h.materials),'Материалы упражнений');
    if(options.size)for(const item of [...old.items,...h.items]){
      if(Object.values(item.choices??{}).flat().some(id=>options.has(id)))mark(owners.get(item.meaningId),'Неверные варианты');
    }
    return changes;
  }
  function initial(data,town){
    return {dictionary:copy(data.dictionary),training:copy(data.training),town:copy(town),
      history:[],decisions:{},edits:{},phase:'draft'};
  }
  // Публикация выбранных карточек не захватывает соседние черновики или изменения сюжета.
  function release(live,state){
    const unused=unusedForms(state,live);
    if(unused.size){
      const entries=state.dictionary.entries.map(entry=>{
        if(!entry.groups.some(g=>g.forms.some(f=>unused.has(f.id))))return entry;
        const e=copy(entry),voices=new Set();
        for(const g of e.groups)g.forms=g.forms.filter(f=>{
          if(!unused.has(f.id))return true;
          voices.add(f.voiceId);return false;
        });
        for(const g of e.groups)for(const f of g.forms)voices.delete(f.voiceId);
        for(const m of state.dictionary.meanings)if(m.entryId===e.id)voices.delete(m.voiceId);
        e.voices=e.voices.filter(v=>!voices.has(v.id)||v.ipa||v.say);
        return e;
      });
      state={...state,dictionary:{...state.dictionary,entries}};
    }
    if(!state.releaseIds?.length)return state;
    const ids=new Set(state.releaseIds),next=initial(live,live.town);
    const d=state.dictionary,h=state.training;
    const meanings=new Set(d.meanings.filter(m=>ids.has(m.entryId)).map(m=>m.id));
    for(const alias of d.mergedMeanings??[]){
      const old=get(live.dictionary.meanings,alias.from);
      assert(!old || (!ids.has(old.entryId) && !meanings.has(alias.to)),
        'Слияние опубликованных значений затрагивает связи. Проверьте и опубликуйте всю редакцию.');
    }
    if(d.meaningExceptions)next.dictionary.meaningExceptions=[
      ...(live.dictionary.meaningExceptions??[]).filter(x=>!x.ids.some(id=>meanings.has(id))),
      ...d.meaningExceptions.filter(x=>x.ids.some(id=>meanings.has(id)))];
    function replace(target,source,match){
      for(const row of source.filter(match)){
        const index=target.findIndex(old=>indexKey(old)===indexKey(row));
        if(index<0)target.push(copy(row));else target[index]=copy(row);
      }
    }
    const byMeaning=r=>meanings.has(r.meaningId);
    replace(next.dictionary.entries,d.entries,e=>ids.has(e.id));
    replace(next.dictionary.meanings,d.meanings,m=>meanings.has(m.id));
    for(const k of ['examples','homophones','synonyms']){
      const owned=k==='synonyms'?r=>r.ends.some(id=>meanings.has(id)):byMeaning;
      next.dictionary[k]=next.dictionary[k].filter(r=>!owned(r));
      replace(next.dictionary[k],d[k],owned);
    }
    const topics=new Set(d.meanings.filter(m=>meanings.has(m.id)).flatMap(m=>m.topicIds));
    for(const e of d.entries)if(ids.has(e.id))
      for(const slot of e.slots??[])for(const id of slot.topicIds??[])topics.add(id);
    for(const id of topics){const t=get(d.topics,id);if(t?.parentId)topics.add(t.parentId);}
    replace(next.dictionary.topics,d.topics,r=>topics.has(r.id));
    for(const key of ['items','pairs','ineligible']){
      next.training[key]=next.training[key].filter(r=>!byMeaning(r));
      replace(next.training[key],h[key],byMeaning);
    }
    const options=new Set(h.items.filter(byMeaning).flatMap(r=>Object.values(r.choices??{}).flat()));
    replace(next.training.options,h.options,r=>options.has(r.id)||byMeaning(r));
    if(h.materials || next.training.materials)
      next.training.materials=[...(next.training.materials??[]).filter(r=>!byMeaning(r)),...copy((h.materials??[]).filter(byMeaning))];
    replace(next.training.boards,h.boards,r=>r.meaningIds.some(id=>meanings.has(id)));
    return next;
  }
  function learning(state,exercises,version){
    const lines=sources(state.town);
    const ids=new Set(lines.map(l=>l.id));
    const dictionary={...state.dictionary,examples:state.dictionary.examples.filter(e=>!e.source || ids.has(sourceId(e.source)))};
    return {dictionary,training:state.training,lines,exercises,version};
  }
  return {indexes,reviewer,fieldChanges,byKey,initial,release,compare,apply,commitImport,inspect,removalImpact,issueState,current,learning,owner,fields,tables,sourceId,sources,categoryIndex,topicSelection,filterTopics,entryChanges,
    exampleHighlights,checkSourceMark,setTranslationExample,removeExample,translationLinks,translationInTraining,replaceTranslationLink,cardTranslations,preferredMeaning,reviewNeighbors,entryMeaning,duplicates,duplicateTranslations,resolveDuplicate,prepareImport,cardSection,get,key,target,uid,stable,same,sync,names};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('../game/dictionary'):TownDictionary,
   typeof module!=='undefined'?require('./town-story-order'):TownStoryOrder,
   typeof module!=='undefined'?require('./town-story-check'):TownStoryCheck,
   typeof module!=='undefined'?require('./town-operations'):TownOperations);
if(typeof module!=='undefined')module.exports=AuthorModel;
