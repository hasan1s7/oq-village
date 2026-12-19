// OQ Village world: lays out the road of halls, digs a mine under every hall that holds cases,
// and renders the static world into chunk canvases.
// A case is a chamber. Its claims are ore. Its strongest challenge is a raven. Its receipt is a chest.
(function () {
  const OQ = window.OQ;
  const { hash, noise1, noise2, sh, mix, C, TS, tex } = OQ;
  const T = (OQ.T = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, DEEP: 4, PLANK: 5, SBRICK: 6, BED: 7, PLAT: 8, LADDER: 9, WATER: 10, SAND: 11, PATH: 12, VOID: 13 });
  const SOLID = new Uint8Array(16); [1, 2, 3, 4, 5, 6, 7, 11, 12, 13].forEach((t) => (SOLID[t] = 1));
  OQ.SOLID = SOLID;
  const WALL = { NONE: 0, DIRT: 1, STONE: 2, BRICK: 3 };
  const CHUNK = 64;
  const smooth = (t) => t * t * (3 - 2 * t);

  OQ.makeWorld = function (cases) {
    const HALLS = OQ.VILLAGE_HALLS;
    const byHall = new Map();
    for (const c of cases) { const h = OQ.hallOfCase(c); if (!byHall.has(h.id)) byHall.set(h.id, []); byHall.get(h.id).push(c); }
    // the world is as deep as its deepest mine: nine rows a chamber, under the lowest ground
    const H = Math.max(84, 40 + 9 * Math.max(1, ...[...byHall.values()].map((l) => l.length)) + 12);
    const pondAfter = new Set(['quantlab', 'tea', 'recovery', 'sprint']);

    // ---- layout ----
    const slots = []; let x = 30, g = 36;
    HALLS.forEach((h, i) => {
      const list = byHall.get(h.id) || [], pond = pondAfter.has(h.id) && !list.length;
      const gap = list.length ? 17 : pond ? 13 : 9 + ((h.seed * 3) % 4);
      slots.push({ hall: h, x, w: h.w, cases: list, gap, pond, g });
      x += h.w + gap;
      if (!pond) g = OQ.clamp(g + Math.round((noise1(i * 1.7, 5) - 0.5) * 7), 32, 40);
    });
    const W = x + 26;
    const tiles = new Uint8Array(W * H), walls = new Uint8Array(W * H), surf = new Int16Array(W), noGrass = new Uint8Array(W);
    const idx = (tx, ty) => ty * W + tx;

    // ---- surface heights ----
    const flat = new Int16Array(W).fill(-1);
    for (const s of slots) { const end = s.x + s.w + (s.cases.length ? 12 : 2); for (let xx = s.x - 2; xx <= end; xx++) flat[xx] = s.g; s.flatEnd = end; }
    let last = 0, lastG = slots[0].g - 7;
    flat[0] = lastG; surf[0] = lastG;
    for (let xx = 1; xx <= W; xx++) {
      const f = xx < W ? flat[xx] : slots[slots.length - 1].g - 7;
      if (f < 0 && xx < W) continue;
      const span = xx - last;
      if (span > 1) {
        const amp = span >= 7 ? Math.round((hash(last, 3, 9) - 0.35) * 3.2) : 0;
        const isPond = slots.find((s) => s.pond && s.flatEnd === last);
        for (let k = 1; k < span; k++) { const t = k / span; surf[last + k] = Math.round(lastG + (f - lastG) * smooth(t) - (isPond ? 0 : Math.sin(Math.PI * t) * amp)); }
      }
      if (xx < W) surf[xx] = f;
      last = xx; lastG = f;
    }
    for (let xx = 1; xx < W; xx++) if (surf[xx] - surf[xx - 1] > 1 && flat[xx] < 0) surf[xx] = surf[xx - 1] + 1;
    for (let xx = W - 2; xx >= 0; xx--) if (surf[xx] - surf[xx + 1] > 1 && flat[xx] < 0) surf[xx] = surf[xx + 1] + 1;

    // ---- strata ----
    for (let xx = 0; xx < W; xx++) {
      const s = surf[xx], dd = 4 + Math.round(noise1(xx / 6, 6) * 5);
      for (let yy = s; yy < H; yy++) {
        let t = yy === s ? T.GRASS : yy < s + dd ? T.DIRT : T.STONE;
        if (t === T.DIRT && yy > s + 2 && noise2(xx / 4, yy / 4, 7) > 0.74) t = T.STONE;
        if (t === T.STONE && noise2(xx / 5, yy / 5, 8) > 0.78) t = T.DIRT;
        if (yy > H - 16 + Math.round(noise1(xx / 5, 9) * 4)) t = T.DEEP;
        if (yy >= H - 2) t = T.BED;
        tiles[idx(xx, yy)] = t;
        if (yy > s) walls[idx(xx, yy)] = t === T.DIRT || yy < s + dd ? WALL.DIRT : WALL.STONE;
      }
    }
    // paths in front of halls, ponds between some
    const ponds = [];
    for (const s of slots) {
      for (let xx = s.x - 1; xx <= s.x + s.w; xx++) { tiles[idx(xx, s.g)] = T.PATH; noGrass[xx] = 1; }
      if (s.pond) {
        const p0 = s.x + s.w + 4, pw = 6;
        for (let k = 0; k < pw; k++) { const xx = p0 + k; tiles[idx(xx, s.g)] = T.WATER; tiles[idx(xx, s.g + 1)] = T.SAND; noGrass[xx] = 1; surf[xx] = s.g + 1; }
        tiles[idx(p0 - 1, s.g + 1)] = T.SAND; tiles[idx(p0 + pw, s.g + 1)] = T.SAND;
        ponds.push({ x: p0 * TS, y: s.g * TS, w: pw * TS });
      }
    }

    // ---- mines ----
    const objects = [], lights = [], inter = [], mineMask = [];
    const addObj = (cv, px, py, z) => objects.push({ cv, x: Math.round(px), y: Math.round(py), z: z || 0 });
    const sprites = { lamp: OQ.props.lamp(), bench: OQ.props.bench(), barrel: OQ.props.barrel(), crate: OQ.props.crate(), well: OQ.props.well(), fence: OQ.props.fence(), signpost: OQ.props.signpost(), notice: OQ.props.notice(), minehead: OQ.props.minehead(), statue: OQ.props.statue(), chestC: OQ.props.chest(false), chestO: OQ.props.chest(true) };
    const rooms = [];
    for (const s of slots) {
      if (!s.cases.length) continue;
      const sx = s.x + s.w + 3, n = s.cases.length;
      s.shaftX = sx;
      tiles[idx(sx, s.g)] = T.PLAT; tiles[idx(sx + 1, s.g)] = T.PLAT; noGrass[sx] = noGrass[sx + 1] = 1;
      const lastFloor = s.g + 9 + (n - 1) * 9;
      mineMask.push([s.x - 4, sx + 12, s.g, lastFloor + 2]);
      for (let yy = s.g + 1; yy < lastFloor; yy++) for (const xx of [sx, sx + 1]) tiles[idx(xx, yy)] = T.LADDER;
      for (let yy = s.g + 1; yy <= lastFloor; yy++) for (const xx of [sx - 1, sx + 2]) if (!SOLID[tiles[idx(xx, yy)]]) tiles[idx(xx, yy)] = T.STONE;
      s.cases.forEach((c, k) => {
        const fy = s.g + 9 + k * 9, nc = (c.claims || []).length;
        const RWL = OQ.clamp(5 + nc * 3, 10, s.w + 4), L = sx - RWL, R = sx + 9;
        const sp = Math.max(2, Math.min(3, Math.floor((RWL - 5) / Math.max(1, nc))));
        for (let xx = L - 1; xx <= R + 1; xx++) for (let yy = fy - 6; yy <= fy; yy++) {
          const edge = xx < L || xx > R || yy === fy - 6 || yy === fy;
          if (edge) { if (yy === fy) tiles[idx(xx, yy)] = (xx === sx || xx === sx + 1) && k < n - 1 ? T.PLAT : T.PLANK; else if (!(yy < fy && (xx === sx || xx === sx + 1))) tiles[idx(xx, yy)] = T.SBRICK; }
          else { if (xx !== sx && xx !== sx + 1) tiles[idx(xx, yy)] = T.AIR; walls[idx(xx, yy)] = WALL.BRICK; }
        }
        const floorY = fy * TS, st = OQ.STATUS[c.status] || OQ.STATUS.CHECK;
        const room = { c, hall: s.hall, L, R, fy, x: L * TS, y: (fy - 5) * TS, w: (R - L + 1) * TS, h: 5 * TS, sx };
        rooms.push(room);
        for (const bx of [L, sx - 1, sx + 2, R]) addObj(OQ.props.beam(40), bx * TS + 2, floorY - 40, 0);
        for (const tx of [L + 2, sx + 5]) { lights.push({ x: tx * TS + 4, y: floorY - 26, r: 92, c: [1, 0.8, 0.5], flame: true }); }
        // brief
        const signX = (sx - 2) * TS - 4;
        addObj(OQ.props.sign(st.rgb), signX, floorY - 18, 2);
        inter.push({ kind: 'case', id: c.workId, x: signX - 2, y: floorY - 22, w: 20, h: 22, label: 'Read the brief' });
        // claims as ore
        (c.claims || []).forEach((cl, i) => {
          const px = (sx - 5 - i * sp) * TS - 4;
          if (px < L * TS + 2) return;
          addObj(OQ.props.ore(cl.status, hash(i, k, s.hall.seed) * 1000 | 0), px, floorY - 12, 2);
          inter.push({ kind: 'claim', id: c.workId, i, x: px - 1, y: floorY - 16, w: 18, h: 16, label: 'Look at this claim', status: cl.status });
          const glow = { observed: [1, 0.85, 0.3], reported: [0.9, 0.5, 0.25], inferred: [0.55, 0.75, 1], contradicted: [1, 0.3, 0.25] }[cl.status];
          if (glow) lights.push({ x: px + 8, y: floorY - 8, r: 26, c: glow, dim: 0.55 });
        });
        // the strongest challenge, and the receipt
        addObj(sprites.statue, (sx + 4) * TS - 4, floorY - 26, 2);
        inter.push({ kind: 'challenge', id: c.workId, x: (sx + 4) * TS - 6, y: floorY - 28, w: 20, h: 28, label: 'Hear the challenge' });
        const has = !!c.receipt;
        addObj(has ? sprites.chestO : sprites.chestC, (sx + 7) * TS - 3, floorY - 15, 2);
        inter.push({ kind: 'receipt', id: c.workId, x: (sx + 7) * TS - 5, y: floorY - 18, w: 22, h: 18, label: has ? 'Open the receipt' : 'The chest is locked: no receipt' });
        if (has) lights.push({ x: (sx + 7) * TS + 6, y: floorY - 10, r: 34, c: [1, 0.9, 0.4] });
      });
      addObj(sprites.minehead, sx * TS + 8 - 15, s.g * TS - 36, 2);
      inter.push({ kind: 'mine', id: s.hall.id, x: sx * TS - 7, y: s.g * TS - 36, w: 30, h: 36, label: 'Mine under ' + s.hall.name });
      lights.push({ x: sx * TS + 15, y: s.g * TS - 22, r: 40, c: [1, 0.78, 0.42], night: true });
    }
    // caves, away from mines
    const inMask = (xx, yy) => mineMask.some((m) => xx >= m[0] && xx <= m[1] && yy >= m[2] - 1 && yy <= m[3]);
    for (let xx = 2; xx < W - 2; xx++) for (let yy = surf[xx] + 8; yy < H - 4; yy++) {
      if (inMask(xx, yy)) continue;
      if (noise2(xx / 10, yy / 6, 3) > 0.69) tiles[idx(xx, yy)] = T.AIR;
    }
    const caveDecor = [];
    for (let xx = 2; xx < W - 2; xx++) for (let yy = surf[xx] + 8; yy < H - 4; yy++) {
      if (tiles[idx(xx, yy)] !== T.AIR || walls[idx(xx, yy)] === WALL.BRICK || !SOLID[tiles[idx(xx, yy + 1)]]) continue;
      const r = hash(xx, yy, 61);
      if (r < 0.07) { addObj(OQ.props.mushroom(xx), xx * TS, yy * TS + 1, 2); lights.push({ x: xx * TS + 3, y: yy * TS + 3, r: 30, c: xx % 2 ? [0.3, 0.95, 0.85] : [0.7, 0.5, 1], dim: 0.8 }); }
      else if (r < 0.1) { addObj(OQ.props.crystal(xx), xx * TS - 2, yy * TS - 4, 2); lights.push({ x: xx * TS + 4, y: yy * TS + 2, r: 34, c: [[0.7, 0.5, 1], [0.35, 0.8, 1], [1, 0.5, 0.8]][xx % 3], dim: 0.85 }); }
      caveDecor.push(xx);
    }

    // ---- halls ----
    const halls = [];
    for (const s of slots) {
      const h = s.hall, art = OQ.paintBuilding(h), gy = s.g * TS, x0 = s.x * TS + Math.round((s.w * TS - art.w) / 2), y0 = gy - art.h;
      addObj(art.cv, x0, y0, 1);
      const rel = (r) => ({ x: x0 + r.x, y: y0 + r.y, w: r.w, h: r.h });
      const hallRec = { hall: h, slot: s, x: s.x * TS, w: s.w * TS, gy, top: y0, cx: s.x * TS + s.w * TS / 2, door: rel(art.door), windows: art.windows.map(rel), smoke: art.smoke ? { x: x0 + art.smoke.x, y: y0 + art.smoke.y } : null, fountain: art.fountain ? { x: x0 + art.fountain.x, top: y0 + art.fountain.top, bowl: y0 + art.fountain.bowl, basin: y0 + art.fountain.basin } : null };
      halls.push(hallRec); s.rec = hallRec;
      for (const L of art.lights) lights.push({ x: x0 + L.x, y: y0 + L.y, r: L.r, c: L.c, night: L.night });
      for (const wdw of hallRec.windows) lights.push({ x: wdw.x + wdw.w / 2, y: wdw.y + wdw.h / 2, r: 30, c: [1, 0.8, 0.45], night: true, dim: 0.7 });
      inter.push({ kind: 'hall', id: h.id, x: hallRec.door.x - 4, y: hallRec.door.y - 2, w: hallRec.door.w + 8, h: hallRec.door.h + 4, label: (h.kind === 'fountain' ? 'Stand in the ' : 'Go into ') + h.name, body: { x: x0, y: y0, w: art.w, h: art.h } });
    }

    // ---- trees and street furniture ----
    const rnd = OQ.rng(4242), treeCache = new Map(), FLOWERK = ['tulip', 'tulip', 'poppy', 'daisy', 'daisy', 'bluebell', 'lavender', 'lavender', 'sunflower', 'foxglove'];
    const tree = (kind, v) => { const k = kind + v; if (!treeCache.has(k)) treeCache.set(k, OQ.paintTree(kind, 100 + v * 13 + kind.length)); return treeCache.get(k); };
    const kindsNear = (hid) => ({ tea: ['cherry', 'cherry', 'birch'], artists: ['autumn', 'autumn', 'oak'], majlis: ['olive', 'olive', 'pine'], hanash: ['olive', 'oak'], library: ['birch', 'oak'], observatory: ['pine', 'pine', 'oak'], citadel: ['pine', 'pine'], vault: ['pine', 'oak'], kettle: ['oak', 'birch'], maestro: ['autumn', 'birch'] }[hid] || ['oak', 'oak', 'pine', 'birch']);
    const plant = (kind, tx) => { const cv = tree(kind, (rnd() * 4) | 0), gy = surf[tx] * TS; addObj(cv, tx * TS + 4 - cv.width / 2, gy - cv.height + 2, 0); };
    for (let xx = 2; xx < slots[0].x - 4; xx += 2 + ((rnd() * 3) | 0)) plant(rnd() < 0.6 ? 'pine' : 'oak', xx);
    for (let xx = slots[slots.length - 1].x + slots[slots.length - 1].w + 4; xx < W - 2; xx += 2 + ((rnd() * 3) | 0)) plant(rnd() < 0.5 ? 'olive' : 'oak', xx);
    slots.forEach((s, i) => {
      const gx0 = s.x + s.w + 1, gx1 = gx0 + s.gap - 3, kinds = kindsNear(s.hall.id), gy = s.g * TS;
      addObj(sprites.lamp, (s.x - 2) * TS, surf[s.x - 2] * TS - 34, 2);
      lights.push({ x: (s.x - 2) * TS + 5, y: surf[s.x - 2] * TS - 28, r: 64, c: [1, 0.8, 0.45], night: true });
      const blocked = (tx) => (s.shaftX != null && tx >= s.shaftX - 2 && tx <= s.shaftX + 4) || tiles[idx(tx, surf[tx] - 1)] === T.WATER || tiles[idx(tx, s.g)] === T.WATER || noGrass[tx];
      for (let tx = gx0 + 1; tx < gx1; tx += 3 + ((rnd() * 3) | 0)) { if (!blocked(tx)) plant(kinds[(rnd() * kinds.length) | 0], tx); }
      for (let tx = gx0 - 1; tx < gx1 + 2; tx++) {
        if (blocked(tx)) continue;
        for (let k = 0; k < 2; k++) { const fr = rnd(); if (fr < 0.62) { const kind = FLOWERK[(rnd() * FLOWERK.length) | 0], cv = OQ.paintFlower(kind, (tx * 13 + k * 7 + i) | 0); addObj(cv, tx * TS + k * 4 - 2, surf[tx] * TS - cv.height + 2, kind === 'sunflower' || kind === 'foxglove' ? 0 : 2); } }
      }
      if (s.hall.kind === 'house' || s.hall.kind === 'wide' || s.hall.kind === 'dome' || s.hall.kind === 'math') for (const dx of [-12, s.rec.door.w + 3]) { const cv = OQ.paintFlower('pot', s.hall.seed + dx); addObj(cv, s.rec.door.x + dx, gy - cv.height + 1, 2); }
      for (let tx = gx0; tx < gx1 + 1; tx++) {
        if (blocked(tx)) continue;
        const r = rnd();
        if (r < 0.1) { const cv = OQ.paintFlower('rose', tx); addObj(cv, tx * TS - 3, surf[tx] * TS - cv.height + 2, 2); }
        else if (r < 0.22) { const cv = OQ.paintBush(tx * 7, r < 0.17 ? C(['#e85a6a', '#f2c94c', '#ffffff', '#b48cff'][tx % 4]) : null); addObj(cv, tx * TS - 5, surf[tx] * TS - 10, 2); }
        else if (r < 0.27) { const cv = OQ.props.rock(tx); addObj(cv, tx * TS, surf[tx] * TS - cv.height + 1, 2); }
      }
      const id = s.hall.id;
      if (id === 'market') { addObj(sprites.barrel, s.x * TS - 12, gy - 12, 2); addObj(sprites.crate, s.x * TS - 22, gy - 10, 2); addObj(sprites.crate, s.x * TS - 20, gy - 20, 2); addObj(sprites.barrel, (s.x + s.w) * TS + 3, gy - 12, 2); }
      if (id === 'swe' || id === 'sprint') { addObj(sprites.crate, (s.x + s.w) * TS + 2, gy - 10, 2); addObj(sprites.barrel, (s.x + s.w) * TS + 14, gy - 12, 2); }
      if (id === 'council') { addObj(sprites.notice, s.x * TS - 30, gy - 28, 2); inter.push({ kind: 'drafts', id: 'council', x: s.x * TS - 32, y: gy - 30, w: 28, h: 30, label: 'Read the drafts board' }); }
      if (id === 'square') { const ns = OQ.props.newsstand(); addObj(ns, (s.x + s.w) * TS + 6, gy - ns.height, 2); inter.push({ kind: 'paper', id: 'paper', x: (s.x + s.w) * TS + 4, y: gy - ns.height - 2, w: ns.width + 4, h: ns.height + 2, label: 'Read the village paper' }); addObj(sprites.signpost, s.x * TS - 26, gy - 26, 2); inter.push({ kind: 'map', id: 'map', x: s.x * TS - 28, y: gy - 28, w: 26, h: 28, label: 'Read the signpost' }); }
      if (id === 'chimera') { addObj(sprites.notice, (s.x + s.w) * TS + 4, gy - 28, 2); inter.push({ kind: 'brief', id: 'brief', x: (s.x + s.w) * TS + 2, y: gy - 30, w: 28, h: 30, label: "Read today's brief" }); }
      if (id === 'hanash' || id === 'recovery' || id === 'quantlab') { if (!blocked(gx0 + 2)) addObj(sprites.fence, (gx0 + 1) * TS, surf[gx0 + 2] * TS - 11, 2); }
      if (id === 'diwan' || id === 'library') { if (!blocked(gx0 + 4)) addObj(sprites.well, (gx0 + 3) * TS, surf[gx0 + 4] * TS - 30, 2); }
      if (id === 'pedagogue' || id === 'artists' || id === 'majlis') { if (!blocked(gx0 + 3)) addObj(sprites.bench, (gx0 + 2) * TS, surf[gx0 + 3] * TS - 11, 2); }
    });
    objects.sort((a, b) => a.z - b.z);

    // ---- light fields ----
    const sky = new Float32Array(W * H);
    for (let xx = 0; xx < W; xx++) for (let yy = 0; yy < surf[xx] && yy < H; yy++) sky[idx(xx, yy)] = 1;
    for (let pass = 0; pass < 2; pass++) {
      for (let yy = 1; yy < H; yy++) for (let xx = 1; xx < W; xx++) { const i = idx(xx, yy), d = SOLID[tiles[i]] ? 0.15 : 0.07; sky[i] = Math.max(sky[i], sky[i - 1] - d, sky[i - W] - d); }
      for (let yy = H - 2; yy >= 0; yy--) for (let xx = W - 2; xx >= 0; xx--) { const i = idx(xx, yy), d = SOLID[tiles[i]] ? 0.15 : 0.07; sky[i] = Math.max(sky[i], sky[i + 1] - d, sky[i + W] - d); }
    }
    const always = new Float32Array(W * H * 3), night = new Float32Array(W * H * 3);
    for (const L of lights) {
      const tr = Math.ceil(L.r / TS), cx = L.x / TS, cy = L.y / TS, arr = L.night ? night : always, k = L.dim || 1;
      for (let yy = Math.max(0, Math.floor(cy - tr)); yy <= Math.min(H - 1, Math.ceil(cy + tr)); yy++)
        for (let xx = Math.max(0, Math.floor(cx - tr)); xx <= Math.min(W - 1, Math.ceil(cx + tr)); xx++) {
          const d = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy) / (L.r / TS);
          if (d >= 1) continue;
          const f = (1 - d) * (1 - d) * k, i = idx(xx, yy) * 3;
          arr[i] = Math.max(arr[i], L.c[0] * f); arr[i + 1] = Math.max(arr[i + 1], L.c[1] * f); arr[i + 2] = Math.max(arr[i + 2], L.c[2] * f);
        }
    }

    const world = { W, H, tiles, walls, surf, noGrass, slots, halls, rooms, objects, lights, inter, ponds, sky, always, night, pxW: W * TS, pxH: H * TS };
    world.tile = (tx, ty) => (tx < 0 || tx >= W || ty >= H ? T.BED : ty < 0 ? T.AIR : tiles[ty * W + tx]);
    world.solid = (tx, ty) => !!SOLID[world.tile(tx, ty)];
    world.hallRec = (id) => halls.find((r) => r.hall.id === id);
    renderChunks(world);
    return world;
  };

  // ---- materials -------------------------------------------------------------
  const DIRT = [124, 84, 56], STONE_C = [116, 120, 132], DEEP_C = [78, 82, 104], SAND_C = [214, 190, 130];
  const plankF = tex.plankH(C('#9a6b3f')), brickF = tex.stone(C('#8a8478')), wallBrick = tex.stone(C('#6e6a78'));
  function mat(t, wx, wy) {
    switch (t) {
      case 1: case 2: case 12: {
        let c = sh(DIRT, 0.84 + noise2(wx / 20, wy / 20, 21) * 0.3);
        const n = hash(wx, wy, 22);
        if (n < 0.07) c = sh(c, 0.76); else if (n > 0.93) c = sh(c, 1.15);
        if (hash(wx >> 1, wy >> 1, 23) < 0.02) c = [156, 146, 132];
        return c;
      }
      case 3: case 4: {
        let c = sh(t === 3 ? STONE_C : DEEP_C, 0.82 + noise2(wx / 16, wy / 16, 24) * 0.32);
        const n2 = noise2(wx / 5, wy / 5, 25), n = hash(wx, wy, 26);
        if (Math.abs(n2 - 0.5) < 0.03) c = sh(c, 0.66);
        else if (n < 0.06) c = sh(c, 0.86); else if (n > 0.95) c = sh(c, 1.14);
        return c;
      }
      case 5: return plankF(wx, wy);
      case 6: return brickF(wx, wy);
      case 7: return (wx + wy) % 5 === 0 ? [34, 32, 44] : [22, 21, 30];
      case 11: { const n = hash(wx, wy, 27); return sh(SAND_C, n < 0.1 ? 0.86 : n > 0.9 ? 1.08 : 1); }
    }
    return [255, 0, 255];
  }
  const GRASS = [[86, 176, 62], [128, 210, 84], [54, 128, 50]];
  const MOSS = [[62, 130, 104], [98, 176, 130], [40, 92, 80]];
  const FLOWERS = [[232, 90, 106], [242, 201, 76], [255, 255, 255], [180, 140, 255], [255, 150, 80]];

  // A chunk that has not changed since the last build is reused, so one new claim repaints one mine, not the whole road.
  const chunkCache = new Map(), cvIds = new WeakMap(); let cvSeq = 1;
  const cvId = (cv) => { let i = cvIds.get(cv); if (!i) { i = cvSeq++; cvIds.set(cv, i); } return i; };
  function chunkKey(world, cx0, cw) {
    const { W, H, tiles, walls } = world; let h = 2166136261 >>> 0; const mixin = (v) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
    for (let ty = 0; ty < H; ty++) for (let tx = cx0; tx < cx0 + cw; tx++) { const i = ty * W + tx; mixin(tiles[i] * 16 + walls[i]); }
    for (let tx = Math.max(0, cx0 - 1); tx <= Math.min(W - 1, cx0 + cw); tx++) { mixin(world.surf[tx]); mixin(world.noGrass[tx]); mixin(tiles[Math.min(H - 1, world.surf[tx]) * W + tx]); }
    const x0 = cx0 * TS, pw = cw * TS; for (const o of world.objects) if (o.x + o.cv.width > x0 && o.x < x0 + pw) { mixin(cvId(o.cv)); mixin(o.x); mixin(o.y); }
    return (world.interior || 'v') + ':' + cx0 + ':' + cw + ':' + H + ':' + h;
  }
  function renderChunks(world) {
    const { W, H, tiles, walls, noGrass } = world, chunks = [];
    const solid = (tx, ty) => (tx < 0 || tx >= W || ty >= H ? true : ty < 0 ? false : !!SOLID[tiles[ty * W + tx]]);
    for (let cx0 = 0; cx0 < W; cx0 += CHUNK) {
      const cw = Math.min(CHUNK, W - cx0), pw = cw * TS, ph = H * TS;
      const key = chunkKey(world, cx0, cw), hit = chunkCache.get(key);
      if (hit) { chunkCache.delete(key); chunkCache.set(key, hit); chunks.push({ x: cx0 * TS, cv: hit }); continue; }
      const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph;
      const g = cv.getContext('2d');
      // 1. back walls
      const A = g.createImageData(pw, ph), a = A.data;
      for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < cw; tx++) {
        const wl = walls[ty * W + cx0 + tx];
        if (!wl) continue;
        for (let py = 0; py < TS; py++) for (let px = 0; px < TS; px++) {
          const wx = (cx0 + tx) * TS + px, wy = ty * TS + py;
          let c;
          if (wl === 4) c = sh(world.wallTex(wx, wy), 0.92);
          else if (wl === 3) { c = sh(wallBrick(wx, wy), 0.86); if ((wy % 40) < 2) c = sh(c, 0.7); }
          else c = sh(mat(wl === 1 ? 2 : 3, wx + 31, wy + 17), 0.4);
          const i = (wy * pw + (tx * TS + px)) * 4;
          a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2] * 1.08; a[i + 3] = 255;
        }
      }
      g.putImageData(A, 0, 0);
      // 2. objects
      const x0 = cx0 * TS;
      for (const o of world.objects) if (o.x + o.cv.width > x0 && o.x < x0 + pw) g.drawImage(o.cv, o.x - x0, o.y);
      // 3. tiles, with exposed edges, grass and blades
      const tcv = document.createElement('canvas'); tcv.width = pw; tcv.height = ph;
      const tg = tcv.getContext('2d'), Bd = tg.createImageData(pw, ph), b = Bd.data;
      const put = (lx, wy, c) => { if (lx < 0 || lx >= pw || wy < 0 || wy >= ph) return; const i = (wy * pw + lx) * 4; b[i] = c[0]; b[i + 1] = c[1]; b[i + 2] = c[2]; b[i + 3] = 255; };
      for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < cw; tx++) {
        const gx = cx0 + tx, t = tiles[ty * W + gx];
        if (!t) continue;
        const bx = tx * TS, by = ty * TS;
        if (t === T.VOID) { for (let py = 0; py < TS; py++) for (let px = 0; px < TS; px++) put(bx + px, by + py, [13, 10, 16]); continue; }
        if (t === T.LADDER) {
          const leftIsLadder = tiles[ty * W + gx - 1] === T.LADDER;
          for (let py = 0; py < TS; py++) for (let px = 0; px < TS; px++) {
            const rail = leftIsLadder ? px === 4 || px === 5 : px === 2 || px === 3, rung = (py === 1 || py === 5) && (leftIsLadder ? px < 6 : px > 1);
            if (rail) put(bx + px, by + py, px % 2 ? [122, 84, 48] : [160, 112, 64]); else if (rung) put(bx + px, by + py, py === 1 ? [176, 128, 76] : [150, 104, 60]);
          }
          continue;
        }
        if (t === T.PLAT) {
          for (let px = 0; px < TS; px++) { put(bx + px, by, [190, 142, 86]); put(bx + px, by + 1, [150, 104, 60]); put(bx + px, by + 2, [98, 66, 38]); }
          continue;
        }
        if (t === T.WATER) {
          for (let py = 0; py < TS; py++) for (let px = 0; px < TS; px++) put(bx + px, by + py, py < 2 ? [92, 170, 214] : mix([58, 128, 186], [36, 86, 150], py / 8));
          continue;
        }
        const up = !solid(gx, ty - 1), dn = !solid(gx, ty + 1), lf = !solid(gx - 1, ty), rt = !solid(gx + 1, ty);
        const above = ty > 0 ? tiles[(ty - 1) * W + gx] : 0;
        const natural = t === 1 || t === 2 || t === 3 || t === 4;
        const cave = natural && ty > world.surf[gx] + 2;
        for (let py = 0; py < TS; py++) for (let px = 0; px < TS; px++) {
          const wx = gx * TS + px, wy = by + py;
          if (natural && ((up && lf && px === 0 && py === 0) || (up && rt && px === 7 && py === 0) || (dn && lf && px === 0 && py === 7) || (dn && rt && px === 7 && py === 7))) continue;
          let c = mat(t, wx, wy);
          if (t === T.GRASS && up) {
            const r = hash(wx, wy, 28);
            if (py < 3) c = py === 0 ? (r < 0.5 ? GRASS[1] : GRASS[0]) : r < 0.2 ? GRASS[2] : r > 0.85 ? GRASS[1] : GRASS[0];
            else if (py === 3 && r < 0.55) c = GRASS[2];
            else if (py === 4 && r < 0.15) c = GRASS[2];
            if (lf && px < 2 && py < 6 && r < 0.8) c = GRASS[px === 0 ? 0 : 2];
            if (rt && px > 5 && py < 6 && r < 0.8) c = GRASS[2];
          } else if (t === T.PATH && up) {
            if (py < 4) { const lx = ((wx + (py > 1 ? 3 : 0)) % 6 + 6) % 6, id = hash(Math.floor((wx + (py > 1 ? 3 : 0)) / 6), py > 1 ? 1 : 0, 29); c = lx === 5 || py === 3 ? [96, 90, 84] : sh([170, 164, 152], 0.82 + id * 0.3); if (py === 0 && lx !== 5) c = sh(c, 1.12); }
          } else if (cave && up) {
            const r = hash(wx, wy, 30);
            if (py === 0) c = r < 0.5 ? MOSS[1] : MOSS[0]; else if (py === 1 && r < 0.6) c = MOSS[0]; else if (py === 2 && r < 0.25) c = MOSS[2];
          } else if (up && py === 0) c = sh(c, 1.22);
          if (dn && py === 7) c = sh(c, 0.6);
          if (lf && px === 0 && !(t === T.GRASS && up)) c = sh(c, 0.72);
          if (rt && px === 7) c = sh(c, 0.66);
          put(bx + px, wy, c);
        }
        // blades and flowers on open grass
        if (t === T.GRASS && up && !above && !noGrass[gx]) {
          for (let px = 0; px < TS; px++) {
            const wx = gx * TS + px, r = hash(wx, ty, 31);
            if (r < 0.6) put(bx + px, by - 1, r < 0.3 ? GRASS[1] : GRASS[0]);
            if (r < 0.24) put(bx + px, by - 2, GRASS[1]);
            if (r < 0.06) put(bx + px, by - 3, GRASS[0]);
            if (r > 0.93) { const f = FLOWERS[(wx * 7 + ty) % 5]; put(bx + px, by - 1, GRASS[2]); put(bx + px, by - 2, GRASS[2]); put(bx + px, by - 3, f); put(bx + px - 1, by - 3, f); put(bx + px + 1, by - 3, f); put(bx + px, by - 4, f); put(bx + px, by - 3, [255, 236, 150]); }
          }
        }
        // drips under cave ceilings
        if (cave && dn && !tiles[(ty + 1) * W + gx] && walls[(ty + 1) * W + gx] !== 3) {
          for (let px = 1; px < 7; px++) { const r = hash(gx * TS + px, ty, 32); if (r < 0.22) { const len = 1 + ((r * 30) | 0) % 4; for (let k = 0; k < len; k++) put(bx + px, by + 8 + k, sh(mat(t, gx * TS + px, by + 7), 0.62)); } }
        }
      }
      tg.putImageData(Bd, 0, 0);
      g.drawImage(tcv, 0, 0);
      chunks.push({ x: x0, cv }); chunkCache.set(key, cv); while (chunkCache.size > 60) chunkCache.delete(chunkCache.keys().next().value);
    }
    world.chunks = chunks;
  }
  OQ.renderChunks = renderChunks;
})();
