const AuthorStudio=(()=>{
  'use strict';
  const A=AuthorModel,D=TownDictionary,R=EditorReference,{get,uid}=A,copy=structuredClone;
  const $=id=>document.getElementById(id);
  const el=(tag,cls,...children)=>{
    const node=document.createElement(tag);node.className=cls;
    node.append(...children.flat().filter(x=>x!=null && x!==false));return node;
  };
  const box=(...x)=>el('div','au-box',...x),bar=(...x)=>el('div','au-bar',...x),small=t=>el('span','au-small',t);
  const title=t=>el('h2','',t),text=t=>el('p','',t);
  const str=v=>v==null?'Пусто':typeof v==='string'?v:JSON.stringify(v,null,2);
  const when=()=>new Date().toISOString();
  const phases={draft:'Черновик',testing:'На тестировании',ready:'Готово к публикации',published:'Опубликовано'};
  const levels={critical:'Критическая ошибка',error:'Ошибка материала',warning:'Предупреждение',recommendation:'Рекомендация'};
  const severityMarks={critical:'‼',error:'!',warning:'△',recommendation:'i'};
  const kinds={word:'Слова',phrase:'Выражения',pattern:'Конструкции'};
  const flags={active:'Активно',later:'Отложено',until:'До изменения',exception:'Исключение'};
  const statuses={add:'Добавление',update:'Изменение',same:'Без изменений',unknown:'Неизвестная версия',conflict:'Конфликт'};
  const labels={accept:'Принять',replace:'Взять из пакета',reject:'Отклонить',hold:'На разбор',revise:'На доработку',same:'Совпадает'};
  const list=a=>Object.fromEntries(a.map(v=>[v,v]));
  const csv=s=>s.split(',').map(x=>x.trim()).filter(Boolean);
  function download(name,data){
    const link=el('a','');link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  }
  function cache(){
    return new Promise((resolve,reject)=>{
      const r=indexedDB.open('town.author',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('copies');
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>resolve((key,value)=>new Promise((yes,no)=>{
        const tx=r.result.transaction('copies',value===undefined?'readonly':'readwrite'),s=tx.objectStore('copies');
        const op=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key);
        tx.oncomplete=()=>yes(op.result);tx.onabort=()=>no(tx.error);
      }));
    });
  }
  async function mount(bridge){
    const root=$('author'),nav=$('workspaces'),main=document.querySelector('main');
    const data=townLearningData,settingsKey='town.author.settings.v1';
    const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}};
    const settings=read(settingsKey,{});
    delete settings.pins;
    delete settings.pinned;
    const favorites=settings.favorites??=[];
    const lastMeaning=settings.lastMeaning??={};
    const rowMeaning=row=>A.preferredMeaning(row.items,lastMeaning[row.e.id]);
    const quickNames={favorite:'Избранное',recent:'Недавно открытые',edited:'Недавно изменённые',imported:'Последний импорт'};
    const options=()=>{try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{notice('Настройки вида не сохранились',true);}};
    const recovery='recover.'+bridge.token;
    let storage,server,live,state,managed=false,dirty=false,mode='project',issues=[],lines,rendering=false;
    const place=settings.place??{};
    let current,translationView,back=[],pendingSource,pendingSelection,previousScroll=0,beforeSearch=place.beforeSearch;
    let reviewOrder=[],reviewContext,recentOrder;
    let expanded=new Set(place.expanded),collapsed=new Set(place.collapsed),checked=new Set();
    let pack,choices=new Map(),reports=false,issueFilter={},activeFilters={...settings.filters},query=place.query??'',sort=place.sort??'',timer;
    const journal=EditorHistory.create(),review=A.reviewer();
    const townOnly=Symbol();
    let ix,issueIndex,baseIndex,baseline,changedField,viewsDirty=true;
    function inspectChanges(){
      const result=review.update(state,live);
      if(result.issues===issues)return;
      issues=result.issues;ix=result.ix;lines=ix.lines;
      issueIndex=A.byKey(issues,i=>i.entryId);
      viewsDirty=true;
    }
    function resetHistory(){
      journal.reset(state);review.reset();baseline=baseIndex=null;comparedSerial=-1;
    }
    let listPos=place.listPos??0,cardPos=place.cardPos??0,serial=0;
    let listX=place.listX??0,sidePos=place.sidePos??0,placeTimer;
    const sectionName=node=>node.dataset.sectionKey??node.firstChild.textContent.split(' · ')[0];
    function rememberSections(){
      const card=root.querySelector('.au-card');
      if(!card?.dataset.meaning)return;
      const exampleScroll={};
      for(const rows of card.querySelectorAll('.au-example-scroll')){
        if(rows.scrollTop)exampleScroll[sectionName(rows.parentElement)]=rows.scrollTop;
      }
      settings.sections={meaning:card.dataset.meaning,exampleScroll,open:Object.fromEntries(
        [...card.querySelectorAll('details')].map(node=>[sectionName(node),node.open]))};
    }
    function restoreCardScroll(card){
      card.scrollTop=cardPos;
      const saved=settings.sections;
      if(!saved?.exampleScroll || saved.meaning!==card.dataset.meaning)return;
      for(const rows of card.querySelectorAll('.au-example-scroll'))
        rows.scrollTop=saved.exampleScroll[sectionName(rows.parentElement)]??0;
    }
    function rememberPlace(){
      clearTimeout(placeTimer);
      if(mode!=='dictionary')return;
      rememberSections();
      settings.current=current;settings.filters=activeFilters;
      settings.place={query,sort,listPos,listX,cardPos,sidePos,beforeSearch,expanded:[...expanded],collapsed:[...collapsed]};
      options();
    }
    function schedulePlace(){
      clearTimeout(placeTimer);placeTimer=setTimeout(rememberPlace,150);
    }
    const message=el('span','au-message');message.setAttribute('role','status');
    const unsavedCount=el('span','au-unsaved-count');unsavedCount.setAttribute('role','status');
    const summary=el('div','au-status',unsavedCount,message);
    let unsaved=new Map(),comparedSerial=-1;
    function updateChanges(){
      if(!dirty)unsaved.clear();
      else if(comparedSerial!==serial && changedField!==townOnly){
        const base=server.saved?.base===server.base?server.saved.state:live;
        if(changedField && ix){
          if(base!==baseline){baseline=base;baseIndex=A.indexes(base);}
          const labels=A.fieldChanges(baseIndex,ix,changedField);
          if(labels)unsaved.set(changedField,labels);else unsaved.delete(changedField);
        }else unsaved=A.entryChanges(base,state);
      }
      comparedSerial=serial;
      unsavedCount.hidden=mode!=='dictionary' && !unsaved.size;
      unsavedCount.textContent='Несохранённых записей · '+unsaved.size;
      unsavedCount.classList.toggle('au-pending',unsaved.size>0);
    }
    const dialog=el('dialog','au-dialog');document.body.append(dialog);
    const toast=el('div','au-toast');toast.setAttribute('role','alert');document.body.append(toast);toast.hidden=true;
    function notice(msg,error=false){
      message.textContent=msg;message.classList.toggle('au-error',error);
      toast.textContent=msg;toast.hidden=false;toast.classList.toggle('au-alert',error);
      clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,error?8500:3200);
      if(dialog.open){
        dialog.querySelector('.au-feedback')?.remove();
        dialog.prepend(el('p','au-feedback'+(error?' au-error':''),msg));
      }
    }
    const guard=fn=>async(...args)=>{try{await fn(...args);}catch(e){notice(e.message,true);}};
    function button(label,fn,cls=''){
      const b=el('button',cls,label);b.type='button';b.onclick=guard(fn);return b;
    }
    const primary=(label,fn)=>button(label,fn,'primary');
    function input(value='',placeholder='',multiline=false){
      const i=el(multiline?'textarea':'input','');
      if(multiline)i.rows=1;
      i.value=value??'';i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);return i;
    }
    function select(values,value,onchange,label){
      const s=el('select','');
      for(const [key,name] of Object.entries(values))s.add(new Option(name,key));
      s.value=value??'';if(label)s.setAttribute('aria-label',label);
      if(onchange)s.onchange=guard(()=>onchange(s.value));
      return s;
    }
    const field=(label,control)=>el('label','au-field',el('span','',label),control);
    function tick(label,enabled,fn){
      const i=el('input','');i.type='checkbox';i.checked=enabled;
      i.onchange=guard(()=>fn(i.checked));return el('label','au-tick',i,label);
    }
    function details(label,open,...body){
      const node=el('details','au-section',el('summary','',label),...body);node.open=open;return node;
    }
    function modal(label,...children){
      dialog.replaceChildren(bar(title(label),button('Закрыть',()=>dialog.close())),...children);
      if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
    }
    function info(){return {phase:state.phase,at:when(),revision:server.revision,base:server.base,state};}
    const status=()=>{
      updateChanges();
      message.textContent=(dirty&&!unsaved.size?'Есть изменения · ':'')+phases[state.phase];
      message.classList.remove('au-error');
    };
    let autosave;
    function touch(entry,source='Вручную',options={}){
      if(townStandalone && !managed && options.area==='town'){
        journal.record(state,{current,...options});review.story();serial++;operationHistory();return;
      }
      dirty=true;managed=true;serial++;state.phase='draft';
      if(entry)state.edits[entry]={at:when(),source};
      journal.record(state,{entry,current,...options});
      if(options.area==='field' && entry){review.field(entry);changedField=entry;}
      else if(options.area==='town'){review.story();changedField=townOnly;}
      else review.reset();
      status();changedField=null;
      if(mode==='project')operationHistory();
      clearTimeout(autosave);
      autosave=setTimeout(backup,450);
    }
    async function backup(){
      if(!dirty)return;
      try{await storage(recovery,info());await storage('latest',recovery);}
      catch{notice('Не удалось записать локальную копию. Сохраните или скачайте редакцию.',true);}
    }
    function mutate(fn,entry){
      fn();A.sync(state);touch(entry,'Вручную',{label:entry?'правку словаря':'изменения'});render();
      if(entry && mode==='dictionary' && !dialog.open)resolveEdits();
    }
    function applyState(value){
      state=value;serial++;bridge.replace(state.town);current=get(state.dictionary.meanings,current)?.id;
    }
    // Учитываем и сохранённую редакцию, и правки этой вкладки после просмотра отчёта.
    const version=()=>JSON.stringify([server.revision,serial]);
    async function verify(expected){
      TownOperations.checkVersion(expected,version());
      let revision;
      if(townStandalone){
        revision=(await fetchState()).revision;
        if(!bridge.localCurrent())throw Error('Проект изменён в другой вкладке. Откройте свежую копию.');
      }else{
        const res=await fetch('../api/author?revision');
        if(!res.ok)throw Error('Не удалось сверить версию проекта. Попробуйте ещё раз.');
        revision=(await res.json()).revision;
      }
      if(revision!==server.revision)throw Error('Проект изменён в другой вкладке. Сравните редакции перед правкой.');
      TownOperations.checkVersion(expected,version());
    }
    async function commitOperation(plan,active){
      await verify(plan.version);
      if(!active())return;
      if(rendering || $('save').disabled)throw Error('Дождитесь сохранения и повторите проверку.');
      const {next,inverse}=plan.card?TownOperations.commitCard(bridge.project(),plan,version()):
        TownOperations.commit(bridge.project(),plan,version());
      if(plan.card && plan.card.action!=='create'){
        bridge.validateCardChange(next);
        if(plan.card.action==='remove' && removalBlocked(next))return;
      }
      state.town=next;
      const label=plan.card?'создание · '+plan.card.row.name:'замену · результат №'+inverse[0].id;
      touch(null,'Вручную',{area:'town',label,card:plan.card && {type:plan.card.type,id:plan.card.row.id,group:plan.card.row.group}});
      bridge.operation(next,plan.card);
      if(mode!=='project')render();
      return true;
    }
    function changeStory(next,meta){
      state=next;
      touch(null,'Вручную',meta);
      bridge.storyChange(state.town,meta.after,meta.label);
      if(mode!=='project')render();
    }
    function storyAction(id,action){
      const p=bridge.project(),story=get(p.groups,id),expected=version(),duplicating=action==='copy';
      const caption=(duplicating?'Копирование':'Удаление')+' · '+story.name;
      const request={id,action};
      function review(){
        const plan=TownStoryOperations.prepare({...state,town:p},request,expected);
        const commit=primary(duplicating?'Создать копию':'Подтвердить удаление',async()=>{
          await verify(plan.version);
          if(!dialog.open || !commit.isConnected)return;
          if(rendering || $('save').disabled)throw Error('Дождитесь сохранения.');
          const next=TownStoryOperations.commit(state,plan,version());
          dialog.close();
          changeStory(next,{before:id,after:plan.destination,
            label:duplicating?'копирование «'+story.name+'»':'удаление «'+story.name+'»'});
        });
        const issues=plan.blockers.map(({message,from,path,meaning})=>
          from||meaning?button(message,()=>{
            dialog.close();
            if(from)bridge.openStoryObject(from,path);else choose(meaning);
          }):text(message));
        const effects=plan.outgoing.map(l=>text(l.from.name+' · '+l.path+' → '+(l.to.name??'№'+l.to.id)));
        modal(caption,
          duplicating && text('Новая история · '+request.name),
          text('Карточки · '+plan.cards+'   Результаты · '+plan.results+'   Словарные примеры · '+plan.examples),
          details('Объекты и предыстории · '+plan.owned.length,false,...plan.owned.map(o=>text(o.name))),
          effects.length>0 && details('Ссылки на другие истории и общий мир · '+effects.length,false,...effects),
          text(duplicating?'Копия получит свои номера. Проверьте условия открытия, чтобы обе истории не запустились одновременно.':
            'Будут удалены собственные карточки, объекты, предыстории и связанные примеры. Общие персонажи, сцены и значения слов останутся.'),
          ...plan.notes.map(text),
          issues.length?details('Сначала исправьте · '+issues.length,true,...issues):text('Изменения попадут в рабочую редакцию. Для выпуска потребуется публикация.'),
          bar(button('Отмена',()=>dialog.close()),duplicating && button('Назад',configure),!issues.length && commit));
      }
      function configure(){
        const name=input(request.name??story.name+' · копия','Название копии');
        modal(caption,field('Название копии',name),bar(button('Отмена',()=>dialog.close()),
          primary('Проверить копию',()=>{request.name=name.value.trim();review();})));
        name.select();
      }
      if(duplicating)configure();else review();
    }
    async function replay(back){
      const step=journal.peek(back);
      if(!step)return notice(back?'Нет действий для отмены':'Нет действий для повтора');
      await verify(version());
      if(rendering || $('save').disabled || step!==journal.peek(back))throw Error('Список правок изменился. Повторите действие.');
      const next=journal.replay(state,back);
      review.reset();
      state=next;
      serial++;dirty=true;if(!townStandalone)managed=true;
      current=get(state.dictionary.meanings,step.current??current)?.id;
      checked.clear();
      bridge.replace(state.town,true);
      if(mode==='project'){
        if(step.card)bridge.openCard(back?'groups':step.card.type,back?step.card.group:step.card.id);
        else if(step.before && (back || step.after))bridge.openCard('groups',back?step.before:step.after);
      }
      clearTimeout(autosave);autosave=setTimeout(backup,450);
      render();notice((back?'Отменено · ':'Повторено · ')+step.label);
    }
    function operationHistory(){
      const parent=$('operation-history');
      parent.replaceChildren();
      for(const back of [true,false]){
        const step=journal.peek(back);
        if(step)parent.append(button((back?'Отменить ':'Повторить ')+step.label,()=>replay(back)));
      }
    }
    const revert=()=>replay(true),repeat=()=>replay(false);
    function conflict(remote,local=state){
      const theirs=remote.saved?.base===remote.base?remote.saved.state:A.initial(remote.live,remote.live.town);
      const diff=differences(theirs,local);
      modal('Сравнение редакций',text('Текущий ввод сохранён отдельно. Выберите основу дальнейшей работы.'),...diff.slice(0,30),
        bar(button('Скачать мою копию',()=>download('local.json',local)),button('Загрузить сохранённую',()=>{
          server=remote;live=remote.live;applyState(copy(theirs));
          resetHistory();checked.clear();bridge.saved();
          dirty=false;dialog.close();render();
        }),primary('Восстановить мою как черновик',()=>{
          if(!confirm('Перенести мою копию в рабочую область? Перед сохранением проверьте отличия.'))return;
          server=remote;live=remote.live;applyState(copy(local));touch();dialog.close();render();
        })));
    }
    async function fetchState(){
      if(townStandalone){
        const saved=await storage?.('working');
        return {revision:saved?.at||'new',saved,base:data.version,live:{town:townProject,dictionary:data.dictionary,training:data.training}};
      }
      const response=await fetch('../api/author');
      if(!response.ok)throw Error(await response.text());
      return response.json();
    }
    async function refresh(){
      server=await fetchState();live=server.live;
      state=A.initial(live,bridge.project());
      const saved=server.saved;
      if(saved && saved.base===server.base){
        state=copy(saved.state);
        if(townStandalone && state.phase==='published')state.town=bridge.project();
        managed=state.phase!=='published';
        if(managed)bridge.replace(state.town);else state.town=bridge.project();
      }else if(saved){
        state.history=saved.state.history;
        state.decisions=saved.state.decisions;
        if(saved.state.phase!=='published')notice('Изменился исходный проект. Предыдущий черновик доступен через «Копии».',true);
      }
      resetHistory();operationHistory();status();
    }
    async function save(publish=false,story){
      if(rendering)return;
      if(resolveEdits())return;
      rendering=true;nav.inert=true;root.inert=true;main.inert=true;$('save').disabled=true;
      try{
        clearTimeout(autosave);journal.seal();
        state.town=bridge.project();
        if(townStandalone){
          if(publish || story)throw Error('Для публикации в файлы проекта запустите npm start');
          const latest=await fetchState();
          if(latest.revision!==server.revision){await backup();return conflict(latest);}
          const value=copy(info());await storage('working',value);server.saved=value;server.revision=value.at;
        }else{
          try{await TownPublishingUI.upload(state.town);}
          finally{
            // Переход от данных изображения к ссылке входит в ту же правку.
            journal.record(state,{area:'town',join:true,label:'загрузку рисунка'});
            review.story();
          }
          const res=await fetch('../api/author',{method:'PUT',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({revision:server.revision,base:server.base,state,publish,story})});
          if(res.status===409){await backup();return conflict(await fetchState());}
          if(!res.ok)throw Error(await res.text());
          server={...server,...await res.json()};
          if(publish || story){
            server=await fetchState();live=server.live;bridge.published(live.town);
            applyState(copy(server.saved.state));
            if(publish || ['publish','disable','enable'].includes(story?.action))resetHistory();
            else review.reset();
            checked.clear();
          }
        }
        dirty=false;managed=true;bridge.saved();editions.refreshCard();await storage?.(recovery,null);
        render();notice(publish?'Редакция опубликована':story?'Состояние истории обновлено':'Рабочая редакция сохранена. Игра не изменилась.');
        return true;
      }catch(e){notice(e.message,true);await backup();}
      finally{rendering=false;nav.inert=false;root.inert=false;main.inert=false;$('save').disabled=false;}
    }
    function differences(from,to){
      const diff=[];
      for(const type of ['dictionary','training','town']){
        for(const [name,rows] of Object.entries(to[type])){
          if(!Array.isArray(rows))continue;
          const key=r=>r?.id??r?.meaningId;
          const before=new Map((from[type][name]??[]).map(r=>[key(r),r])),after=new Map(rows.map(r=>[key(r),r]));
          for(const id of new Set([...before.keys(),...after.keys()])){
            const a=before.get(id),b=after.get(id);
            if(!A.same(a,b))diff.push(details(name+' · '+id,false,compareBox(a,b)));
          }
        }
      }
      return diff;
    }
    function compareBox(...values){
      return el('div','au-grid',...values.map((v,i)=>box(small((values.length===3?['Исходное','Сейчас','Предложено']:['Было','Будет'])[i]),
        el('pre','',str(v).slice(0,4500)))));
    }
    async function copies(){
      const latest=await storage?.('latest');
      const items=[['В этой вкладке',await storage?.(recovery)],['Последняя локальная',latest && latest!==recovery && await storage?.(latest)],
        ['Рабочая редакция',server.saved],['В игре',{state:A.initial(live,live.town)}]];
      modal('Сохранение и восстановление',bar(button('Скачать редакцию',()=>download('workspace.json',state)),
        button('Удалить локальную копию',async()=>{if(confirm('Удалить копию восстановления текущей вкладки?')){await storage(recovery,null);await copies();}}),
        button('Скачать словарь',()=>download('dictionary.json',state.dictionary))),
        ...items.filter(([,item])=>item).map(([label,item])=>box(bar(label,small(item.at?new Date(item.at).toLocaleString('ru'):''),button('Сравнить',()=>conflict(server,item.state))))));
    }
    function publication(){
      if(resolveEdits())return;
      let release;
      try{release=A.release(live,state);}
      catch(error){
        delete state.releaseIds;
        return modal('Проверка связанных записей',text(error.message),button('Проверить весь проект',publication));
      }
      const diff=differences(live,release),critical=A.inspect(release,live).filter(x=>x.level==='critical');
      const next={draft:'testing',testing:'ready',ready:'published'}[state.phase];
      const action=async()=>{
        if(critical.length && next!=='testing')throw Error('Сначала исправьте критические ошибки');
        if(next==='ready' && !state.releaseIds?.length){
          const candidate=copy(release.town);
          for(const {id} of candidate.groups)
            if(TownPublishing.compatibility(live.town,candidate,id).kind==='review')
              TownPublishing.advance(candidate,live.town,id,state.continuations?.[id]);
        }
        if(next==='published'){
          if(!confirm('Обновить действующие файлы словаря, тренажёра и проекта этой редакцией?'))return;
          dialog.close();await save(true);
        }else{state.phase=next;dirty=true;dialog.close();await save();}
      };
      modal('Проверить редакцию',text(state.releaseIds?.length?'Выбрано записей · '+state.releaseIds.length+'. Проверяются все их значения и связи. Остальные черновики сохранятся.':'Вся редакция проекта. Любая правка требует повторной проверки.'),
        bar(checked.size?button('Только выбранные записи',()=>{
          touch();state.releaseIds=[...new Set([...checked].map(id=>get(state.dictionary.meanings,id)?.entryId).filter(Boolean))];publication();
        }):null,state.releaseIds?.length?button('Весь проект',()=>{touch();delete state.releaseIds;publication();}):null),
        bar(phases[state.phase],small('Изменено объектов · '+diff.length),small('Критических ошибок · '+critical.length)),
        bar(button('Открыть проблемы',()=>{dialog.close();switchTo('issues');}),button('Предпросмотр проекта',test),
          next && primary(next==='published'?'Опубликовать':'Перевести · '+phases[next],action)),
        ...(state.releaseIds?.length?[]:editions.policies(live,state)),...critical.map(x=>text(x.message)),...diff);
    }

    function openStoryCard(type,id,part){
      dialog.close();switchTo('project');bridge.openStoryObject({type,id,part});
    }
    function removalBlocked(draft){
      const {lost,sources,presets}=A.removalImpact(bridge.project(),draft,state.dictionary);
      if(!lost.length && !sources.length && !presets.length)return false;
      const sections=[];
      if(lost.length){
        const groups=new Map();
        for(const row of lost){
          if(!groups.has(row.group))groups.set(row.group,[]);
          groups.get(row.group).push(row);
        }
        sections.push(text('Сначала сохраните другой способ открыть зависимые шаги. Проверьте команды, условия и входы в сцены.'),
          details('Станут недоступны · '+lost.length,true,...[...groups].map(([id,rows])=>
            box(el('strong','',get(draft.groups,id)?.name||'Сюжет'),
              ...rows.map(r=>button(r.kind+' №'+r.number+' · '+r.title,()=>openStoryCard(r.type,r.id,r.part)))))));
      }
      if(sources.length){
        const count=sources.reduce((sum,l)=>sum+l.count,0);
        sections.unshift(details('Словарные примеры без источника · '+count,!lost.length,
          text('Откройте нужную реплику и измените привязки через «Разметка словаря».'),
          box(...sources.map(l=>button((l.source.answer?'Ответ №'+l.source.answer:'Реплика №'+l.source.node)+
            ' · '+l.en+' ('+l.count+')',()=>goLine(l.source))))));
      }
      if(presets.length){
        const fields={finished:'Завершено задание',accepted:'Принято задание',answered:'Отправлен ответ на СМС',
          acceptedMail:'Принято письмо',flags:'Установлена метка'};
        sections.unshift(details('Ссылки из тестовых предысторий · '+presets.length,false,
          ...presets.map(r=>text(r.name+' · '+fields[r.field]+' №'+r.target))));
      }
      modal('Удаление затронет другие материалы',small('Проект не изменён. Сначала исправьте связи.'),
        el('div','au-impact',...sections));
      return true;
    }
    function canSaveTown(draft){
      const critical=A.inspect({...live,town:draft},live).filter(i=>i.level==='critical');
      if(!critical.length)return true;
      modal('Проект не сохранён',text(critical[0].message),small('Критических ошибок · '+critical.length),
        bar(primary('Открыть проблемы',()=>{
          dialog.close();issueFilter={level:'critical'};switchTo('issues');
        })));
      return false;
    }
    const exercises=Object.fromEntries(data.exercises.map(e=>[e.id,'№ '+e.id+' · '+e.name]));
    const norms={word:'Слово',phrase:'Выражение',pattern:'Конструкция'};
    const levelsCEFR=list(['A1','A2','B1','B2','C1','C2']);
    const levelDescriptions={A:'Начальный уровень',B:'Средний уровень',C:'Продвинутый уровень'};
    const levelOrder=new Map(Object.keys(levelsCEFR).map((level,i)=>[level,i]));
    const categoryLevels={...levelsCEFR,unknown:'Не указан'};
    const scopes={'':'Во всех полях',examples:'Только в примерах',id:'Найти по ID'};
    const sortingOptions={'':'По умолчанию',asc:'Заголовок A–Z',desc:'Заголовок Z–A',ru:'Перевод А–Я',
      ruDesc:'Перевод Я–А',level:'По уровню',edited:'Сначала изменённые',issues:'Больше замечаний'};
    const english=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
    const russian=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
    const ref=R.catalog(editorLexicon,R.empty());
    const meaningName=m=>ix.by.entry.get(m.entryId)?.en+' · '+(R.primary(m)?.ru || 'без перевода');
    const meaningList=()=>Object.fromEntries(state.dictionary.meanings.map(m=>[m.id,meaningName(m)]));
    function speak(value,rate=1){
      if(!value?.trim() || /[{}]/.test(value))throw Error('Для озвучки нужен заполненный английский текст');
      const synth=window.speechSynthesis,voice=D.americanVoice(synth?.getVoices()||[]);
      if(!voice)return modal('Голос en-US недоступен',text('Проверьте системные голоса.'),button('Проверить снова',()=>{
        dialog.close();speak(value,rate);
      }));
      synth.cancel();
      const u=new SpeechSynthesisUtterance(value);
      u.voice=voice;u.lang='en-US';u.rate=rate;
      u.onerror=event=>{
        if(!['canceled','interrupted'].includes(event.error))
          notice('Не удалось воспроизвести произношение. Проверьте голос en-US и устройство вывода звука.',true);
      };
      notice('en-US · '+value);synth.speak(u);
    }
    function setFilter(key,value){
      if(key)activeFilters[key]=value;else{activeFilters={};query='';sort='';beforeSearch=null;collapsed.clear();}
      showResults();
    }
    function showResults(focus='list'){
      settings.focus=focus;
      if(settings.wide==='card')settings.wide='';
      const rows=results();
      if(rows.length && !rows.some(r=>r.items.some(i=>i.m.id===current))){
        current=rowMeaning(rows[0]).id;cardPos=0;
      }
      settings.filters=activeFilters;options();listPos=0;render();
    }
    function filterFields(){
      return {kind:['Тип',kinds],role:['Часть речи',R.roles],level:['Уровень',categoryLevels],
        topic:['Тема',Object.fromEntries(filterTopics.map(t=>[t.id,t.filterLabel||t.name]))],
        story:['История',Object.fromEntries(state.town.groups.map(t=>[t.id,t.name]))],
        issue:['Замечания',{any:'Есть замечания',...levels}],status:['Редакция',phases],
        gap:['Не заполнено',{examples:'Примеры',ipa:'Транскрипция',level:'Уровень'}],
        exercise:['Пригодность',exercises],pack:['Пакет импорта',Object.fromEntries(state.history.map(h=>[h.id,h.title]))]};
    }
    function filterName(fields,key,value){
      if(key==='scope')return scopes[value];
      if(key==='level' && value==='unknown')return 'Уровень не указан';
      if(key==='gap')return ({examples:'Без примеров',ipa:'Без транскрипции',level:'Без уровня'})[value]??'Условие недоступно';
      const names=key==='quick'?quickNames:fields[key]?.[1];
      return names && Object.hasOwn(names,value)?names[value]:'Условие недоступно';
    }
    const topicAvailable=id=>settings.showEmptyCategories || categories.has('topic:'+id);
    function filterMenu(){
      const f=copy(activeFilters),fields=filterFields();
      const topics=A.topicSelection(filterTopics,csv(f.topic||''));
      function group(k,[name,choices]){
        const section=details(name,false),inputs=new Map();
        function sync(){
          const values=csv(f[k]||'');
          section.firstChild.textContent=[name,...values.map(v=>filterName(fields,k,v))].join(' · ');
          for(const [key,input] of inputs){
            const status=k==='topic'?topics.status(key):{checked:values.includes(key)};
            input.checked=status.checked;input.indeterminate=!!status.partial;
          }
        }
        for(const [key,label] of Object.entries(choices)){
          if(k==='topic' && !topicAvailable(key) && !csv(f.topic||'').includes(key))continue;
          const control=tick(label,false,on=>{
            f[k]=(k==='topic'?topics.toggle(key,on,topicAvailable):split(csv(f[k]||''),key,on)).join(',');
            sync();
          });
          inputs.set(key,control.firstChild);section.append(control);
        }
        sync();return section;
      }
      modal('Фильтры',field('Область поиска',select(scopes,f.scope||'',v=>f.scope=v,'Область поиска')),
        ...Object.entries(fields).map(([k,field])=>group(k,field)),
        bar(primary('Применить',()=>{activeFilters=f;dialog.close();showResults();}),
          button('Очистить',()=>{dialog.close();setFilter();})));
    }
    const importedEntries=h=>h.changes.filter(c=>c.entryId && ['accept','replace'].includes(c.decision)).map(c=>c.entryId);
    function quickLists(){
      const ids=ix.by.entry;
      const available=items=>items.filter(id=>ids.has(id));
      const edited=Object.keys(state.edits).sort((a,b)=>state.edits[b].at.localeCompare(state.edits[a].at));
      const last=state.history.find(h=>h.changes.some(c=>['accept','replace'].includes(c.decision)));
      const imported=last?importedEntries(last):[];
      return {favorite:available(favorites),recent:available(settings.recent??[]),
        edited:available(edited).slice(0,20),imported:available([...new Set(imported)])};
    }
    function openSelection(filters,search='',order=''){
      recentOrder=null;
      activeFilters=copy(filters);query=search;sort=order;beforeSearch=null;collapsed.clear();
      showResults();
    }
    function iconButton(icon,label,fn){
      const node=button(icon,fn,'au-icon');
      node.setAttribute('aria-label',label);node.title=label;return node;
    }
    function categoryLink(label,type,value,topics,description=label){
      const key=String(value),item=categories.get(type+':'+key);
      const entries=item?.entries.size??0,meanings=item?.meanings.size??0;
      const {checked:selected,partial}=topics?topics.status(key):{checked:csv(activeFilters[type]||'').includes(key)};
      const row=button('',()=>setFilter(type,key),'au-category'+(selected?' au-active':''));
      row.append(el('span','',label),small(entries===meanings?entries:entries+' / '+meanings));
      row.title='Словарные записи — '+entries+'. Значения — '+meanings+'.';
      row.setAttribute('aria-label',description+'. '+row.title);
      const id=type+':'+key;
      const check=tick('',selected,on=>{
        activeFilters[type]=(topics?topics.toggle(key,on,topicAvailable):
          split(csv(activeFilters[type]||''),key,on)).join(',');
        // На узком экране оставляем разделы открытыми для выбора следующих условий.
        sidePos=check.closest('.au-side').scrollTop;
        showResults('side');
        root.querySelector('[data-category="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
      });
      check.firstChild.dataset.category=id;
      check.firstChild.indeterminate=!!partial;
      check.firstChild.setAttribute('aria-label',description);
      const choice=el('div','au-category-choice',check,row);
      choice.classList.toggle('au-empty',entries===0);
      return choice;
    }
    const expandedTopics=new Set(settings.expandedTopics);
    // Поиск временно раскрывает ветки и сохраняет обычное расположение дерева.
    let topicQuery='';
    const searchFolds=new Set();
    function topicBrowser(topics){
      const selection=A.topicSelection(topics,csv(activeFilters.topic||''));
      const topicLink=t=>categoryLink(t.name,'topic',t.id,selection,t.filterLabel);
      const search=input(topicQuery,'Найти тему');
      search.type='search';
      const body=el('div','au-topic-tree');
      const expand=button('Развернуть всё',()=>expandAll(true),'au-link');
      const collapse=button('Свернуть всё',()=>expandAll(false),'au-link');
      const panel=el('div','au-topic-browser',search,bar(expand,collapse),body);
      let branches=[];
      function setOpen(id,open){
        if(D.norm(topicQuery)){
          if(open)searchFolds.delete(id);else searchFolds.add(id);
        }else if(open)expandedTopics.add(id);else expandedTopics.delete(id);
      }
      function saveExpansion(){
        if(!D.norm(topicQuery)){settings.expandedTopics=[...expandedTopics];options();}
      }
      function expandAll(open){
        for(const id of branches)setOpen(id,open);
        saveExpansion();draw();
      }
      function draw(){
        const q=D.norm(topicQuery),parents=[],children=new Map();
        const ids=new Set(topics.map(t=>t.id));
        for(const t of topics){
          if(!topicAvailable(t.id))continue;
          if(!t.parentId || !ids.has(t.parentId))parents.push(t);
          else{
            if(!children.has(t.parentId))children.set(t.parentId,[]);
            children.get(t.parentId).push(t);
          }
        }
        const matches=t=>D.norm(t.name).includes(q);
        branches=[];body.replaceChildren();
        panel.classList.toggle('au-empty',!parents.length);
        for(const t of parents){
          const all=children.get(t.id)??[],own=matches(t);
          const items=own?all:all.filter(matches);
          if(!own && !items.length)continue;
          const row=el('div','au-topic-row',topicLink(t));
          body.append(row);
          if(!items.length)continue;
          branches.push(t.id);
          const open=q?!searchFolds.has(t.id):expandedTopics.has(t.id);
          const arrow=iconButton(open?'▾':'▸','Подтемы · '+t.name,()=>{
            setOpen(t.id,!open);saveExpansion();draw();
            body.querySelectorAll('.au-icon')[branches.indexOf(t.id)]?.focus({preventScroll:true});
          });
          arrow.setAttribute('aria-expanded',String(open));row.prepend(arrow);
          if(open)body.append(el('div','au-subtopics',...items.map(topicLink)));
        }
        expand.disabled=collapse.disabled=!branches.length;
        if(!body.childElementCount)body.append(small('Темы не найдены'));
      }
      search.oninput=()=>{topicQuery=search.value;searchFolds.clear();draw();};
      search.onkeydown=event=>{
        if(event.key==='Escape' && search.value){
          event.preventDefault();event.stopPropagation();search.value='';search.oninput();
        }
      };
      draw();
      return {panel,draw};
    }
    function sectionNav(){
      const d=state.dictionary;
      const nav=el('div','au-side');
      const tree=topicBrowser(filterTopics);
      nav.classList.toggle('au-show-empty',!!settings.showEmptyCategories);
      const showEmpty=tick('Показывать пустые',!!settings.showEmptyCategories,enabled=>{
        settings.showEmptyCategories=enabled;
        nav.classList.toggle('au-show-empty',enabled);
        tree.draw();
        themes.classList.toggle('au-empty',tree.panel.classList.contains('au-empty'));
        options();
      });
      function link(label,key,value,count){
        return button(label+(count!=null?'   '+count:''),()=>setFilter(key,value),csv(activeFilters[key]||'').includes(value)?'au-active':'');
      }
      function category(key,label,items){
        const node=details(label,settings.open?.[key]??false,...items);
        node.classList.toggle('au-empty',items.every(row=>row.classList.contains('au-empty')));
        node.ontoggle=()=>{if(node.isConnected){settings.open??={};settings.open[key]=node.open;options();}};
        return node;
      }
      const themes=category('themes','По темам',[tree.panel]);
      const lists=quickLists();
      const groups={
        quick:['Быстрый доступ',...Object.entries(quickNames).map(([key,name])=>{
          const row=button(name,()=>openSelection({quick:key}),'au-quick'+(activeFilters.quick===key?' au-active':''));
          const count=small(lists[key].length);count.dataset.quick=key;row.append(count);return row;
        })],
        dictionary:['Словарь',button('Все записи   '+d.entries.length,()=>setFilter()),
          ...Object.entries(kinds).map(([k,label])=>link(label,'kind',k,d.entries.filter(e=>e.kind===k).length))],
        topics:['Категории',showEmpty,
          themes,
          category('roles','По частям речи',Object.entries(R.roles).map(([id,name])=>categoryLink(name,'role',id))),
          category('stories','По историям',state.town.groups.map(g=>categoryLink(g.name,'story',g.id))),
          category('levels','По уровню английского',Object.entries(categoryLevels).map(([id,name])=>categoryLink(name,'level',id)))],
        state:['Состояние',...Object.entries(phases).map(([k,label])=>link(label,'status',k))],
        checks:['Проверка',...Object.entries(levels).map(([k,label])=>link(label,'issue',k,issues.filter(i=>i.level===k).length))],
        refs:['Справочники',button('Темы и подтемы',topics),button('Формы en-US ↗',()=>window.open('reference.html','_blank','noopener')),
          button('Подтверждённая подборка',referenceImport)],
        filters:['Мои фильтры',button('+ Сохранить фильтр',()=>{
          const name=prompt('Название фильтра')?.trim();if(!name)return;
          settings.saved={...settings.saved,[name]:{f:copy(activeFilters),query,sort}};options();render();
        }),...Object.entries(settings.saved??{}).map(([name,saved])=>el('div','au-saved-filter',
          button(name,()=>openSelection(saved.f,saved.query,saved.sort)),
          iconButton('×','Удалить фильтр '+name,()=>{delete settings.saved[name];options();render();})))]};
      const order=settings.order??=Object.keys(groups);
      if(!order.includes('dictionary'))order.splice(order.indexOf('quick')+1,0,'dictionary');
      for(const [i,key] of order.entries()){
        const [label,...body]=groups[key];
        const node=details(label,settings.open?.[key]??['quick','dictionary','filters'].includes(key),...body);
        node.ontoggle=()=>{if(node.isConnected){settings.open??={};settings.open[key]=node.open;options();}};
        if(i)node.append(button('↑ Выше',()=>{[order[i],order[i-1]]=[order[i-1],order[i]];options();render();},'au-light'));
        nav.append(node);
      }
      return nav;
    }
    let full,real,categories,filterTopics;
    function prepareViews(){
      const progress=sessionStorage.getItem('town.test.'+bridge.token+'.learning');
      if(!viewsDirty && prepareViews.progress===progress)return;
      prepareViews.progress=progress;viewsDirty=false;
      categories=A.categoryIndex(state,lines);
      filterTopics=A.filterTopics(state.dictionary.topics);
      full=real=null;
      try{
        const catalog=LearningCatalog.create(preview());
        const profile={progress:[...catalog.tables.meanings.keys()].map(id=>({id,additional:true})),
          encounters:[...catalog.tables.examples.values()].filter(e=>e.source)};
        full=D.view(catalog,profile,!!D.americanVoice(window.speechSynthesis?.getVoices()??[]));
        const test=JSON.parse(progress||'{}');
        real=D.view(catalog,{progress:(test.progress??[]).map(r=>r[1]),encounters:(test.encounters??[]).map(r=>r[1])},
          !!D.americanVoice(window.speechSynthesis?.getVoices()??[]));
      }catch(e){notice('Проверьте связи · '+e.message,true);}
    }
    function results(){
      const d=state.dictionary,q=D.norm(query),scope=activeFilters.scope;
      const filters=Object.entries(activeFilters).filter(([k,v])=>k!=='scope' && v).map(([k,v])=>[k,csv(v)]);
      const packages=new Set(csv(activeFilters.pack||''));
      const imported=new Set(state.history.filter(h=>packages.has(h.id)).flatMap(importedEntries));
      const quick=quickLists()[activeFilters.quick]??[];
      // Пока просматриваем «Недавно открытые», переход не должен менять порядок обхода.
      if(activeFilters.quick==='recent')recentOrder??=quick;
      else recentOrder=null;
      const quickOrder=new Map((recentOrder??quick).map((id,i)=>[id,i]));
      const rows=new Map();
      for(const m of d.meanings){
        const e=ix.by.entry.get(m.entryId);if(!e)continue;
        const group=get(e.groups,m.groupId);if(!group)continue;
        const ex=ix.examples.get(m.id)??[];
        const problems=(issueIndex.get(e.id)??[]).filter(x=> (!x.meaningId||x.meaningId===m.id) && A.issueState(state,x)==='active');
        const status=state.edits[e.id]&&!state.edits[e.id].published?state.phase:'published';
        const {rank,reason}=ix.match(m,q,scope,query.trim());
        if(rank===4)continue;
        const match=(k,x)=>categories.get(k+':'+x)?.meanings.has(m.id) ?? ({
          quick:()=>quick.includes(e.id),kind:()=>e.kind===x,status:()=>status===x,
          issue:()=>problems.some(i=>x==='any'||i.level===x),
          pack:()=>imported.has(e.id),exercise:()=>full?.eligible(m.id,x).ready,
          gap:()=>x==='level'?!m.level:x==='examples'?!ex.length:
            [m.voiceId,...group.forms.filter(f=>m.formIds.includes(f.id)).map(f=>f.voiceId)]
              .some(id=>!get(e.voices,id)?.ipa?.trim())
        })[k]?.();
        if(!filters.every(([key,values])=>values.some(v=>match(key,v))))continue;
        if(!rows.has(e.id))rows.set(e.id,{e,items:[],rank});
        const row=rows.get(e.id);row.rank=Math.min(rank,row.rank);
        row.items.push({m,group,rank,reason,ex,problems,status});
      }
      for(const row of rows.values()){
        row.items.sort((a,b)=>a.rank-b.rank);
        if(sort==='level')row.level=Math.min(...row.items.map(i=>levelOrder.get(i.m.level)??Infinity));
        if(sort==='issues')row.issues=new Set(row.items.flatMap(i=>i.problems)).size;
      }
      function compare(a,b){
        if(!sort)return a.rank-b.rank || (quickOrder.get(a.e.id)??-1)-(quickOrder.get(b.e.id)??-1);
        if(sort==='ru'||sort==='ruDesc'){
          const x=R.primary(a.items[0].m)?.ru||'',y=R.primary(b.items[0].m)?.ru||'';
          return Number(!x)-Number(!y) || (sort==='ru'?1:-1)*russian.compare(x,y);
        }
        if(sort==='level')return a.level===b.level?0:a.level-b.level;
        if(sort==='edited')return (state.edits[b.e.id]?.at||'').localeCompare(state.edits[a.e.id]?.at||'');
        if(sort==='issues')return b.issues-a.issues;
        return 0;
      }
      return [...rows.values()].sort((a,b)=>compare(a,b) ||
        (sort==='desc'?-1:1)*english.compare(a.e.en,b.e.en) || a.e.id.localeCompare(b.e.id,'en'));
    }
    function rememberMeaning(id){
      const m=get(state.dictionary.meanings,id);
      if(m)lastMeaning[m.entryId]=id;
      return m?.entryId;
    }
    function choose(id,remember=false){
      if(settings.focus==='list')translationView=null;
      if(remember && current)back.push([current,listPos,cardPos]);
      const entryId=rememberMeaning(id);
      if(entryId)settings.recent=[entryId,...(settings.recent??[]).filter(x=>x!==entryId)].slice(0,20);
      if(settings.wide==='list')settings.wide='';
      current=id;cardPos=0;settings.focus='card';settings.current=id;settings.filters=activeFilters;options();
      if(mode==='dictionary' && selectCard && !viewsDirty && ix?.by.meaning.get(id)===get(state.dictionary.meanings,id)){
        selectCard();return;
      }
      if(mode==='dictionary')render();else switchTo('dictionary');
    }
    function columns(){
      const names={ru:'Перевод',role:'Часть речи',level:'Уровень',status:'Состояние',count:'Примеры',topic:'Темы',id:'ID',source:'Источник'};
      const order=settings.columns??=['ru','role','level','status'];
      const widths=settings.widths??={};
      function width(k){
        const i=input(widths[k]||147,'Ширина · '+names[k]);i.type='range';i.min=95;i.max=420;
        i.oninput=()=>widths[k]=Number(i.value);return i;
      }
      modal('Столбцы таблицы',...Object.entries(names).map(([k,label])=>bar(tick(label,order.includes(k),on=>{
        if(on)order.push(k);else order.splice(order.indexOf(k),1);columns();
      }),button('↑',()=>{const i=order.indexOf(k);if(i>0)[order[i-1],order[i]]=[order[i],order[i-1]];columns();}),small(order.includes(k)?String(order.indexOf(k)+1):''),width(k))),
        primary('Применить',()=>{options();render();dialog.close();}));
    }
    function bulk(){
      const d=state.dictionary,ids=[...checked];
      const topic=select(Object.fromEntries(d.topics.map(t=>[t.id,t.name])),d.topics[0]?.id);
      const exercise=select(exercises,'1');
      function previewBulk(isTopic,on){
        const key=isTopic?'topicIds':'disabled',value=isTopic?topic.value:exercise.value;
        if(!value)throw Error('Сначала выберите тему или упражнение');
        const label=isTopic?get(d.topics,value).name:exercises[value];
        const version=serial,changes=[],skipped=[];
        const describe=values=>isTopic?values.map(id=>get(d.topics,id)?.name??id).join(', ')||'Без темы':
          values.includes(value)?'Отключено':'Разрешено';
        for(const id of ids){
          const m=get(d.meanings,id);
          if(!m){skipped.push(small('Значение недоступно · '+id));continue;}
          const before=m[key]??[],next=split(before,value,isTopic?on:!on);
          if(A.same(before,next)||isTopic&&!next.length){
            skipped.push(small(meaningName(m)+' · '+(isTopic&&!next.length?'последняя тема':'без изменений')));
          }else changes.push({m,before,next});
        }
        const confirm=primary('Применить · '+changes.length,()=>{
          if(serial!==version || !A.same(ids,[...checked])){
            bulk();throw Error('Выбор или данные изменились. Проверьте состав правки ещё раз.');
          }
          dialog.close();
          mutate(()=>{for(const {m,next} of changes){
            m[key]=next;state.edits[m.entryId]={at:when(),source:'Массовая правка'};
          }});
        });
        confirm.disabled=!changes.length;
        modal('Проверка массовой правки',text(label),small('Пропущено · '+skipped.length+' · Изменения можно отменить одним действием.'),
          box(...changes.map(({m,before,next})=>el('div','',el('strong','',meaningName(m)),text(describe(before)+' → '+describe(next)))),
            ...skipped),bar(button('Назад',bulk),confirm));
      }
      modal('Выбрано значений · '+ids.length,field('Тема',topic),bar(primary('Добавить тему',()=>previewBulk(true,true)),
        button('Снять тему',()=>previewBulk(true,false))),
        field('Упражнение',exercise),bar(button('Разрешить',()=>previewBulk(false,true)),
          button('Отключить',()=>previewBulk(false,false))),
        ...ids.map(id=>get(d.meanings,id)&&small(meaningName(get(d.meanings,id)))));
    }
    const issueTip=el('div','au-issue-tip');
    issueTip.hidden=true;issueTip.setAttribute('role','tooltip');document.body.append(issueTip);
    const hideTip=()=>{issueTip.hidden=true;};
    document.addEventListener('scroll',hideTip,true);
    window.addEventListener('resize',hideTip);
    function showTip(anchor,lines){
      issueTip.replaceChildren(...lines.map(label=>el('div','',label)));
      issueTip.hidden=false;
      const r=anchor.getBoundingClientRect();
      issueTip.style.left=Math.max(6,Math.min(innerWidth-issueTip.offsetWidth-6,r.right-issueTip.offsetWidth))+'px';
      issueTip.style.top=(r.top>=issueTip.offsetHeight+8?r.top-issueTip.offsetHeight-6:r.bottom+6)+'px';
    }
    function markChanges(link){
      const fields=unsaved.get(link.dataset.entryId);
      const old=link.querySelector('.au-change-dot');
      if(!fields){old?.remove();link.onfocus=link.onblur=null;return;}
      const dot=old||el('span','au-change-dot');
      dot.title='';dot.setAttribute('role','img');
      dot.setAttribute('aria-label','Несохранённые изменения, '+[...fields].join(', '));
      dot.onmouseenter=()=>showTip(dot,['Несохранённые изменения',...[...fields].map(f=>'• '+f)]);
      dot.onmouseleave=link.onblur=hideTip;
      link.onfocus=()=>{if(link.matches(':focus-visible'))dot.onmouseenter();};
      if(!old)link.querySelector('strong').prepend(dot);
    }
    function issueBadges(entry,problems,mode,{meaningIds,meaningId}={}){
      const box=el('div','au-badges');
      if(!problems.length)return box;
      const counts=Object.keys(levels).map(key=>[key,problems.filter(p=>p.level===key).length]).filter(([,n])=>n);
      const compact=mode==='compact';
      for(const [severity,n] of compact?counts.slice(0,1):counts){
        const total=compact?problems.length:n;
        const lines=meaningId?counts.flatMap(([k])=>problems.filter(p=>p.level===k).map(p=>levels[k]+' · '+p.message)):
          (compact?counts:[[severity,n]]).map(([k,count])=>levels[k]+' — '+count);
        const badge=button('',()=>{
          issueFilter={entryId:entry.id,meaningIds,meaningId,level:compact?'':severity};
          switchTo('issues');
        },'au-badge');
        badge.dataset.severity=severity;
        badge.append(el('b','',severityMarks[severity]),String(total));
        const name=meaningId?meaningName(get(state.dictionary.meanings,meaningId)):
          meaningId===null?entry.en+' · общие замечания':entry.en;
        badge.setAttribute('aria-label',name+'. '+lines.join('. '));
        badge.onmouseenter=()=>requestAnimationFrame(()=>{
          if(badge.matches(':hover, :focus'))showTip(badge,lines);
        });
        badge.onfocus=badge.onmouseenter;
        badge.onmouseleave=badge.onblur=hideTip;
        badge.onkeydown=event=>{
          if(event.key==='Escape'){event.stopPropagation();hideTip();}
        };
        box.append(badge);
      }
      return box;
    }
    function cardBadges(entry,meaningId=null){
      // null — только общие замечания, конкретный ID — только это значение.
      const active=(issueIndex.get(entry.id)??[]).filter(x=> (x.meaningId??null)===meaningId && A.issueState(state,x)==='active');
      return issueBadges(entry,active,'compact',{meaningId});
    }
    function library(){
      const d=state.dictionary,center=el('div','au-center'),entries=el('div','au-entries');
      let neighbors,visibleRows,rendered=new Map();
      function moveTo(target,direction){
        choose(target.id);
        const same=root.querySelector('.au-step [data-direction="'+direction+'"]:enabled');
        (same??root.querySelector('.au-step button:enabled'))?.focus({preventScroll:true});
      }
      function arrow(symbol,direction){
        const node=button(symbol,()=>{
          hideTip();
          if(neighbors[direction])moveTo(neighbors[direction],direction);
          else if(direction==='next')showEnd();
        });
        node.dataset.direction=direction;
        node.onmouseenter=()=>showTip(node,[node.getAttribute('aria-label')]);
        node.onfocus=()=>{if(node.matches(':focus-visible'))node.onmouseenter();};
        node.onmouseleave=node.onblur=hideTip;
        node.onkeydown=event=>{
          if(event.key==='Escape' && !issueTip.hidden){event.stopPropagation();hideTip();}
        };
        return node;
      }
      const previous=arrow('←','previous'),next=arrow('→','next');
      function showEnd(){
        const first=visibleRows[0];
        if(!first)return;
        const heading=title('Достигнут конец списка');
        heading.id='au-review-end-title';
        const stay=button('Остаться на текущей записи',()=>end.close());
        stay.autofocus=true;
        const restart=primary('Начать сначала',()=>{
          end.close();
          moveTo(step.value==='meanings'?first.items[0].m:rowMeaning(first),'next');
        });
        const end=el('dialog','au-dialog au-review-end',heading,bar(restart,stay));
        end.setAttribute('aria-labelledby',heading.id);
        end.onclose=()=>end.remove();
        document.body.append(end);
        end.showModal();
      }
      const step=select({entries:'По записям',meanings:'По значениям'},settings.stepMode??'entries',value=>{
        settings.stepMode=value;options();updateStep();
        navigation.querySelector('button:hover')?.onmouseenter();
      },'Режим перехода');
      const navigation=el('div','au-step',previous,next,step);
      function updateStep(){
        const meanings=step.value==='meanings';
        previous.setAttribute('aria-label',meanings?'Предыдущее значение':'Предыдущая запись');
        next.setAttribute('aria-label',meanings?'Следующее значение':'Следующая запись');
        neighbors=A.reviewNeighbors(visibleRows,get(d.meanings,current),step.value,lastMeaning,reviewOrder);
        previous.disabled=!neighbors.previous;
        next.disabled=!visibleRows.length;
      }
      const search=input(query,'Поиск по словарю');search.type='search';search.id='dictionary-search';
      const count=el('div','au-summary');
      const view=select({compact:'Список',detail:'Подробно',table:'Таблица'},settings.view??'compact',v=>{settings.view=v;options();render();},'Вид');
      const sorting=select(sortingOptions,sort,v=>{sort=v;draw();revealSelection();},'Сортировка');
      function draw(searching=false){
        hideTip();
        const rows=results(),itemsInOrder=rows.flatMap(r=>r.items),ids=itemsInOrder.map(i=>i.m.id);
        if(searching && query && rows.length){
          const exact=itemsInOrder.filter(x=>x.rank===0);
          if(exact.length===1){current=exact[0].m.id;cardPos=0;}
        }
        if(ids.length && (!get(d.meanings,current) || (searching && query && !ids.includes(current)))){
          current=rowMeaning(rows[0]).id;cardPos=0;
        }
        visibleRows=rows;
        const context=JSON.stringify([current,query,activeFilters,sort]);
        if(context!==reviewContext || ids.includes(current)){
          reviewContext=context;
          reviewOrder=itemsInOrder.map(({m})=>({id:m.id,entryId:m.entryId}));
        }
        updateStep();
        const filters=Object.entries(activeFilters).filter(([,v])=>v);
        const fields=filterFields();
        const chips=filters.flatMap(([key,selection])=>{
          const values=csv(selection);
          return values.map(value=>button(filterName(fields,key,value)+' ×',()=>{
            setFilter(key,values.filter(v=>v!==value).join(','));
          },'au-chip'));
        });
        count.replaceChildren(bar(small('Записи · '+rows.length+'   Значения · '+ids.length),
          button('Фильтры',filterMenu),view,sorting,view.value==='table' && button('Столбцы',columns)),
          bar(...chips,
            button('Развернуть всё',()=>{expanded=new Set(rows.map(r=>r.e.id));collapsed.clear();draw();},'au-link'),
            button('Свернуть всё',()=>{expanded.clear();collapsed=new Set(rows.map(r=>r.e.id));draw();},'au-link'),
            button('Все результаты',()=>{ids.forEach(id=>checked.add(id));draw();},'au-link'),
            button('Видимые',()=>{
              const rect=entries.getBoundingClientRect();
              for(const node of entries.querySelectorAll('[data-ids]')){
                const r=node.getBoundingClientRect();if(r.bottom>rect.top && r.top<rect.bottom)node.dataset.ids.split(',').forEach(id=>checked.add(id));
              }draw();
            },'au-link')),
          ...(checked.size?[bar(primary('Изменить · '+checked.size,bulk),small('Скрыто · '+[...checked].filter(id=>!ids.includes(id)).length),
            button('Снять выбор',()=>{checked.clear();draw();}))]:[]));
        const output=[],fresh=new Map();
        entries.classList.toggle('au-compact',view.value==='compact');
        const table=view.value==='table';
        const cols=settings.columns??['ru','role','level','status'];
        if(table)output.push(el('div','au-row au-head',el('span','au-entry-cell','Запись'),el('span','au-badges','Замечания'),
          ...cols.map(c=>el('span','au-col',({ru:'Перевод',role:'Часть речи',level:'Уровень',status:'Статус',id:'ID',count:'Примеры',topic:'Темы',source:'Источник'})[c]))));
        for(const result of rows){
          const {e,items}=result;
          const total=ix.meanings.get(e.id).length,opened=(expanded.has(e.id)||(query||filters.length)&&!collapsed.has(e.id));
          const selected=items.some(i=>i.m.id===current);
          const signature=JSON.stringify([query,view.value,opened,e.en,selected?current:null,
            items.map(i=>[i.m.id,R.primary(i.m)?.ru,i.status,i.reason,checked.has(i.m.id),i.problems.map(p=>[p.id,p.message])]),
            [...unsaved.get(e.id)??[]]]);
          const previous=rendered.get(e.id);
          if(previous?.signature===signature){
            output.push(...previous.nodes);fresh.set(e.id,previous);continue;
          }
          const begin=output.length;
          const check=tick('',items.every(i=>checked.has(i.m.id)),on=>{for(const {m} of items)on?checked.add(m.id):checked.delete(m.id);draw();});
          check.firstChild.indeterminate=!check.firstChild.checked&&items.some(i=>checked.has(i.m.id));
          check.firstChild.setAttribute('aria-label','Выбрать '+e.en);
          const toggle=button(opened?'▾':'▸',()=>{if(opened){expanded.delete(e.id);collapsed.add(e.id);}else{expanded.add(e.id);collapsed.delete(e.id);}draw();},'au-link');
          toggle.setAttribute('aria-label','Значения '+e.en);toggle.setAttribute('aria-expanded',!!opened);
          const ru=items.map(x=>R.primary(x.m)?.ru).join(' · ');
          const first=items[0],problems=[...new Set(items.flatMap(i=>i.problems))];
          const openRow=()=>choose(rowMeaning(result).id);
          const link=button('',openRow,'au-row-link');
          link.title=e.en+' · '+(ru||'Без перевода');
          link.append(el('strong','',e.en+(total>1?'  · '+total:'')));
          link.dataset.entryId=e.id;
          if(unsaved.has(e.id))markChanges(link);
          if(!table)link.append(el('span','',ru||'Без перевода'));
          if(view.value==='detail')link.append(small(items.map(i=>R.roles[i.group.role]+' · '+(i.m.level||'Уровень не указан')).join(', ')+' · '+phases[first.status]));
          if(query){
            const reason=small(first.reason),start=first.reason.toLowerCase().indexOf(query.trim().toLowerCase(),first.reason.indexOf(' · ')+3);
            if(start>=0 && query.trim()){
              const end=start+query.trim().length;
              reason.replaceChildren(first.reason.slice(0,start),el('mark','',first.reason.slice(start,end)),first.reason.slice(end));
            }
            link.append(reason);
          }
          const badges=issueBadges(e,problems,view.value,{meaningIds:items.length<total?items.map(i=>i.m.id):undefined});
          const row=el('div','au-row'+(selected?' au-active':''),check,total>1?toggle:null,link);
          if(table)row.append(el('div','au-entry-cell',...row.children));
          if(table || problems.length)row.append(badges);
          if(view.value==='detail')row.classList.add('au-detail');
          row.dataset.ids=items.map(i=>i.m.id).join(',');
          if(table){
            row.classList.add('au-table');
            const fields={ru,role:items.map(x=>R.roles[x.group.role]).join(', '),level:items.map(x=>x.m.level||'—').join(', '),
              status:phases[first.status],id:e.id,source:state.edits[e.id]?.source??'Проект',count:items.reduce((n,x)=>n+x.ex.length,0),
              topic:first.m.topicIds.map(id=>get(d.topics,id)?.name).join(', ')};
            for(const k of cols)row.append(el('span','au-col',fields[k]));
          }
          output.push(row);
          if(opened && total>1){
            for(const {m,group} of items)output.push(bar(tick(' ',checked.has(m.id),v=>{v?checked.add(m.id):checked.delete(m.id);draw();}),
              button(R.roles[group.role]+' · '+(R.primary(m)?.ru||'—'),()=>choose(m.id),current===m.id?'au-active':'au-link')));
            if(items.length<total)output.push(button('Показать все значения',()=>{openRow();setFilter();},'au-link'));
          }
          fresh.set(e.id,{signature,nodes:output.slice(begin)});
        }
        rendered=fresh;
        // Сохраняем соседние строки и их фокус, даже если изменился порядок.
        const keep=new Set(output);
        for(const node of [...entries.children])if(!keep.has(node))node.remove();
        let cursor=entries.firstElementChild;
        for(const node of output){
          if(node!==cursor)entries.insertBefore(node,cursor);
          else cursor=node.nextElementSibling;
        }
        if(table)for(const row of entries.querySelectorAll('.au-head,.au-table')){
          const cells=[...row.querySelectorAll('.au-col')].slice(-cols.length);
          cols.forEach((key,i)=>cells[i].style.width=(settings.widths?.[key]||147)+'px');
        }
        if(!rows.length)entries.append(box(title('Нет совпадений'),
          query && filters.length?button('Искать во всём проекте',()=>openSelection({},query,sort)):null,
          button('Сбросить условия',()=>setFilter()),button('Создать запись',()=>createEntry(query))));
        const outside=$('au-outside');if(outside)outside.hidden=ids.includes(current);
        schedulePlace();
      }
      search.oninput=()=>{
        const old=current;
        if(!query && search.value)beforeSearch={current,listPos,cardPos,expanded:[...expanded]};
        query=search.value;collapsed.clear();listPos=0;
        if(!query && beforeSearch){
          ({current,listPos,cardPos}=beforeSearch);expanded=new Set(beforeSearch.expanded);beforeSearch=null;
        }
        draw(true);entries.scrollTop=listPos;revealSelection();
        if(old!==current){
          // При быстром поиске карточка меняется до отложенного сохранения разделов.
          rememberSections();
          const card=cardPanel(navigation);root.querySelector('.au-card').replaceWith(card);restoreCardScroll(card);
          if($('au-outside'))$('au-outside').hidden=!!entries.querySelector('.au-active');
        }
      };
      entries.onscroll=()=>{
        if(!entries.clientHeight)return;
        listPos=entries.scrollTop;listX=entries.scrollLeft;schedulePlace();
      };
      center.append(bar(search,primary('+ Добавить',()=>createEntry(query))),count,entries);
      redraw=draw;draw();
      selectCard=()=>{
        rememberSections();
        draw();
        const card=cardPanel(navigation);
        root.querySelector('.au-card').replaceWith(card);restoreCardScroll(card);
        layout.dataset.focus=settings.focus;layout.dataset.wide=settings.wide??'';
        const lists=quickLists();
        for(const count of root.querySelectorAll('[data-quick]'))count.textContent=lists[count.dataset.quick].length;
        revealSelection();
      };
      const card=cardPanel(navigation),side=sectionNav();
      const layout=el('div','au-layout',side,divider('left',side),center,divider('middle',center),card);
      layout.dataset.focus=settings.focus??'list';layout.dataset.wide=settings.wide??'';
      if(settings.fold)layout.classList.add('au-fold');
      for(const [key,panel] of Object.entries(panels))layout.style.setProperty('--'+key,(settings[key]||panel.width)+'px');
      root.append(layout);entries.scrollTop=listPos;entries.scrollLeft=listX;restoreCardScroll(card);
      side.scrollTop=sidePos;
      side.onscroll=()=>{if(side.clientHeight){sidePos=side.scrollTop;schedulePlace();}};
      revealSelection();
      // Если данные или высота окна изменились, сдвигаем только список и только до выбранной строки.
      function revealSelection(){
        const selected=entries.querySelector('.au-row.au-active');
        if(!selected || !entries.clientHeight)return;
        const area=entries.getBoundingClientRect(),row=selected.getBoundingClientRect();
        const meaning=entries.querySelector('.au-bar button.au-active')?.getBoundingClientRect();
        const bottom=meaning && meaning.bottom-row.top<=area.height?meaning.bottom:row.bottom;
        const top=area.top+(entries.querySelector('.au-head')?.offsetHeight??0);
        if(row.top<top)entries.scrollTop-=Math.ceil(top-row.top);
        else if(bottom>area.bottom)entries.scrollTop+=Math.ceil(bottom-area.bottom);
        listPos=entries.scrollTop;
      }
      if($('au-outside'))$('au-outside').hidden=!!entries.querySelector('.au-active');
    }

    const split=(a,id,on)=>on?[...new Set([...(a||[]),id])]:(a||[]).filter(x=>x!==id);
    function edit(label,obj,key,entry,kind='text'){
      const i=input(kind==='csv'?(obj[key]||[]).join(', '):obj[key],label,kind==='multiline');
      if(kind==='number'){i.type='number';i.min=1;}
      i.dataset.field=key;
      let group;
      i.onfocus=()=>group=Symbol();
      i.oninput=()=>{
        if((key==='note' && !i.value.trim()) || (!i.value && ['say','ipa','ruOccurrence','occurrence'].includes(key)))delete obj[key];
        else obj[key]=kind==='csv'?csv(i.value):kind==='number'?Number(i.value):i.value;
        touch(entry,'Вручную',{area:'field',group,label:'поле «'+label+'»'});
        if(entry){
          const link=root.querySelector('.au-row-link[data-entry-id="'+CSS.escape(entry)+'"]');
          if(link)markChanges(link);
        }
      };
      i.onchange=()=>{
        updateIndex();
        if(entry && !dialog.open && (key==='en'||key==='ru'))resolveEdits();
      };
      return field(label,i);
    }
    function topics(){
      const d=state.dictionary;
      const top={'':'Без родителя',...Object.fromEntries(d.topics.filter(t=>!t.parentId).map(t=>[t.id,t.name]))};
      const search=input('','Поиск темы'),body=box();
      function draw(){
        body.replaceChildren(...d.topics.filter(t=>D.norm(t.name).includes(D.norm(search.value))).map(t=>{
          const count=d.meanings.filter(m=>m.topicIds.includes(t.id)).length;
          const patterns=d.entries.filter(e=>e.slots?.some(slot=>slot.topicIds?.includes(t.id)));
          const possible={...top};delete possible[t.id];
          return bar(edit('Тема',t,'name'),field('Родительская тема',select(possible,t.parentId??'',v=>{
            if(v && d.topics.some(x=>x.parentId===t.id)){topics();throw Error('Сначала перенесите подтемы');}
            mutate(()=>{if(v)t.parentId=v;else delete t.parentId;});topics();
          })),button('Используется · '+count,()=>{dialog.close();setFilter('topic',t.id);}),
          patterns.length?button('Конструкции · '+patterns.length,()=>modal(t.name,...patterns.map(e=>button(e.en,()=>{
            dialog.close();openEntry(e.id);
          })),button('Назад',topics))):null,
          !count && !patterns.length && !get(live.dictionary.topics,t.id) && !d.topics.some(x=>x.parentId===t.id) &&
            button('Удалить',()=>{mutate(()=>d.topics.splice(d.topics.indexOf(t),1));topics();}));
        }));
      }
      search.oninput=draw;draw();
      modal('Темы и подтемы',bar(search,button('+ Новая тема',()=>{const name=prompt('Название темы')?.trim();if(name){
        mutate(()=>d.topics.unshift({id:uid('topic'),name}));topics();
      }})),body);
    }
    function reviewDuplicates(candidate,finish,decisions=[]){
      const d=candidate.dictionary,match=A.duplicates(d)[0];
      if(!match)return finish(candidate,decisions);
      const {keep,other,exception}=match;
      const a=get(d.meanings,keep),b=get(d.meanings,other);
      const label=get(d.entries,a.entryId).en+' · '+R.roles[exception.role]+' · '+R.primary(a).ru;
      const describe=(m,name)=>box(el('strong','',name),small(m.id),
        text(m.translations.map(t=>t.ru).join(' · ')),m.note && text(m.note),
        small('Темы · '+(m.topicIds.map(id=>get(d.topics,id)?.name??id).join(', ')||'—')),
        small('Примеры · '+d.examples.filter(x=>x.meaningId===m.id).length));
      const decide=decision=>{
        const resolved=A.resolveDuplicate(candidate,match,decision);
        reviewDuplicates(resolved,finish,[...decisions,{keep,other,decision,label}]);
      };
      const show=()=>modal('Совпадение значений',title(label),
        text('Совпали английский заголовок, часть речи и основной перевод.'),
        el('div','au-grid',describe(a,'Сохраняемое значение'),describe(b,'Присоединяемое значение')),
        text('Объединение перенесёт переводы, примеры, темы и связи. При разных настройках одного задания сохранятся настройки первого значения.'),
        bar(primary('Объединить',()=>decide('merge')),
          button('Оставить отдельно…',()=>modal('Подтвердите исключение',title(label),
            text('Появятся два отдельных значения с одинаковым переводом и раздельным прогрессом.'),
            bar(button('Вернуться',show),button('Подтвердить исключение',()=>decide('exception')))))));
      show();
    }
    const resolvedId=(d,id)=>d.mergedMeanings?.find(x=>x.from===id)?.to??id;
    function resolveEdits(){
      if(!A.duplicates(state.dictionary).length)return false;
      reviewDuplicates(state,(next,decisions)=>{
        current=resolvedId(next.dictionary,current);
        applyState(next);dialog.close();checked.clear();
        for(const x of decisions){
          const id=get(state.dictionary.meanings,resolvedId(state.dictionary,x.keep))?.entryId;
          if(id)state.edits[id]={at:when(),source:'Вручную'};
        }
        touch(null,'Вручную',{label:'обработку совпадений'});
        if(current)rememberMeaning(current);
        render();notice('Совпадения обработаны. Сохраните рабочую редакцию.');
      });
      return true;
    }
    function createEntry(value='',existing){
      const d=state.dictionary,en=input(existing?.en??value,'Английский заголовок'),ru=input('','Основной перевод');
      en.disabled=!!existing;
      const kind=select(norms,existing?.kind??'word');kind.disabled=!!existing;
      const role=select(R.roles,existing?.groups[0].role??'noun');
      const matches=box();
      function check(){
        matches.replaceChildren();
        const q=D.norm(en.value);if(!q || existing)return;
        for(const m of d.meanings){
          const e=get(d.entries,m.entryId);if(!e || !D.lexeme(e,m,[],true).terms.includes(q))continue;
          matches.append(bar(small('В проекте'),button(meaningName(m),()=>{dialog.close();choose(m.id);}),button('+ Значение',()=>createEntry('',e))));
        }
        for(const row of ref.search(q).filter(x=>x.score<=2).slice(0,8)){
          matches.append(bar(small('Справочник'),button(row.entry.en+' · '+R.primary(row.m).ru,()=>{
            en.value=row.entry.en;role.value=row.group.role;kind.value=row.entry.kind;ru.value=R.primary(row.m).ru;check();
          })));
        }
      }
      en.oninput=check;check();
      modal(existing?'Новое значение':'Добавить запись',field('Тип',kind),field('Английский заголовок',en),matches,
        field('Часть речи',role),field('Основной перевод',ru),primary(existing?'Добавить значение':'Создать черновик',()=>{
          const name=en.value.trim();if(!name)throw Error('Введите английский заголовок');
          const q=D.norm(name);
          const same=d.entries.find(x=>x.kind===kind.value && D.norm(x.en)===q);
          if(!existing && same && !ru.value.trim())return createEntry('',same);
          const base=existing??same;
          const draft=R.manual(name,role.value,base),{entry,m}=draft;
          entry.kind=kind.value;m.translations[0].ru=ru.value.trim();
          if(entry.kind==='pattern'){
            entry.slots??=[...new Set(Array.from(name.matchAll(/\{([^{}]+)\}/g),x=>x[1]))].map(id=>({id,label:id}));
            if(!base){entry.groups[0].forms=[];entry.voices=[];m.formIds=[];delete m.voiceId;}
          }
          const suggested=ref.matchMeaning(entry,draft.group,m)?.m.grammar;
          if(suggested?.length)R.setGrammar(draft.group,m,suggested);
          const draftState=copy(state),draftDictionary=draftState.dictionary;
          if(base)draftDictionary.entries[d.entries.indexOf(base)]=entry;else draftDictionary.entries.push(entry);
          draftDictionary.meanings.push(m);
          reviewDuplicates(draftState,(next,decisions)=>{
            const id=resolvedId(next.dictionary,m.id);
            dialog.close();
            if(id!==m.id && decisions.length===1){
              choose(id);notice('Открыто существующее значение. Повторная запись не создана.');
              return;
            }
            applyState(next);touch(entry.id);query='';activeFilters={};choose(id);
          });
        }));
    }
    function confirmForms(e,m,g){
      const refRow=ref.matchMeaning(e,g,m)??ref.search(e.en,g.role).find(r=>r.entry.kind===e.kind && D.norm(r.entry.en)===D.norm(e.en));
      if(!refRow)throw Error('Справочник не содержит подходящей группы. Заполните формы вручную.');
      modal('Предложения en-US',...refRow.group.forms.map(f=>text(f.en+' · '+(R.labels[f.features.join(' ')]||f.features.join(' '))+' · '+(get(refRow.entry.voices,f.voiceId)?.ipa||'—'))),
        text('Будут добавлены недостающие формы и заполнены пустые поля. Заполненные поля сохранятся.'),
        primary('Подтвердить формы',()=>{
          dialog.close();mutate(()=>{
            for(const f of refRow.group.forms){
              let cur=g.forms.find(x=>A.same(x.features,f.features));
              const voice=get(refRow.entry.voices,f.voiceId);
              if(!cur){
                const voiceId=uid('voice');e.voices.push({...copy(voice),id:voiceId});
                cur={...copy(f),id:uid('form'),voiceId};g.forms.push(cur);
              }else{
                cur.en||=f.en;const v=get(e.voices,cur.voiceId);
                if(v && voice){v.ipa||=voice.ipa;if(!v.say && voice.say)v.say=voice.say;}
              }
              if(refRow.m.formIds.includes(f.id) && R.fitsGrammar(cur,m.grammar))
                m.formIds=split(m.formIds,cur.id,true);
            }
          },e.id);
        }));
    }
    function revealSection(panel,section,field){
      section.open=true;
      const head=panel.querySelector('.au-card-head'),summary=section.querySelector('summary');
      panel.scrollTop+=summary.getBoundingClientRect().top-head.getBoundingClientRect().bottom-8;
      const target=field??summary;
      target.focus({preventScroll:true});
      const rect=target.getBoundingClientRect();
      if(rect.bottom>panel.getBoundingClientRect().bottom || rect.top<0 || rect.bottom>innerHeight)
        target.scrollIntoView({block:'nearest'});
      cardPos=panel.scrollTop;schedulePlace();
    }
    function cardContents(panel,meaning,sections){
      const trigger=el('button','au-toc-trigger','Оглавление');
      trigger.type='button';
      const menu=el('div','au-toc');
      menu.id='au-card-contents';menu.popover='auto';
      trigger.popoverTargetElement=menu;
      trigger.setAttribute('aria-controls',menu.id);
      trigger.setAttribute('aria-expanded','false');
      function toggleAll(open){
        menu.hidePopover();
        for(const node of panel.querySelectorAll('details'))node.open=open;
        panel.scrollTop=cardPos=0;
        trigger.focus({preventScroll:true});schedulePlace();
      }
      menu.addEventListener('beforetoggle',event=>{
        const opening=event.newState==='open';
        trigger.setAttribute('aria-expanded',String(opening));
        if(!opening)return;
        hideTip();
        const active=issues.filter(i=>i.entryId===meaning.entryId && (!i.meaningId||i.meaningId===meaning.id) &&
          A.issueState(state,i)==='active');
        const targets=active.map(i=>sections[A.cardSection(i)]??sections.properties);
        menu.replaceChildren();
        for(const section of Object.values(sections)){
          if(!section)continue;
          const count=targets.filter(t=>t===section).length;
          const item=button(sectionName(section),()=>{
            menu.hidePopover();revealSection(panel,section);
          },'au-toc-item');
          const counter=el('span',count?'au-toc-count au-pending':'au-toc-count',String(count));
          counter.setAttribute('aria-hidden','true');
          counter.title='Активных замечаний · '+count;
          item.setAttribute('aria-description',counter.title);
          item.append(counter);menu.append(item);
        }
        menu.append(bar(button('Развернуть всё',()=>toggleAll(true)),button('Свернуть всё',()=>toggleAll(false))));
        const r=trigger.getBoundingClientRect(),below=innerHeight-r.bottom-12,above=r.top-12;
        const up=below<380 && above>below;
        menu.style.left=Math.max(6,Math.min(r.left,innerWidth-326))+'px';
        menu.style.top=up?'auto':(r.bottom+5)+'px';
        menu.style.bottom=up?(innerHeight-r.top+5)+'px':'auto';
        menu.style.maxHeight=Math.max(90,up?above:below)+'px';
      });
      return el('div','au-toc-wrap',trigger,menu);
    }
    function levelPicker(m,change){
      const current=m.level??'';
      function option(level){
        const label=level||'Не указан';
        const hint=level?level+' · '+levelDescriptions[level[0]]:'Убрать уровень у выбранного значения';
        const choice=button(label,()=>{
          if(level===current)return;
          change(()=>{if(level)m.level=level;else delete m.level;});
          root.querySelector('.au-levels [aria-pressed="true"]')?.focus({preventScroll:true});
        });
        choice.dataset.band=level[0]??'';
        choice.setAttribute('aria-pressed',String(level===current));
        choice.setAttribute('aria-description',hint);
        choice.onmouseenter=choice.onfocus=()=>showTip(choice,[hint]);
        choice.onmouseleave=choice.onblur=hideTip;
        choice.onkeydown=event=>{
          if(event.key==='Escape' && !issueTip.hidden){event.stopPropagation();hideTip();}
        };
        return choice;
      }
      const choices=el('div','au-levels',option(''),el('div','au-level-scale',...Object.keys(levelsCEFR).map(option)));
      choices.setAttribute('role','group');
      choices.setAttribute('aria-label','Уровень CEFR');
      return el('div','au-field',el('span','','Уровень CEFR'),choices);
    }
    function cardPanel(navigation){
      const d=state.dictionary,m=get(d.meanings,current),panel=el('div','au-card');
      panel.onscroll=()=>{if(panel.clientHeight){cardPos=panel.scrollTop;schedulePlace();}};
      translationView=m?A.cardTranslations(m,translationView):null;
      if(!m){panel.append(title('Выберите запись'));return panel;}
      panel.dataset.meaning=m.id;
      const e=get(d.entries,m.entryId),g=get(e.groups,m.groupId);
      const change=fn=>mutate(fn,e.id);
      const fieldEdit=(label,obj,key,kind)=>edit(label,obj,key,e.id,kind);
      const all=ix.meanings.get(e.id)??[];
      const ex=ix.examples.get(m.id)??[];
      const voiceLabels=Object.fromEntries(e.voices.map((v,i)=>[v.id,(i+1)+' · '+(v.ipa||v.say||'Без транскрипции')]));
      const voicePick=(owner)=>field('Произношение',select(voiceLabels,owner.voiceId,v=>change(()=>owner.voiceId=v)));
      const outside=small('Вне фильтра');outside.id='au-outside';
      const nav=bar(button('← К результатам',()=>{
        settings.focus='list';settings.wide='';render();root.querySelector('#dictionary-search')?.focus();
      }),'',back.length?button('Назад',()=>{[current,listPos,cardPos]=back.pop();rememberMeaning(current);render();}):null,
        navigation,outside);
      const favorite=favorites.includes(e.id);
      const translationText=x=>R.primary(x)?.ru?.trim()||'без перевода';
      const headline=title(e.en),subtitle=el('div','au-card-translation',translationText(m));
      const heading=el('div','au-card-heading',headline,subtitle);
      for(const line of [headline,subtitle]){
        line.tabIndex=0;
        line.onmouseenter=()=>{
          if(line.scrollWidth>line.clientWidth)showTip(line,[line.textContent]);
          else hideTip();
        };
        // Сначала браузер прокручивает карточку к строке, получившей фокус.
        line.onfocus=()=>requestAnimationFrame(()=>{
          if(document.activeElement===line)line.onmouseenter();
        });
        line.onmouseleave=line.onblur=hideTip;
        line.onkeydown=event=>{
          if(event.key==='Escape' && !issueTip.hidden){event.stopPropagation();hideTip();}
        };
      }
      function updateHeading(line,value){
        line.textContent=value;
        if(line.matches(':hover'))line.onmouseenter();
      }
      const listen=rate=>speak(D.voice(D.lexeme(e,m),null,ex[0])?.say,rate);
      const playback=el('div','au-playback',
        iconButton('▶ 1×','Прослушать с обычной скоростью',()=>listen(1)),
        iconButton('▶ 0,75×','Прослушать замедленно',()=>listen(0.75)));
      const actions=bar(
        iconButton(favorite?'★':'☆',favorite?'Убрать из избранного':'В избранное',()=>{
          if(favorite)favorites.splice(favorites.indexOf(e.id),1);else favorites.unshift(e.id);
          options();render();
        }),
        playback,
        button('Предпросмотр',()=>simulate(m.id)),cardBadges(e));
      const head=el('div','au-card-head',nav,bar(heading,actions),
        small(norms[e.kind]+' · '+(state.edits[e.id]&&!state.edits[e.id].published?phases[state.phase]:phases.published)));
      const grouped=all.length>3;
      const roleName=x=>R.roles[get(e.groups,x.groupId)?.role]||'Часть речи не указана';
      const meaningLabel=x=>grouped?translationText(x):roleName(x)+' · '+translationText(x);
      function updateMeaningButton(option,x){
        const extra=x.translations.filter(t=>!t.primary && t.ru.trim()).map(t=>t.ru.trim());
        option.replaceChildren(el('span','au-meaning-label',meaningLabel(x)));
        if(!extra.length){
          option.removeAttribute('aria-description');
          option.onfocus=option.onblur=option.onkeydown=null;
          return;
        }
        const counter=el('span','au-translation-count','+'+extra.length);
        counter.setAttribute('aria-hidden','true');
        option.setAttribute('aria-description','Дополнительные переводы · '+extra.join(', '));
        const showTranslations=()=>showTip(counter,['Дополнительные переводы',...extra.map(value=>'• '+value)]);
        counter.onmouseenter=()=>requestAnimationFrame(()=>{
          if(counter.matches(':hover'))showTranslations();
        });
        counter.onmouseleave=option.onblur=hideTip;
        option.onfocus=()=>requestAnimationFrame(()=>{
          if(option.matches(':focus-visible'))showTranslations();
        });
        option.onkeydown=event=>{
          if(event.key==='Escape' && !issueTip.hidden){event.stopPropagation();hideTip();}
        };
        option.append(counter);
      }
      const meaningBar=el('div',grouped?'au-meanings au-meanings-grouped':'au-meanings au-bar');
      meaningBar.setAttribute('role','group');
      meaningBar.setAttribute('aria-label','Значения записи');
      const sections=new Map();
      for(const x of all){
        const role=roleName(x);
        if(grouped && !sections.has(role)){
          const section=el('div','au-meaning-group',el('div','au-meaning-role',role));
          section.setAttribute('role','group');
          section.setAttribute('aria-label',role);
          sections.set(role,section);
          meaningBar.append(section);
        }
        const option=button('',()=>choose(x.id),x===m?'au-meaning au-active':'au-meaning');
        updateMeaningButton(option,x);
        option.setAttribute('aria-pressed',String(x===m));
        const choice=el('div','au-meaning-choice',option,cardBadges(e,x.id));
        choice.dataset.meaningId=x.id;
        (sections.get(role)??meaningBar).append(choice);
      }
      meaningBar.append(button('+ Значение',()=>createEntry('',e)));
      const grammar=el('div','au-grammar');
      grammar.setAttribute('role','group');
      grammar.setAttribute('aria-label','Грамматические признаки');
      function showGrammar(){
        const options=R.grammarOptions[g.role]??[],values=m.grammar??[];
        const extra=values.filter(x=>!options.includes(x));
        const suggested=ref.matchMeaning(e,g,m)?.m.grammar?.filter(x=>options.includes(x))??[];
        const apply=next=>change(()=>R.setGrammar(g,m,next));
        const label=x=>Object.hasOwn(R.grammarLabels,x)?R.grammarLabels[x]:x;
        const choices=options.map(x=>tick(label(x),values.includes(x),on=>
          apply(on?[...extra,x]:values.filter(v=>v!==x))));
        const suggestion=suggested.length && !A.same(suggested,values.filter(x=>options.includes(x)))
          ? button('Из справочника · '+suggested.map(label).join(', '),()=>apply([...extra,...suggested]),'au-link') : null;
        const custom=button('+ Свой признак',()=>{
          const value=input('','Название признака');
          modal('Дополнительный признак',field('Название признака',value),primary('Добавить',()=>{
            const tag=value.value.trim();
            if(!tag || tag.includes(','))throw Error('Введите один признак.');
            if(values.some(x=>D.norm(x)===D.norm(tag)))throw Error('Этот признак уже указан.');
            if(Object.entries(R.grammarLabels).some(([key,name])=>[D.norm(key),D.norm(name)].includes(D.norm(tag))))
              throw Error('Это стандартный признак. Проверьте часть речи и выберите его в списке.');
            dialog.close();apply([...values,tag]);
          }));
          value.focus();
        },'au-link');
        grammar.replaceChildren(bar(small('Грамматические признаки'),custom),
          choices.length?bar(...choices):small('Для этой роли нет стандартных признаков.'));
        if(extra.length)grammar.append(small('Другие признаки записи'),bar(...extra.map(x=>
          tick(label(x),true,()=>apply(values.filter(v=>v!==x))))));
        if(suggestion)grammar.append(suggestion);
      }
      showGrammar();
      const addTranslation=button('+ Перевод',()=>change(()=>{
        m.translations.push({id:uid('tr'),ru:'',display:true,practice:false,primary:false});
      }));
      const translationFields=new Map();
      function updateTranslations(){
        addTranslation.disabled=m.translations.some(t=>!t.ru.trim());
        addTranslation.title=addTranslation.disabled?'Сначала заполните пустое поле перевода':'';
        const repeats=new Set(A.duplicateTranslations(m).flat());
        for(const [tr,{input,warning}] of translationFields){
          const invalid=repeats.has(tr);
          warning.hidden=!invalid;
          input.setAttribute('aria-invalid',String(invalid));
          if(invalid)input.setAttribute('aria-describedby',warning.id);
          else input.removeAttribute('aria-describedby');
        }
      }
      function translationField(tr){
        const control=fieldEdit('Перевод',tr,'ru');
        const warning=el('span','au-duplicate-note','Повтор перевода');
        warning.id='au-duplicate-translation-'+translationFields.size;
        control.firstChild.append(warning);
        translationFields.set(tr,{input:control.control,warning});
        control.oninput=()=>{
          updateTranslations();
          if(tr===R.primary(m)){updateHeading(subtitle,translationText(m));showGrammar();}
          updateMeaningButton(meaningBar.querySelector('.au-active'),m);
        };
        return control;
      }
      function optionalNote(owner){
        const isMeaning=owner===m;
        const add=button(isMeaning?'+ Пометка':'+ Примечание',()=>{
          const field=editor();
          add.replaceWith(field);
          field.querySelector('textarea').focus();
        },'au-link au-add-note');
        function editor(){
          const field=fieldEdit(isMeaning?'Пометка значения':'Примечание к переводу',owner,'note','multiline');
          field.classList.add('au-note');
          if(!CSS.supports('field-sizing','content')){
            // Скрытый текст задаёт высоту той же ячейки при вводе и изменении ширины.
            const area=field.querySelector('textarea'),measure=el('span','au-note-measure');
            const sync=()=>measure.textContent=area.value+'\u200b';
            area.addEventListener('input',sync);
            sync();
            field.append(el('span','au-note-grid',measure,area));
          }
          field.addEventListener('focusout',()=>{
            if(owner.note?.trim())return;
            const collapse=()=>{
              if(!field.matches(':focus-within') && !owner.note?.trim())field.replaceWith(add);
            };
            // Не сдвигаем нажатую кнопку до завершения щелчка.
            if(panel.matches(':active'))window.addEventListener('pointerup',()=>setTimeout(collapse,0),{once:true});
            else collapse();
          });
          return field;
        }
        return owner.note?.trim()?editor():add;
      }
      function deleteTranslation(tr){
        if(d.synonyms.some(link=>link.directions.some(dir=>dir.translationIds?.includes(tr.id))))
          throw Error('Перевод выбран для синонима. Сначала измените ограничение в разделе «Связи и использование».');
        if(A.translationInTraining(state.training,tr.id))
          throw Error('Перевод используется в заданиях. Сначала переназначьте связь.');
        const remove=()=>change(()=>m.translations.splice(m.translations.indexOf(tr),1));
        const ru=tr.ru.trim();
        if(!ru)return remove();
        const heading=title('Удалить перевод «'+ru+'»?');
        heading.id='au-delete-translation-title';
        const cancel=button('Отмена',()=>prompt.close());
        cancel.autofocus=true;
        const confirmDelete=button('Удалить',()=>{prompt.close();remove();},'au-delete');
        const prompt=el('dialog','au-dialog au-delete-translation',heading,bar(cancel,confirmDelete));
        prompt.setAttribute('aria-labelledby',heading.id);
        prompt.onclose=()=>prompt.remove();
        document.body.append(prompt);
        prompt.showModal();
      }
      function translationAction(tr){
        const links=A.translationLinks(state.training,tr.id);
        if(!links.length)return tr.primary?null:button('Удалить',()=>deleteTranslation(tr));
        const show=button('Где используется',()=>translationUsage(m,tr,links,change),'au-usage');
        show.append(el('span','au-translation-count',String(links.length)));
        return show;
      }
      function renderExample(node,x){
        const line=x.source && lines.get(A.sourceId(x.source));
        const hits=A.exampleHighlights(e,x,line);
        const values={en:line?.en||x.en||'Новый пример',ru:line?.ru||x.ru||'Без перевода'};
        const fragments=[];
        let hovered,focused;
        function highlight(){
          const active=hovered??focused;
          for(const {mark,pairs} of fragments)
            mark.classList.toggle('au-pair-active',!!active && pairs.some(pair=>active.includes(pair)));
        }
        function fragment(value,lang,links){
          const mark=el('mark','',value);
          // Нажатие внутри подписи флажка не должно менять применимость перевода.
          mark.onclick=event=>{
            event.preventDefault();
            if(mark.tabIndex===0)mark.focus({preventScroll:true});
          };
          const pairs=links.filter(h=>h.ru);
          if(!pairs.length)return mark;
          fragments.push({mark,pairs});
          const other=lang==='en'?'ru':'en';
          const translations=pairs.map(h=>values[other].slice(h[other].start,h[other].end));
          mark.tabIndex=0;
          mark.setAttribute('role','button');
          mark.setAttribute('aria-label',value+' → '+translations.join(', '));
          mark.onpointerenter=event=>{
            if(event.pointerType!=='touch'){hovered=pairs;highlight();}
          };
          mark.onpointerleave=()=>{hovered=null;highlight();};
          mark.onfocus=()=>{focused=pairs;hovered=null;highlight();};
          mark.onblur=()=>{focused=null;highlight();};
          mark.onkeydown=event=>{
            if(event.key==='Escape'){
              event.stopPropagation();hovered=null;mark.blur();
            }else if(event.key==='Enter'||event.key===' '){
              event.preventDefault();hovered=null;highlight();
            }
          };
          return mark;
        }
        function marked(lang){
          const value=values[lang];
          const links=hits.filter(h=>h[lang]);
          // При общем или пересекающемся переводе печатаем каждый участок текста один раз.
          const bounds=[...new Set(links.flatMap(h=>[h[lang].start,h[lang].end]))].sort((a,b)=>a-b);
          const parts=[];
          let cursor=0;
          for(const end of bounds){
            const matches=links.filter(h=>h[lang].start<=cursor && h[lang].end>=end);
            const text=value.slice(cursor,end);
            if(text)parts.push(matches.length?fragment(text,lang,matches):text);
            cursor=end;
          }
          return [...parts,value.slice(cursor)];
        }
        node.replaceChildren(el('span','',marked('en')),small(marked('ru')));
        if(node.tagName==='SPAN')node.append(small(line?.title||'Учебный пример'));
      }
      function exampleText(x,tag='span'){
        const node=el(tag,'au-example-text');
        node.dataset.exampleText=x.id;
        renderExample(node,x);
        return node;
      }
      function refreshExample(x){
        for(const node of panel.querySelectorAll('[data-example-text="'+CSS.escape(x.id)+'"]'))renderExample(node,x);
      }
      function editAnnotation(x,tr){
        const line=x.source && lines.get(A.sourceId(x.source));
        const key=tr?tr.id:'';
        function save(update){
          dialog.close();
          change(update);
          root.querySelector('[data-edit-example="'+CSS.escape(x.id)+'"][data-from-translation="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
        }
        if(!x.source)return practiceAnnotation(e,x,save);
        if(!line)throw Error('Источник не найден');
        const pick=fragmentPicker(line,x);
        const form=select({'':'Без формы',...Object.fromEntries(g.forms.filter(f=>m.formIds.includes(f.id)).map(f=>[f.id,f.en]))},x.formId??'');
        modal('Разметка сюжетного примера',small(line.title+' · '+line.id),...pick.texts,...pick.controls,
          field('Форма',form),primary('Сохранить разметку',()=>{
            const mark=pick.read();
            A.checkSourceMark(d,line,x,mark);
            save(()=>{
              delete x.ru;delete x.ruOccurrence;delete x.formId;
              Object.assign(x,mark);
              if(form.value)x.formId=form.value;
            });
          }));
      }
      function annotationButton(x,tr){
        const open=()=>editAnnotation(x,tr);
        const b=tr?iconButton('✎','Изменить разметку · '+x.en+' · '+(x.occurrence??1),open):button('Разметить',open);
        b.dataset.editExample=x.id;
        b.dataset.fromTranslation=tr?.id??'';
        return b;
      }
      function translationExamples(tr){
        const selected=new Set(tr.exampleIds??ex.map(x=>x.id));
        const count=ex.filter(x=>selected.has(x.id)).length;
        const summary=!ex.length?'нет примеров':tr.exampleIds?count+' из '+ex.length:'все '+ex.length;
        const list=details('Примеры · '+summary,false);
        list.classList.add('au-translation-examples');
        list.dataset.sectionKey='translation-examples:'+tr.id;
        const rows=el('div','au-example-scroll');
        rows.onscroll=schedulePlace;
        list.append(rows);
        function option(id,label,x){
          const node=tick(label,selected.has(id),enabled=>{
            change(()=>A.setTranslationExample(tr,ex,id,enabled));
            const key=CSS.escape(list.dataset.sectionKey);
            root.querySelector('[data-section-key="'+key+'"] [data-example="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
          });
          node.firstChild.dataset.example=id;
          rows.append(el('div','au-example-option',node,x?annotationButton(x,tr):null));
        }
        if(!ex.length)rows.append(small('Добавьте пример в разделе «Примеры» этой карточки.'));
        for(const x of ex)option(x.id,exampleText(x),x);
        for(const id of selected)if(!get(ex,id))option(id,el('span','au-error','Пример недоступен · '+id));
        // Высоту задают первые пять строк с учётом переносов на текущей ширине.
        if(rows.childElementCount>5)rows.append(el('div','au-example-rest',...[...rows.children].slice(5)));
        return list;
      }
      const translations=translationView.rows.map(tr=>{
        const status=tr.primary?el('span','au-primary-label','Основной'):button('Сделать основным',()=>{
          change(()=>m.translations.forEach(v=>v.primary=v===tr));
          if(!dialog.open)root.querySelector('.au-card .au-primary-label')?.focus({preventScroll:true});
        },'au-make-primary');
        if(tr.primary)status.tabIndex=-1;
        const row=box(translationField(tr),bar(status,
          tick('Показывать в словаре',tr.display,v=>change(()=>tr.display=v)),
          tick('Использовать в упражнениях',tr.practice,v=>change(()=>tr.practice=v)),
          translationAction(tr),optionalNote(tr)),translationExamples(tr));
        row.classList.toggle('au-primary-translation',tr.primary);
        row.setAttribute('role','group');
        row.setAttribute('aria-label',tr.primary?'Основной перевод':'Дополнительный перевод');
        return row;
      });
      updateTranslations();
      const scope=(name,...fields)=>el('fieldset','au-scope',el('legend','',name),...fields);
      const titleField=fieldEdit('Английский заголовок',e,'en');
      titleField.oninput=()=>{
        updateHeading(headline,e.en);showGrammar();
        ex.filter(x=>!x.source && !x.formId).forEach(refreshExample);
      };
      const properties=details('Значения и переводы',true,
        el('div','au-grid au-shared-fields',
          scope('Вся запись',titleField),
          scope('Грамматическая группа',field(e.kind==='word'?'Часть речи':'Грамматическая роль',
            select(R.roles,g.role,v=>change(()=>g.role=v))))),
        scope('Выбранное значение',
          el('div','au-value-fields',levelPicker(m,change),optionalNote(m)),
          grammar,...translations,addTranslation));
      function voiceRow(v,i){
        const sample=small('');
        function spoken(){
          const form=e.groups.flatMap(group=>group.forms).find(f=>f.voiceId===v.id);
          return v.say?.trim() || (e.kind==='pattern'?ex.find(x=>x.en&&!/[{}]/.test(x.en))?.en:form?.en||e.en);
        }
        function describe(){
          sample.textContent='№ '+(i+1)+' · '+(spoken()||'Нужен заполненный пример')+(v.ipa?.trim()?'':' · Нет транскрипции');
        }
        describe();
        panel.addEventListener('input',describe);
        return box(sample,el('div','au-grid',fieldEdit('Транскрипция',v,'ipa'),fieldEdit('Текст для синтеза',v,'say')),
          button('▶ Прослушать',()=>speak(spoken())));
      }
      const forms=details('Формы и произношение · en-US',e.kind==='word',
        small('Написание и голос формы общие для группы. Флажки относятся только к этому значению. Пустые новые формы без привязок не публикуются.'),
        bar(button('Из справочника',()=>confirmForms(e,m,g)),button('Вернуть автовыбор',()=>change(()=>{
          m.formIds=g.forms.filter(f=>R.fitsGrammar(f,m.grammar)).map(f=>f.id);
        }))),e.voices.length?voicePick(m):null,
        ...g.forms.map(f=>box(tick(R.labels[f.features.join(' ')]??f.features.join(' '),m.formIds.includes(f.id),on=>change(()=>m.formIds=split(m.formIds,f.id,on))),
          el('div','au-grid',fieldEdit('Форма',f,'en'),voicePick(f)),fieldEdit('Варианты написания',f,'alternatives','csv'))),
        button('+ Форма',()=>{
          const type=select(R.labels,'base');
          modal('Добавить форму',field('Грамматическая форма',type),primary('Добавить',()=>{
            dialog.close();change(()=>R.addForm({entry:e,group:g,m},type.value));
          }));
        }),...e.voices.map(voiceRow),
        button('+ Произношение',()=>change(()=>e.voices.push({id:uid('voice')}))));
      const topicsBody=el('div','au-choices'),searchTopic=input('','Поиск темы');
      const topicNames=Object.fromEntries(d.topics.map(t=>[t.id,[get(d.topics,t.parentId)?.name,t.name].filter(Boolean).join(' › ')]));
      function filterTopics(){
        for(const n of topicsBody.children)n.hidden=!D.norm(n.textContent).includes(D.norm(searchTopic.value));
      }
      searchTopic.oninput=filterTopics;
      for(const t of d.topics){
        const option=tick(topicNames[t.id],m.topicIds.includes(t.id),v=>{
          const query=searchTopic.value;
          change(()=>m.topicIds=split(m.topicIds,t.id,v));
          const section=root.querySelector('[data-section="topics"]'),search=section?.querySelector('[aria-label="Поиск темы"]');
          if(search){
            search.value=query;search.oninput();
            section.querySelector('[data-topic="'+CSS.escape(t.id)+'"]')?.focus({preventScroll:true});
          }
        });
        option.firstChild.dataset.topic=t.id;
        topicsBody.append(option);
      }
      function restriction(label,owner,key,choices){
        const ids=owner[key]??[];
        return button(label+' · '+(ids.length||'без ограничений'),()=>{
          const selected=new Set(ids),search=input('','Поиск'),body=el('div','au-restrictions');
          for(const id of new Set([...ids,...Object.keys(choices)])){
            const option=tick(choices[id]||'Недоступно · '+id,selected.has(id),on=>on?selected.add(id):selected.delete(id));
            if(!choices[id])option.classList.add('au-error');
            body.append(option);
          }
          search.oninput=()=>{for(const n of body.children)n.hidden=!D.norm(n.textContent).includes(D.norm(search.value));};
          modal(label,small('Без отметок ограничение не действует.'),search,body.childElementCount?body:small('Нет подходящих вариантов'),
            primary('Применить',()=>{
              dialog.close();
              change(()=>{if(selected.size)owner[key]=[...selected];else delete owner[key];});
            }));
        });
      }
      function allowedFeatures(slot){
        const sets=copy(slot.allowedFeatures??[]);
        const features=new Set([...sets.flat(),...d.meanings.flatMap(x=>x.grammar??[]),
          ...d.entries.flatMap(x=>x.groups.flatMap(group=>group.forms.flatMap(f=>f.features)))]);
        const labels={...R.grammarLabels,...R.labels,present:'Настоящее время',third:'Третье лицо',first:'Первое лицо',
          firstOrThird:'Первое или третье лицо',nonThirdExceptI:'Кроме третьего лица и I',pluralOrSecond:'Множественное число или второе лицо',
          pronounObject:'С местоимением',mass:'Неисчисляемая форма'};
        const body=el('div','au-restrictions');
        function draw(){
          body.replaceChildren(...sets.map((set,i)=>box(bar(small('Набор '+(i+1)),button('Убрать набор',()=>{
            sets.splice(i,1);draw();
          })),el('div','au-choices',...[...features].map(tag=>tick(labels[tag]??tag,set.includes(tag),v=>{
            sets[i]=split(sets[i],tag,v);
          }))))));
        }
        draw();
        modal('Допустимые признаки · '+slot.label,small('Внутри набора нужны все отмеченные признаки. Достаточно одного подходящего набора. Без наборов подходят любые признаки.'),
          body,bar(button('+ Набор',()=>{sets.push([]);draw();body.scrollTop=body.scrollHeight;}),
            primary('Применить',()=>{
              if(sets.some(set=>!set.length))throw Error('Выберите признаки или уберите пустой набор');
              dialog.close();change(()=>{if(sets.length)slot.allowedFeatures=sets;else delete slot.allowedFeatures;});
            })));
      }
      const special=e.kind==='pattern'?details('Позиции конструкции',true,
        ...e.slots.map(slot=>box(small('{'+slot.id+'}'),fieldEdit('Название',slot,'label'),
          restriction('Допустимые значения',slot,'meaningIds',meaningList()),restriction('Допустимые темы',slot,'topicIds',topicNames),
          button('Допустимые признаки · '+(slot.allowedFeatures?.length||'без ограничений'),()=>allowedFeatures(slot)))),
        button('+ Позиция',()=>{
          const id=prompt('Код позиции, например product');if(!id)return;
          if(!/^[a-z][a-zA-Z0-9._-]*$/.test(id)||get(e.slots,id))throw Error('Проверьте код позиции');
          change(()=>{e.slots.push({id,label:id});e.en+=' {'+id+'}';for(const tr of m.translations)tr.ru+=' {'+id+'}';});
        })):e.kind==='phrase'?details('Состав выражения',true,...(m.parts||[]).map(part=>box(
          fieldEdit('Фрагмент',part,'en'),field('Значение',select(meaningList(),part.meaningId,v=>change(()=>{part.meaningId=v;delete part.formId;}))),
          tick('Предлагать разметку',part.suggest,v=>change(()=>part.suggest=v)),
          button('Открыть',()=>choose(part.meaningId,true)),button('Убрать',()=>change(()=>m.parts.splice(m.parts.indexOf(part),1))))),
          button('+ Компонент',()=>change(()=>(m.parts??=[]).push({en:'',meaningId:d.meanings[0].id,suggest:true})))):null;
      forms.addEventListener('input',event=>{
        if(event.target.dataset.field==='en')ex.filter(x=>!x.source && x.formId).forEach(refreshExample);
      });
      const examples=details('Примеры · '+ex.length,false,bar(button('+ Учебный пример',()=>{
        const x={id:uid('example'),meaningId:m.id,en:'',ru:''};
        change(()=>d.examples.push(x));
        const field=root.querySelector('[data-example-row="'+CSS.escape(x.id)+'"] [data-field="en"]');
        field?.scrollIntoView({block:'center'});field?.focus({preventScroll:true});
      }),
        button('+ Из реплики',()=>pickLine(m))),...ex.map(x=>{
          const l=x.source && lines.get(A.sourceId(x.source));
          const row=box(l?bar(button(l.title+' · '+l.id,()=>goLine(x.source)),annotationButton(x)):
            x.source?small('Источник не найден'):bar(small('Учебный пример'),annotationButton(x)),
            exampleText(x,'p'),fieldEdit(x.source?'Английский фрагмент':'Английский пример',x,'en'),
            fieldEdit(x.source?'Русский фрагмент':'Русский перевод',x,'ru'),
            l?bar(fieldEdit('Вхождение EN',x,'occurrence','number'),fieldEdit('Вхождение RU',x,'ruOccurrence','number'),
              button('Без отдельного перевода',()=>change(()=>{delete x.ru;delete x.ruOccurrence;}))):null,
            e.kind==='pattern'?button('Подстановки',()=>bindings(e,m,x)):null,
            tick('В упражнениях',x.practice!==false,v=>change(()=>x.practice=v)),
            button(x.source?'Удалить привязку':'Удалить пример',()=>removeExample(x)));
          row.dataset.exampleRow=x.id;
          row.oninput=()=>refreshExample(x);
          return row;
        }));
      function contextName(x){
        const line=x.source && lines.get(A.sourceId(x.source));
        return (line?.en||x.en)+' · '+(line?.ru||x.ru||'Без перевода')+(line?' · '+line.id+' · '+x.en+' № '+(x.occurrence??1):'');
      }
      function direction(dir){
        const from=get(d.meanings,dir.from);
        if(!from)return small('Значение не найдено · '+dir.from);
        const contexts=d.examples.filter(x=>x.source && x.meaningId===from.id);
        return box(small('От '+meaningName(from)),tick('Показывать',dir.show,v=>change(()=>dir.show=v)),
          tick('Принимать в № 8',dir.accept8,v=>change(()=>dir.accept8=v)),
          restriction('Контексты',dir,'contextIds',Object.fromEntries(contexts.map(x=>[x.id,contextName(x)]))),
          restriction('Переводы',dir,'translationIds',Object.fromEntries(from.translations.map(t=>[t.id,t.ru]))));
      }
      const links=details('Связи и использование',false,fieldEdit('Другие написания',m,'spellings','csv'),small('Синонимы'),
        ...d.synonyms.filter(x=>x.ends.includes(m.id)).map(x=>box(
          get(d.meanings,x.ends.find(k=>k!==m.id))?
            button(meaningName(get(d.meanings,x.ends.find(k=>k!==m.id))),()=>choose(x.ends.find(k=>k!==m.id),true)):small('Второе значение недоступно'),
          ...x.directions.map(direction),
          tick('Связь подтверждена',x.confirmed,v=>change(()=>x.confirmed=v)),button('Удалить связь',()=>{
            if(confirm('Удалить связь синонимов в обоих направлениях?'))change(()=>d.synonyms.splice(d.synonyms.indexOf(x),1));
          }))),
        button('+ Синоним',()=>{
          const names=meaningList();delete names[m.id];const sel=select(names,Object.keys(names)[0]);
          modal('Добавить синоним',sel,primary('Связать',()=>{
            const ends=[m.id,sel.value];
            if(d.synonyms.some(s=>ends.every(id=>s.ends.includes(id))))throw Error('Связь уже есть');
            dialog.close();change(()=>d.synonyms.push({id:uid('syn'),ends,confirmed:false,directions:ends.map(from=>({from,show:true,accept8:false}))}));
          }));
        }),
        small('Омофоны'),
        ...d.homophones.filter(x=>x.meaningId===m.id).map(x=>box(fieldEdit('Омофон',x,'answer'),
          field('Форма',select({'':'Все формы',...Object.fromEntries(g.forms.filter(f=>m.formIds.includes(f.id)).map(f=>[f.id,f.en+' · '+(R.labels[f.features.join(' ')]||f.features.join(' '))]))},x.formId??'',id=>change(()=>{if(id)x.formId=id;else delete x.formId;}))),
          field('Контекст',select({'':'Все примеры',...Object.fromEntries(ex.map(v=>[v.id,contextName(v)]))},x.exampleId??'',id=>change(()=>{if(id)x.exampleId=id;else delete x.exampleId;}))),
          tick('Подтверждён',x.confirmed,v=>change(()=>x.confirmed=v)),button('Удалить омофон',()=>{
            if(!x.answer||confirm('Удалить омофон «'+x.answer+'»?'))change(()=>d.homophones.splice(d.homophones.indexOf(x),1));
          }))),
        button('+ Омофон',()=>change(()=>d.homophones.push({id:uid('sound'),meaningId:m.id,answer:'',confirmed:false}))),
        small('Где используется'),
        ...d.meanings.filter(x=>x.parts?.some(part=>part.meaningId===m.id)).map(x=>button(meaningName(x),()=>choose(x.id,true))),
        ...[...new Map(ex.filter(x=>x.source).map(x=>[A.sourceId(x.source),x.source]))].map(([id,source])=>button((lines.get(id)?.title||'Источник')+' · '+id,()=>goLine(source))));
      const cardSections={properties,special,forms,topics:details('Темы · '+m.topicIds.length,false,searchTopic,topicsBody),
        examples,links,training:training(m,change),
        info:details('Сведения',false,small(e.id+' / '+m.id),button('Копировать ID',()=>navigator.clipboard.writeText(m.id)),
          text('Источник · '+(state.edits[e.id]?.source||'Проект')),small(state.edits[e.id]?.at||''))};
      nav.insertBefore(cardContents(panel,m,cardSections),navigation);
      panel.append(head,meaningBar);
      for(const [key,section] of Object.entries(cardSections))if(section){
        section.dataset.section=key;panel.append(section);
      }
      const saved=settings.sections;
      if(saved?.meaning===m.id)for(const node of panel.querySelectorAll('details')){
        const name=sectionName(node);
        if(Object.hasOwn(saved.open,name))node.open=saved.open[name];
      }
      panel.addEventListener('toggle',schedulePlace,true);
      return panel;
    }

    function removeExample(x,after){
      const {dictionary:d,training:h}=state;
      if(d.synonyms.some(link=>link.directions.some(dir=>dir.contextIds?.includes(x.id))) ||
        d.homophones.some(link=>link.exampleId===x.id))
        throw Error('Пример выбран для синонима или омофона. Сначала измените контекст в разделе «Связи и использование».');
      if(h.materials?.some(r=>r.exampleId===x.id || r.exampleIds?.includes(x.id) || r.settings?.exampleIds?.includes(x.id)))
        throw Error('Пример используется в материале упражнения. Сначала замените его в материале.');
      if((x.source||x.en||x.ru) && !confirm(x.source?'Удалить привязку «'+x.en+'»? Сама реплика сохранится.':'Удалить учебный пример «'+(x.en||x.ru)+'»?'))return;
      mutate(()=>A.removeExample(d,x),get(d.meanings,x.meaningId).entryId);
      after?.();
    }
    function bindings(entry,m,ex){
      const picks=[],tables=LearningCatalog.create(preview()).tables;
      for(const slot of entry.slots){
        const choices={};
        for(const target of state.dictionary.meanings)for(const formId of [undefined,...target.formIds]){
          const b={meaningId:target.id,formId};
          if(D.fitsSlot(tables,slot,b))choices[JSON.stringify(b)]=meaningName(target)+' · '+(tables.forms.get(formId)?.en||'основа');
        }
        const old=ex.bindings?.[slot.id],key=old?JSON.stringify({meaningId:old.meaningId,formId:old.formId}):'';
        const sel=select({'':'Выберите значение',...choices},key);
        const en=input(old?.en,'EN'),ru=input(old?.ru,'RU');
        sel.onchange=()=>{if(!sel.value)return;const b=JSON.parse(sel.value),target=tables.meanings.get(b.meaningId);
          en.value=tables.forms.get(b.formId)?.en||tables.entries.get(target.entryId).en;ru.value=R.primary(target).ru;};
        picks.push({sel,en,ru,slot});
      }
      const result=box(),fields=el('div','',...picks.map(p=>box(field(p.slot.label,p.sel),bar(p.en,p.ru))));
      const fill=(s,k)=>s.replace(/\{([^{}]+)\}/g,(token,id)=>picks.find(p=>p.slot.id===id)?.[k].value.trim()||token);
      const tr=m.translations.find(t=>t.ru.replace(/\{([^{}]+)\}/g,(_,id)=>ex.bindings?.[id]?.ru??'')===ex.ru)??R.primary(m);
      const update=()=>result.replaceChildren(text(fill(entry.en,'en')),small(fill(tr.ru,'ru')));
      fields.oninput=fields.onchange=update;update();
      modal('Подстановки',fields,result,primary('Подтвердить пример',()=>{
        const values={};
        for(const {sel,en,ru,slot} of picks){
          if(!sel.value||!en.value.trim()||!ru.value.trim())throw Error('Заполните все позиции');
          values[slot.id]={...JSON.parse(sel.value),en:en.value.trim(),ru:ru.value.trim()};
        }
        const next={bindings:values,en:fill(entry.en,'en'),ru:fill(tr.ru,'ru')};
        if(/[{}]/.test(next.en+next.ru))throw Error('Проверьте позиции в обоих шаблонах');
        if(ex.source)A.checkSourceMark(state.dictionary,lines.get(A.sourceId(ex.source)),ex,{...ex,...next});
        dialog.close();mutate(()=>Object.assign(ex,next),entry.id);
      }));
    }
    function translationUsage(m,tr,links,change){
      const h=state.training;
      const exerciseName=id=>exercises[id]??'№ '+id;
      function jump(id,selector){
        dialog.close();
        if(id!==current)choose(id,true);
        const panel=root.querySelector('.au-card'),section=panel.querySelector('[data-section="training"]');
        const target=section.querySelector(selector);
        if(target)target.closest('details').open=true;
        // У основного перевода флажок заблокирован, поэтому фокусируем его подпись.
        if(target?.disabled){
          const label=target.closest('label');
          label.tabIndex=-1;
          revealSection(panel,section,label);
        }else revealSection(panel,section,target);
      }
      function replace(row,name){
        const alternatives=m.translations.filter(t=>t.id!==tr.id && t.practice && t.ru.trim());
        const target=select(Object.fromEntries(alternatives.map(t=>[t.id,t.ru])),alternatives[0]?.id);
        modal(name,text('Текущий перевод — «'+tr.ru+'».'),
          alternatives.length?field('Новый перевод',target):text('Разрешите для упражнений другой перевод этого значения.'),
          bar(button('Назад',show),alternatives.length>0 && primary('Заменить перевод',()=>{
            dialog.close();
            change(()=>A.replaceTranslationLink(row,tr.id,target.value));
          })));
      }
      function describe({kind,row}){
        if(kind==='item' || kind==='pair'){
          const pair=kind==='pair';
          const ids=pair?['4a','4b']:[...(row.cards.length?['1']:[]),...Object.keys(row.choices??{})];
          const boards=pair?h.boards.filter(b=>b.meaningIds.includes(row.meaningId)):[];
          return box(el('strong','',pair?'Переводы для пар':'Переводы в заданиях'),
            ...ids.map(id=>button(exerciseName(id),()=>jump(row.meaningId,'[data-exercise="'+CSS.escape(id)+'"]'),'au-link')),
            button('Изменить переводы',()=>jump(row.meaningId,'[data-usage="'+kind+'"] [data-translation="'+CSS.escape(tr.id)+'"]')),
            ...boards.map(board=>button('Поле пар · '+board.title,()=>boardForm(m,board,change),'au-link')));
        }
        const option=kind==='option',name=option?'Неверный вариант ответа':exerciseName(row.exerciseId);
        const usages=[];
        if(option)for(const item of h.items)for(const [id,choices] of Object.entries(item.choices??{})){
          const slot=choices.indexOf(row.id);
          if(slot<0)continue;
          const target=get(state.dictionary.meanings,item.meaningId);
          if(target)usages.push(button(exerciseName(id)+' · '+meaningName(target)+' · вариант '+(slot+1),
            ()=>jump(target.id,'[data-choice="'+CSS.escape(id)+'-'+slot+'"]'),'au-link'));
        }
        return box(el('strong','',name),...usages,
          option && small('Замена действует на все задания с этим вариантом ответа.'),
          button('Изменить перевод',()=>replace(row,name)));
      }
      function show(){
        modal('Где используется «'+tr.ru+'»',small('Связей с материалами — '+links.length+
          '. Один список переводов может использоваться в нескольких упражнениях.'),...links.map(describe));
      }
      show();
    }
    function training(m,change){
      const h=state.training,item=h.items.find(i=>i.meaningId===m.id),pair=h.pairs.find(p=>p.meaningId===m.id);
      const entry=get(state.dictionary.entries,m.entryId),group=get(entry.groups,m.groupId);
      function trainingForm(){
        const names={'':'Заголовок записи'};
        for(const f of group.forms)if(m.formIds.includes(f.id))
          names[f.id]=f.en+' · '+(R.labels[f.features.join(' ')]||f.features.join(' '));
        if(item.formId && !Object.hasOwn(names,item.formId))names[item.formId]='Недоступная форма · '+(get(group.forms,item.formId)?.en||item.formId);
        const control=select(names,item.formId??'',id=>change(()=>{if(id)item.formId=id;else delete item.formId;}));
        control.dataset.field='formId';
        return field('Форма в заданиях',control);
      }
      function translationList(row,kind){
        const isPair=kind==='pair';
        const list=details(isPair?'Переводы для пар':'Переводы в заданиях',false,...m.translations.map(t=>{
          const checked=row.translationIds.includes(t.id);
          const node=tick(t.ru,checked,v=>change(()=>row.translationIds=split(row.translationIds,t.id,v)));
          node.firstChild.dataset.translation=t.id;
          node.firstChild.disabled=checked ? (isPair?row.translationIds.length===1 || t.primary && t.practice:t.primary) :
            !t.practice || (isPair && !item?.translationIds.includes(t.id));
          return node;
        }));
        list.dataset.usage=kind;
        if(isPair)list.append(small('Выберите хотя бы один перевод из раздела «Переводы в заданиях». Изменения действуют на все поля пар с этим значением.'));
        list.append(button('К переводам',()=>{
          const panel=list.closest('.au-card');
          revealSection(panel,panel.querySelector('[data-section="properties"]'));
        },'au-link'));
        return list;
      }
      const reasons={unseen:'Нет встречи',noExample:'Нужен сюжетный пример',disabledByAuthor:'Запрещено автором',
        noStoryExample:'Нет сюжетного примера',primaryNotForPractice:'Основной перевод исключён из упражнений',
        contextDependent:'Ответ зависит от контекста',contraction:'Для сокращения доступны только карточки',
        noForm:'Форма недоступна',wrongForm:'Форма не совпадает с заданием',ambiguousBoard:'Есть неоднозначные пары',
        invalidBoard:'Проверьте состав пятёрки',
        noMaterial:'Нет материала',invalidChoices:'Нужны три разных ответа',incompleteBoard:'Не собрана пятёрка',
        noDirection:'Нет доступного направления',noTranslation:'Проверьте переводы'};
      const describe=v=>v?.ready?'Доступно':reasons[v?.reason]||'Проверьте материал';
      return details('Упражнения · 13',false,small(D.americanVoice(window.speechSynthesis?.getVoices()||[])?'Голос en-US доступен':'Нет голоса en-US · доступны текстовые задания'),
        !item && button('Подготовить карточку',()=>change(()=>{
          h.ineligible=h.ineligible.filter(x=>x.meaningId!==m.id);
          h.items.push({meaningId:m.id,translationIds:[R.primary(m).id],formId:m.formIds[0],exampleIds:[],cards:['en-ru','ru-en'],
            ...(get(state.dictionary.entries,m.entryId).kind==='pattern'?{useFilledExample:true}:{})});
        })),
        item && entry.kind==='word' && trainingForm(),
        item && translationList(item,'item'),
        pair && translationList(pair,'pair'),
        ...data.exercises.map(x=>{
          const enabled=!m.disabled?.includes(x.id);
          const toggle=tick(exercises[x.id],enabled,v=>change(()=>m.disabled=split(m.disabled,x.id,!v)));
          toggle.firstChild.dataset.exercise=x.id;
          const body=box(toggle);
          if(!x.enabled){body.append(small('Запланировано · в текущей версии игры недоступно'));return body;}
          const eligibility=full?.eligible(m.id,x.id);
          body.append(small('В игре · Материал — '+describe(eligibility)+' · Тест — '+describe(real?.eligible(m.id,x.id))));
          const targetSection={noStoryExample:'examples',noExample:'examples',unseen:'examples',noForm:'forms',wrongForm:'forms',
            primaryNotForPractice:'properties',noTranslation:'properties'}[eligibility?.reason];
          if(targetSection)body.append(button({examples:'К примерам',forms:'К формам',properties:'К переводам'}[targetSection],()=>{
            const panel=body.closest('.au-card');
            revealSection(panel,panel.querySelector('[data-section="'+targetSection+'"]'));
          },'au-link'));
          if(item && x.mode==='card'){
            body.append(...Object.entries({'en-ru':'Английский → русский','ru-en':'Русский → английский','audio-ru':'Аудио → перевод'}).map(
              ([key,label])=>tick(label,item.cards.includes(key),v=>change(()=>item.cards=split(item.cards,key,v)))));
          }
          if(item && x.mode==='choice'){
            const wrong=item.choices?.[x.id]||[];
            const optionNames={'':'Выберите вариант'};
            for(const o of h.options){
              const other=get(state.dictionary.meanings,o.meaningId);
              const otherEntry=other && get(state.dictionary.entries,other.entryId);
              const role=otherEntry?get(otherEntry.groups,other.groupId)?.role:o.role;
              if(role!==group.role && !wrong.includes(o.id))continue;
              optionNames[o.id]=(role!==group.role?'Другая часть речи · ':'')+(otherEntry?otherEntry.en+' · '+(get(other.translations,o.translationId)?.ru||'без перевода'):o.en+' · '+o.ru);
            }
            for(let n=0;n<3;n++){
              const control=select(optionNames,wrong[n],v=>change(()=>{
                item.choices??={};const ids=[...wrong];ids[n]=v;item.choices[x.id]=ids.filter(Boolean);
              }));
              control.dataset.choice=x.id+'-'+n;
              body.append(field('Неверный вариант '+(n+1),control));
            }
            body.append(button('+ Свой вариант',()=>{
              const en=input('','Английский'),ru=input('','Перевод'),slot=select({0:'Первый',1:'Второй',2:'Третий'},Math.min(wrong.length,2));
              modal('Неверный вариант № '+x.id,en,ru,field('Место',slot),primary('Сохранить вариант',()=>{
                if(!en.value.trim()||!ru.value.trim())throw Error('Заполните оба поля');
                const role=get(get(state.dictionary.entries,m.entryId).groups,m.groupId).role;
                dialog.close();change(()=>{
                  const id=uid('option');
                  h.options.push({id,role,en:en.value.trim(),ru:ru.value.trim()});
                  item.choices??={};const ids=[...wrong];ids[Number(slot.value)]=id;item.choices[x.id]=ids.filter(Boolean);
                });
              }));
            }));
          }
          if(x.mode==='pairs' && item){
            for(const board of h.boards.filter(b=>b.meaningIds.includes(m.id)))body.append(
              button(board.title+' · '+(full?.board(board.id,x.id).ready?'Готово':'Проверить'),()=>boardForm(m,board,change)));
            body.append(button('+ Поле пар',()=>boardForm(m,null,change)));
          }
          body.append(button('Проверить',()=>simulate(m.id,x.id)));
          return body;
        }));
    }
    function boardForm(m,board,change){
      const h=state.training,meanings=state.dictionary.meanings;
      const title=input(board?.title,'Название пятёрки');
      const values={'':'Выберите значение'};
      for(const row of h.items)if(!row.useFilledExample)values[row.meaningId]=meaningName(get(meanings,row.meaningId));
      const controls=Array.from({length:5},(_,i)=>select(values,board?.meaningIds[i]??(i?'':m.id)));
      modal('Состав поля № 4а и № 4б',title,...controls,small('Оба упражнения используют один состав. У каждого значения должен быть свой однозначный перевод.'),
        primary('Сохранить пятёрку',()=>{
          const ids=controls.map(n=>n.value);
          if(!title.value.trim()||ids.includes('')||new Set(ids).size!==5)throw Error('Укажите название и пять разных значений');
          dialog.close();change(()=>{
            const target=board||{id:uid('board')};
            target.title=title.value.trim();target.meaningIds=ids;if(!board)h.boards.push(target);
            for(const id of ids)if(!h.pairs.some(pair=>pair.meaningId===id))h.pairs.push({meaningId:id,translationIds:[R.primary(get(meanings,id)).id]});
          });
        }));
    }
    function simulate(id,exercise='1',actual=false,preferred){
      const view=actual?real:full;
      const task=view?.eligible(id,exercise),card=view?.card(id);
      const body=box();
      if(!task?.ready)body.append(text(actual?'В тестовом профиле пока нет подходящих встреч или материалов.':'Материал не готов. Проверьте раздел «Упражнения».'));
      else if(exercise==='1'){
        const names={'en-ru':'Английский → русский','ru-en':'Русский → английский','audio-ru':'Аудио → перевод'};
        const direction=task.directions.includes(preferred)?preferred:task.directions[0];
        const reverse=direction==='ru-en',audio=direction==='audio-ru';
        const sample=card.examples.find(x=>x.highlights.some(h=>h.id===task.target.exampleId));
        const flip=el('div','',title(reverse?task.en:task.ru),audio?text(task.en):null,
          sample?text(sample.en):null,sample?.ru?small(sample.ru):null);
        flip.hidden=true;
        const listen=button('▶ Прослушать',()=>speak(task.voice?.say));
        if(reverse)flip.append(listen);
        const reveal=button('Показать ответ',()=>{flip.hidden=false;reveal.hidden=true;});
        body.append(field('Направление',select(Object.fromEntries(task.directions.map(d=>[d,names[d]])),direction,
          v=>simulate(id,exercise,actual,v),'Направление')));
        if(!audio)body.append(title(reverse?task.ru:task.en));
        if(!reverse)body.append(listen);
        body.append(reveal,flip);
        preferred=direction;
      }else if(['2','3'].includes(exercise)){
        const key=exercise==='2'?'ru':'en',result=text('');
        body.append(title(exercise==='2'?task.en:task.ru));
        for(const o of [...task.options,task].sort((a,b)=>a[key].localeCompare(b[key])))
          body.append(button(o[key],()=>result.textContent=(o===task?'Верно · ':'Другой ответ · ')+o.en+' — '+o.ru));
        body.append(result);
      }else{
        const board=view.board(task.boards[0],exercise),columns=[box(),box()];
        let first,waiting=false;const hidden=exercise==='4b';
        for(const [side,key] of ['en','ru'].entries()){
          const rows=board.targets.map(t=>view.eligible(t.meaningId,exercise,t)).sort((a,b)=>a[key].localeCompare(b[key]));
          for(const row of rows){
            const b=button(hidden?'?':row[key],()=>{
              if(waiting)return;
              if(first?.side===side){if(hidden)first.b.textContent='?';first.b.classList.remove('au-active');first=null;}
              b.classList.add('au-active');b.textContent=row[key];
              if(!first){first={b,side,row};return;}
              const pair=first;first=null;
              if(pair.row.target.meaningId===row.target.meaningId){pair.b.disabled=b.disabled=true;}
              else{
                pair.b.classList.remove('au-active');b.classList.remove('au-active');
                if(hidden){
                  waiting=true;
                  setTimeout(()=>{pair.b.textContent=b.textContent='?';waiting=false;},550);
                }
              }
            });
            columns[side].append(b);
          }
        }
        body.append(el('div','au-grid',...columns));
      }
      modal(exercises[exercise],small((actual?'Тестовый профиль':'Проверить материал · встреча смоделирована')+' · '+phases[state.phase]),
        bar(button('Материал',()=>simulate(id,exercise,false,preferred)),button('По прохождению',()=>simulate(id,exercise,true,preferred)),
        button('Повторить',()=>simulate(id,exercise,actual,preferred))),body);
    }
    function goLine(source){
      dialog.close();switchTo('project');
      bridge.goto(source,pendingSource && A.sourceId(source)===A.sourceId(pendingSource)?pendingSelection:null);
    }
    function pickLine(m){
      const q=input('','Текст или номер реплики'),body=box();
      function draw(){body.replaceChildren(...[...lines.values()].filter(l=>D.norm(l.id+' '+l.en+' '+l.ru).includes(D.norm(q.value)))
        .slice(0,40).map(l=>button(l.id+' · '+l.en,()=>annotation(l,m.id))));}
      q.oninput=draw;draw();modal('Выберите источник',q,body);
    }
    function fragmentPicker(line,initial={},onEnglish=()=>{},onChange=()=>{}){
      function picker(lang,value,fragment,number,changed){
        const area=el('textarea',''),match=input(fragment,'Фрагмент '+lang),ordinal=input(number??1,'Вхождение '+lang),count=small('');
        area.value=value??'';area.readOnly=true;
        ordinal.type='number';ordinal.min=1;
        function update(){
          const total=match.value?area.value.split(match.value).length-1:0;
          count.textContent=match.value?ordinal.value+' из '+total:'';
          changed?.(match.value);
          onChange();
        }
        function set(text,start){
          match.value=text;
          ordinal.value=text?area.value.slice(0,start).split(text).length:1;
          update();
        }
        area.onselect=()=>{
          const {selectionStart:start,selectionEnd:end}=area;
          if(end>start)set(area.value.slice(start,end),start);
        };
        match.oninput=ordinal.oninput=update;
        update();
        return {area,match,ordinal,set,controls:bar(match,ordinal,count)};
      }
      const en=picker('EN',line.en,initial.en,initial.occurrence,onEnglish);
      const ru=picker('RU',line.ru,initial.ru,initial.ruOccurrence);
      ru.controls.append(button('Без отдельного перевода',()=>ru.set('',0)));
      function value(){
        const mark={en:en.match.value,occurrence:Number(en.ordinal.value)};
        if(ru.match.value){mark.ru=ru.match.value;mark.ruOccurrence=Number(ru.ordinal.value);}
        return mark;
      }
      function read(){
        const mark=value();
        if(!mark.en.trim() || (mark.ru && !mark.ru.trim()) || !D.highlights(line,mark))
          throw Error('Проверьте точный фрагмент и вхождение');
        return mark;
      }
      return {texts:[field('Выделите английский фрагмент',en.area),field('Русский перевод',ru.area)],
        controls:[en.controls,ru.controls],value,read,set:en.set,match:en.match};
    }
    function practiceAnnotation(entry,x,commit){
      if(!x.en?.trim() || !x.ru?.trim())throw Error('Сначала заполните пример и перевод');
      const tabs=bar(),body=el('div',''),picks=[];
      tabs.classList.add('au-occurrences');
      function add(initial={}){
        const tab=button('',()=>show(item));
        const item={tab};
        function label(){
          if(!item.pick)return;
          dialog.querySelector('.au-feedback')?.remove();
          const mark=item.pick.value();
          tab.textContent=mark.en?mark.en+' · '+mark.occurrence+(mark.ru?' → '+mark.ru+' · '+mark.ruOccurrence:''):'Новое вхождение';
        }
        item.pick=fragmentPicker(x,initial,undefined,label);
        label();
        picks.push(item);
        return item;
      }
      function show(item){
        dialog.querySelector('.au-feedback')?.remove();
        const {pick}=item;
        for(const row of picks){
          row.tab.classList.toggle('au-active',row===item);
          row.tab.setAttribute('aria-pressed',String(row===item));
        }
        tabs.replaceChildren(...picks.map(row=>row.tab));
        body.replaceChildren(...pick.texts,...pick.controls);
        if(picks.length>1)body.append(button('Удалить вхождение',()=>{
          const index=picks.indexOf(item);
          picks.splice(index,1);
          show(picks[index]??picks.at(-1));
        }));
      }
      function collect(){
        const marks=[];
        for(const item of picks){
          let mark;
          try{mark=item.pick.read();}
          catch(error){show(item);throw error;}
          if(marks.some(m=>m.en===mark.en && m.occurrence===mark.occurrence)){
            show(item);
            throw Error('Это английское вхождение уже выбрано');
          }
          marks.push(mark);
        }
        return marks;
      }
      if(Array.isArray(x.markup))x.markup.forEach(mark=>add(mark??{}));
      else if(x.markup)add(x.markup);
      if(!picks.length){
        const {pick}=add();
        const hit=A.exampleHighlights(entry,x)[0]?.en;
        if(hit)pick.set(x.en.slice(hit.start,hit.end),hit.start);
      }
      show(picks[0]);
      function save(mark){
        commit(()=>{if(mark)x.markup=mark;else delete x.markup;});
      }
      modal('Разметка учебного примера',tabs,body,
        bar(button('+ Вхождение',()=>{collect();show(add());}),
          primary('Сохранить разметку',()=>{
            const marks=collect();
            save(marks.length===1?marks[0]:marks);
          }),
          x.markup?button('Убрать разметку',()=>save()):null));
    }
    function annotation(line,preferred,selection){
      inspectChanges();
      const d=state.dictionary;
      const catalog=R.catalog({...d,projectIds:d.meanings.map(x=>x.id)},R.empty());
      const proposals=catalog.recognize(line.en),existing=ix.bySource.get(line.id)??[];
      let initial=preferred;
      if(selection?.text){
        const linked=existing.filter(e=>{
          const span=D.highlights(line,e)?.en;
          return span?.start===selection.start && e.en===selection.text;
        }).map(e=>e.meaningId);
        const matches=new Set(linked.length?linked:proposals.filter(p=>p.start===selection.start && p.en===selection.text).map(p=>p.row.m.id));
        if(matches.size===1)initial=[...matches][0];
      }
      const meanings=select({'':'Выберите значение',...meaningList()},initial??''),forms=el('div','');
      let form;
      function formList(fragment){
        const m=get(d.meanings,meanings.value);
        if(!m){forms.replaceChildren();return;}
        const g=get(get(d.entries,m.entryId).groups,m.groupId);
        const fs=g.forms.filter(f=>m.formIds.includes(f.id));
        form=select({'':'Без формы',...Object.fromEntries(fs.map(f=>[f.id,f.en]))},fs.find(f=>D.norm(f.en)===D.norm(fragment))?.id);
        forms.replaceChildren(field('Форма',form));
      }
      const pick=fragmentPicker(line,{},formList);
      meanings.onchange=()=>formList(pick.match.value);
      function set(en,start,id){
        if(id)meanings.value=id;
        pick.set(en,start);
      }
      if(selection?.text)set(selection.text,selection.start);
      const suggestions=bar(...proposals.map(({row,en,start})=>button(en+' · '+R.primary(row.m).ru,()=>set(en,start,row.m.id),'au-chip')));
      const more=ref.recognize(line.en).filter(x=>!get(d.meanings,x.row.m.id));
      modal('Разметка словаря',small(line.title+' · '+line.id),...pick.texts,
        details('Привязки · '+existing.length,true,...existing.map(e=>bar(button(e.en+' · '+(e.occurrence||1)+' · '+meaningName(get(d.meanings,e.meaningId)),()=>{
          dialog.close();switchTo('dictionary');choose(e.meaningId);
        }),button('Убрать разметку',()=>removeExample(e,()=>annotation(line)))))) ,
        details('Из проекта',true,suggestions),details('Справочник en-US',false,...more.map(({row})=>button(meaningNameFromRef(row),()=>createEntry(row.entry.en)))),
        ...pick.controls,
        field('Значение',meanings),forms,bar(primary('Подтвердить привязку',()=>{
          if(!meanings.value)throw Error('Выберите значение для выделенного фрагмента');
          const e={id:uid('example'),source:copy(line.source),meaningId:meanings.value,...pick.read()};
          if(form.value)e.formId=form.value;
          A.checkSourceMark(d,line,e,e);
          mutate(()=>d.examples.push(e),get(d.meanings,e.meaningId).entryId);annotation(line,e.meaningId);
        }),button('Открыть карточку',()=>{
          if(!meanings.value)throw Error('Сначала выберите значение');
          dialog.close();choose(meanings.value);
        }),
        button('Создать запись',()=>createEntry(pick.match.value)),button('Вернуться к реплике',()=>goLine(line.source))));
      function meaningNameFromRef(row){return row.entry.en+' · '+R.primary(row.m).ru;}
    }
    function markup(source,english){
      state.town=bridge.project();pendingSource=source;
      inspectChanges();
      const line=lines.get(A.sourceId(source));
      pendingSelection={text:english.value.slice(english.selectionStart,english.selectionEnd),start:english.selectionStart};
      if(line)annotation(line,null,pendingSelection);
    }

    let inbox=[];
    async function receive(files){
      const incoming=await MaterialPackage.read(files);
      showPack(incoming);
    }
    function showPack(incoming){
      pack=incoming;reports=false;choices.clear();
      switchTo('import');
    }
    async function discover(){
      const r=await fetch('../api/incoming');
      if(!r.ok)throw Error(await r.text());
      inbox=await r.json();if(mode==='import')render();
    }
    function referenceImport(){
      const d=read('town.editor.reference.en-US.v1',null);
      if(!d?.meanings?.length)return notice('Сначала подтвердите значения в справочнике en-US.',true);
      showPack(referencePack(d));
    }
    function referencePack(d){
      const changes=[];
      for(const [type,rows] of [['topic',d.topics],['entry',d.entries],['meaning',d.meanings]]){
        for(const row of rows){
          const old=get(A.tables(state)[type],row.id);
          const value=copy({...old,...row});
          // Подборка содержит только подтверждённые в справочнике группы и формы.
          if(old && type==='entry'){
            value.voices=mergeRows(old.voices,row.voices);
            value.groups=mergeRows(old.groups,row.groups);
            for(const group of value.groups){
              const prior=get(old.groups,group.id);
              if(prior)group.forms=mergeRows(prior.forms,group.forms);
            }
          }
          if(old && type==='meaning'){
            value.translations=mergeRows(old.translations,row.translations);
            if(row.translations.some(t=>t.primary)){
              for(const tr of value.translations)if(!get(row.translations,tr.id))tr.primary=false;
            }
          }
          changes.push({id:type+'.'+row.id,type,key:row.id,value});
        }
      }
      return {p:{formatVersion:1,id:uid('reference'),kind:'partial',title:'Подборка справочника',description:'Подтверждённые записи en-US',
        author:'Справочник',created:when(),files:[],dependencies:[],changes},assets:new Map()};
      function mergeRows(original,incoming){
        const records=new Map(original.map(r=>[r.id,r]));
        for(const r of incoming)records.set(r.id,{...records.get(r.id),...r});
        return copy([...records.values()]);
      }
    }
    function picker(folder){
      const i=el('input','');i.type='file';i.hidden=true;i.multiple=folder;
      if(folder)i.webkitdirectory=true;else i.accept='.json,.zip';
      i.onchange=guard(async()=>{
        if(!i.files.length)return;
        if(!folder && /\.json$/i.test(i.files[0].name)){
          if(i.files[0].size>32*1024*1024)throw Error('Пакет больше 32 МБ');
          const value=JSON.parse(await i.files[0].text());
          if(value.version===1 && value.entries && value.meanings)return showPack(referencePack(value));
        }
        await receive(i.files);
      });
      return bar(button(folder?'Выбрать папку':'Открыть JSON или ZIP',()=>i.click(),folder?'':'primary'),i);
    }
    function approve(){
      const prepared=A.prepareImport(state,pack,choices,version());
      reviewDuplicates(prepared.next,(resolved,decisions)=>confirmImport({...prepared,next:resolved},decisions));
    }
    function confirmImport(prepared,decisions){
      const {next,report,accepted,operation}=prepared;
      const issuesNext=A.inspect(next,live);
      const before=new Set(issues.map(x=>x.id));
      const newIssues=issuesNext.filter(x=>!before.has(x.id));
      const problems=newIssues.map(i=>text(levels[i.level]+' · '+i.message));
      const effects=operation?.changes.map(change=>details(change.name+' · №'+change.from+' → №'+change.to+
        ' · ссылок '+change.users.length,true,...change.users.map(l=>text(l.from.name+' · '+l.path))))??[];
      if(operation?.lost.length){
        modal('Замена источника закрывает шаги по графу ('+operation.lost.length+')',...effects,
          ...operation.lost.map(l=>text(l.kind+' №'+l.number+' · '+l.title)),
          text('Пакет не применён. Пересмотрите предложения и повторите проверку.'));
        return;
      }
      modal('Подтверждение импорта',text('Принять в рабочую редакцию · '+accepted+' из '+report.length),
        ...effects,
        ...decisions.map(x=>text((x.decision==='merge'?'Объединение':'Исключение')+' · '+x.label)),
        ...report.map(x=>small(labels[x.decision]+' · '+A.target(x.c))),...problems,
        primary(newIssues.some(i=>i.level==='critical')?'Принять в черновик':'Подтвердить импорт',async event=>{
          const trigger=event.currentTarget;
          if(operation)await verify(prepared.version);
          if(!dialog.open || !trigger.isConnected)return;
          A.commitImport(state,prepared,version());
          const p=pack.p;
          const history={id:p.id,title:p.title,author:p.author,at:when(),manifest:copy(p),duplicates:decisions,changes:report.map(({c,status,current,decision})=>({
            type:c.type,key:c.key,field:c.field,status,decision,entryId:A.owner(next,c.type==='meaning'?{...c,key:resolvedId(next.dictionary,c.key)}:c),current,proposed:c.value})),issues:copy(issuesNext)};
          next.history.unshift(history);
          current=resolvedId(next.dictionary,current);
          // В профиль переносим только прежние ID. Предложенные пакетом ID остаются в отчёте.
          if(next.dictionary.mergedMeanings)next.dictionary.mergedMeanings=next.dictionary.mergedMeanings.filter(
            x=>get(state.dictionary.meanings,x.from)||state.dictionary.mergedMeanings?.some(a=>a.from===x.from));
          applyState(next);
          for(const x of decisions){
            const m=get(state.dictionary.meanings,x.keep);
            if(m)state.edits[m.entryId]={source:p.id,at:history.at};
          }
          for(const row of history.changes)if(row.entryId && ['accept','replace'].includes(row.decision))
            state.edits[row.entryId]={source:p.id,at:history.at};
          touch(null,p.id,{label:'импорт · '+p.title});
          checked.clear();dialog.close();reports=true;pack=null;choices.clear();render();notice('Принято · '+accepted+'. Сохраните рабочую редакцию.');
        }));
    }
    function importPanel(){
      const left=el('div','au-side',title('Импорт'),button('Входящие',()=>{reports=false;render();},reports?'':'au-active'),
        button('История · '+state.history.length,()=>{reports=true;render();},reports?'au-active':''),
        button('Подборка справочника',referenceImport),!townStandalone && button('Обновить папку',discover),
        ...inbox.map(item=>button(item.name,()=>{
          const files=item.files.map(f=>{
            const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0));
            return {name:f.name,path:f.path,size:bytes.length,arrayBuffer:()=>bytes.buffer};
          });return receive(files);
        })));
      const panel=el('div','au-page');
      root.append(el('div','au-two',left,panel));
      if(reports){
        panel.append(title('История импорта'));
        if(!state.history.length)panel.append(text('Принятых пакетов пока нет.'));
        for(const [i,h] of state.history.entries()){
          const rows=h.changes.map(x=>details(statuses[x.status]+' · '+A.target(x)+' · '+labels[x.decision],false,
            compareBox(x.current,x.proposed),x.entryId?button('Открыть запись',()=>openEntry(x.entryId)):null));
          panel.append(details(h.title+' · '+new Date(h.at).toLocaleString('ru'),!i,small(h.id+' · '+h.author),
            ...(h.duplicates??[]).map(x=>text((x.decision==='merge'?'Объединение':'Исключение')+' · '+x.label)),
            ...rows,details('Проблемы на момент проверки · '+h.issues.length,false,...h.issues.map(x=>text(x.message))),
            h.manifest && !h.manifest.files.length && button('Сравнить снова',()=>showPack({p:copy(h.manifest),assets:new Map()})),
            button('Скачать отчёт',()=>download('report.json',h))));
        }
        return;
      }
      panel.append(bar(picker(false),picker(true)),small(townStandalone?'Ручная загрузка · автономная сборка':'Автообнаружение · content/incoming/'));
      if(!pack){
        panel.append(box(title('Проверка материалов'),text('Выберите один JSON, архив ZIP или папку с manifest.json. До подтверждения проект остаётся прежним.'),
          button('Скачать пример обновления',async()=>{
            const m=state.dictionary.meanings[0],tr=R.primary(m);
            download('update.json',{formatVersion:1,id:uid('update'),title:'Правка перевода',author:'Автор',description:'Пример обновления одного поля',
              created:when(),kind:'update',dependencies:['meaning:'+m.id],files:[],changes:[{id:'translation',type:'translation',key:tr.id,
                field:'ru',base:tr.ru,baseVersion:await MaterialPackage.version(tr.ru),value:tr.ru}]});
          })));
        return;
      }
      const {p,assets}=pack;
      panel.append(bar(title(p.title),button('Закрыть пакет',()=>{pack=null;choices.clear();render();})),
        text(p.description),small(p.author+' · '+p.created+' · '+p.id+' · v'+p.formatVersion));
      let rows;
      try{rows=A.compare(state,pack);}catch(e){panel.append(el('p','au-alert',e.message));return;}
      const counts=Object.entries(statuses).map(([k,v])=>v+' · '+rows.filter(x=>x.status===k).length);
      panel.append(el('div','au-counts',...counts.map(t=>small(t))));
      const body=el('div',''),filter=select({'':'Все состояния',...statuses},'',draw,'Состояние');
      panel.append(bar(filter,primary('Принять проверенные',approve),button('Снять выбор',()=>{for(const r of rows)choices.set(r.c.id,'hold');draw();})),body);
      function draw(){
        body.replaceChildren();
        for(const {status,c,current} of rows){
          if(filter.value && filter.value!==status)continue;
          const conflict=['unknown','conflict'].includes(status);
          const choicesList=conflict?{hold:'На разбор',replace:'Принять предложенное',reject:'Оставить своё',revise:'На доработку'}:
            {accept:'Принять',hold:'Отложить',reject:'Отклонить',revise:'На доработку'};
          const action=select(choicesList,choices.get(c.id)??(conflict?'hold':'accept'),v=>choices.set(c.id,v),A.target(c));
          const item=box(bar(el('strong','',A.names[c.type]+' · '+A.target(c)),el('span',conflict?'au-alert':'au-chip',statuses[status]),status!=='same'?action:null));
          if(c.requires?.length)item.append(small('Требуется · '+c.requires.join(', ')));
          if(status!=='same'){
            item.append(details('Сравнить',conflict,compareBox(c.base,current,c.value)));
            if(['photo','background'].includes(c.type)){
              const existing=A.tables(state)[c.type].find(r=>r.id===c.key);
              const file=TownResources.file(existing);
              for(const image of [existing?.data || file && TownArt.src(file),assets.get(existing?.path??c.value?.path)?.data])if(image){
                const pic=el('img','au-image');pic.src=image;pic.alt='Изображение пакета';item.append(pic);
              }
            }
          }
          body.append(item);
        }
      }
      draw();
    }
    function openEntry(id,issue){
      const m=A.entryMeaning(state.dictionary,id,lastMeaning[id],issue);
      if(m)choose(m.id,true);
    }
    async function exportIssues(list){
      const result=[];
      for(const issue of list){
        const row=A.current(state,issue),m=get(state.dictionary.meanings,issue.meaningId) ||
          state.dictionary.meanings.find(x=>x.voiceId===issue.key || x.entryId===issue.entryId);
        const examples=state.dictionary.examples.filter(e=>e.meaningId===m?.id && e.source);
        const phrase=state.dictionary.meanings.find(x=>x.parts?.some(p=>p.meaningId===m?.id));
        const source=issue.source??row?.source??(examples.find(e=>e.source.kind==='quest' &&
          !e.source.answer && lines.get(A.sourceId(e.source))?.en.includes(' '))??examples[0])?.source;
        const line=source && lines.get(A.sourceId(source));
        const destinations=issue.field==='to' && source?[...lines.values()]
          .filter(l=>l.source.kind===source.kind && l.source.id===source.id && !l.source.answer)
          .map(l=>({id:l.source.node,en:l.en,ru:l.ru})):undefined;
        const base=issue.field.split('.').reduce((v,k)=>v?.[k],row)??null;
        result.push({...issue,state:A.issueState(state,issue),comment:state.decisions[issue.id]?.comment??'',
          target:{type:issue.type,key:issue.key,field:issue.field,base,baseVersion:await MaterialPackage.version(base)},
          context:{locale:'en-US',dictionaryVersion:1,record:row,entry:get(state.dictionary.entries,issue.entryId),
            meaning:m,phrase,phraseEntry:get(state.dictionary.entries,phrase?.entryId),source,phraseText:line,destinations,story:get(state.town.groups,line?.group)}});
      }
      download('issues-for-ai.json',{formatVersion:1,scope:'selected',issues:result,
        instructions:['Верните JSON версии 1, kind = update. Укажите уникальный id пакета и id каждого предложения.',
          'Исправляйте только отмеченные поля. Сохраните постоянные ID, base и baseVersion. Произношение en-US записывайте между косыми чертами.',
          'Для изображений приложите файлы и manifest.json в ZIP.'],
        example:{en:'stick',ipa:'/stɪk/'},responseSchema:{type:'object',required:['formatVersion','id','author','title','description','created','kind','files','dependencies','changes'],
          properties:{kind:{const:'update'},formatVersion:{const:1},changes:{type:'array',items:{type:'object',required:['id','type','key','field','base','baseVersion','value']}}}}});
    }
    function issuePanel(){
      const status=issueFilter.state??'active';
      const visible=issues.filter(i=>(!issueFilter.entryId || i.entryId===issueFilter.entryId) &&
        (issueFilter.meaningId===undefined || (i.meaningId??null)===issueFilter.meaningId) &&
        (!issueFilter.meaningIds || !i.meaningId || issueFilter.meaningIds.includes(i.meaningId)) &&
        (!issueFilter.type || i.type===issueFilter.type) &&
        (!issueFilter.pack || state.edits[i.entryId]?.source===issueFilter.pack ||
          state.history.some(h=>h.id===issueFilter.pack && h.issues.some(x=>x.id===i.id) &&
            h.changes.some(x=>x.type===i.type && x.key===i.key))) &&
        (!issueFilter.story || String(i.story)===issueFilter.story || i.source && String(lines.get(A.sourceId(i.source))?.group)===issueFilter.story ||
          state.dictionary.examples.some(e=>e.source && String(lines.get(A.sourceId(e.source))?.group)===issueFilter.story &&
          get(state.dictionary.meanings,e.meaningId)?.entryId===i.entryId)) &&
        (!issueFilter.level || issueFilter.level===i.level) && (!status || A.issueState(state,i)===status));
      const selectedMeaning=get(state.dictionary.meanings,issueFilter.meaningId);
      const scopeLabel=selectedMeaning?' · '+(R.primary(selectedMeaning)?.ru||'без перевода'):
        issueFilter.meaningId===null?' · общие замечания':issueFilter.meaningIds?' · выбранные значения':'';
      const body=el('div','au-page'),side=el('div','au-side',title('Проблемы'),
        issueFilter.entryId && button((get(state.dictionary.entries,issueFilter.entryId)?.en||'Запись')+
          scopeLabel+' ×',()=>{
            delete issueFilter.entryId;delete issueFilter.meaningIds;delete issueFilter.meaningId;render();
          },'au-chip'),
        field('Уровень',select({'':'Все уровни',...levels},issueFilter.level,v=>{issueFilter.level=v;render();})),
        field('Состояние',select({'':'Все состояния',...flags},status,v=>{issueFilter.state=v;render();})),
        field('Материал',select({'':'Все типы',...A.names,project:'Проект'},issueFilter.type,v=>{issueFilter.type=v;render();})),
        field('История',select({'':'Все истории',...Object.fromEntries(state.town.groups.map(g=>[g.id,g.name]))},issueFilter.story,v=>{issueFilter.story=v;render();})),
        field('Пакет',select({'':'Все пакеты',...Object.fromEntries(state.history.map(h=>[h.id,h.title]))},issueFilter.pack,v=>{issueFilter.pack=v;render();})),
        button('Сбросить фильтры',()=>{issueFilter={};render();}));
      root.append(el('div','au-two',side,body));
      const marked=new Set();
      function decision(items){
        const s=select(flags,'active'),comment=input(state.decisions[items[0]?.id]?.comment,'Комментарий автора');
        modal('Решение по замечаниям',s,comment,primary('Применить',()=>{
          if(s.value!=='active' && items.some(i=>['critical','error'].includes(i.level)))throw Error('Ошибки нельзя скрывать');
          dialog.close();mutate(()=>{for(const i of items)state.decisions[i.id]={state:s.value,comment:comment.value,snapshot:A.stable(A.current(state,i))};});
        }));
      }
      const selected=()=>visible.filter(i=>!marked.size||marked.has(i));
      body.append(bar(title('Замечания · '+visible.length),button('Решение по группе',()=>decision(selected())),
        primary('Подготовить для нейросети',()=>modal('Выгрузка для нейросети',text('Только данные материалов, связанные примеры и правила исправления.'),
          ...selected().map(i=>small(i.id+' · '+i.message)),primary('Скачать JSON',()=>exportIssues(selected()))))));
      if(!visible.length)body.append(text('Для выбранных условий замечаний нет.'));
      for(const i of visible){
        body.append(box(bar(tick(levels[i.level],false,v=>v?marked.add(i):marked.delete(i)),small(i.id)),
          text(i.message),small(i.level==='critical'?'Публикация заблокирована':i.level==='error'?'Затронуто конкретное упражнение':'Не блокирует публикацию'),
          bar(button('Исправить',()=>{
            if(i.cardType)return openStoryCard(i.cardType,i.key,i.part);
            if(i.source)return goLine(i.source);
            if(!i.entryId)return switchTo(['photo','background'].includes(i.type)?'import':'project');
            if(i.field==='duplicate')return resolveEdits();
            openEntry(i.entryId,i);
            const panel=root.querySelector('.au-card');
            const section=panel.querySelector('[data-section="'+A.cardSection(i)+'"]')??panel.querySelector('[data-section="properties"]');
            if(section){
              if(i.type==='training' && i.field.startsWith('choices.')){
                const controls=[...section.querySelectorAll('[data-choice^="'+CSS.escape(i.field.slice(8))+'-"]')];
                return revealSection(panel,section,controls.find(n=>!n.value)??controls[0]);
              }
              if(i.type==='example'){
                const row=section.querySelector('[data-example-row="'+CSS.escape(i.key)+'"]');
                if(row)return revealSection(panel,section,row.querySelector('[data-field="'+CSS.escape(i.field)+'"]')??row.querySelector('input'));
              }
              if(i.field==='duplicateTranslations')
                return revealSection(panel,section,section.querySelector('[data-field="ru"][aria-invalid="true"]'));
              const key=i.field==='translations'?'ru':i.field;
              const fields=[...section.querySelectorAll('[data-field="'+CSS.escape(key)+'"]')];
              revealSection(panel,section,fields.find(f=>!f.value.trim())??fields[0]);
            }
          }),button('Решение',()=>decision([i])),small(state.decisions[i.id]?.comment||''))));
      }
    }

    function preview(){return A.learning(state,data.exercises,'draft-'+bridge.token+'-'+serial);}
    function test(){dialog.close();switchTo('project');bridge.test();}
    function updateIndex(){
      inspectChanges();prepareViews();status();redraw?.();
      const meaning=get(state.dictionary.meanings,current);
      if(meaning){
        const entry=get(state.dictionary.entries,meaning.entryId);
        root.querySelector('.au-card-head .au-badges')?.replaceWith(cardBadges(entry));
        for(const row of root.querySelectorAll('.au-meaning-choice'))
          row.querySelector('.au-badges').replaceWith(cardBadges(entry,row.dataset.meaningId));
      }
      const lists=quickLists();
      for(const count of root.querySelectorAll('[data-quick]'))count.textContent=lists[count.dataset.quick].length;
    }
    const panels={
      left:{label:'Ширина разделов',min:160,max:320,width:210},
      middle:{label:'Ширина списка',min:320,max:680,width:395}
    };
    function divider(key,panel){
      const {label,min,max,width}=panels[key],handle=el('div','au-divider');
      handle.tabIndex=0;
      handle.title=label+' · потяните границу или используйте стрелки ← →';
      handle.setAttribute('role','separator');
      handle.setAttribute('aria-orientation','vertical');
      handle.setAttribute('aria-label',label);
      handle.setAttribute('aria-valuemin',min);
      handle.setAttribute('aria-valuemax',max);
      handle.setAttribute('aria-valuenow',Math.max(min,settings[key]||width));
      let drag;
      function resize(value){
        const layout=handle.parentElement;
        const limit=key==='middle'?Math.min(max,panel.offsetWidth+layout.querySelector('.au-card').offsetWidth-340):max;
        const size=Math.max(min,Math.min(limit,Math.round(value)));
        layout.style.setProperty('--'+key,size+'px');
        handle.setAttribute('aria-valuenow',size);
        return size;
      }
      handle.onpointerdown=e=>{
        if(e.button!==0 || drag)return;
        handle.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,x:e.clientX,width:panel.offsetWidth};
        handle.classList.add('dragging');
      };
      handle.onpointermove=e=>{
        if(drag?.id===e.pointerId)drag.size=resize(drag.width+e.clientX-drag.x);
      };
      handle.onlostpointercapture=e=>{
        if(drag?.id!==e.pointerId)return;
        if(drag.size!==undefined){settings[key]=drag.size;options();}
        handle.classList.remove('dragging');drag=null;
      };
      handle.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();
        settings[key]=resize(panel.offsetWidth+(e.key==='ArrowRight'?10:-10));options();
      };
      return handle;
    }
    function layoutChoices(){
      function slider(key){
        const {label,min,max,width}=panels[key],control=input('',label);
        control.type='range';control.min=min;control.max=max;control.value=settings[key]||width;
        return control;
      }
      const left=slider('left'),middle=slider('middle');
      modal('Рабочее пространство',field('Ширина разделов',left),field('Ширина списка',middle),
        bar(primary('Применить',()=>{settings.left=+left.value;settings.middle=+middle.value;options();dialog.close();render();}),
          button('Вернуть расположение',()=>{Object.assign(settings,{left:210,middle:395,wide:'',fold:false});options();dialog.close();render();})));
    }
    function switchTo(dest){
      if(mode==='dictionary' && dest!==mode){rememberPlace();translationView=null;}
      if(mode==='project')previousScroll=window.scrollY;
      if(dest==='import' && !townStandalone && mode!=='import' && !pack)discover().catch(e=>notice(e.message,true));
      const hash=dest==='project'?'':'#'+dest;
      if(location.hash!==hash && location.protocol!=='file:')history.replaceState(null,'',location.pathname+location.search+hash);
      mode=dest;if(!dialog.open)window.scrollTo(0,dest==='project'?previousScroll:0);
      render();
    }
    function render(){
      hideTip();
      rememberSections();
      state.town=bridge.project();
      inspectChanges();
      const project=mode==='project';
      main.hidden=!project;root.hidden=project;document.body.classList.toggle('au-mode',!project);
      nav.replaceChildren(...Object.entries({project:'Проект',dictionary:'Словарь',import:'Импорт',issues:'Проблемы'}).map(([k,v])=>{
        const node=button(v,()=>switchTo(k),mode===k?'au-on':'');
        node.setAttribute('aria-pressed',mode===k);return node;
      }),button('Выпуск историй',editions.list),button('Ресурсы',editions.resources),summary);
      root.replaceChildren();redraw=selectCard=null;
      if(project){operationHistory();if(managed)status();else{updateChanges();message.textContent='';}return;}
      status();
      const layout=mode==='dictionary';
      const toggleWide=key=>{settings.wide=settings.wide===key?'':key;settings.focus=key;options();render();};
      root.append(el('div','au-actions',bar(layout && button('Разделы',()=>{settings.fold=!settings.fold;settings.focus='side';options();render();}),
        layout && button('Список',()=>toggleWide('list')),layout && button('Карточка',()=>toggleWide('card')),
        layout && button('Вид панелей',layoutChoices),button('Отменить правку',revert),button('Повторить правку',repeat),
        pendingSource && button('К реплике',()=>goLine(pendingSource))),
        bar(button('Копии',copies),button('Проверить редакцию',publication,'primary'))));
      if(layout){prepareViews();library();}
      if(mode==='import')importPanel();
      if(mode==='issues')issuePanel();
    }
    const editions=TownPublishingUI.create({el,box,bar,small,text,button,primary,select,field,tick,details,modal,input,guard,
      read:()=>({state,server,live}),save,test,openStoryCard,publication,phases,differences,edit:()=>{bridge.replace(state.town);touch();}});
    let redraw,selectCard;
    try{storage=await cache();}catch{notice('Локальные копии недоступны',true);}
    await refresh();current=get(state.dictionary.meanings,settings.current)?.id;
    render();
    function followLink(){
      const dest=location.hash.slice(1)||'project';
      if(['project','dictionary','import','issues'].includes(dest) && dest!==mode)switchTo(dest);
    }
    window.addEventListener('hashchange',followLink);followLink();
    document.addEventListener('keydown',event=>{
      if((event.ctrlKey||event.metaKey) && !event.altKey && !event.shiftKey &&
        (event.code==='KeyS'||event.key.toLowerCase()==='s')){
        event.preventDefault();
        if(!document.querySelector('dialog[open]') && !event.repeat)$('save').click();
        return;
      }
      if(!rendering && (event.ctrlKey||event.metaKey) && !event.altKey && ['KeyZ','KeyY'].includes(event.code) &&
        !document.querySelector('dialog[open]') && !event.target.closest('input,textarea,[contenteditable=true]')){
        event.preventDefault();
        if(!event.repeat)guard(()=>replay(event.code==='KeyZ' && !event.shiftKey))();
        return;
      }
      if(rendering||mode==='project'||document.querySelector('.au-dialog[open],.au-toc-trigger[aria-expanded="true"]'))return;
      if(event.key==='/' && !/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)){event.preventDefault();$('dictionary-search')?.focus();}
      if(event.key==='Escape' && mode==='dictionary'){settings.wide='';settings.focus='list';render();$('dictionary-search')?.focus();}
    });
    window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
    window.addEventListener('pagehide',backup);
    window.addEventListener('pagehide',rememberPlace);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberPlace();});
    if(await storage?.(recovery))notice('Есть локальные изменения. Сравните их в разделе «Копии».');
    return {editions,markup,save,refresh,preview,removalBlocked,canSaveTown,version,commitOperation,operationHistory,storyAction,
      manages:()=>!townStandalone || managed || mode!=='project',
      projectChanged(group,label){
        state.town=bridge.project();
        touch(null,'Вручную',{area:'town',group,label:label||'правку сюжета'});
        editions.refreshCard();
      }};
  }
  return {mount};
})();
