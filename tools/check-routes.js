const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const engine=require('../apps/game/town-engine');
const routes=require('../tests/routes/routes.json');
const projects={goals:require('../tests/routes/goals')(),town:readTown(),'cup-town.json':M.validate(require('../tests/routes/cup-town.json')),library:require('../tests/routes/library')()};

// Сценарий сравнивает наблюдаемые последствия, не форму внутреннего сохранения.
function play({name,project,scene,history,steps}){
  const p=structuredClone(projects[project]),preset=p.testHistories?.find(h=>h.id===history);
  assert(p && M.byId(p.scenes,scene) && (!history || preset),name);
  let game=engine.createSceneTest(p,scene,null,preset),view={kind:'world'};
  const actions={
    stories(type,id){
      const next=game.storyView(type,id,view);
      if(next)view=next;
      return !!next;
    },
    begin(type,id){
      if(!game.begin(type,id))return false;
      view={kind:'dialog',type,id};return true;
    },
    advance(type,id,answer){
      assert(view.kind==='dialog' && view.type===type && view.id===id,name);
      if(!game.advance(type,id,answer))return false;
      if(!game.current(type,id))view=game.transition({kind:type==='sms'?'sms':'world'});
      return true;
    },
    openExercise(id){
      if(view.kind!=='world')return false;
      const next=game.exercise.open(id);
      if(next)view=next;
      return !!next;
    },
    shelf:delta=>game.exercise.turn(view,delta),
    select:id=>game.exercise.select(view,id),
    confirm(){
      const next=game.exercise.confirm(view);
      if(next)view=next;
      return !!next;
    },
    control(mode){
      assert(['blocked','free'].includes(mode));
      view=game.transition(view,{blocked:mode==='blocked'});return true;
    },
    leave(){view=game.transition({kind:'world'},{leaving:view});return true;},
    restart(reorder){
      const snapshot=JSON.parse(JSON.stringify({world:game.s,view}));
      if(reorder){
        assert.equal(reorder,'reverseExercises');
        for(const location of p.scenes)for(const ex of location.exercises?.reverse()??[])ex.options.reverse();
        M.validate(p);
      }
      game=engine.create(p,snapshot.world);
      view=game.transition(game.restored(snapshot.view),{restore:true});
      return true;
    }
  };
  for(const [index,{action:[verb,...args],expect}] of steps.entries()){
    const step=name+' · шаг '+(index+1)+' · '+verb;
    assert(Object.hasOwn(actions,verb),step);
    const accepted=actions[verb](...args);
    assert.equal(accepted,expect.accepted??true,step);
    for(const [field,value] of Object.entries(expect)){
      const message=step+' · '+field;
      switch(field){
        case 'accepted':break;
        case 'scene':assert.equal(game.s.scene,value,message);break;
        case 'screen':assert.equal(view.kind,value,message);break;
        case 'attempt':{
          const panel=game.exercise.panel(view);
          assert(panel,message);
          assert.deepEqual({shelf:panel.shelf,options:panel.choices.map(c=>c.id),
            selected:panel.chosen?.id??null,feedback:panel.feedback?.en??null},value,message);
          break;
        }
        case 'result':{
          const result=game.exercise.result(view);
          assert(result,message);
          assert.deepEqual({id:view.id,origin:view.origin,quest:result.ex.quest,text:result.ex.success.en},value,message);
          break;
        }
        case 'commands':assert.deepEqual(game.s.log.map(c=>c.id),value,message);break;
        case 'goals':
          for(const [id,pending] of Object.entries(value))
            assert.deepEqual(game.goals(+id).filter(g=>!g.done).map(g=>g.quest),pending,message+' №'+id);
          break;
        case 'quests':
          for(const [id,stage] of Object.entries(value))assert.equal(game.stage(+id),stage,message+' №'+id);
          break;
        case 'sms':
          for(const [id,state] of Object.entries(value)){
            const sms=game.s.sms[id];
            assert.equal(sms?.done?'done':sms?.read?'read':sms?.delivered?'delivered':'absent',state,message+' №'+id);
          }
          break;
        case 'dialog':{
          const [type,id,node,...answers]=value,current=game.current(type,id);
          assert.deepEqual(view,{kind:'dialog',type,id},message);
          assert.equal(current?.id,node,message);
          assert.deepEqual(game.answers(current).map(a=>a.id),answers,message);
          break;
        }
        case 'available':case 'unavailable':{
          const entries=new Set(game.storyEntries().map(e=>e.type+'/'+e.id));
          for(const key of value)assert.equal(entries.has(key),field==='available',message+' · '+key);
          break;
        }
        default:assert.fail('Неизвестная проверка · '+message);
      }
    }
  }
}
for(const route of routes)play(route);
console.log('Проверены контрольные прохождения JSON · '+routes.length+'.');
