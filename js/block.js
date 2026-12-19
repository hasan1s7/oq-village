// OQ Village block world: the same road and halls as a walkable 3D world of cubes.
// Built from the village layout at the moment you switch. Textures are generated here.
(function () {
  const OQ = window.OQ, G = OQ.game, B = (OQ.block = { active: false });
  const CHUNK = 24, SMALL_VIEW = 700;
  let scenery = [], atmosphere, poolMat, contactMat, lastFrame = 0, frameSamples = [], quality = 1;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const THREE_URL = new URL('vendor-three-r128.js', document.currentScript.src).href;
  let T3, renderer, scene, camera, cv, raf = 0, world, hallBoxes = [], folk = [], critters = [], yaw = 0, pitch = -0.05, vy = 0, onGround = false, sun, hemi, glassMat, lampMat, looking = null;
  const pos = { x: 0, y: 0, z: 1 }, keys = {}, H0 = 44;
  const hash = OQ.hash, gy = (x) => H0 - world.surf[Math.max(0, Math.min(world.W - 1, Math.round(x)))];

  function loadThree() { return new Promise((res, rej) => { if (window.THREE) return res(); const s = document.createElement('script'); s.src = THREE_URL; s.onload = res; s.onerror = () => rej(new Error('The 3D library could not be loaded.')); document.head.append(s); }); }
  function tex(fn) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), img = g.createImageData(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const col = fn(x >> 1, y >> 1, hash(x, y, 5)), i = (y * 32 + x) * 4;
      img.data[i] = col[0]; img.data[i+1] = col[1]; img.data[i+2] = col[2]; img.data[i+3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new T3.CanvasTexture(c); t.magFilter = T3.NearestFilter; t.minFilter = T3.NearestMipmapLinearFilter;
    return t;
  }
  const sh = (c, f) => c.map((v) => v * f);
  function materials() {
    const L = (t, o) => new T3.MeshLambertMaterial(Object.assign({ map: t }, o || {}));
    const grassTop = tex((x, y, n) => {
      const weave = OQ.noise2(x / 5, y / 5, 18), fleck = (x * 7 + y * 11) % 37 === 0;
      return sh(fleck ? [126, 147, 74] : [103, 148, 74], 0.79 + weave * .25 + n * .15);
    }), dirt = tex((x, y, n) => sh([124, 84, 56], 0.8 + n * 0.32)), grassSide = tex((x, y, n) => (y < 3 + (hash(x, 1, 2) * 3 | 0) ? sh([103, 148, 74], 0.8 + n * 0.3) : sh([124, 84, 56], 0.8 + n * 0.32)));
    const stone = tex((x, y, n) => sh([122, 126, 136], 0.8 + n * 0.3 - ((x * 3 + y * 5) % 11 === 0 ? 0.2 : 0))), cobble = tex((x, y, n) => ((x % 5 === 4) || ((y + (x > 8 ? 2 : 0)) % 4 === 3) ? [78, 76, 74] : sh([158, 152, 142], 0.8 + hash(x / 5 | 0, y / 4 | 0, 3) * 0.35)));
    const plank = tex((x, y, n) => (y % 4 === 3 ? [96, 66, 38] : sh([170, 122, 72], 0.85 + hash(0, y / 4 | 0, 4) * 0.2 + n * 0.08))), brick = tex((x, y, n) => (y % 4 === 3 || (x + (y / 4 | 0) % 2 * 4) % 8 === 7 ? [96, 60, 48] : sh([168, 100, 74], 0.82 + hash((x + (y / 4 | 0) % 2 * 4) / 8 | 0, y / 4 | 0, 6) * 0.3)));
    const plaster = tex((x, y, n) => sh([232, 214, 170], 0.92 + n * 0.1)), marble = tex((x, y, n) => sh([220, 216, 232], 0.9 + n * 0.12)), log = tex((x, y, n) => sh([110, 76, 48], x % 4 === 0 ? 0.7 : 0.85 + n * 0.2)), leaf = tex((x, y, n) => (n < 0.12 ? [30, 80, 40] : sh([70, 150, 62], 0.75 + n * 0.4)));
    const shingle = tex((x, y, n) => (y % 4 === 3 ? [150, 150, 150] : sh([235, 235, 235], 0.85 + hash((x + (y / 4 | 0) % 2 * 3) / 6 | 0, y / 4 | 0, 7) * 0.2))), wool = tex((x, y, n) => sh([240, 240, 240], 0.9 + n * 0.12)), snow = tex((x, y, n) => sh([240, 244, 250], 0.94 + n * 0.08));
    const door = tex((x, y) => (x === 0 || x === 15 || y === 0 ? [70, 48, 28] : y === 5 || y === 12 ? [60, 62, 70] : x === 12 && y === 9 ? [242, 201, 76] : sh([124, 84, 50], x % 4 === 3 ? 0.8 : 1)));
    glassMat = new T3.MeshLambertMaterial({ color: 0x88a89c, emissive: 0xf1bf76, emissiveIntensity: 0 });
    lampMat = new T3.MeshLambertMaterial({ color: 0xffe9a0, emissive: 0xffc860, emissiveIntensity: 0.3 });
    const M = { grass: [L(grassSide), L(grassSide), L(grassTop), L(dirt), L(grassSide), L(grassSide)], dirt: L(dirt), stone: L(stone), cobble: L(cobble), plank: L(plank), brick: L(brick), plaster: L(plaster), marble: L(marble), log: L(log), leaf: L(leaf), snow: L(snow), door: L(door), glass: glassMat, lamp: lampMat, water: new T3.MeshLambertMaterial({ color: 0x477e88, emissive: 0x183839, emissiveIntensity: .15 }), iron: new T3.MeshLambertMaterial({ color: 0x3b3f48 }) };
    M.roof = (hex) => M['roof' + hex] || (M['roof' + hex] = L(shingle, { color: new T3.Color(hex) }));
    M.wool = (hex) => M['wool' + hex] || (M['wool' + hex] = L(wool, { color: new T3.Color(hex) }));
    M.leafc = (hex) => M['leaf' + hex] || (M['leaf' + hex] = L(leaf, { color: new T3.Color(hex) }));
    return M;
  }

  function skyDome() {
    const mat = new T3.ShaderMaterial({
      side: T3.BackSide, depthWrite: false, uniforms: { night: { value: 0 }, dusk: { value: 0 } },
      vertexShader: 'varying vec3 dir; void main(){ dir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `
        uniform float night, dusk; varying vec3 dir;
        float rand(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
        void main(){
          vec3 d=normalize(dir); float y=max(d.y,0.); float horizon=exp(-8.*y);
          vec3 day=mix(vec3(.36,.59,.69),vec3(.77,.80,.69),horizon);
          day=mix(day,mix(vec3(.33,.39,.52),vec3(.87,.61,.42),horizon),dusk);
          vec3 dark=mix(vec3(.055,.088,.15),vec3(.18,.26,.34),horizon);
          vec3 c=mix(day,dark,night);
          vec2 st=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)))*vec2(94.,125.);
          float stars=step(.984,rand(floor(st)))*(1.-smoothstep(.05,.25,length(fract(st)-.5)))*night*smoothstep(.04,.24,y);
          float sunDot=max(0.,dot(d,normalize(vec3(-.65,.34,.65))));
          c+=vec3(.29,.19,.09)*pow(sunDot,18.)*(1.-night);
          c+=vec3(.98,.77,.40)*smoothstep(.9985,.9996,sunDot)*(1.-night);
          float moonDot=max(0.,dot(d,normalize(vec3(.48,.45,.75))));
          c+=vec3(.34,.40,.44)*pow(moonDot,34.)*night;
          c+=vec3(.65,.67,.61)*smoothstep(.9987,.9994,moonDot)*night+vec3(stars*.8);
          gl_FragColor=vec4(c,1.);
        }`,
    });
    const dome = new T3.Mesh(new T3.SphereGeometry(180, 24, 16), mat);
    dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome); return dome;
  }
  function softDisc(color, alpha) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(16,16,2,16,16,16);
    g.addColorStop(0, 'rgba(' + color + ',' + alpha + ')'); g.addColorStop(0.55, 'rgba(' + color + ',' + (alpha * .51) + ')');
    g.addColorStop(1, 'rgba(' + color + ',0)'); ctx.fillStyle = g; ctx.fillRect(0,0,32,32);
    return new T3.MeshBasicMaterial({ map: new T3.CanvasTexture(cv), transparent: true, depthWrite: false });
  }
  function build() {
    world = G.village;
    const M = materials(), bins = new Map();
    scenery = [];
    function put(m, x, y, z, kind = 'box', sx = 1, sy = 1, sz = 1, shade = undefined) {
      const chunk = Math.floor(x / CHUNK); let cell = bins.get(chunk);
      if (!cell) bins.set(chunk, (cell = new Map()));
      let shapes = cell.get(kind);
      if (!shapes) cell.set(kind, (shapes = new Map()));
      let a = shapes.get(m);
      if (!a) shapes.set(m, (a = []));
      a.push(x, y, z, sx, sy, sz, shade);
    }
    scene = new T3.Scene(); scene.fog = new T3.Fog(0xb8c5b6, 27, 88);
    hemi = new T3.HemisphereLight(0xf1e4c9, 0x75715e, 0.64); scene.add(hemi);
    sun = new T3.DirectionalLight(0xffe5b6, 0.88); sun.position.set(-0.72, 0.85, -0.55); scene.add(sun);
    const fill = new T3.DirectionalLight(0xbcc9b6, .18); fill.position.set(.88,.52,.5); scene.add(fill);
    atmosphere = skyDome(); contactMat = softDisc('31,32,23', .48); poolMat = softDisc('250,195,103', .42);
    const shadow = (x,y,z,w,d) => put(contactMat,x,y+.012,z,'flat',w,1,d);
    const detail = new T3.MeshLambertMaterial({color:0xffffff});
    const trim = (x,y,z,sx,sy,sz,color) => put(detail,x,y,z,'box',sx,sy,sz,color);
    const W = world.W, Z0 = -10, Z1 = 16;
    // Terrain surface tiles replace hidden soil boxes. Only exposed cliffs get vertical geometry.
    const ZFAR = 40, ponds = new Set();
    for (const p of world.ponds) for (let x = p.x / 8; x < (p.x + p.w) / 8; x++) ponds.add(x);
    const alt = (x,z) => { const h = gy(x); return z <= Z1 ? h : h + Math.round((z-Z1) * (.44 + OQ.noise2(x/16,z/11,21)*.98)+OQ.noise2(x/5,z/5,22)*2); };
    const frost = [0x96968b, 0xb3b4a2, 0xb7b7a5, 0xa7ad9c];
    for (let x = 0; x < W; x++) {
      for (let z = Z0; z <= ZFAR; z++) {
        const h = alt(x,z), ridge = h-gy(x), road = z >= 0 && z <= 2, shore = z >= 6 && z <= 10 && ponds.has(x);
        const material = shore ? M.water : road ? M.cobble : ridge > 20 ? M.snow : ridge > 11 ? M.stone : M.grass[2];
        const tint = ridge > 20 ? frost[Math.floor(hash(x,z,67)*frost.length)] : hash(x,z,68) < .14 ? 0xdad0ae : undefined;
        put(material,x,h-.5,z,'flat',1,1,1,tint);
        const low = Math.min(alt(x-1,z),alt(x+1,z),alt(x,z-1),alt(x,z+1));
        if (h > low) put(ridge > 11 ? M.stone : M.dirt,x,(h+low)*.5-.51,z,'box',1,h-low-.02,1);
        if (shore && hash(x,z,64) < .42) trim(x+.12,h-.487,z-.14,.23+hash(x,z,65)*.37,.024,.045,0x90b5af);
        if (!shore && !road && z < 6 && hash(x,z,11) < .14) flowers.push([x+hash(x,z,13)*.6-.3,h-.5,z+hash(x,z,14)*.6-.3,[0xa46c6b,0xd7b859,0xdddbc1,0x9a88ad,0xbd8757][(hash(x,z,12)*5)|0]]);
        if (!road && !shore && z >= 2 && z <= 5 && hash(x,z,71) < .065) trim(x+.19,h-.45,z,.48,.1,.27,0x868178);
      }
    }
    const tree = (x, z, col) => { const h = gy(x), th = 3 + ((hash(x, z, 31) * 3) | 0); for (let k = 0; k < th; k++) put(M.log, x, h + k, z); shadow(x+.54,h-.5,z+.13,4.6,3.5); const lm = col ? M.leafc(col) : M.leaf; for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 0; dy < 3; dy++) { if (Math.abs(dx) + Math.abs(dz) + dy * 1.5 > 3.4 || (dx === 0 && dz === 0 && dy === 0)) continue; put(lm, x + dx, h + th - 1 + dy, z + dz); } };
    const lamp = (x, z) => {
      const h = gy(x); for (let k = 0; k < 3; k++) posts.push([x, h + k, z]);
      put(M.lamp, x, h + 2.9, z, 'box', .49, .61, .49);
      trim(x,h+3.25,z,.71,.12,.68,0x4a4437); trim(x,h+3.4,z,.39,.15,.37,0x554b3c);
      for(const i of [-1,1]) for(const j of [-1,1]) trim(x+i*.25,h+2.9,z+j*.25,.052,.62,.052,0x514635);
      put(poolMat,x,h-.478,z,'flat',4.1,1,4.1);
    };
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
      // Carved finish at close range, low-poly silhouette at a distance.
      if (kind !== 'market' && kind !== 'fountain') {
        const bw=kind==='cafe'?6:w, mid=x0+(bw>>1), timber=kind==='castle'||kind==='math'||kind==='dome'?0xaaa899:0x59483a;
        trim(x0+(bw-1)/2,g0-.28,z0-.52,bw+.16,.34,.18,timber);
        trim(x0+(bw-1)/2,g0+ht-.55,z0-.57,bw+.38,.25,.22,timber);
        if (h.wall==='timber' || h.wall==='wood') {
          for (let dx=1;dx<bw-1;dx+=4) if (Math.abs(x0+dx-mid)>1) trim(x0+dx,g0+ht*.48,z0-.54,.18,ht-.35,.17,timber);
          trim(x0+(bw-1)/2,g0+ht-.95,z0-.56,bw+.12,.15,.18,0x7b6247);
        }
        for (let dx=1;dx<bw-1;dx+=3) {
          if (Math.abs(x0+dx-mid)<=1 || kind==='math'||kind==='castle') continue;
          const wx=x0+dx;
          trim(wx,g0+.51,z0-.55,1.16,.13,.25,timber);
          trim(wx,g0+1.53,z0-.51,.075,1.75,.13,0x6d513a);
          trim(wx,g0+1.55,z0-.54,1.09,.078,.15,0x7c6046);
          if (hash(dx,bw,h.seed)>.52) {
            trim(wx,g0+.07,z0-.69,1.08,.32,.49,0x7f5738);
            for (let i=-2;i<=2;i++) trim(wx+i*.17,g0+.3+hash(dx,i,h.seed)*.18,z0-.77,.14,.34,.15,i%2?0xb27a75:0x738651);
          }
        }
        for (const k of [-1,1]) trim(mid+k*.57,g0+.55,z0-.60,.16,2.24,.19,timber);
        trim(mid,g0+1.81,z0-.63,1.55,.17,.25,timber);
        trim(mid,g0-.32,z0-.91,1.88,.25,.8,0x9b9787);
        if (kind==='house' || kind==='cafe'||kind==='wide') {
          const cx0=x0+bw-3, y=g0+ht+2.65;
          trim(cx0,y,z0+d-3,.94,2.14,.83,0x997b61);
          trim(cx0,y+1.09,z0+d-3,1.12,.15,1.0,0x6e6058);
        }
      }
      shadow(cx,g0-.5,z0-.25,Math.max(7,w*.93),5.4);
      if (!h.exhibit) folk.push({ hall: h, x: cx + 1.6, y: g0, z: z0 - 2.2 });
      lamp(x0 - 2, 3); for (let tx = x0 + w + 2; tx < x0 + w + s.gap - 2; tx += 3 + ((hash(tx, 2, 41) * 3) | 0)) tree(tx, 6 + ((hash(tx, 3, 42) * 7) | 0), h.id === 'tea' ? 0xf0a0c0 : h.id === 'artists' || h.id === 'maestro' ? 0xe0782f : null);
      for (let tx = x0; tx < x0 + w + s.gap; tx += 4) if (hash(tx, 9, 43) < 0.5) tree(tx, -4 - ((hash(tx, 5, 44) * 5) | 0));
    }
    for (let x = 3; x < world.slots[0].x - 4; x += 3) tree(x, 4 + ((hash(x, 1, 45) * 10) | 0)); for (let x = world.slots[world.slots.length - 1].x + 22; x < W - 3; x += 3) tree(x, 4 + ((hash(x, 1, 46) * 10) | 0));
    // Section bins share geometries and materials; distant sections are not submitted to WebGL.
    for (const [x,y,z] of posts) trim(x,y,z,.24,1,.24,0x524939);
    for (const [x,y,z,c] of flowers) {
      trim(x,y+.12,z,.057,.36,.061,0x526e44);
      trim(x,y+.31,z,.21,.13,.22,c);
      trim(x,y+.39,z,.075,.061,.075,0xe0bd76);
    }
    const box = new T3.BoxGeometry(1, 1, 1);
    const flat = new T3.PlaneGeometry(1, 1); flat.rotateX(-Math.PI/2);
    const dummy = new T3.Object3D(), col = new T3.Color();
    for (const [idx,cell] of bins) {
      const group = new T3.Group();
      for (const [kind,shapes] of cell) for (const [m,a] of shapes) {
        const mesh = new T3.InstancedMesh(kind==='flat'?flat:box,m,a.length/7);
        const bounds=mesh.userData.worldBounds=new T3.Box3();
        for (let i=0;i<a.length;i+=7) {
          // Geometry is shared, so use this batch's own instance bounds, not the base unit cube.
          const hx=a[i+3]/2, hy=kind==='flat'?.015:a[i+4]/2, hz=a[i+5]/2;
          const x=a[i], y=a[i+1], z=a[i+2];
          bounds.min.x=Math.min(bounds.min.x,x-hx); bounds.max.x=Math.max(bounds.max.x,x+hx);
          bounds.min.y=Math.min(bounds.min.y,y-hy); bounds.max.y=Math.max(bounds.max.y,y+hy);
          bounds.min.z=Math.min(bounds.min.z,z-hz); bounds.max.z=Math.max(bounds.max.z,z+hz);
          dummy.position.set(a[i],a[i+1],a[i+2]); dummy.scale.set(a[i+3],a[i+4],a[i+5]);
          dummy.updateMatrix(); mesh.setMatrixAt(i/7,dummy.matrix);
          // Older Three.js reuses shader programs per material; keep instanceColor present on every batch.
          mesh.setColorAt(i/7,col.setHex(a[i+6]??0xffffff));
        }
        group.add(mesh);
      }
      scenery.push({group,lo:idx*CHUNK,hi:(idx+1)*CHUNK}); scene.add(group);
    }
    // villagers: plain box figures in their hall's colours, with a name over their heads
    const colors = new Map();
    const part = (w, h, d, c, x, y, z, grp) => {
      let mat=colors.get(c); if(!mat) colors.set(c,mat=new T3.MeshLambertMaterial({color:c}));
      const m=new T3.Mesh(box,mat); m.scale.set(w,h,d); m.position.set(x,y,z); grp.add(m); return m;
    };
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
    if (!B.active) return;
    const ts=performance.now(), elapsed=lastFrame?ts-lastFrame:16.667;
    lastFrame=ts;
    if (elapsed>=8 && elapsed<400) { frameSamples.push(elapsed); if(frameSamples.length>90) frameSamples.shift(); }
    const delta=Math.max(.5,Math.min(elapsed/16.667,2.5));
    const paused = G.paused, sp = 0.11 * delta, f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), st = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), turn = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0);
    if (!paused && !(document.activeElement && document.activeElement.matches && document.activeElement.matches('input,textarea,select'))) {
      yaw -= turn * 0.035 * delta; const sx = Math.sin(yaw), cz = Math.cos(yaw); let nx = pos.x + (-sx * f + cz * st) * sp, nz = pos.z + (-cz * f - sx * st) * sp;
      nx = Math.max(2, Math.min(world.W - 3, nx)); nz = Math.max(-9, Math.min(15, nz));
      for (const b of hallBoxes) { if (b.open) continue; if (nx > b.min[0] - 0.3 && nx < b.max[0] + 0.3 && nz > b.min[2] - 0.3 && nz < b.max[2] + 0.3 && pos.y < b.max[1]) { if (!(pos.x > b.min[0] - 0.3 && pos.x < b.max[0] + 0.3)) nx = pos.x; else nz = pos.z; } }
      pos.x = nx; pos.z = nz; const ground = gy(pos.x) - 0.5; vy -= 0.012 * delta; pos.y += vy * delta; if (pos.y <= ground) { pos.y = ground; vy = 0; onGround = true; } else onGround = false; if (keys[' '] && onGround) { vy = 0.2; onGround = false; }
    }
    camera.position.set(pos.x, pos.y + 1.7, pos.z); camera.rotation.set(pitch, yaw, 0, 'YXZ');
    // sky and light follow the village clock
    const n = G.nightNow ? G.nightNow() : G.night || 0, dusk=G.timeMode==='dusk'?0.74:Math.min(1,n*4)*(1-n);
    const tmp=B._tmp || (B._tmp={ray:new T3.Ray(),hit:new T3.Vector3(),day:new T3.Color(0xc4c9b2),night:new T3.Color(0x303f55),fog:new T3.Color(),dusk:new T3.Color(0xdca47f),frustum:new T3.Frustum(),clip:new T3.Matrix4()});
    scene.fog.color=tmp.fog.copy(tmp.day).lerp(tmp.dusk,dusk).lerp(tmp.night,n);
    atmosphere.position.copy(camera.position); atmosphere.material.uniforms.night.value=n; atmosphere.material.uniforms.dusk.value=dusk;
    hemi.intensity=.64-.24*n; sun.intensity=.91-.81*n; glassMat.emissiveIntensity=.07+n*.69;
    lampMat.emissiveIntensity=.25+n*.85; poolMat.opacity=.09+n*.76;
    const reach=cv.clientWidth<SMALL_VIEW?69:85; scene.fog.far=reach-2;
    camera.updateMatrixWorld();
    tmp.frustum.setFromProjectionMatrix(tmp.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const o of scenery) {
      o.group.visible=o.hi>pos.x-reach && o.lo<pos.x+reach;
      if(o.group.visible) for(const batch of o.group.children) batch.visible=tmp.frustum.intersectsBox(batch.userData.worldBounds);
    }
    if(frameSamples.length===90 && renderer.info.render.frame%30===0 && cv.clientWidth>=SMALL_VIEW && quality>0.8 && frameSamples.filter(x=>x>29).length>=65) { quality=.8;resize(); }
    for (const p of folk) {
      p.g.visible=Math.abs(p.x-pos.x)<44;
      if(!p.g.visible)continue;
      const live = G.liveHalls.has(p.hall.id);
      p.g.rotation.y = Math.atan2(pos.x - p.g.position.x, pos.z - p.g.position.z) + Math.PI;
      p.g.position.y = p.y - .5 + (live && !reducedMotion ? Math.abs(Math.sin(ts / 120)) * .15 : 0);
    }
    for (const a of critters) {
      a.g.visible=Math.abs(a.g.position.x-pos.x)<38;
      if (!a.g.visible || reducedMotion) continue;
      if ((a.t-=delta)<0) { a.t=100+Math.random()*250; a.dir=[-1,0,1][(Math.random()*3)|0]; }
      a.g.position.x=Math.max(10,Math.min(world.W-10,a.g.position.x+a.dir*.02*delta));
      a.g.position.y=gy(a.g.position.x)-.5; if(a.dir)a.g.rotation.y=a.dir>0?0:Math.PI;
    }
    // what the crosshair is on
    // scratch objects are made once and reused: nothing is allocated per frame
    const ray = tmp.ray, hit = tmp.hit; ray.origin.copy(camera.position); ray.direction.set(0, 0, -1).applyEuler(camera.rotation); let best = null, bd = 16;
    for (const b of hallBoxes) { const bb = b.box || (b.box = new T3.Box3(new T3.Vector3(...b.min), new T3.Vector3(...b.max))); if (ray.intersectBox(bb, hit)) { const d = hit.distanceTo(camera.position); if (d < bd) { bd = d; best = { kind: 'mine', id: b.id, label: 'Open ' + b.hall.name }; } } }
    for (const p of folk) { const bb = p.box || (p.box = new T3.Box3(new T3.Vector3(p.x - 0.5, p.y - 0.5, p.z - 0.5), new T3.Vector3(p.x + 0.5, p.y + 1.6, p.z + 0.5))); if (ray.intersectBox(bb, hit)) { const d = hit.distanceTo(camera.position); if (d < bd && d < 9) { bd = d; best = { kind: 'talk', id: p.hall.id, label: 'Talk to ' + OQ.keeperName(p.hall) }; } } }
    if ((best && best.id + best.kind) !== (looking && looking.id + looking.kind)) { looking = best; G.onNear && G.onNear(paused ? null : best); }
    renderer.render(scene, camera);
    raf=requestAnimationFrame(frame);
  }
  function resize() { if (!renderer) return; const w = Math.max(1,cv.parentElement.clientWidth), h = Math.max(1,cv.parentElement.clientHeight); renderer.setPixelRatio(Math.min(Math.sqrt(1.28e6/(w*h)),Math.max(.72,Math.min(w<SMALL_VIEW?1:1.35,(devicePixelRatio||1)*quality)))); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  B.nearHall = () => { let best = null, bd = 14; for (const b of hallBoxes) { const d = Math.max(b.min[0] - pos.x, 0, pos.x - b.max[0]) + Math.max(0, b.min[2] - pos.z); if (d < bd) { bd = d; best = b.id; } } return best; };
  B.npcPos = (id) => { const p = folk.find((f) => f.hall.id === id); if (!p || !camera) return null; const v = new T3.Vector3(p.x, p.y + 2.2, p.z).project(camera); if (v.z > 1) return null; return { x: (v.x * 0.5 + 0.5) * cv.clientWidth, y: (-v.y * 0.5 + 0.5) * cv.clientHeight }; };
  B.use = () => { if (looking && !G.paused) G.onUse && G.onUse(looking); };
  // Read-only performance receipt; no network/runtime persistence.
  B.renderStats = () => renderer && B.active ? {
    ...renderer.info.render, ...renderer.info.memory, dpr:renderer.getPixelRatio(),
    visibleSections:scenery.filter(s=>s.group.visible).length, sections:scenery.length,
    frameMs:frameSamples.length?frameSamples.reduce((s,x)=>s+x,0)/frameSamples.length:null,
  } : null;
  B.enter = async function () {
    await loadThree(); T3 = window.THREE; cv = document.getElementById('view3d');
    if (!renderer) { renderer = new T3.WebGLRenderer({ canvas: cv, antialias: false }); camera = new T3.PerspectiveCamera(72, 1, 0.1, 200); addEventListener('resize', resize);
      addEventListener('keydown', (e) => { if (!B.active || (e.target.matches && e.target.matches('input,textarea,select'))) return; const k = e.key.toLowerCase(); if ((k === 'enter' || k === ' ') && e.target.closest?.('button,a[href],summary,[role=button]')) return; if (OQ.music.on && k.length === 1 && k !== ' ') return; keys[k] = true; if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); if ((k === 'e' || k === 'enter') && !G.paused) B.use(); });
      addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
      let drag = null, moved = 0; cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; moved = 0; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); yaw -= dx * 0.005; pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * 0.005)); drag = { x: e.clientX, y: e.clientY }; });
      cv.addEventListener('pointercancel', () => { drag=null; });
      cv.addEventListener('pointerup', () => { if (drag && moved < 8 && !G.paused) B.use(); drag = null; });
      for (const b of document.querySelectorAll('#pad button[data-k]')) { const k = { left: 'arrowleft', right: 'arrowright', up: 'w', down: 's' }[b.dataset.k]; b.addEventListener('pointerdown', () => { if (B.active) keys[k] = true; }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { keys[k] = false; }); }
    }
    dispose(); build(); lastFrame=0; frameSamples=[]; quality=1;
    const st = G.state(), tx = Math.max(4, Math.min(world.W - 4, st.px / 8)); pos.x = tx; pos.z = -4; pos.y = gy(tx) - 0.5; yaw = Math.PI; pitch = -0.05;
    B.active = true; document.body.classList.add('blocks');
    try { resize(); cancelAnimationFrame(raf); frame(); } catch (e) { B.leave(); throw e; }
  };
  function dispose() { if (!scene) return; const seen = new Set(); scene.traverse((o) => { if(o.isInstancedMesh) o.dispose?.(); if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } for (const m of [].concat(o.material || [])) { if (seen.has(m)) continue; seen.add(m); if (m.map) m.map.dispose(); m.dispose(); } }); if (renderer) renderer.renderLists.dispose(); scene = null; }
  B.leave = function () { B.active = false; dispose(); cancelAnimationFrame(raf); document.body.classList.remove('blocks'); looking = null; G.onNear && G.onNear(null); if (world) G.travelX && G.travelX(pos.x * 8); };
})();
