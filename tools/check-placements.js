const assert=require('node:assert/strict');
const {town,readTown}=require('./project');
const {create,createSceneTest}=require('../apps/game/town-engine');
const project=readTown(), original=structuredClone(project);
const person=id=>town.byId(project.people,id);
const relations=town.placementRelations(project);
const gazebo=relations.find(r=>r.person===10 && r.scene===11);
assert.deepEqual(gazebo.meetings,[52,53,60,61,62,63,64,65,66]);
assert.deepEqual(gazebo.links.map(l=>l.id),[38,53]);
assert.deepEqual(gazebo.links[1].paths,['placements[0].when.all[1].any[0].quest','placements[0].when.all[1].any[1].quest']);
assert.deepEqual(relations.filter(r=>r.meetings.includes(86)).map(r=>r.person).sort(),[3,4,5]);
assert.ok(!relations.some(r=>r.meetings.includes(3))); // У факта остались поля сцены и персонажа.
assert.deepEqual(town.meetingPeople({mode:'spot',dialog:{},person:3,participants:[4]}),[4]);
assert.deepEqual(town.meetingPeople({mode:'auto',dialog:{},person:3,participants:[3,4]}),[3,4]);
assert.ok(relations.some(r=>r.person===3 && r.links.some(l=>l.type==='sms' && l.id===4)));

// Две записи одного персонажа в одной сцене остаются разными правилами.
const draft=structuredClone(project);
const sophie=town.byId(draft.people,10);
sophie.placements.push({...structuredClone(sophie.placements[0]),id:town.take(draft,'placements'),when:{flag:1}});
const rules=town.placementRelations(draft).filter(r=>r.person===10 && r.scene===11);
assert.equal(rules.length,2);
assert.notEqual(rules[0].id,rules[1].id);
assert.deepEqual(rules[1].links,[{type:'flags',id:1,paths:['placements[2].when.flag']}]);
assert.deepEqual(rules[1].meetings,gazebo.meetings);
town.byId(draft.quests,52).scene=14;
assert.ok(town.placementRelations(draft).every(r=>!r.meetings.includes(52)||r.scene===14));

// Синтетические предыстории проверяют также пересечения независимых веток.
for(const [finished,scene] of [[[],undefined],[[38],11],[[38,53],undefined],[[38,78],14],[[38,78,79],11]]){
  const game=createSceneTest(project,11,null,{finished});
  assert.equal(game.placement(person(10))?.scene,scene);
  assert.equal(game.topics(10).some(q=>q.id===52),scene===11);
  assert.equal(create(project,game.s).placement(person(10))?.scene,scene);
}
const exhibit=createSceneTest(project,24,null,{finished:[37,75]});
const after=createSceneTest(project,24,null,{finished:[37,75,86]});
for(const [id,home] of [[3,6],[4,7],[5,8]]){
  assert.equal(exhibit.placement(person(id)).scene,24);
  assert.equal(exhibit.placement(person(id)).dialogOnly,true);
  assert.equal(exhibit.placement(person(id),home).scene,home);
  assert.equal(after.placement(person(id)).scene,home);
}
// При равенстве приоритетов перестановка карточек не меняет место встречи.
const tie=structuredClone(project),actor=town.byId(tie.people,10);
const first=actor.placements.find(r=>r.scene===11);
for(const rule of actor.placements)rule.priority=5;
const overlap=createSceneTest(tie,11,null,{finished:[38,78]});
assert.equal(overlap.placement(actor).id,first.id);
actor.placements.reverse();
town.validate(tie,project);
assert.equal(create(tie,overlap.s).placement(actor).id,first.id);
assert.equal(town.placementRelations(tie).find(r=>r.meetings.includes(52)).id,first.id);

// В сохранение попадает ID, а не позиция Мии в списке. Удержание не открывает тему.
const coffee=createSceneTest(project,4);
const seat=coffee.placement(person(3));
coffee.s.quests[35]={stage:'done'};
coffee.settle();
assert.equal(coffee.s.visitPlacementIds[3],seat.id);
assert.equal(coffee.placement(person(3)),undefined);
assert.equal(coffee.visiblePlacement(person(3)).id,seat.id);
const saved=JSON.parse(JSON.stringify(coffee.s));
const edit=structuredClone(project),mia=town.byId(edit.people,3);
mia.placements.reverse();
const resumed=create(edit,saved);
assert.equal(resumed.visiblePlacement(mia).id,seat.id);
assert.equal(resumed.stage(35),'done');
assert.deepEqual(resumed.topics(3),[]);
resumed.enterScene(2);
assert.equal(resumed.s.visitPlacementIds,undefined);
resumed.enterScene(4);
assert.equal(resumed.visiblePlacement(mia),undefined);
const legacy={...saved,visitPlacements:{3:seat.id}};
delete legacy.visitPlacementIds;
assert.equal(create(edit,legacy).visiblePlacement(mia),undefined);
mia.placements=mia.placements.filter(r=>r.id!==seat.id);
town.validate(edit,project);
const removed=create(edit,saved);
assert.equal(removed.visiblePlacement(mia),undefined);
assert.equal(removed.s.visitPlacementIds,undefined);
assert.equal(removed.stage(35),'done');
const reused=structuredClone(edit);
town.byId(reused.people,3).placements.push(structuredClone(seat));
assert.throws(()=>town.validate(reused,edit),/зарезервирован/);

