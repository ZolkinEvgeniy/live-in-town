// Общие правила справочника и личного словаря. Никаких обращений к DOM или хранилищу.
const TownDictionary = (() => {
  'use strict';
  const norm = s => s.normalize('NFC').trim().replace(/[‘’]/g,"'").replace(/\s+/gu,' ').toLowerCase().replace(/[!?.,;:]+$/u,'');
  const label = s => s.replace(/\{[^{}]+\}/g,'…');
  const fixed = s => norm(s.replace(/…|\.{3}/g,' ')).trim();
  const unique = values => [...new Set(values.filter(Boolean))];
  const primary = m => m.translations.find(t=>t.primary);
  const americanVoice = voices => voices.find(v=>/^en[-_]US$/i.test(v.lang)) || null;

  function lexeme(entry,m,examples=[],author=false) {
    const group=entry.groups.find(g=>g.id===m.groupId);
    const forms=group.forms.filter(f=>m.formIds.includes(f.id));
    const translations=m.translations.filter(t=>author || t.display);
    const title=label(entry.en);
    const terms=[title,...(m.spellings ?? []),...forms.flatMap(f=>[f.en,...(f.alternatives ?? [])])];
    const ru=translations.map(t=>label(t.ru));
    if (entry.kind==='pattern') {
      terms.push(fixed(title));
      ru.push(...ru.map(fixed));
      for (const e of examples) if (e.source) {
        terms.push(e.en);
        if (e.ru) ru.push(e.ru);
      }
    }
    return {entry,group,m,forms,translations,title,terms:unique(terms.map(norm)),ru:unique(ru.map(norm))};
  }
  function score({terms,ru},query,partial=true) {
    if (!query) return 0;
    if (terms[0]===query) return 1;
    if (terms.includes(query)) return 2;
    if (ru.includes(query)) return 3;
    if (terms.some(t=>t.startsWith(query))) return 4;
    if (ru.some(t=>t.includes(query))) return 5;
    return partial && terms.some(t=>t.includes(query)) ? 6 : 0;
  }
  // Номер вхождения относится к исходному тексту. Поисковая нормализация здесь недопустима.
  function span(text,fragment,occurrence) {
    if (!text || !fragment || !Number.isInteger(occurrence??1) || (occurrence??1)<1) return null;
    let start=-fragment.length;
    for (let i=0;i<(occurrence??1);i++) {
      start=text.indexOf(fragment,start+fragment.length);
      if (start<0) return null;
    }
    const end=start+fragment.length;
    if (occurrence==null && text.indexOf(fragment,end)!==-1) return null;
    return {start,end};
  }
  function highlights(line,e) {
    const en=span(line.en,e.en,e.occurrence);
    const ru=e.ru ? span(line.ru,e.ru,e.ruOccurrence) : null;
    return en && (!e.ru || ru) ? {id:e.id,formId:e.formId,en,ru} : null;
  }
  function practiceHighlights(e) {
    const marks=Array.isArray(e.markup)?e.markup:[e.markup];
    if(!marks.length)return null;
    const hits=[],seen=new Set();
    for(const mark of marks){
      if(typeof mark?.en!=='string' || !mark.en.trim() ||
        (mark.ruOccurrence!==undefined && mark.ru===undefined) ||
        (mark.ru!==undefined && (typeof mark.ru!=='string' || !mark.ru.trim())))return null;
      const hit=highlights(e,{...mark,id:e.id,formId:e.formId});
      if(!hit)return null;
      const key=hit.en.start+':'+hit.en.end;
      if(seen.has(key))return null;
      seen.add(key);
      hits.push(hit);
    }
    return hits;
  }
  function voice(row,formId,example) {
    const form=formId && row.forms.find(f=>f.id===formId);
    if (formId && !form) return null;
    const en=row.entry.kind==='pattern' ? example?.en : form?.en || row.title;
    if (!en || /[{}]/.test(en)) return null;
    const v=row.entry.voices.find(v=>v.id===(form?.voiceId || row.m.voiceId));
    return {id:v?.id,ipa:v?.ipa,lang:'en-US',say:v?.say || en};
  }
  const collect = (index,key,value)=>{
    if (!index.has(key)) index.set(key,[]);
    index.get(key).push(value);
  };
  function topicPath(topics,id) {
    const path=[];
    while (topics.has(id) && !path.includes(id)) {
      path.push(id);
      id=topics.get(id).parentId;
    }
    return path;
  }
  function fitsSlot(t,slot,binding) {
    const m=t.meanings.get(binding.meaningId);
    if (!m || t.entries.get(m.entryId)?.kind==='pattern') return false;
    if (slot.meaningIds?.length && !slot.meaningIds.includes(m.id)) return false;
    if (slot.topicIds?.length && !m.topicIds.some(id=>topicPath(t.topics,id).some(x=>slot.topicIds.includes(x)))) return false;
    if (binding.formId && !m.formIds.includes(binding.formId)) return false;
    const features=[...(t.forms.get(binding.formId)?.features ?? []),...(m.grammar ?? [])];
    return !slot.allowedFeatures?.length || slot.allowedFeatures.some(set=>set.every(f=>features.includes(f)));
  }
  function filled(t,entry,m,e) {
    const fill=(text,lang)=>text.replace(/\{([^{}]+)\}/g,(_,id)=>e.bindings?.[id]?.[lang]??'');
    return entry.kind==='pattern' && Object.keys(e.bindings??{}).length===entry.slots.length &&
      entry.slots.every(s=>e.bindings?.[s.id] && fitsSlot(t,s,e.bindings[s.id])) &&
      fill(entry.en,'en')===e.en && m.translations.some(tr=>fill(tr.ru,'ru')===e.ru);
  }

  const sameWord=(t,a,b)=>a===b || [...t.synonyms.values()].some(s=>s.confirmed && s.ends.includes(a) && s.ends.includes(b));
  function choiceOptions(t,row,ids) {
    if (ids?.length!==3 || new Set(ids).size!==3) return null;
    const item=t.items.get(row.m.id);
    const english=new Set([...row.terms,...(item?.excludeEn ?? []).map(norm),
      ...row.group.forms.flatMap(f=>[f.en,...(f.alternatives??[])]).map(norm)]);
    const russian=new Set([...row.ru,...row.m.translations.map(tr=>norm(tr.ru))]);
    const options=[];
    for (const id of ids) {
      const option=t.options.get(id);
      if (!option) return null;
      let {en,ru,role}=option;
      if (option.meaningId) {
        const m=t.meanings.get(option.meaningId), tr=t.translations.get(option.translationId);
        if (!m || tr?.meaningId!==m.id || !tr.practice || sameWord(t,row.m.id,m.id)) return null;
        en=t.entries.get(m.entryId)?.en;
        ru=tr.ru;
        role=t.groups.get(m.groupId)?.role;
      }
      if (!en?.trim() || !ru?.trim() || role!==row.group.role || /[{}]/.test(en+ru) ||
          english.has(norm(en)) || russian.has(norm(ru))) return null;
      english.add(norm(en));
      russian.add(norm(ru));
      options.push({id,en,ru});
    }
    return options;
  }

  // Пригодность проверяем отдельно для каждого значения и упражнения.
  function practice(t,rows,seen,audio) {
    const no = reason=>({ready:false,reason});
    function candidate(meaningId,exerciseId,request={}) {
      const exercise=t.exercises.get(exerciseId);
      if (!exercise?.enabled) return no('disabled');
      const row=rows.get(meaningId);
      if (!row) return no('unseen');
      const {m,entry,profile:p}=row;
      if (m.disabled?.includes(exerciseId)) return no('disabledByAuthor');
      const item=t.items.get(meaningId), material=t.materials.get(exerciseId+'/'+meaningId);
      if (!material) return no(t.excluded.get(meaningId)?.reason || item?.cardsOnlyReason || 'noMaterial');
      const examples=material.exampleIds ?? item?.exampleIds ?? [];
      const pattern=entry.kind==='pattern';
      const possible=row.examples.filter(e=>seen.has(e.id) && examples.includes(e.id) && e.practice!==false &&
        (!pattern || filled(t,entry,m,e)));
      const latest=possible.sort((a,b)=>seen.get(b.id).lastSeen-seen.get(a.id).lastSeen);
      const example=request.exampleId ? possible.find(e=>e.id===request.exampleId) :
        possible.find(e=>e.id===p.savedExampleId) ?? possible.find(e=>e.id===p.lastExampleId) ?? latest[0];
      if (!example) return no('noExample');
      const pairs=exercise.mode==='pairs';
      const translations=(material.translationIds ?? item?.translationIds ?? []).filter(id=>{
        const tr=t.translations.get(id);
        return tr?.meaningId===meaningId && tr.practice && (p.additional || tr.primary) &&
          (!tr.exampleIds || tr.exampleIds.includes(example.id)) &&
          (!pairs || material.settings.translationIds.includes(id));
      });
      const translationId=request.translationId ?? translations[0];
      if ((translationId || pairs || exercise.translationCredit || exercise.mode==='card') &&
          !translations.includes(translationId)) return no('noTranslation');
      const formId=request.formId ?? item?.formId;
      if (formId && !m.formIds.includes(formId)) return no('noForm');
      if (['card','choice','pairs'].includes(exercise.mode) && formId!==item?.formId) return no('wrongForm');
      const speech=voice(row,formId,example);
      const directions=(material.settings.directions ?? exercise.directions ?? []).filter(d=>
        !d.startsWith('audio-') || (audio && speech));
      if ((request.direction && !directions.includes(request.direction)) ||
          (exercise.directions && !directions.length)) return no('noDirection');
      const options=exercise.mode==='choice' ? choiceOptions(t,row,material.settings.optionIds) : [];
      if (!options) return no('invalidChoices');
      return {ready:true,exerciseId,target:{meaningId,exampleId:example.id,formId,translationId},
        en:pattern ? example.en : t.forms.get(formId)?.en ?? row.title,
        ru:pattern ? example.ru : t.translations.get(translationId)?.ru,
        directions,translationIds:translations,voice:speech,options};
    }
    function board(boardId,exerciseId,requested) {
      const ids=t.boards.get(boardId)?.meaningIds;
      if (t.exercises.get(exerciseId)?.mode!=='pairs' || ids?.length!==5 || new Set(ids).size!==5) return no('invalidBoard');
      const picks=ids.map(id=>candidate(id,exerciseId,requested?.find(r=>r.meaningId===id)));
      if (picks.some(p=>!p.ready)) return no('incompleteBoard');
      for (const a of picks) for (const b of picks) {
        if (a===b) continue;
        const other=rows.get(b.target.meaningId);
        if (sameWord(t,a.target.meaningId,b.target.meaningId) || other.terms.includes(norm(a.en)) ||
            other.m.translations.some(tr=>norm(tr.ru)===norm(a.ru))) return no('ambiguousBoard');
      }
      return {ready:true,boardId,exerciseId,targets:picks.map(p=>p.target)};
    }
    function eligible(id,exerciseId,request) {
      const item=candidate(id,exerciseId,request);
      if (!item.ready || t.exercises.get(exerciseId).mode!=='pairs') return item;
      const boards=[...t.boards.values()].filter(b=>b.meaningIds.includes(id) &&
        board(b.id,exerciseId,[item.target]).ready).map(b=>b.id);
      return boards.length ? {...item,boards} : no('incompleteBoard');
    }
    return {eligible,board};
  }

  // Не индексируем закрытые значения даже временно. Повторные разметки сохраняют все выделения.
  function view(catalog,profile,audio=false) {
    const t=catalog.tables, seen=new Map(), byMeaning=new Map(), rows=new Map(), byLine=new Map();
    const selected=new Set(profile.selection ?? []);
    for (const record of profile.encounters) {
      const e=t.examples.get(record.id);
      if (!e?.source || e.meaningId!==record.meaningId || e.sourceId!==record.sourceId) continue;
      const line=t.lines.get(e.sourceId);
      if (!line || !highlights(line,e)) continue;
      seen.set(e.id,record);
      collect(byMeaning,e.meaningId,e);
      collect(byLine,e.sourceId,e);
    }
    for (const e of t.examples.values()) {
      if (!e.source && byMeaning.has(e.meaningId)) collect(byMeaning,e.meaningId,e);
    }
    for (const p of profile.progress) {
      const m=t.meanings.get(p.id), examples=byMeaning.get(p.id);
      if (!m || !examples) continue;
      const row=lexeme(t.entries.get(m.entryId),m,examples);
      row.profile=p;
      row.examples=examples;
      row.storyIds=unique(examples.map(e=>t.lines.get(e.sourceId)?.group));
      row.topics=unique(m.topicIds.flatMap(id=>topicPath(t.topics,id)));
      rows.set(m.id,row);
    }
    function summary(row) {
      const {m,profile:p}=row;
      return {id:m.id,entryId:m.entryId,en:row.title,kind:row.entry.kind,role:row.group.role,
        ru:label((primary(row) || row.translations[0])?.ru ?? ''),status:p.status,
        firstSeen:p.firstSeen,changedAt:p.changedAt,selected:selected.has(m.id)};
    }
    function matches(row,f) {
      const {m,profile:p}=row;
      return (!f.kind || f.kind===row.entry.kind) && (!f.role || f.role===row.group.role) &&
        (!f.status || f.status===p.status) && (!f.storyId || row.storyIds.includes(f.storyId)) &&
        (!f.topicId || row.topics.includes(f.topicId)) && (!f.selected || selected.has(m.id)) &&
        (!f.expressions || row.entry.kind!=='word') &&
        (!f.grammar?.length || f.grammar.every(g=>m.grammar?.includes(g))) &&
        (!f.features?.length || row.forms.some(form=>f.features.every(g=>form.features.includes(g))));
    }
    function search(input='',filters={}) {
      const query=norm(input), grouped=new Map();
      const sort=filters.sort || (filters.status==='studying'?'added':'en');
      for (const row of rows.values()) {
        if (!matches(row,filters)) continue;
        const rank=score(row,query);
        if (query && !rank) continue;
        const item=summary(row);
        const matchedForms=row.forms.filter(f=>[f.en,...(f.alternatives??[])].some(s=>norm(s)===query));
        if (matchedForms.length) item.formIds=matchedForms.map(f=>f.id);
        const match=query && row.entry.kind==='pattern' && row.examples.find(e=>e.source &&
          [e.en,e.ru].some(s=>s && norm(s)===query));
        if (match) item.exampleId=match.id;
        const group=grouped.get(item.entryId) ?? {id:item.entryId,kind:item.kind,en:item.en,score:rank,meanings:[]};
        group.score=Math.min(group.score,rank);
        group.meanings.push(item);
        grouped.set(group.id,group);
      }
      function compare(a,b) {
        if (sort==='recent' || sort==='oldest') {
          const first=g=>Math.min(...g.meanings.map(m=>m.firstSeen));
          return (sort==='recent'?-1:1)*(first(a)-first(b));
        }
        if (sort==='added') {
          const last=g=>Math.max(...g.meanings.map(m=>m.changedAt??0));
          return last(b)-last(a);
        }
        const language=sort.startsWith('ru')?'ru':'en';
        const text=g=>language==='ru'?g.meanings[0].ru:g.en;
        return text(a).localeCompare(text(b),language)*(sort.endsWith('-desc')?-1:1);
      }
      return [...grouped.values()].sort((a,b)=>a.score-b.score || compare(a,b) || a.en.localeCompare(b.en,'en'));
    }
    function sections() {
      const all=[...rows.values()];
      return {words:search('',{kind:'word'}).length,expressions:search('',{expressions:true}).length,
        studying:all.filter(r=>r.profile.status==='studying').length,known:all.filter(r=>r.profile.status==='known').length,
        recent:search().length,stories:unique(all.flatMap(r=>r.storyIds)),roles:unique(all.map(r=>r.group.role)),
        topics:unique(all.flatMap(r=>r.topics)).map(id=>({...t.topics.get(id)}))};
    }
    function sources(row) {
      const groups=new Map();
      for (const e of row.examples) {
        const id=e.sourceId || e.id, line=t.lines.get(id);
        const group=groups.get(id) ?? {id,source:e.source,storyId:line?.group,title:line?.title,en:line?.en??e.en,ru:line?.ru??e.ru,
          speaker:line?.speaker,say:line?.say || line?.en || e.en,highlights:[]};
        if(line)group.highlights.push(highlights(line,e));
        else group.highlights.push(...(practiceHighlights(e)??[{id:e.id,formId:e.formId,en:null,ru:null}]));
        groups.set(id,group);
      }
      for (const g of groups.values()) g.highlights.sort((a,b)=>a.en?.start-b.en?.start);
      return [...groups.values()];
    }
    function links(row) {
      const parts=[],expressions=[],synonyms=[];
      const id=row.m.id;
      for (const other of rows.values()) {
        if (row.m.parts?.some(p=>p.meaningId===other.m.id)) parts.push(summary(other));
        if (other.m.parts?.some(p=>p.meaningId===id)) expressions.push(summary(other));
      }
      for (const link of t.synonyms.values()) {
        if (!link.confirmed || !link.ends.includes(id)) continue;
        const other=rows.get(link.ends.find(x=>x!==id));
        const dir=link.directions.find(d=>d.from===id && d.show);
        if (!other || !dir) continue;
        if (dir.contextIds?.length && !row.examples.some(e=>e.source && dir.contextIds.includes(e.id))) continue;
        if (dir.translationIds?.length && !row.translations.some(tr=>dir.translationIds.includes(tr.id))) continue;
        synonyms.push(summary(other));
      }
      return {parts,expressions,synonyms};
    }
    function preview(id,exampleId,formId) {
      const row=rows.get(id);
      if (!row) return null;
      const {profile:p,examples}=row;
      const focus=examples.find(e=>e.id===(exampleId??p.savedExampleId)) ??
        examples.find(e=>e.id===p.lastExampleId) ?? examples[0];
      if (exampleId && focus.id!==exampleId) return null;
      return {exampleId:focus.id,form:row.forms.find(f=>f.id===formId)?.en,
        voice:voice(row,formId??focus.formId,focus)};
    }
    function card(id,exampleId) {
      const info=preview(id,exampleId);
      if(!info)return null;
      const row=rows.get(id),m=row.m,focus=t.examples.get(info.exampleId);
      return structuredClone({...summary(row),grammar:m.grammar??[],spellings:m.spellings??[],note:m.note,
        translations:row.translations.map(tr=>({...tr,ru:label(tr.ru)})),topics:row.topics.map(k=>t.topics.get(k)),
        forms:row.forms.map(form=>({...form,voice:voice(row,form.id),current:form.id===focus.formId})),
        voice:info.voice,exampleId:focus.id,examples:sources(row),
        meanings:[...rows.values()].filter(r=>r.m.entryId===m.entryId).map(summary),...links(row)});
    }
    function forSource(sourceId) {
      const result=new Map();
      for (const e of byLine.get(sourceId) ?? []) {
        const row=rows.get(e.meaningId);
        if (!row) continue;
        const hit=highlights(t.lines.get(sourceId),e);
        const group=result.get(e.meaningId) ?? {...summary(row),highlights:[]};
        group.highlights.push({...hit,voice:voice(row,e.formId,e)});
        result.set(e.meaningId,group);
      }
      for (const g of result.values()) g.highlights.sort((a,b)=>a.en.start-b.en.start);
      return [...result.values()].sort((a,b)=>a.highlights[0].en.start-b.highlights[0].en.start ||
        b.highlights[0].en.end-a.highlights[0].en.end);
    }
    function facets(role){
      const options=[...rows.values()].filter(r=>r.group.role===role);
      return {grammar:unique(options.flatMap(r=>r.m.grammar??[])),
        features:unique(options.flatMap(r=>r.forms.flatMap(f=>f.features??[])))};
    }
    return {search,sections,card,preview,forSource,facets,...practice(t,rows,seen,audio)};
  }
  return {norm,primary,americanVoice,lexeme,score,highlights,practiceHighlights,voice,fitsSlot,filled,choiceOptions,view};
})();
if (typeof module!=='undefined') module.exports=TownDictionary;
