// OQ Village core: hashing, noise, colour, pixel buffer, bitmap font.
// Everything hangs off one namespace so the files can stay plain scripts.
(function () {
  const OQ = (window.OQ = window.OQ || {});
  OQ.TS = 8; // tile size in world pixels

  // ---- deterministic hash + value noise -------------------------------------
  OQ.hash = function (x, y, s) {
    let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul((s | 0) + 17, 1274126177)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  };
  OQ.rng = function (seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  OQ.noise1 = function (x, s) {
    const i = Math.floor(x), f = smooth(x - i);
    return OQ.hash(i, 0, s) * (1 - f) + OQ.hash(i + 1, 0, s) * f;
  };
  OQ.noise2 = function (x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = smooth(x - xi), fy = smooth(y - yi);
    const a = OQ.hash(xi, yi, s), b = OQ.hash(xi + 1, yi, s), c = OQ.hash(xi, yi + 1, s), d = OQ.hash(xi + 1, yi + 1, s);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  OQ.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  OQ.lerp = (a, b, t) => a + (b - a) * t;

  // ---- colour ----------------------------------------------------------------
  OQ.C = function (hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  OQ.sh = (c, f) => [OQ.clamp(c[0] * f, 0, 255), OQ.clamp(c[1] * f, 0, 255), OQ.clamp(c[2] * f, 0, 255)];
  OQ.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  OQ.css = (c, a) => (a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`);

  // ---- pixel buffer: every sprite is painted into one of these ---------------
  class Buf {
    constructor(w, h) {
      this.w = w | 0; this.h = h | 0;
      this.d = new Uint8ClampedArray(this.w * this.h * 4);
    }
    set(x, y, c, a) {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = (y * this.w + x) * 4, d = this.d;
      if (a == null || a >= 1) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; return; }
      if (d[i + 3] === 0) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a * 255; return; }
      d[i] += (c[0] - d[i]) * a; d[i + 1] += (c[1] - d[i + 1]) * a; d[i + 2] += (c[2] - d[i + 2]) * a;
    }
    clear(x, y) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      this.d[((y | 0) * this.w + (x | 0)) * 4 + 3] = 0;
    }
    a(x, y) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
      return this.d[((y | 0) * this.w + (x | 0)) * 4 + 3];
    }
    // c may be a colour or a function (x, y) -> colour | null
    rect(x, y, w, h, c, a) {
      const fn = typeof c === 'function';
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const col = fn ? c(x + i, y + j) : c;
        if (col) this.set(x + i, y + j, col, a);
      }
    }
    // multiply existing pixels (shadows and highlights)
    shade(x, y, w, h, f) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const px = x + i, py = y + j;
        if (px < 0 || py < 0 || px >= this.w || py >= this.h) continue;
        const k = (py * this.w + px) * 4, d = this.d;
        if (!d[k + 3]) continue;
        d[k] *= f; d[k + 1] *= f; d[k + 2] *= f;
      }
    }
    line(x0, y0, x1, y1, c) {
      x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let e = dx + dy;
      for (;;) {
        this.set(x0, y0, c);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * e;
        if (e2 >= dy) { e += dy; x0 += sx; }
        if (e2 <= dx) { e += dx; y0 += sy; }
      }
    }
    disc(cx, cy, rx, ry, c) {
      const fn = typeof c === 'function';
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const u = (x - cx) / rx, v = (y - cy) / ry;
          if (u * u + v * v <= 1) { const col = fn ? c(x, y, u, v) : c; if (col) this.set(x, y, col); }
        }
    }
    // dark rim around every opaque shape: the thing that makes sprites read as pixel art
    outline(c) {
      const w = this.w, h = this.h, src = this.d, hit = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (src[(y * w + x) * 4 + 3]) continue;
        if (this.a(x - 1, y) || this.a(x + 1, y) || this.a(x, y - 1) || this.a(x, y + 1)) hit.push(x, y);
      }
      for (let i = 0; i < hit.length; i += 2) this.set(hit[i], hit[i + 1], c);
      return this;
    }
    toCanvas() {
      const cv = document.createElement('canvas');
      cv.width = this.w; cv.height = this.h;
      cv.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
      return cv;
    }
  }
  OQ.Buf = Buf;

  // ---- 3x5 bitmap font for in-world plates -----------------------------------
  const G = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
    4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
    9: '111101111001110', '.': '000000000000010', ',': '000000000010100', ':': '000010000010000', '-': '000000111000000',
    '/': '001001010100100', '?': '110001010000010', '!': '010010010000010', "'": '010010000000000', '+': '000010111010000',
    $: '011110010011110', '%': '101001010100101', '#': '101111101111101', '>': '100010001010100', '<': '001010100010001',
    '(': '010100100100010', ')': '010001001001010', '=': '000111000111000', '*': '000101010101000',
  };
  const WIDE = { N: [4, '1001110110111001' + '1001'], M: [5, '1000111011101011000110001'], W: [5, '1000110001101011101110001'] };
  const glyph = (ch) => (WIDE[ch] ? WIDE[ch] : G[ch] ? [3, G[ch]] : [3, null]);
  OQ.textW = (s) => { s = String(s).toUpperCase(); let w = 0; for (const ch of s) w += glyph(ch)[0] + 1; return w - 1; };
  // draws onto a 2d context in world pixels
  OQ.text = function (g, s, x, y, color) {
    s = String(s).toUpperCase();
    g.fillStyle = color;
    for (const ch of s) {
      const [w, gl] = glyph(ch);
      if (gl) for (let i = 0; i < gl.length; i++) if (gl[i] === '1') g.fillRect(x + (i % w), y + ((i / w) | 0), 1, 1);
      x += w + 1;
    }
  };
  // plate: dark rounded tag with text, returns width
  OQ.plate = function (g, s, cx, y, fg, bg, edge) {
    const w = OQ.textW(s) + 6, x = Math.round(cx - w / 2);
    g.fillStyle = edge || '#1c120c';
    g.fillRect(x + 1, y - 1, w - 2, 11); g.fillRect(x, y, w, 9);
    g.fillStyle = bg || '#3a2a1e';
    g.fillRect(x + 1, y, w - 2, 9);
    g.fillStyle = 'rgba(255,255,255,.08)';
    g.fillRect(x + 1, y, w - 2, 1);
    OQ.text(g, s, x + 3, y + 2, fg || '#f4e3b8');
    return w;
  };

  // ---- surface textures: (worldX, worldY) -> colour --------------------------
  const { hash, noise2, sh, mix, C } = OQ;
  OQ.tex = {
    plaster(base) {
      return (x, y) => {
        let c = sh(base, 0.94 + noise2(x / 9, y / 7, 11) * 0.12);
        const n = hash(x, y, 3);
        if (n < 0.04) c = sh(c, 0.9); else if (n > 0.97) c = sh(c, 1.06);
        if (noise2(x / 5, y / 14, 12) > 0.86) c = sh(c, 0.88); // damp streaks
        return c;
      };
    },
    brick(base) {
      const mortar = sh(base, 0.55);
      return (x, y) => {
        const row = Math.floor(y / 4), bx = x + (row & 1) * 4;
        if (((y % 4) + 4) % 4 === 3 || ((bx % 8) + 8) % 8 === 7) return mortar;
        const id = hash(Math.floor(bx / 8), row, 5);
        let c = sh(base, 0.82 + id * 0.34);
        if (((y % 4) + 4) % 4 === 0) c = sh(c, 1.1);
        if (hash(x, y, 6) < 0.06) c = sh(c, 0.86);
        return c;
      };
    },
    stone(base) {
      const mortar = sh(base, 0.5);
      return (x, y) => {
        const row = Math.floor(y / 6), bx = x + (row & 1) * 5 + Math.floor(hash(row, 1, 8) * 4);
        const ly = ((y % 6) + 6) % 6, lx = ((bx % 11) + 11) % 11;
        if (ly === 5 || lx === 10) return mortar;
        const id = hash(Math.floor(bx / 11), row, 9);
        let c = sh(base, 0.8 + id * 0.36);
        if (ly === 0 || lx === 0) c = sh(c, 1.12);
        if (ly === 4 || lx === 9) c = sh(c, 0.85);
        if (hash(x, y, 10) < 0.07) c = sh(c, 0.88);
        return c;
      };
    },
    plankV(base) {
      const seam = sh(base, 0.55);
      return (x, y) => {
        const lx = ((x % 5) + 5) % 5, board = Math.floor(x / 5);
        if (lx === 4) return seam;
        let c = sh(base, 0.86 + hash(board, 0, 13) * 0.26);
        if (hash(x, Math.floor(y / 3), 14) < 0.18) c = sh(c, 0.9);
        if (lx === 0) c = sh(c, 1.08);
        return c;
      };
    },
    plankH(base) {
      const seam = sh(base, 0.55);
      return (x, y) => {
        const ly = ((y % 4) + 4) % 4, board = Math.floor(y / 4);
        if (ly === 3) return seam;
        let c = sh(base, 0.86 + hash(board, 1, 15) * 0.26);
        if (hash(Math.floor(x / 3), y, 16) < 0.18) c = sh(c, 0.9);
        if (ly === 0) c = sh(c, 1.08);
        if (((x + board * 7) % 23 + 23) % 23 === 0) return seam;
        return c;
      };
    },
    shingle(cols) {
      const [base, hi, lo] = cols;
      return (x, y) => {
        const row = Math.floor(y / 4), ly = ((y % 4) + 4) % 4, tx = x + (row & 1) * 3, lx = ((tx % 6) + 6) % 6;
        if (ly === 3) return sh(lo, 0.8);
        if (lx === 5) return lo;
        const id = hash(Math.floor(tx / 6), row, 17);
        let c = id < 0.2 ? hi : id > 0.85 ? lo : base;
        if (ly === 0) c = mix(c, hi, 0.6);
        return c;
      };
    },
    thatch(cols) {
      const [base, hi, lo] = cols;
      return (x, y) => {
        const n = hash(x, Math.floor(y / 3), 18), row = ((y % 5) + 5) % 5;
        let c = n < 0.3 ? lo : n > 0.75 ? hi : base;
        if (row === 4) c = sh(c, 0.72);
        return c;
      };
    },
    marble(base) {
      return (x, y) => {
        let c = sh(base, 0.95 + noise2(x / 7, y / 11, 19) * 0.1);
        if (noise2(x / 3 + y / 5, y / 9, 20) > 0.8) c = sh(c, 0.9);
        return c;
      };
    },
  };
})();