// Создание, копирование и отсутствие любого места у персонажа.
const copy=structuredClone(project);
const extra=town.duplicate(copy,'people',person(10));
assert.equal(extra.placements[0].id,project.next.placements);
town.validate(copy,project);
extra.placements=[];
town.validate(copy,project);
assert.equal(create(copy).visiblePlacement(extra),undefined);
const newId=town.take(copy,'placements');
assert.ok(newId>project.next.placements);
extra.placements.push({...structuredClone(seat),id:newId});
town.validate(copy,project);
for(const id of [undefined,0,-1,1.2,'1',seat.id]){
  extra.placements[0].id=id;
  assert.throws(()=>town.validate(copy),/ID/);
}
extra.placements[0].id=newId;
copy.next.placements=newId;
assert.throws(()=>town.validate(copy),/счётчик/);
const oldDraft=structuredClone(project);
delete oldDraft.next.placements;
for(const p of oldDraft.people)for(const rule of p.placements)delete rule.id;
oldDraft.people[0].name='Мой бариста';
const converted=town.readBrowserProject({getItem:()=>JSON.stringify(oldDraft)},project);
assert.equal(converted.people[0].name,'Мой бариста');
assert.deepEqual(town.readBrowserProject({getItem:()=>JSON.stringify(converted)},project),converted);

// Владелец, условие и место встречи независимы. Просмотр и повторное
// использование не выделяют ID и не переписывают ни персонажа, ни задание.
assert.deepEqual(gazebo.owner,{type:'groups',id:6});
assert.equal(gazebo.ownerGroup,6);
assert.equal(relations.find(r=>r.id===5).owner.type,'world');
assert.equal(town.addPlacement(project,52,10,{reuse:12}),12);
assert.throws(()=>town.addPlacement(project,52,10,{reuse:13}),/нет такого/);
assert.throws(()=>town.addPlacement(project,52,3),/участника/);
assert.throws(()=>town.addPlacement(project,3,3),/участника/);
assert.throws(()=>town.addPlacement(project,52,10,{period:'after',after:52}),/другое/);
assert.throws(()=>town.addPlacement(project,52,10,{priority:NaN}),/приоритет/);
const proposed=town.planPlacement(project,52,10);
assert.deepEqual(proposed.rule.owner,{type:'groups',id:6});
assert.deepEqual(proposed.impact.meetings,gazebo.meetings);
assert.ok(proposed.impact.competitors.some(c=>c.id===13 && c.higher && c.affected.includes(52)));
const local=town.planPlacement(project,52,10,{priority:4});
assert.ok(!local.impact.competitors.some(c=>c.id===13));
const globalRule=town.planPlacement(project,52,10,{priority:4,local:false});
assert.ok(globalRule.impact.competitors.some(c=>c.id===13 && !c.higher && c.affected.includes(79)));
const participant=town.planPlacement(project,86,3,{owner:'quests'});
assert.deepEqual(participant.rule.owner,{type:'quests',id:86});
assert.equal(participant.rule.dialogOnly,true);
assert.equal(participant.rule.scene,24);
assert.deepEqual(town.planPlacement(project,35,3,{owner:'world'}).rule.owner,{type:'world'});
assert.deepEqual(project,original);

const created=structuredClone(project);
const actorCopy=town.byId(created.people,10);
actorCopy.placements=[];
const id=town.addPlacement(created,53,10,{owner:'quests',period:'after',after:38,image:'sophie-gazebo'});
assert.equal(id,project.next.placements);
assert.equal(created.next.placements,id+1);
town.validate(created,project);
assert.equal(createSceneTest(created,11).placement(actorCopy),undefined);
const waiting=createSceneTest(created,11,null,{finished:[38]});
assert.equal(waiting.placement(actorCopy).id,id);
assert.equal(waiting.topics(10)[0].id,52);
assert.equal(waiting.placement(actorCopy,14),undefined);
for(const stage of ['paused','done']){
  waiting.s.quests[53]={stage};
  assert.equal(waiting.placement(actorCopy),undefined);
}
waiting.s.quests[53]={stage:'active'};
assert.equal(create(created,waiting.s).placement(actorCopy).id,id);
const rule=actorCopy.placements[0];
for(const owner of [{type:'groups',id:999},{type:'quests',id:999},{type:'world',id:6},{type:'bad'}]){
  rule.owner=owner;
  assert.throws(()=>town.validate(created,project),/владелец/);
}
rule.owner={type:'quests',id:60};
created.quests=created.quests.filter(q=>q.id!==60);
assert.throws(()=>town.validate(created,project),/владелец/);

// На старте по нажатию или принятию персонаж нужен до перехода в active.
for(const [quest,who,scene,preset] of [[42,8,10,{finished:[39]}],[1,2,5,{accepted:[1]}],[52,10,11,{finished:[38]}]]){
  const sample=structuredClone(project),npc=town.byId(sample.people,who);
  npc.placements=[];
  town.addPlacement(sample,quest,who);
  town.validate(sample,project);
  assert.equal(createSceneTest(sample,scene).placement(npc),undefined);
  const game=createSceneTest(sample,scene,null,preset);
  assert.ok(game.begin('quests',quest));
  assert.ok(game.current('quests',quest));
}
assert.deepEqual(project,original);
console.log('Проверены связи размещений, приоритеты Софи, возврат после выставки и повторное открытие игры.');
