const assert = require('assert').strict;
const vm = require('vm');
const {read,validate,bundle} = require('./project');
const data = read();
const ctx = vm.createContext({});
vm.runInContext(bundle(data),ctx);
assert.equal(vm.runInContext('lines.message.say.includes("two zero four")',ctx),true);
const edges = new Map(data.nodes.map(n=>[n.id,n.answers.map(a=>a.to)]));
const seen=new Set();
function visit(id) {
  if (seen.has(id)) return;
  seen.add(id);
  for(const next of edges.get(id)||[]) visit(next);
}
visit('welcome');
assert(seen.has('receipt'),'Чек недостижим из начала заказа');
for (const n of data.nodes) assert(seen.has(n.id),'Недостижимый шаг '+n.id);
const invalid=JSON.parse(JSON.stringify(data));
invalid.nodes[0].answers[0].to='missing-step';
assert.throws(()=>validate(invalid));
console.log('Проверены фразы, переходы, доступность шагов и путь до чека.');
require('./check-town');
require('./check-story-scope');
require('./check-placements');
require('./check-story-order');
require('./check-story-links');
require('./check-town-operations');
require('./check-story-cards');
require('./check-story-lifecycle');
require('./check-nina-dictionary');
require('./check-nina-training');
require('./check-reference');
require('../tests/import/check');
require('./check-learning');
require('./check-dictionary');
require('./check-author');

