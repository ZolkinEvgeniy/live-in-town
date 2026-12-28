(() => {
  'use strict';
  const R = EditorReference, ref = editorLexicon, $ = id => document.getElementById(id);
  const storageKey = 'town.editor.reference.en-US.v1';
  const origins = {project:'Из проекта', reference:'Из справочника', saved:'Подтверждено'};
  const synth = window.speechSynthesis;
  const fragment = new URLSearchParams(location.hash.slice(1));
  let revision, saved, catalog, current, dirty = false, onlySaved = false;
  const node = (tag,text,cls) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  };
  function message(text,ok=false) {
    $('message').textContent = text;
    $('message').className = ok ? 'ok' : '';
  }
  function changed() {
    dirty = true;
    $('reset').disabled = false;
    message('Есть неподтверждённые правки.');
  }
  function canLeave() {
    return !dirty || confirm('В этой карточке есть правки. Перейти без их сохранения?');
  }
  function button(text,action) {
    const b = node('button',text);
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function input(label,value,onEdit) {
    const el = node('input');
    el.setAttribute('aria-label',label);
    el.placeholder = label;
    el.value = value || '';
    el.oninput = () => {onEdit(el.value); changed();};
    return el;
  }
  function label(title,el) {
    const l = node('label',title);
    l.append(el);
    return l;
  }
  function select(choices,value,action) {
    const s = node('select');
    for (const [k,v] of choices) s.add(new Option(v,k));
    s.value = value;
    s.onchange = () => {action(s.value); changed();};
    return s;
  }
  function say(form,voice) {
    const english = R.americanVoice(synth?.getVoices() || []);
    if (!english) return message('Голос en-US недоступен. Проверьте системные голоса и попробуйте снова.');
    const text = voice?.say?.trim() || form.trim();
    if (!text) return message('Сначала введите английское написание.');
    const u = new SpeechSynthesisUtterance(text);
    u.voice = english;
    u.lang = 'en-US';
    u.rate = .9;
    u.onerror = e => {
      if (!['canceled','interrupted'].includes(e.error)) message('Озвучка недоступна.');
    };
    synth.cancel();
    synth.speak(u);
    message('en-US · ' + text,true);
  }
  function voiceInput(v,field,placeholder) {
    const el = input(placeholder,v[field],value=>{
      v[field] = value;
      // Одинаковое произношение может быть связано с несколькими строками.
      for (const other of $('entry').querySelectorAll('[data-voice]')) {
        if (other.dataset.voice===v.id && other.dataset.field===field && other!==el) other.value=value;
      }
    });
    el.dataset.voice=v.id;
    el.dataset.field=field;
    return el;
  }
  function soundButton(form,v) {
    const b = button('▶',()=>say(form.en,v));
    b.setAttribute('aria-label','Прослушать ' + form.en);
    b.title = 'Прослушать голосом en-US';
    return b;
  }
  function renderForms() {
    const {entry,group,m} = current, box = $('forms');
    box.replaceChildren();
    const head = node('div',undefined,'form-line headings');
    for (const title of ['Использовать','Написание','Транскрипция','Текст для TTS','Звук']) head.append(node('span',title));
    box.append(head);
    if (!group.forms.length) {
      const row = node('div',undefined,'form-line');
      const v = R.get(entry.voices,m.voiceId);
      row.append(node('span','Выражение'),node('b',entry.en),voiceInput(v,'ipa','Транскрипция'),
        voiceInput(v,'say','Текст для TTS'),soundButton(entry,v));
      box.append(row);
    }
    for (const f of group.forms) {
      const row = node('div',undefined,'form-line');
      const use = node('input');
      use.type = 'checkbox';
      use.checked = m.formIds.includes(f.id);
      use.onchange = () => {
        if (use.checked) m.formIds.push(f.id);
        else m.formIds = m.formIds.filter(id=>id!==f.id);
        changed();
      };
      const caption = node('label');
      caption.append(use,R.labels[f.features.join(' ')] || f.features.join(' '));
      const v = R.get(entry.voices,f.voiceId);
      const word = input('Написание',f.en,val=>{f.en=val;});
      row.append(caption,word,voiceInput(v,'ipa','Транскрипция'),voiceInput(v,'say','Текст для TTS'),soundButton(f,v));
      box.append(row);
      if (f.alternatives?.length) box.append(node('div','Другие написания · ' + f.alternatives.join(', '),'muted'));
    }
  }
  function renderCard() {
    const box = $('entry');
    box.replaceChildren();
    $('footer').hidden = !current;
    if (!current) {
      box.append(node('h3','Выберите запись'),node('p','Если нужного слова нет, добавьте его вручную. Формы будут пустыми до заполнения.'));
      return;
    }
    const {entry,group,m} = current;
    const origin = catalog.rows.find(r=>r.m.id===m.id)?.origin;
    const title = node('div',undefined,'row');
    const name = node('div',undefined,'headword');
    const play = button('▶',()=>say(entry.en,R.get(entry.voices,m.voiceId)));
    play.setAttribute('aria-label','Прослушать значение');
    name.append(node('h2',entry.en),play);
    title.append(name,node('span',origins[origin] || 'Новая запись','badge'));
    box.append(node('small',R.roles[group.role].toUpperCase()),title);
    const baseIds = new Set([m.voiceId,...entry.groups.flatMap(g=>g.forms)
      .filter(f=>R.norm(f.en)===R.norm(entry.en)).map(f=>f.voiceId)]);
    const voices = entry.voices.filter(v=>baseIds.has(v.id));
    if (new Set(voices.map(v=>v.ipa+' '+(v.say || ''))).size>1) {
      const options = voices.map(v=>[v.id,(v.ipa || 'Без транскрипции')+' · '+(v.say || entry.en)]);
      const picker = label('Произношение значения',select(options,m.voiceId,id=>{m.voiceId=id;}));
      picker.className='voice-select';
      box.append(picker);
    }
    const fields = node('div',undefined,'inputs');
    const main = R.primary(m);
    fields.append(label('Основной перевод',input('Перевод на русский',main.ru,val=>{main.ru=val;})));
    const topics = ref.topics.map(t=>[t.id,t.name]);
    fields.append(label('Тема',select([['','Без темы'],...topics],m.topicIds[0] || '',value=>{
      m.topicIds=[...new Set([value,...m.topicIds.slice(1)].filter(Boolean))];
    })));
    box.append(fields);
    if (m.translations.length>1) box.append(node('p','Дополнительные переводы · ' +
      m.translations.filter(t=>!t.primary).map(t=>t.ru).join(', '),'muted'));
    if (m.note) box.append(node('p',m.note,'sound-note'));
    if (m.grammar?.includes('contraction')) box.append(node('p','Сокращённая форма','muted'));
    if (group.role==='noun' || ['adjective','adverb'].includes(group.role)) {
      const choices = group.role==='noun' ?
        [['','Без ограничения'],['countable','Исчисляемое'],['uncountable','Неисчисляемое']] :
        [['','Сравнение допустимо'],['nonGradable','Без степеней сравнения']];
      const keys = choices.map(([k])=>k);
      const grammar = (m.grammar || []).find(g=>keys.includes(g));
      box.append(label('Грамматика значения',select(choices,grammar || '',value=>{
        m.grammar=(m.grammar || []).filter(g=>!keys.includes(g));
        if (value) m.grammar.push(value);
        m.formIds=R.autoForms(current);
        renderForms();
      })));
    }
    const controls = node('div',undefined,'row group');
    controls.append(node('h3','Формы и произношение'),button('Вернуть автовыбор',()=>{
      m.formIds=R.autoForms(current);
      renderForms();
      changed();
    }));
    box.append(controls,node('p','Галочки действуют только для этого значения. Написание и произношение форм общие для группы. Без текста для TTS звучит сама форма.','muted'));
    const container = node('div');
    container.id='forms';
    box.append(container);
    renderForms();
    const add = node('div',undefined,'add');
    const feature = select(Object.entries(R.labels),'base',()=>{});
    feature.onchange = null;
    feature.setAttribute('aria-label','Тип новой формы');
    add.append(feature,button('+ Добавить форму',()=>{
      R.addForm(current,feature.value);
      renderForms();
      changed();
      $('forms').lastElementChild.querySelector('input:not([type=checkbox])').focus();
    }));
    box.append(add);
    $('save-entry').textContent = origin==='saved' ? 'Сохранить правки' : 'Подтвердить';
    $('reset').disabled = !origin && !dirty;
    message('');
  }
  function open(row) {
    synth?.cancel();
    current = row ? R.draft(row,ref) : null;
    dirty = false;
    renderCard();
  }
  function results(auto=false) {
    const list = $('results');
    const rows = catalog.search($('query').value,$('role').value,onlySaved);
    if (auto && !dirty) open(rows[0]?.score===4 ? null : rows[0]);
    $('count').textContent = 'Значений · ' + rows.length;
    $('download').disabled = !saved.meanings.length;
    $('stats').textContent = 'Записей в справочнике · ' + ref.entries.length + '    /    Подтверждено · ' + saved.meanings.length;
    list.replaceChildren();
    if (!rows.length) list.append(node('p',onlySaved?'В подборке нет совпадений.':'Нет совпадений. Доступен ручной ввод.','muted'));
    for (const row of rows) {
      const b = button('',()=>{
        if (current?.m.id===row.m.id || !canLeave()) return;
        open(row);
        for (const el of list.children) el.removeAttribute('aria-current');
        b.setAttribute('aria-current','true');
      });
      b.append(node('b',row.entry.en),node('span',R.roles[row.group.role]+' · '+R.primary(row.m).ru));
      if (row.origin==='saved') b.append(node('span','✓ Подтверждено'));
      if (row.m.id===current?.m.id) b.setAttribute('aria-current','true');
      list.append(b);
    }
  }
  function filter(only) {
    onlySaved = only;
    $('all').setAttribute('aria-pressed',String(!only));
    $('mine').setAttribute('aria-pressed',String(only));
    results(true);
  }
  function showLine() {
    const text=fragment.get('line');
    if (!text) return;
    const box=$('line');
    box.hidden=false;
    box.replaceChildren(node('small','ФРАГМЕНТЫ РЕПЛИКИ'),node('p',text));
    const seen=new Set();
    for (const {en} of catalog.recognize(text)) {
      const key=R.norm(en);
      if (seen.has(key)) continue;
      seen.add(key);
      box.append(button(en,()=>{
        if (!canLeave()) return;
        dirty=false;
        $('query').value=en;
        $('role').value='';
        filter(false);
      }));
    }
    if (!seen.size) box.append(node('span','Знакомых фрагментов нет. Можно добавить запись вручную.'));
  }
  $('save-entry').onclick = () => {
    try {
      const next = R.confirmEntry(saved,current,ref.topics);
      if (localStorage.getItem(storageKey)!==revision) throw Error('Подборка изменилась в другой вкладке. Сохраните копию своих правок перед обновлением страницы.');
      const text = JSON.stringify(next);
      localStorage.setItem(storageKey,text);
      revision = text;
      saved = next;
      catalog = R.catalog(ref,saved);
      showLine();
      const mid = current.m.id;
      open(catalog.rows.find(r=>r.m.id===mid));
      $('query').value=current.entry.en;
      if ($('role').value!==current.group.role) $('role').value='';
      results();
      const incomplete = current.entry.voices.some(v=>!v.ipa);
      message(incomplete?'Подтверждено. Есть формы без транскрипции.':'Запись подтверждена и сохранена в браузере.',!incomplete);
    } catch (e) {message(e.message);}
  };
  $('reset').onclick = () => {
    if (!canLeave()) return;
    open(catalog.rows.find(r=>r.m.id===current.m.id));
    results();
  };
  $('download').onclick = () => {
    const link=node('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(saved,null,2)+'\n'],{type:'application/json'}));
    link.download='dictionary-approved.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  const existing = () => catalog.rows.find(r=>R.norm(r.entry.en)===R.norm($('lemma').value))?.entry;
  $('lemma').oninput = () => {
    $('existing').textContent=existing()?'Написание уже есть. Новое значение получит собственный ID в этой записи.':'';
  };
  $('create').onclick = () => {
    if (!canLeave()) return;
    $('lemma').value=$('query').value;
    $('new-role').value=$('role').value;
    $('lemma').oninput();
    $('new').showModal();
  };
  $('cancel').onclick=()=>$('new').close();
  $('new-form').onsubmit = ev => {
    ev.preventDefault();
    try {
      current=R.manual($('lemma').value,$('new-role').value,existing());
      $('new').close();
      dirty=true;
      renderCard();
      results();
      $('entry').querySelector('input').focus();
    } catch (e) {$('existing').textContent=e.message;}
  };
  for (const [key,label] of Object.entries(R.roles)) {
    for (const id of ['role','new-role']) $(id).add(new Option(label,key));
  }
  $('all').onclick=()=>filter(false);
  $('mine').onclick=()=>filter(true);
  $('query').oninput=()=>results(true);
  $('role').onchange=()=>results(true);
  window.addEventListener('beforeunload',event=>{
    if (dirty) {event.preventDefault(); event.returnValue='';}
  });
  try {
    revision=localStorage.getItem(storageKey);
    saved=revision ? JSON.parse(revision) : R.empty();
    catalog=R.catalog(ref,saved);
    showLine();
    $('query').value=fragment.get('q') || new URLSearchParams(location.search).get('q') || '';
    const first = catalog.search($('query').value)[0];
    if ($('query').value) open(first?.score===4 ? null : first);
    else if (fragment.get('line')) open(null);
    else open(catalog.rows.find(r=>r.m.id==='go.sense'));
    results();
    $('results').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
  } catch (e) {message('Не удалось открыть подборку. '+e.message);}
})();
