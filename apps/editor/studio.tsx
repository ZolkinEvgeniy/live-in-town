import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';

type Phrase = {en:string; ru:string; phrase:string; meaning:string; say?:string; voice?:string};
const actions = {'':'Перейти к шагу',coffee:'Записать кофе',tea:'Записать чай',correctCoffee:'Исправить напиток на кофе',toGo:'Записать «с собой»',receipt:'Выдать чек',correctReceipt:'Исправить подачу и выдать чек'};
type Answer = {line:string; effect:keyof typeof actions; to:string};
type Step = {id:string; speaker:string; task:string; line:string; answers:Answer[]};
type Dialog = {version:number; lines:Record<string,Phrase>; nodes:Step[]};
type Snapshot = {data:Dialog; revision:string};

function PhraseFields({line,onChange}:{line:Phrase;onChange:(key:keyof Phrase,value:string)=>void}) {
  function input(key:keyof Phrase,title:string) {
    return <label key={key}>{title}<input value={line[key]||''} onChange={e=>onChange(key,e.target.value)}/></label>;
  }
  return <>{input('en','Английская фраза')}<details><summary>Перевод, подсказка и озвучка</summary>
    {input('ru','Полный перевод')}{input('phrase','Ключевое выражение')}{input('meaning','Значение выражения')}{input('say','Произнести иначе')}
  </details></>;
}

function allocate(prefix:string, exists:(id:string)=>boolean) {
  let i=1;
  while(exists(prefix+i)) i++;
  return prefix+i;
}
function addPhrase(d:Dialog) {
  const id=allocate('firstOrderLine',key=>key in d.lines);
  d.lines[id]={en:'',ru:'',phrase:'',meaning:''};
  return id;
}
function Editor({initial}:{initial:Snapshot}) {
  const [doc,setDoc]=useState(initial.data), [revision,setRevision]=useState(initial.revision);
  const [selected,select]=useState('welcome'), [dirty,setDirty]=useState(false);
  const [saving,setSaving]=useState(false), [status,message]=useState('');
  const [preview,setPreview]=useState({step:'welcome',run:0});
  const step=doc.nodes.find(n=>n.id===selected)!;
  useEffect(()=>{
    function warn(e:BeforeUnloadEvent){if(dirty){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  function edit(change:(draft:Dialog,n:Step)=>void) {
    const draft:Dialog=structuredClone(doc);
    change(draft,draft.nodes.find(n=>n.id===selected)!);
    setDoc(draft);setDirty(true);message('Есть несохранённые изменения');
  }
  function phrase(id:string) {
    return <PhraseFields line={doc.lines[id]} onChange={(key,value)=>edit(d=>{d.lines[id][key]=value})}/>;
  }
  async function save() {
    setSaving(true);
    try {
      const r=await fetch('/api/dialog',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:doc,revision})});
      if(!r.ok) throw Error(await r.text());
      setRevision((await r.json()).revision);setDirty(false);message('Проверено и сохранено');return true;
    } catch(error){message(String(error));return false}
    finally{setSaving(false)}
  }
  return <><aside><small>СТАРЫЙ ГОРОД / КАФЕ</small><h2>Первый заказ</h2>
    <nav>{doc.nodes.map(n=><button disabled={saving} key={n.id} aria-current={n.id===selected} onClick={()=>select(n.id)}>{doc.lines[n.line].en||n.id}</button>)}</nav>
    <button disabled={saving} onClick={()=>{
      const id=allocate('step',key=>doc.nodes.some(n=>n.id===key));
      edit(d=>{d.nodes.push({id,line:addPhrase(d),speaker:'Мия',task:'Выбери ответ.',answers:[{line:addPhrase(d),effect:'',to:'welcome'}]})});select(id);
    }}>+ Новый шаг</button></aside>
    <section><fieldset disabled={saving} style={{border:0,padding:0,margin:0}} key={selected}>
    <small>ДИАЛОГ / {selected}</small><h2>Реплика персонажа</h2>
    <label>Персонаж<input value={step.speaker} onChange={e=>edit((_,n)=>{n.speaker=e.target.value})}/></label>
    {phrase(step.line)}<label>Инструкция игроку<input value={step.task} onChange={e=>edit((_,n)=>{n.task=e.target.value})}/></label>
    <h2>Ответы игрока</h2>{step.answers.map((a,i)=><div className="card" key={a.line+':'+i}><h3>Ответ {i+1}</h3>{phrase(a.line)}
    <label>Действие<select value={a.effect} onChange={e=>edit((_,n)=>{n.answers[i].effect=e.target.value as Answer['effect']})}>
    {Object.entries(actions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label>Следующий шаг<select value={a.to} onChange={e=>edit((_,n)=>{n.answers[i].to=e.target.value})}>
    {doc.nodes.map(n=><option key={n.id} value={n.id}>{n.id} · {doc.lines[n.line].en}</option>)}<option value="receipt">Чек на стойке</option></select></label>
    <button onClick={()=>edit((_,n)=>{n.answers.splice(i,1)})}>Убрать ответ</button></div>)}
    <button onClick={()=>edit((d,n)=>{n.answers.push({line:addPhrase(d),effect:'',to:n.id})})}>+ Вариант ответа</button></fieldset>
    <footer><button className="primary" disabled={saving} onClick={save}>Сохранить и проверить</button><span id="status" role="status">{status}</span></footer></section>
    <aside className="preview"><h2>В игре</h2><button disabled={saving} onClick={async()=>{if(!dirty||await save())setPreview(p=>({step:selected,run:p.run+1}))}}>Пройти с этого шага ↻</button>
    <iframe key={preview.run} title="Предпросмотр игры" src={'/game/?step='+encodeURIComponent(preview.step)}/></aside></>;
}
const root=createRoot(document.querySelector('main')!);
root.render(<p>Загрузка диалога…</p>);
fetch('/api/dialog').then(async r=>{
  if(!r.ok) throw Error(await r.text());
  root.render(<Editor initial={await r.json()}/>);
}).catch(error=>root.render(<p role="alert">{String(error)}</p>));

