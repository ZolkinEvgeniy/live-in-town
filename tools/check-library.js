const assert=require('node:assert/strict');
const {town:M,readTown}=require('./project');
const E=require('../apps/game/town-engine');
const A=require('../apps/editor/author-model');
const order=require('../apps/editor/town-story-order');
const links=require('../apps/editor/town-story-links');
const stories=require('../apps/editor/town-story-operations');
const library=require('../tests/routes/library');
const games=p=>M.byId(p.scenes,9).exercises;
const start=p=>E.createSceneTest(p,9,null,p.testHistories.find(h=>h.id==='recipe-requested'));
const reload=(p,s)=>E.create(p,JSON.parse(JSON.stringify(s)));
const entries=g=>g.storyEntries().filter(e=>e.type==='exercise');
const world={kind:'world'};
{
  const p=library(),[books,guide,album]=games(p);
  assert(M.overlaps(books.area,guide.area));
  assert(!M.overlaps(books.area,{...guide.area,x:75}));
  let g=start(p);
  assert.deepEqual(entries(g).map(e=>[e.id,e.group]),[[1,3],[2,3],[3,2]]);
  const first=g.exercise.open(books.id);
  g.exercise.turn(first,1);
  assert(g.exercise.select(first,4));
  g.exercise.confirm(first);
  const second=g.storyView('exercise',guide.id,first);
  assert.equal(g.exercise.confirm(first),null);
  assert(g.exercise.select(second,8));
  const third=g.storyView('exercise',album.id,second);
  assert(g.exercise.select(third,9));
  g.exercise.confirm(third);
  const saved=structuredClone(g.s);
  games(p).reverse();
  p.scenes.reverse();
  for(const ex of games(p))ex.options.reverse();
  M.validate(p);
  g=reload(p,saved);
  assert.deepEqual(g.restored(third),third);
  assert.equal(g.exercise.panel(third).chosen.id,9);
  assert.equal(g.exercise.panel(third).feedback,album.wrong);
  assert.deepEqual(entries(g).map(e=>e.id),[1,2,3]);
  const back=g.storyView('exercise',books.id,third);
  const panel=g.exercise.panel(back);
  assert.equal(panel.shelf,0);
  assert.equal(panel.chosen.phrase.en,'Fruit Desserts');
  assert.equal(panel.feedback,panel.chosen.reaction);
  const guideView=g.storyView('exercise',guide.id,back);
  assert.equal(g.exercise.panel(guideView).chosen.id,8);
  const result=g.exercise.confirm(guideView);
  assert.equal(g.s.scene,8);
  assert.equal(g.stage(guide.quest),'done');
  assert.equal(g.stage(14),'new');
  assert.equal(g.stage(album.quest),'new');
  games(p).reverse();
  g=reload(p,g.s);
  assert.equal(g.exercise.result(result).ex,guide);
  assert.equal(g.exercise.result({...result,id:books.id}),null);
  assert.deepEqual(entries(g).map(e=>e.id),[1,3]);
  assert.deepEqual(g.exercise.panel(g.storyView('exercise',books.id)),panel);
  album.onExit='restart';
  const last=g.storyView('exercise',album.id,back);
  g.transition(world,{leaving:last});
  assert.equal(g.exercise.panel(g.exercise.open(album.id)).chosen,undefined);
  assert.deepEqual(g.exercise.panel(g.storyView('exercise',books.id,last)),panel);
  // Изменение размера полки и удаление выбранной книги.
  books.shelfSize=2;
  g=reload(p,g.s);
  assert.equal(g.exercise.panel(back).shelf,1);
  books.options=books.options.filter(o=>o.id!==4);
  g=reload(p,g.s);
  assert(!g.exercise.panel(back).chosen);
  assert(!g.exercise.panel(back).feedback);
  assert.equal(g.exercise.confirm(back),null);
  assert.equal(g.stage(14),'new');
}
{
  const p=library(),[books,guide,album]=games(p);
  guide.visibleWhen={all:[]};
  guide.when={quest:album.quest,stage:'done'};
  album.visibleWhen={flag:2};
  books.when={quest:album.quest,stage:'new'};
  const g=start(p);
  assert.deepEqual(g.exercise.list().map(r=>[r.ex.id,r.enabled]),[[1,true],[2,false],[3,true]]);
  assert.equal(g.exercise.open(guide.id),null);
  assert.equal(g.storyView('exercise',guide.id),null);
  assert.equal(g.exercise.open(),null);
  const oldView=g.exercise.open(1);
  assert(g.exercise.select(oldView,2));
  const view=g.exercise.open(3);
  assert(!g.exercise.select(view,2));
  assert.equal(g.exercise.confirm(oldView),null);
  assert.equal(g.stage(14),'new');
  g.exercise.select(view,10);g.exercise.confirm(view);
  assert.deepEqual(entries(g).map(e=>e.id),[2]);
  assert.equal(g.exercise.open(1),null);
  assert(g.exercise.open(2));
  const graph=order.analyze(p,{});
  assert(graph.links.some(l=>l.from==='exercise/3' && l.to==='exercise/2'));
  assert(links.analyze(p).impact(2).incoming.some(l=>l.from.part==='exercise/2'));
  const other=structuredClone(p);
  games(other)[1].visibleWhen={any:[]};
  assert(order.lostEntries(p,other).some(e=>e.part==='exercise/2'));
}
{
  const p=library(),g=start(p),view=g.exercise.open(1);
  g.exercise.turn(view,1);
  games(p)[0].options.reverse();
  assert.equal(reload(p,g.s).exercise.panel(view).shelf,0);
  const [book,other]=games(p);
  other.quest=book.quest;
  const shared=start(p),attempt=shared.exercise.open(other.id);
  assert(shared.exercise.select(attempt,8));
  const result=shared.exercise.confirm(attempt);
  assert.equal(shared.exercise.result(result).ex,other);
  assert.deepEqual(entries(shared).map(e=>e.id),[3]);
  for(const change of [
    rows=>rows[1].id=rows[0].id,
    rows=>rows[1].options[0].id=rows[0].options[0].id,
    rows=>rows[1].area.x=101,
    rows=>rows[1].visibleWhen={flag:9999}
  ]){
    const bad=structuredClone(p);change(games(bad));assert.throws(()=>M.validate(bad));
  }
}
{
  const p=library(),state=A.initial(require('./learning-data').learningData(),p);
  const plan=stories.prepare(state,{id:3,action:'copy',name:'Вторая библиотека'},1);
  assert.deepEqual(plan.blockers,[]);
  const copy=plan.next.town;
  const rows=games(copy);
  assert.equal(rows.length,5);
  assert.equal(M.ownerGroup(copy,rows[4].owner),plan.destination);
  assert.notEqual(rows[4].quest,rows[1].quest);
  const removal=stories.prepare({...state,...plan.next},{action:'remove',id:plan.destination},2);
  assert.deepEqual(removal.blockers,[]);
  assert.deepEqual(games(removal.next.town),games(p));
  const pack=value=>({p:{dependencies:[],changes:[{id:'library',type:'scene',key:9,field:'exercises',
    baseVersion:1,base:games(p),value}]}});
  const update=value=>A.prepareImport(state,pack(value),new Map()).next.town;
  const value=structuredClone(games(p)).reverse();
  value[0].options.reverse();
  value[0].options.push({...value[0].options[1],id:15});
  const next=update(value);
  M.validate(next,p);
  assert.equal(next.next.exerciseOptions,16);
  assert.equal(games(next)[0].id,3);
  const invalid=structuredClone(value);
  delete invalid[0].area;
  assert.throws(()=>update(invalid),/структуру мини-игры/);
  value[0].options[2].id=1;
  assert.throws(()=>update(value),/ID/);
  const old=readTown(),scene=M.byId(old.scenes,9);
  scene.exercise=scene.exercises[0];delete scene.exercises;
  delete scene.exercise.id;delete scene.exercise.area;
  for(const o of scene.exercise.options)delete o.id;
  delete old.next.exercises;delete old.next.exerciseOptions;
  M.validate(M.upgradeDraft(old,p));
  assert.equal(games(old)[0].id,p.next.exercises);
}
console.log('Проверены три игры в одной сцене, перестановка игр и предметов, граф, копирование и импорт.');
