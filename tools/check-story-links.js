const assert=require('node:assert/strict');
const {readTown,town:M}=require('./project');
const engine=require('../apps/game/town-engine');
const order=require('../apps/editor/town-story-order');
const {analyze}=require('../apps/editor/town-story-links');
const p=readTown(),before=structuredClone(p);
const result=(project,id)=>project.groups.flatMap(g=>g.results??[]).find(r=>r.id===id);
const index=analyze(p);
assert(index.objects.every(o=>o.owner && (o.owner.type==='world'||o.group)));
assert(index.impact(3).owned.some(o=>o.part==='exercise/1' && o.id===9));
assert(index.impact(2).owned.some(o=>o.image==='gazebo-camera' && o.owner.id===37));
assert(index.impact(9).owned.some(o=>o.part==='door/26'));
assert(index.impact(6).owned.some(o=>o.type==='flags' && o.id===4));
assert(index.impact(6).tests.some(l=>l.from.part==='history/mia-photo' && l.to.id===38));
assert(index.impact(2).incoming.every(l=>!l.from.test));
assert(index.consumers(1).some(l=>l.from.type==='sms' && l.from.id===5 && l.path==='when.all[1].result'));
assert(index.consumers(1).some(l=>l.from.part==='placement/12'));
assert(index.consumers(4).some(l=>l.from.part==='door/27'));
assert(index.impact(7).incoming.some(l=>l.from.group===8 && l.to.id===4));
assert(index.impact(9).outgoing.some(l=>l.to.group===7 && l.to.id===4));
assert.deepEqual(new Set(index.impact(7).lost.map(e=>e.group)),new Set([8,9]));
assert(index.impact(3).lost.some(e=>e.group===9)); // Через СМС и историю Рут.
assert(index.impact(3).indirect.some(path=>path.join('/')==='3/7/9'));
assert(index.impact(2).indirect.every(path=>new Set(path).size===path.length));
assert(index.consumers(4).some(l=>l.from.part==='card/1'));
assert.deepEqual(index.impact(8).lost,[]); // Исчезнет экспонат, вход останется.
assert(index.impact(8).incoming.some(l=>l.from.image==='gallery-bell'));
assert.deepEqual(p,before);

// Даже у двух одновременных завершений источники различимы в изолированном тесте.
const edited=structuredClone(p);
result(edited,2).source=43;
M.validate(edited,p);
assert.deepEqual(edited.sms,p.sms);
assert.deepEqual(order.lostEntries(p,edited),[]);
const run=(project,finished)=>engine.createSceneTest(project,1,null,{finished});
const saved=run(p,[13,38]).s;
assert(saved.sms[5].delivered);
const resumed=engine.create(edited,saved);
assert(!resumed.test({result:2}));
assert(resumed.s.sms[5].delivered); // Выданное сообщение остаётся в профиле.
assert(!run(edited,[13,38]).s.sms[5]);
assert(run(edited,[43,38]).s.sms[5].delivered);
result(edited,2).source=14;
assert(run(edited,[14]).test({result:2})); // Факт мини-игры.
result(edited,2).source=10;
assert(order.lostEntries(p,edited).some(e=>e.type==='sms' && e.id===5));

// Версия диалога зависит от источника условия, но не от подписи результата.
const dialogProject=structuredClone(p);
const row=dialogProject.sms.find(s=>s.dialog.nodes.some(n=>n.answers.length));
const answer=row.dialog.nodes.flatMap(n=>n.answers)[0];
answer.when={any:[{result:2},{flag:1}]};
assert(analyze(dialogProject).consumers(2).some(l=>l.path.endsWith('.answers#'+answer.id+'.when.any[0].result')));
const updated=structuredClone(dialogProject);
const version=()=>M.byId(updated.sms,row.id).dialog.version;
result(updated,2).name='Корица у Нины';
M.prepare(updated,dialogProject);
assert.equal(version(),row.dialog.version);
result(updated,2).source=43;
M.prepare(updated,dialogProject);
assert.equal(version(),row.dialog.version+1);

function invalid(change,reason){
  const draft=structuredClone(p);
  change(draft);
  assert.throws(()=>M.validate(draft,p),reason);
}
invalid(d=>{result(d,2).source=38;},/этой истории/);
invalid(d=>{result(d,2).id=1;},/повторный ID/);
invalid(d=>{result(d,1).name=result(d,6).name;},/уникальное название/);
invalid(d=>{delete M.byId(d.groups,3).results;},/results #2/);
invalid(d=>{d.next.results=1;},/счётчик/);
invalid(d=>{M.byId(d.quests,52).when={result:1,stage:'done'};},/одной ссылкой/);
for(const find of [d=>d.flags[0],d=>d.testHistories[0],d=>d.scenes.flatMap(s=>s.doors)[0],
  d=>d.scenes.flatMap(s=>s.props)[0],d=>M.byId(d.scenes,9).exercises[0]])
  invalid(d=>{find(d).owner={type:'quests',id:987654};},/владелец/);
const previous=structuredClone(p);
previous.next.results++;
const reuse=structuredClone(previous);
reuse.groups[0].results.push({id:p.next.results,name:'Повтор',source:2});
assert.throws(()=>M.validate(reuse,previous),/зарезервирован/);
console.log('Проверены владельцы, отчёт по историям, смена источника результата, сохранение и граф доступности.');
