const assert = require('node:assert/strict');
const {readTown,town:model} = require('./project');
const {create} = require('../apps/game/town-engine');
const project=readTown();
const copy=structuredClone;
const row=(type,id,p=project)=>model.byId(p[type],id);

function walk(route) {
  let game=create(project);
  const go=(...scenes)=>scenes.forEach(id=>assert.ok(game.move(id),'Переход в '+id));
  function talk(who,expected){
    const [q]=game.topics(who);assert.equal(q?.id,expected);assert.ok(game.begin('quests',q.id));
    return q.id;
  }
  function next(type,id,choice=0){
    const n=game.current(type,id);
    const a=game.answers(n)[choice];assert.ok(game.advance(type,id,a?.id||0));
  }
  function finish(type,id,choice=0){
    for(let i=0;game.current(type,id);i++){assert.ok(i<12);next(type,id,choice);choice=0;}
  }
  function sms(id,interrupt=false) {
    assert.ok(game.begin('sms',id));next('sms',id);
    if(interrupt){
      const position=copy(game.s.positions['sms/'+id]);
      game=create(project,JSON.parse(JSON.stringify(game.s)));go(0,5);
      assert.ok(game.begin('sms',id));assert.deepEqual(game.s.positions['sms/'+id],position);
      if(id===1){talk(2,7);assert.equal(game.answers(game.current('quests',7))[0].fallback,true);}
      go(0,1);assert.ok(game.begin('sms',id));
    }
    finish('sms',id);assert.equal(game.s.sms[id].done,true);
  }
  function withoutCode(){
    talk(2,7);assert.deepEqual(game.answers(game.current('quests',7)).map(a=>a.fallback),[true]);
    finish('quests',7);assert.equal(game.stage(7),'active');assert.equal(game.stage(8),'done');assert.equal(game.stage(9),'new');
  }
  assert.equal(game.s.scene,1);assert.deepEqual(Object.keys(game.s.addresses).map(Number),[1,2,3,4,5,7]);
  game.readMail(1);assert.equal(game.s.journal.length,0);
  go(0,6);assert.equal(game.topics(3).length,0);go(0,1);
  game.readMail(1,true);game.readMail(1,true);assert.equal(game.s.journal.length,1);
  go(0,5);assert.ok(!game.readMail(1));talk(2,1);finish('quests',1);
  assert.equal(game.stage(8),'new');assert.equal(game.stage(2),'active');
  go(0,2);talk(1,2);finish('quests',2);assert.equal(game.placement(row('people',3)).scene,2);talk(3,3);finish('quests',3);
  assert.equal(game.placement(row('people',3)).scene,4);assert.ok(game.s.flags[1]);go(4);talk(3,4);
  next('quests',4,route==='no'?1:0);const pos=copy(game.s.positions['quests/4']);
  game=create(project,copy(game.s));assert.equal(game.s.scene,4);assert.deepEqual(game.s.positions['quests/4'],pos);
  assert.equal(game.stage(5),'new');assert.equal(game.stage(6),'new');assert.equal(game.stage(7),'new');
  assert.ok(game.begin('quests',4));finish('quests',4);go(2,0);
  if(route==='no'){
    go(5);assert.equal(game.topics(2).length,0);go(0,1);
    assert.deepEqual(Object.keys(game.s.sms),['2']);
    assert.ok(game.begin('sms',2));next('sms',2);assert.equal(game.s.quests[7]?.accepted,undefined);
    assert.ok(game.begin('sms',2));finish('sms',2);assert.equal(game.s.quests[7].accepted,'sms/2');
    go(0,5);withoutCode();withoutCode();assert.equal(game.s.sms[3],undefined);go(0,1);sms(3,true);
  }else{
    assert.equal(game.s.quests[7].accepted,'quests/4');
    if(route==='yes-post'){go(5);withoutCode();withoutCode();go(0);}
    go(1);assert.deepEqual(Object.keys(game.s.sms),['1']);sms(1,route==='yes-home');
    assert.equal(game.s.sms[3],undefined);
  }
  go(0,5);talk(2,7);assert.deepEqual(game.answers(game.current('quests',7)).map(a=>a.fallback),[false]);
  next('quests',7);assert.equal(game.stage(9),'new');game=create(project,copy(game.s));finish('quests',7);
  assert.equal(game.stage(9),'active');assert.equal(game.placement(row('people',3)).scene,6);
  go(0,6);talk(3,9);next('quests',9);next('quests',9,route==='no'?1:0);finish('quests',9);
  assert.equal(game.stage(9),'done');assert.equal(game.topics(3).length,0);
  assert.deepEqual(game.s.journal.map(j=>j.id),[1,2,3,7,9]);
  assert.equal(new Set(game.s.log.map(c=>c.id)).size,game.s.log.length);
  console.log('Пройден маршрут '+route);
}
['yes-post','yes-home','no'].forEach(walk);

