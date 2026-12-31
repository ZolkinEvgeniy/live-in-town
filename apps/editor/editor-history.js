// Один контрольный снимок текущей редакции. В стеке только изменённые
// поля и отрезки массивов. Публикация и настройки вида в него не входят.
const EditorHistory=(()=>{
  'use strict';
  const copy=structuredClone,sections=['town','dictionary','training','edits','decisions','history'];
  const content=s=>Object.fromEntries(sections.map(k=>[k,s[k]]));
  const object=x=>x!==null && typeof x==='object';
  function equal(a,b){
    if(Object.is(a,b))return true;
    if(!object(a)||!object(b)||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && equal(a[k],b[k]));
  }
  function diff(a,b,path,changes){
    if(Object.is(a,b))return;
    if(!object(a)||!object(b)||Array.isArray(a)!==Array.isArray(b)){
      changes.push({path:[...path],before:copy(a),after:copy(b)});return;
    }
    if(Array.isArray(a) && a.length!==b.length){
      let start=0,end=0;
      const limit=Math.min(a.length,b.length);
      while(start<limit && equal(a[start],b[start]))start++;
      while(end<limit-start && equal(a[a.length-end-1],b[b.length-end-1]))end++;
      changes.push({path:[...path],start,before:copy(a.slice(start,a.length-end)),after:copy(b.slice(start,b.length-end))});
      return;
    }
    for(const k of Object.keys(a)){
      path.push(k);
      if(!Object.hasOwn(b,k))changes.push({path:[...path],before:copy(a[k])});
      else diff(a[k],b[k],path,changes);
      path.pop();
    }
    for(const k of Object.keys(b))if(!Object.hasOwn(a,k))changes.push({path:[...path,k],after:copy(b[k])});
  }
  function apply(state,steps,back=false){
    const from=back?'after':'before',to=back?'before':'after';
    for(const op of back?[...steps].reverse():steps){
      let row=state;
      const path=op.path,key=path.at(-1);
      for(let i=0;i<path.length-1;i++)row=row[path[i]];
      if(op.start!=null)row[key].splice(op.start,op[from].length,...copy(op[to]));
      else if(!Object.hasOwn(op,to))delete row[key];
      else Object.defineProperty(row,key,{value:copy(op[to]),configurable:true,enumerable:true,writable:true});
    }
  }
  function create(limit=60){
    const undo=[],redo=[];
    let shadow,paths;
    function reset(state){
      shadow=copy(content(state));paths=null;undo.length=redo.length=0;
    }
    function fieldPaths(d){
      const ids=new Map(d.meanings.map(m=>[m.id,m.entryId])),map=new Map();
      for(const section of ['entries','meanings','examples','homophones'])d[section].forEach((row,i)=>{
        const id=section==='entries'?row.id:row.entryId??ids.get(row.meaningId);
        if(!map.has(id))map.set(id,[]);
        map.get(id).push([section,i]);
      });
      return map;
    }
    function record(state,{label='правку',entry,area,group,join=false,...meta}={}){
      const steps=[],last=undo.at(-1);
      const merge=group && last?.group===group && !join;
      // При вводе через запятую размер массива может меняться несколько раз.
      // Сверяемся с началом ввода, включая удалённые и заново созданные поля.
      if(merge)apply(shadow,last.steps,true);
      if(area==='field' && entry){
        paths??=fieldPaths(state.dictionary);
        for(const [section,i] of paths.get(entry)??[])
          diff(shadow.dictionary[section][i],state.dictionary[section][i],['dictionary',section,i],steps);
        diff(shadow.edits,state.edits,['edits'],steps);
      }else if(area==='town')diff(shadow.town,state.town,['town'],steps);
      else{
        paths=null;
        diff(shadow,content(state),[],steps);
      }
      if(merge)undo.pop();
      if(!steps.length)return;
      apply(shadow,steps);
      redo.length=0;
      if(join && last)last.steps.push(...steps);
      else{
        undo.push({label,group,steps,...meta});
        if(undo.length>limit)undo.shift();
      }
    }
    function replay(state,back){
      const src=back?undo:redo,dest=back?redo:undo,operation=src.at(-1);
      if(!operation)return;
      if(!equal(shadow,content(state)))throw Error('Редакция изменилась вне истории правок. Сравните копии перед восстановлением.');
      const next=copy(state);
      apply(next,operation.steps,back);
      // Не выдаём заново номера, занятые отменённым созданием.
      for(const [key,n] of Object.entries(state.town.next))next.town.next[key]=Math.max(n,next.town.next[key]??0);
      next.phase='draft';
      shadow=copy(content(next));paths=null;
      src.pop();dest.push(operation);
      return next;
    }
    function seal(){const last=undo.at(-1);if(last)delete last.group;}
    return {reset,record,replay,seal,peek:back=>(back?undo:redo).at(-1)};
  }
  return {create};
})();
if(typeof module!=='undefined')module.exports=EditorHistory;
