const assert=require('node:assert/strict');
const {readTown,town:M}=require('./project');
const E=require('../apps/game/town-engine');
const cup=()=>structuredClone(require('../tests/routes/cup-town.json'));
function permute(town){
  const p=structuredClone(town);
  for(const rows of [p.quests,p.sms,p.mail,p.people,p.addresses,p.scenes,p.groups])rows.reverse();
  for(const person of p.people)person.placements.reverse();
  return p;
}
function stable(game){
  const before=structuredClone(game.s);
  game.settle();game.settle();
  assert.deepEqual(game.s,before);
}
const town=readTown(),reverse=permute(town);
for(const preset of [null,...town.testHistories]){
  for(const scene of [1,9,11,24]){
    const a=E.createSceneTest(town,scene,null,preset),b=E.createSceneTest(reverse,scene,null,preset);
    stable(a);assert.deepEqual(a.s,b.s);assert.deepEqual(a.storyEntries(),b.storyEntries());
  }
}
{
  // Две темы видят исходную стадию друг друга, ещё одна открывается через
  // цепочку СМС. Все три ставятся в очередь в рамках одного действия.
  const p=cup(),a=p.quests[0],b=M.duplicate(p,'quests',a),c=M.duplicate(p,'quests',a);
  for(const q of [a,b,c]){q.mode='auto';q.journal='Тема №'+q.id;}
  a.when={any:[{quest:b.id,stage:'new'},{quest:a.id,stage:'active'}]};
  b.when={any:[{quest:a.id,stage:'new'},{quest:b.id,stage:'active'}]};
  const one=p.sms[0],two=M.duplicate(p,'sms',one);
  one.when={quest:a.id,stage:'active'};two.when={sms:one.id,stage:'delivered'};
  c.when={sms:two.id,stage:'delivered'};
  p.addresses[1].when={quest:c.id,stage:'active'};
  p.mail.push({id:1,name:'Встреча',group:a.group,person:1,subject:M.phrase(),body:M.phrase(),target:0,
    mode:'condition',when:{quest:c.id,stage:'active'}});
  M.validate(p);
  for(const data of [p,permute(p)]){
    const game=E.create(data);
    assert.deepEqual(game.s.journal.map(j=>j.id),[a.id,b.id,c.id]);
    assert(game.s.addresses[2] && game.s.mail[1] && game.s.sms[two.id].delivered);
    assert.equal(game.s.queue[a.id],game.s.queue[c.id]);
    assert.deepEqual(E.create(data,game.s).s,game.s);
    stable(game);
  }
  a.pause={quest:b.id,stage:'active'};b.pause={quest:a.id,stage:'active'};
  for(const data of [p,permute(p)])assert.throws(()=>E.create(data),/Цикл условий паузы.*№87.*№89/);
}
for(const restart of [false,true]){
  const p=cup(),q=p.quests[0],first=q.dialog.nodes[0];
  q.dialog.onExit=restart?'restart':'resume';
  p.flags.push({id:1,name:'Первая метка'},{id:2,name:'Вторая метка'});
  p.next.commands=102;
  first.commands=[{id:101,type:'flag',target:1},{id:100,type:'flag',target:2}];
  M.validate(p);
  const game=E.create(p);
  assert(game.enterStory('quests',q.id));
  assert(game.advance('quests',q.id,146));
  assert.deepEqual(game.s.log.map(c=>c.id),restart?[]:[101,100,93]);
  const loaded=E.create(p,game.s);
  assert(loaded.advance('quests',q.id));
  assert(!loaded.advance('quests',q.id));
  stable(loaded);
  assert.deepEqual(E.create(p,loaded.s).s.log.map(c=>c.id),[101,100,93,92]);
}
{
  const p=cup(),a=p.quests[0],b=M.duplicate(p,'quests',a);
  for(const q of [a,b])q.mode='scene';
  const world={kind:'world'};
  for(const data of [p,permute(p)]){
    let game=E.createSceneTest(data,2);
    const initial=structuredClone(game.s);
    for(const kind of ['mail','letter','sms','dialog','idle']){
      const view={kind};assert.equal(game.transition(view),view);
    }
    for(const kind of ['exercise','handoff']){
      assert.deepEqual(game.transition({kind},{blocked:true}),world);
    }
    assert.equal(game.transition(world,{blocked:true}),world);
    assert.deepEqual(game.s,initial);
    const view=game.transition(world);
    assert.equal(view.id,a.id);
    const active=structuredClone(game.s);
    assert.equal(game.transition(view),view);
    assert.deepEqual(game.s,active);
    assert.equal(game.transition(world,{leaving:view}),world);
    game=E.create(data,game.s);
    assert.equal(game.transition(world,{restore:true}),world);
    assert.equal(game.transition(world).id,b.id);
    // Уже показанное задание с меньшим ID не заслоняет вторую встречу.
    const saved=structuredClone(initial);
    saved.automatic={[a.id]:true};
    assert.equal(E.create(data,saved).transition(world).id,b.id);
  }
  b.priority=3;
  const game=E.createSceneTest(p,2);
  const high=game.transition(world);
  assert.equal(high.id,b.id);
  game.transition(world,{leaving:high});
  assert(game.move(0));
  assert.equal(game.transition(world),world);
  assert(game.move(2));
  assert.equal(game.transition(world).id,a.id);
}
{
  // Переключение через «Сюжеты» с телефона сохраняет и разговор под ним.
  let game=E.createSceneTest(town,8);
  assert(game.begin('quests',12));
  const dialog={kind:'dialog',type:'quests',id:12};
  const current=game.current('quests',12);
  assert(game.advance('quests',12,game.answers(current)[0]?.id));
  const node=game.current('quests',12).id;
  assert.equal(game.storyView('quests',52,dialog),null);
  assert(!game.s.positions['quests/12'].bookmarked);
  assert.deepEqual(game.storyView('mail',1,{kind:'sms'},dialog),{kind:'letter',id:1});
  game=E.create(town,game.s);
  assert.deepEqual(game.storyView('quests',12),dialog);
  assert.equal(game.current('quests',12).id,node);
  assert.deepEqual(game.s.log,[]);
}
{
  // Пересчёт в месте назначения меняет условие. Отказ не переносит героя.
  const p=cup(),a=p.quests[0],b=M.duplicate(p,'quests',a);
  b.mode='auto';b.when={scene:2};
  a.when={quest:b.id,stage:'new'};
  const game=E.create(p),before=structuredClone(game.s);
  assert(game.storyEntries().some(r=>r.id===a.id));
  assert.equal(game.storyView('quests',a.id),null);
  assert.deepEqual(game.s,before);
}
console.log('Проверены порядок событий, цикл пауз, одновременные встречи, возврат из телефона и закладки.');
