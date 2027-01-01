// Справочные данные и проверка ссылок в плане. Нет зависимости от DOM и движка сюжета.
const LearningCatalog = (Dictionary => {
  'use strict';
  function check(condition,message) {
    if (!condition) throw Error(message);
  }
  function index(rows,key='id') {
    const result = new Map();
    for (const row of rows) {
      const id = row[key];
      check(id && !result.has(id),'Неверный или повторный ID: '+id);
      result.set(id,key==='id' ? row : {...row,id});
    }
    return result;
  }
  const sourceId = s => [s.kind,s.id,s.node,s.answer].filter(v=>v!=null).join('/');
  const materialId = (exerciseId,meaningId) => exerciseId+'/'+meaningId;
  // Общая часть материала для всех 13 видов. Специфичные поля (пропуски,
  // части реплики, группы форм и т. п.) остаются в settings своего упражнения.
  function materials(h) {
    const rows = [...(h.materials ?? [])];
    for (const item of h.items) {
      const {meaningId} = item;
      if (item.cards.length) rows.push({exerciseId:'1',meaningId,settings:{directions:item.cards}});
      for (const [exerciseId,optionIds] of Object.entries(item.choices ?? {})) {
        rows.push({exerciseId,meaningId,settings:{optionIds}});
      }
    }
    for (const pair of h.pairs) {
      for (const exerciseId of ['4a','4b']) rows.push({exerciseId,meaningId:pair.meaningId,
        settings:{translationIds:pair.translationIds}});
    }
    return index(rows.map(row=>({...row,id:materialId(row.exerciseId,row.meaningId)})));
  }
  // В архив входят только тексты и привязки конкретной истории.
  // Значения, материалы других историй и личный профиль остаются общими.
  function visitLinks({dictionary:d,training:h},visit){
    for(const m of d.meanings)for(const tr of m.translations)visit(['translation',m.id,tr.id],tr,'exampleIds');
    for(const item of h.items)visit(['item',item.meaningId],item,'exampleIds');
    for(const item of h.materials??[])visit(['material',item.exerciseId,item.meaningId],item,'exampleIds');
    for(const pair of d.synonyms)for(const dir of pair.directions)visit(['context',pair.id,dir.from],dir,'contextIds');
  }
  function snapshot(data,group){
    const lines=data.lines.filter(l=>l.group===group);
    const sources=new Set(lines.map(l=>l.id));
    const examples=data.dictionary.examples.filter(e=>e.source && sources.has(sourceId(e.source)));
    const ids=new Set(examples.map(e=>e.id)),links=[];
    visitLinks(data,(key,row,field)=>{
      const selected=row[field]?.filter(id=>ids.has(id));
      if(selected?.length)links.push([JSON.stringify(key),selected]);
    });
    const used=new Set(examples.map(e=>sourceId(e.source)));
    for(const l of lines)if(l.rehearsal){
      used.add(l.id);used.add(sourceId({...l.source,answer:undefined}));
    }
    return structuredClone({group,lines:lines.filter(l=>used.has(l.id)),examples,links});
  }
  function forPlayer(data,archives){
    if(!archives.length)return data;
    const groups=new Set(archives.map(a=>a.group));
    const replaced=new Set(data.lines.filter(l=>groups.has(l.group)).map(l=>l.id));
    const lines=data.lines.filter(l=>!groups.has(l.group)).concat(archives.flatMap(a=>a.lines));
    const dictionary=structuredClone(data.dictionary),training=structuredClone(data.training);
    const removed=new Set();
    dictionary.examples=dictionary.examples.filter(e=>{
      if(!e.source || !replaced.has(sourceId(e.source)))return true;
      removed.add(e.id);
      return false;
    });
    const links=new Map();
    for(const archive of archives){
      for(const example of archive.examples)dictionary.examples.push(example);
      for(const [key,ids] of archive.links)links.set(key,(links.get(key)??[]).concat(ids));
    }
    visitLinks({dictionary,training},(key,row,field)=>{
      const restore=links.get(JSON.stringify(key));
      if(row[field] || restore)row[field]=(row[field]??[]).filter(id=>!removed.has(id)).concat(restore??[]);
    });
    const version=data.version+'/stories/'+archives.map(a=>a.version).join('/');
    return {...data,lines,dictionary,training,version};
  }
  function create(data,archives=[]) {
    data=forPlayer(data,archives);
    const {dictionary:d,training:h,version} = data;
    check(d.version===1 && h.version===1 && d.locale===h.locale && version,'Версия учебных данных');
    const groups = d.entries.flatMap(e=>e.groups.map(g=>({...g,entryId:e.id})));
    const tables = {
      exercises:index(data.exercises),topics:index(d.topics),entries:index(d.entries),groups:index(groups),
      synonyms:index(d.synonyms),homophones:index(d.homophones),
      voices:index(d.entries.flatMap(e=>e.voices.map(v=>({...v,entryId:e.id})))),
      forms:index(groups.flatMap(g=>g.forms.map(f=>({...f,groupId:g.id})))),
      meanings:index(d.meanings),
      translations:index(d.meanings.flatMap(m=>m.translations.map(t=>({...t,meaningId:m.id})))),
      lines:index(data.lines),
      examples:index(d.examples.map(e=>e.source ? {...e,sourceId:sourceId(e.source)} : e)),
      items:index(h.items,'meaningId'),options:index(h.options),pairs:index(h.pairs,'meaningId'),
      boards:index(h.boards),excluded:index(h.ineligible,'meaningId'),materials:materials(h)
    };
    for (const tr of tables.translations.values())if(tr.exampleIds!=null)
      check(Array.isArray(tr.exampleIds) && tr.exampleIds.every(id=>tables.examples.get(id)?.meaningId===tr.meaningId),
        'Примеры перевода '+tr.id);
    for (const row of tables.materials.values()) {
      check(tables.exercises.has(row.exerciseId) && tables.meanings.has(row.meaningId) &&
        row.settings && typeof row.settings==='object','Материал '+row.id);
      for (const id of row.exampleIds ?? []) check(tables.examples.get(id)?.meaningId===row.meaningId,'Пример '+id);
      for (const id of row.translationIds ?? []) check(tables.translations.get(id)?.meaningId===row.meaningId,'Перевод '+id);
    }
    const bySource = new Map();
    for (const e of tables.examples.values()) {
      check(tables.meanings.has(e.meaningId),'Значение примера '+e.id);
      if (!e.source) continue;
      check(tables.lines.has(e.sourceId),'Источник примера '+e.id);
      if (!bySource.has(e.sourceId)) bySource.set(e.sourceId,[]);
      bySource.get(e.sourceId).push(e);
    }
    // В редактируемом диалоге ID мог остаться после замены текста.
    function examplesFor(source,phrase) {
      const id = sourceId(source), line = tables.lines.get(id);
      if (!line || (phrase && (line.en!==phrase.en || line.ru!==phrase.ru))) return [];
      return (bySource.get(id) ?? []).filter(e=>Dictionary.highlights(line,e));
    }
    return {tables,examplesFor,version,locale:d.locale,dictionaryId:h.dictionaryId,storyGroupId:h.storyGroupId};
  }

  function permutation(actual,expected) {
    return Array.isArray(actual) && actual.length===expected.length &&
      new Set(actual).size===expected.length && expected.every(id=>actual.includes(id));
  }
  // Сохраняем предъявленную форму, конкретный пример и раскладку, а не случайное зерно.
  function validateRound(tables,tasks) {
    check(Array.isArray(tasks) && tasks.length,'Пустой раунд');
    const used = new Set(), meanings = new Set();
    let previousBoard;
    for (const task of tasks) {
      const {exerciseId:id,targets,direction} = task;
      const exercise = tables.exercises.get(id);
      check(exercise?.enabled,'Упражнение недоступно: '+id);
      const pairs = exercise.mode==='pairs';
      check(targets?.length===(pairs?5:1),'Число целей задания');
      if (exercise.directions) check(exercise.directions.includes(direction),'Направление задания');
      if (task.level!=null) check(Number.isInteger(task.level) && task.level>0,'Уровень задания');
      for (const target of targets) {
        const {meaningId,exampleId,translationId,formId} = target;
        const key = materialId(id,meaningId);
        check(!used.has(key),'Повтор задания '+key);
        used.add(key);
        meanings.add(meaningId);
        const m = tables.meanings.get(meaningId), item = tables.items.get(meaningId);
        const material = tables.materials.get(key);
        check(material && m && !m.disabled?.includes(id),'Недоступное значение '+meaningId);
        const examples=material.exampleIds ?? item?.exampleIds;
        const translations=material.translationIds ?? item?.translationIds;
        check(examples?.includes(exampleId) && tables.examples.get(exampleId)?.meaningId===meaningId,
          'Чужой пример '+exampleId);
        if (translationId || pairs || exercise.translationCredit || exercise.mode==='card') {
          check(translations?.includes(translationId) && tables.translations.get(translationId)?.meaningId===meaningId,
            'Чужой перевод '+translationId);
          const contexts=tables.translations.get(translationId).exampleIds;
          check(!contexts || contexts.includes(exampleId),'Перевод не подходит к примеру '+exampleId);
        }
        check((!formId && !item?.formId) || m.formIds.includes(formId),'Чужая форма '+formId);
        if (target.formIds) check(target.formIds.every(f=>m.formIds.includes(f)),'Группа форм');
        if (exercise.mode==='card') check(material.settings.directions.includes(direction),'Направление карточки');
        if (exercise.mode==='choice') {
          const wrong = material.settings.optionIds;
          check(wrong?.length===3 && wrong.every(x=>tables.options.has(x)) &&
            permutation(task.optionIds,[translationId,...wrong]),'Варианты ответа');
        }
        if (pairs) check(material.settings.translationIds.includes(translationId),'Перевод пары');
      }
      if (!pairs) {
        check(!previousBoard,'Индивидуальные задания идут до пар');
        continue;
      }
      const ids = targets.map(t=>t.meaningId);
      const board = tables.boards.get(task.boardId);
      check(board && permutation(ids,board.meaningIds),'Состав поля');
      for (const side of ['left','right']) {
        const slots = task.layout?.[side];
        check(permutation(slots,ids),'Раскладка поля');
        if (previousBoard) check(slots.every((m,i)=>previousBoard.layout[side][i]!==m),'Позиции пар не изменились');
      }
      if (previousBoard) {
        check(previousBoard.exerciseId==='4a' && id==='4b' && previousBoard.targets.every(a=>
          targets.some(b=>a.meaningId===b.meaningId && a.translationId===b.translationId)),
          'Нарушена последовательность полей');
      }
      previousBoard=task;
    }
    check(meanings.size<=5,'В раунде больше пяти значений');
  }
  return {create,snapshot,validateRound,sourceId,materialId,check};
})(typeof module!=='undefined'?require('./dictionary'):TownDictionary);
if (typeof module !== 'undefined') module.exports = LearningCatalog;
