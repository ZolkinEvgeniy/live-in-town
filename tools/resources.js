const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const R=require('../apps/game/town-resources');
const sha=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const formats={jpg:[255,216,255],png:[137,80,78,71,13,10,26,10]};
function put(root,bytes,ext){
  if(!Object.hasOwn(formats,ext) || !formats[ext].every((v,i)=>bytes[i]===v))
    throw Error('Для фотографии нужен JPEG, для фона PNG.');
  const folder=path.join(root,'content/art/uploads');
  fs.mkdirSync(folder,{recursive:true});
  const sha256=sha(bytes),resource=sha256+'.'+ext,target=path.join(folder,resource);
  if(!fs.existsSync(target))fs.writeFileSync(target,bytes,{flag:'wx'});
  else if(sha(fs.readFileSync(target))!==sha256)throw Error('Повреждён файл '+resource);
  return {sha256,resource};
}
function store(root,p){
  for(const {row,type} of R.custom(p))if(row.data){
    const ext=type==='photo'?'jpg':'png';
    const prefix=ext==='jpg'?'data:image/jpeg;base64,':'data:image/png;base64,';
    if(!row.data.startsWith(prefix))throw Error('Проверьте формат изображения '+row.id);
    const bytes=Buffer.from(row.data.slice(prefix.length),'base64');
    if(row.sha256 && row.sha256!==sha(bytes))throw Error('Содержимое файла изменено · '+row.id);
    Object.assign(row,put(root,bytes,ext));
    delete row.data;
  }
}
function verify(root,p){
  const files=new Set();
  for(const {row,type} of R.custom(p)){
    if(!row.resource && !row.path && type==='photo' && R.byId.has('photo/'+row.id))continue;
    const file=R.file(row);
    if(!file || !file.endsWith(type==='photo'?'.jpg':'.png') || row.resource.split('.')[0]!==row.sha256)
      throw Error('Не указан проверенный файл · '+(row.path??row.id));
    if(files.has(file))continue;
    const full=path.join(root,'content/art',file);
    if(!fs.existsSync(full) || sha(fs.readFileSync(full))!==row.sha256)throw Error('Нет файла или изменилось содержимое · '+file);
    files.add(file);
  }
  return [...files];
}
module.exports={put,store,verify};
