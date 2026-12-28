/* Both clients use the same frame coordinates and PNG catalog. */
const TownArt = (() => {
  const assetRoot = new URL('art/', document.currentScript.src);
  const scenes = {home:'home', counter:'cafe-counter', table:'cafe-window', pickup:'post', studio:'photolab'};
  const images = {
    ...Object.fromEntries(Object.keys(townLayers.scenes.exhibition.layers).map(key=>[key,['exhibition',key]])),
    'mia-counter':['cafe-counter','mia'], 'mia-table':['cafe-window','mia'], 'mia-studio':['photolab','mia'],
    'mia-gazebo':['gazebo','mia'], 'gazebo-books':['gazebo','books'], 'gazebo-camera':['gazebo','camera'],
    'sophie-gazebo':['gazebo','sophie'],
    'gazebo-parking-plan':['gazebo','parking-plan'],
    'sophie-workshop':['workshop','sophie'], 'workshop-foreground':['workshop','foreground'],
    coffee:['cafe-counter','coffee'], 'post-parcel':['post','parcel'], 'studio-parcel':['photolab','parcel'],
    'nina-grocery':['grocery','nina'], ruth:['library-counter','ruth'], nina:['library-reading-room','nina'],
    'mail-unread':['home','mail-unread'], 'sms-unread':['home','sms-unread']
  };
  const portraits = {mia:'mia', barista:'barista', clerk:'clerk', player:'alex', ruth:'ruth', nina:'nina', lena:'lena', sophie:'sophie', officer:'officer', george:'george'};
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
  function propArea(item){
    return item.visual || TownModel.slotArea(item) || location(item.image)?.area || TownModel.area();
  }
  // Keep the print size stable as a collection grows. Denser boards still fit one screen.
  function pinPhotos(host,board,project,open){
    const stack=document.createElement('div');
    stack.className='pinned-photos';
    const entries=new Map(TownModel.album(project).map(entry=>[entry.id,entry]));
    const count=board.cards.length;
    const columns=Math.max(3,Math.round(Math.sqrt(count*3/5)));
    stack.style.gridTemplateColumns='repeat('+columns+',minmax(0,1fr))';
    stack.style.gridTemplateRows='repeat('+Math.max(5,Math.ceil(count/columns))+',minmax(0,1fr))';
    board.cards.forEach(card=>{
      const entry=entries.get(TownModel.cover(card));
      const img=entry && photo(entry);
      if(!img)return;
      const paper=document.createElement(open?'button':'span');
      paper.className='pinned-photo';
      if(open){
        const group=TownModel.byId(project.groups,card.group);
        paper.type='button';
        paper.title=group?.name||card.title.ru;
        paper.setAttribute('aria-label',paper.title);
        paper.onclick=()=>open(card);
      }
      const seed=card.id*31+board.id*17;
      paper.style.setProperty('--pin-color',['#ac3521','#287666','#275783','#bb6022'][seed%4]);
      paper.style.transform='translate('+(seed%9-4)+'%,'+(seed%7-3)+'%) rotate('+(seed%11-5)+'deg)';
      const scale=76+seed%10;
      paper.style.width=scale+'%';paper.style.height=scale+'%';
      img.alt='';
      paper.append(img);stack.append(paper);
    });
    host.append(stack);
  }
  function render(host,key,layers,label,project,markers=[],backdropFile) {
    const info=frame(key);
    host.setAttribute('aria-label',label);
    host.style.aspectRatio=info.width+' / '+info.height;
    // Reuse a loaded background only within the same frame. A pending image
    // request must not leave the old room behind the new close-up layers.
    const sameFrame=host.dataset.art===key;
    host.dataset.art=key;
    const background=(sameFrame && host.querySelector('.art-background')) || document.createElement('img');
    background.width=info.width;background.height=info.height;
    background.className='art-background';background.alt='';
    const fullFrame=layers.map(item=>info.layers?.[item.image]).find(layer=>layer?.fullFrame);
    const backdrop=backdropFile?.data || src(fullFrame?.file||info.background);
    background.style.opacity=backdropFile && !backdropFile.data?'0.18':'';
    background.title=backdropFile && !backdropFile.data?'Ожидается фон · '+backdropFile.path:'';
    if(background.src!==backdrop)background.src=backdrop;
    const ordered=[...layers].sort((a,b)=>(a.layer??1)-(b.layer??1));
    let stands;
    const sprites=ordered.flatMap(item=>{
      if(item.board){
        if(!stands){
          stands=document.createElement('div');
          stands.className='art-layer hall-stands';
        }
        const board=document.createElement('div');
        board.className='hall-board';
        place(board,item.area,key);
        const frame=document.createElement('img');
        frame.alt='';frame.src=src(info.layers['photo-stand'].file);
        board.append(frame);
        const badge=document.createElement('span');badge.className='board-number';
        badge.textContent=item.board;
        pinPhotos(board,item,project);
        board.append(badge);
        stands.append(board);
        return [];
      }
      if(item.note){
        const note=document.createElement('span');
        note.className='art-layer paper-note';
        place(note,propArea(item),key);
        if(key==='note-board'){
          const title=document.createElement('span');
          title.textContent=item.note;title.lang='en';note.append(title);
        }
        return [note];
      }
      const detail=info.layers?.[item.image];
      if(detail?.fullFrame)return [];
      if(item.image==='album-print'){
        const entry=TownModel.byId(TownModel.album(project),item.print);
        const img=entry && photo(entry);
        if(!img)return [];
        const frame=document.createElement('span');
        frame.className='art-layer album-print';
        frame.dataset.asset=item.print||item.image;
        place(frame,propArea(item),key);
        img.alt='';frame.append(img);
        return [frame];
      }
      const image=location(item.image);
      if(!image)return [];
      const img=document.createElement('img');
      img.className='art-layer';img.alt='';img.src=src(detail?.file||image.file);
      img.dataset.asset=item.image;
      place(img,propArea(item),key,item.scale);
      if(item.image==='gallery-map'){
        const bounds=propArea(item);
        const dots=markers.map(marker=>{
          const dot=document.createElement('span');
          dot.className='gallery-dot';
          place(dot,{x:bounds.x+bounds.w*marker.x/100,y:bounds.y+bounds.h*marker.y/100,w:0,h:0},key);
          return dot;
        });
        return [img,...dots];
      }
      return [img];
    });
    for(const old of [...host.children])if(old!==background)old.remove();
    if(!background.parentNode)host.append(background);
    if(stands)host.append(stands);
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
  return {render,place,location,propArea,avatar,photo,inscription,src,pinPhotos};
})();
