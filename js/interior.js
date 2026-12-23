// OQ Village interiors: every hall has a room you can walk into.
// A room is a small world of its own, built from a furniture kit and a recipe per hall.
// Inside: the keeper (talk to them), the case board, the way out, and one object that is the hall's own tool.
(function () {
  const OQ = window.OQ;
  const { Buf, C, sh, mix, hash, tex, TS, T } = OQ;
  const INK = C('#1d1410'), WOOD = C('#8f6238'), WOOD_D = C('#5f3f24'), WOOD_L = C('#b88a52'), IRON = C('#3b3f48'), GOLD = C('#f2c94c'), BRASS = C('#c99a3c');
  const PAPER = C('#efe6cf'), STONE = C('#9c9ca6'), CREAM = C('#e6d6b0');
  const done = (b, noOutline) => (noOutline ? b : b.outline(INK)).toCanvas();
  const BOOKS = ['#b9523c', '#4f76a0', '#5f8f5a', '#cfa94e', '#7a62a8', '#3f9a94', '#e8dcc0', '#7a3b32'].map(C);

  // ---- furniture kit ---------------------------------------------------------
  const K = {};
  K.shelf = (o) => {
    const w = o.w || 20, h = o.h || 34, b = new Buf(w, h), s = o.seed || 1;
    b.rect(0, 0, w, h, tex.plankV(WOOD_D)); b.rect(1, 1, w - 2, h - 2, C('#2c1c12'));
    for (let y = 1; y < h - 2; y += 8) {
      b.rect(1, y + 7, w - 2, 1, WOOD);
      for (let x = 2; x < w - 2;) {
        const r = hash(x, y, s);
        if (o.kind === 'scroll') { if (r < 0.7) { b.rect(x, y + 4, 3, 3, PAPER); b.set(x + 1, y + 5, C('#b0413a')); } x += 4; }
        else if (o.kind === 'tablet') { if (r < 0.8) { b.rect(x, y + 2, 4, 5, C('#c9a878')); b.set(x + 1, y + 3, C('#7a5a3a')); b.set(x + 2, y + 5, C('#7a5a3a')); } x += 5; }
        else if (o.kind === 'jar') { if (r < 0.75) { const c = BOOKS[(r * 40 | 0) % 8]; b.rect(x, y + 3, 3, 4, c); b.rect(x, y + 2, 3, 1, PAPER); } x += 4; }
        else { const bh = 4 + (r * 3 | 0), c = BOOKS[(r * 97 | 0) % 8]; if (r > 0.12) { b.rect(x, y + 7 - bh, 2, bh, c); b.set(x, y + 8 - bh, sh(c, 1.3)); } x += r > 0.85 ? 3 : 2; }
      }
    }
    return done(b);
  };
  K.desk = (o) => { const b = new Buf(26, 15); b.rect(0, 3, 26, 3, tex.plankH(WOOD_L)); b.rect(1, 6, 8, 9, tex.plankV(WOOD)); b.rect(22, 6, 3, 9, tex.plankV(WOOD)); b.rect(2, 8, 6, 1, WOOD_D); b.rect(2, 11, 6, 1, WOOD_D); b.set(5, 9, GOLD); b.set(5, 12, GOLD); b.rect(11, 2, 7, 1, PAPER); b.rect(12, 1, 6, 1, PAPER); b.rect(20, 0, 2, 3, C('#2a2d34')); b.rect(21, -1, 1, 1, PAPER); if (o.quill !== false) { b.line(22, 0, 24, -3, PAPER); } return done(b); };
  K.chair = () => { const b = new Buf(9, 14); b.rect(0, 0, 2, 14, tex.plankV(WOOD)); b.rect(0, 7, 8, 2, WOOD_L); b.rect(6, 9, 2, 5, WOOD); b.rect(1, 2, 1, 4, WOOD_D); return done(b); };
  K.table = (o) => { const w = o.w || 28, b = new Buf(w, 11); b.rect(0, 0, w, 3, tex.plankH(WOOD_L)); b.rect(2, 3, 2, 8, WOOD); b.rect(w - 4, 3, 2, 8, WOOD); b.rect(4, 4, w - 8, 1, WOOD_D); return done(b); };
  K.bed = (o) => { const col = C(o.col || '#b0413a'), b = new Buf(30, 15); b.rect(0, 2, 3, 13, tex.plankV(WOOD)); b.rect(27, 6, 3, 9, tex.plankV(WOOD)); b.rect(3, 9, 24, 4, tex.plankH(WOOD_D)); b.rect(3, 6, 24, 4, PAPER); b.rect(4, 5, 6, 3, C('#ffffff')); b.rect(11, 5, 16, 5, (x, y) => ((x + y) % 4 === 0 ? sh(col, 1.25) : col)); b.rect(4, 13, 2, 2, WOOD_D); b.rect(24, 13, 2, 2, WOOD_D); return done(b); };
  K.hearth = () => { const b = new Buf(28, 30), st = tex.stone(C('#8a8478')); b.rect(0, 6, 28, 24, st); b.rect(4, 0, 20, 6, st); b.rect(-1, 5, 30, 2, C('#b0aca4')); b.rect(6, 14, 16, 16, C('#17100c')); b.rect(8, 26, 12, 2, C('#5f3f24')); b.rect(10, 24, 9, 2, C('#7a5236')); b.rect(9, 25, 2, 1, C('#e0782f')); return done(b); };
  K.stove = () => { const b = new Buf(14, 30); b.rect(1, 14, 12, 14, C('#2f3138')); b.rect(0, 13, 14, 2, IRON); b.rect(3, 18, 8, 6, C('#17100c')); b.rect(4, 20, 6, 3, C('#e0782f')); b.rect(5, 21, 3, 1, C('#ffd24a')); b.rect(2, 28, 2, 2, IRON); b.rect(10, 28, 2, 2, IRON); b.rect(9, 0, 3, 13, C('#3b3f48')); b.rect(3, 10, 6, 3, C('#7d8794')); b.rect(2, 9, 8, 1, C('#aeb6c0')); return done(b); };
  K.rug = (o) => { const w = o.w || 40, col = C(o.col || '#b0413a'), b = new Buf(w, 3); b.rect(0, 0, w, 3, (x, y) => (x < 2 || x >= w - 2 ? (x % 2 ? PAPER : col) : y === 1 ? ((x % 6) < 3 ? GOLD : sh(col, 0.7)) : col)); return done(b, true); };
  K.chandelier = () => { const b = new Buf(20, 12); b.rect(9, 0, 2, 5, IRON); b.rect(2, 6, 16, 2, BRASS); b.rect(9, 5, 2, 4, BRASS); for (const x of [2, 7, 12, 17]) { b.rect(x, 3, 1, 3, PAPER); b.set(x, 2, C('#ffd24a')); } return done(b); };
  K.candle = () => { const b = new Buf(5, 16); b.rect(2, 5, 1, 9, BRASS); b.rect(0, 14, 5, 2, BRASS); b.rect(1, 4, 3, 1, BRASS); b.rect(2, 1, 1, 3, PAPER); return done(b); };
  K.plant = (o) => { const b = new Buf(11, 16), s = o.seed || 3; b.rect(3, 11, 5, 5, C('#b0623c')); b.rect(2, 10, 7, 2, C('#c9773f')); for (let i = 0; i < 26; i++) { const x = 1 + (hash(i, 1, s) * 9 | 0), y = 1 + (hash(i, 2, s) * 9 | 0); if (Math.abs(x - 5) + (y < 4 ? 2 : 0) < 6) b.set(x, y, hash(i, 3, s) < 0.4 ? C('#74c24c') : C('#3f8f3a')); } b.rect(5, 6, 1, 4, C('#27632e')); return done(b); };
  K.painting = (o) => { const s = o.seed || 2, b = new Buf(16, 12), sky = [C('#3f8fdc'), C('#f08a5a'), C('#3d3a7c'), C('#b4e0f4')][s % 4]; b.rect(0, 0, 16, 12, BRASS); b.rect(1, 1, 14, 10, sky); for (let x = 1; x < 15; x++) { const h = 3 + Math.round(Math.sin(x * 0.7 + s) * 1.5 + hash(x, s, 4) * 2); b.rect(x, 11 - h, 1, h, s % 2 ? C('#3f8f3a') : C('#7a96c4')); } b.rect(10 - (s % 5), 2, 2, 2, C('#fff6d0')); return done(b); };
  K.portrait = (o) => { const b = new Buf(12, 14); b.rect(0, 0, 12, 14, BRASS); b.rect(1, 1, 10, 12, C('#3a2a3a')); b.rect(4, 3, 4, 4, OQ.SKIN[(o.seed || 1) % 4]); b.rect(4, 2, 4, 2, C('#2a1c14')); b.rect(3, 7, 6, 6, C(o.col || '#7a3b32')); return done(b); };
  K.clock = () => { const b = new Buf(10, 28); b.rect(1, 0, 8, 28, tex.plankV(WOOD_D)); b.rect(0, 0, 10, 2, WOOD); b.rect(0, 26, 10, 2, WOOD); b.disc(5, 6, 3, 3, PAPER); b.set(5, 6, INK); b.set(5, 5, INK); b.set(6, 6, INK); b.rect(3, 12, 4, 11, C('#17100c')); b.rect(4, 13, 1, 7, BRASS); b.rect(3, 20, 3, 2, GOLD); return done(b); };
  K.cabinet = () => { const b = new Buf(18, 24); b.rect(0, 0, 18, 24, tex.plankV(WOOD)); b.rect(0, 0, 18, 2, WOOD_L); b.rect(8, 2, 1, 20, WOOD_D); b.rect(2, 4, 5, 8, WOOD_D); b.rect(10, 4, 5, 8, WOOD_D); b.rect(3, 5, 3, 6, sh(WOOD, 0.9)); b.rect(11, 5, 3, 6, sh(WOOD, 0.9)); b.set(7, 13, GOLD); b.set(10, 13, GOLD); b.rect(1, 22, 2, 2, WOOD_D); b.rect(15, 22, 2, 2, WOOD_D); return done(b); };
  K.window = (o) => { const w = 18, h = o.tall ? 34 : 26, b = new Buf(w + 6, h + 3), fr = WOOD_D; b.rect(3, 0, w, 1, fr); b.rect(3, h - 1, w, 1, fr); b.rect(3, 0, 1, h, fr); b.rect(w + 2, 0, 1, h, fr); b.rect(3 + (w >> 1), 0, 1, h, fr); b.rect(3, (h * 0.45) | 0, w, 1, fr); b.rect(1, h, w + 4, 2, WOOD_L); const cur = C(o.col || '#b0413a'); for (let y = 0; y < h - 2; y++) { const d = y < 6 ? 5 : 3; b.rect(3, y, d - (y % 5 === 4 ? 1 : 0), 1, y % 3 ? cur : sh(cur, 0.8)); b.rect(w + 3 - d + (y % 5 === 4 ? 1 : 0), y, d, 1, y % 3 ? cur : sh(cur, 0.8)); } b.rect(2, -0, w + 2, 2, sh(cur, 0.7)); return done(b, true); };
  K.door = () => { const b = new Buf(20, 30); b.rect(0, 0, 20, 30, tex.plankV(WOOD_D)); b.rect(2, 2, 16, 28, tex.plankV(C('#6e4a2e'))); b.rect(2, 7, 16, 1, IRON); b.rect(2, 24, 16, 1, IRON); b.set(15, 16, GOLD); b.set(15, 17, sh(GOLD, 0.7)); b.rect(5, 10, 10, 5, C('#2f4a3e')); OQ.text({ fillStyle: '', fillRect: (x, y) => b.set(x, y, PAPER) }, 'OUT', 5, 10, ''); return done(b); };
  K.board = (o) => {
    const b = new Buf(34, 24), k = o.kind || 'chalk';
    b.rect(0, 0, 34, 24, tex.plankH(WOOD)); const bg = { chalk: C('#2f4a3e'), chart: PAPER, pin: C('#b88a52'), map: C('#e2d2a4') }[k]; b.rect(2, 2, 30, 20, bg);
    if (k === 'chalk') { for (let r = 0; r < 4; r++) for (let x = 4; x < 30; x++) if (hash(x, r, o.seed || 1) < 0.62 && hash(x >> 2, r, 9) > 0.2) b.set(x, 5 + r * 4 + (hash(x, r, 3) < 0.2 ? 1 : 0), C('#e8e3d5')); b.rect(4, 20, 6, 1, PAPER); }
    if (k === 'chart') { b.rect(5, 4, 1, 15, INK); b.rect(5, 18, 24, 1, INK); let y = 15; for (let x = 6; x < 29; x++) { y += hash(x, o.seed || 2, 5) < 0.6 ? -0.5 : 0.6; b.set(x, Math.round(y), C('#b9523c')); if (x % 5 === 0) b.rect(x, 18 - (x % 3 + 2), 2, x % 3 + 2, C('#4f76a0')); } b.rect(22, 5, 6, 1, C('#b9523c')); }
    if (k === 'pin') { for (const [x, y, c] of [[4, 4, PAPER], [12, 5, C('#f2c94c')], [21, 3, PAPER], [6, 13, C('#9fd3ea')], [16, 12, PAPER], [25, 12, C('#f08fc0')]]) { b.rect(x, y, 6, 6, c); b.set(x + 3, y, C('#b0413a')); b.rect(x + 1, y + 2, 4, 1, C('#8a7a5a')); } b.line(7, 4, 15, 5, C('#b0413a')); b.line(15, 5, 19, 12, C('#b0413a')); b.line(19, 12, 28, 12, C('#b0413a')); }
    if (k === 'map') { for (let x = 3; x < 31; x++) { const y = 10 + Math.round(Math.sin(x * 0.5) * 3 + hash(x, 7, 7) * 2); b.rect(x, y, 1, 21 - y, C('#8fbf6f')); b.set(x, y, C('#5f8f5a')); } for (let i = 0; i < 6; i++) b.set(6 + i * 4, 8 - (i % 3), C('#b0413a')); b.rect(26, 4, 3, 3, C('#b0413a')); b.line(27, 4, 27, 1, INK); }
    return done(b);
  };
  K.telescope = () => { const b = new Buf(30, 30); b.line(12, 29, 15, 14, WOOD); b.line(20, 29, 16, 14, WOOD); b.line(16, 29, 16, 14, WOOD_D); for (let k = 0; k < 22; k++) { const x = 4 + k, y = 20 - k * 0.8; b.rect(x, y, 3, 4, k > 19 ? C('#9fd3ea') : k % 7 === 0 ? sh(BRASS, 0.6) : BRASS); } b.rect(2, 19, 3, 5, sh(BRASS, 0.7)); return done(b); };
  K.orrery = () => { const b = new Buf(20, 22); b.rect(9, 12, 2, 8, BRASS); b.rect(5, 20, 10, 2, BRASS); b.disc(10, 8, 3, 3, GOLD); for (const [r, c, a] of [[6, '#4f76a0', 0.6], [9, '#b9523c', 2.4]]) { for (let t = 0; t < 40; t++) b.set(10 + Math.cos(t / 6.3) * r, 8 + Math.sin(t / 6.3) * r * 0.5, sh(BRASS, 0.7)); b.disc(10 + Math.cos(a) * r, 8 + Math.sin(a) * r * 0.5, 1.4, 1.4, C(c)); } return done(b); };
  K.globe = () => { const b = new Buf(12, 18); b.disc(6, 6, 5, 5, (x, y, u, v) => (hash(x >> 1, y >> 1, 12) < 0.45 ? C('#5f8f5a') : u + v < -0.5 ? C('#7fa3c8') : C('#4f76a0'))); b.rect(5, 11, 2, 5, BRASS); b.rect(2, 16, 8, 2, WOOD_D); return done(b); };
  K.flasks = () => { const b = new Buf(30, 20); b.rect(0, 9, 30, 3, tex.plankH(WOOD_L)); b.rect(2, 12, 2, 8, WOOD); b.rect(26, 12, 2, 8, WOOD); for (const [x, c, h] of [[3, '#5fe0d0', 6], [9, '#b48cff', 8], [15, '#f2c94c', 5], [21, '#e85a6a', 7]]) { b.rect(x + 1, 9 - h, 2, h - 3, C('#cfe6ee')); b.rect(x, 6, 4, 3, C(c)); b.set(x + 1, 6, C('#ffffff')); } b.rect(25, 5, 3, 4, IRON); b.set(26, 4, C('#5fd0ff')); return done(b); };
  K.bench = () => { const b = new Buf(32, 18); b.rect(0, 7, 32, 3, tex.plankH(WOOD_L)); b.rect(1, 10, 3, 8, WOOD); b.rect(28, 10, 3, 8, WOOD); b.rect(4, 12, 24, 1, WOOD_D); b.rect(3, 0, 11, 7, C('#2a2d34')); b.rect(4, 1, 9, 5, C('#0f2a1c')); for (let r = 0; r < 3; r++) b.rect(5, 2 + r * 1.5 | 0, 3 + ((r * 5) % 5), 1, C('#6fe08a')); b.disc(20, 4, 3, 3, C('#7d8794')); b.disc(20, 4, 1, 1, IRON); b.disc(26, 5, 2, 2, BRASS); b.rect(15, 5, 3, 2, IRON); return done(b); };
  K.scales = () => { const b = new Buf(18, 18); b.rect(8, 2, 2, 14, BRASS); b.rect(5, 16, 8, 2, BRASS); b.rect(2, 3, 14, 1, BRASS); b.line(2, 4, 0, 9, sh(BRASS, 0.7)); b.line(2, 4, 4, 9, sh(BRASS, 0.7)); b.line(15, 4, 13, 10, sh(BRASS, 0.7)); b.line(15, 4, 17, 10, sh(BRASS, 0.7)); b.rect(0, 9, 5, 1, GOLD); b.rect(13, 10, 5, 1, GOLD); b.rect(1, 8, 3, 1, C('#f6d24a')); b.disc(9, 2, 1.5, 1.5, GOLD); return done(b); };
  K.hourglass = () => { const b = new Buf(10, 16); b.rect(0, 0, 10, 2, WOOD); b.rect(0, 14, 10, 2, WOOD); for (let j = 0; j < 6; j++) { b.rect(1 + j * 0.6, 2 + j, 8 - j * 1.2, 1, C('#cfe6ee')); b.rect(1 + j * 0.6, 13 - j, 8 - j * 1.2, 1, j < 3 ? C('#e7d64a') : C('#cfe6ee')); } b.set(5, 8, C('#e7d64a')); return done(b); };
  K.counter = (o) => { const w = o.w || 40, b = new Buf(w, 16); b.rect(0, 0, w, 3, tex.plankH(WOOD_L)); b.rect(1, 3, w - 2, 13, tex.plankV(WOOD)); for (let x = 3; x < w - 6; x += 9) b.rect(x, 5, 6, 8, sh(WOOD, 0.8)); return done(b); };
  K.cups = (o) => { const b = new Buf(30, 16), tea = o.tea; for (const y of [6, 14]) b.rect(0, y, 30, 2, tex.plankH(WOOD)); for (let x = 2; x < 28; x += 5) { const r = hash(x, 1, o.seed || 5); if (r < 0.4) { b.rect(x, 2, 4, 4, tea ? C('#e8e2d0') : C('#c8742f')); b.rect(x + 4, 3, 1, 2, tea ? C('#e8e2d0') : C('#c8742f')); } else { b.rect(x, 3, 3, 3, PAPER); } const r2 = hash(x, 2, o.seed || 5); b.rect(x, 10, 3, 4, BOOKS[(r2 * 8) | 0]); b.rect(x, 9, 3, 1, PAPER); } return done(b); };
  K.pigeon = () => { const b = new Buf(28, 26); b.rect(0, 0, 28, 26, tex.plankV(WOOD)); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { b.rect(2 + c * 6.5 | 0, 2 + r * 6, 5, 5, C('#2c1c12')); if (hash(r, c, 21) < 0.7) { b.rect((3 + c * 6.5) | 0, 4 + r * 6, 3, 3, PAPER); if (hash(r, c, 22) < 0.4) b.set((4 + c * 6.5) | 0, 5 + r * 6, C('#b0413a')); } } return done(b); };
  K.sacks = () => { const b = new Buf(22, 13); for (const [x, y] of [[1, 5], [10, 4], [6, 0]]) { b.disc(x + 5, y + 6, 5, 5, (px, py, u, v) => (u + v < -0.4 ? C('#d9c29a') : C('#b89a6a'))); b.rect(x + 4, y, 3, 2, C('#8a6a3a')); } b.rect(15, 10, 6, 2, GOLD); b.rect(17, 9, 3, 1, C('#fff3b0')); b.set(13, 11, GOLD); return done(b); };
  K.luggage = () => { const b = new Buf(18, 18); b.rect(0, 8, 18, 10, tex.plankH(C('#7a3b32'))); b.rect(0, 12, 18, 1, BRASS); b.rect(8, 11, 2, 3, GOLD); b.rect(3, 0, 12, 8, tex.plankH(C('#4f76a0'))); b.rect(3, 3, 12, 1, BRASS); b.rect(7, -1, 4, 1, IRON); return done(b); };
  K.teatable = (o) => { const col = C(o.col || '#3f9a94'), b = new Buf(34, 12); b.rect(7, 5, 20, 2, tex.plankH(WOOD_L)); b.rect(9, 7, 2, 5, WOOD_D); b.rect(23, 7, 2, 5, WOOD_D); b.rect(14, 1, 5, 4, PAPER); b.rect(19, 2, 2, 1, PAPER); b.rect(15, 0, 3, 1, col); b.rect(10, 3, 2, 2, PAPER); b.rect(22, 3, 2, 2, PAPER); b.rect(0, 8, 7, 4, col); b.rect(27, 8, 7, 4, C('#d9a441')); b.rect(0, 8, 7, 1, sh(col, 1.3)); return done(b); };
  K.bonsai = () => { const b = new Buf(16, 18); b.rect(4, 14, 9, 4, C('#3f5564')); b.line(8, 13, 6, 8, C('#5a3a26')); b.line(7, 9, 11, 5, C('#5a3a26')); for (const [x, y, r] of [[5, 6, 4], [11, 4, 3.5], [9, 8, 2.5]]) b.disc(x, y, r, r * 0.7, (px, py, u, v) => (v < -0.2 ? C('#74c24c') : C('#3f8f3a'))); return done(b); };
  K.easel = (o) => { const s = o.seed || 1, b = new Buf(18, 28); b.line(3, 27, 8, 2, WOOD); b.line(15, 27, 10, 2, WOOD); b.line(9, 27, 9, 10, WOOD_D); b.rect(2, 4, 14, 14, PAPER); for (let y = 5; y < 17; y++) for (let x = 3; x < 15; x++) { const n = OQ.noise2(x / 3, y / 3, s); b.set(x, y, n > 0.62 ? BOOKS[s % 8] : n > 0.45 ? BOOKS[(s + 3) % 8] : n < 0.28 ? BOOKS[(s + 5) % 8] : PAPER); } b.rect(1, 18, 16, 1, WOOD_L); return done(b); };
  K.bust = () => { const b = new Buf(12, 24), m = C('#d9d4e6'); b.rect(1, 14, 10, 10, tex.marble(C('#b9b3c8'))); b.rect(0, 13, 12, 2, m); b.rect(3, 8, 6, 5, m); b.disc(6, 4, 3.2, 4, (x, y, u) => (u > 0.3 ? sh(m, 0.8) : m)); b.set(7, 4, sh(m, 0.6)); return done(b); };
  K.piano = () => { const b = new Buf(34, 24), w = C('#2a1c14'); b.rect(0, 0, 34, 22, tex.plankV(w)); b.rect(0, 0, 34, 2, sh(w, 1.6)); b.rect(-1, 11, 36, 3, sh(w, 1.5)); for (let x = 1; x < 33; x++) b.set(x, 12, x % 2 ? PAPER : C('#d8d0c0')); for (let x = 2; x < 32; x += 3) b.set(x, 11, INK); b.rect(12, 4, 10, 6, PAPER); for (let r = 0; r < 3; r++) b.rect(13, 5 + r * 2, 8, 1, C('#8a7a5a')); b.rect(1, 22, 3, 2, w); b.rect(30, 22, 3, 2, w); return done(b); };
  K.musicstand = () => { const b = new Buf(10, 20); b.rect(4, 7, 1, 11, IRON); b.rect(1, 18, 7, 2, IRON); b.rect(0, 0, 10, 7, PAPER); for (let r = 0; r < 3; r++) { b.rect(1, 1 + r * 2, 8, 1, C('#8a7a5a')); b.set(2 + r * 2, 1 + r * 2, INK); } return done(b); };
  K.rack = () => { const b = new Buf(26, 28); b.rect(0, 10, 26, 2, tex.plankH(WOOD)); b.rect(0, 24, 26, 2, tex.plankH(WOOD)); b.rect(1, 8, 2, 20, WOOD_D); b.rect(23, 8, 2, 20, WOOD_D); for (const x of [6, 11]) { b.rect(x, 2, 1, 24, WOOD_L); b.rect(x - 1, 0, 3, 3, C('#aeb6c0')); } b.rect(15, 4, 2, 20, C('#aeb6c0')); b.rect(13, 18, 6, 1, BRASS); b.disc(20, 17, 4, 5, (x, y, u, v) => (Math.abs(u) < 0.2 || Math.abs(v) < 0.15 ? GOLD : C('#4f76a0'))); return done(b); };
  K.safe = () => { const b = new Buf(26, 30), m = C('#7d8794'); b.rect(0, 0, 26, 30, (x, y) => sh(m, 0.8 + hash(x >> 2, y >> 2, 31) * 0.2)); b.rect(0, 0, 26, 1, C('#c3ccd6')); b.rect(3, 3, 20, 24, C('#5a6370')); b.rect(4, 4, 18, 22, m); b.disc(13, 14, 5, 5, C('#3a3f4a')); b.disc(13, 14, 3.5, 3.5, C('#c3ccd6')); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; b.line(13, 14, 13 + Math.cos(a) * 6, 14 + Math.sin(a) * 6, C('#3a3f4a')); } b.rect(12, 13, 2, 2, GOLD); b.rect(19, 8, 2, 4, C('#3a3f4a')); b.rect(19, 18, 2, 4, C('#3a3f4a')); for (const [x, y] of [[1, 1], [24, 1], [1, 28], [24, 28]]) b.set(x, y, C('#2c3038')); return done(b); };
  K.cot = () => K.bed({ col: '#5c7686' });
  K.medkit = () => { const b = new Buf(12, 10); b.rect(0, 0, 12, 10, PAPER); b.rect(5, 2, 2, 6, C('#d9483b')); b.rect(3, 4, 6, 2, C('#d9483b')); return done(b); };
  K.mihrab = () => { const b = new Buf(26, 36); for (let y = 0; y < 36; y++) { const half = y < 12 ? Math.round(Math.sqrt(Math.max(0, 144 - (12 - y) * (12 - y)))) : 12; for (let x = -half; x <= half; x++) { const edge = Math.abs(x) > half - 2 || (y < 12 && half - Math.abs(x) < 2); const d = Math.abs(((x + 40) % 6) - 3) + Math.abs((y % 6) - 3); b.set(13 + x, y, edge ? GOLD : d < 2 ? C('#f2c94c') : d < 4 ? C('#2f9a94') : C('#1f6a78')); } } b.rect(9, 20, 8, 16, C('#17202a')); b.disc(13, 20, 4, 4, C('#17202a')); return done(b); };
  K.hanglamp = (o) => { const c = C(o.col || '#7de0c0'), b = new Buf(7, 14); b.rect(3, 0, 1, 5, IRON); b.rect(1, 5, 5, 1, BRASS); b.rect(1, 6, 5, 5, c); b.rect(2, 7, 3, 3, sh(c, 1.4)); b.rect(2, 11, 3, 1, BRASS); b.set(3, 12, BRASS); return done(b); };
  K.rehal = () => { const b = new Buf(12, 10); b.line(1, 9, 10, 2, WOOD); b.line(10, 9, 1, 2, WOOD_D); b.rect(1, 0, 5, 3, PAPER); b.rect(6, 0, 5, 3, C('#e2d6b8')); b.rect(2, 1, 3, 1, C('#8a7a5a')); return done(b); };
  K.cushions = (o) => { const c = C(o.col || '#b0413a'), b = new Buf(26, 6); for (const x of [0, 9, 18]) { b.rect(x, 1, 8, 5, x === 9 ? C('#d9a441') : c); b.rect(x, 1, 8, 1, sh(c, 1.3)); b.set(x + 4, 3, GOLD); } return done(b); };
  K.lectern = () => { const b = new Buf(12, 18); b.rect(4, 6, 4, 10, tex.plankV(WOOD)); b.rect(1, 16, 10, 2, WOOD_D); b.rect(0, 2, 12, 4, tex.plankH(WOOD_L)); b.rect(2, 1, 8, 2, PAPER); b.rect(3, 2, 6, 1, C('#8a7a5a')); return done(b); };
  K.banner = (o) => { const c = C(o.col || '#c9773f'), b = new Buf(12, 26); b.rect(0, 0, 12, 1, IRON); for (let j = 0; j < 24; j++) for (let i = 1; i < 11; i++) if (!(j > 19 && Math.abs(i - 5.5) < j - 19)) b.set(i, 1 + j, i === 1 ? sh(c, 1.25) : i === 10 ? sh(c, 0.75) : c); for (let j = 0; j < 6; j++) b.rect(5 - (j < 2 ? 1 : 0), 7 + j, j < 2 ? 3 : 1, 1, GOLD); b.rect(4, 15, 3, 1, GOLD); return done(b); };
  K.barrel = () => OQ.props.barrel(); K.crate = () => OQ.props.crate(); K.notice = () => OQ.props.notice(); K.chest = () => OQ.props.chest(false);
  K.press = () => { const b = new Buf(30, 30); b.rect(2, 0, 3, 30, tex.plankV(WOOD_D)); b.rect(25, 0, 3, 30, tex.plankV(WOOD_D)); b.rect(0, 0, 30, 3, tex.plankH(WOOD)); b.rect(14, 3, 2, 10, IRON); b.rect(8, 5, 14, 1, IRON); b.rect(6, 13, 18, 3, tex.plankH(WOOD_L)); b.rect(5, 18, 20, 2, IRON); b.rect(6, 17, 18, 1, PAPER); b.rect(3, 20, 24, 3, tex.plankH(WOOD)); b.rect(0, 27, 30, 3, tex.plankH(WOOD_D)); return done(b); };
  K.papers = () => { const b = new Buf(14, 10); for (let k = 0; k < 4; k++) { b.rect(1, 8 - k * 2, 12, 2, k % 2 ? PAPER : C('#e2d6b8')); b.rect(3, 8 - k * 2, 7, 1, C('#5a4a3a')); } return done(b); };
  K.abacus = () => { const b = new Buf(18, 14); b.rect(0, 0, 18, 14, WOOD_D); b.rect(1, 1, 16, 12, C('#2c1c12')); for (let r = 0; r < 4; r++) { b.rect(1, 2 + r * 3, 16, 1, BRASS); for (let k = 0; k < 5; k++) b.rect(2 + k * 2 + (k > 2 - (r % 2) ? 5 : 0), 1 + r * 3, 2, 3, BOOKS[r]); } return done(b); };
  K.wartable = () => { const b = new Buf(36, 13); b.rect(0, 2, 36, 3, C('#8fbf6f')); b.rect(0, 2, 36, 1, C('#b8d89a')); b.rect(8, 2, 9, 3, C('#7fa3c8')); b.rect(2, 5, 3, 8, WOOD); b.rect(31, 5, 3, 8, WOOD); for (const [x, c] of [[5, '#b0413a'], [20, '#4f76a0'], [27, '#b0413a'], [14, '#f2c94c']]) { b.rect(x, -2, 1, 4, INK); b.rect(x + 1, -2, 3, 2, C(c)); } return done(b); };
  K.kitchen = () => { const b = new Buf(26, 22); b.rect(0, 10, 26, 12, tex.plankV(WOOD)); b.rect(0, 9, 26, 2, PAPER); b.rect(3, 4, 6, 5, C('#7d8794')); b.rect(2, 3, 8, 1, C('#aeb6c0')); b.rect(14, 6, 4, 3, C('#b0623c')); b.rect(20, 5, 3, 4, C('#5f8f5a')); b.rect(3, 13, 8, 7, sh(WOOD, 0.8)); b.rect(14, 13, 8, 7, sh(WOOD, 0.8)); return done(b); };

  // Exhibit pedestals use the same pixel buffer and lighting as regular furniture.
  const wings = [
    ['physics', 'Physics', 'PH', '#8fb8d9'],
    ['chemistry', 'Chemistry', 'CH', '#82bd9f'],
    ['medicine', 'Medicine', 'MD', '#e59d8a'],
    ['literature', 'Literature', 'LI', '#c1a7e3'],
    ['peace', 'Peace', 'PE', '#cbd696'],
    ['economics', 'Economics', 'EC', '#edc279'],
  ];
  OQ.nobelWingArt = Object.fromEntries(wings.map(([id, , mark, col]) => [id, { mark, col }]));
  K.nobelPlinth = (o) => {
    const { mark, col } = OQ.nobelWingArt[o.wing], tint = C(col), b = new Buf(32, 31);
    b.rect(0, 0, 32, 22, tex.plankV(WOOD_D));
    b.rect(2, 2, 28, 18, C('#20322d'));
    b.rect(2, 18, 28, 2, tint);
    b.disc(16, 10, 7, 7, tint); b.disc(16, 10, 6, 6, sh(tint, .46));
    OQ.text({ fillStyle: '', fillRect: (x, y) => b.set(x, y, PAPER) }, mark, 12, 8, '');
    b.rect(5, 22, 22, 3, WOOD_L); b.rect(8, 25, 16, 4, tex.marble(CREAM));
    b.rect(4, 29, 24, 2, WOOD_D);
    return done(b);
  };

  // where each lit item throws its light: dx, dy from the sprite's top-left
  const LIT = { chandelier: [10, 5, 150, [1, 0.9, 0.68], false], hearth: [14, 24, 110, [1, 0.7, 0.38], true], candle: [2, 1, 56, [1, 0.82, 0.5], true], hanglamp: [3, 8, 80, null, false], stove: [7, 21, 60, [1, 0.65, 0.35], false], bench: [8, 3, 34, [0.4, 1, 0.6], false] };

  // ---- recipes ---------------------------------------------------------------
  // items sit on the floor at tile x; wall items hang at px above the floor (y); up:true puts either on the loft.
  const R = {
    perspective: { w: 44, h: 13, wall: 'marble', floor: 'stone', rug: '#574382', windows: [8, 33], use: ['table', 'Convene the four perspectives', { kind: 'ask', hallId: 'perspective', mode: 'honest' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 19, { w: 48 }], ['papers', 20, { y: 11 }], ['chair', 18], ['chair', 26], ['scales', 30], ['shelf', 37, { kind: 'scroll', h: 42 }], ['plant', 40]], hang: [['board', 17, 34, { kind: 'chalk', seed: 14 }], ['banner', 28, 50, { col: '#574382' }], ['chandelier', 14, 'ceil'], ['chandelier', 31, 'ceil']] },
    nobel: { w: 50, h: 12, wall: 'marble', floor: 'stone', rug: '#9c7a30', windows: [10, 43],
      items: wings.map(([wing, title], i) => ['nobelPlinth', 10.5 + 6 * i, { wing, interaction: [title + ' wing', { kind: 'nobel', id: wing }] }]),
      hang: [['banner', 7.8, 50, { col: '#9c7a30' }], ['chandelier', 15, 'ceil'], ['chandelier', 32, 'ceil'], ['chandelier', 43, 'ceil'],
        ['shelf', 46, 0, { kind: 'scroll', h: 36 }]] },
    observatory: { w: 34, h: 12, wall: 'stone', floor: 'stone', rug: '#34547a', windows: [8, 24], use: ['telescope', 'Look through the telescope', { kind: 'ask', hallId: 'observatory' }],
      items: [['desk', 10], ['chair', 13.5], ['telescope', 19], ['orrery', 25], ['globe', 28.5], ['shelf', 30.5, { h: 42 }]], hang: [['board', 13, 40, { kind: 'map' }], ['painting', 4.5, 44, { seed: 2 }], ['chandelier', 16, 'ceil']] },
    library: { w: 36, h: 15, loft: 12, wall: 'wood', rug: '#7a3b32', windows: [6], use: ['lectern', 'Open the great book', { kind: 'ask', hallId: 'library' }],
      items: [['desk', 9], ['chair', 12.5], ['lectern', 15.5], ['shelf', 19, { h: 42, seed: 3 }], ['shelf', 22, { h: 42, seed: 4 }], ['shelf', 25, { h: 42, seed: 5 }], ['shelf', 28, { h: 42, seed: 6 }], ['plant', 32.5], ['shelf', 14, { up: true, seed: 7 }], ['shelf', 17, { up: true, seed: 8 }], ['shelf', 20, { up: true, seed: 9 }], ['shelf', 26, { up: true, seed: 10 }], ['shelf', 29, { up: true, seed: 11 }], ['globe', 23.5, { up: true }]], hang: [['chandelier', 8, 'ceil'], ['candle', 17.5, 0], ['painting', 31, 86, { seed: 3 }]] },
    pedagogue: { w: 36, h: 15, loft: 22, wall: 'plaster', rug: '#8a6a2a', windows: [6, 15], use: ['board', 'Write on the chalkboard', { kind: 'ask', hallId: 'pedagogue' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 22, { w: 22 }], ['chair', 20.5], ['table', 27, { w: 22 }], ['globe', 32.5], ['shelf', 24, { up: true }], ['shelf', 27, { up: true, seed: 4 }], ['bed', 30, { up: true, col: '#8a6a2a' }]], hang: [['board', 17, 30, { kind: 'chalk', seed: 4 }], ['clock', 3.5, 0], ['chandelier', 12, 'ceil'], ['painting', 26, 30, { seed: 1 }]] },
    quantws: { w: 34, h: 10, wall: 'stone', floor: 'stone', rug: '#34547a', windows: [6], use: ['board', 'Study the chart', { kind: 'ask', hallId: 'quantws' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 17, { w: 30 }], ['scales', 18, { y: 11 }], ['abacus', 26.5, { y: 0 }], ['shelf', 30, { h: 42 }], ['crate', 24], ['hourglass', 20.5, { y: 11 }]], hang: [['board', 15, 30, { kind: 'chart', seed: 3 }], ['board', 20.5, 30, { kind: 'chalk', seed: 8 }], ['chandelier', 15, 'ceil'], ['candle', 28.5, 0]] },
    quantlab: { w: 30, h: 10, wall: 'wood', windows: [6], use: ['flasks', 'Run a stress test', { kind: 'ask', hallId: 'quantlab' }],
      items: [['desk', 9], ['chair', 12.5], ['flasks', 16], ['bench', 21], ['shelf', 26, { kind: 'jar', h: 42 }], ['barrel', 3.2]], hang: [['board', 15, 34, { kind: 'chart', seed: 9 }], ['chandelier', 13, 'ceil'], ['cups', 21, 34, { seed: 8 }]] },
    math: { w: 34, h: 12, wall: 'marble', floor: 'stone', rug: '#655690', windows: [7, 25], use: ['board', 'Work at the long board', { kind: 'ask', hallId: 'math' }],
      items: [['desk', 10], ['chair', 13.5], ['bust', 5.2], ['lectern', 16], ['table', 20, { w: 30 }], ['papers', 21, { y: 11 }], ['bust', 30.5], ['plant', 28.5]], hang: [['board', 12, 36, { kind: 'chalk', seed: 2 }], ['board', 16.5, 36, { kind: 'chalk', seed: 5 }], ['board', 21, 36, { kind: 'chalk', seed: 7 }], ['chandelier', 15, 'ceil']] },
    nabu: { w: 44, h: 13, wall: 'plaster', rug: '#96532a', windows: [7, 17, 33], use: ['lectern', 'Read at the tablet desk', { kind: 'score' }],
      items: [['desk', 10], ['chair', 13.5], ['shelf', 20, { kind: 'tablet', h: 42 }], ['shelf', 23, { kind: 'tablet', h: 42, seed: 3 }], ['lectern', 27], ['table', 29.5, { w: 26 }], ['chair', 28.2], ['shelf', 36, { h: 42, seed: 6 }], ['shelf', 39, { kind: 'scroll', h: 42 }], ['plant', 4.6]], hang: [['banner', 14.5, 44, { col: '#c9773f' }], ['banner', 30.5, 50, { col: '#c9773f' }], ['chandelier', 12, 'ceil'], ['chandelier', 28, 'ceil'], ['candle', 34.5, 0]] },
    swe: { w: 34, h: 10, wall: 'brick', floor: 'stone', windows: [6], use: ['bench', 'Use the workbench', { kind: 'ask', hallId: 'swe' }],
      items: [['desk', 9], ['chair', 12.5], ['bench', 16], ['bench', 21.5], ['crate', 26.5], ['crate', 28], ['barrel', 29.6], ['shelf', 31, { kind: 'jar', h: 42 }]], hang: [['board', 15, 34, { kind: 'pin' }], ['board', 20.5, 34, { kind: 'chart', seed: 6 }], ['chandelier', 14, 'ceil'], ['chandelier', 26, 'ceil']] },
    verify: { w: 32, h: 10, wall: 'stone', floor: 'stone', rug: '#3f5564', windows: [6], use: ['scales', 'Weigh a claim', { kind: 'ask', hallId: 'verify' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 16, { w: 28 }], ['scales', 17.5, { y: 11 }], ['candle', 20.5, { y: 11 }], ['chest', 22], ['cabinet', 25], ['shelf', 28, { kind: 'scroll', h: 42 }]], hang: [['board', 14, 34, { kind: 'pin' }], ['chandelier', 14, 'ceil'], ['painting', 22, 40, { seed: 0 }]] },
    sprint: { w: 28, h: 10, wall: 'wood', rug: '#b9523c', windows: [6], use: ['hourglass', 'Turn the hourglass', { kind: 'ask', hallId: 'sprint', mode: 'actions' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 16, { w: 24 }], ['hourglass', 17.2, { y: 11 }], ['papers', 18.6, { y: 11 }], ['crate', 22], ['plant', 24.5], ['cot', 3, { hidden: true }]], hang: [['board', 14, 34, { kind: 'pin' }], ['clock', 21.5, 0], ['chandelier', 12, 'ceil']] },
    kettle: { w: 30, h: 10, wall: 'wood', rug: '#d9503f', windows: [6, 22], use: ['counter', 'Order something warm', { kind: 'ask', hallId: 'kettle' }],
      items: [['counter', 9, { w: 44 }], ['stove', 15], ['table', 19, { w: 20 }], ['chair', 17.6], ['table', 24, { w: 20 }], ['plant', 27.5], ['barrel', 3.2]], hang: [['cups', 9.5, 36, { seed: 2 }], ['painting', 19, 40, { seed: 1 }], ['chandelier', 12, 'ceil'], ['hanglamp', 21, 'ceil', { col: '#f2c94c' }]] },
    chimera: { w: 38, h: 15, loft: 24, wall: 'plaster', rug: '#3f6a5a', windows: [6, 17], use: ['pigeon', 'Sort the dispatches', { kind: 'brief' }],
      items: [['desk', 9], ['chair', 12.5], ['pigeon', 14.5], ['table', 19, { w: 30 }], ['papers', 20, { y: 11 }], ['candle', 22, { y: 11 }], ['hearth', 30], ['chest', 34.5], ['bed', 26, { up: true, col: '#3f6a5a' }], ['shelf', 31, { up: true }], ['cabinet', 34, { up: true }]], hang: [['board', 19, 34, { kind: 'map' }], ['chandelier', 12, 'ceil'], ['painting', 26, 36, { seed: 3 }], ['clock', 3.6, 0]] },
    council: { w: 32, h: 10, wall: 'plaster', rug: '#553623', windows: [6, 24], use: ['table', 'Lay a draft on the table', { kind: 'drafts' }],
      items: [['desk', 9], ['chair', 12.5], ['table', 16, { w: 44 }], ['papers', 18, { y: 11 }], ['candle', 20, { y: 11 }], ['chair', 14.8], ['cabinet', 27], ['plant', 29.5]], hang: [['painting', 16, 40, { seed: 0 }], ['portrait', 20, 40, { seed: 2 }], ['chandelier', 15, 'ceil'], ['clock', 3.6, 0]] },
    market: { w: 34, h: 10, wall: 'wood', floor: 'stone', windows: [6], use: ['scales', 'Open the cash ledger', { kind: 'score' }],
      items: [['counter', 9, { w: 46 }], ['scales', 11, { y: 16 }], ['sacks', 17], ['barrel', 20.5], ['barrel', 22], ['crate', 23.6], ['crate', 24.2, { y: 10 }], ['sacks', 26], ['shelf', 30, { kind: 'jar', h: 42 }]], hang: [['cups', 9.5, 38, { seed: 6 }], ['board', 17, 34, { kind: 'chart', seed: 1 }], ['chandelier', 14, 'ceil'], ['hanglamp', 24, 'ceil', { col: '#f2c94c' }]] },
    diwan: { w: 34, h: 10, wall: 'brick', rug: '#574382', windows: [6], use: ['board', 'Trace the route', { kind: 'ask', hallId: 'diwan' }],
      items: [['desk', 9], ['chair', 12.5], ['globe', 15], ['table', 17, { w: 28 }], ['papers', 18, { y: 11 }], ['luggage', 22], ['luggage', 24.6], ['cabinet', 27.5], ['plant', 30.5]], hang: [['board', 16, 34, { kind: 'map' }], ['chandelier', 14, 'ceil'], ['painting', 23, 40, { seed: 2 }], ['hanglamp', 26, 'ceil', { col: '#b48cff' }]] },
    tea: { w: 30, h: 10, wall: 'plaster', rug: '#2a6f6e', windows: [6, 14, 22], use: ['teatable', 'Sit down for tea', { kind: 'ask', hallId: 'tea' }],
      items: [['bonsai', 4], ['teatable', 9], ['teatable', 16, { col: '#b0413a' }], ['bonsai', 21.5], ['cabinet', 24], ['plant', 27]], hang: [['hanglamp', 9, 'ceil', { col: '#7de0c0' }], ['hanglamp', 15, 'ceil', { col: '#ffb0d0' }], ['hanglamp', 21, 'ceil', { col: '#7de0c0' }], ['cups', 23, 36, { tea: true, seed: 4 }], ['painting', 10.5, 40, { seed: 3 }]] },
    artists: { w: 34, h: 11, wall: 'plaster', windows: [6, 16], use: ['easel', 'Stand at the easel', { kind: 'ask', hallId: 'artists', mode: 'insane' }],
      items: [['desk', 9], ['chair', 12.5], ['easel', 15, { seed: 2 }], ['easel', 18.5, { seed: 5 }], ['bust', 22], ['table', 24, { w: 22 }], ['papers', 25, { y: 11 }], ['easel', 28, { seed: 7 }], ['crate', 31]], hang: [['painting', 21, 44, { seed: 1 }], ['painting', 24, 48, { seed: 2 }], ['painting', 27, 42, { seed: 0 }], ['chandelier', 14, 'ceil']] },
    maestro: { w: 36, h: 15, loft: 24, wall: 'plaster', rug: '#574382', windows: [6, 16], use: ['piano', 'Sit at the piano', { kind: 'ask', hallId: 'maestro' }],
      items: [['desk', 9], ['chair', 12.5], ['piano', 16], ['musicstand', 21.5], ['musicstand', 23.2], ['chair', 25], ['hearth', 28], ['plant', 33], ['bed', 26, { up: true, col: '#7a62a8' }], ['shelf', 31, { up: true, seed: 4 }]], hang: [['chandelier', 12, 'ceil'], ['portrait', 22, 44, { seed: 1, col: '#1c1c22' }], ['painting', 12, 40, { seed: 2 }], ['clock', 3.6, 0]] },
    citadel: { w: 36, h: 13, wall: 'stone', floor: 'stone', rug: '#3f5564', windows: [7], use: ['wartable', 'Stand at the war table', { kind: 'ask', hallId: 'citadel' }],
      items: [['desk', 10], ['chair', 13.5], ['rack', 16], ['wartable', 20.5], ['rack', 26], ['chest', 30], ['barrel', 33]], hang: [['banner', 14, 50, { col: '#5c7686' }], ['banner', 24.5, 54, { col: '#d9a441' }], ['banner', 30, 50, { col: '#5c7686' }], ['chandelier', 20, 'ceil'], ['candle', 4.5, 0], ['candle', 34.5, 0]] },
    vault: { w: 34, h: 10, wall: 'stone', floor: 'stone', windows: [], use: ['safe', 'Open the run ledger', { kind: 'runs' }],
      items: [['desk', 9], ['chair', 12.5], ['shelf', 15, { kind: 'scroll', h: 42 }], ['shelf', 18, { kind: 'scroll', h: 42, seed: 5 }], ['safe', 22], ['chest', 26], ['chest', 28.4], ['shelf', 30.5, { kind: 'scroll', h: 42, seed: 7 }]], hang: [['chandelier', 12, 'ceil'], ['chandelier', 24, 'ceil'], ['candle', 4.4, 0]] },
    recovery: { w: 28, h: 10, wall: 'wood', rug: '#553623', windows: [6], use: ['board', 'Follow the red string', { kind: 'ask', hallId: 'recovery' }],
      items: [['desk', 9], ['chair', 12.5], ['cot', 16], ['medkit', 20.5, { y: 14 }], ['cabinet', 20], ['crate', 23], ['plant', 25]], hang: [['board', 15.5, 34, { kind: 'pin' }], ['chandelier', 12, 'ceil'], ['clock', 3.6, 0]] },
    majlis: { w: 36, h: 13, wall: 'cream', floor: 'stone', rug: '#3f6a40', windows: [8, 26], use: ['rehal', 'Sit in council', { kind: 'ask', hallId: 'majlis', mode: 'honest' }],
      items: [['cushions', 10], ['cushions', 22, { col: '#3f6a40' }], ['rehal', 18], ['plant', 4.6], ['shelf', 31, { h: 42, seed: 12 }]], hang: [['mihrab', 16.5, 4], ['hanglamp', 11, 'ceil', { col: '#7de0c0' }], ['hanglamp', 18, 'ceil', { col: '#f2c94c' }], ['hanglamp', 25, 'ceil', { col: '#7de0c0' }], ['candle', 14.5, 0], ['candle', 21.5, 0]] },
    hanash: { w: 36, h: 15, loft: 22, wall: 'plaster', rug: '#b0413a', windows: [6, 16], use: ['table', 'Sit at the family table', { kind: 'ask', hallId: 'hanash' }],
      items: [['kitchen', 9], ['stove', 13], ['table', 17, { w: 30 }], ['chair', 15.6], ['chair', 21, {}], ['hearth', 26], ['cabinet', 31.5], ['bed', 24, { up: true }], ['bed', 29, { up: true, col: '#4f76a0' }], ['chest', 33.5, { up: true }]], hang: [['portrait', 18, 40, { seed: 1 }], ['portrait', 20.5, 40, { seed: 3, col: '#3f6a5a' }], ['chandelier', 14, 'ceil'], ['clock', 3.6, 0], ['painting', 12, 44, { seed: 1 }]] },
  };
  OQ.hasInterior = (id) => !!R[id];

  const WALLS = {
    plaster: (x, y, f) => (f - y < 18 ? tex.plankV(C('#7a5236'))(x, y) : f - y < 20 ? C('#4a3220') : tex.plaster(C('#d9c08e'))(x, y)),
    wood: (x, y) => tex.plankV(C('#8a6238'))(x, y),
    stone: (x, y) => tex.stone(C('#8e8e98'))(x, y),
    brick: (x, y, f) => (f - y < 16 ? tex.plankV(C('#6a4526'))(x, y) : tex.brick(C('#a8644a'))(x, y)),
    marble: (x, y, f) => (f - y < 12 ? tex.stone(C('#8a83a6'))(x, y) : tex.marble(C('#d9d4e6'))(x, y)),
    cream: (x, y, f) => { const d = Math.abs((x % 8) - 4) + Math.abs(((f - y) % 8) - 4); return f - y < 16 ? (d < 3 ? C('#f2c94c') : d < 5 ? C('#2f9a94') : C('#1f6a78')) : tex.stone(CREAM)(x, y); },
  };

  OQ.makeInterior = function (hall) {
    const r = R[hall.id]; if (!r) return null;
    const W = 110, H = 74, F = 46, X0 = Math.floor((W - r.w) / 2), X1 = X0 + r.w - 1, top = F - r.h;
    const tiles = new Uint8Array(W * H).fill(T.VOID), walls = new Uint8Array(W * H), sky = new Float32Array(W * H);
    const idx = (x, y) => y * W + x, floorY = F * TS, px = (t) => Math.round((X0 + t) * TS);
    for (let x = X0 - 1; x <= X1 + 1; x++) for (let y = top - 1; y <= F + 1; y++) {
      const shell = x < X0 || x > X1 || y < top || y >= F;
      tiles[idx(x, y)] = shell ? (y >= F ? (r.floor === 'stone' ? T.SBRICK : T.PLANK) : T.SBRICK) : T.AIR;
      if (!shell) walls[idx(x, y)] = 4;
    }
    const loftRow = r.loft ? F - 8 : null, loftY = r.loft ? loftRow * TS : null;
    if (r.loft) { for (let x = X0 + r.loft; x <= X1; x++) tiles[idx(x, loftRow)] = T.PLAT; for (let y = loftRow + 1; y < F; y++) tiles[idx(X0 + r.loft - 1, y)] = T.LADDER; tiles[idx(X0 + r.loft - 1, loftRow)] = T.PLAT; }
    // windows are real holes: the village sky shows through and daylight comes in
    for (const wx of r.windows || []) for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 3; dy++) { const i = idx(X0 + wx + dx, F - 6 + dy); walls[i] = 0; sky[i] = 1; }
    const objects = [], lights = [], inter = [], add = (cv, x, y, z) => objects.push({ cv, x: Math.round(x), y: Math.round(y), z: z || 1 });
    for (const wx of r.windows || []) add(K.window({ col: hall.hatCol || OQ.ROOF[hall.roof || 'red'][0] }), px(wx) - 4, (F - 6) * TS - 1, 0);
    if (r.rug) { const cv = K.rug({ w: Math.min(120, r.w * 4), col: r.rug }); add(cv, px(r.w / 2) - cv.width / 2, floorY - 2, 0); }
    // the way out
    add(K.door(), px(1), floorY - 30, 0);
    inter.push({ kind: 'exit', id: hall.id, x: px(1), y: floorY - 30, w: 20, h: 30, label: 'Go back outside' });
    // the case board, or the exhibit directory
    const nb = K.notice(); add(nb, px(5), floorY - 28 - 6, 0);
    inter.push({ kind: 'board', id: hall.id, x: px(5), y: floorY - 34, w: 24, h: 34,
      label: hall.exhibit ? 'Read the Nobel Hall directory' : 'Read the case board' });
    let useDone = false;
    const place = (name, xt, o, hang) => {
      o = o || {}; if (o.hidden) return;
      const cv = K[name](o), base = o.up ? loftY : floorY;
      let x = px(xt), y;
      if (hang && o.ceil) y = (o.up || !r.loft ? top : top) * TS; else y = base - cv.height - (o.y || 0);
      add(cv, x, y, hang ? 0 : 1);
      const L = LIT[name];
      if (name === 'painting' && hall.id === 'artists') inter.push({ kind: 'use', id: hall.id, view: { kind: 'village-gallery' }, x, y, w: cv.width, h: cv.height, label: 'Open the rotating gallery' });
      if (L) lights.push({ x: x + L[0], y: y + L[1], r: L[2], c: L[3] || (o.col ? C(o.col).map((v) => v / 255) : [1, 0.85, 0.6]), flame: L[4], bare: true });
      if (o.interaction) {
        const [label, view] = o.interaction;
        inter.push({ kind: 'use', id: view.id, view, x: x - 2, y: y - 2, w: cv.width + 4, h: cv.height + 4, label });
      }
      if (!useDone && r.use && r.use[0] === name) { useDone = true; inter.push({ kind: 'use', id: hall.id, view: r.use[2], x: x - 2, y: y - 2, w: cv.width + 4, h: cv.height + 4, label: r.use[1] }); }
    };
    for (const [name, xt, y, o] of r.hang || []) place(name, xt, Object.assign({}, o, y === 'ceil' ? { ceil: true } : { y }), true);
    for (const [name, xt, o] of r.items) place(name, xt, o, false);
    if (r.loft) lights.push({ x: px(r.loft + 6), y: loftY - 30, r: 90, c: [1, 0.85, 0.6], flame: true });
    objects.sort((a, b) => a.z - b.z);
    // light fields
    const always = new Float32Array(W * H * 3), night = new Float32Array(W * H * 3);
    for (const L of lights) { const tr = Math.ceil(L.r / TS), cx = L.x / TS, cy = L.y / TS; for (let y = Math.max(0, Math.floor(cy - tr)); y <= Math.min(H - 1, Math.ceil(cy + tr)); y++) for (let x = Math.max(0, Math.floor(cx - tr)); x <= Math.min(W - 1, Math.ceil(cx + tr)); x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (L.r / TS); if (d >= 1) continue; const f = (1 - d) * (1 - d) * 1.15, i = idx(x, y) * 3; always[i] = Math.max(always[i], L.c[0] * f); always[i + 1] = Math.max(always[i + 1], L.c[1] * f); always[i + 2] = Math.max(always[i + 2], L.c[2] * f); } }
    for (let pass = 0; pass < 2; pass++) { for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const i = idx(x, y); if (tiles[i] === T.VOID) continue; sky[i] = Math.max(sky[i], sky[i - 1] - 0.12, sky[i - W] - 0.12); } for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x >= 0; x--) { const i = idx(x, y); if (tiles[i] === T.VOID) continue; sky[i] = Math.max(sky[i], sky[i + 1] - 0.12, sky[i + W] - 0.12); } }
    const surf = new Int16Array(W).fill(H);
    const wallFn = WALLS[r.wall] || WALLS.plaster;
    const keeperX = px(r.items[0][0] === 'desk' || r.items[0][0] === 'counter' || r.items[0][0] === 'kitchen' ? r.items[0][1] + 1.2 : 12);
    const keeperIdx = OQ.rosterOf(hall.id).findIndex((e) => e.n === OQ.KEEPER[hall.id]);
    const world = { W, H, tiles, walls, surf, noGrass: new Uint8Array(W), slots: [], halls: [], rooms: [], objects, lights, inter, ponds: [], sky, always, night, pxW: W * TS, pxH: H * TS, interior: hall.id, baseLight: 0.8, focus: { x: X0 * TS, y: top * TS, w: r.w * TS, h: r.h * TS },
      wallTex: (wx, wy) => wallFn(wx, wy, floorY), plates: [{ text: hall.name, x: px(r.w / 2), y: top * TS + 3 }],
      spawn: { x: px(3.6), y: floorY - 24 }, npcSpecs: [{ hall, gy: floorY, door: { x: keeperX - 8, w: 0 }, x: keeperX, lo: keeperX - 3, hi: keeperX + 10, who: keeperIdx >= 0 ? keeperIdx : undefined, look: OQ.KEEPER[hall.id] || null }] };
    if (hall.exhibit) world.npcSpecs = [];
    else if (hall.id === 'hanash') {
      const idx = (n) => OQ.rosterOf('hanash').findIndex((e) => e.n === n);
      world.npcSpecs[0].who = idx('Samira Hanash'); world.npcSpecs[0].pal = { shirt: '#b0413a', hair: '#2a1c14', skin: '#d9a273', longHair: true, apron: '#f3ead8', pants: '#4a3a2a' };
      for (const [n, xt, up, pal] of [['Nadim Hanash', 19.5, false, { shirt: '#3f6a5a', hair: '#1c1c22', skin: '#d9a273', beard: '#1c1c22', scarf: '#d9a441', pants: '#3a3028' }], ['Karim Hanash', 29.5, false, { shirt: '#5c7686', hair: '#4a3220', skin: '#a8703f', hat: 'cap', hatCol: '#553623', apron: '#8a6238', pants: '#3a3f5a' }], ['Lina Hanash', 26.5, true, { shirt: '#8a7ab4', hair: '#2a1c14', skin: '#f0c8a0', longHair: true, pants: '#3a3f5a' }], ['Yara Hanash', 23.5, false, { shirt: '#e0a83a', hair: '#6a4526', skin: '#d9a273', longHair: true, pants: '#7a3b32' }]]) {
        const x = px(xt), gy = up ? loftY : floorY;
        world.npcSpecs.push({ hall, gy, door: { x: x - 8, w: 0 }, x, lo: x - 6, hi: x + 8, pal, who: idx(n), look: n });
        inter.push({ kind: 'talk', id: hall.id, who: idx(n), x: x - 6, y: gy - 32, w: 26, h: 32, label: 'Talk to ' + n });
      }
    }
    else if (hall.id !== 'majlis') {
      // everyone registered in this hall who is not the keeper gets a body, up to eight; the rest are on the hall's board
      const ros = OQ.rosterOf(hall.id), folk = ros.map((e, i) => [e, i]).filter(([e]) => e.n !== OQ.KEEPER[hall.id] && e.kind !== 'council').slice(0, 8);
      const SH = ['#b9523c', '#4f76a0', '#5f8f5a', '#cfa94e', '#7a62a8', '#3f9a94', '#e8dcc0', '#7a3b32', '#2a2a3a', '#c9773f'], HR = ['#2a1c14', '#4a3220', '#1c1c22', '#6a4526', '#c9c2b0', '#8a5a2a'], SK = ['#f0c8a0', '#d9a273', '#a8703f', '#7a4a2a'];
      const spread = Math.max(2.4, (r.w - 12) / Math.max(1, folk.length));
      folk.forEach(([e, i], k) => {
        const s = hall.seed * 31 + i * 17, up = r.loft && k % 3 === 2, lo0 = up ? r.loft + 2 : 9, hi0 = r.w - 3;
        const x = px(lo0 + ((k + 0.5) / folk.length) * (hi0 - lo0)), gy = up ? loftY : floorY;
        const pal = { shirt: SH[s % SH.length], hair: HR[(s >> 2) % HR.length], skin: SK[(s >> 1) % 4], style: s % 4, longHair: s % 5 === 1, beard: s % 7 === 2 ? HR[(s >> 2) % HR.length] : null, scarf: s % 6 === 3 ? SH[(s + 3) % SH.length] : null, pants: ['#3a3f5a', '#4a3a2a', '#2c3350', '#5a4a3a'][s % 4] };
        world.npcSpecs.push({ hall, gy, door: { x: x - 8, w: 0 }, x, lo: x - 4, hi: x + 6, pal, who: i, look: e.n });
        inter.push({ kind: 'talk', id: hall.id, who: i, x: x - 5, y: gy - 32, w: 24, h: 32, label: e.kind === 'lens' ? 'Talk with the bearer of the ' + e.n : 'Talk to ' + e.n });
      });
    }
    if (!hall.exhibit) inter.push({ kind: 'talk', id: hall.id, who: world.npcSpecs[0].who, x: keeperX - 6, y: floorY - 32, w: 26, h: 32, label: 'Talk to ' + OQ.keeperName(hall), npc: true });
    world.tile = (tx, ty) => (tx < 0 || tx >= W || ty < 0 || ty >= H ? T.VOID : tiles[ty * W + tx]);
    world.solid = (tx, ty) => !!OQ.SOLID[world.tile(tx, ty)];
    world.hallRec = () => null;
    OQ.renderChunks(world);
    return world;
  };
})();
