// OQ Village block world: the same road and halls as a walkable 3D world of cubes.
// Built from the village layout at the moment you switch. Textures are generated here.
(function () {
  const OQ = window.OQ, G = OQ.game, B = (OQ.block = { active: false });
  const THREE_URL = new URL('vendor-three-r128.js', document.currentScript.src).href;
  let T3, renderer, scene, camera, cv, raf = 0, world, hallBoxes = [], folk = [], critters = [], yaw = 0, pitch = -0.05, vy = 0, onGround = false, sun, hemi, glassMat, lampMat, looking = null;
  const pos = { x: 0, y: 0, z: 1 }, keys = {}, H0 = 44;
  const hash = OQ.hash, gy = (x) => H0 - world.surf[Math.max(0, Math.min(world.W - 1, Math.round(x)))];

  function loadThree() { return new Promise((res, rej) => { if (window.THREE) return res(); const s = document.createElement('script'); s.src = THREE_URL; s.onload = res; s.onerror = () => rej(new Error('The 3D library could not be loaded.')); document.head.append(s); }); }
  function tex(fn) { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const [r, gg, b] = fn(x, y, hash(x, y, 5)); g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x, y, 1, 1); } const t = new T3.CanvasTexture(c); t.magFilter = T3.NearestFilter; t.minFilter = T3.NearestFilter; return t; }
  const sh = (c, f) => c.map((v) => v * f);
  function materials() {
    const L = (t, o) => new T3.MeshLambertMaterial(Object.assign({ map: t }, o || {}));
    const grassTop = tex((x, y, n) => sh([96, 176, 70], 0.82 + n * 0.3)), dirt = tex((x, y, n) => sh([124, 84, 56], 0.8 + n * 0.32)), grassSide = tex((x, y, n) => (y < 3 + (hash(x, 1, 2) * 3 | 0) ? sh([96, 176, 70], 0.8 + n * 0.3) : sh([124, 84, 56], 0.8 + n * 0.32)));
    const stone = tex((x, y, n) => sh([122, 126, 136], 0.8 + n * 0.3 - ((x * 3 + y * 5) % 11 === 0 ? 0.2 : 0))), cobble = tex((x, y, n) => ((x % 5 === 4) || ((y + (x > 8 ? 2 : 0)) % 4 === 3) ? [78, 76, 74] : sh([158, 152, 142], 0.8 + hash(x / 5 | 0, y / 4 | 0, 3) * 0.35)));
    const plank = tex((x, y, n) => (y % 4 === 3 ? [96, 66, 38] : sh([170, 122, 72], 0.85 + hash(0, y / 4 | 0, 4) * 0.2 + n * 0.08))), brick = tex((x, y, n) => (y % 4 === 3 || (x + (y / 4 | 0) % 2 * 4) % 8 === 7 ? [96, 60, 48] : sh([168, 100, 74], 0.82 + hash((x + (y / 4 | 0) % 2 * 4) / 8 | 0, y / 4 | 0, 6) * 0.3)));
    const plaster = tex((x, y, n) => sh([232, 214, 170], 0.92 + n * 0.1)), marble = tex((x, y, n) => sh([220, 216, 232], 0.9 + n * 0.12)), log = tex((x, y, n) => sh([110, 76, 48], x % 4 === 0 ? 0.7 : 0.85 + n * 0.2)), leaf = tex((x, y, n) => (n < 0.12 ? [30, 80, 40] : sh([70, 150, 62], 0.75 + n * 0.4)));
    const shingle = tex((x, y, n) => (y % 4 === 3 ? [150, 150, 150] : sh([235, 235, 235], 0.85 + hash((x + (y / 4 | 0) % 2 * 3) / 6 | 0, y / 4 | 0, 7) * 0.2))), wool = tex((x, y, n) => sh([240, 240, 240], 0.9 + n * 0.12)), snow = tex((x, y, n) => sh([240, 244, 250], 0.94 + n * 0.08));
    const door = tex((x, y) => (x === 0 || x === 15 || y === 0 ? [70, 48, 28] : y === 5 || y === 12 ? [60, 62, 70] : x === 12 && y === 9 ? [242, 201, 76] : sh([124, 84, 50], x % 4 === 3 ? 0.8 : 1)));
    glassMat = new T3.MeshLambertMaterial({ color: 0x8fc8e8, emissive: 0xffd27a, emissiveIntensity: 0, transparent: true, opacity: 0.85 });
    lampMat = new T3.MeshLambertMaterial({ color: 0xffe9a0, emissive: 0xffc860, emissiveIntensity: 0.3 });
    const M = { grass: [L(grassSide), L(grassSide), L(grassTop), L(dirt), L(grassSide), L(grassSide)], dirt: L(dirt), stone: L(stone), cobble: L(cobble), plank: L(plank), brick: L(brick), plaster: L(plaster), marble: L(marble), log: L(log), leaf: L(leaf), snow: L(snow), door: L(door), glass: glassMat, lamp: lampMat, water: new T3.MeshLambertMaterial({ color: 0x3f88c8, transparent: true, opacity: 0.75 }), iron: new T3.MeshLambertMaterial({ color: 0x3b3f48 }) };
    M.roof = (hex) => M['roof' + hex] || (M['roof' + hex] = L(shingle, { color: new T3.Color(hex) }));
    M.wool = (hex) => M['wool' + hex] || (M['wool' + hex] = L(wool, { color: new T3.Color(hex) }));
    M.leafc = (hex) => M['leaf' + hex] || (M['leaf' + hex] = L(leaf, { color: new T3.Color(hex) }));
    return M;
  }

  function build() {
    world = G.village; const M = materials(), bins = new Map(), put = (m, x, y, z) => { let a = bins.get(m); if (!a) bins.set(m, (a = [])); a.push(x, y, z); };
    scene = new T3.Scene(); scene.fog = new T3.Fog(0x9fd0f0, 40, 150);
    hemi = new T3.HemisphereLight(0xffffff, 0x6a5a48, 0.6); scene.add(hemi); sun = new T3.DirectionalLight(0xfff2d8, 0.8); sun.position.set(-0.5, 1, -0.6); scene.add(sun);
    const W = world.W, Z0 = -10, Z1 = 16;
    // ground, road, and hills behind
    for (let x = 0; x < W; x++) { const h = gy(x);
      for (let z = Z0; z <= Z1; z++) { const road = z >= 0 && z <= 2; put(road ? M.cobble : M.grass, x, h - 1, z); put(M.dirt, x, h - 2, z); if (!road && z < 4 && hash(x, z, 11) < 0.16) { const c = [0xe85a6a, 0xf2c94c, 0xffffff, 0xb48cff, 0xff8a3c][(hash(x, z, 12) * 5) | 0]; flowers.push([x + hash(x, z, 13) * 0.6 - 0.3, h - 0.5, z + hash(x, z, 14) * 0.6 - 0.3, c]); } }
      for (let z = Z1 + 1; z < Z1 + 22; z++) { const hh = h + Math.round((z - Z1) * (0.7 + OQ.noise2(x / 14, z / 9, 21) * 1.5) + OQ.noise2(x / 5, z / 5, 22) * 2); put(hh > h + 22 ? M.snow : hh > h + 13 ? M.stone : M.grass, x, hh - 1, z); if (hh - 2 > h - 2) put(hh > h + 13 ? M.stone : M.dirt, x, hh - 2, z); }
    }
    const tree = (x, z, col) => { const h = gy(x), th = 3 + ((hash(x, z, 31) * 3) | 0); for (let k = 0; k < th; k++) put(M.log, x, h + k, z); const lm = col ? M.leafc(col) : M.leaf; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 3; dy++) { if (Math.abs(dx) + Math.abs(dz) + dy * 1.5 > 3.4 || (dx === 0 && dz === 0 && dy === 0)) continue; put(lm, x + dx, h + th - 1 + dy, z + dz); } };
    const lamp = (x, z) => { const h = gy(x); for (let k = 0; k < 3; k++) posts.push([x, h + k, z]); put(M.lamp, x, h + 3, z); };
    // halls
    hallBoxes = []; folk = [];
    for (const s of world.slots) {
      const h = s.hall, x0 = s.x, w = s.w, z0 = 5, d = h.kind === 'wide' ? 9 : 8, g0 = gy(x0 + 1), kind = h.kind, roof = M.roof(OQ.ROOF[h.roof || 'red'][0]);
      const wall = kind === 'castle' ? M.stone : kind === 'math' ? M.marble : kind === 'mosque' ? M.plaster : kind === 'dome' ? M.stone : h.wall === 'brick' ? M.brick : h.wall === 'stone' ? M.stone : h.wall === 'wood' ? M.plank : M.plaster;
      const ht = kind === 'castle' ? 8 : kind === 'wide' || kind === 'mosque' || kind === 'math' ? 6 : kind === 'cafe' || kind === 'market' ? 4 : 5, cx = x0 + (w >> 1);
      let top = g0 + ht + 3;
      if (kind === 'fountain') { for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) { const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3; put(edge ? M.stone : M.water, cx + dx, g0, z0 + 4 + dz); } for (let k = 0; k < 4; k++) put(M.stone, cx, g0 + k, z0 + 4); put(M.water, cx, g0 + 4, z0 + 4); top = g0 + 5; hallBoxes.push({ id: h.id, hall: h, min: [cx - 3.5, g0 - 0.5, z0 + 0.5], max: [cx + 3.5, top, z0 + 7.5], open: true }); }
      else if (kind === 'market') { for (let st = 0; st < 3; st++) { const sx = x0 + 1 + st * 5, col = [0xd9503f, 0x2f9a94, 0xe0a83a][st]; for (const [px, pz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) for (let k = 0; k < 3; k++) posts.push([sx + px, g0 + k, z0 + pz]); for (let dx = -1; dx <= 4; dx++) for (let dz = -1; dz <= 4; dz++) put(M.wool((dx + 8) % 2 ? 0xf3ead8 : col), sx + dx, g0 + 3, z0 + dz); for (let dx = 0; dx <= 3; dx++) put(M.plank, sx + dx, g0, z0 + 1); } top = g0 + 4; hallBoxes.push({ id: h.id, hall: h, min: [x0, g0 - 0.5, z0 - 1.5], max: [x0 + w, top, z0 + 5], open: true }); }
      else {
        const bw = kind === 'cafe' ? 6 : w, bx = x0;
        for (let dx = 0; dx < bw; dx++) for (let dz = 0; dz < d; dz++) { const edge = dx === 0 || dx === bw - 1 || dz === 0 || dz === d - 1; put(M.plank, bx + dx, g0 - 1, z0 + dz);
          if (!edge) continue;
          for (let k = 0; k < ht; k++) { const front = dz === 0, isDoor = front && (dx === (bw >> 1) || (kind === 'wide' && dx === (bw >> 1) - 1)) && k < 2, win = k >= 1 && k <= 2 + (kind === 'wide' || kind === 'mosque' ? 1 : 0) && ((front || dz === d - 1) ? dx % 3 === 1 && Math.abs(dx - (bw >> 1)) > 1 : dz % 3 === 1 && kind !== 'castle');
            if (kind === 'math' && front) { if (dx % 2 === 0) put(M.marble, bx + dx, g0 + k, z0 - 1); if (dx !== (bw >> 1)) put(k < 2 || dx % 3 ? M.stone : M.glass, bx + dx, g0 + k, z0); else if (k >= 2) put(M.stone, bx + dx, g0 + k, z0); else put(M.door, bx + dx, g0 + k, z0); continue; }
            const corner = (dx === 0 || dx === bw - 1) && (dz === 0 || dz === d - 1);
            put(isDoor ? M.door : corner ? (wall === M.plaster && kind !== 'mosque' ? M.log : wall) : win ? M.glass : wall, bx + dx, g0 + k, z0 + dz); } }
        if (kind === 'castle') { for (let dx = -1; dx <= bw; dx++) for (let dz = -1; dz <= d; dz++) { const edge = dx === -1 || dx === bw || dz === -1 || dz === d; if (!edge) put(M.stone, bx + dx, g0 + ht, z0 + dz); else if ((dx + dz) % 2 === 0) put(M.stone, bx + dx, g0 + ht + 1, z0 + dz); else put(M.stone, bx + dx, g0 + ht, z0 + dz); } for (const [tx, tz] of [[-1, -1], [bw - 2, -1]]) { for (let k = 0; k < ht + 4; k++) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) if (a !== 1 || c !== 1 || k > ht + 2) put(M.stone, bx + tx + a, g0 + k, z0 + tz + c); if (h.id !== 'vault') for (let k = 0; k < 3; k++) for (let a = k; a < 3 - k; a++) for (let c = k; c < 3 - k; c++) put(roof, bx + tx + a, g0 + ht + 4 + k, z0 + tz + c); } top = g0 + ht + 7; }
        else if (kind === 'dome' || kind === 'mosque') { for (let dx = 0; dx < bw; dx++) for (let dz = 0; dz < d; dz++) put(wall, bx + dx, g0 + ht, z0 + dz); const R = kind === 'dome' ? Math.min(bw, d) / 2 - 0.5 : 3.2, ccx = bx + bw / 2 - 0.5 - (kind === 'mosque' ? 1.5 : 0), ccz = z0 + d / 2 - 0.5; for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = 0; dy <= 4; dy++) { const r = Math.hypot(dx, dz, dy * 1.05); if (r <= R && r > R - 1.3) put(kind === 'dome' && dx === 0 && dz < 0 ? M.iron : roof, Math.round(ccx + dx), g0 + ht + 1 + dy, Math.round(ccz + dz)); } if (kind === 'mosque') { for (let k = 0; k < ht + 6; k++) for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) put(M.plaster, bx + bw - 2 + a, g0 + k, z0 + c); put(roof, bx + bw - 2, g0 + ht + 6, z0); put(roof, bx + bw - 1, g0 + ht + 6, z0 + 1); put(M.lamp, bx + bw - 2, g0 + ht + 7, z0); } top = g0 + ht + 8; }
        else { const half = Math.ceil(d / 2); for (let k = 0; k <= half; k++) for (let dx = -1; dx <= bw; dx++) { if (k < half) { put(roof, bx + dx, g0 + ht + k, z0 - 1 + k); put(roof, bx + dx, g0 + ht + k, z0 + d - k); } if ((dx === 0 || dx === bw - 1) && k > 0) for (let dz = k; dz < d - k; dz++) put(wall, bx + dx, g0 + ht + k - 1, z0 + dz); if (d % 2 === 0 && k === half - 1) for (let dz = k; dz <= d - 1 - k; dz++) put(roof, bx + dx, g0 + ht + k, z0 + dz); } top = g0 + ht + half + 1;
          if (h.tower) { for (let k = 0; k < ht + 5; k++) for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) if (a !== 1 || c !== 1) put(k > ht + 1 && a === 1 && c === 0 ? M.glass : M.stone, bx - 1 + a, g0 + k, z0 - 1 + c); for (let k = 0; k < 3; k++) for (let a = -1 + k; a <= 3 - k; a++) for (let c = -1 + k; c <= 3 - k; c++) put(roof, bx - 1 + a, g0 + ht + 5 + k, z0 - 1 + c); top += 4; }
          if (kind === 'cafe') { for (let dx = 6; dx < w; dx++) for (let dz = 1; dz < 5; dz++) if ((dx + dz) % 3 === 0) { put(M.plank, bx + dx, g0, z0 + dz); } for (let dx = 7; dx < 11; dx++) for (let dz = 0; dz < 4; dz++) put(M.wool((dx + dz) % 2 ? 0xf3ead8 : h.id === 'tea' ? 0x3f9a94 : 0xd9503f), bx + dx, g0 + 3, z0 + dz); for (let k = 0; k < 3; k++) posts.push([bx + 8.5, g0 + k, z0 + 1.5]); } }
        hallBoxes.push({ id: h.id, hall: h, min: [bx - 0.5, g0 - 0.5, z0 - 0.5], max: [bx + bw - 0.5, top, z0 + d - 0.5] });
      }
      if (!h.exhibit) folk.push({ hall: h, x: cx + 1.6, y: g0, z: z0 - 2.2 });
      lamp(x0 - 2, 3); for (let tx = x0 + w + 2; tx < x0 + w + s.gap - 2; tx += 3 + ((hash(tx, 2, 41) * 3) | 0)) tree(tx, 6 + ((hash(tx, 3, 42) * 7) | 0), h.id === 'tea' ? 0xf0a0c0 : h.id === 'artists' || h.id === 'maestro' ? 0xe0782f : null);
      for (let tx = x0; tx < x0 + w + s.gap; tx += 4) if (hash(tx, 9, 43) < 0.5) tree(tx, -4 - ((hash(tx, 5, 44) * 5) | 0));
    }
    for (let x = 3; x < world.slots[0].x - 4; x += 3) tree(x, 4 + ((hash(x, 1, 45) * 10) | 0)); for (let x = world.slots[world.slots.length - 1].x + 22; x < W - 3; x += 3) tree(x, 4 + ((hash(x, 1, 46) * 10) | 0));
    // instanced meshes
    const box = new T3.BoxGeometry(1, 1, 1), dummy = new T3.Object3D();
    for (const [m, a] of bins) { const mesh = new T3.InstancedMesh(box, m, a.length / 3); for (let i = 0; i < a.length; i += 3) { dummy.position.set(a[i], a[i + 1], a[i + 2]); dummy.updateMatrix(); mesh.setMatrixAt(i / 3, dummy.matrix); } scene.add(mesh); }
    const pg = new T3.BoxGeometry(0.25, 1, 0.25), pm = new T3.InstancedMesh(pg, M.iron, posts.length); posts.forEach((p, i) => { dummy.position.set(p[0], p[1], p[2]); dummy.updateMatrix(); pm.setMatrixAt(i, dummy.matrix); }); scene.add(pm);
    const fg = new T3.BoxGeometry(0.22, 0.22, 0.22), fm = new T3.InstancedMesh(fg, new T3.MeshLambertMaterial({ color: 0xffffff }), flowers.length), col = new T3.Color(); flowers.forEach((f, i) => { dummy.position.set(f[0], f[1] + 0.25, f[2]); dummy.updateMatrix(); fm.setMatrixAt(i, dummy.matrix); fm.setColorAt(i, col.setHex(f[3])); }); scene.add(fm);
    const sg = new T3.BoxGeometry(0.06, 0.4, 0.06), sm = new T3.InstancedMesh(sg, new T3.MeshLambertMaterial({ color: 0x3f8f3a }), flowers.length); flowers.forEach((f, i) => { dummy.position.set(f[0], f[1], f[2]); dummy.updateMatrix(); sm.setMatrixAt(i, dummy.matrix); }); scene.add(sm);
    // villagers: plain box figures in their hall's colours, with a name over their heads
    const part = (w, h, d, c, x, y, z, grp) => { const m = new T3.Mesh(new T3.BoxGeometry(w, h, d), new T3.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); grp.add(m); return m; };
    folk.forEach((f, i) => { const g = new T3.Group(), skin = ['#f0c8a0', '#d9a273', '#a8703f', '#7a4a2a'][i % 4], hair = f.hall.hair || ['#2a1c14', '#4a3220', '#1c1c22', '#6a4526'][i % 4];
      part(0.5, 0.7, 0.28, f.hall.shirt || '#6a4a8a', 0, 1.05, 0, g); part(0.22, 0.7, 0.26, '#3a3f5a', -0.13, 0.35, 0, g); part(0.22, 0.7, 0.26, '#3a3f5a', 0.13, 0.35, 0, g); part(0.18, 0.66, 0.24, f.hall.shirt || '#6a4a8a', -0.35, 1.05, 0, g); part(0.18, 0.66, 0.24, f.hall.shirt || '#6a4a8a', 0.35, 1.05, 0, g);
      part(0.5, 0.5, 0.5, skin, 0, 1.66, 0, g); part(0.54, 0.2, 0.54, hair, 0, 1.86, 0, g); part(0.08, 0.1, 0.02, '#1c120c', -0.11, 1.68, -0.26, g); part(0.08, 0.1, 0.02, '#1c120c', 0.11, 1.68, -0.26, g); part(0.03, 0.03, 0.02, '#ffffff', -0.09, 1.71, -0.27, g); part(0.03, 0.03, 0.02, '#ffffff', 0.13, 1.71, -0.27, g);
      const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x2 = c.getContext('2d'); x2.fillStyle = '#3a2a1e'; x2.fillRect(0, 0, 256, 48); x2.fillStyle = '#f4e3b8'; x2.font = '600 22px monospace'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText(f.hall.name.slice(0, 18), 128, 25);
      const sp = new T3.Sprite(new T3.SpriteMaterial({ map: new T3.CanvasTexture(c) })); sp.scale.set(2.6, 0.5, 1); sp.position.set(0, 2.5, 0); g.add(sp);
      g.position.set(f.x, f.y - 0.5, f.z); scene.add(g); f.g = g; });
    // strays
    critters = []; for (let i = 0; i < 16; i++) { const g = new T3.Group(), c = ['#e0782f', '#2a2a30', '#d8d0c0', '#a8703f', '#f3ead8'][i % 5], big = i % 3 === 1; part(big ? 0.7 : 0.5, 0.3, 0.25, c, 0, 0.35, 0, g); part(0.26, 0.26, 0.26, c, big ? 0.45 : 0.34, 0.5, 0, g); for (const lx of [-0.2, 0.2]) for (const lz of [-0.08, 0.08]) part(0.08, 0.22, 0.08, c, lx, 0.11, lz, g); part(0.3, 0.06, 0.06, c, -0.4, 0.5, 0, g); const x = 30 + hash(i, 1, 60) * (W - 60); g.position.set(x, gy(x) - 0.5, -3 + hash(i, 2, 60) * 6); scene.add(g); critters.push({ g, dir: i % 2 ? 1 : -1, t: hash(i, 3, 60) * 200 }); }
    posts.length = 0; flowers.length = 0;
  }
  const posts = [], flowers = [];

  function frame() {
    raf = requestAnimationFrame(frame); if (!B.active) return;
    const paused = G.paused, sp = 0.11, f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), st = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), turn = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0);
    if (!paused && !(document.activeElement && document.activeElement.matches && document.activeElement.matches('input,textarea,select'))) {
      yaw -= turn * 0.035; const sx = Math.sin(yaw), cz = Math.cos(yaw); let nx = pos.x + (-sx * f + cz * st) * sp, nz = pos.z + (-cz * f - sx * st) * sp;
      nx = Math.max(2, Math.min(world.W - 3, nx)); nz = Math.max(-9, Math.min(15, nz));
      for (const b of hallBoxes) { if (b.open) continue; if (nx > b.min[0] - 0.3 && nx < b.max[0] + 0.3 && nz > b.min[2] - 0.3 && nz < b.max[2] + 0.3 && pos.y < b.max[1]) { if (!(pos.x > b.min[0] - 0.3 && pos.x < b.max[0] + 0.3)) nx = pos.x; else nz = pos.z; } }
      pos.x = nx; pos.z = nz; const ground = gy(pos.x) - 0.5; vy -= 0.012; pos.y += vy; if (pos.y <= ground) { pos.y = ground; vy = 0; onGround = true; } else onGround = false; if (keys[' '] && onGround) { vy = 0.2; onGround = false; }
    }
    camera.position.set(pos.x, pos.y + 1.7, pos.z); camera.rotation.set(pitch, yaw, 0, 'YXZ');
    // sky and light follow the village clock
    const n = G.nightNow ? G.nightNow() : G.night || 0, t0 = B._tmp || (B._tmp = { ray: new T3.Ray(), hit: new T3.Vector3(), day: new T3.Color(0x8fc8f0), night: new T3.Color(0x0a0f24), sky: new T3.Color() }), c = t0.sky.copy(t0.day).lerp(t0.night, n); scene.background = c; scene.fog.color = c; hemi.intensity = 0.62 - n * 0.36; sun.intensity = 0.7 - n * 0.62; glassMat.emissiveIntensity = n * 0.9; lampMat.emissiveIntensity = 0.2 + n * 1.2;
    for (const p of folk) { const live = G.liveHalls.has(p.hall.id); p.g.rotation.y = Math.atan2(pos.x - p.g.position.x, pos.z - p.g.position.z) + Math.PI; p.g.position.y = p.y - 0.5 + (live ? Math.abs(Math.sin(performance.now() / 120)) * 0.15 : 0); }
    for (const a of critters) { if (--a.t < 0) { a.t = 100 + Math.random() * 250; a.dir = [-1, 0, 1][(Math.random() * 3) | 0]; } a.g.position.x = Math.max(10, Math.min(world.W - 10, a.g.position.x + a.dir * 0.02)); a.g.position.y = gy(a.g.position.x) - 0.5; if (a.dir) a.g.rotation.y = a.dir > 0 ? 0 : Math.PI; }
    // what the crosshair is on
    // scratch objects are made once and reused: nothing is allocated per frame
    const tmp = B._tmp || (B._tmp = { ray: new T3.Ray(), hit: new T3.Vector3(), day: new T3.Color(0x8fc8f0), night: new T3.Color(0x0a0f24), sky: new T3.Color() });
    const ray = tmp.ray, hit = tmp.hit; ray.origin.copy(camera.position); ray.direction.set(0, 0, -1).applyEuler(camera.rotation); let best = null, bd = 16;
    for (const b of hallBoxes) { const bb = b.box || (b.box = new T3.Box3(new T3.Vector3(...b.min), new T3.Vector3(...b.max))); if (ray.intersectBox(bb, hit)) { const d = hit.distanceTo(camera.position); if (d < bd) { bd = d; best = { kind: 'mine', id: b.id, label: 'Open ' + b.hall.name }; } } }
    for (const p of folk) { const bb = p.box || (p.box = new T3.Box3(new T3.Vector3(p.x - 0.5, p.y - 0.5, p.z - 0.5), new T3.Vector3(p.x + 0.5, p.y + 1.6, p.z + 0.5))); if (ray.intersectBox(bb, hit)) { const d = hit.distanceTo(camera.position); if (d < bd && d < 9) { bd = d; best = { kind: 'talk', id: p.hall.id, label: 'Talk to ' + OQ.keeperName(p.hall) }; } } }
    if ((best && best.id + best.kind) !== (looking && looking.id + looking.kind)) { looking = best; G.onNear && G.onNear(paused ? null : best); }
    renderer.render(scene, camera);
  }
  function resize() { if (!renderer) return; const w = cv.parentElement.clientWidth, h = cv.parentElement.clientHeight; renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  B.nearHall = () => { let best = null, bd = 14; for (const b of hallBoxes) { const d = Math.max(b.min[0] - pos.x, 0, pos.x - b.max[0]) + Math.max(0, b.min[2] - pos.z); if (d < bd) { bd = d; best = b.id; } } return best; };
  B.npcPos = (id) => { const p = folk.find((f) => f.hall.id === id); if (!p || !camera) return null; const v = new T3.Vector3(p.x, p.y + 2.2, p.z).project(camera); if (v.z > 1) return null; return { x: (v.x * 0.5 + 0.5) * cv.clientWidth, y: (-v.y * 0.5 + 0.5) * cv.clientHeight }; };
  B.use = () => { if (looking) G.onUse && G.onUse(looking); };
  B.enter = async function () {
    await loadThree(); T3 = window.THREE; cv = document.getElementById('view3d');
    if (!renderer) { renderer = new T3.WebGLRenderer({ canvas: cv, antialias: false }); camera = new T3.PerspectiveCamera(72, 1, 0.1, 220); addEventListener('resize', resize);
      addEventListener('keydown', (e) => { if (!B.active || (e.target.matches && e.target.matches('input,textarea,select'))) return; const k = e.key.toLowerCase(); if ((k === 'enter' || k === ' ') && e.target.closest?.('button,a[href],summary,[role=button]')) return; if (OQ.music.on && k.length === 1 && k !== ' ') return; keys[k] = true; if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); if ((k === 'e' || k === 'enter') && !G.paused) B.use(); });
      addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
      let drag = null, moved = 0; cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; moved = 0; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); yaw -= dx * 0.005; pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * 0.005)); drag = { x: e.clientX, y: e.clientY }; });
      cv.addEventListener('pointerup', () => { if (drag && moved < 8 && !G.paused) B.use(); drag = null; });
      for (const b of document.querySelectorAll('#pad button[data-k]')) { const k = { left: 'arrowleft', right: 'arrowright', up: 'w', down: 's' }[b.dataset.k]; b.addEventListener('pointerdown', () => { if (B.active) keys[k] = true; }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { keys[k] = false; }); }
    }
    dispose(); build();
    const st = G.state(), tx = Math.max(4, Math.min(world.W - 4, st.px / 8)); pos.x = tx; pos.z = -4; pos.y = gy(tx) - 0.5; yaw = Math.PI; pitch = -0.05;
    B.active = true; document.body.classList.add('blocks'); resize(); cancelAnimationFrame(raf); frame();
  };
  function dispose() { if (!scene) return; const seen = new Set(); scene.traverse((o) => { if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } for (const m of [].concat(o.material || [])) { if (seen.has(m)) continue; seen.add(m); if (m.map) m.map.dispose(); m.dispose(); } }); if (renderer) renderer.renderLists.dispose(); scene = null; }
  B.leave = function () { B.active = false; dispose(); cancelAnimationFrame(raf); document.body.classList.remove('blocks'); looking = null; G.onNear && G.onNear(null); if (world) G.travelX && G.travelX(pos.x * 8); };
})();
