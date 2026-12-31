// Управление отдельным выпуском и общими рисунками в мастерской.
const TownPublishingUI=(()=>{
  'use strict';
  const P=TownPublishing,R=TownRelease,A=AuthorModel,get=TownModel.byId;
  async function upload(p){
    for(const {row,type} of TownResources.custom(p)){
      if(!row.data)continue;
      const mime=type==='photo'?'image/jpeg':'image/png';
      if(!row.data.startsWith('data:'+mime+';base64,'))throw Error('Проверьте файл '+row.id);
      const blob=await (await fetch(row.data)).blob();
      const response=await fetch('../api/resource',{method:'PUT',body:blob,headers:{'Content-Type':mime}});
      if(!response.ok)throw Error(await response.text());
      const ref=await response.json();
      if(row.sha256 && row.sha256!==ref.sha256)throw Error('Изменилось содержимое файла '+row.id);
      Object.assign(row,ref);
      delete row.data;
    }
  }
  function create({el,box,bar,small,text,button,primary,select,field,tick,details,modal,input,guard,
    read,save,edit,test,openStoryCard,publication,phases,differences}){
    const name=(p,id)=>get(p.groups,id)?.name??'Общий мир';
    function status(id){
      const {state,live,server}=read(),p=live.town,exists=get(p.groups,id);
      const mode=R.stops(p).get(id),review=server.saved?.reviews?.[id];
      const scope=P.scope(state,id,live);
      const phase=review && A.same(scope,P.scope(server.saved.state,id,live))?review.phase:
        exists && A.same(scope,P.scope(live,id))?'published':'draft';
      const label=mode?'Отключено · '+(mode==='soft'?'мягко':'полностью'):'Опубликовано';
      const title=exists?label+' · версия '+R.version(p,id):'Нет в игре';
      return {phase,exists,review,label:title+(phase==='published'?'':' · '+phases[phase])};
    }
    function card(root,id){
      const label=small(status(id).label);
      label.dataset.release=id;
      root.append(bar(button('Выпуск истории',()=>open(id)),label));
    }
    function list(){
      const {state,live}=read();
      modal('Выпуск историй',text('В игре остаётся опубликованная версия. Предпросмотр открывает рабочую редакцию со всеми историями.'),
        ...state.town.groups.map(g=>box(bar(button(g.name,()=>open(g.id),'primary'),small(status(g.id).label)))),
        ...live.town.groups.filter(g=>!get(state.town.groups,g.id)).map(g=>box(bar(g.name,small('Удалена в черновике'),
          button('Доступность',()=>control(g.id))))),
        bar(button('Проверить весь проект',publication),button('Ресурсы',resources)));
    }
    function policy(before,after,id,report,value,change,locked=false){
      const choices=(p)=>Object.fromEntries(p.quests.filter(q=>q.group===id && q.mode!=='fact' && q.dialog).map(q=>[q.id,q.name+' №'+q.id]));
      const fields=bar();
      let v={...value};
      function render(){
        const pick=(label,key,items,val)=>{
          const s=select({'':'Выберите…',...items},val,x=>{
            if(key==='kind')v={kind:x};else v[key]=+x;
            change({...v});render();
          },label);
          s.disabled=locked;return field(label,s);
        };
        fields.replaceChildren(pick('Начатое прохождение','kind',{old:'Оставить прежнюю версию',map:'Сопоставить этапы',point:'Назначить точку продолжения'},v.kind));
        if(v.kind==='map')fields.append(pick('Прежний этап','from',choices(before),v.from));
        if(['map','point'].includes(v.kind))fields.append(pick('Продолжить с задания','target',choices(after),v.target));
      }
      render();
      return box(el('strong','',name(after,id)+' · изменён ход истории'),...report.changes.map(s=>text(s)),fields);
    }
    function policies(live,state){
      const panels=[];
      for(const {id} of state.town.groups){
        const report=P.compatibility(live.town,state.town,id);
        if(report.kind==='review')panels.push(policy(live.town,state.town,id,report,state.continuations?.[id],
          v=>{(state.continuations??={})[id]=v;},state.phase==='ready'));
      }
      return panels;
    }
    async function send(req){
      if(await save(false,req))get(read().state.town.groups,req.id)?open(req.id):list();
    }
    function open(id,reset=false){
      const {state,live}=read(),p=live.town,{phase,label,exists,review}=status(id);
      const current=reset?'draft':phase;
      const actions=bar(button('Все истории',list),button('Карточка истории',()=>openStoryCard('groups',id)),
        button('Предпросмотр проекта',test),!townStandalone && exists && button('Доступность',()=>control(id)));
      const reportBox=box();
      modal(name(state.town,id)+' · выпуск',actions,text(label),reportBox);
      const {next,changed,report}=P.merge(live,state,id),part=R.slice(next.town,id);
      const errors=A.inspect(next,live).filter(i=>i.level==='critical');
      const affected=p.groups.filter(g=>g.id!==id && !A.same(P.scope(live,g.id),P.scope(next,g.id)));
      reportBox.append(el('strong','','Состав выпуска'),text('Задания и факты · '+part.quests.length+'   Письма · '+part.mail.length+'   СМС · '+part.sms.length),
        small('Входят объекты истории, связанные примеры, новые места и персонажи, используемые фото и фоны. Другие правки общего мира выпускаются со всем проектом.'),
        ...changed.map(s=>text(s)));
      if(affected.length)reportBox.append(text('Общие изменения затронут и другие истории · '+affected.map(g=>g.name).join(', ')));
      let continuation=review?.continuation;
      const locked=current==='ready'||current==='testing';
      reportBox.append(report.kind==='review'?policy(p,next.town,id,report,continuation,v=>{continuation=v;},locked):
        text(report.kind==='new'?'Первая публикация':'Порядок событий сохранён. Правки применятся и к начатым прохождениям.'));
      const changes=differences(live,next);
      if(changes.length)reportBox.append(details('Сравнить с игрой · '+changes.length,false,...changes));
      const action={draft:'testing',testing:'ready',ready:'publish'}[current];
      if(errors.length)reportBox.append(details('Критические ошибки · '+errors.length,true,...errors.map(i=>text(i.message))));
      if(townStandalone)reportBox.append(small('Для выпуска в исходные файлы откройте мастерскую через npm start.'));
      else if(action){
        const submit=primary({testing:'Передать на тестирование',ready:'Готово к публикации',publish:'Опубликовать историю'}[action],()=>{
          if(report.kind==='review')P.advance(structuredClone(next.town),p,id,continuation);
          return send({id,action,continuation});
        });
        submit.disabled=!!errors.length && action!=='testing';
        reportBox.append(bar(submit,locked && button('Изменить решение',()=>open(id,true))));
      }else reportBox.append(small('Изменений для отдельного выпуска нет.'));
    }
    function control(id){
      const {live:{town:p}}=read(),prior=p.publication?.stops?.[id],deps=P.dependencies(p,id);
      const decisions={},mode=select({soft:'Мягко · разрешить завершение',full:'Полностью · приостановить'},prior?.mode==='full'?'full':'soft',null,'Режим отключения');
      const options=Object.fromEntries(p.quests.filter(q=>q.group!==id).map(q=>[q.id,q.name+' №'+q.id]));
      let restore=true;
      const rows=deps.map(d=>{
        const edit=prior?.edits.find(e=>e.key===d.links[0].key);
        const decision=decisions[d.key]={kind:prior?.together.includes(d.owner)?'together':edit?edit.value?'replace':'remove':'keep',target:edit?.value?.quest};
        const choices={keep:'Сохранить условие',remove:'Временно снять условие',replace:'Заменить условие'};
        if(d.owner)choices.together='Отключить вместе';
        const target=select({'':'Задание или факт…',...options},decision.target,x=>decision.target=+x,'Новое требование · '+d.name);
        target.hidden=decision.kind!=='replace';
        const option=select(choices,decision.kind,x=>{decision.kind=x;target.hidden=x!=='replace';},d.name);
        return box(small((d.path.length>1?'Косвенно · ':'Напрямую · ')+[...d.path,d.owner].map(n=>name(p,n)).join(' → ')),
          text(d.name+' требует «'+d.target+'»'+(d.quest?' · №'+d.quest:'')),
          d.links.length>1 && details('Связанные условия · '+d.links.length,false,...d.links.map(l=>text(l.name))),
          bar(option,target));
      });
      const others=Object.entries(p.publication?.stops??{}).filter(([,s])=>s.together.includes(id));
      modal('Доступность · '+name(p,id),bar(button('Все истории',list),small('Изменяется опубликованная версия. Черновики сохраняются.')),
        ...others.map(([key])=>button('Отключена вместе с «'+name(p,+key)+'»',()=>control(+key))),
        prior && box(prior.mode!=='enabled' && prior.edits.length>0 && tick('Восстановить исходные условия',restore,x=>restore=x),
          primary(prior.mode==='enabled'?'Восстановить условия':'Включить историю',()=>send({id,action:'enable',restore}))),
        field('Новые игроки не смогут начать историю',mode),text('Зависимости · '+rows.length),...rows,
        primary(prior && prior.mode!=='enabled'?'Обновить отключение':'Отключить историю',()=>send({id,action:'disable',mode:mode.value,decisions})));
    }
    function resources(){
      const {state:{town:p}}=read(),rows=P.catalog(p),body=el('div',''),search=input('','Найти по названию, месту или истории');
      const groups=p.groups.map(g=>({...g,...P.shared(p,g.id)}));
      const labels={map:'Карта',scene:'Сцена',person:'Персонаж',device:'Устройство',photo:'Фото',prop:'Предмет',portrait:'Портрет',background:'Фон'};
      const kind=select({'':'Все виды',...labels},'',render,'Вид ресурса');
      function render(){
        body.replaceChildren();
        for(const row of rows){
          if(kind.value && kind.value!==row.type)continue;
          const refs=new Set(row.refs.map(r=>r.where));
          for(const g of groups)if(row.refs.some(r=>r.group===g.id || !r.group && g.scenes.has(r.scene)))refs.add(g.name);
          const title=labels[row.type]+' · '+row.name;
          if(![title,row.id,row.path,row.file,...refs].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))continue;
          const info=box(el('strong','',title),small(row.path || row.file || 'Ожидается файл'),text([...refs].join(' · ') || 'Нет ссылок в проекте'));
          const src=row.file && row.file!=='В рабочей редакции'?TownArt.src(row.file):null;
          if(src){
            const pic=el('img','');pic.alt='';pic.loading='lazy';pic.src=src;info.prepend(pic);
          }
          info.classList.add('au-resource');body.append(info);
        }
        if(!body.childElementCount)body.append(text('Ничего не найдено'));
      }
      search.oninput=render;render();
      const scene=select(Object.fromEntries(p.scenes.map(s=>[s.id,s.name])),p.scenes[0].id,null,'Сцена для фона');
      const file=el('input','');file.type='file';file.accept='image/png';
      file.onchange=guard(async()=>{
        const f=file.files[0],s=get(p.scenes,+scene.value);
        if(!f)return;
        if(f.type!=='image/png' || f.size>32*1024*1024)throw Error('Выберите PNG до 32 МиБ.');
        const image=await createImageBitmap(f);image.close();
        const data=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>fail(reader.error);reader.readAsDataURL(f);});
        s.backdrop={id:s.id,path:f.name,data};edit();resources();
      });
      modal('Ресурсы · '+rows.length,bar(search,kind),details('Заменить общий фон сцены',false,
        text('Фон изменится во всех историях на этой сцене. Сохраните черновик после выбора файла.'),
        field('Сцена',scene),field('Новый фон PNG',file),button('Вернуть встроенный фон',()=>{
          delete get(p.scenes,+scene.value).backdrop;edit();resources();
        })),body);
    }
    function refreshCard(){
      const label=document.querySelector('[data-release]');
      if(label)label.textContent=status(+label.dataset.release).label;
    }
    return {card,list,resources,policies,refreshCard};
  }
  return {create,upload};
})();
