// Дополнительные игры существуют только в копии города для проверок.
const {town:M,readTown}=require('../../tools/project');
module.exports=function library(){
  const p=readTown(),scene=M.byId(p.scenes,9),[books]=scene.exercises;
  const line=(en,ru)=>({...M.phrase(),en,ru});
  books.onExit='resume';
  function add(name,group,owner,options,prompt,success,destination){
    const fact={...structuredClone(M.byId(p.quests,14)),id:M.take(p,'quests'),group,name};
    p.quests.push(fact);
    const ex={id:M.take(p,'exercises'),name,owner,area:{...books.area},when:{flag:2},onExit:'resume',
      prompt,success,wrong:line('Try another book.','Попробуй другую книгу.'),quest:fact.id,person:5,destination,
      options:options.map((phrase,i)=>({id:M.take(p,'exerciseOptions'),phrase,color:i?'green':'blue',correct:i===1}))};
    scene.exercises.push(ex);
    return ex;
  }
  add('Справочник',3,{type:'quests',id:13},
    [line('A guide to flowers','Справочник цветов'),line('A guide to fruit','Справочник фруктов')],
    line('Find a guide to fruit.','Найди справочник фруктов.'),line('Here is the guide.','Вот справочник.'),8);
  add('Альбом',2,{type:'groups',id:2},
    [line('Town maps','Карты города'),line('Old photographs','Старые фотографии')],
    line('Find the photographs.','Найди фотографии.'),line('Here are the photographs.','Вот фотографии.'),9);
  return M.validate(p);
};
