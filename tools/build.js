const fs = require('fs');
const path = require('path');
const {root,read,bundle} = require('./project');
const output = path.join(root,'dist');
const compiled = bundle(read());
fs.mkdirSync(output,{recursive:true});
for (const file of fs.readdirSync(path.join(root,'apps/game'))) {
  fs.copyFileSync(path.join(root,'apps/game',file),path.join(output,file));
}
fs.writeFileSync(path.join(output,'lines.js'),compiled);
console.log('Web build: '+output);

