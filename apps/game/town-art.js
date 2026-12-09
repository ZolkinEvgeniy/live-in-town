/* Both clients use the same frame coordinates and PNG catalog. */
const TownArt = (() => {
  const assetRoot = new URL('art/', document.currentScript.src);
  const scenes = {home:'home', counter:'cafe-counter', table:'cafe-window', pickup:'post', studio:'photolab'};
  const images = {
    'mia-counter':['cafe-counter','mia'], 'mia-table':['cafe-window','mia'], 'mia-studio':['photolab','mia'],
    'mia-gazebo':['gazebo','mia'], 'gazebo-books':['gazebo','books'], 'gazebo-camera':['gazebo','camera'],
    'sophie-gazebo':['gazebo','sophie'], 'gazebo-table':['gazebo','table'],
    'gazebo-parking-plan':['gazebo','parking-plan'], 'gazebo-proposal':['gazebo','proposal'],
    'sophie-workshop':['workshop','sophie'], 'workshop-foreground':['workshop','foreground'],
    'river-parking-plan':['workshop-plan','plan'], 'river-proposal':['workshop-plan','proposal'],
    'river-path-card':['workshop-plan','path-card'], 'river-van-card':['workshop-plan','van-card'],
    'river-path-mark':['workshop-plan','path-mark'], 'river-van-mark':['workshop-plan','van-mark'],
    coffee:['cafe-counter','coffee'], 'post-parcel':['post','parcel'], 'studio-parcel':['photolab','parcel'],
    'nina-grocery':['grocery','nina'], 'lena-grocery':['grocery','lena'], ruth:['library-counter','ruth'], nina:['library-reading-room','nina'],
    'mail-unread':['home','mail-unread'], 'sms-unread':['home','sms-unread']
  };
  const portraits = {mia:'mia', barista:'barista', clerk:'clerk', player:'alex', ruth:'ruth', nina:'nina', sophie:'sophie', lena:'lena'};
  const src = file => new URL(file, assetRoot).href;
  function frame(key) {
    return key === 'town-map' ? townLayers.map : townLayers.scenes[scenes[key] || key];
  }
  function location(image) {
    if (!Object.hasOwn(images,image)) return null;
    const [scene,key]=images[image];
    const canvas=townLayers.scenes[scene], layer=canvas.layers[key];
    const viewport=canvas.viewport || {x:0,y:0,width:canvas.width,height:canvas.height};
    return {
      file:layer.file,
      area:{x:100*(layer.x-viewport.x)/viewport.width,y:100*(layer.y-viewport.y)/viewport.height,
        w:100*layer.width/viewport.width,h:100*layer.height/viewport.height}
    };
  }
  function place(node,area,key,scale=1) {
    const info=frame(key);
    // Project percentages remain relative to the interactive illustration.
    const {x,y,width,height}=info.viewport || {x:0,y:0,width:info.width,height:info.height};
    const left=area.x+(1-scale)*area.w/2, top=area.y+(1-scale)*area.h/2;
    Object.assign(node.style, {
      left:(100*x+left*width)/info.width+'%', top:(100*y+top*height)/info.height+'%',
      width:area.w*scale*width/info.width+'%', height:area.h*scale*height/info.height+'%'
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
      place(img,item.visual||image.area,key,item.scale);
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
  function inscription(entry) {
    return entry.inscription ?? townLayers.photos?.[entry.id]?.inscription ?? '';
  }
  function photo(entry) {
    const file=townLayers.photos?.[entry.id];
    if(!file?.file && !entry.data)return null;
    const img=document.createElement('img');
    img.className='dialog-photo';img.alt=file?.alt||entry.name;img.src=file?.file?src(file.file):entry.data;
    return img;
  }
  return {render,place,location,avatar,photo,inscription};
})();
