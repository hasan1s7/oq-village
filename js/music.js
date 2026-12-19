// OQ Village music: instruments you actually play. Piano, oud, qanun and drums have their own
// surfaces; every sound is synthesized here (plucked strings by Karplus-Strong, piano by decaying
// partials, drums by shaped noise and sweeps). No samples, no downloads.
(function () {
  const OQ = window.OQ, M = (OQ.music = { on: false, auto: false, id: 'oud', maqam: 'hijaz', rhythm: 'none', bpm: 96, sustain: false });
  OQ.INSTRUMENTS = [{ id: 'oud', name: 'Oud' }, { id: 'qanun', name: 'Qanun' }, { id: 'piano', name: 'Piano' }, { id: 'darbuka', name: 'Drums' }, { id: 'ney', name: 'Ney' }, { id: 'violin', name: 'Violin' }, { id: 'guitar', name: 'Guitar' }, { id: 'trumpet', name: 'Trumpet' }];
  const MAQAM = { hijaz: ['Hijaz', [0, 100, 400, 500, 700, 800, 1000]], rast: ['Rast', [0, 200, 350, 500, 700, 900, 1050]], bayati: ['Bayati', [0, 150, 300, 500, 700, 800, 1000]], saba: ['Saba', [0, 150, 300, 400, 700, 800, 1000]], nahawand: ['Nahawand', [0, 200, 300, 500, 700, 800, 1100]], kurd: ['Kurd', [0, 100, 300, 500, 700, 800, 1000]], ajam: ['Ajam', [0, 200, 400, 500, 700, 900, 1100]] };
  const RHYTHM = { none: ['No rhythm', ''], maqsum: ['Maqsum', 'DT.TD.T.'], baladi: ['Baladi', 'DD.TD.T.'], saidi: ['Saidi', 'DT.DD.T.'], malfuf: ['Malfuf', 'D..T..T.'], ayoub: ['Ayoub', 'D..KD.T.'] };
  let ac = null, master = null, bus = {}, sr = 44100, timer = 0, next = 0, step = 0, deg = 4;
  const cache = new Map(), held = new Map();
  const degFreq = (d, root) => root * Math.pow(2, Math.floor(d / 7) + MAQAM[M.maqam][1][((d % 7) + 7) % 7] / 1200);

  function boot() {
    if (ac) { ac.resume(); return true; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return false; }
    sr = ac.sampleRate; master = ac.createGain(); master.gain.value = 0.5;
    const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
    const dl = ac.createDelay(0.5), fb = ac.createGain(), wet = ac.createGain(); dl.delayTime.value = 0.11; fb.gain.value = 0.22; wet.gain.value = 0.16; master.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(comp);
    const mk = (type, f, g) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; if (g != null) n.gain.value = g; return n; };
    const chain = (...ns) => { for (let i = 0; i < ns.length - 1; i++) ns[i].connect(ns[i + 1]); ns[ns.length - 1].connect(master); return ns[0]; };
    bus.oud = chain(mk('peaking', 240, 5), mk('lowpass', 3200)); bus.qanun = chain(mk('highshelf', 3000, 5)); bus.guitar = chain(mk('lowpass', 4200));
    bus.piano = chain(mk('lowpass', 6500)); bus.drum = chain(mk('lowshelf', 120, 4)); bus.wind = chain(mk('lowpass', 5200));
    return true;
  }
  // The playlist sends original scores through a separate gain stage; manual notes are never stopped or reconfigured.
  M.playlistChannel = async function () {
    if (!boot()) throw new Error('Web Audio unavailable');
    await ac.resume();
    if (ac.state !== 'running') throw new Error('Audio could not start');
    const output = ac.createGain(), sources = new Set();
    output.connect(bus.piano);
    let closed = false;
    return {
      now: () => ac.currentTime,
      note(midi, when, velocity, seconds) {
        if (closed) return;
        const source = ac.createBufferSource(), voice = ac.createGain();
        source.buffer = pianoBuffer(midi);
        voice.gain.setValueAtTime(Math.max(0.001, velocity * 0.39), when);
        voice.gain.setTargetAtTime(0.0001, when + seconds, 0.09);
        source.connect(voice); voice.connect(output); sources.add(source);
        source.onended = () => { sources.delete(source); source.disconnect(); voice.disconnect(); };
        source.start(when); source.stop(when + seconds + 0.5);
      },
      close() {
        if (closed) return;
        closed = true;
        const now = ac.currentTime;
        output.gain.setTargetAtTime(0, now, 0.018);
        for (const source of sources) { try { source.stop(now + 0.08); } catch (_) {} }
        setTimeout(() => output.disconnect(), 110);
      }
    };
  };
  function toBuffer(arr) { const b = ac.createBuffer(1, arr.length, sr); b.copyToChannel(arr, 0); return b; }
  // plucked string: a noise burst circulating in a delay line that averages itself
  function ksBuffer(N, dur, bright, decay) {
    const key = 'ks' + N + '|' + bright + '|' + decay; if (cache.has(key)) return cache.get(key);
    const n = Math.floor(sr * dur), out = new Float32Array(n), line = new Float32Array(N); let prev = 0;
    for (let i = 0; i < N; i++) { const x = Math.random() * 2 - 1; prev += bright * (x - prev); line[i] = prev; }
    let k = 0; for (let i = 0; i < n; i++) { const a = line[k], b = line[(k + 1) % N]; out[i] = a; line[k] = decay * 0.5 * (a + b); k = (k + 1) % N; }
    for (let i = 0; i < 2000 && i < n; i++) out[n - 1 - i] *= i / 2000;
    const buf = toBuffer(out); cache.set(key, buf); return buf;
  }
  function pianoBuffer(midi) {
    const key = 'p' + midi; if (cache.has(key)) return cache.get(key);
    const f = 440 * Math.pow(2, (midi - 69) / 12), dur = Math.min(3.4, 1.4 + 300 / f), n = Math.floor(sr * dur), out = new Float32Array(n), B = 0.0004;
    for (let p = 1; p <= 7; p++) { const fp = f * p * Math.sqrt(1 + B * p * p); if (fp > sr * 0.45) break; const amp = (p % 2 ? 1 : 0.7) / Math.pow(p, 1.25), tau = (2.6 / Math.pow(p, 0.7)) * Math.pow(220 / f, 0.35), w1 = 2 * Math.PI * fp * 1.0004 / sr, w2 = 2 * Math.PI * fp * 0.9996 / sr; for (let i = 0; i < n; i++) out[i] += amp * 0.5 * (Math.sin(w1 * i) + Math.sin(w2 * i + p)) * Math.exp(-i / (tau * sr)); }
    let lp = 0; for (let i = 0; i < sr * 0.02; i++) { lp += 0.3 * (Math.random() * 2 - 1 - lp); out[i] += lp * 0.5 * (1 - i / (sr * 0.02)); }
    for (let i = 0; i < 130; i++) out[i] *= i / 130; for (let i = 0; i < 3000; i++) out[n - 1 - i] *= i / 3000;
    let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(out[i])); for (let i = 0; i < n; i++) out[i] /= mx * 1.2;
    const buf = toBuffer(out); cache.set(key, buf); return buf;
  }
  function drumBuffer(kind) {
    if (cache.has(kind)) return cache.get(kind);
    const spec = { D: 0.5, T: 0.16, K: 0.1, S: 0.14, R: 0.3, B: 0.6 }[kind], n = Math.floor(sr * spec), out = new Float32Array(n); let ph = 0, last = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, nz = Math.random() * 2 - 1, hp = nz - last; last = nz;
      if (kind === 'D') { ph += 2 * Math.PI * (58 + 110 * Math.exp(-t / 0.035)) / sr; out[i] = Math.sin(ph) * Math.exp(-t / 0.17) + nz * 0.5 * Math.exp(-t / 0.004); }
      else if (kind === 'B') { ph += 2 * Math.PI * (44 + 50 * Math.exp(-t / 0.05)) / sr; out[i] = Math.sin(ph) * Math.exp(-t / 0.22); }
      else if (kind === 'T') out[i] = hp * 0.7 * Math.exp(-t / 0.016) + Math.sin(2 * Math.PI * 1150 * t) * 0.5 * Math.exp(-t / 0.035) + Math.sin(2 * Math.PI * 2450 * t) * 0.2 * Math.exp(-t / 0.02);
      else if (kind === 'K') out[i] = hp * 0.6 * Math.exp(-t / 0.01) + Math.sin(2 * Math.PI * 820 * t) * 0.4 * Math.exp(-t / 0.02);
      else if (kind === 'S') out[i] = nz * 0.8 * Math.exp(-t / 0.03) + Math.sin(2 * Math.PI * 380 * t) * 0.4 * Math.exp(-t / 0.04);
      else out[i] = hp * 0.6 * Math.exp(-t / 0.09) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 38 * t)); }
    const buf = toBuffer(out); cache.set(kind, buf); return buf;
  }
  function fire(buf, rate, gain, dest, t, delay) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(dest); s.start((t || ac.currentTime) + (delay || 0)); return g; }
  function pluck(f, t, vel, kind) {
    const N = Math.max(8, Math.round(sr / f - 0.5)), rate = f / (sr / (N + 0.5));
    if (kind === 'qanun') { const b = ksBuffer(N, 2.6, 0.95, 0.9985); fire(b, rate, 0.34 * vel, bus.qanun, t); fire(b, rate * 1.0016, 0.24 * vel, bus.qanun, t, 0.004); fire(b, rate * 0.9986, 0.24 * vel, bus.qanun, t, 0.009); }
    else if (kind === 'guitar') fire(ksBuffer(N, 2.2, 0.7, 0.997), rate, 0.6 * vel, bus.guitar, t);
    else { const b = ksBuffer(N, 2, 0.42, 0.9955); fire(b, rate, 0.62 * vel, bus.oud, t); fire(b, rate * 1.0018, 0.4 * vel, bus.oud, t, 0.007); }
  }
  function wind(f, t, kind, dur) {
    const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = kind === 'ney' ? 'sine' : kind === 'violin' ? 'sawtooth' : 'square'; o.frequency.setValueAtTime(f, t);
    l.frequency.value = 5.4; lg.gain.value = f * 0.011; l.connect(lg); lg.connect(o.frequency); const a = kind === 'trumpet' ? 0.03 : 0.08, peak = kind === 'ney' ? 0.3 : 0.14;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); o.connect(g); g.connect(bus.wind); o.start(t); l.start(t);
    const stop = (at) => { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0.0001, at, 0.06); o.stop(at + 0.5); l.stop(at + 0.5); };
    if (dur) stop(t + dur); return stop;
  }
  const ROOT = { oud: 146.83, qanun: 146.83, guitar: 146.83, ney: 293.66, violin: 293.66, trumpet: 293.66 };
  // one entry point for every note: n is a scale degree, a midi number (piano), or a drum letter
  M.note = function (n, opt) {
    if (!boot()) return null; opt = opt || {}; const t = opt.t || ac.currentTime, vel = opt.vel == null ? 1 : opt.vel, id = M.id; let rel = null;
    if (id === 'darbuka') { if (n === 'L') { for (let k = 0; k < 5; k++) fire(drumBuffer('T'), 1 + k * 0.02, 0.5 + k * 0.08, bus.drum, t, k * 0.05); } else fire(drumBuffer(n), 1, n === 'D' || n === 'B' ? 1 : 0.75, bus.drum, t); }
    else if (id === 'piano') { const g = fire(pianoBuffer(n), 1, 0.8 * vel, bus.piano, t); rel = () => { if (!M.sustain) g.gain.setTargetAtTime(0, ac.currentTime, 0.09); }; }
    else if (id === 'ney' || id === 'violin' || id === 'trumpet') { const stop = wind(degFreq(n, ROOT[id]), t, id, opt.dur); rel = opt.dur ? null : () => stop(ac.currentTime); }
    else pluck(degFreq(n, ROOT[id]), t, vel, id);
    if (!opt.quiet) { M.onNote && M.onNote(); flash(n); }
    return rel;
  };
  function drumHit(c, t) { if (c !== '.') fire(drumBuffer(c), 1, c === 'D' ? 0.8 : 0.5, bus.drum, t); }
  function tick() {
    const beat = 60 / M.bpm / 2;
    while (next < ac.currentTime + 0.15) {
      const pat = RHYTHM[M.rhythm][1]; if (pat) drumHit(pat[step % pat.length], next);
      if (M.auto) { const s = step % 8;
        if (M.id === 'darbuka') { if (!pat) drumHit('DT.TD.T.'[s], next); if (s % 2 === 0) M.onNote && M.onNote(); }
        else if (Math.random() > (s % 2 ? 0.45 : 0.12)) { deg = Math.max(0, Math.min(13, deg + [-2, -1, -1, 0, 1, 1, 2][(Math.random() * 7) | 0])); if (s === 0 && Math.random() < 0.5) deg = [0, 4, 7][(Math.random() * 3) | 0]; if (M.id === 'piano') { const m = 50 + [0, 2, 3, 5, 7, 8, 10][deg % 7] + 12 * Math.floor(deg / 7); M.note(m, { t: next, vel: 0.7 }); if (s === 0) M.note(m - 12, { t: next, vel: 0.5, quiet: true }); } else M.note(deg, { t: next, vel: 0.8, dur: beat * 1.6 }); } }
      next += beat; step++;
    }
  }
  function loop() { clearInterval(timer); if (M.on && (M.auto || M.rhythm !== 'none') && boot()) { next = Math.max(next, ac.currentTime + 0.05); timer = setInterval(tick, 40); } }

  // ---- the playing surface ----------------------------------------------------
  let panel = null;
  const el = (tag, attrs, ...kids) => { const n = document.createElement(tag); for (const k in attrs || {}) { if (k === 'text') n.textContent = attrs[k]; else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] != null && attrs[k] !== false) n.setAttribute(k, attrs[k]); } for (const kid of kids.flat()) if (kid) n.append(kid); return n; };
  const ROW1 = 'asdfghjkl;', ROW2 = 'qwertyuiop', PIANO = 'awsedftgyhujkolp;', DRUMS = [['D', 'Dum', 'd'], ['D', 'Dum', 'f'], ['T', 'Tek', 'j'], ['K', 'Ka', 'k'], ['S', 'Slap', 's'], ['L', 'Roll', 'l'], ['R', 'Riq', ';'], ['B', 'Bass', 'g']];
  const keymap = new Map();
  function flash(n) { if (!panel) return; const k = panel.querySelector('[data-n="' + n + '"]'); if (!k) return; k.classList.remove('hit'); void k.offsetWidth; k.classList.add('hit'); }
  function press(n, src) { if (held.has(src)) return; const rel = M.note(n); held.set(src, rel || true); if (M.id === 'oud' && typeof src === 'string') held.set(src, setInterval(() => M.note(n, { vel: 0.55 }), 105)); }
  function release(src) { const r = held.get(src); held.delete(src); if (typeof r === 'function') r(); else if (typeof r === 'number') clearInterval(r); }
  function pad(n, label, key, cls) { let down = false; const b = el('button', { type: 'button', class: 'jk ' + (cls || ''), 'data-n': n, 'aria-label': label }, el('span', { text: label }), key ? el('kbd', { text: key.toUpperCase() }) : null);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); down = true; press(n, b); }); const up = () => { if (down) { down = false; release(b); } }; b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
    b.addEventListener('pointerenter', (e) => { if (e.buttons && (M.id === 'qanun' || M.id === 'piano')) { M.note(n, { vel: 0.8 }); } });
    if (key) keymap.set(key, n); return b; }
  function surface() {
    keymap.clear(); const s = panel.querySelector('#jam-surface'), id = M.id; s.className = 'surf ' + id; s.replaceChildren();
    if (id === 'piano') { const WH = [0, 2, 4, 5, 7, 9, 11]; let wi = 0; for (let i = 0; i < 25; i++) { const m = 48 + i, black = !WH.includes(i % 12), k = pad(m, ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][i % 12], PIANO[i] || '', black ? 'black' : 'white'); if (black) k.style.left = 'calc(' + wi + ' * (100% / 15) - (100% / 15) * 0.32)'; else wi++; s.append(k); } }
    else if (id === 'darbuka') for (const [n, label, key] of DRUMS) s.append(pad(n, label, key, n === 'D' || n === 'B' ? 'big' : ''));
    else { const count = id === 'qanun' ? 24 : 17; for (let d = 0; d < count; d++) { const k = pad(d, String((d % 7) + 1), d < 7 ? ROW1[d] : d < 17 ? ROW2[d - 7] : '', d % 7 === 0 ? 'tonic' : ''); if (id === 'qanun') k.style.height = 100 - d * 2.4 + '%'; s.append(k); } for (let d = 7; d < 10; d++) keymap.set(ROW1[d], d); }
    panel.querySelector('#jam-maqam').parentElement.hidden = id === 'piano' || id === 'darbuka'; panel.querySelector('#jam-sus').hidden = id !== 'piano';
    panel.querySelector('#jam-hint').textContent = id === 'piano' ? 'Keys A to ; play two octaves. Drag across the keys to run them.' : id === 'darbuka' ? 'D or F is dum, J tek, K ka, S slap, L roll, ; riq, G bass. Pick a rhythm to play over.' : id === 'qanun' ? 'A to L and Q to P pluck strings. Drag across them for a glissando.' : id === 'oud' ? 'A to L and Q to P are the scale. Hold a key for tremolo.' : 'A to L and Q to P are the scale. Hold a key to sustain.';
    for (const t of panel.querySelectorAll('.jtab')) t.setAttribute('aria-pressed', String(t.dataset.id === id));
  }
  function build() {
    const css = '#jam{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);width:min(760px,calc(100% - 16px));box-sizing:border-box;display:none;flex-direction:column;gap:6px;font:12px var(--body);text-align:left;z-index:5}#jam.on{display:flex}body.jamming #talk{bottom:calc(var(--jamh,190px) + 18px)}body.jamming #prompt{bottom:calc(var(--jamh,190px) + 18px)}#jam .bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}#jam .jtab,#jam .jbtn{background:var(--wood-hi);border:0;color:var(--parch);padding:5px 8px;font:600 12px var(--body)}#jam .jtab[aria-pressed=true],#jam .jbtn[aria-pressed=true]{background:#b9862c;color:var(--ink)}#jam select,#jam input[type=range]{width:auto;background:#241812;color:var(--parch);border:0;box-shadow:0 0 0 1px var(--wood-hi);padding:4px 6px;font-size:12px}#jam label{color:var(--parch-dim)}#jam-hint{color:var(--parch-dim);font-size:11px}#jam-x{margin-left:auto;background:none;border:0;color:var(--parch-dim);font-size:18px}.surf{position:relative;height:104px;display:flex;gap:3px;align-items:flex-end;touch-action:none;user-select:none;-webkit-user-select:none}.jk{flex:1;min-width:0;height:100%;border:0;padding:0 0 4px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;font:600 11px var(--body);color:#2a1c10;background:#e9d9ae;box-shadow:0 -4px 0 #c9b684 inset,0 0 0 1px #1c120c;touch-action:none}.jk kbd{font:10px var(--body);opacity:.6}.jk.hit{animation:jhit .22s}@keyframes jhit{0%{filter:brightness(1.7);transform:translateY(2px)}100%{filter:none;transform:none}}.surf.piano{gap:0}.surf.piano .jk.white{background:#f6f0e0;box-shadow:0 -6px 0 #d8cfb8 inset,0 0 0 1px #1c120c}.surf.piano .jk.black{position:absolute;top:0;width:calc(100% / 15 * .64);height:60%;background:#1c120c;color:#e9d9ae;box-shadow:0 -5px 0 #3a2a1e inset;z-index:2;flex:none}.surf.oud .jk,.surf.guitar .jk,.surf.ney .jk,.surf.violin .jk,.surf.trumpet .jk{background:linear-gradient(90deg,#8a5a2a 0 44%,#f2d78a 44% 56%,#8a5a2a 56%);color:#fff3d0;box-shadow:0 0 0 1px #1c120c}.surf.qanun{align-items:flex-end;background:#6a4526;padding:4px;box-shadow:0 0 0 2px #1c120c}.surf.qanun .jk{background:linear-gradient(90deg,#7a5230 0 40%,#fff3c8 40% 60%,#7a5230 60%);color:#fff3d0;box-shadow:none}.jk.tonic{outline:2px solid #f2c94c;outline-offset:-2px}.surf.darbuka{gap:8px;align-items:stretch}.surf.darbuka .jk{border-radius:50%;background:radial-gradient(circle at 40% 35%,#f6f0e0,#c9b684 70%);justify-content:center;font-size:13px}.surf.darbuka .jk.big{flex:1.5;background:radial-gradient(circle at 40% 35%,#fff,#d9c29a 60%,#3f9a94 62%)}@media(max-width:560px){.surf{height:92px}.jk kbd{display:none}}';
    document.head.append(el('style', { text: css }));
    const sel = (id, opts, cur, fn) => el('select', { id, 'aria-label': id, onchange: (e) => fn(e.target.value) }, Object.entries(opts).map(([k, v]) => el('option', Object.assign({ value: k, text: v[0] }, k === cur ? { selected: '' } : {}))));
    panel = el('div', { id: 'jam', class: 'px', role: 'group', 'aria-label': 'Instrument' },
      el('div', { class: 'bar' }, OQ.INSTRUMENTS.map((i) => el('button', { type: 'button', class: 'jtab', 'data-id': i.id, text: i.name, onclick: () => M.set(i.id) })), el('button', { type: 'button', id: 'jam-x', 'aria-label': 'Put the instrument away', text: '\u00d7', onclick: () => M.close() })),
      el('div', { id: 'jam-surface', class: 'surf' }),
      el('div', { class: 'bar' }, el('span', null, el('label', { for: 'jam-maqam', text: 'Maqam ' }), sel('jam-maqam', MAQAM, M.maqam, (v) => { M.maqam = v; })), el('span', null, el('label', { for: 'jam-rhythm', text: 'Rhythm ' }), sel('jam-rhythm', RHYTHM, M.rhythm, (v) => { M.rhythm = v; step = 0; loop(); })), el('span', null, el('label', { for: 'jam-bpm', text: 'Tempo ' }), el('input', { type: 'range', id: 'jam-bpm', min: '60', max: '150', value: String(M.bpm), oninput: (e) => { M.bpm = +e.target.value; } })),
        el('button', { type: 'button', class: 'jbtn', id: 'jam-auto', 'aria-pressed': 'false', text: 'Plays itself', onclick: () => M.setAuto(!M.auto) }), el('button', { type: 'button', class: 'jbtn', id: 'jam-sus', 'aria-pressed': 'false', text: 'Sustain', onclick: (e) => { M.sustain = !M.sustain; e.currentTarget.setAttribute('aria-pressed', String(M.sustain)); } })),
      el('div', { id: 'jam-hint' }));
    document.body.append(panel);
  }
  M.open = function () { if (!boot()) return false; if (!panel) build(); M.on = true; panel.classList.add('on'); document.body.classList.add('jamming'); surface(); document.body.style.setProperty('--jamh', panel.offsetHeight + 'px'); loop(); M.onChange && M.onChange(); return true; };
  M.close = function () { M.on = false; M.auto = false; clearInterval(timer); for (const k of [...held.keys()]) release(k); if (panel) { panel.classList.remove('on'); panel.querySelector('#jam-auto').setAttribute('aria-pressed', 'false'); } document.body.classList.remove('jamming'); M.onChange && M.onChange(); };
  M.setAuto = function (v) { M.auto = !!v; if (panel) panel.querySelector('#jam-auto').setAttribute('aria-pressed', String(M.auto)); loop(); M.onChange && M.onChange(); };
  M.set = function (id) { for (const k of [...held.keys()]) release(k); M.id = id; if (panel && M.on) { surface(); document.body.style.setProperty('--jamh', panel.offsetHeight + 'px'); } M.onChange && M.onChange(); };
  M.start = () => (M.open() ? (M.setAuto(true), true) : false);
  M.stop = () => M.close();
  M.toggle = () => (M.on ? (M.close(), false) : M.open());
  M.name = () => (OQ.INSTRUMENTS.find((i) => i.id === M.id) || {}).name || M.id;
  M.cycle = function () { const L = OQ.INSTRUMENTS, i = L.findIndex((x) => x.id === M.id); M.set(L[(i + 1) % L.length].id); return M.id; };
  addEventListener('keydown', (e) => { if (!M.on || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target.matches && e.target.matches('input,textarea,select'))) return; if (e.key === 'Escape') { M.close(); return; } const k = e.key.toLowerCase(); if (keymap.has(k)) { press(keymap.get(k), 'key:' + k); e.preventDefault(); } });
  addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); release('key:' + k); if (k === ':') release('key:;'); if (e.key === 'Shift') for (const h of [...held.keys()]) if (typeof h === 'string') release(h); });
  addEventListener('blur', () => { for (const k of [...held.keys()]) release(k); });
  addEventListener('visibilitychange', () => { if (document.hidden) { if (M.on) clearInterval(timer); } else if (M.on) loop(); });
})();
