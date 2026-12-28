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
    const options=()=>{try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{notice('Настройки вида не сохранились',true);}};
    const recovery='recover.'+bridge.token;
    let storage,server,live,state,managed=false,dirty=false,mode='project',issues=[],lines,rendering=false;
    let current,back=[],pendingSource,previousScroll=0,beforeSearch,expanded=new Set(),collapsed=new Set(),checked=new Set();
    let pack,choices=new Map(),reports=false,issueFilter={},activeFilters={...settings.filters},query='',sort='',timer;
    let undo=[],redo=[],editing=false,listPos=0,cardPos=0,serial=0;
    const message=el('span','au-message');message.setAttribute('role','status');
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
    function input(value='',placeholder=''){
      const i=el('input','');i.value=value??'';i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);return i;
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
    const status=()=>{message.textContent=(dirty?'Есть изменения · ':'')+phases[state.phase];message.classList.remove('au-error');};
    let autosave;
    function touch(entry,source='Вручную'){
      dirty=true;managed=true;serial++;state.phase='draft';
      if(entry)state.edits[entry]={at:when(),source};
      status();clearTimeout(autosave);
      autosave=setTimeout(backup,450);
    }
    async function backup(){
      if(!dirty)return;
      try{await storage(recovery,info());await storage('latest',recovery);}
      catch{notice('Не удалось записать локальную копию. Сохраните или скачайте редакцию.',true);}
    }
    function snapshot(){
      redo=[];
      const last=undo.at(-1);
      if(last?.serial===serial)return;
      undo.push({state:copy(state),current,serial});if(undo.length>10)undo.shift();
    }
    function mutate(fn,entry){
      snapshot();fn();A.sync(state);touch(entry);render();
    }
    function applyState(value){
      state=value;bridge.replace(state.town);serial++;current=get(state.dictionary.meanings,current)?.id;
    }
    function revert(){
      const prior=undo.pop();if(!prior)return notice('Нет действий для отмены');
      redo.push({state:copy(state),current});
      applyState(prior.state);current=prior.current;touch();render();
    }
    function repeat(){
      const next=redo.pop();if(!next)return notice('Нет действий для повтора');
      undo.push({state:copy(state),current,serial});
      applyState(next.state);current=next.current;touch();render();
    }
    function conflict(remote,local=state){
      const theirs=remote.saved?.state??remote.live;
      const diff=differences(theirs,local);
      modal('Сравнение редакций',text('Текущий ввод сохранён отдельно. Выберите основу дальнейшей работы.'),...diff.slice(0,30),
        bar(button('Скачать мою копию',()=>download('local.json',local)),button('Загрузить сохранённую',()=>{
          server=remote;live=remote.live;applyState(copy(remote.saved?.base===remote.base?theirs:A.initial(live,live.town)));
          dirty=false;dialog.close();render();
        }),primary('Восстановить мою как черновик',()=>{
          if(!confirm('Перенести мою копию в рабочую область? Перед сохранением проверьте отличия.'))return;
          server=remote;live=remote.live;snapshot();applyState(copy(local));touch();dialog.close();render();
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
      status();
    }
    async function save(publish=false){
      if(rendering)return;
      rendering=true;root.inert=true;main.inert=true;$('save').disabled=true;
      try{
        clearTimeout(autosave);
        state.town=bridge.project();
        if(townStandalone){
          if(publish)throw Error('Для публикации в файлы проекта запустите npm start');
          const latest=await fetchState();
          if(latest.revision!==server.revision)return conflict(latest);
          const value=copy(info());await storage('working',value);server.saved=value;server.revision=value.at;
        }else{
          const res=await fetch('../api/author',{method:'PUT',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({revision:server.revision,base:server.base,state,publish})});
          if(res.status===409)return conflict(await fetchState());
          if(!res.ok)throw Error(await res.text());
          server={...server,...await res.json()};
          if(publish){
            server=await fetchState();live=server.live;applyState(copy(server.saved.state));
            bridge.published(live.town);undo=[];redo=[];checked.clear();
          }
        }
        dirty=false;managed=true;bridge.saved();await storage?.(recovery,null);
        render();notice(publish?'Редакция опубликована':'Рабочая редакция сохранена. Игра не изменилась.');
      }catch(e){notice(e.message,true);await backup();}
      finally{rendering=false;root.inert=false;main.inert=false;$('save').disabled=false;}
    }
    function differences(from,to){
      const diff=[];
      for(const type of ['dictionary','training','town']){
        for(const [name,rows] of Object.entries(to[type])){
          if(!Array.isArray(rows))continue;
          const before=from[type][name]??[];
          const key=r=>r?.id??r?.meaningId;
          const keys=new Set([...before,...rows].map(key));
          for(const id of keys){
            const a=before.find(r=>key(r)===id),b=rows.find(r=>key(r)===id);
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
      const release=A.release(live,state);
      const diff=differences(live,release),critical=A.inspect(release).filter(x=>x.level==='critical');
      const next={draft:'testing',testing:'ready',ready:'published'}[state.phase];
      const action=async()=>{
        if(critical.length && next!=='testing')throw Error('Сначала исправьте критические ошибки');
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
        ...critical.map(x=>text(x.message)),...diff);
    }

    const exercises=Object.fromEntries(data.exercises.map(e=>[e.id,'№ '+e.id+' · '+e.name]));
    const norms={word:'Слово',phrase:'Выражение',pattern:'Конструкция'};
    const levelsCEFR=list(['A1','A2','B1','B2','C1','C2']);
    const ref=R.catalog(editorLexicon,R.empty());
    const meaningName=m=>get(state.dictionary.entries,m.entryId)?.en+' · '+(R.primary(m)?.ru || 'без перевода');
    const meaningList=()=>Object.fromEntries(state.dictionary.meanings.map(m=>[m.id,meaningName(m)]));
    function speak(value){
      if(!value?.trim() || /[{}]/.test(value))throw Error('Для озвучки нужен заполненный английский текст');
      const synth=window.speechSynthesis,voice=D.americanVoice(synth?.getVoices()||[]);
      if(!voice)return modal('Голос en-US недоступен',text('Проверьте системные голоса.'),button('Проверить снова',()=>speak(value)));
      synth.cancel();const u=new SpeechSynthesisUtterance(value);u.voice=voice;u.lang='en-US';synth.speak(u);notice('en-US · '+value);
    }
    function setFilter(key,value){
      if(key)activeFilters[key]=value;else{activeFilters={};query='';sort='';beforeSearch=null;collapsed.clear();}
      showResults();
    }
    function showResults(){
      settings.focus='list';
      if(settings.wide==='card')settings.wide='';
      settings.filters=activeFilters;options();listPos=0;render();
    }
    function filterMenu(){
      const f=copy(activeFilters);
      const fields={kind:['Тип',kinds],role:['Часть речи',R.roles],level:['Уровень',levelsCEFR],
        topic:['Тема',Object.fromEntries(state.dictionary.topics.map(t=>[t.id,t.name]))],
        story:['История',Object.fromEntries(state.town.groups.map(t=>[t.id,t.name]))],
        issue:['Замечания',{any:'Есть замечания',...levels}],status:['Редакция',phases],
        gap:['Не заполнено',{examples:'Примеры',ipa:'Транскрипция',level:'Уровень'}],
        exercise:['Пригодность',exercises],pack:['Последний импорт',Object.fromEntries(state.history.map(h=>[h.id,h.title]))]};
      modal('Фильтры',...Object.entries(fields).map(([k,[name,choices]])=>details(name+(f[k]?' · '+f[k]:''),false,
        ...Object.entries(choices).map(([key,label])=>tick(label,csv(f[k]||'').includes(key),on=>{
          const values=new Set(csv(f[k]||''));if(on)values.add(key);else values.delete(key);f[k]=[...values].join(',');
        })))),bar(primary('Применить',()=>{activeFilters=f;dialog.close();showResults();}),
          button('Очистить',()=>{dialog.close();setFilter();})));
    }
    function sectionNav(){
      const d=state.dictionary;
      const nav=el('div','au-side');
      function link(label,key,value,count){
        return button(label+(count!=null?'   '+count:''),()=>setFilter(key,value),activeFilters[key]===value?'au-active':'');
      }
      const groups={
        quick:['Быстрый доступ',button('Все записи   '+d.entries.length,()=>setFilter()),
          ...Object.entries(kinds).map(([k,label])=>link(label,'kind',k,d.entries.filter(e=>e.kind===k).length)),
          ...Object.keys(settings.pinned??{}).map(name=>button('★ '+name,()=>restore(name)))],
        topics:['Категории',...d.topics.map(t=>link((t.parentId?'· ':'')+t.name,'topic',t.id,d.meanings.filter(m=>m.topicIds.includes(t.id)).length))],
        state:['Состояние',...Object.entries(phases).map(([k,label])=>link(label,'status',k))],
        checks:['Проверка',...Object.entries(levels).map(([k,label])=>link(label,'issue',k,issues.filter(i=>i.level===k).length))],
        refs:['Справочники',button('Темы и подтемы',topics),button('Формы en-US ↗',()=>window.open('reference.html','_blank','noopener')),
          button('Подтверждённая подборка',referenceImport)],
        filters:['Мои фильтры',button('+ Сохранить фильтр',()=>{
          const name=prompt('Название фильтра')?.trim();if(!name)return;
          settings.saved={...settings.saved,[name]:{f:copy(activeFilters),query,sort}};options();render();
        }),...Object.keys(settings.saved??{}).map(name=>bar(button(name,()=>restore(name)),button('★',()=>{
          settings.pinned??={};if(settings.pinned[name])delete settings.pinned[name];else settings.pinned[name]=true;options();render();
        }),button('×',()=>{delete settings.saved[name];if(settings.pinned)delete settings.pinned[name];options();render();})))]};
      function restore(name){
        const saved=settings.saved[name];activeFilters=copy(saved.f);query=saved.query;sort=saved.sort;showResults();
      }
      const order=settings.order??=Object.keys(groups);
      for(const [i,key] of order.entries()){
        const [label,...body]=groups[key];
        const node=details(label,settings.open?.[key]??['quick','refs','filters'].includes(key),...body);
        node.ontoggle=()=>{settings.open??={};settings.open[key]=node.open;options();};
        if(i)node.append(button('↑ Выше',()=>{[order[i],order[i-1]]=[order[i-1],order[i]];options();render();},'au-light'));
        nav.append(node);
      }
      return nav;
    }
    let full,real;
    function prepareViews(){
      full=real=null;
      try{
        const catalog=LearningCatalog.create(preview());
        const profile={progress:[...catalog.tables.meanings.keys()].map(id=>({id,additional:true})),
          encounters:[...catalog.tables.examples.values()].filter(e=>e.source)};
        full=D.view(catalog,profile,!!D.americanVoice(window.speechSynthesis?.getVoices()??[]));
        const test=JSON.parse(sessionStorage.getItem('town.test.'+bridge.token+'.learning')||'{}');
        real=D.view(catalog,{progress:(test.progress??[]).map(r=>r[1]),encounters:(test.encounters??[]).map(r=>r[1])},
          !!D.americanVoice(window.speechSynthesis?.getVoices()??[]));
      }catch(e){notice('Проверьте связи · '+e.message,true);}
    }
    function results(){
      const d=state.dictionary,q=D.norm(query),filters=Object.entries(activeFilters).filter(([,v])=>v).map(([k,v])=>[k,csv(v)]);
      const rows=new Map();
      for(const m of d.meanings){
        const e=get(d.entries,m.entryId);if(!e)continue;
        const group=get(e.groups,m.groupId);if(!group)continue;
        const ex=d.examples.filter(x=>x.meaningId===m.id);
        const problems=issues.filter(x=>x.entryId===e.id && (!x.meaningId||x.meaningId===m.id) && A.issueState(state,x)==='active');
        const status=state.edits[e.id]&&!state.edits[e.id].published?state.phase:'published';
        const terms=[['Заголовок',e.en],['ID',e.id],['ID',m.id],...m.translations.map(t=>['Перевод',t.ru]),
          ...group.forms.filter(f=>m.formIds.includes(f.id)).flatMap(f=>[f.en,...(f.alternatives??[])].map(v=>['Форма',v])),
          ...(m.spellings??[]).map(v=>['Написание',v]),...ex.flatMap(x=>{
            const line=x.source && lines.get(A.sourceId(x.source));
            return [x.en,x.ru,line?.en,line?.ru].filter(Boolean).map(v=>['Пример',v]);
          })];
        let rank=q?4:0,reason='';
        if(q)for(const [kind,value] of terms){
          const v=D.norm(value||''),score=v===q?0:v.startsWith(q)?1:v.includes(q)?2:4;
          if(score<rank){rank=score;reason=kind+' · '+value;}
        }
        if(rank===4)continue;
        const match=(k,x)=>({
          kind:()=>e.kind===x,role:()=>group.role===x,level:()=>m.level===x,status:()=>status===x,
          issue:()=>problems.some(i=>x==='any'||i.level===x),topic:()=>m.topicIds.some(id=>id===x || get(d.topics,id)?.parentId===x),
          story:()=>ex.some(v=>v.source && String(lines.get(A.sourceId(v.source))?.group)===x),
          pack:()=>state.edits[e.id]?.source===x,exercise:()=>full?.eligible(m.id,x).ready,
          gap:()=>x==='level'?!m.level:x==='examples'?!ex.length:e.voices.some(v=>!v.ipa)
        })[k]?.();
        if(!filters.every(([key,values])=>values.some(v=>match(key,v))))continue;
        if(!rows.has(e.id))rows.set(e.id,{e,items:[],rank});
        const row=rows.get(e.id);row.rank=Math.min(rank,row.rank);
        row.items.push({m,group,rank,reason,ex,problems,status});
      }
      return [...rows.values()].sort((a,b)=>(!sort?a.rank-b.rank:0) ||
        (sort==='ru'?(R.primary(a.items[0].m)?.ru||'').localeCompare(R.primary(b.items[0].m)?.ru||'','ru'):
          (sort==='desc'?-1:1)*a.e.en.localeCompare(b.e.en,'en')) || a.e.id.localeCompare(b.e.id));
    }
    function choose(id,remember=false){
      if(remember && current)back.push([current,listPos,cardPos]);
      if(settings.wide==='list')settings.wide='';
      current=id;cardPos=0;settings.focus='card';settings.current=id;settings.filters=activeFilters;options();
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
      const topic=select(Object.fromEntries(d.topics.map(t=>[t.id,t.name])),d.topics[0].id);
      const exercise=select(exercises,'1');
      function apply(action){
        if(!confirm('Изменить значения ('+ids.length+')? Действие можно отменить целиком.'))return;
        dialog.close();mutate(()=>{for(const id of ids){const m=get(d.meanings,id);if(m){action(m);state.edits[m.entryId]={at:when(),source:'Массовая правка'};}}});
      }
      modal('Выбрано значений · '+ids.length,field('Тема',topic),bar(primary('Добавить тему',()=>apply(m=>{if(!m.topicIds.includes(topic.value))m.topicIds.push(topic.value);})),
        button('Снять тему',()=>apply(m=>m.topicIds=m.topicIds.filter(x=>x!==topic.value)))),
        field('Упражнение',exercise),bar(button('Разрешить',()=>apply(m=>m.disabled=(m.disabled??[]).filter(x=>x!==exercise.value))),
          button('Отключить',()=>apply(m=>m.disabled=[...new Set([...(m.disabled??[]),exercise.value])]))),
        ...ids.map(id=>get(d.meanings,id)&&small(meaningName(get(d.meanings,id)))));
    }
    function library(){
      const d=state.dictionary,center=el('div','au-center'),entries=el('div','au-entries');
      const search=input(query,'Поиск по словарю');search.type='search';search.id='dictionary-search';
      const count=el('div','au-summary');
      const view=select({compact:'Список',detail:'Подробно',table:'Таблица'},settings.view??'compact',v=>{settings.view=v;options();render();},'Вид');
      const sorting=select({'':'По совпадению',asc:'А–Я / A–Z',desc:'Z–A',ru:'По переводу'},sort,v=>{sort=v;draw();},'Сортировка');
      function draw(searching=false){
        const rows=results(),ids=rows.flatMap(r=>r.items.map(x=>x.m.id));
        if(searching && query && rows.length){
          const exact=rows.flatMap(r=>r.items).filter(x=>x.rank===0);
          if(exact.length===1){current=exact[0].m.id;cardPos=0;}
        }
        if(!current && ids.length)current=ids[0];
        const filters=Object.entries(activeFilters).filter(([,v])=>v);
        count.replaceChildren(bar(small('Записи · '+rows.length+'   Значения · '+ids.length),
          button('Фильтры',filterMenu),view,sorting,view.value==='table' && button('Столбцы',columns)),
          bar(...filters.map(([k,v])=>button(v+' ×',()=>setFilter(k,''),'au-chip')),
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
        entries.replaceChildren();
        const table=view.value==='table';
        const cols=settings.columns??['ru','role','level','status'];
        if(table)entries.append(el('div','au-row au-head',...['Запись',...cols.map(c=>({ru:'Перевод',role:'Часть речи',level:'Уровень',status:'Статус',id:'ID',count:'Примеры',topic:'Темы',source:'Источник'})[c])].map(v=>el('span','au-col',v))));
        for(const {e,items} of rows){
          items.sort((a,b)=>a.rank-b.rank);
          const total=d.meanings.filter(m=>m.entryId===e.id).length,opened=(expanded.has(e.id)||(query||filters.length)&&!collapsed.has(e.id));
          const selected=items.some(i=>i.m.id===current);
          const check=tick('',items.every(i=>checked.has(i.m.id)),on=>{for(const {m} of items)on?checked.add(m.id):checked.delete(m.id);draw();});
          check.firstChild.indeterminate=!check.firstChild.checked&&items.some(i=>checked.has(i.m.id));
          check.firstChild.setAttribute('aria-label','Выбрать '+e.en);
          const toggle=button(opened?'▾':'▸',()=>{if(opened){expanded.delete(e.id);collapsed.add(e.id);}else{expanded.add(e.id);collapsed.delete(e.id);}draw();},'au-link');
          toggle.setAttribute('aria-label','Значения '+e.en);toggle.setAttribute('aria-expanded',!!opened);
          const ru=items.map(x=>R.primary(x.m)?.ru).join(' · ');
          const first=items[0],problems=[...new Set(items.flatMap(i=>i.problems))];
          const link=button('',()=>choose(first.m.id),'au-row-link');
          link.title=e.en+' · '+ru;
          link.append(el('strong','',e.en+(total>1?'  · '+total:'')+(dirty && state.edits[e.id]?' *':'')));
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
          const row=el('div','au-row'+(selected?' au-active':''),check,total>1?toggle:null,link,
            problems.length?button('! '+problems.length,()=>{issueFilter={entryId:e.id};switchTo('issues');},'au-alert'):null);
          row.dataset.ids=items.map(i=>i.m.id).join(',');
          if(table){
            row.classList.add('au-table');
            const fields={ru,role:items.map(x=>R.roles[x.group.role]).join(', '),level:items.map(x=>x.m.level||'—').join(', '),
              status:phases[first.status],id:e.id,source:state.edits[e.id]?.source??'Проект',count:items.reduce((n,x)=>n+x.ex.length,0),
              topic:first.m.topicIds.map(id=>get(d.topics,id)?.name).join(', ')};
            for(const k of cols)row.append(el('span','au-col',fields[k]));
          }
          entries.append(row);
          if(opened && total>1){
            for(const {m,group} of items)entries.append(bar(tick(' ',checked.has(m.id),v=>{v?checked.add(m.id):checked.delete(m.id);draw();}),
              button(R.roles[group.role]+' · '+(R.primary(m)?.ru||'—'),()=>choose(m.id),current===m.id?'au-active':'au-link')));
            if(items.length<total)entries.append(button('Показать все значения',()=>{choose(first.m.id);setFilter();},'au-link'));
          }
        }
        if(table)for(const row of entries.querySelectorAll('.au-head,.au-table')){
          const cells=[...row.querySelectorAll('.au-col')].slice(-cols.length);
          cols.forEach((key,i)=>cells[i].style.width=(settings.widths?.[key]||147)+'px');
        }
        if(!rows.length)entries.append(box(title('Нет совпадений'),button('Сбросить условия',()=>setFilter()),button('Создать запись',()=>createEntry(query))));
        const outside=$('au-outside');if(outside)outside.hidden=ids.includes(current);
      }
      search.oninput=()=>{
        const old=current;
        if(!query && search.value)beforeSearch={current,listPos,cardPos,expanded:new Set(expanded)};
        query=search.value;collapsed.clear();listPos=0;
        if(!query && beforeSearch){
          ({current,listPos,cardPos,expanded}=beforeSearch);beforeSearch=null;
        }
        draw(true);entries.scrollTop=listPos;
        if(old!==current){
          const card=cardPanel();root.querySelector('.au-card').replaceWith(card);card.scrollTop=cardPos;
          root.dataset.current=current;
          if($('au-outside'))$('au-outside').hidden=!!entries.querySelector('.au-active');
        }
      };
      entries.onscroll=()=>listPos=entries.scrollTop;
      center.append(bar(search,primary('+ Добавить',()=>createEntry(query))),count,entries);
      redraw=draw;draw();
      const card=cardPanel();const layout=el('div','au-layout',sectionNav(),center,card);
      layout.dataset.focus=settings.focus??'list';layout.dataset.wide=settings.wide??'';
      if(settings.fold)layout.classList.add('au-fold');
      for(const [k,v] of [['left',210],['middle',395]])layout.style.setProperty('--'+k,(settings[k]||v)+'px');
      root.append(layout);entries.scrollTop=listPos;card.scrollTop=cardPos;
      if($('au-outside'))$('au-outside').hidden=!!entries.querySelector('.au-active');
    }

    const split=(a,id,on)=>on?[...new Set([...(a||[]),id])]:(a||[]).filter(x=>x!==id);
    function edit(label,obj,key,entry,kind='text'){
      const i=input(kind==='csv'?(obj[key]||[]).join(', '):obj[key],label);
      if(kind==='number'){i.type='number';i.min=1;}
      i.dataset.field=key;
      i.onfocus=()=>editing=false;
      i.oninput=()=>{
        if(!editing){snapshot();editing=true;}
        if(!i.value && ['say','ipa','note','ruOccurrence','occurrence'].includes(key))delete obj[key];
        else obj[key]=kind==='csv'?csv(i.value):kind==='number'?Number(i.value):i.value;
        touch(entry);
      };
      i.onchange=()=>{editing=false;A.sync(state);updateIndex();};
      return field(label,i);
    }
    function jsonEdit(label,obj,key,entry){
      const area=el('textarea','');area.rows=10;area.value=str(obj[key]??[]);
      modal(label,area,primary('Применить',()=>{
        const value=JSON.parse(area.value);
        if(Array.isArray(obj[key]??[])&&!Array.isArray(value))throw Error('Нужен список');
        dialog.close();mutate(()=>obj[key]=value,entry);
      }));
    }
    function topics(){
      const d=state.dictionary;
      const top={'':'Без родителя',...Object.fromEntries(d.topics.filter(t=>!t.parentId).map(t=>[t.id,t.name]))};
      const search=input('','Поиск темы'),body=box();
      function draw(){
        body.replaceChildren(...d.topics.filter(t=>D.norm(t.name).includes(D.norm(search.value))).map(t=>{
          const count=d.meanings.filter(m=>m.topicIds.includes(t.id)).length;
          const possible={...top};delete possible[t.id];
          return bar(edit('Тема',t,'name'),field('Подтема',select(possible,t.parentId,v=>{
            if(v && d.topics.some(x=>x.parentId===t.id)){topics();throw Error('Сначала перенесите подтемы');}
            mutate(()=>{if(v)t.parentId=v;else delete t.parentId;});topics();
          })),button('Используется · '+count,()=>{dialog.close();setFilter('topic',t.id);}),
          !count && !d.topics.some(x=>x.parentId===t.id) && button('Удалить',()=>{mutate(()=>d.topics.splice(d.topics.indexOf(t),1));topics();}));
        }));
      }
      search.oninput=draw;draw();
      modal('Темы и подтемы',bar(search,button('+ Новая тема',()=>{const name=prompt('Название темы')?.trim();if(name){
        mutate(()=>d.topics.unshift({id:uid('topic'),name}));topics();
      }})),body);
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
          if(!existing && same)return createEntry('',same);
          const draft=R.manual(name,role.value,existing),{entry,m}=draft;
          entry.kind=kind.value;m.translations[0].ru=ru.value.trim();
          if(entry.kind==='pattern'){
            entry.slots??=[...new Set(Array.from(name.matchAll(/\{([^{}]+)\}/g),x=>x[1]))].map(id=>({id,label:id}));
            if(!existing){entry.groups[0].forms=[];entry.voices=[];m.formIds=[];delete m.voiceId;}
          }
          snapshot();if(existing)d.entries[d.entries.indexOf(existing)]=entry;else d.entries.push(entry);
          d.meanings.push(m);touch(entry.id);dialog.close();query='';activeFilters={};choose(m.id);
        }));
    }
    function confirmForms(e,m,g){
      const refRow=ref.search(e.en,g.role).find(r=>D.norm(r.entry.en)===D.norm(e.en));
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
              if(refRow.m.formIds.includes(f.id))m.formIds=split(m.formIds,cur.id,true);
            }
          },e.id);
        }));
    }
    function cardPanel(){
      const d=state.dictionary,m=get(d.meanings,current),panel=el('div','au-card');
      panel.onscroll=()=>cardPos=panel.scrollTop;
      if(!m){panel.append(title('Выберите запись'));return panel;}
      const e=get(d.entries,m.entryId),g=get(e.groups,m.groupId);
      const change=fn=>mutate(fn,e.id);
      const fieldEdit=(label,obj,key,kind)=>edit(label,obj,key,e.id,kind);
      const all=d.meanings.filter(x=>x.entryId===e.id);
      const ex=d.examples.filter(x=>x.meaningId===m.id);
      const alerts=issues.filter(x=>x.entryId===e.id);
      const voiceLabels=Object.fromEntries(e.voices.map(v=>[v.id,v.ipa||v.say||v.id]));
      const voicePick=(owner)=>field('Произношение',select(voiceLabels,owner.voiceId,v=>change(()=>owner.voiceId=v)));
      const outside=small('Вне фильтра');outside.id='au-outside';
      const nav=bar(button('← К результатам',()=>{
        settings.focus='list';settings.wide='';render();root.querySelector('#dictionary-search')?.focus();
      }),'',back.length?button('Назад',()=>{[current,listPos,cardPos]=back.pop();render();}):null,
        button('Следующая',()=>{const ids=results().flatMap(r=>r.items.map(x=>x.m.id));if(ids.length)choose(ids[(ids.indexOf(current)+1)%ids.length]);}),outside);
      const head=el('div','au-card-head',nav,bar(title(e.en),button('▶',()=>speak(D.voice(D.lexeme(e,m),null,ex[0])?.say)),
        button('Предпросмотр',()=>simulate(m.id)),alerts.length?button('! '+alerts.length,()=>{issueFilter={entryId:e.id};switchTo('issues');},'au-alert'):null),
        small(norms[e.kind]+' · '+(state.edits[e.id]&&!state.edits[e.id].published?phases[state.phase]:phases.published)));
      const meaningBar=bar(...all.map(x=>button(R.roles[get(e.groups,x.groupId)?.role]+' · '+(R.primary(x)?.ru||'без перевода'),()=>choose(x.id),x===m?'au-active':'')),
        button('+ Значение',()=>createEntry('',e)));
      const translations=m.translations.map(tr=>box(fieldEdit('Перевод',tr,'ru'),
        bar(tick('Основной',tr.primary,()=>change(()=>m.translations.forEach(v=>v.primary=v===tr))),
          tick('Показывать',tr.display,v=>change(()=>tr.display=v)),tick('В упражнениях',tr.practice,v=>change(()=>tr.practice=v)),
          !tr.primary && button('Удалить',()=>{
            if(state.training.options.some(o=>o.translationId===tr.id) || state.training.pairs.some(p=>p.translationIds.includes(tr.id)))
              throw Error('Перевод используется в заданиях. Сначала переназначьте связь.');
            change(()=>m.translations.splice(m.translations.indexOf(tr),1));
          })),fieldEdit('Примечание',tr,'note')));
      const properties=details('Значения и переводы',true,fieldEdit('Заголовок · вся запись',e,'en'),
        el('div','au-grid',field('Роль · общая группа',select(R.roles,g.role,v=>change(()=>g.role=v))),
          field('Уровень',select({'':'Не указан',...levelsCEFR},m.level,v=>change(()=>{if(v)m.level=v;else delete m.level;})))),
        fieldEdit('Грамматика · через запятую',m,'grammar','csv'),fieldEdit('Пометка значения',m,'note'),...translations,
        button('+ Перевод',()=>change(()=>m.translations.push({id:uid('tr'),ru:'',display:true,practice:true,primary:false}))));
      const forms=details('Формы и произношение · en-US',e.kind==='word',
        small('Написание и голос формы общие для группы. Флажки относятся только к этому значению.'),
        bar(button('Из справочника',()=>confirmForms(e,m,g)),button('Вернуть автовыбор',()=>change(()=>{
          m.formIds=R.autoForms({m,group:g,defaults:g.forms.map(f=>f.id),originalGrammar:m.grammar||[]});
        }))),e.voices.length?voicePick(m):null,
        ...g.forms.map(f=>box(tick(R.labels[f.features.join(' ')]??f.features.join(' '),m.formIds.includes(f.id),on=>change(()=>m.formIds=split(m.formIds,f.id,on))),
          el('div','au-grid',fieldEdit('Форма',f,'en'),voicePick(f)),fieldEdit('Варианты написания',f,'alternatives','csv'))),
        button('+ Форма',()=>{
          const type=select(R.labels,'base');
          modal('Добавить форму',field('Грамматическая форма',type),primary('Добавить',()=>{
            dialog.close();change(()=>R.addForm({entry:e,group:g,m},type.value));
          }));
        }),...e.voices.map(v=>box(el('div','au-grid',fieldEdit('Транскрипция',v,'ipa'),fieldEdit('Текст для синтеза',v,'say')),
          button('▶ Прослушать',()=>speak(v.say||g.forms.find(f=>f.voiceId===v.id)?.en||e.en)))),
        button('+ Произношение',()=>change(()=>e.voices.push({id:uid('voice')}))));
      const topicsBody=el('div','au-choices'),searchTopic=input('','Поиск темы');
      searchTopic.oninput=()=>{for(const n of topicsBody.children)n.hidden=!D.norm(n.textContent).includes(D.norm(searchTopic.value));};
      for(const t of d.topics)topicsBody.append(tick(t.name,m.topicIds.includes(t.id),v=>change(()=>m.topicIds=split(m.topicIds,t.id,v))));
      const special=e.kind==='pattern'?details('Позиции конструкции',true,
        ...e.slots.map(slot=>box(small('{'+slot.id+'}'),fieldEdit('Название',slot,'label'),
          fieldEdit('ID значений',slot,'meaningIds','csv'),fieldEdit('ID тем',slot,'topicIds','csv'),
          button('Допустимые признаки',()=>jsonEdit('Наборы признаков',slot,'allowedFeatures',e.id)))),
        button('+ Позиция',()=>{
          const id=prompt('Код позиции, например product');if(!id)return;
          if(!/^[a-z][a-zA-Z0-9._-]*$/.test(id)||get(e.slots,id))throw Error('Проверьте код позиции');
          change(()=>{e.slots.push({id,label:id});e.en+=' {'+id+'}';for(const tr of m.translations)tr.ru+=' {'+id+'}';});
        })):e.kind==='phrase'?details('Состав выражения',true,...(m.parts||[]).map(part=>box(
          fieldEdit('Фрагмент',part,'en'),field('Значение',select(meaningList(),part.meaningId,v=>change(()=>{part.meaningId=v;delete part.formId;}))),
          tick('Предлагать разметку',part.suggest,v=>change(()=>part.suggest=v)),
          button('Открыть',()=>choose(part.meaningId,true)),button('Убрать',()=>change(()=>m.parts.splice(m.parts.indexOf(part),1))))),
          button('+ Компонент',()=>change(()=>(m.parts??=[]).push({en:'',meaningId:d.meanings[0].id,suggest:true})))):null;
      const examples=details('Примеры · '+ex.length,false,bar(button('+ Учебный пример',()=>change(()=>d.examples.push({id:uid('example'),meaningId:m.id,en:'',ru:''}))),
        button('+ Из реплики',()=>pickLine(m))),...ex.map(x=>{
          const l=x.source && lines.get(A.sourceId(x.source));
          return box(l?bar(button(l.title+' · '+l.id,()=>goLine(x.source)),button('Разметить',()=>annotation(l,m.id))):small('Учебный пример'),
            l?text(l.en+' / '+l.ru):null,fieldEdit('Английский фрагмент',x,'en'),fieldEdit('Русский фрагмент',x,'ru'),
            l?bar(fieldEdit('Вхождение EN',x,'occurrence','number'),fieldEdit('Вхождение RU',x,'ruOccurrence','number'),
              button('Без отдельного перевода',()=>change(()=>{delete x.ru;delete x.ruOccurrence;}))):null,
            e.kind==='pattern'?button('Подстановки',()=>bindings(e,m,x)):null,
            tick('В упражнениях',x.practice!==false,v=>change(()=>x.practice=v)),
            button('Удалить привязку',()=>change(()=>d.examples.splice(d.examples.indexOf(x),1))));
        }));
      const links=details('Связи и использование',false,fieldEdit('Другие написания',m,'spellings','csv'),
        ...d.synonyms.filter(x=>x.ends.includes(m.id)).map(x=>box(
          button(meaningName(get(d.meanings,x.ends.find(k=>k!==m.id))),()=>choose(x.ends.find(k=>k!==m.id),true)),
          ...x.directions.map(dir=>box(small('От '+dir.from),tick('Показывать',dir.show,v=>change(()=>dir.show=v)),tick('Принимать в № 8',dir.accept8,v=>change(()=>dir.accept8=v)),
            fieldEdit('ID контекстов',dir,'contextIds','csv'),fieldEdit('ID переводов',dir,'translationIds','csv'))),
          tick('Связь подтверждена',x.confirmed,v=>change(()=>x.confirmed=v)),button('Удалить связь',()=>change(()=>d.synonyms.splice(d.synonyms.indexOf(x),1))))),
        button('+ Синоним',()=>{
          const names=meaningList();delete names[m.id];const sel=select(names,Object.keys(names)[0]);
          modal('Добавить синоним',sel,primary('Связать',()=>{
            const ends=[m.id,sel.value];
            if(d.synonyms.some(s=>ends.every(id=>s.ends.includes(id))))throw Error('Связь уже есть');
            dialog.close();change(()=>d.synonyms.push({id:uid('syn'),ends,confirmed:false,directions:ends.map(from=>({from,show:true,accept8:false}))}));
          }));
        }),
        ...d.homophones.filter(x=>x.meaningId===m.id).map(x=>box(fieldEdit('Омофон',x,'answer'),tick('Подтверждён',x.confirmed,v=>change(()=>x.confirmed=v)))),
        button('+ Омофон',()=>change(()=>d.homophones.push({id:uid('sound'),meaningId:m.id,answer:'',confirmed:false}))),
        ...d.meanings.filter(x=>x.parts?.some(part=>part.meaningId===m.id)).map(x=>button(meaningName(x),()=>choose(x.id,true))),
        ...ex.filter(x=>x.source).map(x=>button(A.sourceId(x.source),()=>goLine(x.source))));
      panel.append(head,meaningBar,properties);
      if(special)panel.append(special);
      panel.append(forms,details('Темы · '+m.topicIds.length,false,searchTopic,topicsBody),examples,links,training(m,change),
        details('Сведения',false,small(e.id+' / '+m.id),button('Копировать ID',()=>navigator.clipboard.writeText(m.id)),
          text('Источник · '+(state.edits[e.id]?.source||'Проект')),small(state.edits[e.id]?.at||'')));
      return panel;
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
      modal('Подстановки',...picks.map(p=>box(field(p.slot.label,p.sel),bar(p.en,p.ru))),
        primary('Заполнить пример',()=>{
          const values={};
          for(const {sel,en,ru,slot} of picks){
            if(!sel.value||!en.value||!ru.value)throw Error('Заполните все позиции');
            values[slot.id]={...JSON.parse(sel.value),en:en.value,ru:ru.value};
          }
          const fill=(s,k)=>s.replace(/\{([^{}]+)\}/g,(_,id)=>values[id][k]);
          const en=fill(entry.en,'en'),ru=fill(R.primary(m).ru,'ru');
          if(confirm(en+'\n'+ru)){dialog.close();mutate(()=>Object.assign(ex,{bindings:values,en,ru}),entry.id);}
        }));
    }
    function training(m,change){
      const h=state.training,item=h.items.find(i=>i.meaningId===m.id);
      const reasons={unseen:'Нет встречи',noExample:'Нужен сюжетный пример',disabledByAuthor:'Запрещено автором',
        noMaterial:'Нет материала',invalidChoices:'Нужны три разных ответа',incompleteBoard:'Не собрана пятёрка',
        noDirection:'Нет доступного направления',noTranslation:'Проверьте переводы'};
      const describe=v=>v?.ready?'Доступно':reasons[v?.reason]||'Проверьте материал';
      return details('Упражнения · 13',false,small(D.americanVoice(window.speechSynthesis?.getVoices()||[])?'Голос en-US доступен':'Нет голоса en-US · доступны текстовые задания'),
        !item && button('Подготовить карточку',()=>change(()=>{
          h.ineligible=h.ineligible.filter(x=>x.meaningId!==m.id);
          h.items.push({meaningId:m.id,translationIds:[R.primary(m).id],formId:m.formIds[0],exampleIds:[],cards:['en-ru','ru-en'],
            ...(get(state.dictionary.entries,m.entryId).kind==='pattern'?{useFilledExample:true}:{})});
        })),
        item && details('Переводы в заданиях',false,...m.translations.map(t=>{
          const node=tick(t.ru,item.translationIds.includes(t.id),v=>change(()=>item.translationIds=split(item.translationIds,t.id,v)));
          node.firstChild.disabled=t.primary || !t.practice;return node;
        })),
        ...data.exercises.map(x=>{
          const enabled=!m.disabled?.includes(x.id);
          const body=box(tick(exercises[x.id],enabled,v=>change(()=>m.disabled=split(m.disabled,x.id,!v))));
          if(!x.enabled){body.append(small('Позже · '+x.mode));return body;}
          const eligibility=full?.eligible(m.id,x.id);
          body.append(small('В игре · Материал — '+describe(eligibility)+' · Тест — '+describe(real?.eligible(m.id,x.id))));
          if(item && x.mode==='card'){
            body.append(...Object.entries({'en-ru':'Английский → русский','ru-en':'Русский → английский','audio-ru':'Аудио → перевод'}).map(
              ([key,label])=>tick(label,item.cards.includes(key),v=>change(()=>item.cards=split(item.cards,key,v)))));
          }
          if(item && x.mode==='choice'){
            const wrong=item.choices?.[x.id]||[];
            const optionNames={'':'Выберите вариант'};
            for(const o of h.options){
              const other=get(state.dictionary.meanings,o.meaningId);
              optionNames[o.id]=other?meaningName(other):o.en+' · '+o.ru;
            }
            for(let n=0;n<3;n++)body.append(field('Неверный вариант '+(n+1),select(optionNames,wrong[n],v=>change(()=>{
              item.choices??={};const ids=[...wrong];ids[n]=v;item.choices[x.id]=ids.filter(Boolean);
            }))));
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
    function simulate(id,exercise='1',actual=false){
      const view=actual?real:full;
      const task=view?.eligible(id,exercise),card=view?.card(id);
      const body=box();
      if(!task?.ready)body.append(text(actual?'В тестовом профиле пока нет подходящих встреч или материалов.':'Материал не готов. Проверьте раздел «Упражнения».'));
      else if(exercise==='1'){
        const flip=el('div','',title(task.ru),text(task.en),text(card.examples.find(x=>x.highlights.some(h=>h.id===task.target.exampleId))?.en||''));flip.hidden=true;
        body.append(title(card.en),button('Показать ответ',()=>flip.hidden=false),flip,button('▶ Прослушать',()=>speak(task.voice?.say)));
      }else if(['2','3'].includes(exercise)){
        const key=exercise==='2'?'ru':'en',result=text('');
        body.append(title(exercise==='2'?task.en:task.ru));
        for(const o of [...task.options,task].sort((a,b)=>a[key].localeCompare(b[key])))
          body.append(button(o[key],()=>result.textContent=(o===task?'Верно · ':'Другой ответ · ')+o.en+' — '+o.ru));
        body.append(result);
      }else{
        const board=view.board(task.boards[0],exercise),columns=[box(),box()];
        let first;const hidden=exercise==='4b';
        for(const [side,key] of ['en','ru'].entries()){
          const rows=board.targets.map(t=>view.eligible(t.meaningId,exercise,t)).sort((a,b)=>a[key].localeCompare(b[key]));
          for(const row of rows){
            const b=button(hidden?'?':row[key],()=>{
              if(first?.side===side){if(hidden)first.b.textContent='?';first.b.classList.remove('au-active');first=null;}
              b.classList.add('au-active');b.textContent=row[key];
              if(!first){first={b,side,row};return;}
              const pair=first;first=null;
              if(pair.row.target.meaningId===row.target.meaningId){pair.b.disabled=b.disabled=true;}
              else{pair.b.classList.remove('au-active');b.classList.remove('au-active');if(hidden)setTimeout(()=>{pair.b.textContent=b.textContent='?';},550);}
            });
            columns[side].append(b);
          }
        }
        body.append(el('div','au-grid',...columns));
      }
      modal(exercises[exercise],small((actual?'Тестовый профиль':'Проверить материал · встреча смоделирована')+' · '+phases[state.phase]),
        bar(button('Материал',()=>simulate(id,exercise)),button('По прохождению',()=>simulate(id,exercise,true)),
        button('Повторить',()=>simulate(id,exercise,actual))),body);
    }
    function goLine(source){dialog.close();switchTo('project');bridge.goto(source);}
    function pickLine(m){
      const q=input('','Текст или номер реплики'),body=box();
      function draw(){body.replaceChildren(...[...lines.values()].filter(l=>D.norm(l.id+' '+l.en+' '+l.ru).includes(D.norm(q.value)))
        .slice(0,40).map(l=>button(l.id+' · '+l.en,()=>annotation(l,m.id))));}
      q.oninput=draw;draw();modal('Выберите источник',q,body);
    }
    function annotation(line,preferred,selection){
      const d=state.dictionary;
      const english=el('textarea',''),ru=el('textarea','');english.value=line.en;ru.value=line.ru;english.readOnly=ru.readOnly=true;
      const match=input('','Фрагмент EN'),ordinal=input(1,'Вхождение EN'),translation=input('','Фрагмент RU'),rusNumber=input(1,'Вхождение RU');
      ordinal.type=rusNumber.type='number';ordinal.min=rusNumber.min=1;
      const meanings=select(meaningList(),preferred||current||d.meanings[0].id),forms=el('div',''),count=small('');
      let form;
      function formList(){
        const m=get(d.meanings,meanings.value),g=get(get(d.entries,m.entryId).groups,m.groupId);
        const fs=g.forms.filter(f=>m.formIds.includes(f.id));
        form=select({'':'Без формы',...Object.fromEntries(fs.map(f=>[f.id,f.en]))},fs.find(f=>D.norm(f.en)===D.norm(match.value))?.id);
        forms.replaceChildren(field('Форма',form));count.textContent=ordinal.value+' из '+(match.value?line.en.split(match.value).length-1:0);
      }
      function set(en,start,id){
        match.value=en;ordinal.value=line.en.slice(0,start).split(en).length;
        if(id)meanings.value=id;formList();
      }
      english.onselect=()=>{if(english.selectionEnd>english.selectionStart)set(line.en.slice(english.selectionStart,english.selectionEnd),english.selectionStart);};
      ru.onselect=()=>{const t=line.ru.slice(ru.selectionStart,ru.selectionEnd);translation.value=t;if(t)rusNumber.value=line.ru.slice(0,ru.selectionStart).split(t).length;};
      match.oninput=ordinal.oninput=meanings.onchange=formList;formList();
      if(selection?.text)set(selection.text,selection.start);
      const catalog=R.catalog({...d,projectIds:d.meanings.map(x=>x.id)},R.empty());
      const proposals=catalog.recognize(line.en),existing=d.examples.filter(e=>e.source && A.sourceId(e.source)===line.id);
      const suggestions=bar(...proposals.map(({row,en,start})=>button(en+' · '+R.primary(row.m).ru,()=>set(en,start,row.m.id),'au-chip')));
      const more=ref.recognize(line.en).filter(x=>!get(d.meanings,x.row.m.id));
      modal('Разметка словаря',small(line.title+' · '+line.id),field('Выделите английский фрагмент',english),field('Русский перевод',ru),
        details('Привязки · '+existing.length,true,...existing.map(e=>bar(button(e.en+' · '+(e.occurrence||1)+' · '+meaningName(get(d.meanings,e.meaningId)),()=>{
          dialog.close();switchTo('dictionary');choose(e.meaningId);
        }),button('Убрать разметку',()=>{mutate(()=>d.examples.splice(d.examples.indexOf(e),1),get(d.meanings,e.meaningId).entryId);annotation(line);})))) ,
        details('Из проекта',true,suggestions),details('Справочник en-US',false,...more.map(({row})=>button(meaningNameFromRef(row),()=>createEntry(row.entry.en)))),
        bar(match,ordinal,count),bar(translation,rusNumber,button('Без отдельного перевода',()=>translation.value='')),
        field('Значение',meanings),forms,bar(primary('Подтвердить привязку',()=>{
          const e={id:uid('example'),source:copy(line.source),meaningId:meanings.value,en:match.value,occurrence:Number(ordinal.value)};
          if(form.value)e.formId=form.value;
          if(translation.value){e.ru=translation.value;e.ruOccurrence=Number(rusNumber.value);}
          if(!D.highlights(line,e))throw Error('Проверьте точный фрагмент и вхождение');
          if(existing.some(x=>x.meaningId===e.meaningId && x.en===e.en && (x.occurrence||1)===e.occurrence))throw Error('Эта привязка уже существует');
          mutate(()=>d.examples.push(e),get(d.meanings,e.meaningId).entryId);annotation(line,e.meaningId);
        }),button('Открыть карточку',()=>{dialog.close();switchTo('dictionary');choose(meanings.value);}),
        button('Создать запись',()=>createEntry(match.value)),button('Вернуться к реплике',()=>goLine(line.source))));
      function meaningNameFromRef(row){return row.entry.en+' · '+R.primary(row.m).ru;}
    }
    function markup(source,english){
      state.town=bridge.project();pendingSource=source;
      const line=A.sources(state.town).find(l=>l.id===A.sourceId(source));
      if(line)annotation(line,null,{text:english.value.slice(english.selectionStart,english.selectionEnd),start:english.selectionStart});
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
      const {next,report,accepted}=A.apply(state,pack,choices);
      const issuesNext=A.inspect(next);
      const before=new Set(issues.map(x=>x.id));
      const newIssues=issuesNext.filter(x=>!before.has(x.id));
      const problems=newIssues.map(i=>text(levels[i.level]+' · '+i.message));
      modal('Подтверждение импорта',text('Принять в рабочую редакцию · '+accepted+' из '+report.length),
        ...report.map(x=>small(labels[x.decision]+' · '+A.target(x.c))),...problems,
        primary(newIssues.some(i=>i.level==='critical')?'Принять в черновик':'Подтвердить импорт',()=>{
          const p=pack.p;
        const history={id:p.id,title:p.title,author:p.author,at:when(),manifest:copy(p),changes:report.map(({c,status,current,decision})=>({
            type:c.type,key:c.key,field:c.field,status,decision,entryId:A.owner(next,c),current,proposed:c.value})),issues:copy(issuesNext)};
          next.history.unshift(history);
          snapshot();applyState(next);touch();
          for(const row of history.changes)if(row.entryId && ['accept','replace'].includes(row.decision))
            state.edits[row.entryId]={source:p.id,at:history.at};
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
              for(const image of [existing?.data,assets.get(existing?.path??c.value?.path)?.data])if(image){
                const pic=el('img','au-image');pic.src=image;pic.alt='Изображение пакета';item.append(pic);
              }
            }
          }
          body.append(item);
        }
      }
      draw();
    }
    function openEntry(id,meaningId){
      const m=get(state.dictionary.meanings,meaningId)??state.dictionary.meanings.find(m=>m.entryId===id);
      if(m){switchTo('dictionary');choose(m.id,true);}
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
        (!issueFilter.type || i.type===issueFilter.type) &&
        (!issueFilter.pack || state.edits[i.entryId]?.source===issueFilter.pack ||
          state.history.some(h=>h.id===issueFilter.pack && h.issues.some(x=>x.id===i.id) &&
            h.changes.some(x=>x.type===i.type && x.key===i.key))) &&
        (!issueFilter.story || i.source && String(lines.get(A.sourceId(i.source))?.group)===issueFilter.story ||
          state.dictionary.examples.some(e=>e.source && String(lines.get(A.sourceId(e.source))?.group)===issueFilter.story &&
          get(state.dictionary.meanings,e.meaningId)?.entryId===i.entryId)) &&
        (!issueFilter.level || issueFilter.level===i.level) && (!status || A.issueState(state,i)===status));
      const body=el('div','au-page'),side=el('div','au-side',title('Проблемы'),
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
            if(i.source)return goLine(i.source);
            if(!i.entryId)return switchTo(['photo','background'].includes(i.type)?'import':'project');
            openEntry(i.entryId,i.meaningId);
            const field=root.querySelector('.au-card [data-field="'+CSS.escape(i.field)+'"]');
            const section=field?.closest('details') || [...root.querySelectorAll('.au-card details')].find(x=>x.firstChild.textContent.startsWith(i.type==='training'?'Упражнения':'Примеры'));
            if(section){section.open=true;section.scrollIntoView();field?.focus();}
          }),button('Решение',()=>decision([i])),small(state.decisions[i.id]?.comment||''))));
      }
    }

    function preview(){return A.learning(state,data.exercises,'draft-'+bridge.token+'-'+serial);}
    function test(){dialog.close();switchTo('project');bridge.test();}
    function updateIndex(){
      issues=A.inspect(state);prepareViews();redraw?.();status();
    }
    function layoutChoices(){
      const left=input(settings.left||210,'Разделы'),middle=input(settings.middle||395,'Список');
      left.type=middle.type='range';left.min=160;left.max=320;middle.min=300;middle.max=680;
      modal('Рабочее пространство',field('Ширина разделов',left),field('Ширина списка',middle),
        bar(primary('Применить',()=>{settings.left=+left.value;settings.middle=+middle.value;options();dialog.close();render();}),
          button('Вернуть расположение',()=>{Object.assign(settings,{left:210,middle:395,wide:'',fold:false});options();dialog.close();render();})));
    }
    function switchTo(dest){
      if(mode==='project')previousScroll=window.scrollY;
      if(dest==='import' && !townStandalone && mode!=='import' && !pack)discover().catch(e=>notice(e.message,true));
      const hash=dest==='project'?'':'#'+dest;
      if(location.hash!==hash && location.protocol!=='file:')history.replaceState(null,'',location.pathname+location.search+hash);
      mode=dest;if(!dialog.open)window.scrollTo(0,dest==='project'?previousScroll:0);
      render();
    }
    function render(){
      const opened=new Map((root.dataset.current===current?[...root.querySelectorAll('.au-card details')]:[]).map(n=>[n.firstChild.textContent.split(' · ')[0],n.open]));
      state.town=bridge.project();
      issues=A.inspect(state);lines=new Map(A.sources(state.town).map(l=>[l.id,l]));
      const project=mode==='project';
      main.hidden=!project;root.hidden=project;document.body.classList.toggle('au-mode',!project);
      nav.replaceChildren(...Object.entries({project:'Проект',dictionary:'Словарь',import:'Импорт',issues:'Проблемы'}).map(([k,v])=>{
        const node=button(v,()=>switchTo(k),mode===k?'au-on':'');
        node.setAttribute('aria-pressed',mode===k);return node;
      }),message);
      root.replaceChildren();redraw=null;
      if(project){if(managed)status();else message.textContent='';return;}
      status();
      const layout=mode==='dictionary';
      const toggleWide=key=>{settings.wide=settings.wide===key?'':key;settings.focus=key;options();render();};
      root.append(el('div','au-actions',bar(layout && button('Разделы',()=>{settings.fold=!settings.fold;settings.focus='side';options();render();}),
        layout && button('Список',()=>toggleWide('list')),layout && button('Карточка',()=>toggleWide('card')),
        layout && button('Вид панелей',layoutChoices),button('Отменить правку',revert),button('Повторить правку',repeat),
        pendingSource && button('К реплике',()=>goLine(pendingSource))),
        bar(button('Копии',copies),button('Проверить редакцию',publication,'primary'))));
      if(layout){
        prepareViews();library();root.dataset.current=current;
        for(const node of root.querySelectorAll('.au-card details')){
          const label=node.firstChild.textContent.split(' · ')[0];if(opened.has(label))node.open=opened.get(label);
        }
      }
      if(mode==='import')importPanel();
      if(mode==='issues')issuePanel();
    }
    let redraw;
    try{storage=await cache();}catch{notice('Локальные копии недоступны',true);}
    await refresh();current=settings.current??'ground-cinnamon.sense';
    render();
    function followLink(){
      const dest=location.hash.slice(1)||'project';
      if(['project','dictionary','import','issues'].includes(dest) && dest!==mode)switchTo(dest);
    }
    window.addEventListener('hashchange',followLink);followLink();
    document.addEventListener('keydown',event=>{
      if(mode==='project'||dialog.open)return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();save();}
      if(event.key==='/' && !/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)){event.preventDefault();$('dictionary-search')?.focus();}
      if(event.key==='Escape' && mode==='dictionary'){settings.wide='';settings.focus='list';render();$('dictionary-search')?.focus();}
    });
    window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
    window.addEventListener('pagehide',backup);
    if(await storage?.(recovery))notice('Есть локальные изменения. Сравните их в разделе «Копии».');
    return {markup,save,refresh,preview,manages:()=>managed || mode!=='project',
      projectChanged(){state.town=bridge.project();if(managed)touch();}};
  }
  return {mount};
})();
