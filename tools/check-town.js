const assert = require('node:assert/strict');
const {readTown,town:model} = require('./project');
const {create} = require('../apps/game/town-engine');
const project=readTown();
const copy=structuredClone;
const row=(type,id,p=project)=>model.byId(p[type],id);

function checkMia(defer){
  let game=create(project);
  const go=(...ids)=>ids.forEach(id=>assert.ok(game.move(id),'Переход в '+id));
  const reload=()=>{game=create(project,copy(game.s));};
  function talk(person,id){
    assert.equal(game.topics(person)[0]?.id,id);
    assert.ok(game.begin('quests',id));
  }
  function next(id,choice=0){
    const node=game.current('quests',id);
    assert.ok(node);
    assert.ok(game.advance('quests',id,game.answers(node)[choice]?.id||0));
  }
  function finish(id){
    for(let steps=0;game.current('quests',id);steps++){
      assert.ok(steps<12);
      next(id);
    }
    assert.equal(game.stage(id),'done');
  }

  assert.equal(game.s.scene,1);
  assert.deepEqual(Object.keys(game.s.addresses).map(Number),[1,2,3,4,5,7,8]);
  game.readMail(1);assert.equal(game.s.journal.length,0);
  go(0,6);assert.equal(game.topics(3).length,0);go(0,1);
  game.readMail(1,true);game.readMail(1,true);assert.equal(game.s.journal.length,1);
  go(0,5);assert.ok(!game.readMail(1));talk(2,1);finish(1);
  go(0,2);talk(1,2);finish(2);
  assert.equal(game.topics(3).length,0);
  assert.equal(game.placement(row('people',3)).scene,4);
  go(4);talk(3,35);next(35);
  const coffee=copy(game.s.positions['quests/35']);
  reload();assert.deepEqual(game.s.positions['quests/35'],coffee);
  next(35);next(35);next(35);
  assert.ok(game.s.flags[1]);
  assert.match(game.current('quests',35).phrase.en,/library/);
  if(defer){
    next(35,1);next(35);
    assert.equal(game.stage(36),'new');
    assert.equal(game.s.sms[4],undefined);
    go(2,0,2,4);talk(3,35);
    assert.match(game.current('quests',35).phrase.en,/library/);
  }
  finish(35);assert.equal(game.stage(36),'active');
  const mia=row('people',3);
  assert.equal(game.visiblePlacement(mia)?.scene,4);
  assert.equal(game.topics(3).length,0);
  assert.equal(game.placement(mia),undefined);
  reload();assert.equal(game.visiblePlacement(mia)?.scene,4);
  go(2,4);assert.equal(game.visiblePlacement(mia),undefined);

  go(2,0,7);talk(4,36);finish(36);
  assert.equal(game.s.sms[4],undefined);
  go(0,11);assert.equal(game.topics(3).length,0);assert.equal(game.move(14),false);
  go(0,5);assert.equal(game.topics(2).length,0);
  go(0,1);assert.ok(game.s.sms[4].delivered);
  assert.ok(game.begin('sms',4));
  const sms=copy(game.s.positions['sms/4']);
  reload();assert.deepEqual(game.s.positions['sms/4'],sms);
  const answer=game.answers(game.current('sms',4))[0];
  assert.ok(game.advance('sms',4,answer.id));
  assert.ok(game.s.sms[4].done);
  assert.equal(game.begin('sms',4),false);
  go(0,11);assert.equal(game.move(14),false);
  talk(3,37);
  while(!game.current('quests',37).photo)next(37);
  assert.equal(game.current('quests',37).photo,'old-gazebo');
  next(37);const photoQuestion=game.current('quests',37).id;
  next(37,1);next(37);
  assert.equal(game.current('quests',37).id,photoQuestion);
  next(37);assert.match(game.current('quests',37).phrase.en,/Can I take your picture/);
  assert.equal(game.stage(38),'new');
  finish(37);assert.equal(game.move(14),false);
  go(0,6);talk(3,38);
  assert.equal(game.current('quests',38).photo,'alex-gazebo');
  next(38);next(38);assert.equal(game.current('quests',38).phrase.en,'Your first photo in town.');
  finish(38);reload();
  assert.equal(game.test(project.ending.when),false);
  assert.equal(game.topics(3).length,0);
  assert.deepEqual(game.s.journal.map(j=>j.id),[1,2,35,36,37,38,52]);
  assert.equal(new Set(game.s.log.map(c=>c.id)).size,game.s.log.length);
}
checkMia(false);checkMia(true);
console.log('Проверен маршрут Мии: кофе у окна, книги, домашнее СМС, беседка, подарок и повторное согласие.');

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
codes.codes[0].value='302';
const playable=model.playable(model.validate(codes));
assert.match(playable.mail[0].body.en,/302/);
assert.match(playable.quests[0].journal,/302/);
assert.match(playable.quests[0].dialog.nodes[0].answers[0].phrase.en,/three zero two/);
codes.codes.pop();assert.throws(()=>model.validate(codes),/код #1/);

const game=create(project);game.readMail(1,true);
const old=copy(game.s);old.scene=42;old.journal.push({id:99,text:'Старое поручение'});old.mail[23]={read:true};
const oldCafe=copy(old);oldCafe.scene=3;assert.equal(create(project,oldCafe).s.scene,2);
const restored=create(project,old);assert.equal(restored.s.scene,1);assert.equal(restored.s.mail[23],undefined);
assert.equal(restored.s.journal.at(-1).text,'Старое поручение');

const legacyMia=copy(oldCafe);
legacyMia.quests[3]={stage:'done'};
legacyMia.quests[4]={stage:'done'};
legacyMia.sms[1]={delivered:true,read:false,done:false};
legacyMia.positions['sms/1']={node:15,version:1,choices:[],pending:[]};
const continued=create(project,legacyMia);
assert.equal(continued.s.sms[1],undefined);
assert.equal(continued.s.positions['sms/1'],undefined);
assert.ok(continued.move(4));
assert.equal(continued.topics(3)[0]?.id,35);
assert.ok(continued.begin('quests',35));
assert.match(continued.current('quests',35).phrase.en,/library/);

const deferred=copy(project),message=row('sms',4,deferred),first=message.dialog.nodes[0];
const tail={...copy(first),id:model.take(deferred,'nodes'),answers:[]};
message.dialog.nodes.push(tail);
first.answers[0].to=tail.id;
first.commands.push({id:model.take(deferred,'commands'),type:'flag',target:1});
const test=create(deferred);test.s.quests[36]={stage:'done'};test.settle();
assert.ok(test.begin('sms',4));assert.ok(test.advance('sms',4,first.answers[0].id));
assert.equal(test.s.flags[1],undefined);
for(const change of ['condition','exit','wording']){
  const draft=copy(deferred),d=row('sms',4,draft).dialog,a=d.nodes[0].answers[0];
  if(change==='condition')a.when={flag:1};
  if(change==='exit')d.onExit='restart';
  if(change==='wording')a.phrase.en+='!';
  model.prepare(draft,deferred);
  assert.equal(d.version,message.dialog.version+Number(change!=='wording'));
  const position=create(draft,test.s).s.positions['sms/4'];
  if(change==='exit')assert.equal(position,undefined);
  if(change==='wording')assert.deepEqual(position,test.s.positions['sms/4']);
  if(change==='condition'){
    assert.deepEqual(position.choices,[]);
    assert.deepEqual(position.pending,[]);
    assert.equal(position.node,d.start);
  }
}
const revised=copy(deferred);row('sms',4,revised).dialog.start=tail.id;
model.prepare(revised,deferred);const resumed=create(revised,test.s);
assert.equal(resumed.s.positions['sms/4'].pending.length,0);
assert.ok(resumed.advance('sms',4));assert.equal(resumed.s.flags[1],undefined);
assert.ok(test.advance('sms',4));assert.equal(test.s.flags[1],true);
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

function checkLibrary(defer, product){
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
  go(0,7,9);assert.equal(game.exercise.open(1),null);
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
  const books=game.exercise.open(1);
  for(const i of [1,3,4,5,6]){
    if(i===4)assert(game.exercise.turn(books,1));
    assert(game.exercise.select(books,i));
    assert.equal(game.exercise.confirm(books).kind,'exercise');
    assert(game.exercise.panel(books).feedback);
    assert.equal(game.stage(14),'new');
  }
  assert(game.exercise.turn(books,-1));
  assert(game.exercise.select(books,2));
  assert.equal(game.exercise.confirm(books).kind,'handoff');assert.equal(game.s.scene,9);
  assert.equal(game.exercise.confirm(books),null);assert.equal(game.stage(14),'done');
  go(7);talk(4,18);finish(18);go(8);talk(5,13);
  assert.ok(game.advance('quests',13));
  const question=game.current('quests',13);
  for(const wrong of question.answers.slice(1)){
    assert.ok(game.advance('quests',13,wrong.id));assert.ok(game.advance('quests',13));
    assert.equal(game.current('quests',13).id,question.id);
  }
  go(7,8);game=create(project,game.s);talk(5,13);
  assert.equal(game.current('quests',13).id,question.id);
  finish(13);
  assert.equal(game.stage(13),'active');assert.equal(game.stage(39),'done');
  talk(5,41);finish(41);
  assert.equal(game.allowed('quests',43),false);
  go(7,0,10);talk(8,42);
  const purchase=()=>game.current('quests',42);
  assert.ok(game.advance('quests',42,purchase().answers[0].id));
  const position=purchase().id;
  go(0,10);game=create(project,game.s);talk(8,42);
  assert.equal(purchase().id,position);
  assert.ok(game.advance('quests',42,purchase().answers[0].id));
  assert.equal(purchase().answers.length,4);
  assert.ok(game.advance('quests',42,purchase().answers[product].id));
  if(product)assert.ok(game.advance('quests',42,purchase().answers[0].id));
  assert.equal(game.stage(40),'new');
  finish(42);assert.equal(game.stage(40),'done');
  go(0,10);assert.equal(game.topics(8).length,0);
  assert.equal(game.stage(13),'active');
  go(0,7,8);talk(5,43);finish(43);
  assert.equal(game.stage(13),'done');
  assert.equal(game.topics(5).length,0);
  assert.deepEqual(game.s.journal.map(j=>j.id),[13]);
}
for(let product=0;product<4;product++)checkLibrary(product%2===1,product);
console.log('Проверены рецепт Нины, четыре варианта покупки у Лены, продолжение после выхода и передача корицы в библиотеке.');

const navigation=create(project);
navigation.s.quests[13]={stage:'done'};
navigation.settle();
assert.ok(navigation.move(0));
for(const address of project.addresses.filter(a=>navigation.s.addresses[a.id])){
  assert.ok(navigation.move(address.entry),address.name);
  if(address.entry===11)assert.equal(navigation.move(14),false);
  assert.ok(navigation.move(0),address.name);
}
const formerTrail=copy(navigation.s);
formerTrail.scene=12;
formerTrail.journal.push({id:20,text:'Тропа к реке'});
const returned=create(project,formerTrail);
assert.equal(returned.s.scene,11);
assert.equal(returned.s.journal.some(entry=>entry.id===20),false);
console.log('Проверены доступные адреса карты, выходы и восстановление из удалённой сцены.');


function checkSophie(order,choice){
  let game=create(project);
  const visit=id=>{assert.ok(game.move(0));assert.ok(game.move(id));};
  const talk=(who,id,answer=0)=>{
    assert.equal(game.topics(who)[0]?.id,id);
    assert.ok(game.begin('quests',id));
    const photos=[];
    for(let node,count=0;(node=game.current('quests',id));count++){
      assert.ok(count<20);
      photos.push(...model.photos(node));
      assert.ok(game.advance('quests',id,game.answers(node)[answer]?.id||0));
    }
    return photos;
  };
  visit(11);assert.equal(game.placement(row('people',10)),undefined);
  game.s.quests[38]={stage:'done'};game.settle();
  assert.deepEqual([...new Set(talk(10,52,1))],['sophie-notice','sophie-path','sophie-draft']);
  assert.equal(game.s.addresses[9],undefined);
  visit(11);talk(10,52);
  for(const [index,id] of order.entries()){
    assert.equal(game.allowed('quests',53),false);
    assert.deepEqual(game.goals(53).filter(g=>!g.done).map(g=>g.quest),order.slice(index).sort());
    const reminder=game.topics(10)[0];
    for(const resident of [54,56,58]){
      const name=row('people',row('quests',resident).person).name.toLowerCase();
      assert.equal(reminder.name.toLowerCase().includes(name),order.slice(index).includes(resident));
    }
    const q=row('quests',id);visit(q.scene);
    assert.deepEqual(talk(q.person,id,choice),['sophie-draft']);
    assert.equal(game.s.journal.filter(j=>j.id===id+1).length,1);
    game=create(project,copy(game.s));
    assert.equal(game.begin('quests',id),false);
    visit(11);
  }
  assert(game.goals(53).every(g=>g.done));
  assert.deepEqual(talk(10,53),['sophie-final']);
  assert.ok(game.test(project.ending.when));
}
for(const a of [54,56,58])for(const b of [54,56,58].filter(id=>id!==a)){
  const c=[54,56,58].find(id=>id!==a && id!==b);
  for(const choice of [0,1])checkSophie([a,b,c],choice);
}
console.log('Проверены шесть порядков обхода, обе ветки разговоров, журнал, фотографии и финал Софи.');

{
  let game=create(project);
  assert.equal(game.enterStory('quests',52),false);
  assert.ok(game.enterStory('quests',12));
  assert.ok(game.advance('quests',12,game.answers(game.current('quests',12))[0]?.id));
  const position=copy(game.s.positions['quests/12']);
  assert.ok(game.enterStory('mail',1));
  assert.ok(game.readMail(1,true));
  assert.ok(game.enterStory('quests',1));
  game=create(project,game.s);
  assert.ok(game.enterStory('quests',12));
  assert.deepEqual(game.s.positions['quests/12'],position);
  assert.ok(game.s.mail[1].accepted);

  const {createSceneTest}=require('../apps/game/town-engine');
  const original=copy(game.s);
  const sandbox=createSceneTest(project,5,game.s);
  assert.ok(sandbox.advance('quests',1,sandbox.answers(sandbox.current('quests',1))[0]?.id));
  assert.deepEqual(game.s,original);
  for(const [id,scene,quest] of [['parcel-returned',4,35],['recipe-requested',8,16],['mia-photo',11,52]]){
    const test=createSceneTest(project,scene,null,project.testHistories.find(h=>h.id===id));
    assert.ok(test.begin('quests',quest),id);
  }
  console.log('Проверены выбор сюжета, возврат к реплике после загрузки и изолированные тестовые предыстории.');
}

function checkPhoneBooth(later) {
  const {createSceneTest}=require('../apps/game/town-engine');
  for(const finished of [[],[13],[38]]){
    const game=createSceneTest(project,1,null,{finished,flags:[1]});
    assert.ok(!game.allowed('sms',5));
  }
  let game=createSceneTest(project,1,null,{finished:[13,35,36,37,38]});
  const go=(...scenes)=>scenes.forEach(scene=>assert.ok(game.move(scene),'Переход в '+scene));
  const replies=[
    later?'Maybe later.':"Sure. I'll be there soon.",
    'A young woman and a phone booth.','A suitcase.','A building.',
    'Can I see a picture?','A big tree.','A street lamp.','A bench.','There were two phone booths.',
    'A small metal bird.','To the right.','To the left.','The one on the left.',
    'To the left of the entrance.','Between the lamp and the bench.','A flower bed.',
    'To the left of the entrance, between the lamp and the bench.','Take a photo.',
    'Can I show you something else?',later?'Just stay away from phone booths.':"Maybe you'll stay too."
  ];
  function play(type,id){
    assert.ok(game.begin(type,id),'Начало '+type+' #'+id);
    for(let steps=0;game.current(type,id);steps++){
      assert.ok(steps<80);
      const n=game.current(type,id);
      const answers=game.answers(n);
      if(id===67 && n.phrase.en==='What can you see in the picture?' && !game.s.positions['quests/67'].choices.length){
        assert.ok(game.advance(type,id,answers.find(a=>a.phrase.en==='A man and a bicycle.').id));
        game=create(project,game.s);
        assert.equal(game.current(type,id).phrase.en,'Are you sure? Take another look.');
        continue;
      }
      const reply=answers.length?replies.shift():null;
      const choice=answers.find(a=>a.phrase.en===reply);
      assert.ok(!answers.length || choice,n.phrase.en);
      assert.ok(game.advance(type,id,choice?.id||0));
    }
    assert.equal(type==='sms'?game.s.sms[id].done:game.stage(id)==='done',true);
  }
  play('sms',5);
  go(0,7,8);play('quests',67);
  go(7,0,10);play('quests',68);
  go(0,7,8);play('quests',69);
  go(7,0,22,23);play('quests',70);
  if(later)play('sms',6);
  go(22,0,6);play('quests',71);
  assert.equal(game.allowed('quests',72),false);
  go(0,22);play('quests',72);
  go(0,7,8);play('quests',73);
  go(7);play('quests',74);
  go(8);play('quests',75);
  assert.equal(replies.length,0);
  assert.equal(game.allowed('quests',75),false);
}
checkPhoneBooth(false);
checkPhoneBooth(true);
console.log('Проверены оба условия открытия и прохождение «Где стояла будка?» до эпилога.');

const bellHistory=project.testHistories.find(h=>h.id==='school-bell-start');
const bellQuests=project.quests.filter(q=>q.group===8).map(q=>q.id);
const {createSceneTest}=require('../apps/game/town-engine');
for(const missing of [53,75]){
  const game=createSceneTest(project,21,null,{...bellHistory,finished:bellHistory.finished.filter(id=>id!==missing)});
  assert.ok(!game.allowed('quests',76));
}

function checkSchoolBell(lenaFirst,visitSophie,photoFirst){
  let game=createSceneTest(project,21,null,bellHistory);
  const go=(...scenes)=>scenes.forEach(scene=>assert.ok(game.move(scene),'Переход в '+scene));
  const line=id=>game.current('quests',id);
  const topics=()=>game.storyEntries().filter(entry=>bellQuests.includes(entry.id)).map(entry=>entry.id).sort((a,b)=>a-b);
  const photos=(id,...names)=>assert.deepEqual(line(id).photos,names.map(name=>'school-bell-'+name));
  function begin(person,id){
    assert.equal(game.topics(person)[0]?.id,id);
    assert.ok(game.begin('quests',id));
  }
  function next(id,answer){
    assert.ok(game.advance('quests',id,answer===undefined?0:game.answers(line(id))[answer].id));
  }
  function continueTo(id,atChoice=false){
    for(let steps=0;line(id) && (!atChoice || !line(id).answers.length);steps++){
      assert.ok(steps<20);
      next(id);
    }
    if(atChoice)assert.ok(line(id)?.answers.length);
  }
  function finish(id){continueTo(id);assert.equal(game.stage(id),'done');}
  function reload(id){
    const node=line(id);
    game=create(project,copy(game.s));
    assert.deepEqual(line(id),node);
  }

  begin(11,76);continueTo(76,true);next(76,1);continueTo(76);
  assert.deepEqual(topics(),[76]);
  assert.ok(!game.s.journal.some(entry=>bellQuests.includes(entry.id)));
  begin(11,76);continueTo(76,true);next(76,0);finish(76);
  assert.deepEqual(topics(),[77,78]);
  assert.deepEqual(game.s.journal.filter(entry=>bellQuests.includes(entry.id)).map(entry=>entry.id),[77,78]);

  function nina(){begin(5,77);photos(77,'before');next(77);reload(77);finish(77);}
  function lena(){begin(8,78);finish(78);}
  if(lenaFirst){
    go(0,10);lena();assert.deepEqual(topics(),[77,79]);
    go(0,7,8);nina();go(7,0);
  }else{
    go(0,7,8);nina();assert.deepEqual(topics(),[78]);
    go(7,0,10);lena();go(0);
  }
  assert.deepEqual(topics(),[79,80]);
  if(visitSophie){go(14);begin(10,79);finish(79);go(0);}

  go(6);begin(3,80);continueTo(80,true);
  const miaQuestion=line(80).id;
  photos(80,'station-box');next(80,0);reload(80);next(80);
  assert.equal(line(80).id,miaQuestion);
  assert.equal(game.stage(81),'new');next(80,1);finish(80);

  go(0,21);begin(11,81);photos(81,'clue','station-box');
  const officerQuestion=line(81).id;
  for(const answer of [0,1]){
    next(81,answer);assert.equal(game.stage(82),'new');next(81);
    assert.equal(line(81).id,officerQuestion);
  }
  next(81,2);next(81);
  assert.match(line(81).phrase.en,/^Lena says Sophie/);finish(81);
  assert.ok(!topics().includes(79));
  assert.equal(game.stage(79),visitSophie?'done':'new');

  const george=row('people',12);
  go(0,22,23);begin(12,82);photos(82,'station-box');
  next(82);next(82);next(82);photos(82,'open-box');finish(82);
  assert.equal(game.placement(george).scene,8);
  go(22,0,7,8);begin(5,83);assert.equal(line(83).speaker,12);next(83);reload(83);finish(83);
  assert.equal(game.placement(george).scene,23);
  assert.deepEqual(topics(),[84,85]);

  function photo(){begin(5,85);photos(85,'george');finish(85);}
  function officer(){begin(11,84);finish(84);}
  if(photoFirst){photo();go(7,0,21);officer();}
  else{go(7,0,21);officer();go(0,7,8);photo();}
  assert.deepEqual(topics(),[]);
  assert.ok(game.s.journal.filter(entry=>bellQuests.includes(entry.id)).every(entry=>game.stage(entry.id)==='done'));
}
for(const lenaFirst of [true,false])for(const visitSophie of [true,false])for(const photoFirst of [true,false]){
  checkSchoolBell(lenaFirst,visitSophie,photoFirst);
}
console.log('Проверены восемь маршрутов школьного звонка, повторные вопросы, журнал, вложения и оба эпилога.');

const hall=row('scenes',24);
function checkOpening(from,branch,answer){
  const before={...bellHistory,finished:bellHistory.finished.filter(id=>id!==75)};
  let game=createSceneTest(project,from,null,before);
  assert.ok(!game.move(24));
  assert.ok(!game.storyEntries().some(entry=>entry.id===86));
  if(from===7)assert.ok(game.move(8));
  assert.ok(game.begin('quests',75));
  for(let n=game.current('quests',75);n;n=game.current('quests',75)){
    assert.ok(!game.move(24));
    assert.ok(game.advance('quests',75,n.answers[branch]?.id));
  }
  if(from===7)assert.ok(game.move(7));
  assert.ok(game.move(24));
  assert.ok(game.begin('quests',86));
  for(const speaker of [5,3]){
    assert.equal(game.current('quests',86).speaker,speaker);
    assert.ok(game.advance('quests',86));
  }
  game.abandon('quests',86);
  const other=from===7?8:7;
  assert.ok(game.move(other));
  game=create(project,game.s);
  for(const [person,scene] of [[5,8],[4,7],[3,6]])assert.equal(game.placement(row('people',person)).scene,scene);
  assert.ok(game.move(24));
  assert.ok(game.begin('quests',86));
  const question=game.current('quests',86);
  assert.equal(question.speaker,4);
  assert.ok(game.advance('quests',86,question.answers[answer].id));
  if(answer){
    assert.deepEqual(game.current('quests',86).photos,['station-then-and-now']);
    assert.ok(game.advance('quests',86));
  }
  assert.equal(game.stage(86),'done');
  assert.ok(game.move(from));
  assert.ok(game.move(24));
  assert.ok(!game.begin('quests',86));
  assert.ok(!game.s.journal.some(entry=>entry.id===86));
}
for(const from of [7,8])for(const branch of [0,1,2])for(const answer of [0,1])checkOpening(from,branch,answer);

for(const [id,bell,george] of [['gallery-open',false,false],['gallery-bell',true,false],['gallery-george',true,true]]){
  const preset=project.testHistories.find(h=>h.id===id);
  const saved=createSceneTest(project,7,null,preset).s;
  assert.ok(!saved.quests[86]);
  const game=create(project,saved);
  assert.ok(game.move(24));
  assert.equal(game.stage(84),'new');
  const before=copy(game.s);
  const visible=hall.props.filter(item=>game.test(item.when));
  assert.ok(!visible.some(item=>item.image==='gallery-map'));
  assert.equal(visible.some(item=>item.slot==='base-1'&&item.card===2),bell);
  assert.ok(!hall.props.some(item=>item.slot?.startsWith('print-')));
  const collection=model.exhibition(hall,game.test);
  const grouped=model.displayGroups(visible.map(item=>({...item,display:model.byId(model.slots,item.slot)?.display})));
  assert.deepEqual(grouped.map(item=>item.id),bell?['notes','stand-1']:['notes']);
  assert.equal(grouped[0].items.length,0);
  if(bell)assert.equal(grouped[1].items.length,1);
  assert.deepEqual(collection.panels.map(board=>board.cards.map(model.cover)),[['phone-booth-1985'],[]]);
  assert.ok(collection.cards[0].compare);
  assert.deepEqual(collection.cards[0].photos,['phone-booth-1985','phone-booth-place-today']);
  assert.deepEqual(collection.markers[0].cards.map(card=>card.id),bell?[1,2]:[1]);
  if(bell)assert.deepEqual(collection.cards[1].sections.flatMap(row=>row.photos),george?['school-bell-george']:[]);
  assert.deepEqual(model.exhibition(hall,game.test),collection);
  assert.deepEqual(game.s,before);
}
assert.equal(new Set(model.slots.map(slot=>slot.id)).size,5);
const fullRoom=model.displayGroups(model.slots);
assert.deepEqual(fullRoom.map(group=>group.items.length),[0,1,1,1,1,1]);
for(const group of fullRoom){
  for(const item of group.items){
    const {x,y,w,h}=item.detail;
    assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=100&&y+h<=100);
    for(const other of group.items.filter(o=>o!==item)){
      const b=other.detail;
      assert.ok(x+w<=b.x||b.x+b.w<=x||y+h<=b.y||b.y+b.h<=y);
    }
  }
}
const noteProject=copy(project),noteHall=row('scenes',24,noteProject);
noteHall.notes=[1,2];
model.validate(noteProject,project);
const noteGame=create(noteProject);
noteGame.s.quests[75]={stage:'done'};
assert.deepEqual(model.exhibition(noteHall,noteGame.test).notes.map(n=>n.card),[1]);
assert.deepEqual(model.exhibition(noteHall,()=>true).notes.map(n=>n.card),[1,2]);
noteHall.notes=[1,1];
assert.throws(()=>model.validate(noteProject),/записок/);
noteHall.notes=[];
const comparison=noteHall.cards[0];
assert.deepEqual(model.comparisonLabels({}),['Тогда','Сейчас']);
comparison.compareLabels=[' Зима ','Лето'];
model.validate(noteProject,project);
assert.deepEqual(model.comparisonLabels(model.exhibition(noteHall,()=>true).cards[0]),['Зима','Лето']);
comparison.compareLabels=['1985','  '];
assert.deepEqual(model.comparisonLabels(comparison),['1985','Сейчас']);
for(const bad of [['До'],['До',42],'До / После']){
  comparison.compareLabels=bad;
  assert.throws(()=>model.validate(noteProject),/подписи двух кнопок/);
}
delete comparison.compareLabels;
noteHall.cards[0].photos.pop();
assert.throws(()=>model.validate(noteProject),/сравнения/);
const extended=copy(project),gallery=row('scenes',24,extended);
const print={image:'album-print',print:'station-today',slot:'base-5',layer:2,when:model.empty()};
gallery.props.push(print);
model.validate(extended,project);
for(const [key,value] of [['slot','base-1'],['slot','print-1'],['print','missing'],['card',300],['area',{x:95,y:0,w:8,h:5}]]){
  const bad=copy(extended);
  row('scenes',24,bad).props.at(-1)[key]=value;
  assert.throws(()=>model.validate(bad),/scenes #24/);
}
gallery.markers[0].cards.push(300);
assert.throws(()=>model.validate(extended),/отметки/);
const boardDraft=copy(project),room=row('scenes',24,boardDraft);
assert.equal(room.cards[0].group,7);
room.cards[0].board=2;
room.cards[0].cover='phone-booth-place-today';
room.cards[1].board=3;
assert.throws(()=>model.validate(boardDraft),/фотостенд/);
const oldBoards=model.readBrowserProject({getItem:()=>JSON.stringify(boardDraft)},project);
assert.deepEqual(row('scenes',24,oldBoards).cards.map(card=>card.board),[2,2]);
room.cards[1].board=1;
model.validate(boardDraft,project);
const active=model.exhibition(room,()=>true).panels;
assert.deepEqual(active.map(board=>board.cards.length),[1,1]);
// Measure the three gaps between the poster and the notes frame in scene pixels.
const [leftBoard,rightBoard]=active.map(({area})=>({
  left:Math.round(area.x*972/100),right:Math.round((area.x+area.w)*972/100)
}));
assert.deepEqual([leftBoard.left-241,rightBoard.left-leftBoard.right,818-rightBoard.right],[43,43,43]);
assert.equal(model.cover(active[1].cards[0]),'phone-booth-place-today');
assert.ok(model.exhibition(room,()=>false).panels.every(board=>!board.cards.length));
delete room.cards[1].group;
assert.throws(()=>model.validate(boardDraft),/Выберите сюжет/);
room.cards[1].group=7;
assert.throws(()=>model.validate(boardDraft),/уже представлен/);
room.cards[1].group=8;
room.cards[1].photos.unshift(room.cards[0].cover);
assert.throws(()=>model.validate(boardDraft),/уже представляет/);
room.cards[1].photos.shift();
room.cards[0].board=4;
assert.throws(()=>model.validate(boardDraft),/фотостенд/);
room.cards[0].board=1;
room.cards[0].cover='station-today';
assert.throws(()=>model.validate(boardDraft),/снимок/);
const legacy=copy(project),oldRoom=row('scenes',24,legacy);
delete oldRoom.cards[0].board;
delete oldRoom.cards[0].group;
oldRoom.props.push({image:'gallery-map'},
  {image:'gallery-george',slot:'print-1',card:2,when:{quest:85,stage:'done'}},
  {image:'gallery-ruth',slot:'wall-1',card:1},{image:'gallery-flowers',slot:'wall-2',card:1},
  {...print,slot:'wall-15'});
const migrated=model.readBrowserProject({getItem:()=>JSON.stringify(legacy)},project);
const migratedHall=row('scenes',24,migrated);
assert.ok(!migratedHall.props.some(item=>item.image==='gallery-map'||item.slot?.startsWith('wall-')));
assert.deepEqual(model.exhibition(migratedHall,()=>true).panels[0].cards.map(model.cover),['phone-booth-1985']);
assert.equal(migratedHall.cards[0].group,7);
oldRoom.cards[0].when={quest:75,stage:'done'};
assert.equal(row('scenes',24,model.readBrowserProject({getItem:()=>JSON.stringify(legacy)},project)).cards[0].group,7);
assert.ok(migratedHall.cards.some(card=>!card.board&&card.photos.includes('station-today')));
assert.deepEqual(migratedHall.markers,hall.markers);
assert.ok(!migratedHall.props.some(item=>item.slot?.startsWith('print-')));
assert.deepEqual(migratedHall.cards[1].sections,hall.cards[1].sections);
console.log('Проверены 12 маршрутов выставки, два фотостенда, уникальность сюжетов и снимков, тумбы и записки.');
