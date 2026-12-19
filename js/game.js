// OQ Village game loop: sky, parallax, lighting, the walker, villagers, and input.
(function () {
  const OQ = window.OQ;
  const { hash, clamp, lerp, C, sh, mix, css, TS, T } = OQ;
  const G = (OQ.game = { timeMode: 'clock', paused: false, liveHalls: new Map(), counts: new Map() });
  let cv, ctx, scene, sg, lit, lg, bgc, bg, lightCv, lightG, world, vw = 400, vh = 240, scale = 3;
  const cam = { x: 0, y: 0 }, input = { left: 0, right: 0, up: 0, down: 0, jump: 0 };
  const P = { x: 0, y: 0, vx: 0, vy: 0, w: 8, h: 24, face: 1, ground: false, climb: false, drop: 0, walkT: 0, auto: null };
  let playerSet, npcs = [], particles = [], clouds = [], cloudSprites = [], strips = [], near = null, frameN = 0, tSec = 0;

  // ---- sky keyframes: hour, top, bottom, ambient ------------------------------
  const KEYS = [
    [0, '#0a0f24', '#1b2450', [0.34, 0.4, 0.66]], [5, '#0a0f24', '#1b2450', [0.34, 0.4, 0.66]],
    [6.5, '#3b4c8c', '#f2a078', [0.8, 0.68, 0.72]], [8.5, '#3f8fdc', '#b4e0f4', [1, 1, 1]],
    [16.5, '#3f8fdc', '#b4e0f4', [1, 1, 1]], [18.3, '#3d3a7c', '#f08a5a', [0.9, 0.66, 0.62]],
    [20, '#0a0f24', '#1b2450', [0.34, 0.4, 0.66]], [24, '#0a0f24', '#1b2450', [0.34, 0.4, 0.66]],
  ].map((k) => [k[0], C(k[1]), C(k[2]), k[3]]);
  function hourNow() {
    if (G.timeMode === 'day') return 12; if (G.timeMode === 'dusk') return 18.4; if (G.timeMode === 'night') return 23;
    const d = new Date(); return d.getHours() + d.getMinutes() / 60;
  }
  function skyAt(h) {
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a[0]) / (b[0] - a[0] || 1), 0, 1);
    const amb = [lerp(a[3][0], b[3][0], t), lerp(a[3][1], b[3][1], t), lerp(a[3][2], b[3][2], t)];
    return { top: mix(a[1], b[1], t), bot: mix(a[2], b[2], t), amb, night: clamp((0.95 - amb[0]) / 0.58, 0, 1) };
  }

  // ---- backdrop strips --------------------------------------------------------
  function makeStrips() {
    const mk = (h, fn) => { const c = document.createElement('canvas'); c.width = 512; c.height = h; const g = c.getContext('2d'), im = g.createImageData(512, h); for (let x = 0; x < 512; x++) { const top = fn.height(x); for (let y = 0; y < h; y++) { if (y < top) continue; const col = fn.color(x, y, top), i = (y * 512 + x) * 4; im.data[i] = col[0]; im.data[i + 1] = col[1]; im.data[i + 2] = col[2]; im.data[i + 3] = 255; } } g.putImageData(im, 0, 0); return c; };
    const per = (x, f, ph) => Math.sin(((x / 512) * Math.PI * 2 * f) + ph);
    const far = mk(170, {
      height: (x) => 62 + per(x, 2, 0.4) * 26 + per(x, 5, 1.7) * 14 + per(x, 13, 0.2) * 6 + Math.abs(per(x, 21, 2)) * 5,
      color: (x, y, top) => { const d = y - top; if (d < 9 + per(x, 9, 1) * 3 && top < 62) return hash(x, y, 71) < 0.85 ? [236, 242, 250] : [200, 214, 236]; const s = per(x, 5, 1.7 + 0.5) > 0 ? 1 : 0.86; return sh([122, 150, 196], s * (0.94 + hash(x >> 1, y >> 1, 72) * 0.1)); },
    });
    const mid = mk(140, {
      height: (x) => 52 + per(x, 3, 2.1) * 18 + per(x, 7, 0.3) * 9 + per(x, 17, 1.1) * 4,
      color: (x, y, top) => { const d = y - top; if (d < 4 && hash(x, y, 73) < 0.6) return [96, 150, 120]; return sh([70, 122, 112], 0.92 + hash(x >> 1, y >> 2, 74) * 0.14 - d * 0.0012); },
    });
    const nearS = mk(110, {
      height: (x) => { const base = 44 + per(x, 4, 4.0) * 10 + per(x, 9, 2.2) * 5; const tooth = ((x % 9) + 9) % 9; return base - (4 - Math.abs(tooth - 4)) * 2.6 - hash(Math.floor(x / 9), 0, 75) * 7; },
      color: (x, y, top) => (y - top < 3 ? [58, 110, 86] : sh([40, 86, 72], 0.92 + hash(x, y >> 1, 76) * 0.14)),
    });
    strips = [{ cv: far, pf: 0.06, base: 268, haze: 0.42 }, { cv: mid, pf: 0.14, base: 300, haze: 0.24 }, { cv: nearS, pf: 0.26, base: 322, haze: 0.08 }];
    // clouds
    for (let k = 0; k < 4; k++) {
      const w = 40 + k * 14, h = 14 + k * 3, b = new OQ.Buf(w, h), rnd = OQ.rng(90 + k);
      for (let i = 0; i < 5 + k; i++) { const cx = 8 + rnd() * (w - 16), r = 5 + rnd() * (h / 2 - 2); b.disc(cx, h - 4 - rnd() * 3, r * 1.4, r, (x, y, u, v) => (y > h - 4 ? null : v > 0.3 ? [214, 226, 240] : [250, 252, 255])); }
      b.rect(4, h - 5, w - 8, 2, [214, 226, 240]);
      cloudSprites.push(b.toCanvas());
    }
    const rnd = OQ.rng(7);
    for (let i = 0; i < 9; i++) clouds.push({ x: rnd() * 900, y: 10 + rnd() * 90, s: (rnd() * 4) | 0, v: 0.02 + rnd() * 0.05 });
  }

  const instSprites = {}, animalSprites = {}; let animals = [];
  function flip(cv) { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.translate(cv.width, 0); g.scale(-1, 1); g.drawImage(cv, 0, 0); return c; }
  let swordCv = null, shake = 0;
  const redress = () => { playerSet = OQ.walkerSet(G.fit, G.hat, G.war); };
  G.setFit = function (id) { G.fit = id; redress(); };
  G.setHat = function (id) { G.hat = id; redress(); };
  G.cycleHat = function () { const L = OQ.HATS, i = L.findIndex((f) => f.id === G.hat); G.setHat(L[(i + 1) % L.length].id); return L[(i + 1) % L.length]; };
  G.setWar = function (v) { G.war = !!v; redress(); if (G.war) puff(P.x + 4, P.y + 12); return G.war; };
  // the warrior's ground slam: dust, a shockwave of sparks, and every stray in earshot bolts
  G.slam = function () {
    if (!G.war || !world || !P.ground || G.paused) return;
    shake = 9; const fx = P.x + 4, fy = P.y + P.h;
    for (let i = 0; i < 46; i++) { const d = i % 2 ? 1 : -1, s = 0.6 + Math.random() * 3; particles.push({ x: fx, y: fy - 1, vx: d * s, vy: -Math.random() * 1.6, life: 34, max: 34, c: i % 3 ? [226, 214, 190] : [140, 200, 255], kind: i % 3 ? 'dust' : 'spark' }); }
    for (const a of animals) if (Math.abs(a.x - P.x) < 190) { a.friend = false; a.sit = 0; a.dir = a.x < P.x ? -1 : 1; a.walk = true; a.t = 140; a.rest = 0; }
    for (const n of npcs) if (Math.abs(n.x - P.x) < 130) G.emote(n.rec.hall.id, 'idea', n.rec.who);
  };
  G.cycleFit = function () { const L = OQ.FITS, i = L.findIndex((f) => f.id === G.fit); G.setFit(L[(i + 1) % L.length].id); return L[(i + 1) % L.length]; };
  function pet(a) { a.sit = 160; a.walk = false; for (let i = 0; i < 4; i++) particles.push({ x: a.x + 3 + Math.random() * 6, y: a.y - 8, vx: (Math.random() - 0.5) * 0.3, vy: -0.4 - Math.random() * 0.2, life: 60, max: 60, c: [232, 90, 106], kind: 'heart' }); a.friend = true; }
  function useIt(it) { if (it.kind === 'pet') pet(it.a); else G.onUse && G.onUse(it); }
  const findNpc = (hallId, who) => (who != null && who >= 0 && npcs.find((v) => v.rec.hall.id === hallId && v.rec.who === who)) || npcs.find((v) => v.rec.hall.id === hallId);
  G.npcPos = function (hallId, who) { if (OQ.block && OQ.block.active) return OQ.block.npcPos(hallId); const n = findNpc(hallId, who); if (!n) return null; return { x: (n.x + 6 - cam.x) * scale, y: (n.rec.gy - 36 - cam.y) * scale }; };
  G.emote = function (hallId, kind, who) { const n = findNpc(hallId, who); if (!n) return; const c = { heart: [232, 90, 106], anger: [224, 72, 63], note: [255, 224, 122], idea: [255, 224, 122], laugh: [154, 210, 122] }[kind] || [240, 230, 200]; for (let i = 0; i < 3; i++) particles.push({ x: n.x + 3 + i * 3, y: n.rec.gy - 34, vx: (Math.random() - 0.5) * 0.3, vy: -0.4, life: 70, max: 70, c, kind: kind === 'heart' ? 'heart' : kind === 'note' ? 'note' : 'spark' }); };

  // ---- setup ------------------------------------------------------------------
  G.init = function (canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    scene = document.createElement('canvas'); sg = scene.getContext('2d');
    lit = document.createElement('canvas'); lg = lit.getContext('2d');
    bgc = document.createElement('canvas'); bg = bgc.getContext('2d');
    lightCv = document.createElement('canvas'); lightG = lightCv.getContext('2d');
    G.fit = G.fit || 'suit'; G.hat = G.hat || 'none'; playerSet = OQ.walkerSet(G.fit, G.hat, G.war); swordCv = OQ.paintSword();
    for (const i of OQ.INSTRUMENTS) instSprites[i.id] = OQ.paintInstrument(i.id);
    for (const [k, cols] of [['cat', ['#e0782f', '#2a2a30', '#d8d0c0', '#8a8d97', '#c9a878']], ['dog', ['#a8703f', '#e8dcc0', '#4a3220', '#d9a441']], ['hen', ['#f3ead8', '#b0623c', '#3a3028']], ['rabbit', ['#c9b89a', '#f3ead8', '#8a8d97']], ['goat', ['#e8e2d0', '#a8936a']]]) for (const [ci, c] of cols.entries()) { const fr = [0, 1].map((f) => OQ.paintAnimal(k, c, f, ci % 2 === 1)); (animalSprites[k] = animalSprites[k] || []).push({ right: fr, left: fr.map(flip) }); }
    OQ.music.onNote = () => { particles.push({ x: P.x + 4 + P.face * 6, y: P.y + 2, vx: P.face * 0.25 + (Math.random() - 0.5) * 0.3, vy: -0.45, life: 70, max: 70, c: [[255, 224, 122], [159, 211, 234], [255, 176, 208]][(Math.random() * 3) | 0], kind: 'note' }); };
    makeStrips();
    resize(); addEventListener('resize', resize);
    bindInput();
    let lastT = performance.now(), acc = 0;
    const loop = (now) => {
      const dt = Math.min(100, now - lastT); lastT = now; acc += dt; tSec = now / 1000;
      if (OQ.block && OQ.block.active) { acc = 0; requestAnimationFrame(loop); return; }
      let n = 0; while (acc >= 16.6 && n < 5) { step(); acc -= 16.6; n++; }
      if (n === 5) acc = 0;
      if (world) draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };
  function resize() {
    const w = cv.parentElement.clientWidth || innerWidth, h = cv.parentElement.clientHeight || innerHeight;
    scale = Math.max(2, Math.round(Math.sqrt((w * h) / 105000)));
    vw = Math.ceil(w / scale); vh = Math.ceil(h / scale);
    for (const c of [cv, scene, lit, bgc]) { c.width = vw; c.height = vh; }
    cv.style.width = vw * scale + 'px'; cv.style.height = vh * scale + 'px';
    lightCv.width = Math.ceil(vw / TS) + 3; lightCv.height = Math.ceil(vh / TS) + 3;
    G.scale = scale;
  }
  G.setWorld = function (w, keep) {
    const first = !world; world = w; G.world = w;
    const specs = w.npcSpecs || w.halls.filter((r) => !r.hall.exhibit).map((r) => ({ hall: r.hall, gy: r.gy, door: r.door, lo: r.x + 4, hi: r.x + r.w - 14, look: OQ.KEEPER[r.hall.id] || null }));
    npcs = specs.map((r, i0) => {
      const h = r.hall, i = OQ.HALLS.indexOf(h) + (r.who || 0) * 3, look = r.look && OQ.lookOf(r.look), pal = look ? look : r.pal ? Object.fromEntries(Object.entries(r.pal).filter(([, v]) => v != null).map(([k, v]) => [k, typeof v === 'string' && v[0] === '#' ? C(v) : v])) : { shirt: C(h.shirt || '#6a4a8a'), hat: h.hat, hatCol: h.hatCol ? C(h.hatCol) : null, hair: h.hair ? C(h.hair) : C(['#2a1c14', '#4a3220', '#1c1c22', '#6a4526'][i % 4]), skin: OQ.SKIN[i % 4], style: (i * 7 + 1) % 4, longHair: i % 3 === 1 && !h.hat, apron: h.apron ? C(h.apron) : null, pants: C(['#3a3f5a', '#4a3a2a', '#2c3350', '#5a4a3a'][i % 4]) };
      const prop = pal.prop ? OQ.paintProp(pal.prop) : null;
      const member = Number.isInteger(r.who) && r.who >= 0 ? OQ.rosterOf(h.id)[r.who] : null;
      const label = member && member.kind === 'lens' ? 'Talk with the bearer of the ' + member.n : 'Talk to ' + (member ? member.n : r.look || OQ.keeperName(h));
      const talkHit = { kind: 'talk', id: h.id, who: member ? r.who : undefined, x: 0, y: r.gy - 32, w: 18, h: 34, label };
      return { rec: r, set: OQ.charSet(pal), prop, propL: prop ? flip(prop) : null, name: r.look || null, x: r.x != null ? r.x : r.door.x + r.door.w + 6 + (i % 3) * 5, dir: i % 2 ? 1 : -1, t: hash(i, 1, 2) * 300, walk: false, lo: r.lo, hi: r.hi, talkHit };
    });
    animals = [];
    if (!w.interior) { const rnd = OQ.rng(77); for (let i = 0; i < 26; i++) { const kind = ['cat', 'dog', 'hen', 'rabbit', 'cat', 'goat', 'hen', 'dog', 'cat', 'rabbit'][i % 10], set = animalSprites[kind]; animals.push({ kind, set: set[(rnd() * set.length) | 0], x: 120 + rnd() * (w.pxW - 240), y: 0, dir: rnd() < 0.5 ? -1 : 1, t: rnd() * 200, walk: false, sit: 0, sp: kind === 'dog' ? 0.5 : kind === 'cat' ? 0.38 : kind === 'rabbit' ? 0.45 : 0.26, h: set[0].right[0].height - 1, wpx: set[0].right[0].width }); } }
    if (w.spawn && !keep) { P.x = w.spawn.x; P.y = w.spawn.y; P.vx = P.vy = 0; P.climb = false; P.auto = null; cam.x = w.focus ? w.focus.x + w.focus.w / 2 - vw / 2 : P.x - vw / 2; cam.y = w.focus ? w.focus.y + w.focus.h / 2 - vh / 2 : P.y - vh * 0.62; }
    else if (first || !keep) { const sq = w.hallRec('chimera'); P.x = sq.door.x + sq.door.w + 14; P.y = sq.gy - P.h; cam.x = P.x - vw / 2; cam.y = P.y - vh * 0.6; }
    else { P.y = Math.min(P.y, w.pxH - 40); P.x = clamp(P.x, 20, w.pxW - 30); if (hitSolid(P.x, P.y)) { P.y = w.surf[clamp(Math.floor((P.x + 4) / TS), 0, w.W - 1)] * TS - P.h - 1; P.vx = P.vy = 0; P.climb = false; } }
  };
  G.place = function (x, y) { P.x = x; P.y = y; P.vx = P.vy = 0; P.climb = false; P.auto = null; puff(x + 4, y + 10); };
  // ---- inside and outside ----
  const rooms = new Map();
  G.inside = null;
  G.setVillage = function (w, keep) { G.village = w; if (!G.inside) G.setWorld(w, keep); };
  G.enter = function (hallId) {
    const hall = OQ.hallById(hallId); if (!hall || !OQ.hasInterior(hallId)) return false;
    if (!rooms.has(hallId)) rooms.set(hallId, OQ.makeInterior(hall));
    if (!G.inside) G.back = { x: P.x, y: P.y };
    G.inside = hallId; near = null; G.setWorld(rooms.get(hallId), false); G.onNear && G.onNear(null);
    return true;
  };
  G.exit = function () {
    if (!G.inside) return;
    const id = G.inside; G.inside = null; near = null;
    G.setWorld(G.village, true);
    const r = G.village.hallRec(id); if (r) { P.x = r.door.x + r.door.w / 2 - 4; P.y = r.gy - P.h; } else if (G.back) { P.x = G.back.x; P.y = G.back.y; }
    P.vx = P.vy = 0; P.climb = false; cam.x = P.x - vw / 2; cam.y = P.y - vh * 0.62; G.onNear && G.onNear(null);
  };
  G.travelTo = function (hallId) { if (G.inside) G.exit(); const r = world.hallRec(hallId); if (r) G.place(r.door.x + r.door.w / 2 - 4, r.gy - P.h); };
  G.goToCase = function (workId) { if (G.inside) G.exit(); const rm = world.rooms.find((r) => r.c.workId === workId); if (rm) G.place((rm.sx - 3) * TS, rm.fy * TS - P.h); };
  G.state = () => Object.assign(G.inside && G.back ? { px: Math.round(G.back.x), py: Math.round(G.back.y) } : { px: Math.round(P.x), py: Math.round(P.y) }, { timeMode: G.timeMode, fit: G.fit, hat: G.hat, inst: OQ.music.id });
  G.restore = (s) => { if (s && world && isFinite(s.px)) { P.x = clamp(s.px, 20, world.pxW - 30); P.y = clamp(s.py, 0, world.pxH - 40); if (s.timeMode) G.timeMode = s.timeMode; if (s.hat) G.hat = s.hat; if (s.fit) G.setFit(s.fit); if (s.inst) OQ.music.id = s.inst; } };
  function puff(x, y) { for (let i = 0; i < 14; i++) particles.push({ x, y, vx: (Math.random() - 0.5) * 1.6, vy: -Math.random() * 1.4, life: 26, max: 26, c: [240, 230, 200], kind: 'dust' }); }

  // ---- physics ----------------------------------------------------------------
  const tileAt = (px, py) => world.tile(Math.floor(px / TS), Math.floor(py / TS));
  function hitSolid(x, y) {
    const x0 = Math.floor(x / TS), x1 = Math.floor((x + P.w - 0.01) / TS), y0 = Math.floor(y / TS), y1 = Math.floor((y + P.h - 0.01) / TS);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (world.solid(tx, ty)) return true;
    return false;
  }
  function climbable(tx, ty) { const t = world.tile(tx, ty); return t === T.LADDER || (t === T.PLAT && world.tile(tx, ty + 1) === T.LADDER); }
  function onLadder() { const tx = Math.floor((P.x + P.w / 2) / TS); for (let py = P.y + 1; py < P.y + P.h; py += 4) if (climbable(tx, Math.floor(py / TS))) return true; return climbable(tx, Math.floor((P.y + P.h - 1) / TS)); }
  function step() {
    if (!world) return;
    frameN++; if (frameN % 60 === 0 && G.liveCheck) G.liveCheck();
    let ax = G.paused ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const up = !G.paused && input.up, down = !G.paused && input.down;
    if (ax || up || down) P.auto = null;
    if (P.auto != null) { const d = P.auto - (P.x + P.w / 2); if (Math.abs(d) < 3 || --P.autoT < 0) P.auto = null; else ax = Math.sign(d); }
    if (ax) P.face = ax;
    const lad = onLadder();
    if (P.climb && !lad) P.climb = false;
    if (!P.climb && lad && (up || (down && !P.ground))) { P.climb = true; P.vy = 0; }
    if (!P.climb && P.ground && down) { const tx = Math.floor((P.x + P.w / 2) / TS), ty = Math.floor((P.y + P.h + 1) / TS); if (world.tile(tx, ty) === T.PLAT) { P.drop = 12; P.y += 3; P.climb = climbable(tx, ty); } }
    if (P.drop > 0) P.drop--;
    if (P.climb) {
      P.vx = ax * 0.8; P.vy = (down ? 1.4 : 0) - (up ? 1.4 : 0);
      if (input.jump === 1) { P.climb = false; P.vy = -3.2; }
    } else {
      P.vx = lerp(P.vx, ax * (G.war ? 2.2 : 1.55), 0.3); if (Math.abs(P.vx) < 0.02) P.vx = 0;
      P.vy = Math.min(P.vy + 0.28, 5);
      if ((input.jump === 1 || (up && !lad)) && P.ground) { P.vy = G.war ? -5.8 : -4.5; P.ground = false; }
    }
    if (input.jump === 1) input.jump = 2;
    // x
    if (P.vx) {
      const nx = clamp(P.x + P.vx, 18, world.pxW - 26);
      if (!hitSolid(nx, P.y)) P.x = nx;
      else if ((P.ground || P.climb) && !hitSolid(nx, P.y - TS)) { P.x = nx; P.y -= TS; }
      else if (!hitSolid(nx, P.y - 3)) { P.x = nx; P.y -= 3; }
      else P.vx = 0;
    }
    // y
    const oldFeet = P.y + P.h; P.ground = false;
    let ny = P.y + P.vy;
    if (hitSolid(P.x, ny)) {
      if (P.vy > 0) { ny = Math.floor((ny + P.h) / TS) * TS - P.h; P.ground = true; } else ny = (Math.floor(ny / TS) + 1) * TS;
      P.vy = 0;
    } else if (P.vy >= 0 && !P.climb && P.drop <= 0) {
      const row = Math.floor((ny + P.h) / TS), top = row * TS;
      if (oldFeet <= top + 0.01) for (let tx = Math.floor(P.x / TS); tx <= Math.floor((P.x + P.w - 0.01) / TS); tx++) if (world.tile(tx, row) === T.PLAT) { ny = top - P.h; P.vy = 0; P.ground = true; break; }
    }
    P.y = ny;
    if (P.vx && (P.ground || P.climb)) P.walkT += Math.abs(P.vx) * 0.13; else if (P.climb && P.vy) P.walkT += 0.12;
    // camera
    const tx = clamp(P.x + P.w / 2 - vw / 2 + P.face * 14, 0, Math.max(0, world.pxW - vw)), ty = clamp(P.y + P.h / 2 - vh * 0.62, 0, Math.max(0, world.pxH - vh));
    const fo = world.focus;
    if (shake > 0.3) { cam.x += (Math.random() - 0.5) * shake; cam.y += (Math.random() - 0.5) * shake; shake *= 0.86; }
    if (G.war && frameN % 5 === 0) particles.push({ x: P.x + Math.random() * 8, y: P.y + 4 + Math.random() * 16, vx: (Math.random() - 0.5) * 0.3, vy: -0.5, life: 30, max: 30, c: [140, 200, 255], kind: 'spark' });
    if (fo) { const fx = fo.w + 32 <= vw ? fo.x + fo.w / 2 - vw / 2 : clamp(tx, fo.x - 16, fo.x + fo.w + 16 - vw), fy = fo.h + 48 <= vh ? fo.y + fo.h / 2 - vh / 2 : clamp(ty, fo.y - 24, fo.y + fo.h + 24 - vh); cam.x = lerp(cam.x, fx, 0.2); cam.y = lerp(cam.y, fy, 0.2); }
    else { cam.x = lerp(cam.x, tx, 0.1); cam.y = lerp(cam.y, ty, 0.1); }
    // villagers
    for (const n of npcs) {
      const live = G.liveHalls.has(n.rec.hall.id);
      n.live = live;
      if (live && world.interior) { n.walk = false; continue; }
      if (live) { n.walk = false; const dx = n.rec.door.x + n.rec.door.w + 2 - n.x; if (Math.abs(dx) > 1) { n.x += Math.sign(dx) * 0.6; n.dir = Math.sign(dx); n.walk = true; } else n.dir = -1; continue; }
      if (--n.t < 0) { n.walk = !n.walk; n.t = 80 + hash(frameN, n.x | 0, 5) * 260; if (n.walk) n.dir = hash(frameN, 3, n.x | 0) < 0.5 ? -1 : 1; }
      if (n.walk) { n.x += n.dir * 0.32; if (n.x < n.lo) { n.x = n.lo; n.dir = 1; } if (n.x > n.hi) { n.x = n.hi; n.dir = -1; } }
    }
    for (const n of npcs) if (!n.live && Math.abs(n.x - P.x) < 34 && Math.abs(n.rec.gy - (P.y + P.h)) < 12) { n.walk = false; n.dir = P.x > n.x ? 1 : -1; n.t = Math.max(n.t, 30); }
    if (!world.interior) for (let i = couriers.length - 1; i >= 0; i--) { const c = couriers[i], goal = c.back ? c.home : c.to; if (c.wait > 0) { c.wait--; continue; } const d = goal - c.x; if (Math.abs(d) < 3) { if (c.back) couriers.splice(i, 1); else { c.back = 1; c.wait = 50; } } else { c.x += Math.sign(d) * 2.4; c.dir = Math.sign(d); } }
    for (const a of animals) {
      const tx = clamp(Math.floor((a.x + 5) / TS), 1, world.W - 2); a.y = world.surf[tx] * TS;
      if (a.sit > 0) { a.sit--; continue; }
      const dp = P.x - a.x, onLevel = Math.abs(a.y - (P.y + P.h)) < 20;
      if (a.rest > 0) { a.rest--; a.walk = false; continue; }
      if (a.friend && a.kind === 'dog' && onLevel && Math.abs(dp) > 30 && Math.abs(dp) < 220) { a.dir = Math.sign(dp); a.walk = true; } else if (a.friend && a.kind === 'dog' && Math.abs(dp) <= 30) { a.walk = false; a.dir = Math.sign(dp) || a.dir; }
      else if (--a.t < 0) { a.walk = !a.walk; a.t = 60 + Math.random() * 240; if (a.walk) a.dir = Math.random() < 0.5 ? -1 : 1; }
      if (a.walk) { const nx = a.x + a.dir * a.sp, nt = clamp(Math.floor((nx + 5) / TS), 1, world.W - 2), t = world.tile(nt, world.surf[nt]); if (nx < 60 || nx > world.pxW - 80 || t === T.PLAT || world.tile(nt, world.surf[nt] - 1) === T.WATER || Math.abs(world.surf[nt] - world.surf[tx]) > 1) { a.dir *= -1; a.rest = 50 + Math.random() * 60; a.t = 120; } else a.x = nx; }
    }
    // particles
    if (frameN % 9 === 0) for (const r of world.halls) if (r.smoke && Math.abs(r.smoke.x - cam.x - vw / 2) < vw) particles.push({ x: r.smoke.x + Math.random() * 2, y: r.smoke.y, vx: 0.08 + Math.random() * 0.1, vy: -0.22 - Math.random() * 0.1, life: 110, max: 110, c: [206, 206, 214], kind: 'smoke' });
    for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i]; p.x += p.vx; p.y += p.vy; if (p.kind === 'dust') p.vy += 0.05; if (p.kind === 'note') p.x += Math.sin(p.life * 0.2) * 0.2; if (--p.life <= 0) particles.splice(i, 1); }
    for (const c of clouds) { c.x += c.v; if (c.x > 1000) c.x = -80; }
    // what is in reach
    let best = null, bd = 1e9; const pcx = P.x + P.w / 2, pcy = P.y + P.h / 2;
    for (const it of world.inter) {
      const dx = Math.max(it.x - pcx, 0, pcx - (it.x + it.w));
      const reach = Math.max(it.y + it.h, it.approachY ?? it.y + it.h);
      const dy = Math.max(it.y - pcy, 0, pcy - reach);
      const d = dx + dy * 1.5 - (it.kind === 'hall' ? 0 : 3);
      if (d < 12 && (d < bd || (d === bd && Math.abs(it.x + it.w / 2 - pcx) < Math.abs(best.x + best.w / 2 - pcx)))) { bd = d; best = it; }
    }
    // Prioritize physical hall controls over conversations; a sprite's talk target travels with it.
    for (const n of npcs) {
      const it = n.talkHit; it.x = n.x - 3;
      if (best && best.kind !== 'talk') continue;
      const d = Math.abs(n.x + 6 - pcx) + 1.5 * Math.max(it.y - pcy, 0, pcy - it.y - it.h);
      if (d < 16 && d < bd) { best = it; bd = d; }
    }
    if (!best) for (const a of animals) if (Math.abs(a.x + a.wpx / 2 - pcx) < 13 && Math.abs(a.y - (P.y + P.h)) < 10) { best = a.it || (a.it = { kind: 'pet', a, x: 0, y: 0, w: 12, h: 9, label: 'Pet the ' + a.kind }); a.it.x = a.x; a.it.y = a.y - a.h; a.it.w = a.wpx; break; }
    if (best !== near) { near = best; G.onNear && G.onNear(near); }
  }

  // ---- drawing ----------------------------------------------------------------
  function draw() {
    const cx = Math.round(cam.x), cy = Math.round(cam.y), hr = hourNow(), sky = skyAt(hr), nf = sky.night;
    G.night = nf;
    // sky
    const grd = ctx.createLinearGradient(0, 0, 0, vh);
    grd.addColorStop(0, css(sky.top)); grd.addColorStop(0.75, css(sky.bot)); grd.addColorStop(1, css(sky.bot));
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.fillStyle = grd; ctx.fillRect(0, 0, vw, vh);
    const skyShift = -cy * 0.05;
    if (nf > 0.05) for (let i = 0; i < 110; i++) { const sx = (hash(i, 1, 80) * (vw + 60) - cx * 0.02) % vw, sy = hash(i, 2, 80) * vh * 0.75 + skyShift, tw = 0.5 + 0.5 * Math.sin(tSec * (1 + hash(i, 3, 80) * 2) + i); ctx.fillStyle = `rgba(255,255,${220 + (i % 3) * 15},${nf * (0.35 + 0.65 * tw)})`; ctx.fillRect((sx + vw) % vw | 0, sy | 0, i % 17 === 0 ? 2 : 1, i % 17 === 0 ? 2 : 1); }
    // sun and moon
    const dayT = (hr - 6) / 12, ang = Math.PI * dayT;
    if (dayT > -0.08 && dayT < 1.08) { const sx = vw * (0.08 + 0.84 * dayT), sy = vh * 0.62 - Math.sin(ang) * vh * 0.5 + skyShift; disc(ctx, sx, sy, 9, '#ffe9a0'); disc(ctx, sx, sy, 7, '#fff6d0'); ctx.fillStyle = 'rgba(255,240,180,.25)'; disc(ctx, sx, sy, 13, 'rgba(255,236,170,.22)'); }
    const nT = ((hr + 6) % 24) / 12;
    if (nf > 0.2 && nT < 1.05) { const mx = vw * (0.1 + 0.8 * nT), my = vh * 0.5 - Math.sin(Math.PI * nT) * vh * 0.36 + skyShift; disc(ctx, mx, my, 12, `rgba(180,200,255,${0.12 * nf})`); disc(ctx, mx, my, 7, '#e8ecf6'); disc(ctx, mx - 2, my - 1, 1.6, '#c4cbdc'); disc(ctx, mx + 2, my + 3, 1.2, '#c4cbdc'); disc(ctx, mx + 3, my - 3, 6, css(sky.top)); }
    // clouds
    ctx.globalAlpha = 0.9 - nf * 0.62;
    for (const c of clouds) { const x = ((c.x - cx * 0.1) % (vw + 200) + vw + 200) % (vw + 200) - 100; ctx.drawImage(cloudSprites[c.s], x | 0, (c.y + skyShift) | 0); }
    ctx.globalAlpha = 1;
    // mountains, hazed toward the horizon colour
    bg.clearRect(0, 0, vw, vh);
    const camRef = 36 * TS - vh * 0.62;
    for (const s of strips) {
      bg.globalCompositeOperation = 'source-over';
      const y = Math.round(s.base - camRef - s.cv.height + (camRef - cy) * (0.3 + s.pf) + 0), off = ((cx * s.pf) % 512 + 512) % 512;
      for (let x = -off; x < vw; x += 512) bg.drawImage(s.cv, x | 0, y);
      const [r, gg, b2] = s.cv._base || (s.cv._base = [0, 0, 0]);
      bg.fillStyle = s === strips[0] ? '#7a96c4' : s === strips[1] ? '#467a70' : '#285648'; bg.fillRect(0, y + s.cv.height, vw, vh);
      bg.globalCompositeOperation = 'source-atop';
      bg.fillStyle = css(sky.bot, s.haze); bg.fillRect(0, 0, vw, vh);
      ctx.drawImage(bgc, 0, 0); bg.clearRect(0, 0, vw, vh);
    }
    if (nf > 0) { ctx.fillStyle = `rgba(8,12,34,${nf * 0.55})`; ctx.fillRect(0, Math.max(0, 150 - cy * 0.3), vw, vh); }
    // birds by day
    if (nf < 0.5) for (let i = 0; i < 5; i++) { const bx = ((tSec * (9 + i * 3) + i * 170 - cx * 0.2) % (vw + 80) + vw + 80) % (vw + 80) - 40, by = 30 + i * 13 + Math.sin(tSec * 1.3 + i) * 5 + skyShift, f = Math.sin(tSec * 9 + i) > 0; ctx.fillStyle = '#2a3048'; ctx.fillRect(bx | 0, by | 0, 2, 1); ctx.fillRect((bx - 2) | 0, (by + (f ? -1 : 1)) | 0, 2, 1); ctx.fillRect((bx + 2) | 0, (by + (f ? -1 : 1)) | 0, 2, 1); }

    // world
    sg.globalCompositeOperation = 'source-over'; sg.clearRect(0, 0, vw, vh);
    for (const ch of world.chunks) if (ch.x + ch.cv.width > cx && ch.x < cx + vw) sg.drawImage(ch.cv, ch.x - cx, -cy);
    // water shimmer
    for (const p of world.ponds) { if (p.x + p.w < cx || p.x > cx + vw) continue; for (let i = 0; i < p.w; i++) { const v = Math.sin(i * 0.9 + tSec * 2.2) + Math.sin(i * 0.37 - tSec * 1.3); if (v > 1.1) { sg.fillStyle = '#d8f2ff'; sg.fillRect(p.x + i - cx, p.y - cy, 1, 1); } else if (v < -1.2) { sg.fillStyle = '#2f6aa8'; sg.fillRect(p.x + i - cx, p.y + 2 - cy, 1, 1); } } for (let k = 0; k < 2; k++) { const lx = p.x + 9 + k * 22 + Math.round(Math.sin(tSec * 0.5 + k) * 2); sg.fillStyle = '#4f9a4a'; sg.fillRect(lx - cx, p.y + 1 - cy, 5, 1); sg.fillStyle = '#7cc86a'; sg.fillRect(lx + 1 - cx, p.y - cy, 3, 1); if (k) { sg.fillStyle = '#ffb0d0'; sg.fillRect(lx + 2 - cx, p.y - 1 - cy, 1, 1); } } }
    // fountain
    for (const r of world.halls) if (r.fountain && Math.abs(r.fountain.x - cx - vw / 2) < vw) {
      const f = r.fountain, fx = Math.round(f.x) - cx;
      for (let k = 0; k < 14; k++) { const ph = (tSec * 1.6 + k / 14) % 1; for (const s of [-1, 1]) { const x = fx + s * ph * 11, y = f.top - cy - Math.sin(ph * Math.PI) * 5 + ph * (f.bowl - f.top); sg.fillStyle = k % 3 ? '#bfe6ff' : '#ffffff'; sg.fillRect(x | 0, y | 0, 1, 1); } }
      for (let k = 0; k < 10; k++) { const ph = (tSec * 1.9 + k / 10) % 1; for (const s of [-1, 1]) { sg.fillStyle = k % 2 ? '#8fd0f4' : '#e4f6ff'; sg.fillRect(fx + s * (14 + (k % 3)) | 0, (f.bowl - cy + ph * (f.basin - f.bowl)) | 0, 1, 2); } }
      for (let i = -22; i < 22; i++) if (Math.sin(i * 1.1 + tSec * 4) > 0.6) { sg.fillStyle = '#d8f2ff'; sg.fillRect(fx + i, f.basin - cy, 1, 1); }
    }
    // torch brackets
    for (const L of world.lights) if (L.flame && !L.bare && L.x > cx - 10 && L.x < cx + vw + 10) { sg.fillStyle = '#4a3220'; sg.fillRect(L.x - cx, L.y - cy + 2, 1, 6); sg.fillRect(L.x - cx - 1, L.y - cy + 1, 3, 2); }
    // smoke and dust
    for (const p of particles) { const a = p.life / p.max; if (p.kind === 'heart' || p.kind === 'note' || p.kind === 'spark') continue; sg.fillStyle = css(p.c, p.kind === 'smoke' ? a * 0.55 : a); const s = p.kind === 'smoke' ? 1 + Math.round((1 - a) * 3) : 1; sg.fillRect((p.x - cx) | 0, (p.y - cy) | 0, s, s); }
    for (const a of animals) { if (a.x < cx - 20 || a.x > cx + vw + 20) continue; const fr = a.dir > 0 ? a.set.right : a.set.left; sg.drawImage(fr[a.walk && !a.sit ? Math.floor(tSec * 6 + a.x) % 2 : 0], Math.round(a.x) - cx, a.y - a.h - cy + (a.sit > 0 ? 1 : 0)); }
    if (!world.interior && courierSet) for (const c of couriers) { if (c.x < cx - 20 || c.x > cx + vw + 20) continue; const gyc = world.surf[clamp(Math.floor((c.x + 4) / TS), 0, world.W - 1)] * TS, fr = (c.dir || 1) > 0 ? courierSet.right : courierSet.left; sg.drawImage(fr[c.wait > 0 ? 0 : 1 + (Math.floor(tSec * 12) % 4)], Math.round(c.x) - 5 - cx, gyc - 31 - cy); sg.fillStyle = '#efe6cf'; sg.fillRect(Math.round(c.x) + ((c.dir || 1) > 0 ? 7 : -1) - cx, gyc - 16 - cy, 3, 4); }
    // villagers
    for (const n of npcs) {
      if (n.x < cx - 20 || n.x > cx + vw + 20) continue;
      const frames = n.dir > 0 ? n.set.right : n.set.left;
      const f = n.live && !n.walk ? (Math.floor(tSec * 5) % 2 ? 5 : 0) : n.walk ? 1 + (Math.floor(tSec * 7 + n.x) % 4) : 0;
      sg.drawImage(frames[f], Math.round(n.x) - 3 - cx, n.rec.gy - 31 - cy);
      if (n.prop) sg.drawImage(n.dir > 0 ? n.prop : n.propL, Math.round(n.x) + (n.dir > 0 ? 9 : -6) - cx, n.rec.gy - 19 - cy + (n.walk ? Math.floor(tSec * 7 + n.x) % 2 : 0));
    }
    // the walker
    { const frames = P.face > 0 ? playerSet.right : playerSet.left, moving = Math.abs(P.vx) > 0.2 || (P.climb && P.vy); const f = moving ? 1 + (Math.floor(P.walkT) % 4) : 0; sg.drawImage(frames[f], Math.round(P.x) - 5 - cx, Math.round(P.y) - 7 - cy); if (G.war && swordCv) sg.drawImage(swordCv, Math.round(P.x) + (P.face > 0 ? 8 : -9) - cx, Math.round(P.y) - 12 + (Math.floor(tSec * 3) % 2) - cy); if (OQ.music.on) { const iv = instSprites[OQ.music.id]; if (iv) sg.drawImage(P.face > 0 ? iv : (iv._l || (iv._l = flip(iv))), Math.round(P.x) - 2 + (P.face > 0 ? 5 : -5) - cx, Math.round(P.y) + 9 + (Math.floor(tSec * 4) % 2) - cy); } }
    // butterflies by day
    if (nf < 0.4) for (let i = 0; i < 16; i++) { const hx = hash(i, 9, 81) * world.pxW, bx = hx + Math.sin(tSec * 0.7 + i) * 18, sy = world.surf[clamp(Math.floor(hx / TS), 0, world.W - 1)] * TS; const by = sy - 10 - Math.abs(Math.sin(tSec * 1.9 + i * 2)) * 12; if (bx < cx - 4 || bx > cx + vw + 4) continue; sg.fillStyle = ['#f2c94c', '#ff8fb4', '#ffffff', '#8fd0f4'][i % 4]; const fl = Math.sin(tSec * 14 + i) > 0; sg.fillRect((bx - cx) | 0, (by - cy) | 0, 1, 1); if (fl) { sg.fillRect((bx - cx - 1) | 0, (by - cy - 1) | 0, 1, 1); sg.fillRect((bx - cx + 1) | 0, (by - cy - 1) | 0, 1, 1); } else { sg.fillRect((bx - cx - 1) | 0, (by - cy) | 0, 3, 1); } }

    // light: skylight * ambient, torches, night lamps, and the walker's lantern
    const tx0 = Math.floor(cx / TS) - 1, ty0 = Math.floor(cy / TS) - 1, lw = lightCv.width, lh = lightCv.height;
    const im = lightG.createImageData(lw, lh), d = im.data, W = world.W, H = world.H, amb = sky.amb;
    const plx = (P.x + P.w / 2) / TS, ply = (P.y + P.h / 2) / TS, flick = 0.93 + Math.sin(tSec * 11) * 0.04 + Math.sin(tSec * 23) * 0.03;
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
      const tx = clamp(tx0 + i, 0, W - 1), ty = clamp(ty0 + j, 0, H - 1), k = ty * W + tx, k3 = k * 3, s = world.sky[k];
      const dl = Math.hypot(tx + 0.5 - plx, ty + 0.5 - ply) / 7.5, pl = dl < 1 ? (1 - dl) * (1 - dl) * 0.95 : 0;
      const deep = world.baseLight != null ? (world.tiles[k] === 13 ? 0 : world.baseLight) : ty0 + j > world.surf[tx] ? 0.24 : 0;
      const r = Math.max(s * amb[0], world.always[k3] * flick, world.night[k3] * nf, pl, deep), g = Math.max(s * amb[1], world.always[k3 + 1] * flick, world.night[k3 + 1] * nf, pl * 0.86, deep), b = Math.max(s * amb[2], world.always[k3 + 2] * flick, world.night[k3 + 2] * nf, pl * 0.62, deep * (world.interior ? 0.96 : 1.35));
      const o = (j * lw + i) * 4; d[o] = Math.min(255, r * 255); d[o + 1] = Math.min(255, g * 255); d[o + 2] = Math.min(255, b * 255); d[o + 3] = 255;
    }
    lightG.putImageData(im, 0, 0);
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, vw, vh); lg.drawImage(scene, 0, 0);
    lg.globalCompositeOperation = 'multiply'; lg.imageSmoothingEnabled = true;
    lg.drawImage(lightCv, tx0 * TS - cx, ty0 * TS - cy, lw * TS, lh * TS);
    lg.globalCompositeOperation = 'destination-in'; lg.drawImage(scene, 0, 0);
    ctx.drawImage(lit, 0, 0);

    // emissive: lit panes, flames, lamp heads, fireflies, sparkles
    if (nf > 0.05) {
      for (const r of world.halls) { if (r.x + r.w < cx - 20 || r.x > cx + vw + 20) continue; for (const w of r.windows) { const on = hash(w.x | 0, w.y | 0, 91) < 0.82; if (!on) continue; ctx.fillStyle = `rgba(255,214,120,${nf * 0.92})`; ctx.fillRect((w.x | 0) - cx, (w.y | 0) - cy, w.w, w.h); ctx.fillStyle = `rgba(255,244,200,${nf * 0.9})`; ctx.fillRect((w.x | 0) - cx + 1, (w.y | 0) - cy + 1, Math.max(1, (w.w >> 1) - 1), Math.max(1, (w.h >> 1) - 1)); if (w.w > 5) { ctx.fillStyle = `rgba(74,50,32,${nf})`; ctx.fillRect((w.x | 0) + (w.w >> 1) - cx, (w.y | 0) - cy, 1, w.h); ctx.fillRect((w.x | 0) - cx, (w.y | 0) + ((w.h * 0.45) | 0) - cy, w.w, 1); } } }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const L of world.lights) {
      if (L.x < cx - 40 || L.x > cx + vw + 40 || L.y < cy - 40 || L.y > cy + vh + 40) continue;
      const k = L.night ? nf : 1; if (k < 0.05 || L.dim) continue;
      const x = L.x - cx, y = L.y - cy, rad = L.flame ? 16 : 12, gr = ctx.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${L.c[0] * 255 | 0},${L.c[1] * 200 | 0},${L.c[2] * 140 | 0},${0.34 * k})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const L of world.lights) if (L.flame && L.x > cx - 10 && L.x < cx + vw + 10) { const x = L.x - cx, y = L.y - cy, f = Math.floor(tSec * 9 + L.x) % 3; ctx.fillStyle = '#ff8a2a'; ctx.fillRect(x - 1, y - 2, 3, 3); ctx.fillStyle = '#ffd24a'; ctx.fillRect(x, y - 3 - (f === 1 ? 1 : 0), 1, 3); ctx.fillStyle = '#fff6c8'; ctx.fillRect(x + (f === 2 ? 1 : 0), y - 1, 1, 1); }
    if (nf > 0.3) for (let i = 0; i < 40; i++) { const hx = hash(i, 5, 82) * world.pxW, fx = hx + Math.sin(tSec * 0.4 + i * 1.7) * 26, sy = world.surf[clamp(Math.floor(hx / TS), 0, world.W - 1)] * TS, fy = sy - 8 - hash(i, 6, 82) * 40 + Math.sin(tSec * 0.9 + i) * 6; if (fx < cx || fx > cx + vw) continue; const a = (0.5 + 0.5 * Math.sin(tSec * 3 + i * 2.1)) * nf; ctx.fillStyle = `rgba(214,255,120,${a})`; ctx.fillRect((fx - cx) | 0, (fy - cy) | 0, 1, 1); ctx.fillStyle = `rgba(214,255,120,${a * 0.25})`; ctx.fillRect((fx - cx - 1) | 0, (fy - cy - 1) | 0, 3, 3); }
    for (const it of world.inter) if (it.kind === 'claim' && it.status === 'observed' && it.x > cx - 20 && it.x < cx + vw) { const ph = (tSec * 1.3 + it.x * 0.13) % 1; if (ph < 0.2) { const sx = it.x + 4 + ((it.x * 7 + Math.floor(tSec * 1.3 + it.x * 0.13) * 5) % 9), sy = it.y + 6 + ((it.x * 3) % 5); ctx.fillStyle = '#fffbe0'; ctx.fillRect(sx - cx, sy - cy - 1, 1, 3); ctx.fillRect(sx - cx - 1, sy - cy, 3, 1); } }

    for (const p of particles) { if (p.kind !== 'heart' && p.kind !== 'note' && p.kind !== 'spark') continue; const x = (p.x - cx) | 0, y = (p.y - cy) | 0; ctx.fillStyle = css(p.c, Math.min(1, p.life / 20));
      if (p.kind === 'heart') { ctx.fillRect(x, y, 1, 2); ctx.fillRect(x + 2, y, 1, 2); ctx.fillRect(x + 1, y + 1, 1, 2); }
      else if (p.kind === 'note') { ctx.fillRect(x + 2, y, 1, 4); ctx.fillRect(x + 3, y, 1, 1); ctx.fillRect(x, y + 3, 2, 2); }
      else { ctx.fillRect(x, y - 1, 1, 3); ctx.fillRect(x - 1, y, 3, 1); } }
    // plates
    for (const r of world.halls) {
      if (r.x + r.w < cx - 40 || r.x > cx + vw + 40) continue;
      const h = r.hall, px = Math.round(r.cx) - cx, py = r.top - 15 - cy, cnt = G.counts.get(h.id), live = G.liveHalls.get(h.id);
      OQ.plate(ctx, h.name, px, py, '#f4e3b8');
      if (live) OQ.plate(ctx, 'LIVE ' + live, px, py - 12, '#10240c', '#9ad27a', '#1c120c');
      else if (cnt && cnt.open) {
        const parts = []; for (const k of ['DECIDE', 'WAITING', 'CHECK']) if (cnt[k]) parts.push([k, cnt[k]]);
        let tw = parts.length * 13 - 3, x = px - (tw >> 1);
        for (const [k, n] of parts) { ctx.fillStyle = '#1c120c'; ctx.fillRect(x - 1, py - 10, 12, 9); ctx.fillStyle = OQ.STATUS[k].col; ctx.fillRect(x, py - 9, 10, 7); OQ.text(ctx, String(n), x + 4 - (n > 9 ? 2 : 0), py - 8, '#1c120c'); x += 13; }
      }
    }
    for (const rm of world.rooms) { if (rm.x + rm.w < cx || rm.x > cx + vw || rm.y > cy + vh || rm.y + rm.h < cy) continue; const st = OQ.STATUS[rm.c.status] || OQ.STATUS.CHECK; OQ.plate(ctx, rm.c.workId + ' - ' + st.word, Math.round(rm.x + rm.w / 2) - cx, rm.y + 2 - cy, '#1c120c', st.col); }
    for (const pl of world.plates || []) OQ.plate(ctx, pl.text, pl.x - cx, pl.y - cy, '#f4e3b8');
    if (world.interior) { let best = null, bd = 44; for (const n of npcs) { const d = Math.abs(n.x + 6 - (P.x + 4)); if (d < bd) { bd = d; best = n; } } if (best && best.name) OQ.plate(ctx, best.name.replace(/ lens$/, '').replace(/ (desk|research lens)$/, ''), Math.round(best.x) + 6 - cx, best.rec.gy - 44 - cy, '#f4e3b8'); }
    if (world.interior) for (const n of npcs) if (n.live) OQ.plate(ctx, 'LIVE ' + G.liveHalls.get(n.rec.hall.id), Math.round(n.x) + 6 - cx, n.rec.gy - 46 - cy, '#10240c', '#9ad27a');
    // pointer over what is in reach
    if (near && !G.paused) { const x = Math.round(near.x + near.w / 2) - cx, y = near.y - 6 - cy + Math.round(Math.sin(tSec * 5) * 1.5); ctx.fillStyle = '#1c120c'; ctx.fillRect(x - 3, y - 4, 7, 4); ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x - 1, y + 1, 3, 1); ctx.fillStyle = '#ffe07a'; ctx.fillRect(x - 2, y - 3, 5, 3); ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y + 1, 1, 1); }
    // vignette underground
    const depth = clamp((P.y / TS - world.surf[clamp(Math.floor(P.x / TS), 0, world.W - 1)] - 3) / 8, 0, 1);
    if (depth > 0) { const vg = ctx.createRadialGradient(vw / 2, vh / 2, vh * 0.35, vw / 2, vh / 2, vh * 0.9); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.55 * depth})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, vw, vh); }
  }
  // ---- atlas: the whole road on one sheet, wrapped into rows, in daylight ----
  G.atlas = function (maxW) {
    const w = G.village, s = maxW >= 2200 ? 2 : 1, rows = []; let cur = null;
    for (const sl of w.slots) {
      const x0 = sl.x * TS - 34, x1 = (sl.x + sl.w) * TS + (sl.cases.length ? 62 : 30);
      if (!cur || (x1 - cur.x0) * s > maxW) { cur = { x0, x1, slots: [] }; rows.push(cur); }
      cur.slots.push(sl); cur.x1 = x1;
    }
    let total = 0;
    for (const r of rows) { r.top = Math.min(...r.slots.map((sl) => sl.rec.top)) - 30; r.bot = Math.max(...r.slots.map((sl) => sl.g * TS)) + 22; r.h = r.bot - r.top; r.y = total; total += r.h * s + 6; }
    const c = document.createElement('canvas'); c.width = maxW; c.height = total; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const hits = [];
    for (const r of rows) {
      const ww = (r.x1 - r.x0) * s, ox = Math.round((maxW - ww) / 2), grd = g.createLinearGradient(0, r.y, 0, r.y + r.h * s);
      grd.addColorStop(0, '#3f8fdc'); grd.addColorStop(1, '#b4e0f4'); g.fillStyle = grd; g.fillRect(0, r.y, maxW, r.h * s);
      g.save(); g.beginPath(); g.rect(0, r.y, maxW, r.h * s); g.clip();
      const st = strips[1].cv, sy = r.y + (r.h - 22 - 96) * s; for (let x = -((r.x0 * 0.3) % 512); x < maxW; x += 512 * s) g.drawImage(st, x, sy, 512 * s, st.height * s);
      g.fillStyle = '#467a70'; g.fillRect(0, sy + st.height * s, maxW, 400);
      for (const ch of w.chunks) { if (ch.x + ch.cv.width < r.x0 || ch.x > r.x1) continue; g.drawImage(ch.cv, 0, r.top, ch.cv.width, r.h, ox + (ch.x - r.x0) * s, r.y, ch.cv.width * s, r.h * s); }
      g.restore();
      for (const sl of r.slots) { const rec = sl.rec; hits.push({ id: sl.hall.id, x: ox + (rec.x - 8 - r.x0) * s, y: r.y + (rec.top - 14 - r.top) * s, w: (rec.w + 16) * s, h: (rec.gy - rec.top + 14) * s, cx: ox + (rec.cx - r.x0) * s, top: r.y + (rec.top - r.top) * s }); }
    }
    return { canvas: c, hits, height: total };
  };
  function disc(g, x, y, r, col) { g.fillStyle = col; x = Math.round(x); y = Math.round(y); for (let j = -Math.ceil(r); j <= Math.ceil(r); j++) { const hw = Math.floor(Math.sqrt(Math.max(0, r * r - j * j))); g.fillRect(x - hw, y + j, hw * 2 + 1, 1); } }

  // ---- input ------------------------------------------------------------------
  function bindInput() {
    const map = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
    addEventListener('keydown', (e) => {
      if (G.paused || (e.target.matches && e.target.matches('input,textarea,select')) || (OQ.block && OQ.block.active)) return;
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button,a[href],summary,[role=button]')) return;
      if (OQ.music.on && e.key.length === 1 && e.key !== ' ') return;
      if (map[e.key]) { input[map[e.key]] = 1; e.preventDefault(); }
      else if (e.key === ' ') { if (!input.jump) input.jump = 1; e.preventDefault(); }
      else if (e.key === 'f' || e.key === 'F') { G.slam(); }
      else if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') { if (near) { useIt(near); e.preventDefault(); } }
    });
    addEventListener('keyup', (e) => { if (map[e.key]) input[map[e.key]] = 0; if (e.key === ' ') input.jump = 0; });
    addEventListener('blur', () => { input.left = input.right = input.up = input.down = input.jump = 0; });
    let down = null;
    cv.addEventListener('pointerdown', (e) => { if (e.isPrimary && e.button === 0) down = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now() }; });
    cv.addEventListener('pointercancel', (e) => { if (down?.id === e.pointerId) down = null; });
    cv.addEventListener('pointerup', (e) => {
      if (down?.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
      if (!world || G.paused || moved > 10 || dt > 600) return;
      const rect = cv.getBoundingClientRect(), wx = Math.round(cam.x) + (e.clientX - rect.left) / scale, wy = Math.round(cam.y) + (e.clientY - rect.top) / scale;
      let hit = null, area = 1e9;
      for (const it of world.inter) { const pad = 3; if (wx >= it.x - pad && wx <= it.x + it.w + pad && wy >= it.y - pad && wy <= it.y + it.h + pad) { const a = it.w * it.h; if (a < area) { area = a; hit = it; } } }
      if (!hit) {
        let closest = Infinity;
        for (const n of npcs) {
          const dx = Math.abs(wx - (n.x + 6));
          const it = n.talkHit;
          if (dx < 9 && dx < closest && wy >= it.y && wy <= it.y + it.h) { hit = it; closest = dx; }
        }
      }
      if (!hit) for (const it of world.inter) if (it.body && wx >= it.body.x && wx <= it.body.x + it.body.w && wy >= it.body.y && wy <= it.body.y + it.body.h) hit = it;
      if (!hit) for (const a of animals) if (Math.abs(wx - (a.x + a.wpx / 2)) < 11 && wy > a.y - 18 && wy < a.y + 3) hit = { kind: 'pet', a };
      if (hit) useIt(hit);
      else { P.auto = wx; P.autoT = 600; }
    });
  }
  G.press = (k, v) => { if (k === 'jump') input.jump = v ? (input.jump ? input.jump : 1) : 0; else input[k] = v ? 1 : 0; };
  G.use = () => { if (OQ.block && OQ.block.active) return OQ.block.use(); if (near) useIt(near); };
  // a runner carries each autopilot job from Chimera's house to the hall that will work it, and back
  let couriers = [], courierSet = null;
  G.courier = function (hallId) { const v = G.village; if (!v) return; const from = v.hallRec('chimera'), to = v.hallRec(hallId); if (!from || !to) return; if (!courierSet) courierSet = OQ.charSet({ shirt: C('#c9773f'), pants: C('#3a3028'), hair: C('#2a1c14'), skin: OQ.SKIN[2], scarf: C('#f2c94c'), hat: 'cap', hatCol: C('#7a3b32') }); if (couriers.length > 3) couriers.shift(); couriers.push({ x: from.door.x + 4, home: from.door.x + 4, to: to.door.x + to.door.w / 2, back: hallId === 'chimera' ? 2 : 0, wait: 0 }); };
  G._animals = () => animals; // for the test suite
  G.nightNow = () => skyAt(hourNow()).night;
  G.near = () => near;
  G.travelX = (px) => { if (G.inside) G.exit(); P.x = clamp(px, 20, world.pxW - 30); P.y = world.surf[clamp(Math.floor(P.x / TS), 0, world.W - 1)] * TS - P.h - 2; P.vx = P.vy = 0; cam.x = P.x - vw / 2; };
  G.nearHall = () => { if (OQ.block && OQ.block.active) return OQ.block.nearHall(); if (G.inside) return G.inside; if (!world || !world.halls.length) return null; const px = P.x + P.w / 2; let best = null, bd = 1e9; for (const r of world.halls) { const d = Math.max(r.x - px, 0, px - (r.x + r.w)); if (d < bd) { bd = d; best = r; } } return bd < 60 ? best.hall.id : null; };
})();
