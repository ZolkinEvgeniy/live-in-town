// Каталог общих рисунков и ссылки на загруженные автором файлы.
const TownResources=((layers,catalog)=>{
  'use strict';
  const byId=new Map(),sprites=new Map(),art={scene:[],map:[],person:['none'],device:['none'],portrait:[],prop:[],photo:['none']};
  const album=[],names={none:'Фон сцены','album-print':'Снимок из фотоальбома'};
  const files=new Set();
  for(const entry of catalog){
    const {type,id,name,frame,layer}=entry;
    const sheet=type==='map'?layers.map:layers.scenes[frame];
    const sprite=layer && sheet?.layers[layer];
    const file=entry.file??(type==='photo'?layers.photos[id]?.file:layer?sprite?.file:sheet?.background);
    if(!art[type] || !file || !name || byId.has(type+'/'+id))throw Error('Проверьте ресурс '+id);
    const item={...entry,file,sheet,sprite};
    byId.set(type+'/'+id,item);
    if(sprite)sprites.set(id,item);
    art[type].push(id);names[id]=name;
    if(type==='photo')album.push({id,name});
    files.add(file);
  }
  art.prop.push('album-print');
  // Дополнительные кадры, доски и служебные слои входят в тот же комплект.
  for(const sheet of Object.values(layers.scenes)){
    files.add(sheet.background);
    for(const layer of Object.values(sheet.layers))files.add(layer.file);
  }
  const file=entry=>/^[a-f0-9]{64}\.(jpg|png)$/.test(entry?.resource)?'uploads/'+entry.resource:null;
  function custom(p){
    return [...(p.album??[]).map(row=>({row,type:'photo'})),...p.scenes.filter(s=>s.backdrop).map(s=>({row:s.backdrop,type:'background'}))];
  }
  function uses(p){
    const refs=[];
    function add(id,where,group,scene,type="photo"){
      if(id && id!=='none' && id!=='album-print')refs.push({id,type,where,group,scene});
    }
    const owner=row=>row.owner?.type==='groups'?row.owner.id:p.quests.find(q=>q.id===row.owner?.id && row.owner.type==='quests')?.group;
    add(p.mapArt,'Карта',null,null,'map');
    for(const person of p.people){
      add(person.avatar,person.name,null,null,'portrait');
      for(const rule of person.placements)add(rule.image,person.name+' · размещение №'+rule.id,owner(rule),rule.scene,'person');
    }
    for(const d of p.devices)add(d.image,d.name,null,null,'device');
    for(const s of p.scenes){
      add(s.art,s.name,null,s.id,'scene');
      if(s.backdrop)add(s.id,s.name,null,s.id,'background');
      for(const o of s.props)add(o.image==='album-print'?o.print:o.image,s.name,owner(o),s.id,o.image==='album-print'?'photo':'prop');
      for(const card of s.cards??[])for(const part of [card,...card.sections])
        for(const id of part.photos)add(id,s.name+' · '+card.title.ru,card.group,s.id);
    }
    for(const q of [...p.quests,...p.sms])for(const n of q.dialog?.nodes??[])for(const part of [n,...n.answers])
      for(const id of part.photos??[part.photo])add(id,q.name+' · реплика №'+n.id,q.group);
    return refs;
  }
  return {art,names,album,byId,sprites,files:[...files],file,custom,uses};
})(typeof module!=='undefined'?require('../../content/art/layers.json'):townLayers,
   typeof module!=='undefined'?require('../../content/art/catalog.json'):townCatalog);
if(typeof module!=='undefined')module.exports=TownResources;
