const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const E=require('../apps/game/town-engine');

const p=readTown(),scene=M.byId(p.scenes,9),ex=scene.exercises[0];
const start=()=>E.createSceneTest(p,9,null,p.testHistories.find(h=>h.id==='recipe-requested'));
const world={kind:'world'};
ex.onExit='resume';
ex.destination=8;
M.validate(p);
{
  let game=start(),view=game.exercise.open(ex.id);
  const before=structuredClone(game.s);
  for(const delta of [-1,0,2])assert(!game.exercise.turn(view,delta));
  for(const index of [-1,0,0.5,'1',4,7])assert(!game.exercise.select(view,index));
  assert.equal(game.exercise.confirm(view),null);
  assert.equal(game.storyView('quests',52,view),null);
  assert.equal(game.transition(view),view);
  assert.deepEqual(game.s,before);
  assert(game.exercise.select(view,1));
  game.exercise.confirm(view);
  assert(game.exercise.turn(view,1));
  assert(!game.exercise.turn(view,1));
  assert(!game.exercise.panel(view).chosen);
  assert(!game.exercise.panel(view).feedback);
  assert(game.exercise.select(view,5));
  game.exercise.confirm(view);
  const panel=game.exercise.panel(view);
  assert.equal(panel.feedback,ex.options[4].reaction);
  const saved=structuredClone(game.s);
  game=E.create(p,saved);
  assert.deepEqual(game.exercise.panel(game.restored(view)),panel);
  assert.deepEqual(game.s,saved);
  assert.equal(game.transition(world,{leaving:view}),world);
  assert.equal(game.exercise.confirm(view),null);
  game=E.create(p,game.s);
  assert.deepEqual(game.restored(view),world);
  assert(game.storyEntries().find(e=>e.type==='exercise' && e.id===ex.id).resume);
  view=game.exercise.open(ex.id);
  assert.deepEqual(game.exercise.panel(view),panel);
  assert(game.exercise.turn(view,-1));
  assert(game.exercise.select(view,2));
  const result=game.exercise.confirm(view);
  assert.equal(game.stage(14),'done');
  assert.equal(game.s.scene,8);
  assert(!game.s.journal.some(j=>j.id===14));
  assert(!game.s.exerciseAttempts[ex.id]);
  const done=structuredClone(game.s);
  assert.equal(game.exercise.confirm(view),null);
  assert.equal(game.storyView('exercise',ex.id),null);
  game=E.create(p,game.s);
  assert.deepEqual(game.restored(result),result);
  assert.equal(game.exercise.result(result).ex,ex);
  assert.equal(game.exercise.result(result).reaction,ex.options[1].reaction);
  assert.deepEqual(game.restored({...result,quest:13}),world);
  assert.deepEqual(game.s,done);
  game.enterScene(9);
  assert.deepEqual(game.restored(result),world);
  assert.equal(game.exercise.open(ex.id),null);
}
{
  const game=start(),view=game.exercise.open(ex.id);
  game.exercise.select(view,2);
  delete game.s.flags[2];
  assert.equal(game.exercise.confirm(view),null);
  assert.deepEqual(game.restored(view),world);
  assert.equal(game.stage(14),'new');
  game.s.flags[2]=true;
  for(const attempt of [{anchor:9,option:99},{anchor:1,option:0},{anchor:1,option:7}]){
    const loaded=E.create(p,{...game.s,exerciseAttempts:{[ex.id]:{quest:14,...attempt,wrong:true}}});
    const panel=loaded.exercise.panel(view);
    assert(!panel.chosen && !panel.feedback);
    assert.equal(loaded.exercise.confirm(view),null);
  }
  const replaced=E.create(p,{...game.s,exerciseAttempts:{[ex.id]:{quest:13,option:2}}});
  assert.deepEqual(replaced.restored(view),world);
  const removed=structuredClone(p);
  delete M.byId(removed.scenes,9).exercises;
  assert.deepEqual(E.create(removed,game.s).restored(view),world);
}
{
  ex.onExit='restart';
  const game=start(),view=game.exercise.open(ex.id);
  game.exercise.select(view,1);
  assert(game.storyView('mail',1,{kind:'sms'},view));
  const loaded=E.create(p,game.s);
  const back=loaded.storyView('exercise',ex.id);
  assert.equal(loaded.exercise.panel(back).chosen.id,1);
  const reopened=E.create(p,loaded.s);
  assert.equal(reopened.exercise.panel(reopened.restored(back)).chosen.id,1);
  reopened.transition(world,{leaving:back});
  assert(!reopened.s.exerciseAttempts[ex.id]);
}
{
  // Обычный выбор предмета без полок и индивидуальных реакций.
  delete ex.shelfSize;
  for(const item of ex.options)delete item.reaction;
  M.validate(p);
  const game=start(),view=game.exercise.open(ex.id);
  assert.equal(game.exercise.panel(view).choices.length,ex.options.length);
  assert(!game.exercise.turn(view,1));
  assert(game.exercise.select(view,6));
  game.exercise.confirm(view);
  assert.equal(game.exercise.panel(view).feedback,ex.wrong);
  game.exercise.select(view,2);
  assert.equal(game.exercise.result(game.exercise.confirm(view)).ex.success,ex.success);
}
console.log('Проверены полки, выбор предмета, подсказки, выход, закладка и результат в другой сцене.');
