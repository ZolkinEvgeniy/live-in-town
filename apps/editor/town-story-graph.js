const TownStoryGraph = (() => {
  'use strict';
  const svgNS='http://www.w3.org/2000/svg';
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
  function mount(root,{project,stages,openCard,openStoryObject,close,initialGroup,state,graphSources}){
    const analysis=TownStoryOrder.analyze(project,stages);
    const {entries,links}=analysis;
    const groups=project.groups.filter(group=>[...entries.values()].some(entry=>entry.group===group.id));
    const groupsById=new Map(groups.map(group=>[group.id,group]));
    const groupId=entry=>groupsById.has(entry.group)?entry.group:0;
    if([...entries.values()].some(entry=>!groupId(entry)))groups.push({id:0,name:'Без сюжета'});
    const selectedCards=new Map();
    const header=element('div','story-graph-header');
    header.append(element('h2','','Граф сюжетов'),button('Вернуться к карточкам',close));
    const key=element('p','muted story-legend','Сверху вниз — самое раннее открытие по условиям. В одном ряду порядок может различаться. Пунктиром показаны альтернативные пути.');
    root.append(header,key);
    graphSources?.(root,analysis);
    if(!entries.size){
      root.append(element('p','muted','В проекте пока нет заданий с диалогами, сообщений или упражнений.'));
      return ()=>{};
    }
    const layout=element('div','story-graph-layout'), viewport=element('div','story-viewport');
    viewport.setAttribute('role','region');viewport.setAttribute('aria-label','Карта заданий по сюжетам');viewport.tabIndex=0;
    const canvas=element('div','story-canvas');
    canvas.style.setProperty('--story-columns',groups.length);
    const lines=document.createElementNS(svgNS,'svg');
    lines.classList.add('story-lines');lines.setAttribute('aria-hidden','true');
    canvas.append(lines);
    const corner=element('div','story-heading story-corner','Этап');
    canvas.append(corner);
    for(const group of groups){
      const heading=element('h3','story-heading',group.name);
      canvas.append(heading);
    }
    const levels=new Map();
    for(const entry of entries.values()){
      const level=entry.level??Infinity;
      if(!levels.has(level))levels.set(level,new Map());
      const byGroup=levels.get(level), group=groupId(entry);
      if(!byGroup.has(group))byGroup.set(group,[]);
      byGroup.get(group).push(entry);
    }
    const info=element('section','story-inspector');
    info.setAttribute('aria-label','Детали задания и зависимости');
    const related=new Set();
    let selected;
    for(const [level,byGroup] of [...levels].sort(([a],[b])=>a-b)){
      canvas.append(element('div','story-stage',Number.isFinite(level)?String(level):'Без пути'));
      for(const group of groups){
        const cell=element('div','story-cell');
        for(const entry of byGroup.get(group.id)||[]){
          const card=button('',()=>choose(entry.key),'story-card');
          card.dataset.kind=entry.type;card.dataset.key=entry.key;card.setAttribute('aria-pressed','false');
          card.append(element('small','',entry.kind+' · #'+entry.number),element('span','',entry.title));
          cell.append(card);selectedCards.set(entry.key,{card,cell});
        }
        canvas.append(cell);
      }
    }
    viewport.append(canvas);layout.append(viewport,info);root.append(layout);
    function choose(key,scroll=false){
      const entry=entries.get(key);
      selected=state.selected=key;related.clear();
      const incoming=links.filter(link=>link.to===key);
      const outgoing=links.filter(link=>link.from===key);
      for(const {from,to} of [...incoming,...outgoing]){related.add(from);related.add(to);}
      for(const [id,{card}] of selectedCards){
        card.setAttribute('aria-pressed',String(id===key));
        card.classList.toggle('story-related',related.has(id));
      }
      info.replaceChildren(
        element('small','muted',groupsById.get(entry.group)?.name||'Без сюжета'),
        element('h3','',entry.title),
        element('p','muted',entry.level?'Этап '+entry.level+' · '+entry.kind+' #'+entry.number:'По условиям проекта путь к открытию не найден.'),
        button(entry.type==='quests'||entry.type==='sms'?'Открыть граф диалога':'Открыть карточку',
          ()=>entry.part?openStoryObject(entry):openCard(entry.type,entry.id,entry.type==='quests'||entry.type==='sms'?'graph':'edit'),'primary')
      );
      const facts=element('dl','story-facts');
      for(const [label,text] of entry.details){
        if(text)facts.append(element('dt','',label),element('dd','',text));
      }
      info.append(facts);
      addLinks('Что открывает',incoming,'from');
      addLinks('Что открывается дальше',outgoing,'to');
      info.scrollTop=0;
      drawLines();
      if(scroll){
        const {card}=selectedCards.get(key);
        card.focus({preventScroll:true});card.scrollIntoView({block:'center',inline:'nearest'});
      }
    }
    function addLinks(title,items,direction){
      if(!items.length)return;
      info.append(element('h4','',title));
      const list=element('ul','story-links');
      for(const link of items){
        const other=entries.get(link[direction]), item=element('li');
        item.append(button(other.title,()=>choose(other.key,true)));
        if(link.optional||link.labels.length){
          const text=[link.optional?'Один из вариантов':'',...link.labels].filter(Boolean).join(' · ');
          item.append(element('small','muted',text));
        }
        list.append(item);
      }
      info.append(list);
    }
    function drawLines(){
      const bounds=canvas.getBoundingClientRect();
      if(!bounds.width)return;
      const regular=[],highlighted=[];
      const boxes=new Map();
      for(const [key,{card,cell}] of selectedCards){
        const cardBox=card.getBoundingClientRect(), cellBox=cell.getBoundingClientRect();
        boxes.set(key,{
          left:cardBox.left-bounds.left,right:cardBox.right-bounds.left,
          middle:cardBox.top+cardBox.height/2-bounds.top,
          lane:cellBox.right-bounds.left-7, top:cellBox.top-bounds.top, start:cellBox.left
        });
      }
      for(const link of links){
        const from=boxes.get(link.from), to=boxes.get(link.to);
        const cross=from.start!==to.start;
        const nearRow=to.top+4;
        const path=document.createElementNS(svgNS,'path');
        const turn=cross?` V${nearRow} H${to.lane}`:'';
        path.setAttribute('d',`M${from.right} ${from.middle} H${from.lane}${turn} V${to.middle} H${to.right} m5 -3 l-5 3 5 3`);
        if(link.optional)path.classList.add('story-alternative');
        const active=link.from===selected||link.to===selected;
        if(active)path.classList.add('story-highlight');
        (active?highlighted:regular).push(path);
      }
      lines.replaceChildren(...regular,...highlighted);
    }
    const first=entries.get(state.selected)??[...entries.values()].filter(entry=>!initialGroup||entry.group===initialGroup)
      .sort((a,b)=>(a.level??Infinity)-(b.level??Infinity)||
        groups.findIndex(group=>group.id===groupId(a))-groups.findIndex(group=>group.id===groupId(b)))[0];
    if(first)choose(first.key,Boolean(initialGroup&&state.top===undefined));
    else info.append(element('p','muted','Выберите карточку на графе.'));
    if(state.top!==undefined)viewport.scrollTo(state.left,state.top);
    const observer=new ResizeObserver(drawLines);
    observer.observe(canvas);
    return ()=>{
      state.left=viewport.scrollLeft;state.top=viewport.scrollTop;
      observer.disconnect();
    };
  }
  return {mount};
})();
