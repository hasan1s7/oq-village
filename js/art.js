// OQ Village art: every building, tree, prop and villager is painted here, pixel by pixel.
// Painters return { cv, ox, ... } where the sprite's bottom edge sits on the ground line.
(function () {
  const OQ = window.OQ;
  const { Buf, C, sh, mix, hash, tex } = OQ;

  const INK = C('#1d1410');
  const TIMBER = C('#6b4a2f'), TIMBER_D = C('#4a3220'), PLASTER = C('#e5ca97'), PLASTER_W = C('#ece0c6');
  const BRICK = C('#a8644a'), STONE = C('#9c9ca6'), STONE_W = C('#b7a98e'), WOOD = C('#8f6238'), WOOD_D = C('#6a4526');
  const GLASS = C('#3f6f8f'), GLASS_HI = C('#9fd3ea'), GLASS_LO = C('#2c4f6b'), GOLD = C('#f2c94c'), IRON = C('#3b3f48');
  OQ.ROOF = {
    red: ['#b9523c', '#dd7d5c', '#82331f'], terra: ['#c9773f', '#e6a064', '#96532a'], blue: ['#4f76a0', '#7fa3c8', '#34547a'],
    purple: ['#7a62a8', '#a48fd0', '#574382'], green: ['#5f8f5a', '#8cba7e', '#3f6a40'], brown: ['#7a5238', '#a07550', '#553623'],
    straw: ['#cfa94e', '#ecd07c', '#9c7a30'], slate: ['#5c7686', '#8aa3b0', '#3f5564'], lav: ['#8a7ab4', '#b3a6d6', '#655690'],
    teal: ['#3f9a94', '#74c7bd', '#2a6f6e'],
  };
  const roofCols = (k) => (OQ.ROOF[k] || OQ.ROOF.red).map(C);

  // ---- shared parts ----------------------------------------------------------
  function mkWindow(b, x, y, w, h, o) {
    o = o || {};
    const fr = o.frame || TIMBER_D;
    b.rect(x - 1, y - 1, w + 2, h + 2, fr);
    b.rect(x, y, w, h, (px, py) => ((px - x) + (py - y) < 4 ? GLASS_HI : py - y > h - 3 ? GLASS_LO : GLASS));
    if (o.arch) { b.set(x, y, fr); b.set(x + w - 1, y, fr); b.set(x + 1, y, fr); b.set(x + w - 2, y, fr); b.set(x, y + 1, fr); b.set(x + w - 1, y + 1, fr); }
    if (!o.plain) { b.rect(x + ((w / 2) | 0), y, 1, h, fr); b.rect(x, y + ((h * 0.45) | 0), w, 1, fr); }
    b.rect(x - 2, y + h + 1, w + 4, 1, o.sill || sh(fr, 1.7));
    if (o.shutter) {
      const s = tex.plankV(o.shutter);
      b.rect(x - 4, y, 3, h, s); b.rect(x + w + 1, y, 3, h, s);
      b.rect(x - 4, y + 2, 3, 1, sh(o.shutter, 0.6)); b.rect(x + w + 1, y + 2, 3, 1, sh(o.shutter, 0.6));
    }
    if (o.box) {
      b.rect(x - 1, y + h + 2, w + 2, 2, C('#5a3a25'));
      for (let i = 0; i < w + 2; i++) {
        const r = hash(x + i, y, 31);
        b.set(x - 1 + i, y + h + 1, r < 0.5 ? C('#4f9a3d') : C('#6fc04f'));
        if (r > 0.6) b.set(x - 1 + i, y + h, o.box);
      }
    }
    return { x, y, w, h };
  }
  function mkDoor(b, x, y, w, h, o) {
    o = o || {};
    const col = o.col || C('#6e4a2e'), fr = o.frame || TIMBER_D;
    b.rect(x - 1, y - 1, w + 2, h + 1, fr);
    b.rect(x, y, w, h, tex.plankV(col));
    if (o.arch !== false) {
      b.set(x, y, fr); b.set(x + 1, y, fr); b.set(x, y + 1, fr);
      b.set(x + w - 1, y, fr); b.set(x + w - 2, y, fr); b.set(x + w - 1, y + 1, fr);
    }
    b.rect(x, y + 4, w, 1, IRON); b.rect(x, y + h - 5, w, 1, IRON);
    if (o.double) b.rect(x + ((w / 2) | 0), y, 1, h, sh(col, 0.5));
    b.set(x + w - 3, y + ((h / 2) | 0), GOLD); b.set(x + w - 3, y + ((h / 2) | 0) + 1, sh(GOLD, 0.7));
    return { x, y, w, h };
  }
  // trapezoid roof, lit from the top left
  function roof(b, cx, yTop, topHalf, botHalf, h, cols, kind) {
    const t = kind === 'thatch' ? tex.thatch(cols) : tex.shingle(cols);
    for (let j = 0; j < h; j++) {
      const half = Math.round(topHalf + (botHalf - topHalf) * (j / Math.max(1, h - 1)));
      for (let i = -half; i < half; i++) {
        let c = t(cx + i, yTop + j);
        if (j < 2) c = mix(c, cols[1], 0.7);
        if (j >= h - 2) c = sh(c, 0.72);
        if (i < -half + 2) c = mix(c, cols[1], 0.5);
        if (i > half - 3) c = sh(c, 0.78);
        b.set(cx + i, yTop + j, c);
      }
    }
  }
  function cone(b, cx, yTop, half, h, cols) {
    const t = tex.shingle(cols);
    for (let j = 0; j < h; j++) {
      const hw = Math.max(1, Math.round((half * (j + 1)) / h));
      for (let i = -hw; i < hw; i++) {
        let c = t(cx + i, yTop + j);
        if (i < -hw * 0.3) c = mix(c, cols[1], 0.45);
        if (i > hw * 0.45) c = sh(c, 0.74);
        if (j >= h - 2) c = sh(c, 0.75);
        b.set(cx + i, yTop + j, c);
      }
    }
  }
  function flag(b, x, yTop, col) {
    b.rect(x, yTop, 1, 12, IRON);
    b.set(x, yTop - 1, GOLD);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) if (!(i > 5 && j === 2)) b.set(x + 1 + i, yTop + 1 + j + (i > 3 ? 1 : 0), j < 1 ? sh(col, 1.2) : col);
  }
  function chimney(b, x, yBase, h) {
    b.rect(x, yBase - h, 8, h, tex.brick(C('#9a5a44')));
    b.rect(x - 1, yBase - h - 2, 10, 2, C('#6f6f78'));
    b.shade(x + 5, yBase - h, 3, h, 0.8);
    return { x: x + 4, y: yBase - h - 3 };
  }
  function lantern(b, x, y) {
    b.rect(x, y, 4, 1, IRON); b.rect(x + 3, y, 1, 3, IRON);
    b.rect(x + 2, y + 3, 3, 4, C('#e8b548')); b.set(x + 3, y + 4, C('#fff3b0'));
    b.rect(x + 2, y + 2, 3, 1, IRON); b.rect(x + 2, y + 7, 3, 1, IRON);
    return { x: x + 3, y: y + 5 };
  }
  function wallFill(b, x, y, w, h, style, tint) {
    if (style === 'brick') b.rect(x, y, w, h, tex.brick(tint || BRICK));
    else if (style === 'stone') b.rect(x, y, w, h, tex.stone(tint || STONE));
    else if (style === 'wood') b.rect(x, y, w, h, tex.plankV(tint || WOOD));
    else {
      b.rect(x, y, w, h, tex.plaster(tint || PLASTER));
      const n = Math.max(2, Math.round(w / 28)), step = (w - 4) / n, tm = tex.plankV(TIMBER);
      const mid = y + Math.round(h * 0.46);
      for (let k = 0; k <= n; k++) b.rect(Math.round(x + k * step), y, 4, h, tm);
      b.rect(x, y, w, 3, tex.plankH(TIMBER)); b.rect(x, mid, w, 3, tex.plankH(TIMBER));
      for (let k = 0; k < n; k++) {
        const x0 = Math.round(x + k * step) + 4, x1 = Math.round(x + (k + 1) * step) - 1;
        if ((k + (w & 1)) % 2 === 0) { b.line(x0, mid - 1, x1, y + 3, TIMBER); b.line(x0, mid - 2, x1 - 1, y + 3, TIMBER); }
        else { b.line(x0, y + 3, x1, mid - 1, TIMBER); b.line(x0 + 1, y + 3, x1, mid - 2, TIMBER); }
      }
    }
    b.shade(x + w - Math.round(w * 0.14), y, Math.round(w * 0.14), h, 0.88);
  }
  function foundation(b, x, y, w, h) {
    b.rect(x - 1, y, w + 2, h, tex.stone(C('#7d7a78')));
    b.rect(x - 1, y, w + 2, 1, C('#a8a49c'));
  }

  // ---- buildings -------------------------------------------------------------
  const B = {};

  B.house = function (hall) {
    const w = hall.wpx, s = hall.seed, cols = roofCols(hall.roof);
    const bodyH = 48 + (s % 3) * 4, roofH = 30, over = 7, towerUp = hall.tower ? 34 : 0;
    const W = w + over * 2, H = bodyH + roofH + 18 + towerUp, top = H - bodyH;
    const b = new Buf(W, H), out = { windows: [], lights: [] };
    const annex = hall.annex ? 28 : 0, tw = hall.tower ? 30 : 0;
    const bx = over + tw * 0.4, bw = w - annex - tw * 0.4;
    wallFill(b, bx | 0, top, bw | 0, bodyH, hall.wall);
    foundation(b, bx | 0, H - 5, bw | 0, 5);
    const cx = Math.round(bx + bw / 2);
    roof(b, cx, top - roofH, Math.max(14, bw / 2 - roofH * 0.8), bw / 2 + over, roofH, cols, hall.roof === 'straw' ? 'thatch' : '');
    b.shade(bx | 0, top, bw | 0, 3, 0.7);
    // bays: one door, the rest windows
    const bays = Math.max(3, Math.round(bw / 30)), bayW = bw / bays, doorBay = 1 + (s % (bays - 1 || 1));
    const shut = cols[0], boxCol = [C('#e85a6a'), C('#f2c94c'), C('#f08fc0'), C('#ffffff')][s % 4];
    for (let k = 0; k < bays; k++) {
      const mx = Math.round(bx + (k + 0.5) * bayW);
      if (k === doorBay || (bays === 3 && k === 1 && doorBay > 2)) {
        out.door = mkDoor(b, mx - 7, H - 5 - 24, 14, 24, { col: [C('#6e4a2e'), C('#3f6a5a'), C('#7a3b32'), C('#4a5a80')][s % 4] });
        b.rect(mx - 9, H - 5, 18, 2, C('#b0aca4')); b.rect(mx - 11, H - 3, 22, 3, C('#8f8b84'));
        const L = lantern(b, mx + 9, H - 34); out.lights.push({ x: L.x, y: L.y, r: 46, c: [1, 0.78, 0.42], night: true });
      } else {
        out.windows.push(mkWindow(b, mx - 6, top + 15, 11, 13, { shutter: hall.wall === 'timber' || s % 2 ? shut : null, box: k % 2 ? boxCol : null }));
      }
    }
    if (!out.door) out.door = mkDoor(b, cx - 7, H - 29, 14, 24, {});
    // dormer
    if (bw > 70) {
      const dx = cx + (s % 2 ? -18 : 16), dy = top - roofH + 11;
      b.rect(dx - 6, dy, 12, 11, tex.plaster(PLASTER_W));
      roof(b, dx, dy - 6, 1, 9, 7, cols);
      out.windows.push(mkWindow(b, dx - 3, dy + 3, 6, 6, { plain: true }));
    }
    const ch = chimney(b, Math.round(bx + bw * (s % 2 ? 0.74 : 0.2)), top - roofH + 12, 16 + (s % 3) * 2);
    out.smoke = ch;
    if (annex) {
      const ax = Math.round(bx + bw), ah = 30;
      b.rect(ax, H - ah, annex, ah, tex.plankV(WOOD));
      foundation(b, ax, H - 4, annex, 4);
      for (let j = 0; j < 10; j++) b.rect(ax - 2, H - ah - 10 + j, Math.round(4 + ((annex + 2) * (j + 1)) / 10), 1, tex.shingle(cols));
      out.windows.push(mkWindow(b, ax + 9, H - 22, 9, 9, {}));
      b.shade(ax, H - ah, 3, ah, 0.75);
    }
    if (tw) {
      const tx = over - 2, th = bodyH + 26, ty = H - th;
      wallFill(b, tx, ty, tw, th, hall.wall === 'timber' ? 'stone' : hall.wall, hall.wall === 'timber' ? STONE_W : null);
      foundation(b, tx, H - 5, tw, 5);
      cone(b, tx + tw / 2, ty - 26, tw / 2 + 5, 26, cols);
      b.shade(tx, ty, tw, 3, 0.7);
      out.windows.push(mkWindow(b, tx + tw / 2 - 4, ty + 10, 7, 12, { arch: true, frame: C('#55493e') }));
      out.windows.push(mkWindow(b, tx + tw / 2 - 4, ty + 38, 7, 10, { arch: true, frame: C('#55493e') }));
      flag(b, Math.round(tx + tw / 2), ty - 39, cols[1]);
    }
    b.outline(INK);
    return Object.assign(out, { b, ox: -over });
  };

  B.wide = function (hall) {
    const w = hall.wpx, cols = roofCols(hall.roof), over = 8, bodyH = 58, roofH = 30;
    const W = w + over * 2, H = bodyH + roofH + 46, top = H - bodyH, b = new Buf(W, H), out = { windows: [], lights: [] };
    b.rect(over, top, w, bodyH, tex.plaster(PLASTER));
    b.rect(over, top + bodyH - 22, w, 22, tex.stone(STONE_W));
    b.rect(over, top + bodyH - 23, w, 2, tex.plankH(TIMBER));
    for (let k = 0; k <= 8; k++) b.rect(Math.round(over + (k * (w - 4)) / 8), top, 4, bodyH - 22, tex.plankV(TIMBER));
    b.rect(over, top, w, 3, tex.plankH(TIMBER));
    b.shade(over + w - 22, top, 22, bodyH, 0.88);
    foundation(b, over, H - 4, w, 4);
    const cx = over + w / 2;
    roof(b, cx, top - roofH, w / 2 - 22, w / 2 + over, roofH, cols);
    b.shade(over, top, w, 3, 0.7);
    // arched windows
    for (let k = 0; k < 8; k++) {
      if (k === 3 || k === 4) continue;
      const mx = Math.round(over + ((k + 0.5) * (w - 4)) / 8) + 2;
      out.windows.push(mkWindow(b, mx - 4, top + 8, 9, 20, { arch: true }));
    }
    // great door with stone surround and banners
    b.rect(cx - 15, H - 42, 30, 38, tex.stone(C('#c2b79f')));
    b.rect(cx - 3, H - 45, 6, 4, C('#d8cdb2'));
    out.door = mkDoor(b, cx - 11, H - 38, 22, 34, { double: true, col: C('#5c3a24') });
    b.rect(cx - 17, H - 4, 34, 2, C('#b0aca4')); b.rect(cx - 20, H - 2, 40, 2, C('#8f8b84'));
    for (const sx of [-27, 20]) {
      const x0 = Math.round(cx + sx);
      b.rect(x0, top + 6, 8, 1, IRON);
      for (let j = 0; j < 22; j++) for (let i = 0; i < 7; i++) if (!(j > 18 && Math.abs(i - 3) < j - 18)) b.set(x0 + i, top + 7 + j, i === 0 ? cols[1] : i === 6 ? cols[2] : cols[0]);
      // wedge mark: a stylus pressed into clay
      for (let j = 0; j < 5; j++) b.rect(x0 + 3 - (j < 2 ? 1 : 0), top + 12 + j, j < 2 ? 3 : 1, 1, GOLD);
      b.rect(x0 + 2, top + 19, 3, 1, GOLD);
    }
    for (const sx of [-34, 30]) { const L = lantern(b, Math.round(cx + sx), H - 40); out.lights.push({ x: L.x, y: L.y, r: 50, c: [1, 0.78, 0.42], night: true }); }
    // dormers
    for (const dxr of [-0.3, 0.3]) {
      const dx = Math.round(cx + dxr * w), dy = top - roofH + 12;
      b.rect(dx - 6, dy, 12, 11, tex.plaster(PLASTER_W)); roof(b, dx, dy - 6, 1, 9, 7, cols);
      out.windows.push(mkWindow(b, dx - 3, dy + 3, 6, 6, { plain: true }));
    }
    // bell tower
    const tx = Math.round(cx - 13), ty = top - roofH - 22;
    b.rect(tx, ty, 26, 44, tex.stone(STONE_W)); b.shade(tx + 20, ty, 6, 44, 0.85);
    b.rect(tx - 1, ty + 18, 28, 2, C('#cfc4aa'));
    b.rect(tx + 8, ty + 4, 10, 11, INK); b.rect(tx + 10, ty + 7, 6, 6, C('#d9a441')); b.rect(tx + 12, ty + 13, 2, 2, C('#8a6a2a'));
    b.rect(tx + 8, ty + 23, 10, 10, C('#d6c08e')); for (let k = 0; k < 3; k++) b.rect(tx + 10, ty + 25 + k * 3, 6 - k, 1, C('#7a5a3a'));
    cone(b, cx, ty - 20, 18, 20, cols);
    b.rect(Math.round(cx), ty - 27, 1, 7, IRON); b.rect(Math.round(cx) - 1, ty - 29, 3, 3, GOLD);
    out.smoke = chimney(b, Math.round(over + w * 0.86), top - roofH + 14, 16);
    b.outline(INK);
    return Object.assign(out, { b, ox: -over });
  };

  B.dome = function (hall) {
    const w = hall.wpx, W = w + 12, H = 104, b = new Buf(W, H), out = { windows: [], lights: [] }, cols = roofCols(hall.roof);
    const cx = W / 2, bw = w - 20, bx = Math.round(cx - bw / 2), top = 56;
    const st = tex.stone(STONE);
    b.rect(bx, top, bw, H - top, (x, y) => sh(st(x, y), 0.78 + 0.26 * Math.cos(((x - cx) / (bw / 2)) * 1.2)));
    b.rect(bx - 2, top - 3, bw + 4, 4, C('#c4c4cc')); b.rect(bx - 2, top + 1, bw + 4, 1, C('#74747e'));
    foundation(b, bx - 2, H - 5, bw + 4, 5);
    // dome with ribs
    b.disc(cx, top - 3, bw / 2 - 2, 42, (x, y, u, v) => {
      if (v > 0) return null;
      let c = mix(cols[0], cols[1], OQ.clamp(-u * 0.5 - v * 0.5, 0, 1));
      if (u > 0.35) c = sh(c, 0.8);
      const rib = Math.abs(((u * 3.2) % 1 + 1) % 1 - 0.5);
      if (rib < 0.06) c = sh(c, 0.72);
      if (((y % 9) + 9) % 9 === 0) c = sh(c, 0.86);
      return c;
    });
    // slit and telescope
    b.rect(cx - 5, top - 44, 10, 40, C('#16202e'));
    for (let k = 0; k < 30; k++) { const x = cx - 2 + k * 0.75, y = top - 16 - k * 0.95; b.rect(x, y, 4, 4, k > 26 ? C('#9fd3ea') : k % 9 === 0 ? C('#8a6a2a') : C('#c99a3c')); }
    out.door = mkDoor(b, Math.round(cx - 7), H - 29, 14, 24, { col: C('#3d4f6e') });
    b.rect(cx - 10, H - 5, 20, 2, C('#b0aca4')); b.rect(cx - 12, H - 3, 24, 3, C('#8f8b84'));
    for (const dx of [-26, 20]) { b.disc(cx + dx + 3, top + 18, 5, 5, IRON); b.disc(cx + dx + 3, top + 18, 3.6, 3.6, (x, y, u, v) => (u + v < -0.3 ? GLASS_HI : GLASS)); out.windows.push({ x: cx + dx, y: top + 15, w: 7, h: 7 }); }
    const L = lantern(b, Math.round(cx + 9), H - 34); out.lights.push({ x: L.x, y: L.y, r: 46, c: [0.6, 0.8, 1], night: true });
    b.outline(INK);
    return Object.assign(out, { b, ox: -6 });
  };

  B.castle = function (hall) {
    const w = hall.wpx, vault = hall.id === 'vault', cols = roofCols(hall.roof);
    const W = w + 12, H = vault ? 96 : 128, b = new Buf(W, H), out = { windows: [], lights: [] };
    const st = tex.stone(vault ? C('#84848e') : C('#a2a2aa'));
    const kx = 20, kw = W - 40, ktop = vault ? 40 : 58;
    b.rect(kx, ktop, kw, H - ktop, st);
    for (let x = kx; x < kx + kw; x += 12) b.rect(x, ktop - 5, 7, 5, st);
    b.shade(kx + kw - 14, ktop, 14, H - ktop, 0.86); b.shade(kx, ktop, kw, 2, 0.75);
    for (const side of [0, 1]) {
      const tx = side ? W - 32 : 6, tw = 26, ttop = vault ? 26 : 34;
      b.rect(tx, ttop, tw, H - ttop, st);
      b.rect(tx - 2, ttop, tw + 4, 4, sh(STONE, 1.15));
      for (let x = tx - 2; x < tx + tw + 2; x += 10) b.rect(x, ttop - 5, 6, 5, st);
      b.shade(tx + tw - 7, ttop, 7, H - ttop, 0.82);
      b.rect(tx + tw / 2 - 1, ttop + 14, 2, 9, C('#16161c')); b.rect(tx + tw / 2 - 2, ttop + 17, 4, 2, C('#16161c'));
      b.rect(tx + tw / 2 - 1, ttop + 40, 2, 9, C('#16161c'));
      if (!vault) { cone(b, tx + tw / 2, ttop - 28, tw / 2 + 4, 24, cols); flag(b, Math.round(tx + tw / 2), ttop - 40, side ? C('#d9a441') : cols[1]); }
      else { b.rect(tx + 4, ttop + 30, tw - 8, 3, IRON); }
    }
    foundation(b, 5, H - 5, W - 10, 5);
    const cx = W / 2;
    if (vault) {
      b.disc(cx, H - 24, 17, 17, C('#3a3f4a'));
      b.disc(cx, H - 24, 15, 15, (x, y, u, v) => mix(C('#7d8794'), C('#c3ccd6'), OQ.clamp(-u * 0.6 - v * 0.6 + 0.3, 0, 1)));
      b.disc(cx, H - 24, 9, 9, C('#5a6370')); b.disc(cx, H - 24, 7, 7, C('#98a3b0'));
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; b.rect(cx + Math.cos(a) * 12 - 1, H - 24 + Math.sin(a) * 12 - 1, 2, 2, C('#2c3038')); b.line(cx, H - 24, cx + Math.cos(a) * 6, H - 24 + Math.sin(a) * 6, C('#3a3f4a')); }
      b.rect(cx - 1, H - 25, 3, 3, GOLD);
      out.door = { x: Math.round(cx - 15), y: H - 40, w: 30, h: 36 };
      b.rect(kx + 6, ktop + 6, kw - 12, 3, IRON); for (let x = kx + 8; x < kx + kw - 8; x += 9) b.set(x, ktop + 7, C('#aeb6c0'));
    } else {
      b.rect(cx - 13, H - 38, 26, 34, C('#5a5a62'));
      b.rect(cx - 11, H - 36, 22, 32, C('#15151b'));
      b.set(cx - 11, H - 36, C('#5a5a62')); b.set(cx + 10, H - 36, C('#5a5a62')); b.set(cx - 10, H - 36, C('#5a5a62')); b.set(cx + 9, H - 36, C('#5a5a62')); b.set(cx - 11, H - 35, C('#5a5a62')); b.set(cx + 10, H - 35, C('#5a5a62'));
      for (let x = cx - 9; x < cx + 11; x += 4) b.rect(x, H - 36, 1, 22, C('#6c7078'));
      for (let y = H - 32; y < H - 14; y += 5) b.rect(cx - 11, y, 22, 1, C('#6c7078'));
      out.door = { x: Math.round(cx - 11), y: H - 36, w: 22, h: 32 };
      // banner
      for (let j = 0; j < 20; j++) for (let i = 0; i < 9; i++) if (!(j > 16 && Math.abs(i - 4) < j - 16)) b.set(cx - 4 + i, ktop + 6 + j, i === 0 ? cols[1] : i === 8 ? cols[2] : cols[0]);
      b.rect(cx - 1, ktop + 11, 3, 6, GOLD); b.rect(cx - 2, ktop + 13, 5, 2, GOLD);
      for (const dx of [-26, 22]) { b.rect(cx + dx, ktop + 14, 3, 10, C('#16161c')); out.windows.push({ x: cx + dx, y: ktop + 14, w: 3, h: 10 }); }
    }
    for (const dx of [-22, 18]) { const L = lantern(b, Math.round(cx + dx), H - 42); out.lights.push({ x: L.x, y: L.y, r: 48, c: [1, 0.7, 0.35], night: true }); }
    b.outline(INK);
    return Object.assign(out, { b, ox: -6 });
  };

  B.mosque = function (hall) {
    const w = hall.wpx, W = w + 12, H = 132, b = new Buf(W, H), out = { windows: [], lights: [] }, cols = roofCols(hall.roof);
    const bx = 8, bw = w - 26, top = 72, cx = bx + bw / 2, cream = C('#e6d6b0');
    b.rect(bx, top, bw, H - top, tex.stone(cream)); b.shade(bx + bw - 12, top, 12, H - top, 0.88);
    for (let x = bx; x < bx + bw; x += 6) { b.rect(x + 1, top - 3, 4, 3, cream); b.rect(x + 2, top - 5, 2, 2, cream); }
    // tile band
    for (let x = bx; x < bx + bw; x++) for (let j = 0; j < 6; j++) { const d = Math.abs(((x - bx) % 8) - 4) + Math.abs(j - 3); b.set(x, top + 5 + j, d < 3 ? C('#f2c94c') : d < 5 ? C('#2f9a94') : C('#1f6a78')); }
    b.rect(bx, top + 4, bw, 1, C('#8a7a52')); b.rect(bx, top + 11, bw, 1, C('#8a7a52'));
    foundation(b, bx, H - 4, bw, 4);
    // drum + dome
    b.rect(cx - 20, top - 12, 40, 10, tex.stone(C('#d8c79e'))); b.rect(cx - 21, top - 13, 42, 2, C('#f0e4c2'));
    b.disc(cx, top - 14, 22, 30, (x, y, u, v) => {
      if (v > 0) return null;
      let c = mix(cols[0], cols[1], OQ.clamp(-u * 0.55 - v * 0.45, 0, 1));
      if (u > 0.4) c = sh(c, 0.78);
      if (Math.abs(((u * 2.5) % 1 + 1) % 1 - 0.5) < 0.07) c = sh(c, 0.8);
      return c;
    });
    b.rect(cx, top - 54, 1, 10, GOLD); b.disc(cx + 0.5, top - 57, 3, 3, GOLD); b.disc(cx + 2, top - 58, 2.4, 2.4, null); b.clear(cx + 2, top - 58); b.clear(cx + 3, top - 58); b.clear(cx + 2, top - 59); b.clear(cx + 3, top - 57);
    // pointed door
    const dw = 16, dh = 30, dx = Math.round(cx - dw / 2), dy = H - 4 - dh;
    b.rect(dx - 3, dy - 4, dw + 6, dh + 4, C('#c9b684'));
    b.rect(dx, dy, dw, dh, tex.plankV(C('#4a3a2a')));
    for (let j = 0; j < 6; j++) { b.rect(dx, dy + j, 6 - j > 0 ? Math.max(0, 5 - j) : 0, 1, C('#c9b684')); b.rect(dx + dw - Math.max(0, 5 - j), dy + j, Math.max(0, 5 - j), 1, C('#c9b684')); }
    b.rect(dx + dw / 2, dy + 2, 1, dh - 2, sh(C('#4a3a2a'), 0.5)); b.set(dx + dw / 2 - 2, dy + 16, GOLD); b.set(dx + dw / 2 + 2, dy + 16, GOLD);
    out.door = { x: dx, y: dy, w: dw, h: dh };
    for (const k of [-1, 1]) for (const m of [1, 2]) {
      const wx = Math.round(cx + k * (10 + m * 15)) - 4;
      if (wx < bx + 2 || wx + 8 > bx + bw - 2) continue;
      b.rect(wx - 1, top + 18, 10, 18, C('#c9b684'));
      b.rect(wx, top + 19, 8, 16, (x, y) => ((x + y) % 3 === 0 ? C('#6a5a3a') : GLASS));
      b.set(wx, top + 19, C('#c9b684')); b.set(wx + 7, top + 19, C('#c9b684')); b.set(wx + 1, top + 19, C('#c9b684')); b.set(wx + 6, top + 19, C('#c9b684')); b.set(wx, top + 20, C('#c9b684')); b.set(wx + 7, top + 20, C('#c9b684'));
      out.windows.push({ x: wx, y: top + 19, w: 8, h: 16 });
    }
    // minaret
    const mx = W - 22, mw = 12, mtop = 30;
    b.rect(mx, mtop, mw, H - mtop, tex.stone(cream)); b.shade(mx + mw - 4, mtop, 4, H - mtop, 0.82);
    b.rect(mx - 4, mtop + 26, mw + 8, 3, C('#f0e4c2')); for (let x = mx - 4; x < mx + mw + 4; x += 2) b.rect(x, mtop + 21, 1, 5, C('#8a7a52')); b.rect(mx - 4, mtop + 20, mw + 8, 1, C('#8a7a52'));
    b.rect(mx + 4, mtop + 8, 4, 9, C('#1c1c22')); b.rect(mx + 4, mtop + 50, 4, 8, C('#1c1c22'));
    b.rect(mx - 2, mtop - 2, mw + 4, 3, C('#f0e4c2'));
    b.disc(mx + mw / 2, mtop - 2, 7, 11, (x, y, u, v) => (v > 0 ? null : u > 0.3 ? cols[2] : u < -0.3 ? cols[1] : cols[0]));
    b.rect(mx + mw / 2, mtop - 19, 1, 6, GOLD); b.rect(mx + mw / 2 - 1, mtop - 21, 3, 2, GOLD);
    foundation(b, mx - 1, H - 4, mw + 2, 4);
    out.lights.push({ x: cx - 14, y: H - 36, r: 50, c: [0.55, 1, 0.8], night: true }, { x: cx + 14, y: H - 36, r: 50, c: [0.55, 1, 0.8], night: true });
    b.rect(cx - 15, H - 40, 3, 5, C('#7de0c0')); b.rect(cx + 13, H - 40, 3, 5, C('#7de0c0')); b.rect(cx - 15, H - 41, 3, 1, IRON); b.rect(cx + 13, H - 41, 3, 1, IRON);
    b.outline(INK);
    return Object.assign(out, { b, ox: -6 });
  };

  B.market = function (hall) {
    const w = hall.wpx, W = w + 8, H = 70, b = new Buf(W, H), out = { windows: [], lights: [] };
    const awn = [[C('#d9503f'), C('#f3ead8')], [C('#2f9a94'), C('#f3ead8')], [C('#e0a83a'), C('#f3ead8')]];
    const n = 3, sw = Math.floor((W - 8) / n);
    // bunting
    for (let x = 2; x < W - 2; x++) { const y = 3 + Math.round(Math.sin((x / W) * Math.PI) * 3); b.set(x, y, IRON); if (x % 7 === 3) { const c = awn[(x / 7 | 0) % 3][0]; b.rect(x - 1, y + 1, 3, 1, c); b.rect(x - 1, y + 2, 2, 1, c); b.set(x, y + 3, c); } }
    for (let k = 0; k < n; k++) {
      const x0 = 4 + k * sw, [c1, c2] = awn[k];
      b.rect(x0 + 3, 30, sw - 6, 18, tex.plankV(sh(WOOD_D, 0.75)));
      b.rect(x0 + 1, 22, 3, H - 22, tex.plankV(WOOD)); b.rect(x0 + sw - 4, 22, 3, H - 22, tex.plankV(WOOD));
      for (let j = 0; j < 14; j++) for (let i = -2; i < sw + 2; i++) {
        if (j > 10 && ((i + 2) % 6 === 0 || (j > 12 && (i + 2) % 6 !== 3 && (i + 2) % 6 !== 2 && (i + 2) % 6 !== 4))) continue;
        let c = Math.floor((i + 2) / 6) % 2 ? c2 : c1;
        if (j < 2) c = sh(c, 1.1); if (j > 9) c = sh(c, 0.82);
        b.set(x0 + i - Math.round((14 - j) * 0.0), 15 + j, c);
      }
      b.rect(x0 + 2, 48, sw - 4, H - 48, tex.plankH(WOOD)); b.rect(x0 + 1, 46, sw - 2, 3, tex.plankH(sh(WOOD, 1.2)));
      // goods
      const goods = [[C('#d9483b'), C('#f08a3c')], [C('#6fc04f'), C('#e7d64a')], [C('#b07adf'), C('#f2c94c')]][k];
      for (let g = 0; g < 3; g++) {
        const gx = x0 + 5 + g * Math.floor((sw - 12) / 3);
        b.rect(gx, 41, 8, 5, tex.plankH(C('#a37a48')));
        for (let i = 0; i < 8; i++) { const r = hash(gx + i, k, 41); b.set(gx + i, 40, goods[r < 0.5 ? 0 : 1]); if (r > 0.3) b.set(gx + i, 39, goods[r < 0.65 ? 1 : 0]); if (r > 0.75 && i > 1 && i < 6) b.set(gx + i, 38, goods[0]); }
      }
      b.rect(x0 + sw / 2, 29, 1, 4, IRON); b.rect(x0 + sw / 2 - 1, 33, 3, 4, C('#e8b548')); b.set(x0 + sw / 2, 34, C('#fff3b0'));
      out.lights.push({ x: x0 + sw / 2, y: 35, r: 40, c: [1, 0.8, 0.45], night: true });
    }
    out.door = { x: 4 + sw, y: 28, w: sw, h: H - 28 };
    b.outline(INK);
    return Object.assign(out, { b, ox: -4 });
  };

  B.cafe = function (hall) {
    const w = hall.wpx, W = w + 8, H = 76, b = new Buf(W, H), out = { windows: [], lights: [] };
    const tea = hall.id === 'tea', cols = roofCols(tea ? 'teal' : 'red');
    if (!tea) {
      // kettle kiosk
      b.rect(4, 26, 42, 50, tex.plankV(C('#a8703f'))); b.shade(38, 26, 8, 50, 0.85);
      foundation(b, 4, H - 4, 42, 4);
      roof(b, 25, 10, 10, 26, 16, cols);
      b.rect(10, 38, 24, 14, C('#22180f')); b.rect(8, 52, 28, 2, C('#d9b27a')); b.rect(9, 37, 26, 1, TIMBER_D);
      out.windows.push({ x: 10, y: 38, w: 24, h: 14 });
      for (let i = -2; i < 30; i++) for (let j = 0; j < 7; j++) { if (j > 4 && i % 5 === 0) continue; b.set(8 + i, 30 + j, Math.floor((i + 2) / 5) % 2 ? C('#f3ead8') : cols[0]); }
      // copper kettle sign
      b.rect(38, 20, 1, 6, IRON); b.disc(41, 29, 4, 3.4, (x, y, u, v) => (u + v < -0.4 ? C('#f0b27a') : C('#c8742f'))); b.rect(45, 28, 3, 1, C('#c8742f')); b.rect(39, 25, 4, 1, C('#8a4a1c'));
      out.smoke = { x: 46, y: 24 };
      out.door = { x: 8, y: 36, w: 28, h: 40 };
      out.lights.push({ x: 22, y: 45, r: 48, c: [1, 0.75, 0.4], night: true });
    } else {
      // pergola with jasmine
      for (const x of [6, 26, 46]) { b.rect(x, 22, 3, H - 22, tex.plankV(C('#8a6a48'))); }
      b.rect(2, 20, 52, 3, tex.plankH(C('#8a6a48')));
      for (let x = 4; x < 54; x += 5) b.rect(x, 17, 2, 3, C('#7a5a3c'));
      for (let x = 2; x < 54; x++) { const d = 2 + Math.floor(hash(x, 7, 51) * 7); for (let j = 0; j < d; j++) { const r = hash(x, j, 52); b.set(x, 17 + j, r < 0.18 ? C('#ffffff') : r < 0.5 ? C('#4f9a5a') : C('#6fc07a')); } }
      for (const x of [16, 36]) { b.rect(x, 23, 1, 5, IRON); b.rect(x - 2, 28, 5, 6, cols[1]); b.rect(x - 2, 28, 5, 1, C('#b0413a')); b.rect(x - 2, 33, 5, 1, C('#b0413a')); out.lights.push({ x, y: 31, r: 44, c: [0.6, 1, 0.9], night: true }); }
      b.rect(12, 62, 30, 3, tex.plankH(C('#a37a48'))); b.rect(14, 65, 2, 7, TIMBER_D); b.rect(38, 65, 2, 7, TIMBER_D);
      b.rect(24, 58, 5, 4, C('#e8e2d0')); b.rect(29, 59, 2, 1, C('#e8e2d0')); b.rect(18, 60, 3, 2, C('#e8e2d0')); b.rect(33, 60, 3, 2, C('#e8e2d0'));
      b.rect(8, 69, 8, 3, cols[0]); b.rect(38, 69, 8, 3, C('#d9a441'));
      out.smoke = { x: 26, y: 55 };
      out.door = { x: 6, y: 24, w: 44, h: 52 };
    }
    // tables with parasol
    const px = W - 26;
    b.rect(px, 24, 1, 46, C('#c9c2b0'));
    for (let j = 0; j < 9; j++) for (let i = -j * 2 - 2; i <= j * 2 + 2; i++) b.set(px + i, 16 + j, Math.floor((i + 40) / 5) % 2 ? C('#f3ead8') : cols[0]);
    b.shade(px + 4, 16, 18, 9, 0.85);
    for (const tx of [px - 12, px + 8]) {
      b.rect(tx - 5, 60, 11, 2, C('#d9c9a4')); b.rect(tx, 62, 1, 10, IRON); b.rect(tx - 2, 72, 5, 1, IRON);
      b.rect(tx - 1, 58, 2, 2, C('#e8e2d0'));
    }
    b.rect(px - 20, 66, 4, 1, WOOD); b.rect(px - 19, 67, 1, 6, WOOD_D); b.rect(px + 15, 66, 4, 1, WOOD); b.rect(px + 17, 67, 1, 6, WOOD_D);
    b.outline(INK);
    return Object.assign(out, { b, ox: -4 });
  };

  B.fountain = function (hall) {
    const w = hall.wpx, W = w, H = 62, b = new Buf(W, H), out = { windows: [], lights: [] }, cx = W / 2;
    const st = tex.stone(C('#b8b6ae'));
    for (let j = 0; j < 14; j++) { const half = 26 + Math.round(j * 0.5); b.rect(cx - half, H - 14 + j, half * 2, 1, st); }
    b.rect(cx - 28, H - 16, 56, 3, C('#d6d3c8')); b.rect(cx - 24, H - 13, 48, 3, C('#3f88b8'));
    b.rect(cx - 3, H - 40, 6, 27, st); b.shade(cx + 1, H - 40, 2, 27, 0.8);
    for (let j = 0; j < 5; j++) { const half = 14 - j * 2; b.rect(cx - half, H - 44 + j, half * 2, 1, st); }
    b.rect(cx - 15, H - 46, 30, 2, C('#d6d3c8')); b.rect(cx - 12, H - 45, 24, 1, C('#3f88b8'));
    b.rect(cx - 2, H - 54, 4, 8, st); b.disc(cx, H - 56, 3, 3, C('#d6d3c8'));
    out.fountain = { x: cx, top: H - 57, bowl: H - 45, basin: H - 13 };
    // benches
    for (const bx of [2, W - 24]) {
      b.rect(bx, H - 11, 22, 2, tex.plankH(C('#a37a48'))); b.rect(bx, H - 17, 22, 2, tex.plankH(C('#a37a48'))); b.rect(bx + 1, H - 17, 1, 8, WOOD_D); b.rect(bx + 20, H - 17, 1, 8, WOOD_D);
      b.rect(bx + 2, H - 9, 2, 9, IRON); b.rect(bx + 18, H - 9, 2, 9, IRON);
    }
    out.door = { x: cx - 28, y: H - 56, w: 56, h: 56 };
    out.lights.push({ x: cx, y: H - 30, r: 40, c: [0.5, 0.8, 1], night: true });
    b.outline(INK);
    return Object.assign(out, { b, ox: 0 });
  };

  B.math = function (hall) {
    const w = hall.wpx, W = w + 8, H = 100, b = new Buf(W, H), out = { windows: [], lights: [] };
    const marble = C('#d9d4e6'), mt = tex.marble(marble), cx = W / 2;
    for (let k = 0; k < 3; k++) { b.rect(2 + k * 3, H - 12 + k * 4, W - 4 - k * 6, 4, mt); b.rect(2 + k * 3, H - 12 + k * 4, W - 4 - k * 6, 1, C('#f3f0fa')); }
    const top = 38, colTop = top + 8, colBot = H - 12;
    b.rect(10, colTop, W - 20, colBot - colTop, tex.stone(C('#77709a')));
    b.shade(10, colTop, W - 20, 8, 0.7);
    out.door = mkDoor(b, Math.round(cx - 8), colBot - 28, 16, 28, { col: C('#4a3f6a'), frame: C('#2c2540'), double: true });
    const n = 6;
    for (let k = 0; k < n; k++) {
      const x = Math.round(8 + (k * (W - 16 - 9)) / (n - 1));
      b.rect(x, colTop, 9, colBot - colTop, (px, py) => { const l = px - x; return l === 0 ? C('#f6f3ff') : l % 2 ? sh(marble, 1.02) : l > 6 ? sh(marble, 0.72) : sh(marble, 0.86); });
      b.rect(x - 1, colTop, 11, 3, C('#f3f0fa')); b.rect(x - 1, colBot - 3, 11, 3, C('#c9c3da'));
      if (k === 2) k = 2; // door sits between columns 3 and 4
    }
    b.rect(4, top, W - 8, 8, mt); b.rect(4, top, W - 8, 1, C('#f6f3ff')); b.rect(4, top + 7, W - 8, 1, C('#8a83a6'));
    for (let x = 10; x < W - 10; x += 10) { b.rect(x, top + 2, 1, 4, C('#8a83a6')); b.rect(x + 2, top + 2, 1, 4, C('#8a83a6')); }
    const ph = 26, lav = roofCols(hall.roof);
    for (let j = 0; j < ph; j++) {
      const half = Math.round(((W / 2 - 2) * (j + 1)) / ph);
      for (let i = -half; i < half; i++) { const edge = i < -half + 3 || i >= half - 3 || j >= ph - 2; b.set(cx + i, top - ph + j, edge ? (i > 0 ? sh(marble, 0.85) : marble) : j > 6 && Math.abs(i) < half - 6 ? lav[0] : marble); }
    }
    if (hall.exhibit) {
      // Medal with two ribbons distinguishes the museum from Mathematics Hall.
      b.rect(cx - 5, top - 18, 3, 8, sh(GOLD, .66)); b.rect(cx + 2, top - 18, 3, 8, sh(GOLD, .66));
      b.disc(cx, top - 9, 6, 6, GOLD); b.disc(cx, top - 9, 4, 4, sh(GOLD, .58));
      b.set(cx, top - 11, GOLD); b.rect(cx - 1, top - 9, 3, 1, GOLD); b.set(cx, top - 7, GOLD);
    } else {
      b.rect(cx - 5, top - 13, 11, 2, GOLD); b.rect(cx - 3, top - 11, 2, 7, GOLD); b.rect(cx + 2, top - 11, 2, 7, GOLD); b.set(cx + 4, top - 5, GOLD);
    }
    b.rect(cx - 1, top - ph - 4, 3, 4, GOLD);
    for (const dx of [-16, 13]) { const L = lantern(b, Math.round(cx + dx), colBot - 30); out.lights.push({ x: L.x, y: L.y, r: 46, c: [0.85, 0.8, 1], night: true }); }
    b.outline(INK);
    return Object.assign(out, { b, ox: -4 });
  };

  // painting is the slow part of building a world, and none of it depends on the cases: paint once, keep it
  const memo = (fn, keyOf) => { const m = new Map(); return function () { const k = keyOf.apply(null, arguments); if (!m.has(k)) m.set(k, fn.apply(null, arguments)); return m.get(k); }; };
  OQ.memo = memo;
  OQ.paintBuilding = memo(function (hall) {
    const r = (B[hall.kind] || B.house)(hall);
    r.cv = r.b.toCanvas(); r.w = r.b.w; r.h = r.b.h;
    return r;
  }, (hall) => hall.id);

  // ---- trees and props -------------------------------------------------------
  const LEAF = {
    oak: ['#3f8f3a', '#74c24c', '#27632e'], pine: ['#2f7a52', '#5fae6e', '#1d5240'], birch: ['#8fbf3f', '#cbe26a', '#5f8f2e'],
    cherry: ['#e88fb4', '#ffd0e0', '#b85a88'], autumn: ['#e0782f', '#f7c04a', '#a8431f'], olive: ['#7a9a5a', '#a8c47a', '#526e3e'],
  };
  OQ.paintTree = function (kind, seed) {
    const rnd = OQ.rng(seed), L = (LEAF[kind] || LEAF.oak).map(C);
    if (kind === 'pine') {
      const tiers = 4 + (rnd() * 3 | 0), W = 34, H = 20 + tiers * 11, b = new Buf(W, H), cx = W / 2;
      b.rect(cx - 2, H - 12, 4, 12, (x, y) => (x < cx ? C('#7a5236') : C('#5a3a26')));
      for (let t = 0; t < tiers; t++) {
        const y0 = 2 + t * 10, hw = 6 + t * 2.4, th = 15;
        for (let j = 0; j < th; j++) {
          const half = Math.round((hw * (j + 1)) / th);
          for (let i = -half; i <= half; i++) {
            if (j === th - 1 && hash(cx + i, t, seed) < 0.4) continue;
            const v = -i / hw * 0.5 + (hash(i + 40, j + t * 20, seed) - 0.5) * 0.7 + (j > th - 4 ? -0.4 : 0.1);
            b.set(cx + i, y0 + j, v > 0.3 ? L[1] : v < -0.25 ? L[2] : L[0]);
          }
        }
      }
      return b.outline(C('#12281f')).toCanvas();
    }
    const R = 13 + (rnd() * 8 | 0), trunkH = 16 + (rnd() * 12 | 0), W = R * 2 + 16, H = R * 2 + trunkH + 4, b = new Buf(W, H), cx = W / 2;
    const birch = kind === 'birch', tw = birch ? 3 : 5;
    b.rect(cx - (tw >> 1), H - trunkH - 6, tw, trunkH + 6, (x, y) => {
      if (birch) return hash(x, Math.floor(y / 2), seed) < 0.16 ? C('#3a3a3a') : x < cx ? C('#f1ede0') : C('#cfc9b8');
      const n = hash(x, Math.floor(y / 3), seed);
      return x < cx - 1 ? C('#8a5f3d') : n < 0.3 ? C('#573823') : C('#6f4a2f');
    });
    b.rect(cx - (tw >> 1) - 1, H - 2, tw + 2, 2, birch ? C('#cfc9b8') : C('#573823'));
    if (!birch) { b.line(cx, H - trunkH + 2, cx - 6, H - trunkH - 5, C('#6f4a2f')); b.line(cx, H - trunkH + 4, cx + 6, H - trunkH - 4, C('#573823')); }
    const blobs = [];
    const n = 6 + (rnd() * 4 | 0);
    for (let k = 0; k < n; k++) { const a = rnd() * Math.PI * 2, d = rnd() * R * 0.62; blobs.push([cx + Math.cos(a) * d, R + 2 + Math.sin(a) * d * 0.7, R * (0.42 + rnd() * 0.25)]); }
    blobs.push([cx, R + 2, R * 0.6]);
    for (let y = 0; y < R * 2 + 6; y++) for (let x = 0; x < W; x++) {
      let best = -1, bu = 0, bv = 0;
      for (const [bx, by, br] of blobs) { const u = (x - bx) / br, v = (y - by) / br, d = 1 - (u * u + v * v); if (d > best) { best = d; bu = u; bv = v; } }
      if (best <= 0) continue;
      const v = -bu * 0.45 - bv * 0.75 + (hash(x, y, seed) - 0.5) * 0.55 + (OQ.noise2(x / 3, y / 3, seed) - 0.5) * 0.5;
      let c = v > 0.32 ? L[1] : v < -0.22 ? L[2] : L[0];
      if (kind === 'oak' && hash(x, y, seed + 5) > 0.992) c = C('#e8553f');
      if (kind === 'olive' && hash(x, y, seed + 5) > 0.985) c = C('#3a3a4a');
      b.set(x, y, c);
    }
    return b.outline(C('#182818')).toCanvas();
  };
  OQ.paintBush = function (seed, flower) {
    const W = 18, H = 11, b = new Buf(W, H), L = LEAF.oak.map(C), rnd = OQ.rng(seed);
    const blobs = [[5, 7, 4.5], [10, 5.5, 5], [13.5, 7.5, 4]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = -1, bu = 0, bv = 0;
      for (const [bx, by, br] of blobs) { const u = (x - bx) / br, v = (y - by) / br, d = 1 - (u * u + v * v); if (d > best) { best = d; bu = u; bv = v; } }
      if (best <= 0) continue;
      const v = -bu * 0.4 - bv * 0.8 + (hash(x, y, seed) - 0.5) * 0.6;
      let c = v > 0.3 ? L[1] : v < -0.2 ? L[2] : L[0];
      if (flower && hash(x, y, seed + 3) > 0.9) c = flower;
      b.set(x, y, c);
    }
    rnd();
    return b.outline(C('#182818')).toCanvas();
  };

  const P = (OQ.props = {});
  P.lamp = function () {
    const b = new Buf(11, 34);
    b.rect(5, 8, 1, 24, IRON); b.rect(4, 30, 3, 2, IRON); b.rect(3, 32, 5, 2, C('#2a2d34'));
    b.rect(3, 1, 5, 1, IRON); b.rect(4, 0, 3, 1, IRON); b.rect(3, 2, 5, 6, C('#d9a441')); b.rect(4, 3, 3, 4, C('#ffe9a0')); b.rect(3, 8, 5, 1, IRON);
    b.set(3, 2, IRON); b.set(7, 2, IRON);
    return b.outline(INK).toCanvas();
  };
  P.bench = function () { const b = new Buf(22, 11); b.rect(0, 5, 22, 2, tex.plankH(C('#a37a48'))); b.rect(0, 0, 22, 2, tex.plankH(C('#a37a48'))); b.rect(1, 0, 1, 7, WOOD_D); b.rect(20, 0, 1, 7, WOOD_D); b.rect(2, 7, 2, 4, IRON); b.rect(18, 7, 2, 4, IRON); return b.outline(INK).toCanvas(); };
  P.barrel = function () { const b = new Buf(10, 12); b.rect(1, 0, 8, 12, tex.plankV(C('#9a6a3c'))); b.rect(0, 2, 10, 8, tex.plankV(C('#9a6a3c'))); b.rect(0, 2, 10, 1, IRON); b.rect(0, 9, 10, 1, IRON); b.shade(7, 0, 3, 12, 0.78); return b.outline(INK).toCanvas(); };
  P.crate = function () { const b = new Buf(10, 10); b.rect(0, 0, 10, 10, tex.plankH(C('#b08850'))); b.rect(0, 0, 10, 1, WOOD_D); b.rect(0, 9, 10, 1, WOOD_D); b.rect(0, 0, 1, 10, WOOD_D); b.rect(9, 0, 1, 10, WOOD_D); b.line(1, 1, 8, 8, WOOD_D); return b.outline(INK).toCanvas(); };
  P.well = function () {
    const b = new Buf(26, 30);
    b.rect(3, 18, 20, 12, tex.stone(C('#9c9ca6'))); b.rect(2, 17, 22, 2, C('#c4c4cc'));
    b.rect(4, 4, 2, 14, tex.plankV(WOOD)); b.rect(20, 4, 2, 14, tex.plankV(WOOD));
    for (let j = 0; j < 6; j++) b.rect(13 - 3 - j * 2, j, 6 + j * 4, 1, tex.shingle(roofCols('brown')));
    b.rect(6, 8, 14, 1, WOOD_D); b.rect(13, 9, 1, 5, C('#c9c2b0')); b.rect(11, 14, 5, 4, tex.plankV(C('#8a5f3d')));
    return b.outline(INK).toCanvas();
  };
  P.fence = function () { const b = new Buf(40, 11); for (let x = 1; x < 40; x += 8) { b.rect(x, 1, 2, 10, tex.plankV(C('#b08850'))); b.set(x, 0, C('#b08850')); } b.rect(0, 3, 40, 1, C('#c9a06a')); b.rect(0, 7, 40, 1, C('#8a6238')); return b.outline(INK).toCanvas(); };
  P.rock = function (seed) { const w = 9 + (seed % 3) * 3, h = 6 + (seed % 2) * 2, b = new Buf(w + 2, h + 1); b.disc(w / 2 + 1, h, w / 2, h - 1, (x, y, u, v) => (v > 0.02 ? null : u + v < -0.5 ? C('#b9bcc6') : u > 0.4 ? C('#62656f') : C('#8b8e98'))); return b.outline(INK).toCanvas(); };
  P.signpost = function () { const b = new Buf(22, 26); b.rect(10, 2, 2, 24, tex.plankV(WOOD)); b.rect(2, 3, 16, 5, tex.plankH(C('#c9a06a'))); b.set(1, 5, C('#c9a06a')); b.rect(6, 11, 16, 5, tex.plankH(C('#b08850'))); b.set(21, 13, C('#b08850')); return b.outline(INK).toCanvas(); };
  P.notice = function () { const b = new Buf(24, 28); b.rect(2, 4, 2, 24, tex.plankV(WOOD)); b.rect(20, 4, 2, 24, tex.plankV(WOOD)); b.rect(1, 5, 22, 15, tex.plankH(C('#9a7040'))); for (let j = 0; j < 4; j++) b.rect(0 + j * 3, 3 - j, 24 - j * 6, 1, tex.shingle(roofCols('brown'))); b.rect(3, 7, 7, 9, C('#f1e6c8')); b.rect(12, 8, 8, 6, C('#e8d9b0')); b.rect(11, 15, 5, 4, C('#f6f0dc')); b.set(6, 7, C('#d9483b')); b.set(15, 8, C('#3f88b8')); b.rect(4, 10, 5, 1, C('#8a7a5a')); b.rect(4, 12, 4, 1, C('#8a7a5a')); return b.outline(INK).toCanvas(); };
  P.minehead = function () {
    const b = new Buf(30, 36);
    b.line(3, 35, 12, 6, WOOD); b.line(4, 35, 13, 6, WOOD); b.line(26, 35, 17, 6, WOOD_D); b.line(25, 35, 16, 6, WOOD_D);
    b.rect(8, 6, 14, 2, tex.plankH(WOOD)); b.rect(6, 20, 18, 2, tex.plankH(WOOD_D));
    b.disc(15, 5, 3.4, 3.4, IRON); b.disc(15, 5, 1.6, 1.6, C('#7d8794'));
    b.rect(15, 8, 1, 12, C('#c9c2b0')); b.rect(12, 20, 7, 6, tex.plankV(C('#8a5f3d'))); b.rect(12, 20, 7, 1, IRON);
    b.rect(22, 9, 1, 3, IRON); b.rect(21, 12, 3, 4, C('#e8b548')); b.set(22, 13, C('#fff3b0'));
    for (let j = 0; j < 5; j++) b.rect(8 - j, j, 14 + j * 2, 1, tex.shingle(roofCols('brown')));
    return b.outline(INK).toCanvas();
  };
  P.sign = function (col) { const b = new Buf(16, 18); b.rect(7, 8, 2, 10, tex.plankV(WOOD)); b.rect(1, 1, 14, 9, tex.plankH(C('#c9a06a'))); b.rect(1, 1, 14, 1, C('#e0bb86')); b.rect(3, 4, 8, 1, C('#6a4a2a')); b.rect(3, 6, 6, 1, C('#6a4a2a')); b.rect(11, 3, 3, 3, col); return b.outline(INK).toCanvas(); };
  // claims are ore: what was seen is gold, what was told is copper, what was reasoned is silver.
  P.ore = function (status, seed) {
    const b = new Buf(16, 12), rock = C('#5f636e');
    const pal = { observed: ['#f6d24a', '#fff3b0', '#b8860b'], reported: ['#d0763a', '#f3a56a', '#8a4520'], inferred: ['#9fc4e8', '#e4f2ff', '#5f86b0'], unknown: ['#4a4d57', '#6a6d77', '#30323a'], contradicted: ['#e0483f', '#ff9a8a', '#8a1f1f'] }[status] || ['#4a4d57', '#6a6d77', '#30323a'];
    const [o, hi, lo] = pal.map(C);
    if (status === 'fixture') {
      // a painted plaster block: looks like a claim, is not one
      b.rect(2, 2, 12, 10, (x, y) => ((x + y) % 4 < 2 ? C('#e9dfc6') : C('#d8ccae'))); b.rect(2, 2, 12, 1, C('#f6f0dc'));
      for (let i = 2; i < 14; i += 2) { b.set(i, 2, C('#8a7a5a')); b.set(i, 11, C('#8a7a5a')); } for (let j = 2; j < 12; j += 2) { b.set(2, j, C('#8a7a5a')); b.set(13, j, C('#8a7a5a')); }
      return b.outline(INK).toCanvas();
    }
    b.disc(8, 11, 7.5, 9, (x, y, u, v) => (v > 0.02 ? null : u + v < -0.6 ? sh(rock, 1.35) : u > 0.4 ? sh(rock, 0.7) : rock));
    if (status === 'contradicted') { for (const [x, h] of [[4, 6], [7, 9], [10, 7], [12, 4]]) for (let j = 0; j < h; j++) { b.set(x, 10 - j, j > h - 3 ? hi : o); b.set(x + 1, 10 - j + 1, lo); } }
    else for (let y = 3; y < 12; y++) for (let x = 1; x < 15; x++) { if (!b.a(x, y)) continue; const n = OQ.noise2(x / 2.2, y / 2.2, seed); if (n > 0.62) b.set(x, y, n > 0.8 ? hi : hash(x, y, seed) < 0.3 ? lo : o); }
    return b.outline(INK).toCanvas();
  };
  P.statue = function () {
    const b = new Buf(16, 26), st = tex.stone(C('#8b8e98'));
    b.rect(2, 18, 12, 8, st); b.rect(1, 17, 14, 2, C('#b9bcc6'));
    // a raven: the strongest alternative, watching
    b.disc(8, 12, 4, 5, C('#2a2c36')); b.disc(9, 6, 3, 3, C('#2a2c36')); b.rect(12, 6, 3, 1, C('#d9a441')); b.set(10, 5, C('#e0483f'));
    b.rect(3, 11, 3, 5, C('#1c1d25')); b.rect(6, 16, 1, 2, C('#d9a441')); b.rect(9, 16, 1, 2, C('#d9a441'));
    return b.outline(INK).toCanvas();
  };
  P.chest = function (open) {
    const b = new Buf(18, 15), wd = tex.plankH(C('#9a6a3c'));
    b.rect(1, 7, 16, 8, wd); b.rect(1, 7, 16, 1, IRON); b.rect(1, 14, 16, 1, IRON); b.rect(1, 7, 1, 8, IRON); b.rect(16, 7, 1, 8, IRON);
    if (open) { b.rect(1, 0, 16, 3, wd); b.rect(1, 0, 16, 1, IRON); b.rect(3, 4, 12, 3, C('#f6d24a')); b.rect(5, 3, 3, 1, C('#fff3b0')); b.rect(10, 3, 2, 1, C('#fff3b0')); b.rect(8, 9, 2, 3, GOLD); }
    else { b.rect(1, 2, 16, 5, wd); b.rect(2, 1, 14, 1, C('#b9834a')); b.rect(1, 2, 16, 1, IRON); b.rect(1, 6, 16, 1, IRON); b.rect(7, 5, 4, 5, IRON); b.set(8, 7, C('#9aa3b0')); b.set(9, 7, C('#9aa3b0')); b.set(8, 8, C('#16161c')); }
    return b.outline(INK).toCanvas();
  };
  P.newsstand = function () {
    const b = new Buf(30, 32), cols = roofCols('green');
    b.rect(2, 10, 26, 22, tex.plankV(C('#8a6238'))); b.rect(4, 13, 22, 9, C('#22180f')); b.rect(3, 22, 24, 2, C('#d9b27a'));
    for (let i = -1; i < 31; i++) for (let j = 0; j < 7; j++) { if (j > 4 && (i + 1) % 5 === 0) continue; b.set(i, 4 + j, Math.floor((i + 1) / 5) % 2 ? C('#f3ead8') : cols[0]); }
    for (const x of [5, 12, 19]) { b.rect(x, 15, 6, 7, C('#efe6cf')); b.rect(x + 1, 16, 4, 1, C('#2a1c10')); b.rect(x + 1, 18, 4, 1, C('#8a7a5a')); b.rect(x + 1, 20, 3, 1, C('#8a7a5a')); }
    b.rect(5, 25, 20, 5, C('#efe6cf')); b.rect(7, 26, 16, 1, C('#2a1c10')); b.rect(7, 28, 12, 1, C('#8a7a5a'));
    return b.outline(INK).toCanvas();
  };
  P.beam = function (h) { const b = new Buf(4, h); b.rect(0, 0, 4, h, tex.plankV(C('#6a4526'))); return b.toCanvas(); };
  P.mushroom = function (seed) { const b = new Buf(7, 7), c = seed % 2 ? C('#5fe0d0') : C('#b48cff'); b.rect(3, 3, 1, 4, C('#e8e2d0')); b.disc(3, 3, 3, 2.4, (x, y, u, v) => (v > 0.1 ? null : u + v < -0.4 ? sh(c, 1.3) : c)); return b.outline(INK).toCanvas(); };
  P.crystal = function (seed) { const b = new Buf(12, 12), c = [C('#b48cff'), C('#5fd0ff'), C('#ff8fd0')][seed % 3]; for (const [x, h] of [[2, 5], [5, 10], [8, 7]]) for (let j = 0; j < h; j++) { b.set(x, 11 - j, sh(c, 0.7)); b.set(x + 1, 11 - j, j > h - 3 ? sh(c, 1.4) : c); if (j < h - 1) b.set(x + 2, 11 - j, sh(c, 0.55)); } return b.outline(INK).toCanvas(); };

  // ---- villagers -------------------------------------------------------------
  const SKIN = ['#f0c8a0', '#d9a273', '#a8703f', '#7a4a2a'].map(C);
  OQ.CHAR_H = 32;
  // 18x32 sprite, three-quarter view facing right, feet on row 30. Big head, big eyes.
  // frame 0 stands, 1..4 walk, 5 works (arm raised)
  OQ.paintChar = function (pal, frame) {
    const b = new Buf(18, 32), skin = pal.skin || SKIN[1], sd = sh(skin, 0.82), sl = sh(skin, 1.1), hair = pal.hair || C('#2a1c14'), hl = sh(hair, 1.6), hd2 = sh(hair, 0.7);
    const shirt = pal.shirt, sdk = sh(shirt, 0.74), slt = sh(shirt, 1.2), pants = pal.pants || C('#3a3f5a'), pdk = sh(pants, 0.74), shoe = C('#2a1c14'), FL = 30;
    const bob = frame === 2 || frame === 4 ? 1 : 0, y = 5 + bob, step = frame === 1 ? 1 : frame === 3 ? -1 : 0, iris = pal.eye || C('#5a3420');
    if (pal.cloak) { b.rect(3, y + 10, 12, 11, pal.cloak); b.rect(3, y + 16, 2, 6, sh(pal.cloak, 0.8)); }
    if (pal.longHair) { b.rect(3, y + 2, 3, 10, hair); b.rect(13, y + 2, 2, 9, hd2); b.rect(4, y + 3, 1, 7, hl); }
    // legs
    const leg = (x, lift, col) => { b.rect(x, y + 19, 3, FL - 2 - lift - (y + 19), col); b.rect(x, FL - 2 - lift, 3, 2, shoe); b.set(x + 2, FL - 2 - lift, sh(shoe, 1.9)); };
    leg(6, step < 0 ? 1 : 0, pdk); leg(9, step > 0 ? 1 : 0, pants); b.rect(9, y + 19, 1, 3, sh(pants, 1.15));
    // arms hang at the sides and swing
    const armC = pal.jacket || shirt, armD = sh(armC, 0.78);
    b.rect(3, y + 11 - (step < 0 ? 1 : 0), 2, 6, armD); b.rect(3, y + 17 - (step < 0 ? 1 : 0), 2, 2, sd);
    if (frame === 5) { b.rect(13, y + 6, 2, 6, armC); b.rect(13, y + 4, 2, 2, skin); b.rect(14, y, 1, 5, C('#8a6238')); b.rect(12, y - 2, 5, 3, C('#9aa3b0')); b.set(12, y - 2, C('#e0e4ea')); }
    else { b.rect(13, y + 11 - (step > 0 ? 1 : 0), 2, 6, armC); b.set(14, y + 12, armD); b.rect(13, y + 17 - (step > 0 ? 1 : 0), 2, 2, skin); if (pal.trim && pal.jacket) b.rect(13, y + 16 - (step > 0 ? 1 : 0), 2, 1, pal.trim); }
    // torso: shoulders, then a slight taper
    b.rect(5, y + 10, 8, 9, shirt); b.rect(4, y + 10, 10, 2, shirt); b.rect(11, y + 12, 2, 7, sdk); b.rect(5, y + 10, 1, 8, slt); b.rect(5, y + 18, 8, 1, sh(pants, 0.6)); b.set(9, y + 18, GOLD);
    b.rect(8, y + 10, 3, 1, sl); b.set(9, y + 11, sd); // open collar
    if (pal.jacket) {
      const j = pal.jacket, jd = sh(j, 0.72), jl = sh(j, 1.35), v = pal.vest || shirt, tr = pal.trim || jl;
      b.rect(5, y + 10, 8, 9, j); b.rect(4, y + 10, 10, 2, j); b.rect(11, y + 12, 2, 7, jd); b.rect(5, y + 11, 1, 7, jl);
      b.rect(7, y + 11, 4, 7, v); b.rect(10, y + 12, 1, 6, sh(v, 0.8)); b.rect(8, y + 10, 3, 1, sl);
      for (let k = 0; k < 4; k++) { b.set(7 + (k > 2 ? 1 : 0), y + 11 + k, tr); b.set(10 - (k > 2 ? 1 : 0), y + 11 + k, tr); }
      b.set(6, y + 10, tr); b.set(11, y + 10, tr); b.set(8, y + 14, GOLD); b.set(8, y + 16, GOLD); b.set(9, y + 15, sh(v, 0.8)); b.set(12, y + 12, pal.trim ? GOLD : jl);
    }
    if (pal.coat) { b.rect(5, y + 19, 3, 5, pal.jacket); b.rect(10, y + 19, 3, 5, sh(pal.jacket, 0.75)); b.rect(5, y + 19, 1, 5, sh(pal.jacket, 1.3)); }
    if (pal.robe) { b.rect(5, y + 19, 8, FL - 2 - (y + 19), shirt); b.rect(11, y + 19, 2, FL - 2 - (y + 19), sdk); b.rect(8, y + 12, 1, FL - 4 - (y + 12), sdk); }
    if (pal.hoodie) { b.rect(4, y + 9, 10, 2, sdk); b.set(8, y + 11, C('#ffffff')); b.set(10, y + 11, C('#ffffff')); b.set(8, y + 12, C('#e0e0e0')); b.rect(6, y + 15, 6, 2, sdk); }
    if (pal.bow) { b.rect(8, y + 10, 3, 1, INK); b.set(7, y + 10, INK); b.set(11, y + 10, INK); b.set(9, y + 11, C('#ffffff')); }
    if (pal.stripe) { b.rect(3, y + 11, 1, 6, pal.stripe); b.rect(14, y + 11, 1, 6, pal.stripe); b.rect(6, y + 19, 1, FL - 2 - (y + 19), pal.stripe); b.rect(11, y + 19, 1, FL - 2 - (y + 19), pal.stripe); }
    if (pal.armor) { const st = pal.armor, hi = sh(st, 1.45), lo = sh(st, 0.7); b.rect(2, y + 9, 4, 3, st); b.rect(12, y + 9, 4, 3, lo); b.rect(2, y + 9, 4, 1, hi); b.rect(6, y + 11, 6, 5, st); b.rect(6, y + 11, 6, 1, hi); b.rect(8, y + 12, 2, 4, lo); b.rect(6, y + 16, 6, 1, GOLD); b.rect(6, y + 24, 3, 2, st); b.rect(9, y + 24, 3, 2, lo); b.set(9, y + 13, GOLD); }
    if (pal.apron) { b.rect(6, y + 13, 6, 7, pal.apron); b.rect(6, y + 13, 6, 1, sh(pal.apron, 1.15)); b.set(7, y + 11, pal.apron); b.set(10, y + 11, pal.apron); b.set(7, y + 12, pal.apron); b.set(10, y + 12, pal.apron); }
    if (pal.scarf) { b.rect(6, y + 9, 6, 2, pal.scarf); b.rect(11, y + 11, 2, 4, sh(pal.scarf, 0.82)); b.set(7, y + 9, sh(pal.scarf, 1.3)); }
    if (pal.pearls) { for (const x of [7, 8, 9, 10]) b.set(x, y + 10 + (x === 8 || x === 9 ? 1 : 0), x % 2 ? C('#ffffff') : C('#e4e4f0')); }
    // neck, head
    b.rect(8, y + 9, 3, 1, sd);
    b.rect(4, y, 10, 9, skin);
    b.clear(4, y); b.clear(13, y); b.clear(4, y + 8); b.clear(5, y + 8); b.clear(13, y + 8); b.clear(12, y + 8); b.clear(4, y + 7); b.clear(13, y + 7);
    b.rect(4, y + 1, 1, 6, sd); b.rect(6, y + 8, 6, 1, sd); b.rect(8, y + 1, 4, 1, sl);
    b.rect(3, y + 4, 1, 2, sd); b.set(3, y + 4, skin); // ear
    // eyes: two by two, with a catchlight
    const es = pal.eyeStyle == null ? 2 : pal.eyeStyle, white = C('#ffffff');
    for (const ex of [7, 11]) {
      if (es === 0) { b.set(ex, y + 4, white); b.set(ex + 1, y + 4, INK); b.set(ex, y + 5, white); b.set(ex + 1, y + 5, iris); }
      else if (es === 1) { b.set(ex + 1, y + 4, INK); b.set(ex + 1, y + 5, INK); }
      else if (es === 2) { b.set(ex, y + 4, INK); b.set(ex + 1, y + 4, white); b.set(ex, y + 5, INK); b.set(ex + 1, y + 5, INK); }
      else { b.set(ex, y + 4, white); b.set(ex + 1, y + 4, INK); b.set(ex, y + 5, iris); b.set(ex + 1, y + 5, INK); }
    }
    b.rect(7, y + 3, 2, 1, hd2); b.rect(11, y + 3, 2, 1, hd2); // brows
    b.set(10, y + 6, sd); // nose
    b.set(9, y + 7, C('#a85a4a')); b.set(10, y + 7, C('#c47a66')); // a small smile
    b.set(6, y + 6, mix(skin, C('#e87a6a'), 0.3)); b.set(13, y + 6, mix(skin, C('#e87a6a'), 0.25));
    if (pal.buzz) {
      const fuzz = mix(skin, hair, 0.62), fade = mix(skin, hair, 0.38);
      b.rect(5, y - 1, 8, 1, fuzz); b.rect(4, y, 10, 2, fuzz); b.clear(4, y); b.clear(13, y); b.rect(4, y + 2, 1, 2, fade); b.rect(13, y + 2, 1, 2, fade); b.rect(6, y + 1, 7, 1, fade); b.rect(7, y - 1, 3, 1, mix(skin, hair, 0.5));
      b.rect(6, y + 3, 3, 1, hair); b.rect(11, y + 3, 2, 1, hair); // strong brows
    } else {
      const st = pal.style || 0;
      b.rect(5, y - 2, 8, 1, hair); b.rect(4, y - 1, 10, 3, hair); b.rect(3, y, 2, 4, hair); b.rect(13, y + 1, 1, 3, hd2); b.rect(6, y - 1, 4, 1, hl); b.set(5, y, hl);
      if (st === 0) { b.rect(5, y + 2, 4, 1, hair); b.set(9, y + 2, hd2); b.set(12, y + 2, hair); }          // side sweep
      else if (st === 1) { b.rect(5, y + 2, 2, 1, hair); b.rect(11, y + 2, 2, 1, hair); b.rect(6, y - 3, 6, 1, hair); b.set(8, y - 3, hl); } // volume on top
      else if (st === 2) { for (const x of [4, 6, 8, 10, 12]) b.set(x, y + 2, hair); b.rect(3, y + 3, 1, 3, hair); b.set(14, y + 1, hair); b.set(4, y - 2, hair); b.set(13, y - 2, hair); } // curls
      else { b.rect(5, y + 2, 8, 1, hair); b.rect(7, y - 4, 4, 2, hair); b.set(8, y - 4, hl); }                 // fringe and a bun
    }
    if (pal.beard) {
      const br = pal.beard, bl = sh(br, 1.25);
      const st = mix(skin, br, 0.55);
      b.set(4, y + 4, st); b.rect(4, y + 5, 1, 2, br); b.rect(13, y + 5, 1, 2, br); b.set(5, y + 6, st); b.set(12, y + 6, st);
      b.rect(5, y + 7, 2, 1, br); b.rect(11, y + 7, 2, 1, br); b.rect(6, y + 8, 6, 1, br); b.set(7, y + 7, st); b.set(8, y + 8, bl);
      b.rect(8, y + 6, 1, 1, st); b.rect(11, y + 6, 1, 1, st); b.set(9, y + 6, br); b.set(10, y + 6, br); // moustache
      b.set(8, y + 7, C('#b86a58')); b.set(9, y + 7, C('#c47a66')); b.set(10, y + 7, C('#b86a58'));
    }
    if (pal.glasses) { const gc = C('#60697a'); b.set(5, y + 4, gc); b.set(6, y + 4, gc); b.set(6, y + 5, gc); b.rect(6, y + 6, 4, 1, gc); b.set(9, y + 4, gc); b.set(10, y + 4, gc); b.set(13, y + 4, gc); b.set(13, y + 5, gc); b.rect(10, y + 6, 4, 1, gc); }
    if (pal.goggles) { const gc = C('#4a3220'); b.rect(3, y + 2, 12, 1, gc); b.rect(3, y + 3, 12, 4, C('#6a4a2e')); b.rect(3, y + 3, 1, 4, gc); b.rect(14, y + 3, 1, 4, gc); for (const px of [5, 10]) { b.rect(px, y + 4, 3, 2, C('#8fd0f4')); b.set(px, y + 4, C('#e8f8ff')); } b.rect(8, y + 4, 2, 1, gc); }
    const hat = pal.hat, hc = pal.hatCol || shirt, hd = sh(hc, 0.72), hh = sh(hc, 1.3);
    if (hat === 'wizard') { b.rect(2, y, 14, 1, hd); b.rect(4, y - 1, 10, 1, hc); b.rect(5, y - 3, 8, 2, hc); b.rect(6, y - 5, 6, 2, hc); b.rect(8, y - 6, 3, 1, hc); b.set(11, y - 7, hc); b.rect(5, y - 1, 8, 1, GOLD); b.set(8, y - 4, GOLD); b.set(6, y - 3, hh); }
    else if (hat === 'turban') { b.rect(3, y - 2, 12, 4, hc); b.rect(4, y - 3, 10, 1, hc); b.rect(5, y - 2, 5, 1, hh); b.line(4, y + 1, 12, y - 2, hd); b.line(6, y + 1, 13, y - 1, hd); b.set(9, y - 1, GOLD); b.set(9, y - 3, GOLD); }
    else if (hat === 'cap') { b.rect(4, y - 2, 10, 3, hc); b.rect(5, y - 3, 8, 1, hc); b.rect(5, y - 2, 4, 1, hh); b.rect(11, y + 1, 5, 1, hd); b.rect(10, y, 4, 1, hd); }
    else if (hat === 'hood') { b.rect(3, y - 2, 12, 3, hc); b.rect(4, y - 3, 10, 1, hc); b.rect(2, y, 2, 10, hc); b.rect(14, y, 2, 9, hd); b.rect(5, y - 2, 5, 1, hh); b.rect(4, y + 1, 1, 2, hd); b.rect(13, y + 1, 1, 2, hd); }
    else if (hat === 'chef') { b.rect(4, y - 5, 10, 5, C('#f6f0e6')); b.rect(3, y - 5, 12, 3, C('#ffffff')); b.rect(4, y, 10, 1, C('#d8d0c0')); b.rect(7, y - 2, 1, 2, C('#d8d0c0')); b.rect(10, y - 2, 1, 2, C('#d8d0c0')); }
    else if (hat === 'beret') { b.rect(2, y - 2, 12, 3, hc); b.rect(3, y - 3, 9, 1, hc); b.rect(3, y - 2, 4, 1, hh); b.set(7, y - 4, hd); b.rect(4, y + 1, 9, 1, hd); }
    else if (hat === 'helm') { b.rect(3, y - 2, 12, 4, C('#c9a13c')); b.rect(4, y - 3, 10, 1, C('#c9a13c')); b.rect(3, y + 2, 12, 1, C('#8a6a1c')); b.rect(5, y - 2, 4, 1, C('#fff3b0')); b.rect(8, y - 6, 2, 3, C('#b0413a')); b.rect(8, y + 2, 2, 3, C('#8a6a1c')); }
    else if (hat === 'wig') { const w = pal.hatCol || C('#f1ede0'); b.rect(4, y - 2, 10, 3, w); b.rect(5, y - 3, 8, 1, w); b.rect(2, y, 3, 7, w); b.rect(13, y, 2, 6, sh(w, 0.85)); for (const [px, py] of [[2, 3], [2, 6], [14, 2], [14, 5], [3, 1]]) b.set(px, py + y, sh(w, 0.8)); }
    else if (hat === 'scholar') { b.rect(1, y - 3, 16, 1, hh); b.rect(2, y - 2, 14, 1, hc); b.rect(4, y - 1, 10, 2, hc); b.rect(15, y - 2, 1, 5, GOLD); b.set(15, y + 3, sh(GOLD, 0.7)); }
    if (hat === 'beanie') { b.rect(4, y - 2, 10, 3, hc); b.rect(5, y - 3, 8, 1, hc); b.rect(4, y + 1, 10, 1, hh); b.rect(8, y - 5, 2, 2, hh); b.rect(5, y - 2, 3, 1, hh); }
    else if (hat === 'fedora') { b.rect(1, y + 1, 16, 1, hd); b.rect(5, y - 4, 8, 5, hc); b.rect(5, y, 8, 1, INK); b.rect(6, y - 4, 3, 1, hh); b.rect(8, y - 5, 3, 1, hc); }
    else if (hat === 'fez') { b.rect(6, y - 5, 6, 6, C('#b0283a')); b.rect(6, y - 5, 6, 1, C('#d8485a')); b.rect(12, y - 5, 1, 5, INK); b.rect(12, y, 2, 2, INK); }
    else if (hat === 'cowboy') { b.rect(1, y + 1, 16, 1, hd); b.set(0, y, hd); b.set(17, y, hd); b.rect(5, y - 4, 8, 5, hc); b.rect(8, y - 4, 2, 1, hd); b.rect(5, y, 8, 1, sh(hc, 0.5)); b.rect(6, y - 3, 2, 1, hh); }
    else if (hat === 'crown') { b.rect(4, y - 1, 10, 2, GOLD); for (const x of [4, 7, 10, 13]) b.rect(x, y - 3, 1, 2, GOLD); b.set(7, y, C('#d9483b')); b.set(10, y, C('#3f88c8')); b.rect(5, y - 1, 3, 1, C('#fff3b0')); }
    else if (hat === 'headphones') { b.rect(4, y - 2, 10, 1, IRON); b.rect(3, y - 1, 1, 3, IRON); b.rect(14, y - 1, 1, 3, IRON); b.rect(2, y + 2, 2, 4, C('#2a2d34')); b.rect(14, y + 2, 2, 4, C('#2a2d34')); b.set(2, y + 3, C('#e85a6a')); b.set(15, y + 3, C('#e85a6a')); }
    else if (hat === 'shemagh') { b.rect(3, y - 2, 12, 4, (x, yy) => ((x + yy) % 2 ? C('#f6f0e6') : hc)); b.rect(4, y - 3, 10, 1, C('#f6f0e6')); b.rect(2, y + 2, 2, 9, (x, yy) => ((x + yy) % 2 ? C('#f6f0e6') : hc)); b.rect(14, y + 2, 2, 8, (x, yy) => ((x + yy) % 2 ? C('#e8e2d0') : hc)); b.rect(3, y - 1, 12, 1, INK); b.rect(3, y, 12, 1, C('#2a2d34')); }
    return b.outline(INK).toCanvas();
  };
  // ---- the walker's wardrobe ----
  OQ.FITS = [
    { id: 'suit', name: 'Black suit, olive vest', pal: { jacket: '#2a2228', trim: '#f2c94c', vest: '#6b7a4a', shirt: '#2a2228', pants: '#241c22', pearls: true } },
    { id: 'leather', name: 'Leather jacket', pal: { jacket: '#7a4a26', trim: '#a8703f', vest: '#e8e2d0', shirt: '#7a4a26', pants: '#3a5078' } },
    { id: 'vest', name: 'Vest and rolled sleeves', pal: { jacket: '#1c1c22', vest: '#6b7a4a', trim: '#f2c94c', shirt: '#1c1c22', pants: '#3a3028', pearls: true } },
    { id: 'hoodie', name: 'Grey hoodie', pal: { shirt: '#6a7684', hoodie: true, pants: '#2c3350' } },
    { id: 'coat', name: 'Camel overcoat', pal: { jacket: '#b08850', coat: true, vest: '#2a2228', shirt: '#2a2228', pants: '#2a2228', scarf: '#7a3b32' } },
    { id: 'linen', name: 'White linen', pal: { shirt: '#f3ead8', pants: '#c9b89a' } },
    { id: 'thobe', name: 'White thobe', pal: { shirt: '#f6f0e6', robe: true, pants: '#f6f0e6' } },
    { id: 'tux', name: 'Tuxedo', pal: { jacket: '#16141a', vest: '#f6f0e6', shirt: '#16141a', pants: '#16141a', bow: true } },
    { id: 'track', name: 'Green tracksuit', pal: { jacket: '#1f6a4a', vest: '#1f6a4a', trim: '#ffffff', shirt: '#1f6a4a', pants: '#1f6a4a', stripe: '#ffffff' } },
    { id: 'denim', name: 'Denim jacket', pal: { jacket: '#4a6a9a', trim: '#c9a878', vest: '#2a2228', shirt: '#4a6a9a', pants: '#2a2228' } },
    { id: 'redleather', name: 'Red leather jacket', pal: { jacket: '#8a2a2a', trim: '#2a2228', vest: '#1c1c22', shirt: '#8a2a2a', pants: '#1c1c22' } },
  ];
  OQ.HATS = [{ id: 'none', name: 'No hat' }, { id: 'cap', name: 'Flat cap', col: '#4a4a52' }, { id: 'beanie', name: 'Beanie', col: '#b0413a' }, { id: 'fedora', name: 'Fedora', col: '#3a3028' }, { id: 'fez', name: 'Fez' }, { id: 'cowboy', name: 'Wide-brim hat', col: '#a8703f' }, { id: 'shemagh', name: 'Shemagh', col: '#b0283a' }, { id: 'headphones', name: 'Headphones' }, { id: 'beret', name: 'Beret', col: '#2a2228' }, { id: 'wizard', name: 'Pointed hat', col: '#4a3a8a' }, { id: 'crown', name: 'Crown' }];
  const WARRIOR = { jacket: '#4a5260', vest: '#6a7484', trim: '#c9a13c', shirt: '#4a5260', pants: '#2a2d34', armor: '#8a94a4', cloak: '#3a4a9a' };
  OQ.paintSword = function () { const b = new Buf(9, 26); for (let j = 0; j < 17; j++) { b.set(3, 1 + j, C('#bfe6ff')); b.set(4, 1 + j, C('#ffffff')); b.set(5, 1 + j, C('#7fb7d6')); } b.set(4, 0, C('#ffffff')); b.rect(1, 18, 7, 2, GOLD); b.rect(3, 20, 3, 4, C('#6a4526')); b.rect(3, 24, 3, 2, GOLD); return b.outline(INK).toCanvas(); };
  const LK = { p: 'prop', c: 'shirt', h: 'hat', hc: 'hatCol', j: 'jacket', v: 'vest', tr: 'trim', ap: 'apron', sc: 'scarf', b: 'beard', hr: 'hair', lh: 'longHair', st: 'style', gl: 'glasses', rb: 'robe', cl: 'cloak', ar: 'armor', bz: 'buzz', pe: 'pearls' };
  // A villager's look comes from the brief registered for it: a trade, not a face.
  OQ.lookOf = function (name) {
    const L = (OQ.LOOKS || {})[name]; if (!L) return null;
    const pal = { skin: SKIN[L.s || 0], pants: C(['#3a3f5a', '#4a3a2a', '#2c3350', '#5a4a3a'][(L.s || 0) % 4]) };
    for (const k in L) { const n = LK[k]; if (!n || k === 'p' || k === 's') continue; const v = L[k]; pal[n] = typeof v === 'string' && v[0] === '#' ? C(v) : v; }
    if (L.h === 'goggles') { pal.goggles = 1; delete pal.hat; }
    if (!pal.shirt) pal.shirt = pal.jacket || C('#6a4a8a');
    if (!pal.hair) pal.hair = C(['#2a1c14', '#4a3220', '#1c1c22', '#6a4526'][(L.s || 0) % 4]);
    pal.prop = L.p || null;
    return pal;
  };
  OQ.walkerSet = function (fitId, hatId, war) {
    const f = war ? { pal: WARRIOR } : OQ.FITS.find((x) => x.id === fitId) || OQ.FITS[0], q = {}, hat = OQ.HATS.find((x) => x.id === hatId);
    if (hat && hat.id !== 'none' && !war) { q.hat = hat.id; if (hat.col) q.hatCol = C(hat.col); }
    for (const k in f.pal) q[k] = typeof f.pal[k] === 'string' ? C(f.pal[k]) : f.pal[k];
    return OQ.charSet(Object.assign(q, { skin: C('#e0a06a'), hair: C('#3a2416'), beard: C('#4a2e1c'), buzz: true }));
  };
  // ---- instruments, held in front while playing ----
  OQ.INSTRUMENTS = [{ id: 'oud', name: 'Oud' }, { id: 'guitar', name: 'Guitar' }, { id: 'ney', name: 'Ney' }, { id: 'violin', name: 'Violin' }, { id: 'trumpet', name: 'Trumpet' }, { id: 'darbuka', name: 'Darbuka' }, { id: 'piano', name: 'Pocket piano' }];
  OQ.paintInstrument = function (id) {
    const b = new Buf(12, 12), tan = C('#d9a441'), dk = C('#6a4526');
    if (id === 'oud') { b.disc(4, 8, 3.6, 3.4, (x, y, u, v) => (u + v < -0.5 ? C('#f2c94c') : tan)); b.set(4, 8, dk); b.line(6, 6, 10, 2, dk); b.rect(10, 1, 2, 2, dk); }
    else if (id === 'guitar') { b.disc(4, 8, 3, 3, C('#b9623c')); b.disc(5, 5, 2, 2, C('#b9623c')); b.set(4, 7, INK); b.line(6, 4, 10, 0, dk); }
    else if (id === 'ney') { b.line(1, 9, 10, 3, C('#d9c29a')); b.set(4, 7, dk); b.set(6, 6, dk); b.set(8, 5, dk); }
    else if (id === 'violin') { b.disc(4, 8, 2.6, 3, C('#a8532a')); b.line(5, 5, 8, 1, dk); b.line(0, 4, 9, 9, C('#e8e2d0')); }
    else if (id === 'trumpet') { b.rect(2, 6, 7, 2, C('#f2c94c')); b.rect(9, 5, 2, 4, C('#fff3b0')); b.rect(4, 4, 1, 2, C('#c99a3c')); b.rect(6, 4, 1, 2, C('#c99a3c')); }
    else if (id === 'qanun') { for (let j = 0; j < 5; j++) b.rect(1, 5 + j, 10 - j, 1, j === 0 ? C('#b9834a') : C('#8a5a2a')); for (let x = 2; x < 10; x += 2) b.rect(x, 5, 1, 5 - (x >> 1) + 1, C('#fff3c8')); }
    else if (id === 'darbuka') { b.rect(2, 3, 7, 2, C('#e8e2d0')); b.rect(3, 5, 5, 3, C('#3f9a94')); b.rect(4, 8, 3, 2, C('#2a6f6e')); b.rect(3, 10, 5, 2, C('#3f9a94')); }
    else { b.rect(1, 6, 10, 4, C('#2a1c14')); for (let x = 2; x < 10; x++) b.set(x, 8, x % 2 ? C('#ffffff') : C('#d8d0c0')); }
    return b.outline(INK).toCanvas();
  };
  // ---- strays: frame 0 and 1 walk ----
  OQ.paintAnimal = function (kind, col, frame, patch) {
    const c = C(col), d = sh(c, 0.72), l = sh(c, 1.25), w = C('#f3ead8'), pink = C('#f0a0b0'), f = frame ? 1 : 0;
    if (kind === 'cat') {
      const b = new Buf(18, 14);
      b.disc(7, 8.5, 5, 3, (x, y, u, v) => (v < -0.35 ? l : v > 0.45 ? (patch ? w : d) : c));
      if (!patch) for (const sx of [4, 6, 8]) { b.set(sx, 6, d); b.set(sx, 7, d); }
      b.disc(13, 6, 3, 3, (x, y, u, v) => (v > 0.4 && patch ? w : v < -0.4 ? l : c));
      b.set(11, 2, c); b.set(11, 3, c); b.set(12, 3, c); b.set(15, 2, c); b.set(15, 3, c); b.set(14, 3, c); b.set(12, 3, pink); b.set(14, 3, pink);
      b.set(12, 6, C('#7ac74f')); b.set(14, 6, C('#7ac74f')); b.set(13, 7, pink); b.set(16, 7, w); b.set(17, 6, w); b.set(17, 8, w);
      for (const [x, ph] of [[3, 0], [5, 1], [9, 1], [11, 0]]) { const up = ph === f ? 1 : 0; b.rect(x, 11, 1, 2 - up, d); b.set(x, 12 - up, patch ? w : sh(d, 0.85)); }
      b.set(2, 8, c); b.set(1, 7, c); b.set(1, 6 - f, c); b.set(0, 5 - f, c); b.set(0, 4 - f, d); b.set(f ? 1 : 0, 3 - f, d);
      return b.outline(INK).toCanvas();
    }
    if (kind === 'dog') {
      const b = new Buf(22, 16);
      b.disc(9, 9, 6, 3.4, (x, y, u, v) => (v < -0.4 ? l : v > 0.4 ? (patch ? w : d) : c));
      if (patch) b.disc(7, 8, 2, 1.6, d);
      b.disc(16, 6, 3.4, 3.2, (x, y, u, v) => (v < -0.4 ? l : c)); b.rect(18, 6, 3, 3, patch ? w : l); b.set(21, 6, INK); b.set(20, 6, INK); b.set(20, 9, C('#8a3a32'));
      b.rect(13, 3, 2, 5, d); b.set(14, 8, d); b.set(17, 5, INK); b.set(17, 4, l);
      b.rect(13, 8, 1, 3, C('#d9483b')); b.set(13, 11, GOLD);
      for (const [x, ph] of [[4, 0], [6, 1], [11, 1], [13, 0]]) { const up = ph === f ? 1 : 0; b.rect(x, 12, 2, 3 - up, d); b.set(x + 1, 14 - up, patch ? w : sh(d, 0.8)); }
      b.set(3, 7, c); b.set(2, 6 - f, c); b.set(1, 5 - f * 2, c); b.set(1, 4 - f * 2, l);
      return b.outline(INK).toCanvas();
    }
    if (kind === 'hen') {
      const b = new Buf(14, 14), comb = C('#d9483b'), yel = C('#f2c94c');
      b.disc(6, 8, 4, 3.6, (x, y, u, v) => (v < -0.4 ? l : c)); b.disc(5, 8, 2.4, 1.8, d);
      b.set(1, 6, c); b.set(1, 5, d); b.set(2, 4, c); b.set(1, 3, d); b.set(2, 5, c); b.set(0, 4, d);
      const hy = f ? 1 : 0; b.rect(9, 3 + hy, 3, 4, c); b.rect(9, 6 + hy, 2, 2, c); b.rect(9, 1 + hy, 3, 2, comb); b.set(10, 0 + hy, comb); b.set(12, 5 + hy, yel); b.set(13, 5 + hy, sh(yel, 0.8)); b.set(11, 4 + hy, INK); b.set(11, 7 + hy, comb);
      b.rect(5, 12, 1, 2, yel); b.rect(8, 12 - (f ? 1 : 0), 1, 2, yel); b.set(6, 13, yel); b.set(9, 13 - (f ? 1 : 0), yel);
      return b.outline(INK).toCanvas();
    }
    if (kind === 'rabbit') {
      const b = new Buf(14, 13), hop = f ? 1 : 0;
      b.disc(6, 8 - hop, 4, 3, (x, y, u, v) => (v < -0.4 ? l : v > 0.5 ? w : c)); b.disc(10, 6 - hop, 2.6, 2.4, c);
      b.rect(9, 0 - hop + 1, 1, 4, c); b.rect(11, 1 - hop + 1, 1, 3, d); b.set(9, 2 - hop, pink);
      b.set(11, 6 - hop, INK); b.set(13, 7 - hop, pink); b.disc(1.5, 8 - hop, 1.5, 1.5, w);
      b.rect(3, 11 - hop, 3, 1, d); b.rect(8, 11 - hop, 2, 1 + hop, d); if (hop) b.rect(2, 11, 2, 1, d);
      return b.outline(INK).toCanvas();
    }
    // goat
    const b = new Buf(22, 18);
    b.disc(9, 9, 6, 3.6, (x, y, u, v) => (v < -0.4 ? l : v > 0.5 ? d : c)); if (patch) b.disc(6, 8, 2.4, 2, C('#7a5236'));
    b.disc(16, 5, 2.8, 3, c); b.rect(18, 5, 3, 3, l); b.set(20, 5, INK); b.set(17, 4, INK); b.rect(18, 8, 1, 3, w); b.set(19, 8, w);
    b.line(15, 2, 13, 0, C('#d8d0c0')); b.line(17, 2, 16, 0, C('#b8b0a0')); b.rect(13, 4, 2, 2, d);
    for (const [x, ph] of [[4, 0], [6, 1], [11, 1], [13, 0]]) { const up = ph === f ? 1 : 0; b.rect(x, 12, 2, 4 - up, d); b.rect(x, 16 - up, 2, 1, INK); }
    b.set(3, 7, c); b.set(2, 6, c); b.set(2, 5 - f, l);
    return b.outline(INK).toCanvas();
  };
  // ---- flowers: standing sprites planted along the road ----
  OQ.paintFlower = function (kind, seed) {
    seed = Math.abs(seed | 0);
    const g1 = C('#3f8f3a'), g2 = C('#74c24c'), r = (n) => hash(seed, n, 97);
    if (kind === 'sunflower') { const h = 12 + (r(1) * 5 | 0), b = new Buf(9, h + 4); b.rect(4, 5, 1, h - 1, g1); b.set(3, h - 3, g2); b.set(2, h - 4, g2); b.set(5, h - 6, g2); b.set(6, h - 7, g2); b.disc(4, 3, 3.4, 3.4, C('#f2c94c')); b.disc(4, 3, 1.6, 1.6, C('#6a4526')); b.set(4, 0, C('#ffe07a')); b.set(1, 3, C('#ffe07a')); b.set(7, 3, C('#ffe07a')); return b.outline(INK).toCanvas(); }
    if (kind === 'lavender') { const b = new Buf(9, 12); for (const [x, h] of [[1, 8], [4, 10], [7, 7]]) { b.rect(x, 12 - h + 4, 1, h - 4, g1); for (let j = 0; j < 4; j++) b.set(x + (j % 2 ? 0 : (x < 4 ? -0 : 0)), 12 - h + j, j % 2 ? C('#b48cff') : C('#8a62d8')); } b.set(2, 10, g2); b.set(6, 9, g2); return b.outline(INK).toCanvas(); }
    if (kind === 'foxglove') { const b = new Buf(7, 15), c = [C('#f08fc0'), C('#ffd0e0')]; b.rect(3, 2, 1, 13, g1); for (let j = 0; j < 5; j++) { b.rect(j % 2 ? 4 : 1, 2 + j * 2, 2, 2, c[0]); b.set(j % 2 ? 5 : 1, 3 + j * 2, c[1]); } b.set(3, 1, c[1]); b.set(2, 13, g2); b.set(4, 12, g2); return b.outline(INK).toCanvas(); }
    if (kind === 'rose') { const b = new Buf(13, 11), c = [C('#d9483b'), C('#ff8a8a'), C('#f3ead8'), C('#f08fc0')][seed % 4]; b.disc(6, 6, 5.5, 4.4, (x, y, u, v) => (v < -0.3 ? g2 : hash(x, y, seed) < 0.25 ? C('#27632e') : g1)); for (let i = 0; i < 7; i++) { const x = 2 + (r(i) * 9 | 0), y = 2 + (r(i + 9) * 6 | 0); if (b.a(x, y)) { b.set(x, y, c); b.set(x + 1, y, sh(c, 0.8)); b.set(x, y - 1, sh(c, 1.2)); } } return b.outline(INK).toCanvas(); }
    if (kind === 'pot') { const b = new Buf(9, 13), c = [C('#e85a6a'), C('#f2c94c'), C('#b48cff'), C('#ffffff')][seed % 4]; b.rect(2, 8, 5, 5, C('#b0623c')); b.rect(1, 7, 7, 2, C('#c9773f')); b.rect(2, 12, 5, 1, C('#8a4a2a')); for (let i = 0; i < 9; i++) { const x = 1 + (r(i) * 7 | 0), y = 2 + (r(i + 5) * 5 | 0); b.set(x, y, i % 3 ? g1 : g2); } for (const [x, y] of [[2, 2], [5, 1], [7, 3], [4, 4]]) { b.set(x, y, c); b.set(x, y + 1, g1); } return b.outline(INK).toCanvas(); }
    // small flowers: tulip, poppy, daisy, bluebell
    const cols = { tulip: ['#e85a6a', '#f2c94c', '#f08fc0', '#ff8a3c'], poppy: ['#d9483b'], daisy: ['#ffffff'], bluebell: ['#5f8fe8', '#8a62d8'] }[kind] || ['#ffffff'];
    const c = C(cols[seed % cols.length]), n = 2 + (seed % 2), b = new Buf(4 * n + 2, 10);
    for (let i = 0; i < n; i++) { const x = 2 + i * 4, h = 5 + ((r(i) * 4) | 0), top = 10 - h; b.rect(x, top + 2, 1, h - 2, g1); b.set(x + (i % 2 ? 1 : -1), 8 - (i % 2), g2);
      if (kind === 'tulip') { b.rect(x - 1, top, 3, 2, c); b.set(x, top - 0, sh(c, 1.25)); b.set(x, top + 2, c); }
      else if (kind === 'poppy') { b.rect(x - 1, top, 3, 2, c); b.set(x, top + 1, INK); b.set(x - 1, top, sh(c, 1.25)); }
      else if (kind === 'daisy') { b.set(x, top, c); b.set(x - 1, top + 1, c); b.set(x + 1, top + 1, c); b.set(x, top + 2, c); b.set(x, top + 1, C('#f2c94c')); }
      else { b.set(x, top + 1, c); b.set(x + 1, top + 1, sh(c, 0.8)); b.set(x + 1, top + 2, c); b.set(x - 1, top + 3, sh(c, 1.2)); } }
    return b.outline(INK).toCanvas();
  };
  OQ.paintTree = memo(OQ.paintTree, (k, s) => k + s); OQ.paintBush = memo(OQ.paintBush, (s, f) => s + ':' + (f ? f.join() : '')); OQ.paintFlower = memo(OQ.paintFlower, (k, s) => k + s);
  for (const k of ['rock', 'ore', 'mushroom', 'crystal', 'beam', 'sign', 'lamp', 'bench', 'barrel', 'crate', 'well', 'fence', 'signpost', 'notice', 'minehead', 'statue', 'chest', 'newsstand']) P[k] = memo(P[k], function () { return [].map.call(arguments, (a) => (Array.isArray(a) ? a.join() : String(a))).join('|'); });
  // ---- what each villager carries: a tool drawn from its brief, 11x13 ----
  const PC = { K: '#1d1410', I: '#3b3f48', S: '#9aa3b0', W: '#f6f0e6', P: '#efe6cf', G: '#f2c94c', O: '#e0782f', R: '#d9483b', B: '#4f76a0', L: '#8fd0f4', N: '#5f8f5a', M: '#6fc04f', V: '#b48cff', T: '#3f9a94', C: '#8a6238', D: '#5a3a26', Y: '#e7d64a', A: '#8a8d97', E: '#d9c29a', X: '#f08fc0', U: '#c9a878', Z: '#2a2d34' };
  const PROPS = {
    satchel: (r, d, l, s) => { r(1, 4, 9, 7, 'C'); r(1, 4, 9, 2, 'D'); r(4, 1, 3, 4, 'D'); r(3, 6, 5, 2, 'E'); s(5, 9, 'G'); },
    clipboard: (r, d, l, s) => { r(1, 1, 9, 11, 'C'); r(2, 2, 7, 9, 'P'); r(4, 0, 3, 2, 'S'); r(3, 4, 5, 1, 'A'); r(3, 6, 4, 1, 'A'); r(3, 8, 5, 1, 'A'); },
    wrench: (r, d, l, s) => { l(2, 12, 8, 4, 'S'); l(3, 12, 9, 4, 'A'); r(6, 1, 4, 4, 'S'); r(7, 1, 2, 2, 'K'); },
    memo: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); r(3, 3, 5, 1, 'K'); r(3, 5, 5, 1, 'A'); r(3, 7, 4, 1, 'A'); r(3, 9, 5, 1, 'A'); r(8, 1, 2, 2, 'E'); },
    prism: (r, d, l, s) => { l(5, 1, 1, 11, 'L'); l(5, 1, 9, 11, 'L'); r(1, 11, 9, 1, 'W'); for (let i = 0; i < 4; i++) s(7 + (i % 2), 4 + i, ['R', 'Y', 'M', 'L'][i]); },
    stopwatch: (r, d, l, s) => { d(5, 7, 4.4, 4.4, 'S'); d(5, 7, 3, 3, 'W'); r(4, 1, 3, 2, 'I'); r(5, 4, 1, 3, 'K'); s(5, 7, 'R'); s(7, 5, 'K'); },
    lantern: (r, d, l, s) => { r(3, 0, 5, 1, 'I'); r(2, 1, 7, 2, 'I'); r(2, 3, 7, 6, 'G'); r(3, 4, 5, 4, 'W'); r(2, 9, 7, 2, 'I'); },
    hourglass: (r, d, l, s) => { r(1, 0, 9, 2, 'C'); r(1, 11, 9, 2, 'C'); for (let j = 0; j < 5; j++) { r(2 + j * 0.8, 2 + j, 7 - j * 1.6, 1, 'W'); r(2 + j * 0.8, 10 - j, 7 - j * 1.6, 1, j < 2 ? 'Y' : 'W'); } s(5, 6, 'Y'); },
    key: (r, d, l, s) => { d(3, 3, 2.6, 2.6, 'G'); d(3, 3, 1, 1, 'K'); l(4, 5, 8, 11, 'G'); r(7, 9, 3, 1, 'G'); r(8, 11, 2, 1, 'G'); },
    magnifier: (r, d, l, s) => { d(4, 4, 3.6, 3.6, 'S'); d(4, 4, 2.3, 2.3, 'L'); s(3, 3, 'W'); l(6, 7, 10, 11, 'C'); },
    stamp: (r, d, l, s) => { r(2, 8, 7, 3, 'I'); r(3, 3, 5, 5, 'C'); r(4, 1, 3, 2, 'D'); r(2, 11, 7, 1, 'R'); },
    checklist: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); for (let k = 0; k < 3; k++) { l(2, 4 + k * 3, 3, 5 + k * 3, 'N'); l(3, 5 + k * 3, 5, 2 + k * 3, 'N'); r(6, 4 + k * 3, 3, 1, 'A'); } },
    flag: (r, d, l, s) => { r(1, 0, 1, 13, 'C'); for (let j = 0; j < 6; j++) for (let i = 2; i < 10; i++) if (!(i > 7 && Math.abs(j - 2.5) < i - 7)) s(i, 1 + j, (i + j) % 2 ? 'W' : 'K'); },
    book: (r, d, l, s) => { r(1, 2, 9, 9, 'R'); r(1, 2, 2, 9, 'D'); r(3, 4, 5, 1, 'P'); r(3, 6, 5, 1, 'P'); r(3, 8, 4, 1, 'P'); r(2, 11, 8, 1, 'E'); },
    oud: (r, d, l, s) => { d(4, 8, 3.8, 3.6, 'E'); d(4, 8, 1.2, 1.2, 'D'); l(6, 6, 10, 1, 'D'); r(9, 0, 2, 2, 'D'); for (let i = 0; i < 3; i++) l(5 + i * 0.6, 10, 8 + i * 0.5, 2, 'W'); },
    dictionary: (r, d, l, s) => { r(0, 2, 11, 9, 'B'); r(1, 3, 9, 7, 'P'); r(0, 2, 2, 9, 'Z'); for (let k = 0; k < 3; k++) r(3, 4 + k * 2, 6 - k, 1, 'A'); r(9, 4, 1, 2, 'R'); r(9, 7, 1, 2, 'Y'); },
    cluster: (r, d, l, s) => { for (const [x, y] of [[1, 3], [3, 2], [2, 5], [4, 4]]) d(x + 0.5, y + 0.5, 1.4, 1.4, 'B'); for (const [x, y] of [[7, 7], [9, 6], [8, 10], [6, 9]]) d(x, y, 1.4, 1.4, 'O'); },
    arrow: (r, d, l, s) => { d(2, 9, 2, 2, 'B'); d(9, 3, 2, 2, 'R'); l(3, 8, 8, 4, 'K'); r(7, 3, 3, 1, 'K'); r(9, 3, 1, 3, 'K'); },
    scales: (r, d, l, s) => { r(5, 2, 1, 9, 'S'); r(2, 11, 7, 2, 'S'); r(1, 2, 9, 1, 'S'); l(1, 3, 1, 6, 'A'); l(8, 3, 8, 7, 'A'); r(0, 6, 4, 1, 'G'); r(7, 7, 4, 1, 'G'); },
    flask: (r, d, l, s) => { r(4, 0, 3, 4, 'W'); l(4, 4, 1, 11, 'W'); l(6, 4, 9, 11, 'W'); r(1, 11, 9, 1, 'W'); r(2, 8, 7, 4, 'T'); s(4, 9, 'W'); s(7, 10, 'W'); },
    compass: (r, d, l, s) => { d(5, 1, 1.4, 1.4, 'G'); l(5, 2, 1, 12, 'S'); l(6, 2, 10, 12, 'S'); r(0, 11, 2, 2, 'K'); r(9, 11, 2, 2, 'K'); },
    lenselem: (r, d, l, s) => { d(5, 6, 2.6, 5.4, 'L'); d(5, 6, 1.4, 4, 'W'); l(1, 6, 3, 6, 'Y'); l(8, 6, 10, 6, 'Y'); },
    shield: (r, d, l, s) => { for (let j = 0; j < 12; j++) { const w = j < 7 ? 9 : 9 - (j - 6) * 1.6; r(5 - w / 2, j, w, 1, 'S'); } r(4, 3, 3, 6, 'B'); r(3, 5, 5, 2, 'G'); },
    lock: (r, d, l, s) => { r(3, 1, 5, 2, 'A'); r(3, 1, 1, 4, 'A'); r(7, 1, 1, 4, 'A'); r(1, 5, 9, 7, 'S'); r(5, 7, 1, 3, 'K'); d(5, 7, 1.4, 1.4, 'K'); },
    twopapers: (r, d, l, s) => { r(0, 3, 7, 9, 'P'); r(4, 1, 7, 9, 'W'); r(6, 3, 3, 1, 'A'); r(6, 5, 3, 1, 'A'); r(1, 8, 3, 1, 'A'); s(5, 2, 'R'); },
    lever: (r, d, l, s) => { l(0, 9, 10, 3, 'C'); l(0, 10, 10, 4, 'D'); l(4, 12, 7, 12, 'S'); l(5, 12, 6, 9, 'S'); d(9, 2, 1.6, 1.6, 'R'); },
    chip: (r, d, l, s) => { r(1, 3, 9, 7, 'Z'); r(3, 5, 5, 3, 'T'); for (const x of [2, 4, 6, 8]) { r(x, 1, 1, 2, 'G'); r(x, 10, 1, 2, 'G'); } },
    ledger: (r, d, l, s) => { r(1, 1, 9, 11, 'N'); r(2, 2, 7, 9, 'P'); for (let k = 0; k < 4; k++) r(3, 3 + k * 2, 5, 1, 'A'); r(6, 3, 2, 1, 'R'); },
    chart: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); r(2, 10, 8, 1, 'K'); r(2, 2, 1, 9, 'K'); r(4, 6, 2, 4, 'B'); r(6, 4, 2, 6, 'T'); r(8, 7, 2, 3, 'O'); },
    abacus: (r, d, l, s) => { r(0, 1, 11, 11, 'C'); r(1, 2, 9, 9, 'D'); for (let k = 0; k < 3; k++) { r(1, 3 + k * 3, 9, 1, 'A'); for (let i = 0; i < 3; i++) r(2 + i * 2 + (k % 2) * 2, 2 + k * 3, 1, 3, ['R', 'B', 'Y'][k]); } },
    umbrella: (r, d, l, s) => { for (let j = 0; j < 5; j++) { const w = 1 + j * 2.2; r(5 - w / 2, j, w, 1, j % 2 ? 'K' : 'R'); } r(5, 5, 1, 7, 'C'); r(3, 11, 3, 1, 'C'); },
    signal: (r, d, l, s) => { r(1, 1, 9, 11, 'Z'); let y = 7; for (let x = 2; x < 9; x++) { y += [-2, 1, 2, -1, -2, 2, 1][x - 2]; s(x, Math.max(2, Math.min(10, y)), 'M'); s(x, Math.max(2, Math.min(10, y)) + 1, 'N'); } },
    dice: (r, d, l, s) => { r(1, 2, 9, 9, 'W'); for (const [x, y] of [[3, 4], [7, 4], [5, 6], [3, 8], [7, 8]]) r(x, y, 1, 1, 'K'); },
    globe: (r, d, l, s) => { d(5, 5, 4.6, 4.6, 'B'); for (const [x, y] of [[3, 3], [6, 4], [4, 7], [7, 7]]) d(x, y, 1.4, 1.2, 'N'); r(1, 5, 9, 1, 'L'); r(4, 10, 3, 3, 'C'); },
    blueprint: (r, d, l, s) => { r(1, 1, 9, 11, 'B'); r(2, 3, 7, 5, 'B'); for (const [x, y, w, h] of [[2, 3, 7, 1], [2, 7, 7, 1], [2, 3, 1, 5], [8, 3, 1, 5], [4, 5, 3, 1]]) r(x, y, w, h, 'W'); r(3, 10, 5, 1, 'L'); },
    scroll: (r, d, l, s) => { r(0, 1, 11, 2, 'E'); r(0, 10, 11, 2, 'E'); r(1, 3, 9, 7, 'P'); for (let k = 0; k < 3; k++) r(2, 4 + k * 2, 7 - k, 1, 'D'); },
    tablet: (r, d, l, s) => { r(1, 1, 9, 11, 'U'); for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) { s(2 + i * 3, 3 + k * 2, 'D'); s(3 + i * 3, 2 + k * 2, 'D'); } },
    brush: (r, d, l, s) => { l(2, 12, 7, 4, 'C'); r(6, 2, 3, 3, 'A'); r(6, 0, 3, 2, 'K'); s(7, -1, 'K'); },
    charcard: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); r(3, 3, 5, 5, 'K'); r(4, 4, 3, 1, 'P'); r(5, 3, 1, 5, 'P'); r(3, 9, 5, 1, 'R'); },
    quill: (r, d, l, s) => { l(1, 12, 8, 2, 'W'); for (let j = 0; j < 6; j++) { s(7 - j, 2 + j, 'P'); s(8 - j, 2 + j, 'W'); } s(1, 12, 'K'); r(0, 11, 2, 2, 'K'); },
    inkpot: (r, d, l, s) => { r(2, 6, 7, 6, 'Z'); r(1, 5, 9, 2, 'K'); r(3, 7, 5, 3, 'V'); l(6, 5, 9, 0, 'W'); s(9, 0, 'K'); },
    pointer: (r, d, l, s) => { l(1, 12, 9, 1, 'C'); r(8, 0, 2, 2, 'W'); s(1, 12, 'K'); },
    megaphone: (r, d, l, s) => { for (let j = 0; j < 9; j++) { const w = 1 + j * 0.9; r(1, 6 - w / 2, 1, w, 'R'); } r(0, 4, 2, 5, 'K'); r(9, 1, 2, 11, 'R'); for (const y of [2, 6, 10]) s(10, y, 'W'); },
    tuningfork: (r, d, l, s) => { r(3, 0, 2, 7, 'S'); r(7, 0, 2, 7, 'S'); r(3, 7, 6, 2, 'S'); r(5, 9, 2, 4, 'A'); },
    guitar: (r, d, l, s) => { d(4, 9, 3.4, 3.2, 'O'); d(4, 6, 2.6, 2.4, 'O'); d(4, 8, 1.2, 1.2, 'K'); l(5, 5, 9, 1, 'D'); r(9, 0, 2, 2, 'D'); },
    cards: (r, d, l, s) => { for (let k = 0; k < 3; k++) { r(1 + k * 3, 3 - k, 5, 9, 'W'); r(1 + k * 3, 3 - k, 1, 9, 'A'); s(2 + k * 3, 5 - k, k === 1 ? 'R' : 'K'); } },
    coinpurse: (r, d, l, s) => { d(5, 8, 4.4, 4, 'C'); r(3, 2, 5, 3, 'D'); r(2, 4, 7, 2, 'D'); for (const [x, y] of [[4, 7], [6, 8], [5, 9]]) d(x, y, 1.3, 1.3, 'G'); },
    gears: (r, d, l, s) => { d(4, 5, 3.4, 3.4, 'S'); d(4, 5, 1.2, 1.2, 'K'); for (let k = 0; k < 6; k++) { const a = k * 1.05; s(4 + Math.cos(a) * 4, 5 + Math.sin(a) * 4, 'S'); } d(8, 9, 2.4, 2.4, 'A'); d(8, 9, 0.8, 0.8, 'K'); },
    tag: (r, d, l, s) => { for (let j = 0; j < 10; j++) { const w = j < 3 ? 3 + j * 2 : 9; r(5 - w / 2, 2 + j, w, 1, 'G'); } d(5, 4, 1, 1, 'K'); r(3, 7, 5, 1, 'K'); r(4, 9, 3, 1, 'K'); },
    invoice: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); r(3, 3, 5, 1, 'K'); for (let k = 0; k < 3; k++) { r(3, 5 + k * 2, 3, 1, 'A'); r(7, 5 + k * 2, 2, 1, 'N'); } r(3, 11, 6, 1, 'N'); },
    mirror: (r, d, l, s) => { d(5, 5, 4.2, 4.6, 'G'); d(5, 5, 2.8, 3.2, 'L'); s(4, 3, 'W'); r(4, 10, 3, 3, 'G'); },
    poster: (r, d, l, s) => { r(0, 1, 11, 11, 'C'); r(1, 2, 9, 9, 'P'); r(2, 3, 7, 2, 'R'); for (let k = 0; k < 3; k++) r(2, 6 + k * 2, 7 - k * 2, 1, 'A'); },
    gavel: (r, d, l, s) => { r(2, 1, 7, 4, 'C'); r(2, 1, 7, 1, 'E'); l(5, 5, 8, 10, 'D'); r(0, 10, 9, 2, 'D'); },
    candle: (r, d, l, s) => { r(4, 4, 3, 7, 'P'); r(2, 11, 7, 2, 'G'); r(5, 1, 1, 3, 'O'); s(5, 0, 'Y'); s(5, 2, 'W'); },
    cube: (r, d, l, s) => { r(1, 4, 7, 7, 'W'); l(1, 4, 4, 1, 'A'); l(8, 4, 10, 1, 'A'); r(4, 1, 7, 1, 'A'); l(8, 11, 10, 8, 'A'); r(10, 1, 1, 8, 'A'); },
    olive: (r, d, l, s) => { l(1, 12, 9, 2, 'N'); for (const [x, y] of [[3, 8], [6, 5], [8, 3]]) { d(x - 1.5, y, 1.8, 1.2, 'M'); d(x + 1.5, y - 1, 1.8, 1.2, 'M'); d(x, y + 1, 1.2, 1.2, 'Z'); } },
    mask: (r, d, l, s) => { d(5, 6, 4.4, 5.4, 'W'); r(2, 4, 2, 2, 'K'); r(6, 4, 2, 2, 'K'); for (let x = 3; x < 8; x++) s(x, 9 + (x % 2 ? 0 : 1), 'K'); s(1, 1, 'R'); },
    map: (r, d, l, s) => { r(0, 2, 11, 9, 'E'); for (const x of [3, 7]) r(x, 2, 1, 9, 'U'); l(1, 8, 9, 4, 'N'); l(2, 5, 8, 7, 'L'); r(7, 3, 2, 2, 'R'); },
    teapot: (r, d, l, s) => { d(5, 8, 4.2, 3.6, 'T'); r(1, 5, 9, 2, 'T'); r(3, 3, 5, 2, 'A'); l(9, 6, 10, 3, 'A'); r(0, 7, 2, 1, 'A'); s(4, 6, 'W'); },
    basket: (r, d, l, s) => { for (const [x, y, c] of [[2, 2, 'R'], [5, 1, 'M'], [8, 2, 'O']]) d(x, y + 2, 1.8, 1.8, c); r(0, 5, 11, 7, 'C'); for (let x = 1; x < 10; x += 2) r(x, 5, 1, 7, 'D'); r(0, 5, 11, 1, 'E'); },
    darbuka: (r, d, l, s) => { r(1, 1, 9, 2, 'W'); r(2, 3, 7, 4, 'T'); r(3, 7, 5, 3, 'T'); r(2, 10, 7, 3, 'T'); r(2, 3, 2, 10, 'M'); },
    slate: (r, d, l, s) => { r(0, 1, 11, 11, 'C'); r(1, 2, 9, 9, 'Z'); for (let k = 0; k < 3; k++) r(2, 4 + k * 2, 6 - k * 2, 1, 'W'); },
    hammer: (r, d, l, s) => { r(1, 1, 8, 4, 'S'); r(1, 1, 8, 1, 'A'); l(5, 5, 6, 12, 'C'); r(5, 10, 2, 3, 'D'); },
    tray: (r, d, l, s) => { r(0, 7, 11, 3, 'G'); r(0, 7, 11, 1, 'Y'); for (const x of [2, 5, 8]) { r(x - 1, 3, 3, 4, 'W'); s(x, 2, 'A'); } },
    baton: (r, d, l, s) => { l(1, 12, 9, 1, 'W'); r(0, 10, 3, 3, 'K'); s(9, 1, 'G'); },
    wave: (r, d, l, s) => { for (let x = 0; x < 11; x++) { const y = 6 + Math.round(Math.sin(x / 1.7) * 4); r(x, y, 1, 12 - y, 'B'); s(x, y, 'L'); } },
    trumpet: (r, d, l, s) => { r(1, 5, 7, 3, 'G'); for (let j = 0; j < 5; j++) r(8, 6 - j * 0.9, 1, 1 + j * 1.8, 'Y'); for (const x of [3, 5]) r(x, 2, 1, 3, 'A'); r(0, 4, 1, 5, 'A'); },
    sheetmusic: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); for (let k = 0; k < 4; k++) r(2, 3 + k * 2, 7, 1, 'A'); for (const [x, y] of [[3, 4], [6, 6], [8, 3]]) { d(x, y + 1, 1.2, 1, 'K'); r(x + 1, y - 2, 1, 3, 'K'); } },
    harp: (r, d, l, s) => { l(2, 12, 2, 2, 'C'); l(2, 2, 9, 11, 'C'); r(1, 11, 9, 2, 'D'); for (let i = 1; i < 6; i++) l(2 + i, 2 + i * 1.6, 2 + i, 11, 'W'); },
    metronome: (r, d, l, s) => { for (let j = 0; j < 11; j++) { const w = 1 + j * 0.85; r(5 - w / 2, 1 + j, w, 1, 'C'); } l(5, 2, 7, 9, 'S'); d(7, 5, 1.2, 1.2, 'K'); },
    motif: (r, d, l, s) => { for (const [x, y] of [[1, 6], [4, 6], [7, 6], [9, 2]]) { d(x, y + 2, 1.3, 1.1, 'K'); r(x + 1, y - 1, 1, 4, 'K'); } r(2, 5, 7, 1, 'K'); },
    stream: (r, d, l, s) => { for (let k = 0; k < 3; k++) { const y = 2 + k * 4; r(0, y, 7, 1, 'L'); r(6, y - 1, 1, 3, 'B'); r(7, y, 1, 1, 'B'); } },
    graphnode: (r, d, l, s) => { const N = [[2, 2], [9, 3], [5, 7], [2, 11], [9, 10]]; for (const [a, b2] of [[0, 2], [1, 2], [2, 3], [2, 4], [0, 1]]) l(N[a][0], N[a][1], N[b2][0], N[b2][1], 'A'); for (const [x, y] of N) d(x, y, 1.6, 1.6, 'T'); },
    dectree: (r, d, l, s) => { l(5, 1, 2, 6, 'A'); l(5, 1, 8, 6, 'A'); l(2, 6, 1, 11, 'A'); l(2, 6, 4, 11, 'A'); d(5, 1, 1.5, 1.5, 'V'); for (const [x, y] of [[2, 6], [8, 6], [1, 11], [4, 11]]) d(x, y, 1.3, 1.3, 'L'); },
    neuralnet: (r, d, l, s) => { for (let c = 0; c < 3; c++) for (let i = 0; i < 3 - (c === 2 ? 2 : 0); i++) { const x = 1 + c * 4, y = c === 2 ? 6 : 2 + i * 4; if (c < 2) for (let j = 0; j < (c === 1 ? 1 : 3); j++) l(x, y, x + 4, c === 1 ? 6 : 2 + j * 4, 'A'); d(x, y, 1.4, 1.4, c === 1 ? 'T' : 'B'); } },
    bellcurve: (r, d, l, s) => { r(0, 11, 11, 1, 'K'); for (let x = 0; x < 11; x++) { const y = 11 - Math.round(9 * Math.exp(-((x - 5) * (x - 5)) / 7)); r(x, y, 1, 11 - y, 'L'); s(x, y, 'B'); } },
    diagram: (r, d, l, s) => { for (const [x, y] of [[1, 1], [9, 1], [1, 10], [9, 10]]) d(x, y, 1.4, 1.4, 'V'); r(3, 1, 5, 1, 'A'); r(3, 10, 5, 1, 'A'); r(1, 3, 1, 5, 'A'); r(9, 3, 1, 5, 'A'); s(7, 0, 'A'); s(7, 2, 'A'); },
    symmetry: (r, d, l, s) => { for (let j = 0; j < 11; j++) s(5, 1 + j, 'A'); for (const [x, y] of [[2, 3], [1, 5], [3, 7], [2, 9]]) { r(x, y, 2, 2, 'V'); r(10 - x - 2, y, 2, 2, 'X'); } },
    pillar: (r, d, l, s) => { r(1, 0, 9, 2, 'W'); r(1, 11, 9, 2, 'W'); r(2, 2, 7, 9, 'P'); for (const x of [3, 5, 7]) r(x, 2, 1, 9, 'A'); },
    puzzle: (r, d, l, s) => { r(1, 2, 8, 8, 'O'); d(9, 5, 1.8, 1.8, 'O'); d(5, 2, 1.8, 1.8, 'E'); r(3, 4, 2, 2, 'Y'); },
    gameboard: (r, d, l, s) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) r(1 + i * 2.3, 2 + j * 2.3, 2, 2, (i + j) % 2 ? 'K' : 'P'); d(3, 4, 1.2, 1.2, 'R'); d(8, 9, 1.2, 1.2, 'B'); },
    recursion: (r, d, l, s) => { for (let k = 0; k < 3; k++) { const o = k * 2; r(o, 1 + o, 11 - o * 2, 1, 'N'); r(o, 11 - o, 11 - o * 2, 1, 'N'); r(o, 1 + o, 1, 11 - o * 2, 'N'); r(10 - o, 1 + o, 1, 11 - o * 2, 'N'); } },
    urn: (r, d, l, s) => { d(5, 8, 4.4, 4.2, 'U'); r(2, 3, 7, 3, 'U'); r(1, 2, 9, 2, 'D'); d(4, 8, 1.3, 1.3, 'R'); d(7, 9, 1.3, 1.3, 'B'); d(6, 6, 1.3, 1.3, 'W'); },
    plots: (r, d, l, s) => { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { r(1 + i * 3, 2 + j * 3, 2, 2, ['M', 'N', 'Y'][(i + j * 2) % 3]); } r(0, 1, 11, 1, 'C'); r(0, 11, 11, 1, 'C'); },
    interval: (r, d, l, s) => { r(1, 4, 1, 5, 'K'); r(1, 4, 3, 1, 'K'); r(1, 8, 3, 1, 'K'); r(9, 4, 1, 5, 'K'); r(7, 4, 3, 1, 'K'); r(7, 8, 3, 1, 'K'); r(2, 6, 7, 1, 'A'); d(5, 6, 1.5, 1.5, 'R'); },
    coins: (r, d, l, s) => { for (let k = 0; k < 4; k++) { d(5, 10 - k * 2.4, 4, 1.6, 'G'); r(1, 10 - k * 2.4, 8, 1, 'Y'); } },
    curvefit: (r, d, l, s) => { r(1, 11, 10, 1, 'K'); r(1, 1, 1, 11, 'K'); for (let x = 2; x < 11; x++) s(x, 10 - Math.round((x - 1) * 0.9), 'R'); for (const [x, y] of [[3, 8], [5, 5], [7, 5], [8, 2], [4, 9]]) d(x, y, 1.2, 1.2, 'B'); },
    margin: (r, d, l, s) => { for (const [x, y] of [[1, 2], [3, 1], [2, 4]]) d(x, y, 1.3, 1.3, 'B'); for (const [x, y] of [[8, 11], [9, 8], [7, 9]]) d(x, y, 1.3, 1.3, 'R'); l(0, 9, 10, 0, 'K'); l(0, 11, 10, 2, 'A'); l(0, 7, 8, 0, 'A'); },
    bayes: (r, d, l, s) => { d(5, 6, 5, 5, 'P'); for (let x = 0; x < 11; x++) for (let y = 0; y < 13; y++) if ((x - 5) * (x - 5) / 25 + (y - 6) * (y - 6) / 25 <= 1 && x > 4) s(x, y, 'V'); r(5, 1, 1, 11, 'K'); },
    layers: (r, d, l, s) => { for (let k = 0; k < 4; k++) { r(1 + k * 0.5, 2 + k * 2.5, 9 - k, 2, ['T', 'B', 'V', 'X'][k]); } },
    loop: (r, d, l, s) => { for (let k = 0; k < 22; k++) { const a = k / 3.6; if (a > 5.4) continue; s(5 + Math.cos(a) * 4, 6 + Math.sin(a) * 4.6, 'G'); } r(7, 1, 3, 1, 'G'); r(9, 1, 1, 3, 'G'); },
    quotes: (r, d, l, s) => { for (const x of [1, 6]) { r(x, 2, 2, 3, 'K'); r(x + 2, 2, 2, 3, 'K'); r(x, 5, 1, 2, 'K'); r(x + 2, 5, 1, 2, 'K'); } r(1, 9, 9, 1, 'A'); },
    pebbles: (r, d, l, s) => { for (const [x, y, rr] of [[2, 10, 2], [6, 11, 2.4], [9, 9, 1.8], [4, 7, 2], [8, 5, 1.6], [3, 3, 1.4]]) d(x, y, rr, rr * 0.8, 'A'); },
    polytope: (r, d, l, s) => { const N = [[5, 0], [10, 4], [8, 11], [2, 11], [0, 4]]; for (let k = 0; k < 5; k++) l(N[k][0], N[k][1], N[(k + 1) % 5][0], N[(k + 1) % 5][1], 'L'); for (let k = 0; k < 5; k++) l(N[k][0], N[k][1], N[(k + 2) % 5][0], N[(k + 2) % 5][1], 'B'); },
    bridge: (r, d, l, s) => { r(0, 5, 11, 2, 'E'); for (let k = 0; k < 3; k++) { const cx = 2 + k * 4; for (let a = 0; a < 7; a++) s(cx + Math.cos(Math.PI * a / 6) * 1.8, 7 + 3 - Math.sin(Math.PI * a / 6) * 3.2, 'C'); } r(0, 11, 11, 2, 'C'); },
    sinewave: (r, d, l, s) => { r(0, 6, 11, 1, 'A'); for (let x = 0; x < 11; x++) s(x, 6 - Math.round(Math.sin(x / 1.75) * 5), 'T'); for (let x = 0; x < 11; x++) s(x, 6 - Math.round(Math.sin(x / 0.9) * 2.5), 'X'); },
    phase: (r, d, l, s) => { for (let k = 0; k < 30; k++) { const a = k / 3.4, rr = 0.4 + k * 0.16; s(5 + Math.cos(a) * rr, 6 + Math.sin(a) * rr, k > 20 ? 'R' : 'O'); } },
    surface: (r, d, l, s) => { for (let i = 0; i < 4; i++) for (let x = 0; x < 11; x++) { const y = 2 + i * 3 + Math.round(Math.sin((x + i * 2) / 2) * 1.4); s(x, y, 'T'); } for (let x = 0; x < 11; x += 3) for (let j = 0; j < 11; j++) s(x, 1 + j, 'A'); },
    torus: (r, d, l, s) => { d(5, 6, 5, 4.4, 'V'); d(5, 6, 2.2, 1.6, null); for (let x = 0; x < 11; x++) for (let y = 0; y < 13; y++) if ((x - 5) * (x - 5) / 4.8 + (y - 6) * (y - 6) / 2.6 <= 1) b0(x, y); function b0(x, y) { s(x, y, 'K'); } d(3, 4, 1.2, 1, 'W'); },
    numbers: (r, d, l, s) => { r(1, 1, 9, 11, 'P'); for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) s(2 + i * 2, 3 + k * 3, 'K'); for (let k = 0; k < 3; k++) { s(3, 3 + k * 3, 'R'); s(6, 4 + k * 3, 'B'); } },
    syntaxtree: (r, d, l, s) => { l(5, 1, 2, 5, 'A'); l(5, 1, 8, 5, 'A'); l(2, 5, 1, 10, 'A'); l(2, 5, 4, 10, 'A'); l(8, 5, 7, 10, 'A'); l(8, 5, 10, 10, 'A'); for (const [x, y] of [[5, 1], [2, 5], [8, 5]]) r(x - 1, y - 1, 3, 2, 'N'); for (const x of [1, 4, 7, 10]) r(x - 1, 10, 2, 2, 'M'); },
    top: (r, d, l, s) => { for (let j = 0; j < 6; j++) { const w = 9 - j * 1.4; r(5 - w / 2, 2 + j, w, 1, j % 2 ? 'R' : 'W'); } r(5, 8, 1, 4, 'S'); r(4, 0, 3, 2, 'C'); l(0, 2, 2, 1, 'A'); l(9, 2, 11, 1, 'A'); },
    dice2: (r, d, l, s) => { r(0, 2, 6, 6, 'W'); r(5, 6, 6, 6, 'R'); for (const [x, y] of [[2, 4], [4, 6]]) r(x, y, 1, 1, 'K'); for (const [x, y] of [[7, 8], [9, 10], [7, 10], [9, 8]]) r(x, y, 1, 1, 'W'); },
    trowel: (r, d, l, s) => { for (let j = 0; j < 7; j++) { const w = 7 - j; r(5 - w / 2, 1 + j, w, 1, 'S'); } r(5, 8, 1, 2, 'A'); r(3, 10, 5, 3, 'C'); },
    blocks: (r, d, l, s) => { r(1, 8, 9, 4, 'R'); r(2, 4, 7, 4, 'B'); r(3, 0, 5, 4, 'Y'); s(5, 2, 'K'); s(5, 6, 'K'); s(5, 10, 'K'); },
    palette: (r, d, l, s) => { d(5, 7, 5, 5, 'E'); d(8, 9, 1.4, 1.4, null); for (let x = 0; x < 11; x++) for (let y = 0; y < 13; y++) if ((x - 8) * (x - 8) + (y - 9) * (y - 9) < 2.4) s(x, y, 'K'); for (const [x, y, c] of [[3, 4, 'R'], [6, 3, 'B'], [2, 7, 'Y'], [4, 9, 'N'], [7, 6, 'V']]) d(x, y, 1.3, 1.3, c); },
    sketch: (r, d, l, s) => { r(1, 1, 9, 11, 'E'); d(4, 5, 2.4, 2.4, 'K'); d(8, 8, 1.8, 1.8, 'K'); l(4, 5, 8, 8, 'D'); for (let k = 0; k < 5; k++) s(4 + Math.cos(k) * 3, 5 + Math.sin(k) * 3, 'D'); r(2, 10, 6, 1, 'A'); },
    goldleaf: (r, d, l, s) => { r(1, 2, 9, 9, 'G'); for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const dd = Math.abs((x % 4) - 2) + Math.abs((y % 4) - 2); if (dd < 2) s(1 + x, 2 + y, 'Y'); else if (dd > 3) s(1 + x, 2 + y, 'C'); } },
    chisel: (r, d, l, s) => { r(4, 0, 3, 7, 'S'); r(4, 0, 3, 1, 'W'); r(3, 7, 5, 4, 'C'); r(3, 11, 5, 2, 'D'); },
    curve: (r, d, l, s) => { for (let x = 0; x < 11; x++) { const y = 11 - Math.round(10 * Math.pow(x / 10, 2.2)); for (let k = 0; k < 2; k++) s(x, y + k, k ? 'B' : 'L'); } r(0, 11, 11, 1, 'A'); },
    fractal: (r, d, l, s) => { const br = (x, y, len, a, dep) => { const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; l(x, y, x2, y2, dep > 1 ? 'N' : 'M'); if (dep < 3) { br(x2, y2, len * 0.62, a - 0.6, dep + 1); br(x2, y2, len * 0.62, a + 0.6, dep + 1); } }; br(5, 12, 4.5, -Math.PI / 2, 1); },
    dome: (r, d, l, s) => { d(5, 7, 5, 5.4, 'T'); for (let x = 0; x < 11; x++) for (let y = 8; y < 13; y++) s(x, y, null); r(0, 7, 11, 1, 'E'); r(1, 8, 9, 5, 'P'); r(4, 10, 3, 3, 'D'); r(5, 0, 1, 2, 'G'); },
  };
  OQ.paintProp = memo(function (id) {
    const b = new Buf(11, 13), col = (c) => (c == null ? null : C(PC[c] || PC.K));
    const r = (x, y, w, h, c) => b.rect(Math.round(x), Math.round(y), Math.round(w), Math.round(h), col(c));
    const d = (x, y, rx, ry, c) => b.disc(x, y, rx, ry, col(c));
    const l = (x0, y0, x1, y1, c) => b.line(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), col(c));
    const s = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (c == null) b.clear(x, y); else b.set(x, y, col(c)); };
    const f = PROPS[id]; if (!f) return null;
    try { f(r, d, l, s, b); } catch (e) { b.rect(3, 4, 5, 5, C(PC.A)); }
    return b.outline(INK).toCanvas();
  }, (id) => id);
  OQ.PROP_IDS = Object.keys(PROPS);
  OQ.charSet = function (pal) {
    const right = [0, 1, 2, 3, 4, 5].map((f) => OQ.paintChar(pal, f));
    const left = right.map((cv) => { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d'); g.translate(cv.width, 0); g.scale(-1, 1); g.drawImage(cv, 0, 0); return c; });
    return { right, left };
  };
  OQ.SKIN = SKIN;
})();
