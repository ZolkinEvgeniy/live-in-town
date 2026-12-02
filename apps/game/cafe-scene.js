const canvas = document.getElementById('cafe-canvas');
const ctx = canvas?.getContext('2d');
const sceneWidth = 960;
const sceneHeight = 560;

function paint(ctx, path, fill, stroke, width, cap, join, alpha) {
  if (fill !== 'none') {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.globalAlpha = 1;
  }
  if (stroke !== 'none') {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = cap;
    ctx.lineJoin = join;
    ctx.stroke(path);
  }
}

function pathShape(ctx, outline, fill, stroke = 'none', width = 1, cap = 'butt', join = 'miter', alpha = 1) {
  paint(ctx, new Path2D(outline), fill, stroke, width, cap, join, alpha);
}

function rectangle(ctx, x, y, w, h, radius, fill, stroke = 'none', width = 1) {
  const path = new Path2D();
  const r = Math.min(radius, w / 2, h / 2);
  if (r === 0) {
    path.rect(x, y, w, h);
  } else {
    const right = x + w;
    const bottom = y + h;
    path.moveTo(x + r, y);
    path.arcTo(right, y, right, bottom, r);
    path.arcTo(right, bottom, x, bottom, r);
    path.arcTo(x, bottom, x, y, r);
    path.arcTo(x, y, right, y, r);
    path.closePath();
  }
  paint(ctx, path, fill, stroke, width, 'butt', 'miter', 1);
}

function ellipse(ctx, x, y, rx, ry, fill, stroke = 'none', width = 1) {
  const path = new Path2D();
  path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  paint(ctx, path, fill, stroke, width, 'butt', 'miter', 1);
}
function drawCup(ctx, filled = true) {
  pathShape(ctx, "M22-26c24-9 28 21 5 23", "none", "#aa6749", 12);
  pathShape(ctx, "M22-26c24-9 28 21 5 23", "none", "#fff1d6", 7);
  pathShape(ctx, "M-27-29H28C26-7 20 1 0 1S-23-8-27-29Z", "#fff1d6", "#aa6749", 1.8);
  ellipse(ctx, 0, -29, 27, 6.5, "#e9b98e");
  if (filled) ellipse(ctx, 0, -29, 22, 4, "#754332");
}

function drawCroissant(ctx) {
  pathShape(ctx, "M-56 6Q-58-7-38-15Q-31-30-13-28Q0-38 16-28Q33-28 39-14Q57-7 55 5Q54 13 43 11L25 6Q2 15-25 6L-43 11Q-54 14-56 6Z", "#eea544", "#ad6732", 2.5);
  pathShape(ctx, "M-40-15Q-33-7-29 7M-14-28Q-8-13-12 10M15-28Q23-10 16 10M39-14Q32-4 30 8", "none", "#bd722f", 3.5);
  pathShape(ctx, "M-18-22Q-9-26-4-24M20-22q8 0 11 5", "none", "#ffca76", 3, "round");
}

function drawLeaf(ctx) {
  pathShape(ctx, "M0 0Q-20-4-23-16Q-8-23 1-8Q5-26 23-25Q23-6 0 0Z", "#798a59");
}

// Fixed scenery. The pendant halos are drawn separately.
const windowOpening = new Path2D('M0 0h192q121 48 121 119v300H0Z');
const windowBlue = '#3d647d';