const edited=copy(project),quest=row('quests',1,edited),original=copy(quest);
const duplicate=model.duplicate(edited,'quests',quest);
assert.notEqual(duplicate.dialog.start,quest.dialog.start);
assert.equal(duplicate.dialog.nodes.at(-1).commands[0].target,duplicate.id);
assert.deepEqual(quest,original);
duplicate.dialog.nodes[0].phrase.en='Edited';assert.notEqual(duplicate.dialog.nodes[0].phrase.en,quest.dialog.nodes[0].phrase.en);
model.validate(edited,project);
const changed=copy(project);
row('quests',1,changed).dialog.nodes[0].phrase.en='Updated';
assert.equal(model.prepare(changed,project).quests[0].dialog.version,1);
const ending=changed.quests[0].dialog.nodes.at(-1).commands[0],oldId=ending.id;
ending.target=2;model.prepare(changed,project);assert.notEqual(ending.id,oldId);assert.equal(changed.quests[0].dialog.version,2);
const broken=copy(project);broken.people.shift();assert.throws(()=>model.validate(broken),/people #1/);

const codes=copy(project);
codes.codes[0].value='302';codes.codes[1].value='095';
const playable=model.playable(model.validate(codes));
assert.match(playable.mail[0].body.en,/302/);
assert.match(playable.quests[0].journal,/302/);
assert.match(playable.quests[0].dialog.nodes[0].answers[0].phrase.en,/three zero two/);
assert.match(playable.sms[0].dialog.nodes[0].phrase.en,/095/);
assert.match(playable.quests[6].dialog.nodes[0].answers[0].phrase.en,/zero nine five/);
codes.codes.pop();assert.throws(()=>model.validate(codes),/код #2/);

const game=create(project);game.readMail(1,true);
const old=copy(game.s);old.scene=42;old.journal.push({id:99,text:'Старое поручение'});old.mail[23]={read:true};
const oldCafe=copy(old);oldCafe.scene=3;assert.equal(create(project,oldCafe).s.scene,2);
const restored=create(project,old);assert.equal(restored.s.scene,1);assert.equal(restored.s.mail[23],undefined);
assert.equal(restored.s.journal.at(-1).text,'Старое поручение');

const deferred=copy(project),message=deferred.sms[0],first=message.dialog.nodes[0];
first.commands.push({id:model.take(deferred,'commands'),type:'flag',target:1});
const test=create(deferred);test.s.quests[5]={stage:'done'};test.s.quests[4]={stage:'done'};test.settle();
test.begin('sms',1);test.advance('sms',1);assert.equal(test.s.flags[1],undefined);
const revised=copy(deferred);revised.sms[0].dialog.start=revised.sms[0].dialog.nodes[1].id;
model.prepare(revised,deferred);const resumed=create(revised,test.s);
assert.equal(resumed.s.positions['sms/1'].pending.length,0);
resumed.advance('sms',1);assert.equal(resumed.s.flags[1],undefined);
test.advance('sms',1);assert.equal(test.s.flags[1],true);
const queued=copy(project),topic=queued.quests[0],other=model.duplicate(queued,'quests',topic);
topic.mode='click';topic.pause={flag:1};
other.mode='click';other.when={flag:1};
const queueGame=create(queued);queueGame.move(0);queueGame.move(5);
queueGame.begin('quests',topic.id);const order=queueGame.s.queue[topic.id];
queueGame.s.flags[1]=true;queueGame.settle();
assert.equal(queueGame.stage(topic.id),'paused');assert.equal(queueGame.topics(2)[0].id,other.id);
other.priority=10;other.when={all:[]};
queueGame.s.flags[1]=false;queueGame.settle();
assert.equal(queueGame.stage(topic.id),'active');assert.equal(queueGame.s.queue[topic.id],order);
assert.equal(queueGame.topics(2)[0].id,topic.id,'Незавершённый разговор должен иметь преимущество перед новым');
console.log('Проверены копирование, ссылки, версии диалогов, восстановление и отложенные команды.');

function checkLibrary(defer, invitation){
  let game=create(project);
  const go=(...ids)=>ids.forEach(id=>assert.ok(game.move(id)));
  function talk(person,id){
    assert.equal(game.topics(person)[0]?.id,id);
    assert.ok(game.begin('quests',id));
  }
  function finish(id,choose=()=>0){
    for(let i=0,node; (node=game.current('quests',id)); i++){
      assert.ok(i<40);
      assert.ok(game.advance('quests',id,node.answers[choose(node)]?.id||0));
    }
  }
  go(0,7,9);assert.equal(game.checkExercise(1),false);
  go(7,8);talk(5,12);
  finish(12,n=>defer && n.answers.length===2?1:0);
  if(defer){
    assert.equal(game.s.journal.length,0);
    talk(5,15);finish(15);
  }
  assert.equal(game.stage(13),'active');
  assert.deepEqual(game.s.journal.map(j=>j.id),[13]);
  talk(5,16);finish(16);
  go(7);talk(4,17);finish(17);go(9);
  for(const i of [0,2,3,4,5])assert.equal(game.checkExercise(i),false);
  assert.ok(game.checkExercise(1));assert.equal(game.s.scene,9);
  assert.equal(game.checkExercise(1),false);assert.equal(game.stage(14),'done');
  go(7);talk(4,18);finish(18);go(8);talk(5,13);
  assert.ok(game.advance('quests',13));
  const question=game.current('quests',13);
  for(const wrong of question.answers.slice(1)){
    assert.ok(game.advance('quests',13,wrong.id));assert.ok(game.advance('quests',13));
    assert.equal(game.current('quests',13).id,question.id);
  }
  go(7,8);game=create(project,game.s);talk(5,13);
  assert.equal(game.current('quests',13).id,question.id);
  finish(13,n=>n.answers.length===2?invitation:0);
  assert.equal(game.stage(13),'done');go(7,0,10);
  talk(5,19);finish(19);assert.equal(game.topics(5).length,0);
  assert.deepEqual(game.s.journal.map(j=>j.id),[13]);
}
checkLibrary(false,0);checkLibrary(true,1);
console.log('Проверены обе концовки «Яблоки для Нины», ошибки рецепта и одноразовая встреча «Корица».');

function checkRiverTrail(){
  let game=create(project);
  const go=(...scenes)=>scenes.forEach(id=>assert.ok(game.move(id),'Переход в '+id));
  const reload=()=>{game=create(project,copy(game.s));};
  function finish(id){
    assert.ok(game.begin('quests',id),'Открытие задания '+id);
    for(let steps=0,node; (node=game.current('quests',id)); steps++){
      assert.ok(steps<8);
      assert.ok(game.advance('quests',id,game.answers(node)[0]?.id||0));
    }
  }
  function propIsVisible(scene,image){
    return row('scenes',scene).props.some(prop=>prop.image===image && game.test(prop.when));
  }
  go(0,11);
  assert.equal(game.move(12),false);
  assert.equal(game.move(14),false);
  assert.equal(game.topics(6)[0]?.id,21);
  finish(21);
  assert.equal(game.stage(20),'active');
  assert.equal(game.allowed('quests',20),false);
  assert.ok(propIsVisible(11,'gazebo-parking-plan'));

  go(12);
  finish(24);finish(22);
  assert.equal(game.s.addresses[6],undefined);
  reload();
  assert.equal(game.begin('quests',22),false);
  finish(23);
  go(0,10);
  assert.equal(game.topics(7)[0]?.id,25);
  assert.equal(game.move(13),false);
  finish(25);go(13);finish(27);
  assert.equal(game.move(14),false);
  finish(26);go(14);
  assert.equal(game.move(15),false);
  finish(28);go(15);
  assert.equal(game.begin('quests',30),false);
  finish(29);finish(31);finish(31);
  assert.equal(game.begin('quests',32),false);
  assert.ok(propIsVisible(15,'river-path-card'));

  assert.ok(game.begin('quests',30));
  reload();
  assert.ok(game.current('quests',30));
  finish(30);
  assert.ok(propIsVisible(15,'river-path-mark'));
  assert.equal(propIsVisible(15,'river-path-card'),false);
  go(14,15);
  finish(32);finish(34);
  assert.equal(game.stage(33),'new');
  assert.equal(propIsVisible(15,'river-proposal'),false);
  finish(33);
  assert.ok(propIsVisible(15,'river-proposal'));
  assert.equal(propIsVisible(15,'river-van-card'),false);
  go(14,11);
  assert.ok(propIsVisible(11,'gazebo-proposal'));
  assert.equal(propIsVisible(11,'gazebo-parking-plan'),false);
  finish(20);reload();
  assert.equal(game.stage(20),'done');
  assert.equal(game.topics(6).length,0);
  assert.deepEqual(game.s.journal.map(j=>j.id),[20]);
}
checkRiverTrail();
console.log('Проверена «Тропа к реке»: осмотр, разгрузка, ошибки на плане, восстановление и финал.');
