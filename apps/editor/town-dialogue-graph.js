const TownDialogueGraph = (() => {
  'use strict';
  const svgNS='http://www.w3.org/2000/svg';
  const conditionTypes={quest:'quests',sms:'sms',flag:'flags',scene:'scenes'};
  const exitKey='end', startKey='start';
  const nodeKey=id=>'node-'+id, answerKey=id=>'answer-'+id;
  function element(tag,className,text){
    const item=document.createElement(tag);
    if(className)item.className=className;
    if(text!==undefined)item.textContent=text;
    return item;
  }
  function button(text,click,className){
    const item=element('button',className,text);
    item.type='button';item.onclick=click;
    return item;
  }
  function build(owner,project,commands,stages,type){
    const dialogue=owner.dialog, vertices=new Map();
    const add=(key,data)=>vertices.set(key,{key,out:[],...data});
    function cardName(collection,id){
      const card=TownModel.byId(project[collection],id);
      return card?card.name+' · #'+id:'#'+id;
    }
    function condition(value){
      if(!value)return '';
      if(value.result)return TownModel.byId(TownModel.storyResults(project),value.result)?.name??'Результат №'+value.result;
      const items=value.all??value.any;
      if(items){
        if(!items.length)return value.all?'':'Никогда';
        const descriptions=items.map(item=>condition(item)||'Всегда');
        return descriptions.length===1?descriptions[0]:'('+descriptions.join(value.all?' И ':' ИЛИ ')+')';
      }
      const kind=Object.keys(conditionTypes).find(key=>key in value);
      if(!kind)return '';
      const name=cardName(conditionTypes[kind],value[kind]);
      return value.stage?name+' · '+(stages[value.stage]||value.stage):name;
    }
    const deferred=type==='sms'||dialogue.onExit==='restart';
    const pause=condition(owner.pause);
    const ownerConditions=[
      ['Условие доставки или начала',condition(owner.when)],
      ['Доступность диалога',condition(TownModel.dialogCondition(owner))],
      ['Условие паузы',pause==='Никогда'?'':pause]
    ].filter(([,text])=>text);
    add(startKey,{kind:'start',label:'Начало',text:'Начало диалога',facts:ownerConditions});
    add(exitKey,{kind:'end',label:'Конец',text:'Конец диалога'});
    const nodeIds=new Set(dialogue.nodes.map(node=>node.id));
    function target(id){
      if(!id)return exitKey;
      const key=nodeKey(id);
      if(!nodeIds.has(id)&&!vertices.has(key))add(key,{kind:'missing',label:'Ошибка перехода',text:'Реплика #'+id+' отсутствует'});
      return key;
    }
    function advance(from,id,items,source){
      const destination=target(id);
      if(!items.length){vertices.get(from).out.push(destination);return;}
      const key='actions-'+from;
      const actions=items.map(command=>{
        const collection=TownModel.targetType[command.type];
        return {collection,id:command.target,command:command.id,text:commands[command.type]+' · '+cardName(collection,command.target)};
      });
      add(key,{kind:'action',label:deferred?'При завершении диалога':'Действие',text:actions.map(action=>action.text).join('\n'),actions,source});
      vertices.get(from).out.push(key);
      vertices.get(key).out.push(destination);
    }
    const alternate=dialogue.alternateStart;
    if(alternate){
      add('regular-start',{kind:'entry',label:'Вход',text:'Обычное начало',note:'Если условие другого начала не выполнено'});
      add('alternate-start',{kind:'entry',label:'Вход',text:'Начало по условию',note:condition(alternate.when)||'Всегда'});
      vertices.get(startKey).out.push('regular-start','alternate-start');
      vertices.get('regular-start').out.push(target(dialogue.start));
      vertices.get('alternate-start').out.push(target(alternate.node));
    }else vertices.get(startKey).out.push(target(dialogue.start));
    for(const node of dialogue.nodes){
      const key=nodeKey(node.id), speaker=TownModel.byId(project.people,node.speaker)?.name||project.hero;
      add(key,{kind:'node',id:node.id,label:speaker+' · #'+node.id,phrase:node.phrase,source:key});
      if(!node.answers.length)advance(key,node.to,node.commands,key);
      for(const answer of node.answers){
        const answerId=answerKey(answer.id);
        add(answerId,{kind:'answer',id:answer.id,label:'Ответ · #'+answer.id,phrase:answer.phrase,source:answerId,
          note:condition(answer.when),fallback:answer.fallback});
        vertices.get(key).out.push(answerId);
        advance(answerId,answer.to,[...node.commands,...answer.commands],answerId);
      }
    }
    return vertices;
  }
  function reachable(vertices,initial,folded,returns){
    const seen=new Set(), pending=[...initial];
    for(const key of pending){
      if(seen.has(key))continue;
      seen.add(key);
      if(folded.has(key))continue;
      for(const next of vertices.get(key).out){
        if(!returns.get(key)?.has(next))pending.push(next);
      }
    }
    return seen;
  }
  function orderGraph(vertices){
    const visits=new Map(), order=[], returns=new Map();
    const stack=[{key:startKey,index:0}];
    visits.set(startKey,'open');
    while(stack.length){
      const entry=stack.at(-1), {key}=entry, out=vertices.get(key).out;
      if(entry.index===out.length){
        visits.set(key,'closed');order.push(key);stack.pop();continue;
      }
      const next=out[out.length-1-entry.index++];
      if(visits.get(next)==='open'){
        if(!returns.has(key))returns.set(key,new Set());
        returns.get(key).add(next);
      }else if(!visits.has(next)){
        visits.set(next,'open');stack.push({key:next,index:0});
      }
    }
    return {order:order.reverse(),returns,connected:new Set(visits.keys())};
  }
  function mount(root,{project,owner,type,state,commands,stages,openDialogueEntry,openCard}){
    const vertices=build(owner,project,commands,stages,type);
    const {order,returns,connected}=orderGraph(vertices);
    const folded=state.folded??=new Set();
    const search=element('input','dialogue-search');
    search.type='search';search.placeholder='Текст или #ID';search.setAttribute('aria-label','Поиск по графу');
    const results=element('div','dialogue-results');
    const info=element('section','dialogue-inspector');
    info.setAttribute('aria-label','Детали выбранного узла');
    const content=element('div','dialogue-graph-content');
    const canvas=element('div','dialogue-canvas');
    const scroll=element('div','dialogue-viewport');
    scroll.append(canvas);
    const lines=document.createElementNS(svgNS,'svg');
    lines.setAttribute('aria-hidden','true');lines.classList.add('dialogue-lines');
    const detached=element('details','slab dialogue-detached');
    const detachedRows=element('div','dialogue-detached-rows');
    const unreachable=[...vertices.values()].filter(v=>!connected.has(v.key)&&v.kind==='node');
    detached.append(element('summary','','Без пути от начала ('+unreachable.length+')'),detachedRows);
    const flow=element('div','dialogue-flow');
    flow.append(scroll);
    if(unreachable.length)flow.append(detached);
    content.append(info,flow);
    root.append(element('h2','',owner.name),search,results,content);
    const cards=new Map();
    const title=v=>v.text||v.phrase?.en||v.phrase?.ru||'Без текста';
    const canFold=v=>connected.has(v.key)&&v.out.length&&(v.kind==='node'||v.kind==='answer');
    let visible, routes=new Set();
    function inspect(vertex){
      const {key,phrase,note,fallback,facts,actions,source,out}=vertex;
      info.replaceChildren(element('h3','',vertex.label));
      if(!actions){
        info.append(element('p','',title(vertex)));
        if(phrase?.en&&phrase.ru)info.append(element('p','muted',phrase.ru));
        if(phrase?.hint)info.append(element('p','muted','Подсказка · '+phrase.hint));
      }
      if(note)info.append(element('p','muted',(vertex.kind==='answer'?'Условие · ':'')+note));
      if(fallback)info.append(element('p','muted','Запасной ответ доступен, если нет доступных обычных ответов.'));
      for(const [label,text] of facts||[])info.append(element('p','muted',label+' · '+text));
      if(actions){
        const list=element('ol','dialogue-action-list');
        for(const action of actions){
          const item=element('li');
          item.append(button(action.text,()=>openCard(action.collection,action.id)));
          list.append(item);
        }
        info.append(list);
      }
      if(source)info.append(button('Открыть в карточке',()=>openDialogueEntry(source)));
      const links=out.filter(next=>returns.get(key)?.has(next)||!connected.has(key));
      for(const next of links){
        const target=vertices.get(next);
        const prefix=returns.get(key)?.has(next)?'Возврат · ':'Далее · ';
        info.append(button(prefix+target.label,()=>reveal(next)));
      }
    }
    function select(key){
      state.selected=key;
      const ancestors=new Set([key]);
      for(const from of [...order].reverse()){
        if(!visible.has(from)||folded.has(from))continue;
        if(vertices.get(from).out.some(to=>ancestors.has(to)&&!returns.get(from)?.has(to)))ancestors.add(from);
      }
      routes=new Set([...ancestors,...reachable(vertices,[key],folded,returns)]);
      for(const [id,card] of cards){
        card.firstElementChild.setAttribute('aria-pressed',String(id===key));
        card.classList.toggle('on-route',routes.has(id));
      }
      inspect(vertices.get(key));drawLines();
    }
    function reveal(key){
      if(connected.has(key)&&!visible.has(key)){
        const parents=new Map([[startKey,null]]);
        const queue=[startKey];
        for(const from of queue){
          if(from===key)break;
          for(const to of vertices.get(from).out){
            if(!parents.has(to)&&!returns.get(from)?.has(to)){parents.set(to,from);queue.push(to);}
          }
        }
        for(let parent=parents.get(key);parent;parent=parents.get(parent))folded.delete(parent);
        layout();
      }
      if(!connected.has(key))detached.open=true;
      select(key);
      const target=cards.get(key)?.firstElementChild;
      if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center',inline:'center'});}
    }
    function drawLines(){
      const bounds=canvas.getBoundingClientRect();
      if(!bounds.width)return;
      const normal=[],highlight=[];
      for(const [from,card] of cards){
        if(!visible.has(from)||folded.has(from))continue;
        const a=card.getBoundingClientRect(),x=a.left+a.width/2-bounds.left,y=a.bottom-bounds.top;
        for(const to of vertices.get(from).out){
          if(!visible.has(to))continue;
          const b=cards.get(to).getBoundingClientRect(),tx=b.left+b.width/2-bounds.left,ty=b.top-bounds.top-1;
          const back=returns.get(from)?.has(to), middle=(y+ty)/2;
          const skipsRow=card.parentElement.nextElementSibling!==cards.get(to).parentElement;
          const gutter=back||x<bounds.width/2?8:bounds.width-8;
          const connection=back||skipsRow
            ?`M${x} ${y} v10 H${gutter} V${ty-10} H${tx} V${ty}`
            :`M${x} ${y} V${middle} H${tx} V${ty}`;
          const path=document.createElementNS(svgNS,'path');
          path.setAttribute('d',connection+` m-4 -5 l4 5 4 -5`);
          if(back)path.classList.add('return');
          const active=routes.has(from)&&routes.has(to);
          if(active)path.classList.add('on-route');
          (active?highlight:normal).push(path);
        }
      }
      lines.replaceChildren(...normal,...highlight);
    }
    function drawCard(key,row){
      const vertex=vertices.get(key), card=element('div','dialogue-vertex '+vertex.kind);
      const main=button('',()=>select(key),'dialogue-vertex-main');
      main.setAttribute('aria-pressed','false');
      main.append(element('small','',vertex.label),element('span','dialogue-vertex-text',title(vertex)));
      if(vertex.note)main.append(element('small','dialogue-vertex-note',vertex.note));
      if(vertex.fallback)main.append(element('small','','Запасной ответ'));
      card.append(main);
      if(canFold(vertex)){
        const isFolded=folded.has(key);
        const toggle=button(isFolded?'Развернуть':'Свернуть',()=>{
          if(isFolded)folded.delete(key);else folded.add(key);
          layout();
          cards.get(key).lastElementChild.focus({preventScroll:true});
        },'dialogue-fold');
        toggle.setAttribute('aria-label',(isFolded?'Развернуть ветку':'Свернуть ветку')+' · '+vertex.label);
        toggle.setAttribute('aria-expanded',String(!isFolded));
        card.append(toggle);
      }
      cards.set(key,card);row.append(card);
    }
    function layout(){
      visible=reachable(vertices,[startKey],folded,returns);
      const depths=new Map([[startKey,0]]), rows=[];
      for(const key of order){
        if(!visible.has(key))continue;
        const depth=depths.get(key);
        (rows[depth]??=[]).push(key);
        if(folded.has(key))continue;
        for(const next of vertices.get(key).out){
          if(!returns.get(key)?.has(next))depths.set(next,Math.max(depth+1,depths.get(next)??0));
        }
      }
      cards.clear();canvas.replaceChildren(lines);detachedRows.replaceChildren();
      for(const keys of rows){
        const row=element('div','dialogue-level');canvas.append(row);
        for(const key of keys)drawCard(key,row);
      }
      if(unreachable.length)for(const key of vertices.keys()){
        if(!connected.has(key))drawCard(key,detachedRows);
      }
      if(state.selected&&cards.has(state.selected))select(state.selected);
      else {routes.clear();inspect(vertices.get(startKey));drawLines();}
    }
    search.oninput=()=>{
      results.replaceChildren();
      const query=search.value.trim().toLowerCase();
      if(!query)return;
      const byId=/^#?\d+$/.test(query);
      const matches=[...vertices.values()].filter(v=>byId?v.id===Number(query.replace('#','')):
        [title(v),v.phrase?.ru,v.label,v.note].some(text=>text?.toLowerCase().includes(query)));
      results.append(element('p','muted',matches.length?'Найдено: '+matches.length:'Совпадений нет'));
      for(const vertex of matches){
        const caption=title(vertex).replace(/\s+/g,' ');
        results.append(button(vertex.label+' · '+caption.slice(0,90),()=>{
          search.value='';results.replaceChildren();reveal(vertex.key);
        }));
      }
    };
    search.onkeydown=event=>{
      if(event.key!=='Enter'||event.isComposing)return;
      results.querySelector('button')?.click();
    };
    layout();
    const observer=new ResizeObserver(drawLines);
    observer.observe(canvas);
    return ()=>observer.disconnect();
  }
  return {mount};
})();