function drawStreet(ctx) {
  rectangle(ctx, 0, 0, sceneWidth, sceneHeight, 0, '#f7cba9');
  pathShape(ctx, 'M331 0H960V458H331Z', '#f8ceae');
  pathShape(ctx, 'M331 348q299-58 629-36V458H331Z', '#facfb1');

  ctx.save();
  ctx.clip(windowOpening);
  rectangle(ctx, 0, 0, 340, 430, 0, '#b6def2');
  pathShape(ctx, 'M146 247l54-21 25 7 17-20h22v-23q0-19 16-23l3-17 3 17q16 4 16 23v12h32v188H146Z', '#9ab9cd');
  pathShape(ctx, 'M216 242h117v151H216Z', '#bfd4e1');
  for (const x of [223, 264, 304]) {
    rectangle(ctx, x, 335, 23, 36, 10, '#9dbacf');
  }
  rectangle(ctx, 0, 371, 329, 57, 0, '#e3d8c8');
  pathShape(ctx, 'M0 407l330-29v12L0 422Z', '#f7e8d1');
  pathShape(ctx, 'M0 421l336-28v37H0Z', '#a5bbc6');

  // Ochre shop, striped awning, and the tree behind the street lamp.
  for (const [x,y,rx,ry] of [[159,225,28,31],[188,219,31,34],[219,238,27,28],[184,258,48,35],[217,275,25,24]]) {
    ellipse(ctx, x, y, rx, ry, '#ddad63');
  }
  pathShape(ctx, 'M188 373l4-119m-3 40-21-37m22 26 19-34', 'none', '#7d7880', 6, 'round', 'round');
  pathShape(ctx, 'M0 80l154 71v220L0 390Z', '#f8e1c4');
  pathShape(ctx, 'M0 76l158 69v9L0 90Z', '#e7a477');
  for (const [x,y,w,h] of [[18,129,20,43],[79,155,18,36],[113,170,17,34],[18,202,20,40],[79,221,18,38],[113,236,17,34]]) {
    pathShape(ctx, `M${x} ${y}l${w} 7v${h}l-${w}-5Z`, '#99b6c7');
  }
  pathShape(ctx, 'M0 296l145 17v53L0 384Z', '#9cb3c4');
  for (const x of [20,74,118]) pathShape(ctx, `M${x} 310v61`, 'none', '#7b91a4', 3);
  pathShape(ctx, 'M0 263l149 25 23 36q-13 13-24 1-13 10-24-4-13 10-24-2-12 9-24-3-12 8-24-3-17 7-29-6-13 8-22-5Z', '#e69c56');
  for (const x of [0,48,97]) {
    const y = 263 + x * .17;
    pathShape(ctx, `M${x} ${y}l22 4 23 32-23-1Z`, '#f4bd75');
  }
  pathShape(ctx, 'M285 387v-119', 'none', '#597b91', 5, 'round');
  pathShape(ctx, 'M275 272h20l-4 19h-12Z', '#f9d397', '#597b91', 3, 'round', 'round');
  pathShape(ctx, 'M272 272q5-11 13-11t13 11Z', '#597b91');
  ellipse(ctx, 285, 259, 3, 3, '#597b91');
  ellipse(ctx, 285, 387, 8, 2, '#597b91');
  ctx.restore();
}

function drawWindowFrame(ctx) {
  pathShape(ctx, 'M194-10q131 57 131 134v308H0', 'none', windowBlue, 19, 'round', 'round');
  pathShape(ctx, 'M0 47l321 70M52 0v425M230 19v406M121 0v77', 'none', windowBlue, 14);
  pathShape(ctx, 'M0 440h340', 'none', '#c88557', 9);
}

