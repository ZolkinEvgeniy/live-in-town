const assert=require('node:assert/strict');
const {readTown,town}=require('./project');
const p=readTown(),before=structuredClone(p);
const story=id=>town.storyScope(p,id);
const key=({type,id})=>type+'/'+id;

// Карточки входят ровно в одну историю. У общего мира собственные ID.
const actual=p.groups.flatMap(g=>story(g.id).cards.map(key));
const expected=['quests','mail','sms'].flatMap(type=>p[type].map(row=>type+'/'+row.id));
assert.deepEqual(actual.sort(),expected.sort());
assert.equal(story(0),null);
assert.ok(story(1).cards.some(c=>key(c)==='mail/1'));
assert.ok(story(1).cards.some(c=>key(c)==='sms/7'));
assert.ok(story(1).world.people.includes(1));
const path=story(6);
assert.ok(path.cards.some(c=>c.id===55 && c.fact));
assert.ok(!path.cards.some(c=>c.id===38));
assert.equal(path.world.people.filter(id=>id===1).length,1);
assert.ok(path.world.scenes.includes(11));
assert.ok(!path.world.scenes.includes(0));
assert.ok(story(9).world.people.includes(3)); // Дополнительный участник.

// Софи в беседке зависит от двух историй. Повтор ссылки в ИЛИ не дублирует её.
const sophie=s=>s.placements.find(place=>place.person===10 && place.scene===11);
assert.deepEqual(sophie(path).links.map(key),['quests/38','quests/53']);
assert.deepEqual(sophie(story(2)),sophie(path));
assert.ok(!sophie(story(8)));
assert.ok(story(2).placements.some(place=>place.links.some(ref=>key(ref)==='sms/4')));
assert.deepEqual(p,before);

// Перестановка, переименование и перенос в черновике не требуют пересчёта сохранённых списков.
const empty={id:p.next.groups,name:path.name};
p.groups.unshift(empty);
p.groups.reverse();
assert.deepEqual(story(empty.id),{...empty,cards:[],world:{people:[],scenes:[]},placements:[]});
town.byId(p.groups,6).name='Другая тропа';
assert.deepEqual(story(6),{...path,name:'Другая тропа'});
town.byId(p.quests,53).group=empty.id;
// Перенос упомянутого задания меняет зависимость, но не владельца правила.
assert.equal(sophie(story(6)).ownerGroup,6);
assert.deepEqual(sophie(story(empty.id)),sophie(path));
assert.deepEqual(story(empty.id).cards.map(key),['quests/53']);
assert.ok(story(6).world.people.includes(10));
assert.ok(story(empty.id).world.people.includes(10));
const workshop=s=>s.placements.find(place=>place.id===13);
assert.deepEqual(workshop(story(8)).owner,{type:'quests',id:79});
town.byId(p.quests,79).group=empty.id;
assert.equal(workshop(story(empty.id)).ownerGroup,empty.id);
assert.equal(workshop(story(8)).ownerGroup,empty.id);
console.log('Проверены состав историй, общий мир и межсюжетные условия размещения персонажей.');
