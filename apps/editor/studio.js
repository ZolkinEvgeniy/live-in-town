const $ = id => document.getElementById(id);
let data, revision, selected = 'welcome', dirty = false, saving = false;
const status = message => $('status').textContent = message;
const effectLabels = {'':'Перейти к шагу',coffee:'Записать кофе',tea:'Записать чай',correctCoffee:'Исправить напиток на кофе',toGo:'Записать «с собой»',receipt:'Выдать чек',correctReceipt:'Исправить подачу и выдать чек'};
function element(tag,text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}
function changed() { dirty=true; status('Есть несохранённые изменения'); }
function field(parent,title,obj,key,options) {
  const label = element('label',title), control = element(options?'select':'input');
  if (options) for (const [value,text] of options) control.add(new Option(text,value));
  control.value = obj[key] || '';
  control.oninput = () => {obj[key]=control.value; changed()};
  label.append(control); parent.append(label);
}
function button(parent,text,action) {
  const b=element('button',text);
  b.onclick=action; parent.append(b); return b;
}
function language(parent,key) {
  const line=data.lines[key];
  field(parent,'Английская фраза',line,'en');
  const more=element('details'); more.append(element('summary','Перевод, подсказка и озвучка'));
  for (const [title,prop] of [['Полный перевод','ru'],['Ключевое выражение','phrase'],['Значение выражения','meaning'],['Произнести иначе','say']]) field(more,title,line,prop);
  parent.append(more);
}
function nextId(prefix,used) {
  let i=1;
  while(used(prefix+i)) i++;
  return prefix+i;
}
function newLine() {
  const key=nextId('firstOrderLine',id=>Object.hasOwn(data.lines,id));
  data.lines[key]={en:'',phrase:'',meaning:'',ru:''};
  return key;
}
function render() {
  const n=data.nodes.find(item=>item.id===selected);
  $('steps').replaceChildren(); $('form').replaceChildren();
  for (const step of data.nodes) {
    const b=button($('steps'),data.lines[step.line].en || step.id,()=>{selected=step.id;render()});
    b.setAttribute('aria-current',String(step===n));
  }
  const form=$('form');
  form.append(element('small','ДИАЛОГ / '+n.id),element('h2','Реплика персонажа'));
  field(form,'Персонаж',n,'speaker'); language(form,n.line); field(form,'Инструкция игроку',n,'task');
  form.append(element('h2','Ответы игрока'));
  const targets=[...data.nodes.map(step=>[step.id,step.id+' · '+data.lines[step.line].en]),['receipt','Чек на стойке']];
  n.answers.forEach((a,index)=>{
    const card=element('div'); card.className='card'; card.append(element('h3','Ответ '+(index+1)));
    language(card,a.line); field(card,'Действие',a,'effect',Object.entries(effectLabels)); field(card,'Следующий шаг',a,'to',targets);
    button(card,'Убрать ответ',()=>{n.answers.splice(index,1);changed();render()}); form.append(card);
  });
  button(form,'+ Вариант ответа',()=>{n.answers.push({line:newLine(),effect:'',to:n.id});changed();render()});
}
$('addStep').onclick=()=>{
  const id=nextId('step',key=>data.nodes.some(n=>n.id===key));
  data.nodes.push({id,line:newLine(),speaker:'Мия',task:'Выбери ответ.',answers:[{line:newLine(),to:'welcome',effect:''}]});
  selected=id;changed();render();
};
async function save() {
  if (saving) return false;
  saving=true;
  document.querySelector('main').inert=true;
  try {
    const r=await fetch('/api/dialog',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,revision})});
    if (!r.ok) throw Error(await r.text());
    revision=(await r.json()).revision;dirty=false;render();status('Проверено и сохранено');return true;
  } catch(e) {status(e.message);return false}
  finally {saving=false;document.querySelector('main').inert=false}
}
function preview() {document.querySelector('iframe').src='/game/?step='+encodeURIComponent(selected)}
$('save').onclick=save;
$('play').onclick=async()=>{if (!dirty || await save()) preview()};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
(async()=>{
  const result=await fetch('/api/dialog');
  if(!result.ok) throw Error(await result.text());
  ({data,revision}=await result.json()); render();preview();
})().catch(e=>status(e.message));

