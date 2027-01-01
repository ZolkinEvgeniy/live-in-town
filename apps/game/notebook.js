// Окно личного словаря. В городе доступ ограничен показанной строкой и её карточками.
// Все чтения и отметки идут через учебный профиль, без доступа к сюжетным командам.
const TownNotebook=(()=>{
  'use strict';
  const kinds={word:'Слово',phrase:'Словосочетание',pattern:'Выражение'};
  const roles={noun:'Существительное',verb:'Глагол',adjective:'Прилагательное',numeral:'Числительное',
    pronoun:'Местоимение',adverb:'Наречие',preposition:'Предлог',particle:'Частица',conjunction:'Союз',
    determiner:'Определитель',interjection:'Междометие',clause:'Конструкция',phrase:'Фраза'};
  const features={base:'Основная форма',mass:'Неисчисляемое',singular:'Ед. число',plural:'Мн. число',
    infinitive:'Инфинитив',third:'3-е лицо',first:'1-е лицо',present:'Настоящее время',past:'Прошедшее время',
    presentParticiple:'Причастие настоящего времени',pastParticiple:'Причастие прошедшего времени',
    comparative:'Сравнительная степень',superlative:'Превосходная степень',nonGradable:'Без степеней сравнения',
    countable:'Исчисляемое',uncountable:'Неисчисляемое',cardinal:'Количественное',contraction:'Сокращение',
    phrasalVerb:'Фразовый глагол',modal:'Модальный',nonThirdExceptI:'you, we, they',firstOrThird:'I, he, she, it',
    pluralOrSecond:'you, we, they',object:'Объектная форма',beforeVowelSound:'Перед гласным звуком',pronounObject:'С дополнением'};
  const statuses={studying:'Изучаю',known:'Знаю',seen:'Без отметки'};
  const sorts={en:'Английский · A–Z','en-desc':'Английский · Z–A',ru:'Перевод · А–Я','ru-desc':'Перевод · Я–А',
    recent:'Сначала новые',oldest:'Сначала ранние'};
  const pageSize=24;

  function create({dialog,el,button,icon,silence,speech,sound,learning,storyName,speaker,train}){
    let db,view,stack=[],generation=0,steps=[];
    const current=()=>stack.at(-1);
    const node=(name,cls,...children)=>{
      const part=el(name,cls);
      part.append(...children);
      return part;
    };
    const close=()=>{silence();dialog.close();};
    function back(){
      if(stack.length<2)return close();
      stack.pop();draw();
    }
    function push(page){
      silence();
      if(current())current().scroll=dialog.querySelector('.book-page').scrollTop;
      stack.push(page);draw();
    }
    dialog.oncancel=event=>{event.preventDefault();back();};
    dialog.onclose=()=>{
      if(dialog.open)return;
      generation++;stack=[];steps=[];view=db=null;dialog.replaceChildren();silence();
    };
    function frame(title){
      const heading=el('h2','',title);heading.id='book-heading';heading.tabIndex=-1;
      const header=node('header','book-top');
      if(stack.length>1){
        const prev=button('',back,'book-back');
        prev.append(icon('arrow-left'));prev.setAttribute('aria-label','Назад');
        header.append(prev);
      }else header.append(icon('open-book'));
      const quit=button('×',close,'book-close');
      quit.setAttribute('aria-label','Закрыть словарь');
      header.append(heading,quit);
      const body=el('div','book-page');
      dialog.replaceChildren(header,body);
      return body;
    }
    async function open(page){
      const token=++generation;
      silence();stack=[page];steps=[];
      const body=frame(page.title);
      body.append(el('p','muted','Открываем словарь…'));
      dialog.showModal();
      try{
        const profile=await learning();
        const [index,groups]=await Promise.all([profile.dictionary(),page.source?[]:profile.conversations()]);
        if(!dialog.open || token!==generation)return;
        db=profile;view=index;steps=groups.flatMap(g=>g.steps);draw();
      }catch{
        if(token===generation)body.replaceChildren(el('p','','Не удалось открыть словарь. Попробуйте ещё раз.'));
      }
    }
    function draw(){
      const page=current(),body=frame(page.title);
      if(page.source)sourceList(body,page);
      else if(page.id)card(body,page);
      else if(page.category)categories(body,page);
      else browse(body,page);
      dialog.querySelector('h2').focus({preventScroll:true});
      body.scrollTop=page.scroll||0;
    }
    function play(text,say){
      const control=button('',()=>speech(say||text),'book-sound');
      control.append(icon('speaker'));control.disabled=!sound();
      control.setAttribute('aria-label','Послушать: '+text);
      return control;
    }
    function marks(item,exampleId){
      const row=node('div','book-marks');
      row.setAttribute('role','group');row.setAttribute('aria-label','Отметки · '+item.en);
      for(const status of ['studying','known']){
        const mark=button(statuses[status],async()=>{
          const token=generation,profile=db;
          for(const b of row.children)b.disabled=true;
          try{
            await profile.toggleMark(item.id,status,exampleId);
            const next=await profile.dictionary();
            if(token!==generation || !dialog.open)return;
            view=next;
            const page=current();
            page.scroll=dialog.querySelector('.book-page').scrollTop;
            // После смены статуса запись может покинуть текущую подборку.
            const focused=document.activeElement===mark;
            draw();
            if(focused)Array.from(dialog.querySelectorAll('.book-marks button')).find(b=>
              b.dataset.meaning===item.id && b.dataset.status===status)?.focus({preventScroll:true});
          }catch{
            if(row.isConnected)row.after(el('small','book-error','Не удалось сохранить отметку.'));
          }finally{for(const b of row.children)b.disabled=false;}
        });
        mark.dataset.status=status;mark.dataset.meaning=item.id;
        mark.setAttribute('aria-pressed',String(item.status===status));
        row.append(mark);
      }
      return row;
    }
    function showCard(item,exampleId,formId){
      push({title:'Карточка',id:item.id,exampleId,formId});
    }
    function wordRow(item,source){
      const hit=item.highlights?.[0],exampleId=hit?.id??item.exampleId;
      const formId=item.formIds?.[0];
      const info=view.preview(item.id,exampleId,formId);
      const entry=button('',()=>showCard(item,exampleId,formId),'book-word');
      const en=el('strong','',item.en);en.lang='en';
      entry.append(en,el('span','',item.ru));
      const form=source && hit?source.en.slice(hit.en.start,hit.en.end):info.form;
      const context=hit?.ru && source.ru.slice(hit.ru.start,hit.ru.end);
      const extras=[];
      if(form && TownDictionary.norm(form)!==TownDictionary.norm(item.en))extras.push(form);
      if(context && TownDictionary.norm(context)!==TownDictionary.norm(item.ru))extras.push(context);
      if(extras.length)entry.append(el('small','book-form',extras.join(' · ')));
      const row=node('article','book-entry',entry,play(item.en,info.voice?.say),marks(item,info.exampleId));
      row.setAttribute('aria-label',item.en+' · '+item.ru);
      return row;
    }
    function sourceList(body,page){
      const items=view.forSource(LearningCatalog.sourceId(page.source));
      body.append(el('p','book-quote',page.phrase.en));
      const list=node('div','book-list');
      for(const item of items)list.append(wordRow(item,page.phrase));
      if(!items.length)list.append(el('p','muted','В этой реплике пока нет доступных слов.'));
      body.append(list,button('Вернуться к реплике',close,'book-return'));
    }
    const groupLabels={stories:'По историям',topics:'По темам',roles:'По частям речи'};
    function shelf(body){
      const s=view.sections(),grid=node('div','book-grid');
      const groups=[
        ['Все слова',s.words,{kind:'word'}],['Словосочетания и выражения',s.expressions,{expressions:true}],
        ['Изучаю',s.studying,{status:'studying'}],['Знаю',s.known,{status:'known'}],
        ['Недавно встреченные',s.recent,{sort:'recent'}],
        ...Object.entries(groupLabels).map(([title,label])=>[label,s[title].length,null,title])
      ];
      for(const [title,count,filters,category] of groups){
        const tile=button('',()=>push({title,filters,category}),'book-tile');
        tile.append(el('span','',title),el('b','',String(count)));grid.append(tile);
      }
      if(!s.recent)body.append(el('p','book-note','Слова и выражения появятся здесь после первых разговоров. Нажмите на значок книги рядом с репликой, чтобы выбрать, что изучать.'));
      body.append(grid);
      const action=button('Начать тренировку',()=>{close();train();},'primary book-start');
      const hint=steps.length?'Разговор с пропущенной ролью · на компьютере':'Для первой репетиции откройте разговор с учебными репликами в городе.';
      action.disabled=!steps.length;
      body.append(action,el('p','book-small',hint));
    }
    function categories(body,{category}){
      const s=view.sections(),list=node('div','book-index');
      function add(title,filters,depth=0){
        const row=button('',()=>push({title,filters}),'book-tile');
        if(depth)row.style.paddingLeft=(12+depth*16)+'px';
        row.append(el('span','',title),el('b','',String(view.search('',filters).length)));list.append(row);
      }
      if(category==='stories')for(const id of s.stories)add(storyName(id),{storyId:id});
      if(category==='roles')for(const id of s.roles)add(roles[id]??id,{role:id});
      if(category==='topics'){
        function branch(parent,depth){
          for(const topic of s.topics.filter(t=>t.parentId===parent)){
            add(topic.name,{topicId:topic.id},depth);branch(topic.id,depth+1);
          }
        }
        branch(undefined,0);
      }
      if(!list.children.length)list.append(el('p','muted','Раздел пополнится после встреч в городе.'));
      body.append(list);
    }

    function filters(page,refresh){
      const base=page.filters??{},options=page.options;
      const panel=node('details','book-filters',el('summary','','Фильтры и сортировка'));
      panel.open=Boolean(page.expanded);
      panel.ontoggle=()=>{page.expanded=panel.open;};
      const fields=node('div','book-fields');
      function field(key,title,values,initial='',multi=false){
        const select=el('select');
        if(!initial)select.append(new Option('Все',''));
        for(const [id,label] of Object.entries(values))select.append(new Option(label,id));
        select.value=options[key]??initial;
        select.onchange=()=>{
          if(select.value)options[key]=multi?[select.value]:select.value;
          else delete options[key];
          page.limit=pageSize;
          refresh();
        };
        fields.append(node('label','',title,select));
      }
      if(!base.status)field('status','Статус',statuses);
      if(!base.kind)field('kind','Тип записи',base.expressions?{phrase:kinds.phrase,pattern:kinds.pattern}:kinds);
      if(!base.role)field('role','Часть речи',Object.fromEntries(view.sections().roles.map(id=>[id,roles[id]??id])));
      else{
        const facets=view.facets(base.role);
        for(const [key,title] of [['grammar','Грамматика'],['features','Форма']]){
          if(facets[key].length)field(key,title,Object.fromEntries(facets[key].map(id=>[id,features[id]??id])),'',true);
        }
      }
      const studying=base.status==='studying';
      field('sort','Сортировка',studying?{added:'Недавно добавленные',...sorts}:sorts,base.sort??(studying?'added':'en'));
      panel.append(fields);
      return panel;
    }
    function browse(body,page){
      page.options??={};
      const input=el('input','book-search');
      input.type='search';input.autocomplete='off';input.placeholder='Слово, выражение или перевод';
      input.setAttribute('aria-label','Поиск в словаре');input.value=page.query??'';
      const results=el('div','book-results');
      body.append(input,results);
      function update(){
        const items=view.search(input.value,{...page.filters,...page.options}).flatMap(g=>g.meanings);
        const count=el('p','book-small',items.length?'Найдено значений · '+items.length:'Здесь пока нет совпадений.');
        count.setAttribute('role','status');
        const list=el('div','book-list');
        results.replaceChildren(count,list);
        const more=button('Показать ещё',()=>append(page.limit+pageSize),'book-return');
        function append(limit){
          page.limit=limit;
          for(const item of items.slice(list.childElementCount,limit))list.append(wordRow(item));
          if(items.length>limit)results.append(more);
          else more.remove();
        }
        append(page.limit??pageSize);
      }
      function search(){
        if(page.home && !input.value.trim()){
          results.replaceChildren();page.options={};page.expanded=false;
          body.querySelector('.book-filters')?.remove();
          shelf(results);
        }else{
          if(!body.querySelector('.book-filters'))results.before(filters(page,update));
          update();
        }
      }
      input.oninput=()=>{page.query=input.value;page.limit=pageSize;search();};
      search();
    }
    function annotated(example,lang){
      const text=example[lang],line=el('p');
      line.lang=lang;
      let start=0;
      const ranges=example.highlights.map(h=>h[lang]).filter(Boolean).sort((a,b)=>a.start-b.start);
      for(const range of ranges){
        if(range.start<start)continue;
        line.append(text.slice(start,range.start),el('mark','',text.slice(range.start,range.end)));
        start=range.end;
      }
      line.append(text.slice(start));
      return line;
    }
    function exampleRow(example){
      const by=[speaker(example.speaker),example.storyId?storyName(example.storyId):example.title].filter(Boolean).join(' · ');
      const row=node('div','book-example',play(example.en,example.say));
      if(by)row.append(el('small','',by));
      row.append(annotated(example,'en'));
      if(example.ru)row.append(annotated(example,'ru'));
      return row;
    }
    function card(body,page){
      const item=view.card(page.id,page.exampleId);
      const form=item.forms.find(f=>f.id===page.formId);
      const voice=form?.voice??item.voice;
      const head=node('div','book-head',play(item.en,voice?.say),el('h3','',item.en));
      head.querySelector('h3').lang='en';
      if(voice?.ipa)head.append(el('span','book-ipa',voice.ipa));
      const info=[kinds[item.kind],roles[item.role],...item.grammar.map(id=>features[id]??id)];
      head.append(el('p','book-small',info.filter(Boolean).join(' · ')),
        el('p','book-translation',item.translations.map(t=>t.ru).join(', ')),marks(item,item.exampleId));
      if(item.spellings.length)head.append(el('p','book-small','Также пишут · '+item.spellings.join(', ')));
      if(item.note)head.append(el('p','book-note',item.note));
      body.append(head);
      function linked(title,items){
        if(!items.length)return;
        const links=el('div','book-links');
        for(const other of items)links.append(button(other.en+' · '+other.ru,()=>showCard(other)));
        body.append(el('h4','',title),links);
      }
      linked('Другие значения',item.meanings.filter(m=>m.id!==item.id));
      const matches=h=>form?h.formId===form.id:h.id===item.exampleId;
      const examples=item.examples.filter(e=>e.highlights.some(matches));
      const rest=item.examples.filter(e=>!examples.includes(e));
      body.append(el('h4','','Пример'+(form?' · '+form.en:'')));
      if(examples.length)body.append(exampleRow(examples[0]));
      else body.append(el('p','book-small','Пример этой формы пока не встретился.'));
      const others=[...examples.slice(1),...rest];
      if(others.length){
        const more=node('details','book-more',el('summary','','Другие примеры · '+others.length));
        more.open=Boolean(page.more);
        more.ontoggle=()=>{page.more=more.open;};
        for(const e of others)more.append(exampleRow(e));
        body.append(more);
      }
      const step=[...examples,...rest].map(e=>steps.find(s=>e.id===s.id || e.id===s.cue.id)).find(Boolean);
      if(step)body.append(button('Тренироваться',()=>{close();train(step.id);},'book-start primary'),
        el('p','book-small',step.cue.title+' · Разговор с пропущенной ролью'));
      if(item.forms.length){
        body.append(el('h4','','Формы'));
        for(const f of item.forms){
          const choose=button('',()=>{
            page.formId=form===f?undefined:f.id;
            page.scroll=0;draw();
          },'book-word');
          choose.setAttribute('aria-pressed',String(form===f || (!form && f.current)));
          choose.append(el('strong','',f.en),el('span','',f.features.map(id=>features[id]??id).join(' · ')));
          if(f.voice?.ipa)choose.append(el('small','book-ipa',f.voice.ipa));
          body.append(node('div','book-variant',choose,play(f.en,f.voice?.say)));
        }
      }
      linked('Слова в составе',item.parts);
      linked('В выражениях',item.expressions);
      linked('Близкие по смыслу',item.synonyms);
      if(item.topics.length)body.append(el('h4','','Темы'),el('p','book-small',item.topics.map(t=>t.name).join(' · ')));
    }
    return {
      home:()=>open({title:'Мой словарь',home:true}),
      line:(source,phrase)=>open({title:'Слова реплики',source,phrase}),
      back
    };
  }
  return {create};
})();
