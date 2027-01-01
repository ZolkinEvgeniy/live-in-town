const TownStoryOrder = ((model) => {
  'use strict';
  const every=(...terms)=>({every:terms});
  const any=(...terms)=>({any:terms});
  const yes=every(), no=any();
  const reference=(key,label)=>({key,label});
  const keyOf=(type,id)=>type+'/'+id;
  const accessKey=id=>'access/'+id;
  const milestone=(type,id,stage)=>keyOf(type,id)+'/'+stage;

  function analyze(project,stages={},withLinks=true){
    stages={new:'Не начато',active:'В процессе',paused:'На паузе',done:'Закончено',accepted:'Принято',delivered:'Доставлено',read:'Прочитано',...stages};
    const results=new Map(model.storyResults(project).map(r=>[r.id,r]));
    const entries=new Map(), rules=new Map(), rank=new Map();
    const byId=(type,id)=>model.byId(project[type],id);
    const name=(type,id)=>byId(type,id)?.name||'#'+id;
    function addRule(key,term,steps=0){
      if(!rules.has(key))rules.set(key,[]);
      rules.get(key).push({term,steps});
    }
    function addEntry(type,id,group,title,kind,condition,details,storyCondition=condition,exerciseId){
      const part=exerciseId?'exercise/'+exerciseId:undefined;
      const key=part??keyOf(type,id);
      entries.set(key,{key,type,id,number:exerciseId??id,group,title,kind,details,storyCondition,part});
      addRule(key,condition,1);
      return reference(key);
    }
    // Невычислимые до прохождения условия остаются неизвестными. В самом
    // разговоре известны сцена и стадия владельца, в СМС — факт прочтения.
    function truth(c,context={},locked){
      if(!c)return true;
      if(c.all || c.any){
        const values=(c.all??c.any).map(child=>truth(child,context,locked));
        const needed=Boolean(c.all);
        if(values.includes(!needed))return !needed;
        if(values.every(v=>v===needed))return needed;
        return;
      }
      if(c.scene && context.scene)return c.scene===context.scene;
      if(c.sms && c.sms===context.sms)return c.stage!=='done';
      const quest=c.result?results.get(c.result)?.source:c.quest;
      const stage=c.result?'done':c.stage;
      if(quest && quest===context.quest){
        if(stage==='done')return false;
        if(context.active && stage!=='accepted')return stage==='active';
        if(context.accepted && stage==='accepted')return true;
      }
      if(locked?.has(condition(c).key))return false;
    }
    // Conditions that can hold initially are guards, so they add no prerequisite.
    function condition(c){
      if(!c)return yes;
      if(c.all)return every(...c.all.map(condition));
      if(c.any)return any(...c.any.map(condition));
      if(c.result){
        const result=results.get(c.result);
        return result?reference(milestone('quests',result.source,'done'),result.name):no;
      }
      if(c.quest){
        if(!byId('quests',c.quest))return no;
        if(c.stage==='new')return yes;
        const label=name('quests',c.quest)+' · '+(stages[c.stage]||c.stage);
        return reference(milestone('quests',c.quest,c.stage),label);
      }
      if(c.sms)return reference(milestone('sms',c.sms,c.stage),name('sms',c.sms)+' · '+(stages[c.stage]||c.stage));
      if(c.flag)return byId('flags',c.flag)?reference(keyOf('flags',c.flag),name('flags',c.flag)):no;
      if(c.scene)return scene(c.scene);
      return yes;
    }
    function describe(c){
      if(!c)return '';
      const items=c.all??c.any;
      if(items){
        if(!items.length)return c.all?'Всегда':'Никогда';
        const parts=items.map(describe);
        return parts.length===1?parts[0]:'('+parts.join(c.all?' И ':' ИЛИ ')+')';
      }
      if(c.result)return results.get(c.result)?.name??'Нет результата №'+c.result;
      if(c.quest||c.sms)return condition(c).label||name('quests',c.quest)+' · '+stages.new;
      if(c.flag)return name('flags',c.flag);
      if(c.scene)return name('scenes',c.scene);
      return '';
    }
    const scene=id=>reference(accessKey(id),name('scenes',id)+' · доступ к сцене');
    // Проверяем ветки встречи раздельно. Неизвестное условие конкурента
    // не доказывает потерю пути. Ограничиваем рост произведения вложенных ИЛИ.
    function branches(c){
      if(!c)return [[]];
      if(!c.any && !c.all)return [[c]];
      let paths=c.all?[[]]:[];
      for(const part of c.all??c.any){
        const next=branches(part);
        if(!next || (c.all?paths.length*next.length:paths.length+next.length)>64)return null;
        paths=c.all?paths.flatMap(a=>next.map(b=>a.concat(b))):paths.concat(next);
      }
      return paths;
    }
    const atom=c=>c.result?'quests/'+results.get(c.result)?.source+'/done':
      c.quest?'quests/'+c.quest+'/'+c.stage:c.sms?'sms/'+c.sms+'/'+c.stage:'flags/'+c.flag;
    function presence(q,person,entry){
      const here=person.placements.filter(r=>r.scene===q.scene && truth(r.when,{scene:q.scene})!==false);
      const conflicts=new Set(),paths=[];
      const accepted={quest:q.id,stage:'accepted'};
      const gate=q.mode==='accept'?accepted:rules.has(atom(accepted))?{any:[q.when,accepted]}:q.when;
      for(const rule of here){
        if(!person.placements.some(r=>r.scene!==q.scene && model.placementOrder(r,rule)<0)){
          paths.push(condition(rule.when));continue;
        }
        const variants=branches({all:[gate,model.dialogCondition(q),rule.when]});
        if(!variants){
          const winner=model.choosePlacement(person,r=>r===rule || truth(r.when,{scene:q.scene})===true);
          if(winner.scene!==q.scene){
            conflicts.add(describeConflict(winner,rule));
            continue;
          }
          paths.push(condition(rule.when));
          const message=person.name+' · много вариантов условий, проверьте размещение №'+rule.id+' в предпросмотре.';
          entry.details.push(['Проверить размещение',message]);
          (entry.placementWarnings??=[]).push(message);
          continue;
        }
        for(const variant of variants){
          if(variant.some(c=>c.scene && c.scene!==q.scene))continue;
          const known=new Set(variant.filter(c=>!c.scene).map(atom));
          function certain(c){
            if(c.all)return c.all.every(certain);
            if(c.any)return c.any.some(certain);
            return c.scene?c.scene===q.scene:known.has(atom(c));
          }
          const winner=model.choosePlacement(person,r=>r===rule || certain(r.when));
          if(winner.scene===q.scene)paths.push(every(...variant.map(condition)));
          else conflicts.add(describeConflict(winner,rule));
        }
      }
      // Без конфликта сохраняем исходное дерево И/ИЛИ для анализа циклов.
      if(!conflicts.size)return any(...here.map(r=>condition(r.when)));
      const message=person.name+' · '+[...conflicts].join(', ');
      entry.details.push(['Приоритет размещений',message]);
      (entry.placementConflicts??=[]).push({message,blocked:!paths.length});
      return any(...paths);
    }
    function describeConflict(winner,rule){
      return '№'+winner.id+' (сцена №'+winner.scene+') вместо №'+rule.id+' (сцена №'+rule.scene+')';
    }
    const meetings=[];
    const available=(type,id,stage)=>reference(milestone(type,id,stage));
    addRule(accessKey(1),yes);
    for(const address of project.addresses)addRule(accessKey(address.entry),condition(address.when));
    for(const location of project.scenes){
      for(const door of location.doors)addRule(accessKey(door.to),every(scene(location.id),condition(door.when)));
    }
    for(const quest of project.quests){
      const {id,group,name:title,mode,when,pause}=quest;
      const dialogWhen=model.dialogCondition(quest);
      const accepted=reference(milestone('quests',id,'accepted'),title+' · принято');
      const allowed=mode==='accept'?accepted:any(condition(when),accepted);
      // Automatic quests become active before the player visits the scene.
      const eligible=truth(pause)===true?no:allowed;
      if(['auto','scene'].includes(mode))addRule(milestone('quests',id,'active'),eligible);
      if(truth(pause)!==false)addRule(milestone('quests',id,'paused'),every(available('quests',id,'active'),condition(pause)));
      if(!quest.dialog||mode==='fact')continue;
      const place=every(scene(quest.scene));
      const gate=every(eligible,condition(dialogWhen));
      const opened=addEntry('quests',id,group,title,'Задание',every(gate,place),[
        ['Сцена',name('scenes',quest.scene)],
        [mode==='accept'?'Запуск':'Условие задания',mode==='accept'?'По принятию':describe(when)],
        ['Условие открытия диалога',describe(dialogWhen)],
        ['Условие паузы',truth(pause)===false?'':describe(pause)]
      ],gate);
      meetings.push({quest,place,entry:entries.get(opened.key)});
      addRule(milestone('quests',id,'active'),opened);
      addDialogue('quests',quest,opened);
    }
    for(const message of project.sms){
      const delivery=message.deliveryScene??1;
      const opened=addEntry('sms',message.id,message.group,message.name,'СМС',
        every(condition(message.when),delivery?scene(delivery):yes),[
          ['Условие доставки',describe(message.when)],
          ['Где доставляется',delivery?name('scenes',delivery):'В любой сцене']
        ],condition(message.when));
      addRule(milestone('sms',message.id,'delivered'),opened);
      addRule(milestone('sms',message.id,'read'),opened);
      addDialogue('sms',message,opened);
    }
    for(const message of project.mail){
      const delivery=message.mode==='condition'?condition(message.when):available('mail',message.id,'delivered');
      const opened=addEntry('mail',message.id,message.group,message.name,'Письмо',every(delivery,scene(1)),[
        ['Доставка',message.mode==='condition'?describe(message.when):'По команде'],
        ['Принять из письма',message.target?name('quests',message.target):'']
      ]);
      if(message.target)addRule(milestone('quests',message.target,'accepted'),opened);
    }
    for(const location of project.scenes)for(const ex of location.exercises??[]){
      const group=model.exerciseGroup(project,ex);
      const gate=every(scene(location.id),condition(ex.visibleWhen),condition(ex.when));
      const opened=addEntry('scenes',location.id,group,ex.name,'Мини-игра',gate,
        [['Сцена',location.name],['Появление',describe(ex.visibleWhen??ex.when)],['Запуск',describe(ex.when)],
         ['Результат',name('quests',ex.quest)]],gate,ex.id);
      if(ex.options.some(option=>option.correct)){
        addRule(milestone('quests',ex.quest,'done'),opened);
        addRule(accessKey(ex.destination),opened);
      }
    }

    function dialogue(type,owner,locked){
      const {dialog,id}=owner,alt=dialog.alternateStart;
      const context=type==='sms'?{sms:id}:{quest:id,scene:owner.scene,active:true,accepted:owner.mode==='accept'};
      const delayed=type==='sms'||dialog.onExit==='restart';
      const alternate=alt?truth(alt.when,context,locked):false;
      function routes(line){
        const answers=line.answers.map(a=>({a,value:truth(a.when,context,locked)}));
        const ordinary=answers.some(({a,value})=>!a.fallback && value===true);
        const choices=answers.length?answers.filter(({a,value})=>value!==false && !(ordinary && a.fallback)):[{a:line,value:true}];
        const transitions=choices.map(({a,value})=>{
          const commands=a===line?line.commands:[...line.commands,...a.commands];
          const endsTask=!delayed && commands.some(c=>c.type==='finish' && c.target===id);
          return {choice:a,value,to:endsTask?0:a.to,commands};
        });
        return {answers,transitions};
      }
      return {delayed,alternate,routes};
    }
    function addDialogue(type,owner,opened){
      const {dialog,id}=owner, prefix=keyOf(type,id);
      const node=id=>prefix+'/node/'+id, finish=id=>prefix+'/exit/'+id;
      const {alternate,delayed,routes}=dialogue(type,owner);
      if(alternate!==true)addRule(node(dialog.start),opened);
      if(alternate!==false)addRule(node(dialog.alternateStart.node),every(opened,condition(dialog.alternateStart.when)));
      for(const line of dialog.nodes){
        for(const {choice,value,to,commands} of routes(line).transitions){
          const gate=value===true?yes:condition(choice.when),progress=every(reference(node(line.id)),gate);
          const exit=to?reference(finish(to)):yes;
          addRule(finish(line.id),every(gate,exit));
          if(to)addRule(node(to),progress);
          else if(type==='sms')addRule(milestone(type,id,'done'),progress);
          const source=delayed?every(progress,exit):progress;
          for(const command of commands){
            const destination={
              finish:()=>milestone('quests',command.target,'done'),
              accept:()=>milestone('quests',command.target,'accepted'),
              deliver:()=>milestone('mail',command.target,'delivered'),
              flag:()=>keyOf('flags',command.target)
            }[command.type];
            if(destination)addRule(destination(),source);
          }
        }
      }
    }

    // Здесь уже известны все способы принять задание, включая письма и СМС.
    for(const {quest,place,entry} of meetings)for(const id of model.meetingPeople(quest)){
      const person=byId('people',id);
      place.every.push(person?presence(quest,person,entry):no);
    }
    function score(term){
      if(term.key)return rank.get(term.key)??Infinity;
      if(term.every)return term.every.reduce((max,part)=>Math.max(max,score(part)),0);
      return term.any.reduce((min,part)=>Math.min(min,score(part)),Infinity);
    }
    // A least fixed point leaves dependencies with no starting path unranked.
    for(let changed=true;changed;){
      changed=false;
      for(const [key,options] of rules){
        const best=options.reduce((min,rule)=>Math.min(min,score(rule.term)+rule.steps),rank.get(key)??Infinity);
        if(best<(rank.get(key)??Infinity)){rank.set(key,best);changed=true;}
      }
    }
    function combine(paths,alternatives){
      const viable=paths.filter(Boolean);
      if(alternatives?!viable.length:viable.length!==paths.length)return null;
      const sources=new Map();
      for(const path of viable){
        for(const [key,source] of path){
          if(!sources.has(key))sources.set(key,{labels:new Set(),requiredCount:0});
          const current=sources.get(key);
          for(const label of source.labels)current.labels.add(label);
          if(source.required)current.requiredCount++;
        }
      }
      for(const source of sources.values())source.required=source.requiredCount>=(alternatives?viable.length:1);
      return sources;
    }
    function trace(term,visited,label,limit){
      const cost=score(term);
      if(cost>=limit)return null;
      if(cost===0)return new Map();
      if(term.every||term.any){
        const cases=(term.every??term.any).map(part=>trace(part,visited,label,limit));
        return combine(cases,Boolean(term.any));
      }
      if(visited.has(term.key))return null;
      const reason=label||term.label;
      if(entries.has(term.key))return new Map([[term.key,{labels:reason?[reason]:[],required:true}]]);
      const path=new Set([...visited,term.key]);
      return combine(rules.get(term.key).map(rule=>trace(rule.term,path,reason,limit-rule.steps)),true);
    }
    const links=[];
    for(const entry of entries.values()){
      entry.level=rank.get(entry.key);
      if(!withLinks || entry.level===undefined)continue;
      const incoming=new Map();
      const visited=new Set([entry.key]);
      const direct=trace(rules.get(entry.key)[0].term,visited,'',entry.level);
      for(const [from,source] of direct||[])incoming.set(from,{
        from,to:entry.key,labels:[...source.labels],optional:!source.required
      });
      // A later choice can be a valid route without setting the earliest opening.
      const alternatives=trace(entry.storyCondition,visited,'',Infinity);
      for(const [from,source] of alternatives||[]){
        if(rank.get(from)>=entry.level&&!source.required)incoming.set(from,{
          from,to:entry.key,labels:[...source.labels],optional:true
        });
      }
      links.push(...incoming.values());
    }
    // Учитываем только ещё не выполненные зависимости. У ИЛИ с рабочим
    // выходом нет обязательного ожидания ни одной из остальных веток.
    function waiting(){
      const graph=new Map();
      function collect(term,edges){
        if(score(term)!==Infinity)return;
        if(term.key)edges.add(term.key);
        else for(const child of term.every??term.any)collect(child,edges);
      }
      for(const [key,options] of rules)if(!rank.has(key)){
        const edges=new Set();
        for(const rule of options)collect(rule.term,edges);
        graph.set(key,edges);
      }
      return graph;
    }
    // Условие ИЛИ может ждать другую, временно недоступную ветку сюжета.
    // Не называем этот цикл причиной тупика, если есть внешний вход.
    function hasExternalStart(group){
      function external(term){
        if(term.key)return !group.has(term.key) && rules.has(term.key);
        return term.every?term.every.every(external):term.any.some(external);
      }
      return [...group].some(key=>rules.get(key).some(rule=>external(rule.term)));
    }
    return {entries,links,waiting,hasExternalStart,reachable:key=>rank.has(key),describe,truth,dialogue};
  }
  // При правке словаря не пересчитываем два одинаковых графа. Фоны и альбом
  // могут занимать мегабайты и не участвуют в открытии шагов.
  const graphInput=p=>JSON.stringify([model.storyResults(p).map(r=>[r.id,r.source]),p.flags.map(f=>f.id),p.quests,p.sms,p.mail,p.people,p.addresses,
    p.scenes.map(({id,doors,exercises})=>[id,doors,exercises])]);
  // Сравниваем только сохранившиеся шаги. Для проверки не нужно строить линии графа.
  function lostEntries(before,after,analysis){
    if(graphInput(before)===graphInput(after))return [];
    const old=analyze(before,{},false).entries;
    const next=(analysis??analyze(after,{},false)).entries;
    return [...next.values()].filter(e=>e.level===undefined && old.get(e.key)?.level!==undefined)
      .map(({type,id,number,group,title,kind,part})=>({type,id,number,group,title,kind,part}));
  }
  return {analyze,lostEntries};
})(typeof module!=='undefined'?require('../game/town-model'):TownModel);
if(typeof module!=='undefined')module.exports=TownStoryOrder;
