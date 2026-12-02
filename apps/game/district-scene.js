const District = (() => {
  'use strict';

  const canvas = document.getElementById('district-canvas');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const backgrounds = new Map();
  const descriptions = {
    home: 'Кабинет в утреннем свете. Перед ноутбуком лежит смартфон, справа от него кружка.',
    map: 'Дом с синей крышей на левом берегу. За мостом находятся кафе с навесом и пункт выдачи.',
    pickup: 'Окно и скамья слева. Справа за стойкой сотрудница, позади неё полки с посылками.',
  };
  let ctx;
  let place = 'home', unread = true, ready = false, highlighted = null;
  let deliveryAt = -Infinity, frame = 0;
  const tau = Math.PI * 2;
  const start = performance.now();
  const rect = (x,y,w,h,color) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); };
  function path(d, color, stroke, weight = 2) {
    const p = new Path2D(d);
    if (color) { ctx.fillStyle = color; ctx.fill(p); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = weight; ctx.stroke(p); }
  }
  function oval(x,y,rx,ry,color,angle = 0) {
    ctx.beginPath(); ctx.ellipse(x,y,rx,ry,angle,0,tau); ctx.fillStyle = color; ctx.fill();
  }
  function gradient(x,y,x2,y2,a,b) {
    const g = ctx.createLinearGradient(x,y,x2,y2);
    g.addColorStop(0,a); g.addColorStop(1,b); return g;
  }
  function at(x,y,scale,draw) {
    ctx.save(); ctx.translate(x,y); ctx.scale(scale,scale); draw(); ctx.restore();
  }
  function clipped(d,draw) { ctx.save(); ctx.clip(new Path2D(d)); draw(); ctx.restore(); }
  function tile(x,y,w,h,r,color,edge) {
    const right=x+w, bottom=y+h;
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(right,y,right,bottom,r);
    ctx.arcTo(right,bottom,x,bottom,r);ctx.arcTo(x,bottom,x,y,r);ctx.arcTo(x,y,right,y,r);
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
    if (edge) { ctx.strokeStyle=edge; ctx.lineWidth=2; ctx.stroke(); }
  }

  // Repeated shapes have deterministic silhouettes so a new frame never changes the foliage.
  function tree(x,y,s,autumn = false) {
    at(x,y,s,() => {
      oval(5,3,22,6,'#6c695237');
      path('M-4 0L-3-24L-18-43L-15-45L-1-32L2-62L6-60L5-38L20-51L22-48L6-29L5 1Z','#785a46');
      const colors = autumn ? ['#b78644','#d49645','#e5ad51','#f3c169'] : ['#5e7651','#77874b','#929e50','#b4b15d'];
      for (let i=0;i<22;i++) {
        const a=i*2.4, r=Math.sqrt(i/22);
        const dx=Math.cos(a)*24*r, dy=Math.sin(a)*23*r;
        oval(dx,dy-57,11+i%5,12+i%4,colors[dx+dy < -10 ? 3 : (i%3)]);
      }
    });
  }
  function plant(x,y,s) {
    at(x,y,s,() => {
      for(let i=0;i<12;i++) {
        const a=i*2.4, dx=Math.sin(a)*(19+i*1.5), dy=-31-i*3;
        path('M0 1Q'+dx*.2+' '+(dy*.68)+' '+dx+' '+dy,null,'#6f7950',2.4);
        oval(dx,dy,7+i%4,12,['#708049','#92994a','#a9aa58','#576c47'][i%4],Math.sin(a)*.92);
      }
      path('M-19-5Q0 1 19-5L15 17Q0 25-15 17Z','#c37c52','#a66a48');
      oval(0,-4,19,5,'#e9a877');
    });
  }
  function vista(x,y,w,h) {
    ctx.save(); ctx.translate(x,y);
    rect(0,0,w,h,gradient(0,0,w,h,'#a4c8ca','#ffe6a7'));
    oval(w*.72,h*.22,22,22,'#fff1bf');
    for(let i=0;i<6;i++) {
      const bx=i*w/5-19, by=h*(.49+Math.sin(i*2)*.12);
      rect(bx,by,w*.23,h-by,['#dab693','#e7c8a3','#c4b5a0'][i%3]);
      path('M'+(bx-3)+' '+by+'l16 -13h'+w*.16+'l5 13Z','#bc9078');
      for(let j=0;j<3;j++) rect(bx+5+j*10,by+12,5,9,'#819797');
    }
    tree(w*.17,h+12,1.35,true); tree(w*.88,h+18,1.58); tree(w*.54,h+14,.9,true);
    ctx.restore();
  }
  function homeBase(withDevices = true) {
    rect(0,-150,764,770,gradient(0,-110,710,445,'#f9d8a7','#d99877'));
    path('M152-150H240L648 363H339Z','#ffe6ab55');
    path('M244-150H260L665 363H648Z','#fff1bd48');
    // Window and deeply set blue-painted sill.
    rect(0,-150,130,472,'#32525c');
    clipped('M0-150H121V265L0 307Z',()=>vista(-12,-150,156,460));
    path('M12-150H20V299L12 302ZM0-39L127 24V36L0-28ZM0 118L127 150V161L0 131Z','#45616a');
    path('M0 309L141 263L153 270L0 328Z','#829391');
    path('M0 328L153 270V282L0 342Z','#3d5660');
    // Wall print, pinboard and shelf.
    rect(181,35,89,125,'#aa7457'); rect(186,40,79,114,'#fff0cf');
    rect(196,52,59,89,'#edc596');
    clipped('M196 52H255V141H196Z',()=>{
      oval(236,75,10,10,'#f8e2ac');
      path('M190 112Q209 83 224 102T263 96V145H190Z','#c98762');
      path('M190 124Q208 104 229 121T265 108V146H190Z','#aa634c');
    });
    tile(299,84,230,150,4,'#b98557','#9b704f');
    function pin(x,y,w,h,c,a) {
      ctx.save(); ctx.translate(x,y); ctx.rotate(a);
      rect(2,4,w,h,'#835d4933'); rect(0,0,w,h,c);
      oval(w/2,3,3,3,'#ac6746');
      for(let i=0;i<3;i++) rect(7,13+i*6,w*(.57-i*.07),1.5,'#af947577');
      ctx.restore();
    }
    pin(317,100,63,78,'#f6ddb4',-.045); pin(395,128,44,56,'#ffe6b1',.05);
    pin(455,100,48,47,'#e9ad68',-.05); pin(471,165,39,43,'#df9266',.055);
    path('M314 46H585L576 57H320Z','#bd8051'); rect(321,56,255,5,'#a56e4e');
    for(let i=0;i<5;i++) {
      const h=[82,66,80,59,76][i]; const x=347+i*12;
      rect(x,46-h,10,h,['#c68951','#415d66','#c6a074','#a55846','#596b62'][i]);
      rect(x+2,40-h,6,2,'#e0bb87'); rect(x+2,34,6,2,'#dcc399');
    }
    rect(423,32,61,13,'#465e68'); rect(431,24,54,8,'#d09a65');
    plant(534,25,1.2);
    // The clock face is static. Its hands are drawn with the other moving details.
    oval(613,149,47,47,'#b17e5a'); oval(611,145,45,45,'#815946');
    oval(611,145,40,40,'#f8dfac'); oval(611,145,36.5,36.5,'#f6d7a0');
    for(let i=0;i<12;i++) {
      ctx.save(); ctx.translate(611,145);ctx.rotate(i*tau/12);
      rect(-1,-35,2,i%3 ? 3 : 5,'#87664d');ctx.restore();
    }
    rect(684,-18,80,363,'#98735e'); rect(689,-13,75,358,'#526772');
    rect(701,4,63,326,'#607682'); rect(707,12,57,304,'#586e79');
    tile(707,184,21,5,2,'#35494d');
    // Desk, sunlit planes and fine wood grain.
    path('M0 358L174 323H593L764 350V620H0Z',gradient(0,315,400,610,'#f2c183','#c28158'));
    path('M0 367L118 340L549 620H265Z','#ffe2a269');
    path('M0 419L51 406L327 620H251Z','#f8d3937a');
    for(let i=0;i<45;i++) {
      const x=(i*137)%790-55, y=355+(i*53)%267;
      path('M'+x+' '+y+'q36 -2 74 0t45 0',null,'#9e67451e',1.3);
    }
    plant(594,330,.98);
    // Ceramic mug with a dark coffee surface.
    oval(689,397,46,8,'#87523745');
    path('M711 351C745 335 754 382 717 383L716 375C738 374 737 351 716 359Z','#ad6545','#95563c');
    path('M659 346Q687 338 717 346L713 385Q709 399 686 397Q664 397 661 383Z',gradient(658,344,718,384,'#e49a63','#af5c3f'),'#93583e');
    oval(688,346,29,7,'#e9b37c'); oval(688,346,24,4.5,'#593e32');
    // Laptop and the landscape on its screen.
    if (withDevices) laptop();
    deskNotes();
    if (withDevices) phone();
  }
  function laptop() {
    oval(354,418,142,10,'#80574638');
    path('M234 378L225 250Q224 241 234 241H439Q446 241 447 249L457 378Z','#39464a','#65564a',3);
    clipped('M234 249H439L449 368H242Z',()=>{
      rect(229,243,226,131,gradient(250,245,422,372,'#eac091','#f6ddab'));
      oval(392,274,14,14,'#ffe9ae');
      path('M223 292Q265 274 300 300T386 319T462 324V376H225Z','#ce8765');
      path('M216 333Q281 299 322 333T396 339T465 316V380H220Z','#b5715c');
      path('M238 363Q296 334 333 353T407 346T466 341V381H235Z','#526d73');
    });
    oval(337,245,1.4,1.4,'#9d9e91');
    path('M234 379H457L491 414Q492 420 483 423H203Q194 421 199 414Z','#a89781','#766e61',2.4);
    path('M238 383H452L466 399H222Z','#4c5554');
    for(let j=0;j<3;j++) for(let i=0;i<16;i++) rect(239+i*13-j*2,385+j*4,10,2.7,'#89918a');
    path('M308 402H371L377 411H303Z','#b6aa95','#8d8778',1);
    // Notebook, pencil and closed journal at the edges of the desk.
  }
  function deskNotes() {
    path('M12 447L87 388L190 401L144 466Z','#a77b54');
    path('M11 440L86 382L189 395L143 457Z','#f1d8a6','#b89368');
    for(let i=0;i<6;i++) path('M'+(82-i*5)+' '+(394+i*7)+'l74 10',null,'#be9e762e',1.6);
    for(let i=0;i<12;i++) oval(24+i*5,431-i*3.9,3,2,'#806144',-.48);
    path('M103 461L178 426L182 429L111 465L99 467Z','#94794b');
    path('M546 407L672 399L706 447L566 460Z','#3d5864','#536062');
    path('M565 455L701 443V449L566 463Z','#d9bd92');
    path('M648 401L654 400L686 450L679 451Z','#b99164');
    // Phone is entirely drawn here except for the notification light.
  }
  function phone() {
    path('M412 476L475 418Q479 415 486 416L534 423Q541 424 537 432L478 491Q475 495 467 494L415 486Q408 484 412 476Z','#283a40','#766a58',2.5);
    path('M418 478L478 422Q480 420 485 421L529 428L471 485Z',gradient(438,475,512,426,'#51666d','#72909a'));
    path('M431 466L442 456L498 459L487 469Z','#9aabb036');
    path('M493 421L506 423',null,'#141e24',2.4);
  }

  function homeDetails(t) {
    const sway=Math.sin(t*1.12)*3;
    path('M89-150H150Q143-14 133 95Q126 163 147 207Q161 243 '+(180+sway)+' 249Q166 266 '+(153+sway)+' 260Q128 257 '+(108+sway)+' 282Q90 294 88 279Q115 173 103 58Z',gradient(88,0,175,230,'#f7dab2','#ffedcb'),'#d9b994',1.7);
    path('M116-150Q128 28 115 141Q111 217 '+(103+sway)+' 262M136-150Q124 126 129 165Q131 221 '+(153+sway)+' 247',null,'#dfba925e',3);
    path('M106 177Q119 182 137 176',null,'#ad855f',4);
    ctx.save(); ctx.translate(611,145);
    for(const [angle,len,w,c] of [[(10+8/60+t/3600)*tau/12,21,3.8,'#574c3f'],[(8+t/60)*tau/60,30,3,'#574c3f'],[t*tau/60,30,1.2,'#b77853']]){
      ctx.save();ctx.rotate(angle);path('M0 3V-'+len,null,c,w);ctx.restore();
    }
    oval(0,0,3,3,'#705944');ctx.restore();
    for(let i=0;i<3;i++){
      const phase=(t*.28+i/3+.15)%1, x=678+i*8+Math.sin(phase*6)*3, y=337-phase*35;
      path('M'+x+' '+y+'q-7 -10 1 -18t0 -16',null,'rgba(255,242,212,'+(.55*Math.sin(phase*Math.PI))+')',2);
    }
    if (!motion.matches && t%13<4) oval(24+(t%13)*13,20+(t%13)*28,6,3,'#d39a55',t);
    if (unread) {
      const strength=motion.matches ? 1 : .32+.68*(.5+.5*Math.cos(t*tau/1.7));
      ctx.save();ctx.globalAlpha=strength;
      oval(520,426,13,11,'#ff432c36'); oval(520,426,7,6,'#e93422'); oval(519,425,3,2.4,'#ffbb87');ctx.restore();
    }
  }

  const canal = 'M395-10H527C508 80 465 111 413 156S319 237 325 282C333 343 430 397 653 520H441C289 422 208 373 204 294C198 202 298 158 345 111Q398 61 395-10Z';
  const buildings = {
    home: [62,56,1,'M-13 53L38-7L64-15V-39L77-43L85-37V-22L132-34L183 39L166 46V110L118 126L129 132L90 145L80 136L0 108V59Z'],
    cafe: [511,42,1,'M0 20L80-10L176 17V120L153 152L73 175L0 146Z'],
    pickup: [526,268,1,'M0 8L91-19L185 7V129L93 164L0 132Z'],
  };
  function building(x,y,kind) {
    at(x,y,1,()=>{
      if (kind==='home') {
        path('M0 111L93 153L173 120L149 100Z','#77745155');
        path('M0 50L42 5L80 55V136L0 108Z','#f9d9a3','#a98765');
        path('M80 55L166 28V110L80 136Z','#ebc394','#ac8a68');
        path('M-13 53L38-7L132-34L183 39L81 72L38 9L-4 61Z','#355669','#405261',2.8);
        path('M38-7L132-34L181 37L81 65Z','#53748a');
        for(let i=0;i<6;i++) path('M'+(51+i*11)+' '+(-8-i*3)+'l44 66',null,'#7693a1',1.8);
        path('M64-14V-39L77-43L85-37V-18L75-9Z','#b77559','#835e4f');
        for(const [wx,wy] of [[10,65],[46,76],[120,66],[146,58]]){
          rect(wx-2,wy-3,17,22,'#fff0c9');rect(wx,wy,13,16,'#557983'); rect(wx+6,wy,1.6,16,'#c4d1bd');
        }
        path('M90 94L113 86V126L90 134Z','#52717a','#f7d7aa',3);
        path('M84 136L118 125L129 132L90 145Z','#b3a590');
        for(let i=0;i<4;i++) oval(8+i*17,113+i*4,11,7,i%2?'#839455':'#97a15b');
      } else {
        const cafe=kind==='cafe';
        path('M-6 133L90 172L202 135L187 108Z','#6e695047');
        path('M0 18L80-10L176 18L91 51Z',cafe?'#d09a77':'#cfb99b','#927969');
        path('M9 17L81-6L162 18L91 42Z',cafe?'#8d7567':'#867f74');
        tile(76,5,21,9,2,'#b6a48e');rect(78,3,18,5,'#d9c6aa');
        path('M0 20L91 50V157L0 127Z',cafe?'#ba7956':'#a4aa85','#957c66');
        path('M91 50L176 19V127L91 157Z',cafe?'#dd9e73':'#c1b997','#967b63');
        path('M4 23L90 51L173 23',null,'#f4d3ad',4);
        for(const [x,y] of [[12,77],[44,88],[102,99],[138,85]]) {
          const rise=x>91?-9:8;
          path('M'+x+' '+y+'l25 '+rise+'v34l-25 '+(-rise)+'Z','#486973','#755e50',3);
          path('M'+(x+2)+' '+(y+2)+'l20 '+rise+'l-20 18Z','#8da6a3');
        }
        if(cafe) {
          path('M-4 58L91 87L181 55L186 70L92 104L-9 74Z','#ffe0af','#b77957');
          for(let i=0;i<5;i++) {
            const bx=i*19, by=59+i*5.8;
            path('M'+bx+' '+by+'l10 3l-4 16l-10 -3Z','#bd6850');
            path('M'+(92+i*18)+' '+(87-i*6.35)+'l10 -4l5 14l-10 4Z','#bd6850');
          }
          path('M107 55q8 -2 22 -8q1 15 -11 19q-9 3 -11 -11Z','#ffe5b6');
          path('M129 49q11 -6 5 2q-2 3 -7 4',null,'#ffe5b6',2.7);
          path('M105 71l26 -9',null,'#ffe5b6',2.6);
          for (const [x,y] of [[11,143],[153,158]]) {
            path('M'+x+' '+y+'v12m-8 1l16 -3',null,'#765946',2);
            oval(x,y,14,5,'#d9a56c');
          }
        } else {
          path('M24 51L42 46L59 52L41 59Z','#fff0c7');
          path('M24 54L40 61V79L24 71ZM43 61L60 55V72L43 79Z','#f3d6a4');
          for (let i=0;i<3;i++) rect(15+i*8,96+i%2*5,7,8,'#d8a774');
        }
      }
    });
  }
  function fence(points) {
    for(const lift of [10,16]){
      let d='';
      for(const [x,y] of points) d+=(d?'L':'M')+x+' '+(y-lift);
      path(d,null,'#51666b',1.7);
    }
    for(const [x,y] of points) {
      tile(x-2.5,y-22,5,24,2,'#647274');oval(x,y-21,3,2,'#d6c2a0');
    }
  }
  function bridge() {
    path('M218 286Q301 198 379 211L408 237Q329 229 248 315Z','#d3b093','#9e8773',2);
    path('M248 312Q328 228 408 235V253L391 255Q352 230 270 309L266 324L249 328Z','#e8cfaa','#a58d78',2);
    for(let i=0;i<11;i++){
      const u=i/11, x=222+u*154,y=281-132*u+61*u*u;
      path('M'+x+' '+y+'l26 25',null,'#c0a58d',1.6);
    }
    for(const offset of [0,29]){
      const pts=[];
      for(let i=0;i<7;i++){
        const u=i/6;pts.push([218+u*160+offset,283-139*u+67*u*u+offset*.85]);
      }
      fence(pts);
      for (const [x,y] of [pts[0],pts[6]]) {tile(x-4,y-26,9,30,2,'#f2d6ab','#b19880');oval(x+.5,y-25,5,3,'#ffe5bb');}
    }
  }
  function mapBase(withBuildings = true, autumn = false) {
    rect(0,0,764,509,gradient(0,0,764,509,'#e7ce9e','#f2d5a8'));
    path(canal,'#74969b','#b69f82',18);path(canal,gradient(200,0,550,509,'#86a9a9','#517e8b'),'#efe0bc',7);
    for(const d of ['M-23 246L161 175L302 125','M-25 427L136 360L230 288','M396 223L533 169L775 99','M423 292L557 252L779 192','M513 498L677 444L787 402']){
      path(d,null,'#d8ba94',28); path(d,null,'#f6dfb7',24);
    }
    for(const [x,y,s] of [[13,139,.95],[256,96,.66],[304,73,.64],[344,32,.74],[474,93,.67],[720,115,1.15],[751,158,.75],[478,220,.64],[24,343,1.1],[82,313,.8],[160,328,.86],[20,491,.92],[95,472,1.15],[189,460,.8],[457,307,.94],[488,347,.64],[744,379,.88],[744,471,.95]]){
      tree(x,y,s,autumn || x%3===0);
    }
    if(withBuildings){building(62,56,'home');building(511,42,'cafe');building(526,268,'pickup');}
    fence([[13,274],[58,255],[102,237],[147,218],[192,200],[238,181],[276,163]]);
    fence([[425,313],[447,331],[469,347],[491,361],[513,375]]);
    fence([[101,356],[133,376],[165,394],[196,412],[227,431]]);
    for(const [x,y] of [[92,325],[479,289]]) {
      path('M'+x+' '+y+'l36 11v-6l-36 -11Z','#ad7655','#855f48',1.5);
      path('M'+x+' '+(y+1)+'v8m31 0v8',null,'#58605a',3);
    }
  }
  function mapDetails(t) {
    clipped(canal,()=>{
      for(let i=0;i<93;i++){
        const y=(i*31+t*7)%535-12,x=(i*193+y*.19)%570+80;
        oval(x,y,5+i%11,1.1+i%2,'#f7e9bd55',-.08);
      }
    });
    bridge();
    const sway=Math.sin(t*1.3)*1.6;
    for(const [x,y] of [[453,171],[135,278]]) {
      oval(x+sway,y,6,3,'#afb064',-.7);oval(x+3+sway,y-5,5,3,'#a1a25e',.4);
    }
    if (highlighted && buildings[highlighted]){
      const [x,y,s,d]=buildings[highlighted];
      at(x,y,s,()=>{path(d,null,'#526170',7);path(d,null,'#fff3cd',3.4);});
    }
  }

  function box(x,y,w,h,depth) {
    ctx.save();ctx.translate(x,y);
    rect(2,3,w,h,'#70574529');
    path('M0 0l'+depth+' '+(-depth*.48)+'h'+w+'l-'+depth+' '+(depth*.48)+'Z','#e4b880','#a97e57',1.2);
    rect(0,0,w,h,gradient(0,0,w,h,'#dca775','#c78d61'));
    path('M'+w+' 0l'+depth+' '+(-depth*.48)+'v'+h+'l-'+depth+' '+(depth*.48)+'Z','#b78056');
    rect(w*.45,0,w*.13,h*.35,'#f1c994');
    path('M'+(w*.45)+' 0l'+depth+' '+(-depth*.48)+'h'+(w*.13)+'l-'+depth+' '+(depth*.48)+'Z','#f6d7a2');
    rect(w*.1,h*.5,w*.27,h*.31,'#f6dfb9');
    rect(w*.13,h*.58,w*.18,1.4,'#a8997b');
    ctx.restore();
  }
  function person(kind) {
    const staff=kind==='clerk', mia=kind==='mia', photographer=kind==='photographer', woman=staff||mia||photographer;
    const hair=woman?'#543728':'#443c32', skin=woman?'#efb087':'#dca27d';
    if(woman) {oval(18,-37,17,17,hair);oval(16,-39,12,11,'#694634');}
    path('M-48 72Q-46 36-36 24Q-26 14-12 14L12 13Q33 16 39 30Q47 47 50 72Z',
      photographer?'#6e9691':kind==='barista'?'#eed9b4':woman?'#f4dfbd':'#71939c','#876d58',1.8);
    path('M-10 1L-12 17Q-7 27 5 23L13 15L10-4Z',skin,'#b27c5c',1.5);
    path('M-9 8Q1 14 11 3L11 8Q2 19-10 14Z','#d48e6c');
    if(photographer){
      path('M-15 16Q-9 34 3 36Q12 29 16 15L22 18Q14 38 4 43Q-11 38-20 18Z','#e7d9b7');
      path('M19 18L25 20L-16 72H-24Z','#756044');
      oval(-2,48,2,2,'#e3c39a');
    } else if(woman) {
      path('M-23 19L-18 16L-12 37H15L18 15L24 17L25 40L35 72H-33L-25 42Z',staff?'#36596c':'#b46a4e');
      path('M-26 55Q-30 47-35 48M30 52Q34 44 37 45',null,'#bcaa90',2);
      tile(3,41,14,5,1,'#ead6ad');
    } else if(kind==='barista'){
      path('M-23 20L-16 17L-10 35H12L18 17L24 20L20 39L30 72H-31L-22 40Z','#98553c');
      path('M-11 48H10V57Q0 64-11 57Z','#ae694b');
    } else {
      path('M-13 18L-1 26L-8 34L-20 21ZM12 16L0 25L7 32L19 20Z','#547982');
    }
    path('M-25-31Q-26-45-4-48Q20-48 23-26L18-9Q13 8-1 10Q-14 10-19-1L-22-10Q-31-9-29-15Q-26-19-25-24Z',skin,'#95674d',1.8);
    oval(19,-13,5,8,skin,.22);
    path(woman?'M-27-22Q-35-40-19-50Q-7-59 11-51Q33-44 23-19L18-14L14-25Q3-30-1-41Q-6-30-27-22Z':
      'M-28-18Q-34-28-27-42L-32-40Q-25-57-11-52Q-1-62 11-52Q32-55 28-32L23-17L17-15L14-32Q7-28 0-37Q-9-29-22-31Z',hair);
    path('M-23-37Q-12-52 2-48M5-46Q17-43 19-34',null,woman?'#805340':'#65513d',1.8);
    path('M-22-19q4 -3 8 -2m8 -1q5 -3 10 1',null,hair,2);
    oval(-17,-15,1.7,2.3,'#40372e');oval(0,-16,1.8,2.4,'#40372e');
    path('M-11-16q0 5 -3 8q2 2 5 1',null,'#bd805e',1.3);
    path('M-12-1q5 4 12 -2',null,'#994f43',1.7);
    if(kind==='barista')path('M-17-5Q-11-12-7-8Q-3-12 4-7Q1-3-5-5Q-9-2-17-5Z',hair);
    oval(18,-6,1.9,2.3,'#e4b468');
  }
  function pickupBase(withClerk = true) {
    rect(0,0,764,509,gradient(0,0,764,450,'#f7cfa8','#deac8e'));
    path('M0 448L301 375H764V509H0Z','#d5ae91');
    for(let i=0;i<6;i++) path('M'+(i*110-225)+' 509l213 -135',null,'#bd987e',2);
    path('M0 470L490 400M0 506L695 401',null,'#bc987e',2);
    path('M30-4L295 39V332L31 392Z','#3d6174');
    clipped('M42-4L282 46V321L42 376Z',()=>vista(40,-12,250,385));
    for(const x of [99,171,236]) rect(x,0,8,367-(x-40)*.2,'#456477');
    path('M40 105L285 129V137L40 115ZM40 246L285 233V241L40 256Z','#4b6876');
    path('M22 389L297 328L306 336L28 403Z','#74919a');
    path('M29 402L305 336V345L30 412Z','#436272');
    // Back shelving and inventory.
    tile(309,117,267,221,4,'#587183','#425b6b');
    rect(318,126,249,202,'#3b5263');
    for(let j=0;j<3;j++) {
      for(let i=0;i<4;i++){
        const x=323+i*61, y=164+j*61;
        box(x,y-16+i%2*4,36+(i+j)%3*5,26-i%2*4,5);
      }
      rect(311,174+j*61,260,8,'#67818b');rect(311,181+j*61,260,3,'#384e5a');
    }
    for(const x of [310,389,472,565]) rect(x,118,7,211,'#536f7e');
    tile(354,24,139,77,9,'#354f66'); tile(359,29,129,67,6,'#425d71');
    path('M391 51L423 38L454 50L422 63ZM391 55L420 67V88L391 74ZM425 67L454 54V74L425 87Z','#fad7a5');
    path('M406 45L438 56',null,'#526d7c',3);
    // Pendant lamp.
    rect(578,0,3,36,'#78604e');
    path('M534 85Q541 49 572 46V39H586V47Q620 51 626 85Z','#ad674d','#97634e');
    oval(580,85,46,6,'#f6d59c');oval(580,85,33,3,'#ffedbb');
    plant(731,61,.94);
    // Bench and a leafy indoor plant by the window.
    path('M35 431L193 391L222 400L61 446Z','#79919a','#496d80');
    path('M61 446L222 400V416L61 463Z','#466879');
    path('M64 459v30m140 -71v27M39 440v28',null,'#90694f',6);
    plant(26,443,1.8);
    if(withClerk)at(601,238,1.23,()=>person('clerk'));
    // Countertop and the clerk's folded hands.
    path('M361 313H764V509H367Z','#bc7959');
    rect(369,337,395,172,gradient(370,341,690,501,'#d09168','#b57457'));
    for(let i=0;i<5;i++){const x=382+i*86;rect(x,354,72,143,'#b97958');rect(x+3,357,66,137,'#ce8b66');}
    path('M349 309L386 294H764V327H350Q342 320 349 309Z','#dfac7e','#ac7457',2.4);
    path('M350 318H764V331H355Q349 331 350 318Z','#b77958');
    if(withClerk){
      path('M548 294Q550 284 564 282L589 284L613 277L636 284L626 294L607 295L593 291L578 299L556 299Z','#efb48d','#b68061',1.5);
      for(let i=0;i<3;i++)path('M'+(563+i*4)+' 295l9 -7',null,'#ca9071',1);
    }
    tile(661,250,62,42,4,'#344c5a');path('M682 292H703L708 304H675Z','#49616b');
    plant(743,291,.42);
  }
  function pickupDetails(t,now) {
    clipped('M44 5L97 14V108L44 101Z',()=>{
      const sway=Math.sin(t)*3;
      path('M40 7q20 17 '+(43+sway)+' 65',null,'#796e50',3);
      for(let i=0;i<5;i++)oval(51+i*7+sway,26+i*9,6,10,i%2?'#879254':'#a6a258',i%2?.7:-.7);
    });
    for(let i=0;i<8;i++)oval(149+i*13+Math.sin(t*.4)*6,470+i%3*6,11,3,'#92775830',-.32);
    if(ready){
      const u=motion.matches?1:Math.min(1,Math.max(0,(now-deliveryAt)/300));
      const y=253-15*(1-u)*(1-u);
      oval(485,y+56,55,6,'#83594139'); box(431,y,84,53,19);
    }
  }
  const painters={home:homeBase,map:mapBase,pickup:pickupBase};
  function render(now) {
    if(place==='cafe')return;
    const h=place==='home'?770:509;
    if(canvas.height!==h)canvas.height=h;
    if(!backgrounds.has(place)) {
      const layer=document.createElement('canvas');layer.width=764;layer.height=h;
      ctx=layer.getContext('2d');ctx.lineJoin='round';ctx.lineCap='round';
      if(place==='home')ctx.translate(0,150);
      painters[place]();backgrounds.set(place,layer);
    }
    ctx=canvas.getContext('2d');ctx.save();ctx.drawImage(backgrounds.get(place),0,0);
    ctx.lineCap='round';ctx.lineJoin='round';
    const t=motion.matches?0:(now-start)/1000;
    if(place==='home'){ctx.translate(0,150);homeDetails(t);}
    if(place==='map')mapDetails(t);
    if(place==='pickup')pickupDetails(t,now);
    ctx.restore();
  }
  function animate(now){render(now);frame=requestAnimationFrame(animate);}
  function refresh(){
    cancelAnimationFrame(frame);render(performance.now());
    if(!motion.matches && place!=='cafe' && !document.hidden)frame=requestAnimationFrame(animate);
  }
  if(canvas){
    if (motion.addEventListener) motion.addEventListener('change',refresh);
    else motion.addListener(refresh);
    document.addEventListener('visibilitychange',refresh);
  }
  return {
    paint(context,kind,detail,t=0) {
      const previous=ctx;ctx=context;ctx.save();
      try {
        switch(kind){
          case 'home': homeBase(false); break;
          case 'curtain': unread=false;homeDetails(t);break;
          case 'mail': ctx.translate(-194,-240);laptop();break;
          case 'sms': ctx.translate(-408,-415);phone();break;
          case 'canal': mapBase(false,detail==='autumn');break;
          case 'water': mapDetails(t);break;
          case 'building': building(13,43,detail);break;
          case 'pickup': pickupBase(false);break;
          case 'leaves': ready=false;pickupDetails(t,0);break;
          case 'person': at(50,56,1,()=>person(detail));break;
          case 'parcel': box(0,10,84,53,19);break;
          case 'vista': vista(0,0,250,215);break;
          case 'plant': plant(0,0,1);break;
        }
      } finally {ctx.restore();ctx=previous;}
    },
    show(next, parcelReady, hasUnread) {
      if(next!==place){highlighted=null;if(parcelReady&&next==='pickup')deliveryAt=-Infinity;}
      place=next;ready=parcelReady;unread=hasUnread;
      canvas.setAttribute('aria-label',(descriptions[place]||'')+(ready&&place==='pickup'?' На стойке посылка.':''));
      refresh();
    },
    highlight(value){highlighted=value;if(place==='map')render(performance.now());},
    startDelivery(){deliveryAt=performance.now();},
    avatar(kind) {
      const icon=document.createElement('canvas'); icon.width=96;icon.height=96;
      icon.className='avatar';icon.setAttribute('aria-hidden','true');
      const previous=ctx;ctx=icon.getContext('2d');
      if (kind==='message') {
        oval(48,48,46,46,'#efceb0');
        at(17,21,1,()=>{path('M0 14L30 2L61 14L31 27ZM0 19L29 31V58L0 43ZM34 31L61 19V43L34 58Z','#946544');});
      } else {
        oval(48,48,46,46,kind==='player'?'#abc9dd':'#f5d3b0');
        ctx.save();ctx.beginPath();ctx.arc(48,48,46,0,tau);ctx.clip();
        at(48,55,.91,()=>person(kind));
        ctx.restore();
      }
      ctx=previous;return icon;
    },
  };
})();