function drawDecor(ctx) {
  pathShape(ctx, 'M409 0v56', 'none', '#8f5134', 7, 'round');
  rectangle(ctx, 396, 52, 26, 26, 10, '#a05e39');
  pathShape(ctx, 'M352 110a57 49 0 0 1 114 0Z', '#d98a41');
  ellipse(ctx, 409, 110, 57, 9, '#fff0d2');

  pathShape(ctx, 'M546 0l-25 85m30-85 26 85M549 0v74', 'none', '#9e643d', 4, 'round');
  pathShape(ctx, 'M508 75h82l-9 32q-7 18-32 18t-32-18Z', '#eaa14f');
  pathShape(ctx, 'M523 79q-26 12-25 55t-29 67m47-46q12-20 7-46m45-33q8-22 21-33', 'none', '#737640', 4, 'round');
  for (const [x,y,angle,scale] of [[516,64,-.45,.69],[548,77,.52,.80],[579,78,.8,.70],[502,109,-.45,.62],[498,141,-.73,.62],[518,154,.83,.59],[477,174,-.53,.62],[470,203,.6,.55]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(scale,scale);
    drawLeaf(ctx);
    ctx.restore();
  }

  rectangle(ctx, 679, 23, 252, 203, 15, '#dc964d');
  rectangle(ctx, 690, 34, 230, 181, 10, '#673f31');
  for (const y of [68, 122, 177]) {
    pathShape(ctx, `M774 ${y}h119m-119 15h78`, 'none', '#ffdeb0', 6, 'round');
  }
  ctx.save();
  ctx.translate(729, 90);
  ctx.scale(.62,.62);
  drawCup(ctx);
  ctx.restore();
  ctx.save();
  ctx.translate(731, 133);
  ctx.scale(.43,.43);
  drawCroissant(ctx);
  ctx.restore();
  pathShape(ctx, 'M713 180q-5-11 7-15 1-8 9-8t9 8q12 0 12 10l-4 5-5 17h-22Z', '#ffc980');
}

function drawMachine(ctx) {
  rectangle(ctx, 789, 299, 162, 141, 12, '#3e6177');
  rectangle(ctx, 818, 332, 114, 75, 6, '#365468');
  rectangle(ctx, 782, 284, 172, 51, 14, '#6c93a9');
  for (const x of [863,887,911]) ellipse(ctx,x,307,5.5,5.5,'#fae1ba');
  rectangle(ctx, 834, 335, 47, 15, 4, '#f8ddb5');
  rectangle(ctx, 849, 346, 13, 16, 5, '#f8ddb5');
  pathShape(ctx, 'M852 350l-54 11', 'none', '#653e2c', 12, 'round');
  ellipse(ctx,796,362,6,6,'#553528');
  rectangle(ctx, 784, 413, 172, 22, 6, '#6c93a9');
  pathShape(ctx, 'M792 415h156', 'none', '#f4d8a8', 4, 'round');
  for (const [x,y,scale] of [[821,283,.61],[869,283,.72],[912,283,.65],[859,412,.69]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    drawCup(ctx, false);
    ctx.restore();
  }
}

function drawMia(ctx) {
  const ink = '#623b30';
  const skin = '#f4b58a';
  const shirt = '#ffedd3';
  const outline = (d, color) => pathShape(ctx,d,color,ink,2.7,'round','round');
  // Hair behind the shoulders, rolled sleeves, apron, and resting hands.
  outline('M531 202q-8-22 10-46 20-23 47-25 28-10 50 8 19 13 23 34 47 5 42 43-1 18-18 25 16 10 5 29-12 19-41 12-20 15-45 5-26 9-46-4-30 5-43-14-14-19 3-38-9-17 13-29Z','#59372c');
  outline('M505 470l13-115q4-36 28-57 22-19 59-21h36q34 2 60 19 25 17 31 51l19 123Z',shirt);
  outline('M583 281l16-3 16 53h57l-10-53 16 6 16 58 9 126H560l20-123Z','#9f4432');
  outline('M604 256h40l4 37-22 32-25-34Z',skin);
  outline('M600 279l26 44-25-19-12-16Zm46 0-20 44 29-22 9-14Z',shirt);
  outline('M617 358h62l-2 34q-9 13-29 13t-29-10Z','#9f4432');
  pathShape(ctx,'M582 430q57 15 112 1','none','#743729',3,'round');
  outline('M542 301q-20 16-29 52l-15 42q-5 16 15 27 20 9 40-4l15-55',shirt);
  outline('M703 302q21 15 30 57l13 37q0 17-13 25-16 11-37-4l-14-52',shirt);
  outline('M503 402q20-14 49 7l-6 18q-28 5-45-7Zm194 4q24-14 48 1l5 15q-20 11-46 5Z','#f6d6b2');
  outline('M506 418q17-8 37 4l35 19q30 12 47 9 25-11 39-2l22 14q2 5-5 5l-16-6q9 7 1 12-7-1-19-8-23 13-51 3l-72-22q-21-7-18-28Z',skin);
  outline('M704 421q19-9 41 2 1 26-23 35l-44 17q-12 2-19-8 15-5 23-13l18-14Z',skin);
  pathShape(ctx,'M642 455q16 1 27 10m-30-3q12 2 19 8','none','#a25e49',2,'round');

  // Three-quarter face and swept bob.
  ellipse(ctx,657,218,13,16,skin,ink,2.4);
  outline('M557 201q8-44 45-47 38-2 54 25l-1 32q-7 29-27 49-13 13-30 9-20-5-34-25-12-17-7-43Z',skin);
  outline('M541 208q-12-28 8-49 18-24 47-27 25-9 49 9 18 11 19 34l13 23q-16-2-30-16-14-14-25-14-18-2-26 4-8 30-39 40-7 10-9 24-16-13-7-28Z','#59372c');
  pathShape(ctx,'M546 194q11-34 44-46m37-4q21 2 33 21m12 58q8 17-8 35m-121-39q-14 18-8 32','none','#885744',4,'round');
  pathShape(ctx,'M567 205q9-9 19-5m26-7q12-8 25-2','none','#5a362d',4,'round');
  pathShape(ctx,'M566 217q10-14 24-4-8 14-21 10Zm46-7q11-16 25-5-7 12-22 11Z','#fff0d6',ink,1.8,'round','round');
  ellipse(ctx,581,215,5,5.6,'#503027');
  ellipse(ctx,627,208,5.5,6,'#503027');
  ellipse(ctx,579,213,1.5,1.5,'#fff0d6');
  ellipse(ctx,625,206,1.5,1.5,'#fff0d6');
  pathShape(ctx,'M600 210q-2 12-6 16t8 5','none','#a05d48',2.2,'round');
  ellipse(ctx,576,233,7,3.5,'#e99b78');
  ellipse(ctx,638,226,6,3.2,'#e99b78');
  pathShape(ctx,'M594 243q18 2 32-10-5 18-19 19-8 0-13-9Z','#ae5b49',ink,1.4,'round','round');
  pathShape(ctx,'M598 243q12 0 25-8-5 10-18 11Z','#fff0d6');
  ellipse(ctx,657,232,5,7,'none','#f2b65f',3.5);
}

const cupBase = {x:432,y:493};

function drawForeground(ctx, withBarista = true) {
  drawWindowFrame(ctx);
  drawDecor(ctx);
  pathShape(ctx,'M334 431H960V479H334Z','#a86541');
  pathShape(ctx,'M334 440H960','none','#d89b6a',8);
  drawMachine(ctx);
  if (withBarista) drawMia(ctx);

  // The counter cuts across the character's waist; hands remain above its rim.
  pathShape(ctx,'M0 489Q444 484 712 476Q865 472 960 456V560H0Z','#86472f');
  pathShape(ctx,'M0 471Q405 478 695 470Q857 463 960 443V509Q791 538 0 522Z','#c77c50');
  pathShape(ctx,'M0 527Q680 545 960 509','none','#9e5637',8);

  // Glass pastry case in front of the window.
  ctx.save();
  ctx.translate(142,485);
  ellipse(ctx,0,8,108,10,'#9f6347');
  pathShape(ctx,'M-115 1q0-104 45-105H98q34 0 32 90L104 4Z','#d4e5e8','none',1,'butt','miter',.38);
  ctx.save();
  ctx.translate(-10,-10);
  ctx.scale(1.17,1.17);
  drawCroissant(ctx);
  ctx.restore();
  pathShape(ctx,'M-115 6q3-110 45-110H98q32 0 32 91L104 6Zm219 0q3-101 30-100','none','#547990',7,'round','round');
  pathShape(ctx,'M-101-41q5-41 22-49','none','#fcf0d6',3,'round');
  ctx.restore();

  ctx.save();
  ctx.translate(cupBase.x,cupBase.y);
  ellipse(ctx,0,9,59,12,'#9f5c3b');
  ellipse(ctx,0,5,56,10,'#f6ddbb');
  ellipse(ctx,0,3,36,4,'#d8a177');
  ctx.scale(1.44,1.44);
  drawCup(ctx);
  ctx.restore();
}

function startCafeScene() {
  const street = document.createElement('canvas');
  const foreground = document.createElement('canvas');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const steam = [
    new Path2D('M-9-57C-26-72 6-85-10-104'),
    new Path2D('M11-54C0-65 18-74 12-87'),
    new Path2D('M2-55C-13-65 10-76 2-89'),
  ];
  const leaf = new Path2D('M-7 0Q0-8 8 0Q0 5-7 0Z');
  const leaves = [
    [1.1, 172, 115, 1, '#cb8d49'],
    [3.2, 230, 85, .72, '#c47640'],
    [6.2, 139, 125, .86, '#e4a957'],
    [8.7, 247, 65, .66, '#c27946'],
  ];
  let frameId = 0;
  let start;
  let time = 0;
  let scale;
  let offsetX;
  let offsetY;
  let paperCup = false;

  function setSceneTransform(context) {
    context.setTransform(scale, 0, 0, scale, offsetX, offsetY);
  }

  function drawFallingLeaves(elapsed) {
    ctx.save();
    ctx.clip(windowOpening);
    for (const [offset,x,y,scale,color] of leaves) {
      const cycle = (elapsed + offset) % 10;
      ctx.save();
      ctx.translate(x + 19 * Math.sin(cycle * 1.25 + offset) + cycle * 2, y + cycle * 26);
      ctx.rotate(cycle * .76 + offset);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.min(1, cycle, 10 - cycle) * .82;
      ctx.fillStyle = color;
      ctx.fill(leaf);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSteam(elapsed) {
    steam.forEach((wisp, index) => {
      const cycle = (elapsed * .42 + index * .33) % 1;
      ctx.save();
      ctx.translate(cupBase.x + 4 * Math.sin(cycle * Math.PI * 2 + index), cupBase.y - cycle * 30);
      ctx.globalAlpha = .8 * Math.sin(Math.PI * cycle);
      paint(ctx, wisp, 'none', '#fff2d9', 3.8 - index * .8, 'round', 'round', 1);
      ctx.restore();
    });
  }

  function render(elapsed) {
    if (canvas.hidden) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(street, 0, 0);
    setSceneTransform(ctx);
    drawFallingLeaves(elapsed);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(foreground, 0, 0);
    setSceneTransform(ctx);
    drawSteam(elapsed);
    if (paperCup) drawPaperCup(ctx);
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    if (!scale || width !== canvas.width || height !== canvas.height) {
      scale = Math.max(width / sceneWidth, height / sceneHeight);
      offsetX = (width - sceneWidth * scale) * .46;
      offsetY = (height - sceneHeight * scale) * .76;
      canvas.width = width;
      canvas.height = height;
      for (const [layer, draw] of [[street, drawStreet], [foreground, drawForeground]]) {
        layer.width = width;
        layer.height = height;
        const layerCtx = layer.getContext('2d');
        setSceneTransform(layerCtx);
        draw(layerCtx);
      }
    }
    render(time);
  }

  function animate(now) {
    if (start === undefined) start = now;
    time = (now - start) / 1000;
    render(time);
    frameId = requestAnimationFrame(animate);
  }

  function updateMotion() {
    cancelAnimationFrame(frameId);
    if (reducedMotion.matches) {
      render(time);
    } else {
      frameId = requestAnimationFrame(animate);
    }
  }

  resize();
  new ResizeObserver(resize).observe(canvas);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', updateMotion);
  else reducedMotion.addListener(updateMotion);
  updateMotion();

  return {
    setPaperCup(visible) {
      paperCup = visible;
      canvas.setAttribute('aria-label', visible
        ? 'Мия у стойки кафе. Рядом с керамической чашкой появился бумажный стакан.'
        : 'Мия у стойки кафе. На стойке чашка кофе и витрина с круассаном.');
      render(time);
    },
  };
}

function drawPaperCup(ctx) {
  ctx.save();
  ctx.translate(764, 495);
  ellipse(ctx, 4, 0, 34, 7, '#915739');
  pathShape(ctx, 'M-26-61H26L19-3Q0 4-19-3Z', '#fff1d9', '#875842', 2);
  pathShape(ctx, 'M-23-45Q0-41 23-45L20-17Q0-13-20-17Z', '#be8756');
  rectangle(ctx, -28, -65, 56, 10, 4, '#465a64', '#314751', 1.5);
  ellipse(ctx, 0, -65, 24, 4.5, '#75858a');
  ctx.restore();
}

const CafeScene = canvas ? startCafeScene() : null;
