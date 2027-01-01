// Второй шаг для Нины живёт только на тестовой копии города.
const {town:M,readTown}=require('../../tools/project');
const O=require('../../apps/editor/town-operations');
module.exports=function goals(){
  const p=readTown();
  const plan=O.prepareExercise(p,{task:13,scene:9,name:'Выбрать фрукт'},1);
  const next=O.commitExercise(p,plan,1);
  const fruit=M.byId(next.scenes,9).exercises.at(-1);
  fruit.shelfSize=1;
  fruit.onExit='resume';
  fruit.options[0].reaction={...M.phrase(),en:'The apple is red.',ru:'Яблоко красное.'};
  fruit.options[1].reaction={...M.phrase(),en:'The pear is green.',ru:'Груша зелёная.'};
  const task=M.byId(next.quests,13);
  task.goals=[...task.goals,{quest:fruit.quest,text:'Выбрать зелёный фрукт'}];
  return M.validate(next);
};
