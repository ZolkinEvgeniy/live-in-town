// Сравнение и применение не зависят от DOM. Входящие данные не получают доступ к профилю.
const AuthorModel=((M,D)=>{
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
    voice:'ipa say',translation:'ru display practice primary note',form:'en voiceId alternatives features',
    topic:'name parentId',example:'en ru formId practice occurrence ruOccurrence bindings source',
    training:'choices.2 choices.3 cards translationIds exampleIds context formId',pair:'translationIds',board:'meaningIds title',
    option:'en ru',photo:'sha256 name',background:'sha256',node:'phrase.en phrase.ru phrase.hint phrase.say to photo',
    answer:'phrase.en phrase.ru phrase.say phrase.hint to',quest:'name journal when dialog',group:'name',
    scene:'name doors props',address:'name when',person:'name placements',synonym:'directions confirmed',homophone:'confirmed answer'
  };
  function sources(town){
    const rows=[];
    for(const [kind,list] of [['quest',town.quests],['sms',town.sms]]){
      for(const q of list)for(const n of q.dialog?.nodes??[]){
        const add=(a,answer)=>rows.push({...a.phrase,id:[kind,q.id,n.id,answer].filter(x=>x!=null).join('/'),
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
    if (type==='photo'||type==='background'){const {data,...rest}=r;return rest;}
    if (type==='scene'){const {backdrop,...rest}=r;return rest;}
    return r;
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
        status=!row?'add':same(current,c.value)?'same':'conflict';
      }
      return {c,current,status};
    });
    for(const {c} of changes){
      assert(!c.field || !keys.has(key(c)),'Объект предложен целиком и по полям '+key(c));
      for(const dep of c.requires??[])assert(ids.has(dep) && dep!==c.id,'Нет предложения '+dep);
    }
    return changes;
  }
  function counters(town){
    const bump=(table,list)=>{for(const r of list)town.next[table]=Math.max(town.next[table]||1,r.id+1);};
    for(const type of M.types)bump(type,town[type]);
    const nodes=[...town.quests,...town.sms,...town.mail].flatMap(q=>q.dialog?.nodes??[]);
    const answers=nodes.flatMap(n=>n.answers);
    bump('nodes',nodes);bump('answers',answers);
    bump('commands',[...nodes,...answers].flatMap(n=>n.commands??[]));
    bump('doors',town.scenes.flatMap(s=>s.doors));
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
      delete row.data;
      if(row.sha256){
        const asset=assets.get(row.path);
        assert(asset && asset.sha256===row.sha256 && asset.data.startsWith(c.type==='photo'?'data:image/jpeg;':'data:image/png;'),
          'Нет проверенного изображения '+row.path);
        row.data=asset.data;
      }else assert(row.path,'Укажите путь изображения');
    }
  }
  function apply(state,pack,choices){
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
      checkShape(next);
      counters(next.town);
      sync(next);
    }
    return {next,report,accepted};
  }
  // Ошибки содержимого можно разбирать в черновике. Неверный тип поля
  // отсекаем до замены состояния, чтобы карточка оставалась редактируемой.
  function checkShape({dictionary:d,training:h}){
    const array=Array.isArray;
    const strings=v=>array(v) && v.every(x=>typeof x==='string');
    for(const e of d.entries){
      assert(typeof e.en==='string' && ['word','phrase','pattern'].includes(e.kind) &&
        array(e.voices) && array(e.groups) && array(e.slots??[]),'Проверьте структуру записи '+e.id);
      for(const g of e.groups)assert(array(g.forms) && g.forms.every(f=>typeof f.en==='string' &&
        strings(f.features) && strings(f.alternatives??[])),'Проверьте формы '+e.id);
    }
    for(const m of d.meanings)assert(strings(m.formIds) && strings(m.topicIds) && strings(m.grammar??[]) &&
      strings(m.spellings??[]) && strings(m.disabled??[]) && array(m.parts??[]) && array(m.translations) &&
      m.translations.every(t=>typeof t.ru==='string'),'Проверьте структуру значения '+m.id);
    for(const s of d.synonyms)assert(strings(s.ends) && s.ends.length===2 && array(s.directions),'Проверьте связь '+s.id);
    for(const item of h.items)assert(strings(item.translationIds) && strings(item.cards) &&
      Object.values(item.choices??{}).every(strings),'Проверьте материал '+item.meaningId);
    for(const pair of h.pairs)assert(strings(pair.translationIds),'Проверьте пару '+pair.meaningId);
    for(const board of h.boards)assert(strings(board.meaningIds),'Проверьте поле '+board.id);
  }
  function sync(state){
    const {dictionary:d,training:h}=state;
    for(const item of h.items){
      const m=get(d.meanings,item.meaningId);
      if(!m)continue;
      const allowed=m.translations.filter(t=>t.practice);
      const main=allowed.find(t=>t.primary);
      item.translationIds=[...new Set([main?.id,...item.translationIds.filter(id=>get(allowed,id))].filter(Boolean))];
      item.exampleIds=d.examples.filter(e=>e.meaningId===m.id && e.source && e.practice!==false).map(e=>e.id);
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
  function inspect(state){
    const {dictionary:d,training:h,town:t}=state,rows=tables(state),issues=[];
    const lines=new Map(sources(t).map(l=>[l.id,l]));
    const add=(level,type,key,field,message,entryId,meaningId)=>{
      const item={id:[type,key,field].join('.'),type,key,field,level,message,entryId,meaningId};
      item.entryId??=owner(state,item);
      issues.push(item);
    };
    for(const [type,list] of Object.entries(rows)){
      const ids=new Set();
      for(const row of list){
        const id=indexKey(row);
        if(!id || ids.has(id))add('critical',type,id,'id','Отсутствует или повторяется ID');
        ids.add(id);
      }
    }
    const examples=new Map(),addEx=e=>{
      if(!examples.has(e.meaningId))examples.set(e.meaningId,[]);
      examples.get(e.meaningId).push(e);
    };
    for(const e of d.examples){
      const m=get(d.meanings,e.meaningId);
      addEx(e);
      if(!m || e.formId && !m.formIds.includes(e.formId))add('critical','example',e.id,'meaningId','Не найдены значение или форма',m?.entryId,m?.id);
      const line=e.source && lines.get(sourceId(e.source));
      if(!e.en || (e.source? !line || !D.highlights(line,e):!e.ru))
        add('critical','example',e.id,'en','Проверьте пример и номер вхождения в исходном тексте',m?.entryId,m?.id);
    }
    for(const e of d.entries){
      if(!e.en?.trim() || !d.meanings.some(m=>m.entryId===e.id))add('critical','entry',e.id,'en','Заполните заголовок и добавьте значение');
      for(const v of e.voices)if(!v.ipa?.trim())add('warning','voice',v.id,'ipa','Нет транскрипции en-US',e.id);
      for(const g of e.groups)for(const f of g.forms)if(!f.en?.trim() || !get(e.voices,f.voiceId))
        add('critical','form',f.id,'en','Не заполнена форма или её произношение',e.id);
    }
    const slotTables={meanings:new Map(d.meanings.map(x=>[x.id,x])),entries:new Map(d.entries.map(x=>[x.id,x])),
      forms:new Map(rows.form.map(x=>[x.id,x])),topics:new Map(d.topics.map(x=>[x.id,x]))};
    for(const m of d.meanings){
      const e=get(d.entries,m.entryId),g=e && get(e.groups,m.groupId);
      const problem=(field,message,level='critical')=>add(level,'meaning',m.id,field,message,m.entryId,m.id);
      if(!g || m.formIds.some(id=>!get(g.forms,id)) || m.voiceId && !get(e.voices,m.voiceId))problem('groupId','Проверьте грамматическую группу, формы и голос');
      if(!m.topicIds.length || m.topicIds.some(id=>!get(d.topics,id)))problem('topicIds','Выберите существующую тему');
      if(m.translations.filter(tr=>tr.primary).length!==1 || m.translations.some(tr=>!tr.ru?.trim()))problem('translations','Нужны переводы и один основной вариант');
      if(!examples.has(m.id))problem('examples','Добавьте пример употребления','recommendation');
      if(m.parts?.some(part=>!get(d.meanings,part.meaningId)||!e?.en.includes(part.en)))problem('parts','Проверьте состав выражения');
      if(e?.kind==='pattern' && (!e.slots?.length || examples.get(m.id)?.some(x=>!D.filled(slotTables,e,m,x))))problem('slots','Проверьте позиции и подстановки');
    }
    for(const link of d.synonyms)if(link.ends.some(id=>!get(d.meanings,id)) || link.ends[0]===link.ends[1])
      add('critical','synonym',link.id,'ends','Проверьте значения синонимов',get(d.meanings,link.ends[0])?.entryId);
    for(const item of h.items){
      const m=get(d.meanings,item.meaningId);
      if(!m){add('critical','training',item.meaningId,'meaningId','Не найдено значение');continue;}
      for(const id of ['2','3']){
        if(!item.choices || m.disabled?.includes(id))continue;
        const ids=item.choices[id]??[];
        const ru=new Set(m.translations.map(x=>D.norm(x.ru)));
        const en=new Set([get(d.entries,m.entryId)?.en,...(m.spellings??[]),...(item.excludeEn??[])].filter(Boolean).map(D.norm));
        let bad=ids.length!==3;
        for(const key of ids){
          const opt=get(h.options,key),other=opt?.meaningId && get(d.meanings,opt.meaningId);
          const a=other?get(d.entries,other.entryId)?.en:opt?.en,b=other?get(other.translations,opt.translationId)?.ru:opt?.ru;
          if(!a||!b || en.has(D.norm(a)) || ru.has(D.norm(b)))bad=true;
          else{en.add(D.norm(a));ru.add(D.norm(b));}
        }
        if(bad)add('error','training',m.id,'choices.'+id,'№ '+id+' · нужны три разных неверных варианта',m.entryId,m.id);
      }
    }
    for(const link of d.homophones)if(!get(d.meanings,link.meaningId) || !link.answer?.trim())
      add('critical','homophone',link.id,'answer','Проверьте значение и написание омофона',get(d.meanings,link.meaningId)?.entryId);
    for(const pair of h.pairs){
      const m=get(d.meanings,pair.meaningId);
      if(!m || !pair.translationIds.length || pair.translationIds.some(id=>!get(m.translations,id)?.practice))
        add('error','pair',pair.meaningId,'translationIds','Проверьте переводы пары',m?.entryId,m?.id);
    }
    for(const board of h.boards)if(board.meaningIds.length!==5 || new Set(board.meaningIds).size!==5 ||
      board.meaningIds.some(id=>!h.pairs.some(p=>p.meaningId===id)))
      add('error','board',board.id,'meaningIds','Для поля нужны пять разных пар');
    for(const row of [...rows.background,...rows.photo])if(row.path && !row.data)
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
    try{M.validate(check,undefined,true);}catch(error){add('critical','project','town','dialog',error.message);}
    return issues;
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
  function initial(data,town){
    return {dictionary:copy(data.dictionary),training:copy(data.training),town:copy(town),
      history:[],decisions:{},edits:{},phase:'draft'};
  }
  // Публикация выбранных карточек не захватывает соседние черновики или изменения сюжета.
  function release(live,state){
    if(!state.releaseIds?.length)return state;
    const ids=new Set(state.releaseIds),next=initial(live,live.town);
    const d=state.dictionary,h=state.training;
    const meanings=new Set(d.meanings.filter(m=>ids.has(m.entryId)).map(m=>m.id));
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
    for(const id of topics){const t=get(d.topics,id);if(t?.parentId)topics.add(t.parentId);}
    replace(next.dictionary.topics,d.topics,r=>topics.has(r.id));
    for(const key of ['items','pairs','ineligible']){
      next.training[key]=next.training[key].filter(r=>!byMeaning(r));
      replace(next.training[key],h[key],byMeaning);
    }
    const options=new Set(h.items.filter(byMeaning).flatMap(r=>Object.values(r.choices??{}).flat()));
    replace(next.training.options,h.options,r=>options.has(r.id));
    replace(next.training.boards,h.boards,r=>r.meaningIds.some(id=>meanings.has(id)));
    return next;
  }
  function learning(state,exercises,version){
    const lines=sources(state.town);
    const ids=new Set(lines.map(l=>l.id));
    const dictionary={...state.dictionary,examples:state.dictionary.examples.filter(e=>!e.source || ids.has(sourceId(e.source)))};
    return {dictionary,training:state.training,lines,exercises,version};
  }
  return {initial,release,compare,apply,inspect,issueState,current,learning,owner,fields,tables,sourceId,sources,
    get,key,target,uid,stable,same,sync,names};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel,
   typeof module!=='undefined'?require('../game/dictionary'):TownDictionary);
if(typeof module!=='undefined')module.exports=AuthorModel;
