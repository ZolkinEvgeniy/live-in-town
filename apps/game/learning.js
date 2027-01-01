const TownLearning = ((Catalog,Store,Dictionary) => {
  'use strict';
  const {check} = Catalog;
  const copy = value => JSON.parse(JSON.stringify(value));
  const progress = (id,now) => ({id,status:'seen',firstSeen:now,streak:0,additional:false,recent:[],translations:[]});
  const skillKey = (task,target) => JSON.stringify([target.meaningId,task.exerciseId,
    task.direction??null,target.formId??null,target.translationId??null]);
  const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
  function grade(type,mode,pending,obvious) {
    if (type==='skip') return 'skipped';
    if (type==='rating') return 'rated';
    if (type==='incorrect' || type==='unknown') return 'failure';
    if (mode==='pairs' && pending.errors) return 'failure';
    if (obvious || type==='neutral') return 'neutral';
    if (pending.help.length && pending.errorsBeforeHelp<2) return 'assisted';
    if (pending.errors>=2) return 'failure';
    return pending.errors ? 'neutral' : 'success';
  }

  async function connect(data,db,{audioAvailable=()=>false,archives=[]}={}) {
    const catalog = Catalog.create(data,archives);
    const {tables,version} = catalog;
    await Store.install(db,catalog);
    // Вкладка со старым набором не должна менять профиль после обновления каталога.
    function run(names,write,action) {
      return db.run(db.temporary ? names : ['meta',...names],write,async tx => {
        if (!db.temporary) check((await tx.get('meta','content'))?.version===version,'Обновите страницу игры');
        return action(tx);
      });
    }
    // Учитываем только подтверждённые слияния в текущем словаре.
    // Результаты отдельных попыток и завершённые занятия остаются историческими.
    const merges=(data.dictionary.mergedMeanings??[]).filter(x=>!tables.meanings.has(x.from) && tables.meanings.has(x.to));
    if(merges.length)await run(['progress','encounters','state','skills','mastery','sessions'],true,async tx=>{
      for(const {from,to,translations,forms={}} of merges){
        const old=await tx.get('progress',from);
        if(!old)continue;
        const prior=await tx.get('progress',to);
        const [earlier,later]=[old,prior].filter(Boolean).sort((a,b)=>a.lastSeen-b.lastSeen);
        const p={...old,id:to,translations:[]};
        if(prior){
          const marked=(prior.changedAt??0)>=(old.changedAt??0)?prior:old;
          Object.assign(p,{status:marked.status,changedAt:marked.changedAt,savedExampleId:marked.savedExampleId,
            firstSeen:Math.min(old.firstSeen,prior.firstSeen),lastSeen:later.lastSeen,lastExampleId:later.lastExampleId,
            streak:Math.max(old.streak,prior.streak),additional:old.additional||prior.additional,
            recent:[...earlier.recent,...later.recent].slice(-5)});
        }
        for(const t of [...earlier.translations,...(later?.translations??[])]){
          const id=translations[t.id]??t.id,other=p.translations.find(x=>x.id===id);
          if(other)other.recent=[...other.recent,...t.recent].slice(-3);
          else p.translations.push({...t,id});
        }
        tx.put('progress',p);tx.remove('progress',from);
        for(const e of await tx.rows('encounters','meaningId',from))
          tx.put('encounters',{...e,meaningId:to});
        const selection=await tx.get('state','selection');
        if(selection?.ids.includes(from))tx.put('state',{id:'selection',ids:[...new Set(selection.ids.map(id=>id===from?to:id))]});
        for(const table of ['skills','mastery'])for(const row of await tx.rows(table,'meaningId',from)){
          tx.remove(table,row.id);
          row.meaningId=to;
          if(row.translationId)row.translationId=translations[row.translationId]??row.translationId;
          if(row.formId)row.formId=forms[row.formId]??row.formId;
          row.id=table==='skills'?skillKey(row,row):Catalog.materialId(row.exerciseId,to);
          const other=await tx.get(table,row.id);
          if(other){
            if(table==='skills')for(const [k,v] of Object.entries(other.counts))row.counts[k]=(row.counts[k]??0)+v;
            else row.total+=other.total;
            if(other.last.at>row.last.at){
              row.last=other.last;
              if(table==='mastery')Object.assign(row,{successes:other.successes,failures:other.failures,level:other.level});
            }
          }
          tx.put(table,row);
        }
        const activeId=(await tx.get('state','current'))?.sessionId;
        const session=activeId && await tx.get('sessions',activeId);
        if(session?.credits.some(c=>c.meaningId===from)){
          const credit=session.credits.find(c=>c.meaningId===from);
          const other=session.credits.find(c=>c.meaningId===to);
          if(!other)credit.meaningId=to;
          else{
            other.success||=credit.success;other.failure||=credit.failure;
            session.credits=session.credits.filter(c=>c!==credit);
          }
          tx.put('sessions',session);
        }
      }
    });
    // У репетиции есть только учебные тексты и свой ключ в профиле.
    // При изменении фраз новый образец откроется после встречи с ним.
    const exchanges=new Map();
    for(const answer of tables.lines.values())if(answer.rehearsal){
      const {kind,id,node}=answer.source,cue=tables.lines.get(Catalog.sourceId({kind,id,node}));
      if(!cue)continue;
      const signature=JSON.stringify([cue.en,answer.en,answer.rehearsal]);
      exchanges.set(answer.id,{id:'rehearsal/'+answer.id,conversation:kind+'/'+id,cue,answer,signature});
    }
    function exchangeStep({cue,answer},row){
      return copy({id:answer.id,cue,task:answer.rehearsal,seen:row.seen,
        last:row.last,pending:row.pending,model:row.pending?answer:null,
        repeat:row.last?.help || row.last?.selfRating==='hard'});
    }
    function conversations(){
      return run(['state'],false,async tx=>{
        const groups=new Map();
        for(const row of await tx.rows('state')){
          const item=exchanges.get(row.answerId);
          if(!item || item.signature!==row.signature)continue;
          const {conversation,cue}=item;
          if(!groups.has(conversation))groups.set(conversation,{title:cue.title,steps:[]});
          groups.get(conversation).steps.push(exchangeStep(item,row));
        }
        for(const g of groups.values())g.steps.sort((a,b)=>a.seen-b.seen || a.id.localeCompare(b.id));
        return [...groups.values()];
      });
    }
    function rehearse(answerId,action){
      return run(['state'],true,async tx=>{
        const item=exchanges.get(answerId),row=item && await tx.get('state',item.id);
        check(row && row.signature===item.signature,'Сначала откройте реплику в игре');
        if(action==='spoken'||action==='help'){
          check(!row.pending,'Образец уже открыт');
          row.pending={beforeModel:action==='spoken',help:action==='help'};
        }else{
          check(row.pending && ['easy','hard'].includes(action),'Сначала откройте образец');
          row.last={...row.pending,selfRating:action,at:Date.now()};
          delete row.pending;
        }
        tx.put('state',row);
        return exchangeStep(item,row);
      });
    }
    function encounter(lines) {
      const examples = lines.flatMap(({source,phrase})=>catalog.examplesFor(source,phrase));
      const shown=lines.map(({source,phrase})=>{
        const item=exchanges.get(Catalog.sourceId(source));
        if(item && phrase?.en===item.answer.en && lines.some(l=>
          Catalog.sourceId(l.source)===item.cue.id && l.phrase?.en===item.cue.en))return item;
      }).filter(Boolean);
      if (!examples.length && !shown.length) return Promise.resolve([]);
      const now = Date.now();
      return run(['encounters','progress','state'],true,async tx => {
        for(const {id,answer,signature} of shown){
          const old=await tx.get('state',id);
          if(old?.signature!==signature)tx.put('state',{id,answerId:answer.id,signature,seen:now});
        }
        const ids = new Set();
        for (const e of examples) {
          const old = await tx.get('encounters',e.id);
          const id = e.meaningId;
          tx.put('encounters',{id:e.id,meaningId:id,sourceId:e.sourceId,storyGroupId:tables.lines.get(e.sourceId)?.group,
            firstSeen:old?.firstSeen??now,lastSeen:now,version});
          if (ids.has(id)) continue;
          ids.add(id);
          const p = await tx.get('progress',id) ?? progress(id,now);
          p.lastSeen=now;
          p.lastExampleId=e.id;
          tx.put('progress',p);
        }
        return [...ids];
      });
    }
    async function mark(id,status,exampleId,toggle=false) {
      check(['seen','studying','known'].includes(status),'Неизвестная отметка');
      return run(['encounters','progress'],true,async tx => {
        const row = await tx.get('progress',id);
        check(row && tables.meanings.has(id),'Значение ещё не открыто');
        if (exampleId!=null) {
          check((await tx.get('encounters',exampleId))?.meaningId===id,'Пример ещё не открыт');
          row.savedExampleId=exampleId;
        }
        row.status=toggle && row.status===status ? 'seen' : status;
        row.changedAt=Date.now();
        tx.put('progress',row);
        return row;
      });
    }
    const selection=async tx=>(await tx.get('state','selection'))?.ids ?? [];
    async function readProfile(tx) {
      const [progress,encounters,ids]=await Promise.all([
        tx.rows('progress'),tx.rows('encounters'),selection(tx)
      ]);
      return {progress,encounters,selection:ids};
    }
    const dictionary=profile=>Dictionary.view(catalog,profile,audioAvailable());
    function select(id,include=true) {
      return run(['state','progress'],true,async tx=>{
        const ids=new Set(await selection(tx));
        if (include) {
          check(tables.meanings.has(id) && await tx.get('progress',id),'Значение ещё не открыто');
          ids.add(id);
        } else ids.delete(id);
        tx.put('state',{id:'selection',ids:[...ids]});
        return [...ids];
      });
    }
    const clearSelection=tx=>tx.put('state',{id:'selection',ids:[]});
    const active = async tx => {
      const id = (await tx.get('state','current'))?.sessionId;
      return id ? tx.get('sessions',id) : null;
    };
    async function start(rounds,mode='manual',{fromSelection=false}={}) {
      const plan = copy(rounds);
      check(['manual','quick','known'].includes(mode) && plan.length,'План тренировки');
      for (const tasks of plan) Catalog.validateRound(tables,tasks);
      return run(['state','sessions','progress','encounters'],true,async tx => {
        check(!await active(tx),'Уже есть незавершённая тренировка');
        const profile=await readProfile(tx), view=dictionary(profile);
        const progress=new Map(profile.progress.map(p=>[p.id,p]));
        const examples=new Map(profile.encounters.map(e=>[e.id,e.meaningId]));
        const chosen=fromSelection && new Set(profile.selection);
        for (const tasks of plan) for (const task of tasks) {
          for (const {meaningId,exampleId,translationId} of task.targets) {
            if (chosen) check(chosen.has(meaningId),'Значение вне подборки');
            const p=progress.get(meaningId);
            check(p && examples.get(exampleId)===meaningId,'Пример ещё не открыт');
            check(mode==='manual' || p.status===(mode==='quick'?'studying':'known'),'Отметка значения');
            check(!translationId || p.additional || tables.translations.get(translationId).primary,'Перевод ещё не открыт');
          }
          const target=task.targets[0];
          const result=tables.exercises.get(task.exerciseId).mode==='pairs' ?
            view.board(task.boardId,task.exerciseId,task.targets) :
            view.eligible(target.meaningId,task.exerciseId,{...target,direction:task.direction});
          check(result.ready,'Материал недоступен: '+result.reason);
        }
        const session = {id:uid(),version,revision:0,startedAt:Date.now(),state:'active',mode,fromSelection,rounds:plan,
          round:0,task:0,sequence:0,completed:0,skipped:0,input:{},pending:[],credits:[]};
        tx.put('state',{id:'current',sessionId:session.id});
        tx.put('sessions',session);
        return session;
      });
    }
    // revision защищает от двойного нажатия и записи устаревшего экрана после паузы.
    function update(token,names,action,allowOld=false) {
      const {id,revision} = token;
      return run(['state','sessions',...names],true,async tx => {
        const s = await active(tx);
        check(s && s.id===id && s.revision===revision,'Тренировка уже изменилась');
        check(allowOld || s.version===version,'Изменилась версия материалов');
        await action(tx,s);
        s.revision++;
        s.updatedAt=Date.now();
        tx.put('sessions',s);
        return s;
      });
    }
    function checkpoint(token,input) {
      const snapshot = copy(input);
      return update(token,[],(_,s)=>{s.input=snapshot;});
    }
    // Один окончательный результат на цель. В обоих полях пар по пять целей.
    function record(token,event) {
      const {meaningId,otherMeaningId,type,answer,help,rating,input} = copy(event);
      return update(token,['attempts','results','skills','mastery','progress'],async (tx,s) => {
        const task = s.rounds[s.round]?.[s.task];
        const target = task?.targets.find(t=>t.meaningId===meaningId);
        check(target,'Нет такой цели в текущем задании');
        const exercise = tables.exercises.get(task.exerciseId);
        const pairs = exercise.mode==='pairs', card = exercise.mode==='card';
        const now = Date.now();
        function pendingFor(id) {
          let entry = s.pending.find(p=>p.meaningId===id);
          if (!entry) {
            entry={meaningId:id,help:[],errors:0,attempts:0};
            s.pending.push(entry);
          }
          check(!entry.done,'Результат уже сохранён');
          return entry;
        }
        const pending = pendingFor(meaningId);
        const obvious = pairs && s.pending.filter(p=>p.done).length===4;
        // D245. Одно несовпадение на поле влияет на обе затронутые пары.
        if (otherMeaningId!=null || (exercise.id==='4a' && type==='error')) {
          check(pairs && type==='error' && otherMeaningId!==meaningId &&
            task.targets.some(t=>t.meaningId===otherMeaningId),'Второе значение пары');
          const other=pendingFor(otherMeaningId);
          other.errors++;
          other.attempts++;
        }
        if (type==='help') {
          check(typeof help==='string' && help,'Вид помощи');
          if (exercise.mode==='choice') check(pending.errors<2 && !pending.help.length,'Подсказка недоступна');
          pending.errorsBeforeHelp??=pending.errors;
          pending.help.push(help);
        } else if (type==='rating') {
          check(card && ['forgot','hard','remember'].includes(rating),'Самооценка карточки');
        } else if (type!=='skip') {
          check(!card && ['error','correct','incorrect','unknown','neutral'].includes(type),'Вид ответа');
          pending.attempts++;
          if (type==='error' || type==='incorrect') pending.errors++;
        }
        const id=s.id+'/'+(++s.sequence);
        const ref={id,sessionId:s.id,round:s.round,task:s.task,sequence:s.sequence,meaningId,
          exerciseId:exercise.id,at:now,version};
        tx.put('attempts',{...ref,type,answer,help,rating,otherMeaningId});
        if (input!==undefined) s.input=input;
        if (type==='help' || type==='error') return;

        const outcome = grade(type,exercise.mode,pending,obvious);
        const skillId=skillKey(task,target);
        const materialId=Catalog.materialId(exercise.id,meaningId);
        tx.put('results',{...target,...ref,materialId,skillId,direction:task.direction,level:task.level,
          type,outcome,obvious,rating,help:pending.help,errors:pending.errors,attempts:pending.attempts});
        s.lastResultId=id;
        pending.done=true;
        if (type==='skip') s.skipped++;
        else {
          s.completed++;
          const skill = await tx.get('skills',skillId) ?? {id:skillId,exerciseId:exercise.id,
            meaningId,direction:task.direction,formId:target.formId,translationId:target.translationId,counts:{}};
          skill.counts[outcome]=(skill.counts[outcome]??0)+1;
          skill.last={at:now,outcome,rating,level:task.level,resultId:id};
          tx.put('skills',skill);
          // Уровень упражнения общий для форм значения. Детализация остаётся в skills.
          const mastery=await tx.get('mastery',materialId) ?? {id:materialId,meaningId,
            exerciseId:exercise.id,total:0,successes:0,failures:0};
          mastery.total++;
          mastery.last=skill.last;
          if (task.level!=null) mastery.level=task.level;
          if (outcome==='success') { mastery.successes++; mastery.failures=0; }
          if (outcome==='failure') { mastery.failures++; mastery.successes=0; }
          tx.put('mastery',mastery);
          if (exercise.translationCredit && ['success','failure'].includes(outcome)) {
            const p=await tx.get('progress',meaningId);
            const success=outcome==='success';
            if (p.additional) {
              p.recent=[...p.recent,success].slice(-5);
              let t=p.translations.find(t=>t.id===target.translationId);
              if (!t) { t={id:target.translationId,recent:[]}; p.translations.push(t); }
              t.recent=[...t.recent,success].slice(-3);
              tx.put('progress',p);
            } else {
              let credit=s.credits.find(c=>c.meaningId===meaningId);
              if (!credit) {credit={meaningId};s.credits.push(credit);}
              credit[outcome]=true;
            }
          }
        }
        if (s.pending.filter(p=>p.done).length===task.targets.length) {
          s.pending=[];
          s.input={};
          if (++s.task===s.rounds[s.round].length) {s.round++;s.task=0;}
          if (s.round===s.rounds.length) s.state='summary';
        }
      });
    }
    // Успехи и неудачи суммируются один раз за тренировку, независимо от числа раундов.
    function finish(token) {
      return update(token,['progress'],async (tx,s) => {
        for (const credit of s.credits) {
          const p=await tx.get('progress',credit.meaningId);
          if (credit.success && !credit.failure) p.streak++;
          if (credit.failure && !credit.success) p.streak=0;
          if (p.streak>=2) p.additional=true;
          tx.put('progress',p);
        }
        s.state=s.state==='summary'?'finished':'ended';
        s.finishedAt=Date.now();
        if (s.fromSelection) clearSelection(tx);
        tx.put('state',{id:'current',sessionId:null});
      },true);
    }
    const rows = (table,index,key) => {
      check(Store.profileTables.includes(table),'Таблица профиля');
      return run([table],false,tx=>tx.rows(table,index,key));
    };
    return {
      version,encounter,conversations,rehearse,mark,start,record,checkpoint,finish,rows,
      hasExamples:(source,phrase)=>catalog.examplesFor(source,phrase).length>0,
      dictionary:()=>run(['state','progress','encounters'],false,readProfile).then(dictionary),
      toggleMark:(id,status,exampleId)=>mark(id,status,exampleId,true),
      select,clearSelection:()=>run(['state'],true,tx=>{clearSelection(tx);}),
      resume:()=>run(['state','sessions'],false,active),
      reset:()=>run(Store.profileTables,true,tx=>Store.profileTables.forEach(t=>tx.clear(t))),
      content:(table,id)=>{
        check(Object.hasOwn(tables,table),'Таблица материалов');
        return db.temporary ? Promise.resolve(structuredClone(tables[table].get(id))) :
          run([table],false,tx=>tx.get(table,id));
      },
      listContent:(table,index,key)=>{
        check(Object.hasOwn(tables,table),'Таблица материалов');
        if (db.temporary) {
          const matches=[...tables[table].values()].filter(v=>!index || v[index]===key);
          return Promise.resolve(structuredClone(matches));
        }
        return run([table],false,tx=>tx.rows(table,index,key));
      },
      close:()=>db.close()
    };
  }
  return {connect};
})(typeof module!=='undefined'?require('./learning-catalog'):LearningCatalog,
   typeof module!=='undefined'?require('./learning-store'):LearningStore,
   typeof module!=='undefined'?require('./dictionary'):TownDictionary);
if (typeof module!=='undefined') module.exports = TownLearning;
