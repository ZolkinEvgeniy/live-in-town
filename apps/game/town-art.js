/* Both clients use the same frame coordinates and PNG catalog. */
const TownArt = (() => {
  const assetRoot = new URL('art/', document.currentScript.src);
  const scenes = {home:'home', counter:'cafe-counter', table:'cafe-window', pickup:'post', studio:'photolab'};
  const images = {
    'mia-counter':['cafe-counter','mia'], 'mia-table':['cafe-window','mia'], 'mia-studio':['photolab','mia'],
    coffee:['cafe-counter','coffee'], 'post-parcel':['post','parcel'], 'studio-parcel':['photolab','parcel'],
    'mail-unread':['home','mail-unread'], 'sms-unread':['home','sms-unread']
  };
  const portraits = {mia:'mia', barista:'barista', clerk:'clerk', player:'alex'};
  const src = file => new URL(file, assetRoot).href;
  function frame(key) {
    return key === 'town-map'
      ? {background:'map.png',width:941,height:1672}
      : townLayers.scenes[scenes[key]];
  }
  function location(image) {
    if (!Object.hasOwn(images,image)) return null;
    const [scene,key]=images[image];
    const canvas=townLayers.scenes[scene], layer=canvas.layers[key];
    return {
      file:layer.file,
      area:{x:100*layer.x/canvas.width,y:100*layer.y/canvas.height,
        w:100*layer.width/canvas.width,h:100*layer.height/canvas.height}
    };
  }
  function place(node,area,scale=1) {
    Object.assign(node.style, {
      left:area.x+(1-scale)*area.w/2+'%', top:area.y+(1-scale)*area.h/2+'%',
      width:area.w*scale+'%', height:area.h*scale+'%'
    });
  }
  function render(host,key,layers,label) {
    const info=frame(key);
    host.setAttribute('aria-label',label);
    host.style.aspectRatio=info.width+' / '+info.height;
    // Keep the base image mounted when only the story state changes.
    const background=host.querySelector('.art-background') || document.createElement('img');
    background.className='art-background';background.alt='';
    if(background.src!==src(info.background))background.src=src(info.background);
    const ordered=[...layers].sort((a,b)=>(a.layer??1)-(b.layer??1));
    const sprites=ordered.flatMap(item=>{
      const image=location(item.image);
      if(!image)return [];
      const img=document.createElement('img');
      img.className='art-layer';img.alt='';img.src=src(image.file);
      img.dataset.asset=item.image;
      place(img,item.visual||image.area,item.scale);
      return [img];
    });
    for(const old of [...host.children])if(old!==background)old.remove();
    if(!background.parentNode)host.append(background);
    host.append(...sprites);
  }
  function avatar(key) {
    const img=document.createElement('img');
    img.className='avatar';img.alt='';
    img.src=src('portraits/'+(portraits[key]||portraits.player)+'.png');
    return img;
  }
  return {render,place,location,avatar};
})();
