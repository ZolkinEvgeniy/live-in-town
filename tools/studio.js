const http = require('http');
const fs = require('fs');
const path = require('path');
const {root,read,bundle,validate,dialogFile,revision,effects} = require('./project');
const port = Number(process.env.TOWN_PORT || 4173);
const host = '127.0.0.1:'+port;
const mime = {'.js':'application/javascript','.html':'text/html','.css':'text/css'};
const server = http.createServer(async (req,res) => {
  function send(status,type,body) {
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});
    res.end(body);
  }
  try {
    if (req.headers.host !== host) return send(403,'text/plain','Unknown host');
    const url = new URL(req.url,'http://'+host);
    if (url.pathname === '/api/dialog') {
      if (req.method === 'GET') {
        const data = read();
        return send(200,'application/json',JSON.stringify({data,revision:revision(data),effects}));
      }
      if (req.method !== 'PUT' || req.headers.origin !== 'http://'+host || req.headers['content-type'] !== 'application/json') return send(403,'text/plain','Invalid request');
      let parts = [], size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2e6) return send(413,'text/plain','Слишком большой сценарий.');
        parts.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(parts).toString());
      validate(input.data);
      if (input.revision !== revision(read())) return send(409,'text/plain','Файл изменён в другом окне. Скопируйте свои правки и обновите страницу.');
      fs.writeFileSync(dialogFile+'.tmp',JSON.stringify(input.data,null,2)+'\n');
      fs.renameSync(dialogFile+'.tmp',dialogFile);
      return send(200,'application/json',JSON.stringify({revision:revision(input.data)}));
    }
    if (req.method !== 'GET') return send(405,'text/plain','Method not allowed');
    if (url.pathname === '/game/lines.js') return send(200,mime['.js'],bundle(read()));
    const editorBundle = path.join(root,'apps/editor/compiled/studio.js');
    if (url.pathname === '/editor/studio.js' && fs.existsSync(editorBundle)) {
      return send(200,mime['.js'],fs.readFileSync(editorBundle));
    }
    const match = /^\/(game|editor)\/([a-z.-]+)?$/.exec(url.pathname === '/' ? '/editor/' : url.pathname);
    if (!match) return send(404,'text/plain','Not found');
    const name = match[2] || 'index.html';
    const type = mime[path.extname(name)];
    const file = path.join(root,'apps',match[1],name);
    if (!type || !fs.existsSync(file)) return send(404,'text/plain','Not found');
    send(200,type,fs.readFileSync(file));
  } catch (error) { send(400,'text/plain',error.message); }
});
server.on('error',err=>{console.error(err.message);process.exitCode=1});
server.listen(port,'127.0.0.1',()=>console.log('Редактор: http://'+host+'/editor/'));

