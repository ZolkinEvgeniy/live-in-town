const fs = require('node:fs');
const path = require('node:path');
const {root,read,readTown,bundle,townBundle,assetsBundle,artDir,images} = require('./project');

const output = path.join(root,'dist');
const stage = path.join(root,'dist.tmp');
const game = path.join(stage,'game');
const editor = path.join(stage,'editor');

// These paths are generated locally. Reject redirects, junctions and symlinks before replacing them.
for(const directory of [stage,output]){
  if(fs.existsSync(directory) && fs.realpathSync(directory)!==path.join(fs.realpathSync(root),path.basename(directory)))
    throw Error('Некорректная папка сборки: '+directory);
}
fs.rmSync(stage,{recursive:true,force:true});
fs.cpSync(path.join(root,'apps/game'),game,{recursive:true});
fs.cpSync(path.join(root,'apps/editor'),editor,{recursive:true});
fs.writeFileSync(path.join(editor,'reference-data.js'),require('./reference-data').referenceBundle());
fs.writeFileSync(path.join(game,'lines.js'),bundle(read()));
fs.writeFileSync(path.join(game,'town-data.js'),townBundle(true));
fs.writeFileSync(path.join(game,'learning-data.js'),require('./learning-data').learningBundle());
fs.writeFileSync(path.join(game,'town-assets.js'),assetsBundle());
for(const file of [...images,...require('./resources').verify(root,readTown())]){
  const target=path.join(game,'art',file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(path.join(artDir,file),target);
}
fs.writeFileSync(path.join(stage,'index.html'),`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=game/index.html">
<title>Live in Town</title></head><body><a href="game/index.html">Открыть игру</a> · <a href="editor/index.html">Мастерская</a></body></html>
`);
fs.rmSync(output,{recursive:true,force:true});
fs.renameSync(stage,output);
console.log('Браузерная сборка игры и редактора: '+output);
