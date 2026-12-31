const http = require('node:http');
const fs = require('node:fs');
const {isIPv4} = require('node:net');
const path = require('node:path');
const {root,read,bundle,revision,readTown,townBundle,artDir,images,assetsBundle} = require('./project');
const fromBuild = process.argv.includes('--dist');
const lanIndex = process.argv.indexOf('--lan');
const lan = lanIndex !== -1;
const address = lan ? process.argv[lanIndex+1] : '127.0.0.1';
if (lan && (!fromBuild || !isIPv4(address))) {
  console.error('Укажите IPv4 компьютера: npm run lan -- 192.168.0.10');
  process.exit(1);
}
const port = Number(process.env.TOWN_PORT || (lan ? 8080 : 4173));
const host = address+':'+port;
const files = Object.fromEntries([
  ['.js','application/javascript; charset=utf-8'],
  ['.html','text/html; charset=utf-8'],
  ['.css','text/css; charset=utf-8'],
  ['.png','image/png'], ['.jpg','image/jpeg'], ['.svg','image/svg+xml']
]);
const json = 'application/json; charset=utf-8';
const plain = 'text/plain; charset=utf-8';
const server = http.createServer(async (req,res) => {
  function send(status,type,body) {
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});
    res.end(body);
  }
  function sendFile(file) {
    const type = files[path.extname(file)];
    if(!type || !fs.existsSync(file) || !fs.statSync(file).isFile())return send(404,plain,'Страница не найдена');
    send(200,type,fs.readFileSync(file));
  }
  try {
    if (req.headers.host !== host) return send(403,plain,'Неизвестный адрес сервера');
    const url = new URL(req.url,'http://'+host);
    if(!fromBuild && url.pathname==='/api/resource'){
      const ext={'image/jpeg':'jpg','image/png':'png'}[req.headers['content-type']];
      if(req.method!=='PUT' || req.headers.origin!=='http://'+host || !ext)return send(403,plain,'Проверьте источник и тип картинки');
      const chunks=[];
      let size=0;
      for await(const chunk of req){
        size+=chunk.length;
        if(size>32*1024*1024)return send(413,plain,'Изображение больше 32 МиБ');
        chunks.push(chunk);
      }
      return send(200,json,JSON.stringify(require('./resources').put(root,Buffer.concat(chunks),ext)));
    }
    if (!fromBuild && url.pathname==='/api/incoming' && req.method==='GET')
      return send(200,json,JSON.stringify(require('./author').incoming()));
    if (!fromBuild && ['/api/town','/api/author'].includes(url.pathname)) {
      const author=url.pathname==='/api/author' && require('./author').workspace();
      if (req.method === 'GET') {
        if(author){
          const current=author.load();
          return send(200,json,JSON.stringify(url.searchParams.has('revision')?{revision:current.revision}:current));
        }
        const data = readTown();
        return send(200,json,JSON.stringify({data,revision:revision(data)}));
      }
      if(!author)return send(405,plain,'Сохраните черновик и проверьте выпуск в мастерской.');
      if (req.method !== 'PUT' || req.headers.origin !== 'http://'+host || req.headers['content-type'] !== 'application/json')
        return send(403,plain,'Недопустимый запрос');
      const parts = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 32 * 1024 * 1024) return send(413,plain,'Слишком большой сценарий');
        parts.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(parts).toString());
      const result=author.save(input);
      return result?send(200,json,JSON.stringify(result)):send(409,plain,'Другая вкладка изменила проект. Сравните редакции.');
    }
    if (req.method !== 'GET') return send(405,plain,'Метод не поддерживается');
    if (url.pathname === '/') {
      if(fromBuild)return sendFile(path.join(root,'dist/index.html'));
      res.writeHead(302,{Location:'/editor/'});
      return res.end();
    }
    if(!fromBuild){
      if (url.pathname === '/editor/reference-data.js') return send(200,files['.js'],require('./reference-data').referenceBundle());
      if (url.pathname === '/game/lines.js') return send(200,files['.js'],bundle(read()));
      if (url.pathname === '/game/town-data.js') return send(200,files['.js'],townBundle());
      if (url.pathname === '/game/learning-data.js') return send(200,files['.js'],require('./learning-data').learningBundle());
      if (url.pathname === '/game/town-assets.js') return send(200,files['.js'],assetsBundle());
    }
    if(url.pathname.startsWith('/game/art/')){
      const asset=url.pathname.slice('/game/art/'.length);
      if(!images.includes(asset) && !/^uploads\/[a-f0-9]{64}\.(jpg|png)$/.test(asset))return send(404,plain,'Изображение не найдено');
      return sendFile(path.join(fromBuild?path.join(root,'dist/game/art'):artDir,asset));
    }
    const icon = /^\/game\/icons\/([a-z-]+\.svg)$/.exec(url.pathname);
    if(icon)return sendFile(path.join(root,fromBuild?'dist':'apps','game/icons',icon[1]));
    const match = /^\/(game|editor)\/([a-z][a-z.-]+)?$/.exec(url.pathname);
    if (!match || lan && match[1]!=='game') return send(404,plain,'Страница не найдена');
    return sendFile(path.join(root,fromBuild?'dist':'apps',match[1],match[2]||'index.html'));
  } catch (error) {
    send(400,plain,error.message);
  }
});
server.on('error',error=>{console.error(error.message);process.exitCode=1;});
server.listen(port,address,()=>{
  if(!lan)console.log('Редактор: http://'+host+'/editor/');
  console.log('Игра: http://'+host+'/game/');
});
