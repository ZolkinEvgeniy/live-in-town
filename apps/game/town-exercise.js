// Сцена определяет место, факт — сюжетное последствие. Попытка принадлежит игре.
const TownExercise=(()=>{
  'use strict';
  function create({state,scenes,test,stage,finish,paused,begin,canFinish}){
    const games=new Map(),locations=new Map();
    for(const scene of scenes){
      const rows=[...scene.exercises??[]].sort((a,b)=>a.id-b.id);
      locations.set(scene.id,rows);
      for(const ex of rows)games.set(ex.id,{scene:scene.id,ex});
    }
    function visible(ex,scene){
      const condition=ex.visibleWhen??ex.when;
      return canFinish(ex) && stage(ex.quest)!=='done' && (!condition || test(condition,scene));
    }
    function available(id,scene=state.scene){
      const row=games.get(id);
      if(row?.scene!==scene)return null;
      const {ex}=row;
      return visible(ex,scene) && (!ex.when || test(ex.when,scene))?ex:null;
    }
    function list(scene=state.scene){
      return (locations.get(scene)??[]).filter(ex=>visible(ex,scene)).map(ex=>({
        ex,enabled:Boolean(available(ex.id,scene)),resume:Boolean(saved(ex))
      }));
    }
    function saved(ex){
      const attempt=state.exerciseAttempts?.[ex.id];
      return attempt?.quest===ex.quest?attempt:null;
    }
    const size=ex=>ex.shelfSize??ex.options.length;
    const count=ex=>Math.ceil(ex.options.length/size(ex));
    const validShelf=(ex,shelf)=>Number.isInteger(shelf) && shelf>=0 && shelf<count(ex);
    function clearChoice(attempt){
      delete attempt.option;
      attempt.wrong=false;
    }
    function turnTo(ex,attempt,shelf){
      attempt.shelf=shelf;
      attempt.anchor=ex.options[shelf*size(ex)].id;
    }
    // После правки полку находим сначала по выбору, затем по первому видимому предмету.
    function normalize(ex,attempt){
      const index=ex.options.findIndex(o=>o.id===attempt.option);
      const anchor=index<0?ex.options.findIndex(o=>o.id===attempt.anchor):index;
      turnTo(ex,attempt,anchor<0?0:Math.floor(anchor/size(ex)));
      if(index<0)clearChoice(attempt);
      else if(ex.options[index].correct)attempt.wrong=false;
    }
    function reset(leaving=false){
      for(const [key,attempt] of Object.entries(state.exerciseAttempts??{})){
        if(paused?.has(Number(key)))continue;
        const ex=games.get(Number(key))?.ex;
        if(ex && saved(ex) && !canFinish(ex))continue;
        if(!ex || !saved(ex) || stage(ex.quest)==='done' || (!attempt.bookmarked && ex.onExit==='restart'))
          delete state.exerciseAttempts[key];
        else{
          normalize(ex,attempt);
          if(leaving)attempt.suspended=true;
        }
      }
    }
    function open(id,bookmarked=false){
      const ex=available(id);
      if(!ex)return null;
      // В одной сцене управление принадлежит только последней открытой игре.
      for(const other of locations.get(state.scene)){
        const prior=saved(other);
        if(other.id!==id && prior)prior.suspended=true;
      }
      const attempt=saved(ex)??{quest:ex.quest};
      normalize(ex,attempt);
      delete attempt.suspended;
      if(bookmarked)attempt.bookmarked=true;
      (state.exerciseAttempts??={})[id]=attempt;
      begin?.(ex);
      return {kind:'exercise',id,origin:state.scene,quest:ex.quest};
    }
    function active(view){
      if(view?.kind!=='exercise' || view.origin!==state.scene)return null;
      const ex=available(view.id),attempt=ex && saved(ex);
      if(!attempt || attempt.suspended || view.quest!==ex.quest)return null;
      return {ex,attempt};
    }
    function panel(view){
      const current=active(view);
      if(!current)return null;
      const {ex,attempt:{shelf,option,wrong}}=current;
      const start=shelf*size(ex),choices=ex.options.slice(start,start+size(ex));
      const chosen=choices.find(o=>o.id===option);
      return {ex,shelf,shelves:count(ex),choices,chosen,
        previous:shelf>0,next:shelf+1<count(ex),feedback:wrong?(chosen?.reaction??ex.wrong):null};
    }
    function turn(view,delta){
      const current=active(view);
      if(!current || (delta!==1 && delta!==-1))return false;
      const {ex,attempt}=current;
      if(!validShelf(ex,attempt.shelf+delta))return false;
      turnTo(ex,attempt,attempt.shelf+delta);
      clearChoice(attempt);
      return true;
    }
    function select(view,id){
      if(!panel(view)?.choices.some(o=>o.id===id))return false;
      const attempt=state.exerciseAttempts[view.id];
      attempt.option=id;
      attempt.wrong=false;
      return true;
    }
    function confirm(view){
      const selection=panel(view);
      if(!selection?.chosen)return null;
      const {ex,chosen}=selection;
      if(!chosen.correct){
        state.exerciseAttempts[view.id].wrong=true;
        return view;
      }
      const result={kind:'handoff',id:ex.id,origin:state.scene,quest:ex.quest,option:chosen.id};
      finish(ex);
      delete state.exerciseAttempts[ex.id];
      return result;
    }
    function result(view){
      if(view?.kind!=='handoff')return null;
      const row=games.get(view.id),ex=row?.ex;
      if(!ex || row.scene!==view.origin || view.quest!==ex.quest || stage(ex.quest)!=='done' || ex.destination!==state.scene)return null;
      return {ex,reaction:ex.options.find(o=>o.id===view.option && o.correct)?.reaction??null};
    }
    function leave(view,bookmark=false){
      const current=active(view);
      if(!current)return;
      const {ex,attempt}=current;
      if(bookmark)attempt.bookmarked=true;
      else if(ex.onExit==='restart'){
        delete state.exerciseAttempts[ex.id];
        return;
      }
      attempt.suspended=true;
    }
    return {list,open,panel,turn,select,confirm,result,leave,reset};
  }
  return {create};
})();
if(typeof module!=='undefined')module.exports=TownExercise;
