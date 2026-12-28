// Справочник предлагает данные. Только confirmEntry меняет состав рабочей подборки.
const EditorReference = (() => {
  const roles = {
    noun:'Существительное', verb:'Глагол', adjective:'Прилагательное', adverb:'Наречие',
    pronoun:'Местоимение', determiner:'Определитель или артикль', numeral:'Числительное',
    preposition:'Предлог', conjunction:'Союз', particle:'Частица', interjection:'Междометие',
    phrase:'Выражение', clause:'Фраза'
  };
  const labels = {
    base:'Основная форма', singular:'Ед. число', plural:'Мн. число', mass:'Неисчисляемое',
    infinitive:'Начальная форма', 'present third singular':'3-е лицо, ед. ч.',
    presentParticiple:'Форма на -ing', past:'Прошедшее время', pastParticiple:'Причастие прош. вр.',
    comparative:'Сравнительная', superlative:'Превосходная', modal:'Модальная форма',
    object:'Объектная форма', beforeVowelSound:'Перед гласным звуком',
    'present first singular':'Наст. вр. · I', 'present nonThirdExceptI':'Наст. вр. · you, we, they',
    'past firstOrThird singular':'Прош. вр. · I, he, she, it', 'past pluralOrSecond':'Прош. вр. · you, we, they',
    'infinitive pronounObject':'С местоимением'
  };
  const fields = {
    noun:['singular','plural'],
    verb:['infinitive','present third singular','past','pastParticiple','presentParticiple'],
    adjective:['base','comparative','superlative'], adverb:['base','comparative','superlative'],
    pronoun:['base','object']
  };
  const norm = s => s.normalize('NFC').trim().replace(/[‘’]/g,"'").replace(/\s+/gu,' ').toLowerCase().replace(/[!?.,;:]+$/u,'');
  const get = (list,id) => list.find(x => x.id === id);
  const primary = m => m.translations.find(t => t.primary);
  const copy = v => structuredClone(v);
  const uid = () => 'local.' + crypto.randomUUID();
  function store(list,obj) {
    const index = list.findIndex(o => o.id === obj.id);
    if (index < 0) list.push(copy(obj));
    else list[index] = copy(obj);
  }
  function empty() {
    return {version:1, locale:'en-US', topics:[], entries:[], meanings:[], examples:[], synonyms:[], homophones:[]};
  }
  function catalog(reference, saved) {
    const entries = new Map(reference.entries.map(e => [e.id,copy(e)]));
    for (const e of saved.entries) {
      const current = entries.get(e.id);
      if (!current) entries.set(e.id,copy(e));
      else {
        for (const group of e.groups) store(current.groups,group);
        for (const voice of e.voices) store(current.voices,voice);
      }
    }
    const meanings = new Map(reference.meanings.map(m => [m.id,m]));
    const confirmed = new Set(), project = new Set(reference.projectIds);
    for (const m of saved.meanings) {
      meanings.set(m.id,m);
      confirmed.add(m.id);
    }
    const rows = [];
    for (const m of meanings.values()) {
      const entry = entries.get(m.entryId);
      const group = get(entry.groups,m.groupId);
      const forms = group.forms.filter(f => m.formIds.includes(f.id));
      const origin = confirmed.has(m.id) ? 'saved' : project.has(m.id) ? 'project' : 'reference';
      const terms = [entry.en,...(m.spellings || []),...forms.flatMap(f=>[f.en,...(f.alternatives || [])])];
      rows.push({entry,group,m,origin,terms:[...new Set(terms.map(norm))],ru:m.translations.map(t=>norm(t.ru))});
    }
    function search(input,role='',onlySaved=false) {
      const query = norm(input);
      const found = [];
      for (const row of rows) {
        if ((role && row.group.role !== role) || (onlySaved && row.origin !== 'saved')) continue;
        const {terms,ru} = row;
        const score = !query ? 0 : terms[0]===query ? 1 : terms.includes(query) ? 2 :
          ru.includes(query) ? 3 : terms.some(t=>t.startsWith(query)) ? 4 :
          ru.some(t=>t.includes(query)) ? 5 : 0;
        if (query && !score) continue;
        found.push({...row,score});
      }
      return found.sort((a,b)=>a.score-b.score ||
        (a.origin==='saved'?0:a.origin==='project'?1:2)-(b.origin==='saved'?0:b.origin==='project'?1:2) ||
        a.entry.en.localeCompare(b.entry.en,'en'));
    }
    // Ищем одновременно целые выражения и вложенные слова. Позиции относятся
    // к исходному тексту, в том числе при повторе одного и того же фрагмента.
    function recognize(text) {
      const terms = new Map(), matches = [];
      let longest = 1;
      for (const row of rows) for (const term of row.terms) {
        if (!terms.has(term)) terms.set(term,[]);
        terms.get(term).push(row);
        longest = Math.max(longest,term.split(' ').length);
      }
      const tokens = [...text.matchAll(/\p{L}+(?:[-'’‘]\p{L}+)*/gu)];
      for (let i=0; i<tokens.length; i++) {
        const start = tokens[i].index;
        for (let j=i; j<Math.min(tokens.length,i+longest); j++) {
          const end = tokens[j].index + tokens[j][0].length;
          const en = text.slice(start,end);
          const found = terms.get(norm(en)) || [];
          for (const row of found) matches.push({row,start,end,en});
        }
      }
      return matches.sort((a,b)=>a.start-b.start || b.end-a.end);
    }
    return {rows,search,recognize};
  }

  function draft(row,reference) {
    const {entry,group,m} = copy(row);
    const original = get(reference.meanings,m.id);
    const defaults = original?.formIds || group.forms.map(f=>f.id);
    return {entry,group,m,defaults:[...defaults],originalGrammar:original?.grammar || m.grammar || []};
  }

  function addForm(d,feature,en='') {
    const id = uid(), voiceId = uid();
    d.entry.voices.push({id:voiceId});
    d.group.forms.push({id,en,features:feature.split(' '),voiceId});
    d.m.formIds.push(id);
    return id;
  }
  function manual(text,role,existing) {
    const en = text.trim().replace(/\s+/gu,' ');
    if (!en || !roles[role]) throw Error('Введите слово и выберите часть речи.');
    const entry = existing ? copy(existing) :
      {id:uid(),kind:en.includes(' ')?'phrase':'word',en,groups:[],voices:[]};
    let group = entry.groups.find(g=>g.role===role);
    const newGroup = !group;
    if (!group) {
      group = {id:uid(),role,forms:[]};
      entry.groups.push(group);
    }
    const m = {id:uid(),entryId:entry.id,groupId:group.id,formIds:group.forms.map(f=>f.id),
      topicIds:[],translations:[{id:uid(),ru:'',primary:true,display:true,practice:true}]};
    const d = {entry,group,m,defaults:[],originalGrammar:[]};
    if (newGroup) (fields[role]||['base']).forEach((feature,i)=>addForm(d,feature,i?'':en));
    m.voiceId = group.forms[0]?.voiceId || entry.voices[0]?.id;
    d.defaults = [...m.formIds];
    return d;
  }
  function autoForms(d) {
    const grammar = d.m.grammar || [];
    const changed = !grammar.every(g=>d.originalGrammar.includes(g)) ||
      !d.originalGrammar.every(g=>grammar.includes(g));
    return d.group.forms.filter(f=>{
      const has = flag=>f.features.includes(flag);
      if (grammar.includes('uncountable') && has('plural')) return false;
      if (grammar.includes('nonGradable') && (has('comparative') || has('superlative'))) return false;
      if (changed && grammar.includes('countable') && has('plural')) {
        return !d.group.forms.some(o=>o.id!==f.id && o.features.includes('plural')) || d.defaults.includes(f.id);
      }
      return d.defaults.includes(f.id);
    }).map(f=>f.id);
  }
  function confirmEntry(saved,d,topics) {
    const {entry,group,m} = copy(d), result = copy(saved);
    const main = primary(m);
    main.ru = main.ru.trim();
    if (!main.ru) throw Error('Укажите основной перевод.');
    if (m.translations.some(t=>t!==main && norm(t.ru)===norm(main.ru))) {
      throw Error('Основной перевод совпал с дополнительным.');
    }
    for (const form of group.forms) {
      form.en = form.en.trim();
      if (!form.en && !form.id.startsWith('local.')) {
        throw Error('Укажите написание формы или снимите отметку, оставив написание в общей группе.');
      }
    }
    group.forms = group.forms.filter(f=>f.en);
    m.formIds = m.formIds.filter(id=>get(group.forms,id));
    if (entry.kind==='word' && !m.formIds.length) throw Error('Выберите хотя бы одну заполненную форму.');
    for (const other of saved.meanings) {
      if (other.id!==m.id && other.groupId===m.groupId && other.formIds.some(id=>!get(group.forms,id))) {
        throw Error('Эта форма нужна другому значению. Снимите отметку у текущего значения.');
      }
    }
    const stored = get(result.entries,entry.id) || {id:entry.id,en:entry.en,kind:entry.kind,groups:[],voices:[]};
    const refs = new Set([m.voiceId,...group.forms.map(f=>f.voiceId)].filter(Boolean));
    for (const ref of refs) {
      const voice = get(entry.voices,ref);
      if (!voice) throw Error('Укажите произношение для каждой формы.');
      for (const name of ['ipa','say']) {
        if (voice[name]?.trim()) voice[name]=voice[name].trim();
        else delete voice[name];
      }
      store(stored.voices,voice);
    }
    store(stored.groups,group);
    store(result.entries,stored);
    store(result.meanings,m);
    for (const topicId of m.topicIds) {
      const topic = get(topics,topicId);
      if (topic.parentId) store(result.topics,get(topics,topic.parentId));
      store(result.topics,topic);
    }
    return result;
  }
  function americanVoice(voices) {
    return voices.find(v=>/^en[-_]US$/i.test(v.lang)) || null;
  }
  return {roles,labels,fields,norm,get,primary,empty,catalog,draft,manual,addForm,autoForms,confirmEntry,americanVoice};
})();
if (typeof module !== 'undefined') module.exports = EditorReference;
