// Чтение пакета в памяти. Пути из пакета никогда не используются для записи файлов.
const MaterialPackage = (() => {
  'use strict';
  const limit=32*1024*1024, decoder=new TextDecoder('utf-8',{fatal:true});
  const assert=(ok,text)=>{if(!ok) throw Error(text);};
  const json=value=>JSON.parse(decoder.decode(value),(key,v)=>{
    assert(!['__proto__','prototype','constructor'].includes(key),'Запрещённое имя поля');
    return v;
  });
  const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
    x=>x.toString(16).padStart(2,'0')).join('');
  const version=value=>sha(new TextEncoder().encode(JSON.stringify(value)));
  function safe(name){
    assert(typeof name==='string' && !/[\\:\u0000-\u001f]/.test(name) &&
      name.split('/').every(part=>part && part!=='.' && part!=='..'),'Недопустимый путь файла');
    return name;
  }
  async function unzip(bytes){
    const files=new Map(),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    let end=bytes.length-22;
    while(end>=0 && end>=bytes.length-65557 && u32(end)!==0x06054b50)end--;
    assert(end>=0 && u32(end)===0x06054b50 && u16(end+10)<=500,'Повреждён ZIP или слишком много файлов');
    let offset=u32(end+16),total=0;
    for(let i=0;i<u16(end+10);i++){
      assert(u32(offset)===0x02014b50 && !(u16(offset+8)&1),'Недоступная запись ZIP');
      const codec=u16(offset+10),len=u32(offset+20),size=u32(offset+24),header=u32(offset+42);
      const name=decoder.decode(bytes.subarray(offset+46,offset+46+u16(offset+28)));
      offset+=46+u16(offset+28)+u16(offset+30)+u16(offset+32);
      if(name.endsWith('/')){safe(name.slice(0,-1));continue;}
      safe(name);
      assert(!files.has(name) && u32(header)===0x04034b50 && (codec===0 || codec===8),'Повтор или неподдерживаемая запись ZIP');
      assert((total+=size)<=limit,'Пакет больше 32 МБ');
      const start=header+30+u16(header+26)+u16(header+28);
      assert(start+len<=bytes.length && (codec || size===len),'Неверный размер файла ZIP');
      let raw=bytes.subarray(start,start+len);
      if(codec){
        const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        const data=new Uint8Array(size);
        let pos=0;
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          if(pos+value.length>size){await reader.cancel();throw Error('Неверный размер данных ZIP');}
          data.set(value,pos);pos+=value.length;
        }
        assert(pos===size,'Неполный файл ZIP');
        raw=data;
      }
      files.set(name,raw);
    }
    return files;
  }
  function base64(bytes){
    let text='';
    for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return btoa(text);
  }
  async function read(source){
    const input=Array.from(source);
    assert(input.length && input.length<=500 && input.reduce((n,f)=>n+f.size,0)<=limit,'Пустой или слишком большой пакет');
    let files=new Map(),single=false;
    if(input.length===1 && /\.zip$/i.test(input[0].name))files=await unzip(new Uint8Array(await input[0].arrayBuffer()));
    else for(const file of input){
      single=input.length===1 && !file.webkitRelativePath && !file.path;
      const path=safe(single?'manifest.json':file.path||file.webkitRelativePath.split('/').slice(1).join('/'));
      assert(!files.has(path),'Повтор файла '+path);
      files.set(path,new Uint8Array(await file.arrayBuffer()));
    }
    assert(files.has('manifest.json'),'В корне нужен manifest.json');
    const p=json(files.get('manifest.json')),assets=new Map();
    assert(p.formatVersion===1 && ['full','partial','update'].includes(p.kind) &&
      ['id','title','description','created','author'].every(k=>typeof p[k]==='string' && p[k].trim()) &&
      Array.isArray(p.files) && Array.isArray(p.dependencies) && Array.isArray(p.changes) && p.changes.length,
      'Проверьте описание пакета и версию формата');
    for(const f of p.files){
      const path=safe(f.path),data=files.get(path);
      assert(!single && data && !assets.has(path),'Нет файла или повтор '+path);
      assert(data.length===f.bytes && await sha(data)===f.sha256,'Не совпадает размер или SHA-256 файла '+path);
      const png=/\.png$/i.test(path);
      assert(png?data[0]===137 && data[1]===80:/\.jpe?g$/i.test(path) && data[0]===255 && data[1]===216,'Нужен PNG или JPEG');
      assets.set(path,{sha256:f.sha256,data:'data:image/'+(png?'png':'jpeg')+';base64,'+base64(data)});
    }
    assert(files.size===assets.size+1,'В пакете есть файлы вне описания');
    for(const c of p.changes){
      if(c.baseVersion!==undefined)assert(Object.hasOwn(c,'base') && await version(c.base)===c.baseVersion,'Неверная версия поля '+c.id);
    }
    return {p,assets};
  }
  return {read,version};
})();
if(typeof module!=='undefined')module.exports=MaterialPackage;
