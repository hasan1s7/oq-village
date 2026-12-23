// OQ Village interface: the store, the boards you read, and the Ask desk.
// Rules this file enforces:
//   - A hall shows LIVE only while a real call to Claude is in flight (or a run started under 3 minutes ago elsewhere).
//   - Queued is never shown as running.
//   - A case cannot be marked DONE without a receipt you typed.
//   - Nothing here sends, posts or buys. Drafts say DRAFT, NOT SENT.
(function () {
  const OQ = window.OQ, G = OQ.game;
  const $ = (id) => document.getElementById(id);
  const LIVE_MS = 3 * 60 * 1000;

  // ---- tiny DOM builder: text always goes in as text --------------------------
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v; else if (k === 'checked') n.checked = !!v; else if (k === 'disabled') n.disabled = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return n;
  }
  const tag = (cls, text) => el('span', { class: 'tag ' + cls, text });
  const nowISO = () => new Date().toISOString();
  const short = (iso) => { const d = new Date(iso); return isNaN(d) ? String(iso || '') : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const rid = (p) => p + '-' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);

  // ---- store -----------------------------------------------------------------
  const S = (OQ.store = {
    db: null, sample: null, dict: null, mode: 'starting', bundled: [],
    cases: new Map(), runs: new Map(), asks: new Map(), halls: new Map(), drafts: new Map(), meta: new Map(), talks: new Map(), collabs: new Map(), inbox: new Map(), luna: new Map(),
    ready: {}, localRuns: new Map(),
  });
  const SCORE0 = { cashCleared: 0, asksSent: 0, asksGoal: 10, contacts: 0, targetDate: '', targetAmount: '', nabuUrl: '', nabuReuse: 0, researchNote: '' };
  const runsCount = () => (S.runs.size >= 60 ? 'the last 60' : String(S.runs.size));
  const usingBundled = () => S.cases.size === 0;
  const cases = () => (usingBundled() ? S.bundled : [...S.cases.values()]);
  const caseById = (id) => cases().find((c) => c.workId === id);
  const score = () => Object.assign({}, SCORE0, S.meta.get('scoreboard') || {});
  const lensOf = (h) => { const o = S.halls.get(h.id); return o && o.lens ? { text: o.lens, src: 'yours' } : { text: h.lens, src: h.src }; };
  const canEdit = (coll) => (S.conn === 'local' || S.conn === 'shared' ? true : !!S.db && !!S.ready[coll]);
  const ORDER = { DECIDE: 0, WAITING: 1, CHECK: 2, DONE: 3 };
  const sorted = (list) => list.slice().sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));

  // Whatever wrote a case (an older build, the scheduled steward), the page reads it into a safe shape,
  // and a case marked done with no receipt is shown as not done.
  function tidyCase(v, id) {
    if (!v || typeof v !== 'object') return null;
    v.workId = String(v.workId || id); v.title = String(v.title || 'Untitled case'); v.status = OQ.STATUS[v.status] ? v.status : 'CHECK';
    v.claims = (Array.isArray(v.claims) ? v.claims : []).filter((k) => k && typeof k.text === 'string').map((k) => Object.assign(k, { status: OQ.CLAIM[k.status] ? k.status : 'unknown' }));
    v.log = (Array.isArray(v.log) ? v.log : []).filter((g) => g && typeof g.text === 'string');
    if (v.status === 'DONE' && !(v.receipt && v.receipt.locator)) { v.status = 'CHECK'; v.badDone = true; }
    return v;
  }
  const writing = new Map(), pending = new Map(), grace = new Map();
  const inFlight = (path) => (pending.get(path) || 0) > 0 || (grace.get(path) || 0) > Date.now();
  async function save(coll, id, data) {
    const map = S[coll === 'meta' ? 'meta' : coll], had = map.has(id), before = map.get(id);
    map.set(id, data);
    onData();
    if (S.conn==='shared') {
      try { await OQ.shared.save(OQ.portable.snapshot(S)); setStore('ok','shared · revision '+OQ.shared.data.revision);return {saved:true}; }
      catch(e){if(map.get(id)===data){if(had)map.set(id,before);else map.delete(id);}setStore('off','NOT SAVED: '+e.message);toast(e.message);onData();return {saved:false,error:e};}
    }
    if (!S.db) {
      if (S.conn !== 'local') return { saved: false, local: true };
      try { OQ.portable.persist(OQ.portable.snapshot(S)); setStore('ok', 'saved in this browser'); return {saved:true}; }
      catch(e) { if(had) map.set(id,before); else map.delete(id); setStore('off','NOT SAVED: '+e.message); onData(); return {saved:false,error:e}; }
    }
    const path = coll + '/' + id, prev = writing.get(path) || Promise.resolve();
    // a write that gets no answer in 20 seconds is treated as refused, so the screen never claims more than the store holds
    const p = prev.catch(() => {}).then(() => { let to = 0; return Promise.race([S.db.doc(path).set(JSON.parse(JSON.stringify(data))), new Promise((_, rej) => { to = setTimeout(() => rej({ code: 'no answer from the store' }), OQ.writeTimeoutMs || 20000); })]).finally(() => clearTimeout(to)); });
    writing.set(path, p); pending.set(path, (pending.get(path) || 0) + 1);
    const settle = () => { const n = Math.max(0, (pending.get(path) || 0) - 1); if (n) pending.set(path, n); else { pending.delete(path); grace.set(path, Date.now() + 500); } };
    try { await p; settle(); return { saved: true }; } catch (e) {
      settle(); if (map.get(id) === data) { if (had) map.set(id, before); else map.delete(id); }
      S.failAt = Date.now(); const why = (e && (e.code || e.message)) || 'error'; setStore('off', 'NOT SAVED: ' + why); toast('That change was not saved (' + why + ') and has been undone.'); onData();
      return { saved: false, error: e };
    }
  }
  function toast(t) { const p = $('prompt'); p.textContent = t; p.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => p.classList.remove('on'), 6000); }
  function setStore(cls, text) { const n = $('store'); n.className = 'px ' + cls; n.textContent = text; n.title = 'Build ' + OQ.BUILD.n + ', ' + OQ.BUILD.at; S.mode = text; }

  function connectLocal() {
    S.conn='local';
    try {
      const data=OQ.portable.read();
      if(data) for(const k of OQ.portable.keys) for(const [id,record] of data.collections[k]) {
        const v=k==='cases'?tidyCase(record,id):record; if(v) S[k].set(id,v);
      }
      setStore('ok', 'browser-local · not synced');
    } catch(e) { setStore('off','Storage unavailable: '+e.message); }
    onData();
  }
  async function connect() {
    const c = window.claude;
    if (!c || typeof c.use !== 'function') { connectLocal(); return; }
    S.conn = 'connecting'; setStore('', 'store: connecting');
    c.use('sample').then((s) => { S.sample = s; refreshBoard(); }).catch(() => {});
    c.use('dictation').then((d) => { S.dict = d; }).catch(() => {});
    let db = null;
    try { db = await c.use('db'); } catch (e) { db = null; }
    if (!db) { connectLocal(); return; }
    S.db = db; S.conn = 'ready';
    const timer = setTimeout(() => { if (!S.ready.cases) setStore('', 'store: not reached yet'); }, 10000);
    const sub = (name, query, map) => query.onSnapshot((snap) => {
      const mine = new Map(); for (const [id, v] of map) if (inFlight(name + '/' + id)) mine.set(id, v);
      map.clear();
      for (const d of snap.docs) { let v = d.data(); if (!v || mine.has(d.id)) continue; v = JSON.parse(JSON.stringify(v)); if (name === 'cases') v = tidyCase(v, d.id); if (v) map.set(d.id, v); }
      for (const [id, v] of mine) map.set(id, v);
      if (!snap.metadata.fromCache) { S.ready[name] = true; if (name === 'cases') { clearTimeout(timer); if (!(S.failAt && Date.now() - S.failAt < 30000)) setStore('ok', S.cases.size ? 'store: saved' : 'store: empty, showing the bundled snapshot'); } }
      try { onData(); } catch (e) { console.error(e); setStore('off', 'store: something stored could not be read'); }
    }, (e) => { if (name === 'cases') { clearTimeout(timer); setStore('off', 'store lost: ' + ((e && e.code) || 'error')); } });
    sub('cases', db.collection('cases'), S.cases);
    sub('runs', db.collection('runs').orderBy('startedAt', 'desc').limit(60), S.runs);
    sub('asks', db.collection('asks').orderBy('at', 'desc').limit(40), S.asks);
    sub('halls', db.collection('halls'), S.halls);
    sub('drafts', db.collection('drafts'), S.drafts);
    sub('meta', db.collection('meta'), S.meta);
    sub('talks', db.collection('talks'), S.talks);
    sub('inbox', db.collection('inbox'), S.inbox);
    sub('luna', db.collection('luna'), S.luna);
    sub('collabs', db.collection('collabs').orderBy('at', 'desc').limit(10), S.collabs);
  }

  // ---- data -> world ---------------------------------------------------------
  let sig = '', rebuildT = 0, worldStale = false;
  function rebuildSoon() { clearTimeout(rebuildT); rebuildT = setTimeout(() => { if (current && G.village) return; worldStale = false; G.setVillage(OQ.makeWorld(cases()), true); }, G.village ? 250 : 0); }
  const signature = () => cases().map((c) => [c.workId, OQ.hallOfCase(c).id, c.status, (c.claims || []).map((x) => (x.status || 'u')[0]).join(''), c.receipt ? 1 : 0].join(':')).join('|');
  function liveRuns() {
    const out = new Map();
    for (const [id, r] of S.localRuns) out.set(r.hallId, id);
    for (const r of S.runs.values()) if (S.db && !r.ended && !S.localRuns.has(r.runId) && Date.now() - Date.parse(r.startedAt || 0) < LIVE_MS) out.set(r.hallId, r.runId);
    return out;
  }
  function onData() {
    // counts per hall
    G.counts.clear();
    for (const c of cases()) { const h = OQ.hallOfCase(c), k = G.counts.get(h.id) || { open: 0 }; if (c.status !== 'DONE') { k.open++; k[c.status] = (k[c.status] || 0) + 1; } G.counts.set(h.id, k); }
    G.liveHalls = new Map([...liveRuns()].map(([h, id]) => [h, id.slice(-5)]));
    const s2 = signature();
    if (s2 !== sig) { sig = s2; worldStale = true; } if (worldStale && (!current || !G.village)) rebuildSoon();
    // HUD
    const sc = score();
    $('v-cash').textContent = '$' + Number(sc.cashCleared || 0).toLocaleString();
    $('v-asks').textContent = String(sc.asksSent || 0); $('v-asks-of').textContent = 'of ' + (sc.asksGoal || 10);
    $('v-nabu').textContent = String(sc.nabuReuse || 0);
    // text index of every case (for screen readers and export)
    const idxEl = $('case-index'); idxEl.replaceChildren(...sorted(cases()).map((c) => el('li', null, `${c.title} (${(OQ.STATUS[c.status] || {}).word || c.status}, ${OQ.hallOfCase(c).name}). Next: ${c.next || 'none'}`)));
    resumeAdoption();
    for (const h of OQ.dataHooks || []) { try { h(); } catch (e) { console.error(e); } }
    refreshBoard(); if (typeof talkPaint === 'function' && $('talk').classList.contains('on') && !talk.running) talkPaint();
  }
  addEventListener('claude:export', (e) => { try { e.detail.setRows('#case-index', sorted(cases()).map((c) => ({ Case: c.title, Status: (OQ.STATUS[c.status] || {}).word || c.status, Hall: OQ.hallOfCase(c).name, Next: c.next || '', Needs: c.needs || '', Source: c.source || '', Claims: (c.claims || []).map((k) => `[${k.status}] ${k.text}`).join(' / ') }))); } catch (_) {} });

  // ---- board shell -----------------------------------------------------------
  const dim = $('dim'), board = $('board');
  let current = null, askState = { q: '', mode: 'answer', hallId: 'chimera', workId: null, out: '', sources: [], running: false, runId: null, err: '', started: 0 };
  let opener = null;
  const BEHIND = ['hud', 'stage', 'talk', 'pad', 'jam', 'help'];
  function open(view) { if (!current) opener = document.activeElement; for (const id of BEHIND) { const n = $(id); if (n) n.inert = true; } current = view; board.classList.toggle('atlas', view.kind === 'atlas'); board.classList.toggle('paperboard', view.kind === 'paper'); dim.classList.add('on'); render(); G.paused = true; $('prompt').classList.remove('on'); board.scrollTop = 0; board.focus({ preventScroll: true }); }
  function close() { for (const id of BEHIND) { const n = $(id); if (n) n.inert = false; } if (worldStale) rebuildSoon(); if (opener && opener.focus && document.contains(opener)) { try { opener.focus({ preventScroll: true }); } catch (_) {} } opener = null; current = null; lastKey = ''; dim.classList.remove('on'); G.paused = false; }
  function refreshBoard() { if (!current) return; const a = document.activeElement; if (a && board.contains(a) && a.matches('input,textarea,select')) return; if (current.kind === 'ask' && askState.running) return; if (current.kind === 'convene' && conv.running) return; const y = board.scrollTop; render(); board.scrollTop = y; }
  dim.addEventListener('pointerdown', (e) => { if (e.target === dim) close(); });
  addEventListener('keydown', (e) => { if (e.key !== 'Tab' || !current) return; const f = [...board.querySelectorAll('button,input,textarea,select,a[href]')].filter((n) => !n.disabled && n.offsetParent !== null); if (!f.length) { e.preventDefault(); board.focus(); return; } const first = f[0], last = f[f.length - 1], a = document.activeElement; if (!board.contains(a)) { e.preventDefault(); first.focus(); } else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) { close(); e.preventDefault(); } });
  function head(title, sub) { return [el('button', { class: 'x', 'aria-label': 'Close', onclick: close, text: '\u00d7' }), el('h2', { id: 'board-title', text: title }), sub ? el('div', { class: 'sub' }, sub) : null]; }
  const back = (label, view) => el('button', { class: 'px', onclick: () => open(view), text: '\u2190 ' + label });
  function caseRow(c) {
    const st = OQ.STATUS[c.status] || {};
    return el('button', { class: 'row', onclick: () => open({ kind: 'case', id: c.workId, from: current }) }, tag(c.status, st.word || c.status), el('span', { class: 't' }, c.title, el('small', { text: (c.status === 'WAITING' && c.needs ? 'Needs: ' + c.needs : 'Next: ' + (c.next || 'none')) })), c.source === 'fixture' ? tag('fixture', 'fixture') : null);
  }
  function storeNote() {
    if (S.conn==='shared') return el('p',{class:'note',text:'Shared state · revision '+OQ.shared.data.revision+'. Refresh from the Shared desk if a conflict occurs.'});
    if (!S.db) return el('div', { class: 'warnbox', text: 'Changes are stored in this browser only. Use Handoff to export a private backup; other browsers do not share this state.' });
    if (usingBundled()) return el('div', { class: 'warnbox', text: 'The store holds no cases yet. These are the bundled snapshot from your OQ files. Editing one saves it.' });
    return null;
  }

  let lastKey = '';
  function render() {
    const v = current; if (!v) return;
    const key = v.kind + ':' + (v.id || '') + ':' + (v.i == null ? '' : v.i), keep = new Map();
    if (key === lastKey) for (const f of board.querySelectorAll('input[id],textarea[id],select[id]')) if (f.dataset.dirty) keep.set(f.id, f.type === 'checkbox' ? f.checked : f.value);
    lastKey = key; const focusId = document.activeElement && board.contains(document.activeElement) ? document.activeElement.id : '';
    renderInner(v);
    for (const [id, val] of keep) { const f = document.getElementById(id); if (f && !f.disabled) { if (f.type === 'checkbox') f.checked = val; else f.value = val; f.dataset.dirty = '1'; if (id === 'ask-q') askState.q = val; if (id === 'conv-q') conv.q = val; } }
    if (focusId) { const f = document.getElementById(focusId); if (f && document.activeElement !== f) { try { f.focus({ preventScroll: true }); } catch (_) {} } }
  }
  board.addEventListener('input', (e) => { if (e.target && e.target.id) e.target.dataset.dirty = '1'; });
  function clearDirty() { for (const f of board.querySelectorAll('[data-dirty]')) delete f.dataset.dirty; }
  function renderInner(v) {
    const fn = { hall: vHall, case: vCase, claim: vClaim, challenge: vChallenge, receipt: vReceipt, ask: vAsk, brief: vBrief, score: vScore, map: vMap, runs: vRuns, drafts: vDrafts, answer: vAnswer, mine: vMine, atlas: vAtlas, paper: vPaper, convene: vConvene }[v.kind] || (OQ.views && OQ.views[v.kind]);
    board.replaceChildren(...(fn ? fn(v) : head('Nothing here')).flat().filter(Boolean));
  }

  // ---- hall ------------------------------------------------------------------
  function vHall(v) {
    const h = OQ.hallById(v.id);
    if (h.exhibit) return OQ.views.nobel(v.from ? { kind: 'nobel', from: v.from } : { kind: 'nobel' });
    const lens = lensOf(h), live = liveRuns().get(h.id);
    const list = sorted(h.all ? cases() : cases().filter((c) => OQ.hallOfCase(c).id === h.id));
    const asks = [...S.asks.values()].filter((a) => a.hallId === h.id).slice(0, 5);
    const out = [head(h.name + (OQ.ROSTER[h.id] && OQ.ROSTER[h.id].group !== h.name ? ' \u00b7 ' + OQ.ROSTER[h.id].group : ''), [h.nameAr ? el('span', { lang: 'ar', dir: 'rtl', text: h.nameAr + ' ' }) : null, live ? tag('live', 'live run ' + live.slice(-5)) : tag('', 'no run in flight'), ' ', list.filter((c) => c.status !== 'DONE').length + ' open'])];
    out.push(el('h3', { text: 'Lens' }), el('p', null, lens.text + ' ', tag(lens.src === 'file' ? 'DONE' : lens.src === 'yours' ? 'DECIDE' : 'warn', lens.src === 'file' ? 'from your village file' : lens.src === 'yours' ? 'written by you' : 'guessed from the name')));
    if (v.editLens) {
      out.push(el('div', { class: 'field' }, el('label', { for: 'lens-text', text: 'What should this hall look for?' }), el('textarea', { id: 'lens-text', value: lens.text }), el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Save lens', onclick: async () => { const t = $('lens-text').value.trim().slice(0, 800); if (t) await save('halls', h.id, { v: 1, lens: t, updatedAt: nowISO() }); open({ kind: 'hall', id: h.id }); } }), el('button', { class: 'px', text: 'Cancel', onclick: () => open({ kind: 'hall', id: h.id }) }))));
    }
    out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Ask through this lens', onclick: () => openAsk({ hallId: h.id }) }), !v.editLens ? el('button', { class: 'px', text: 'Edit lens', disabled: !canEdit('halls'), onclick: () => open({ kind: 'hall', id: h.id, editLens: true }) }) : null, OQ.hasInterior(h.id) && G.inside !== h.id ? el('button', { class: 'px', text: 'Go inside', onclick: () => { G.travelTo(h.id); G.enter(h.id); close(); } }) : null, el('button', { class: 'px', text: 'Walk here', onclick: () => { G.travelTo(h.id); close(); } }), v.from ? back('Back', v.from) : null));
    if (h.id === 'perspective') out.push(el('p', { class: 'note', text: 'Four fictional lenses, one model call: not actual experts or independent opinions. Discuss a specific decision; no personal diagnosis or ranking. Other case records are not included in the council prompt.' }), el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Convene the four perspectives', onclick: () => openAsk({ hallId: h.id, mode: 'honest', q: 'Am I wilding? Evaluate the specific plan I describe, identify the evidence, tradeoffs and one practical next step. Ask for any essential missing detail.' }) })));
    if (h.id === 'chimera') out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Control room', onclick: () => open({ kind: 'auto' }) }), el('button', { class: 'px', text: 'Inbox', onclick: () => open({ kind: 'inbox' }) }), el('button', { class: 'px', text: "Today's brief", onclick: () => open({ kind: 'brief' }) }), el('button', { class: 'px', text: 'Scoreboards', onclick: () => open({ kind: 'score' }) })));
    if (h.id === 'artists') out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Rotating gallery', onclick: () => open({ kind: 'village-gallery', from: v }) })));
    if (h.id === 'maestro') out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Village playlist', onclick: () => open({ kind: 'village-playlist', from: v }) })));
    if (h.id === 'council') out.push(el('p', { class: 'note', text: 'The gate has five states: advice, draft, awaiting approval, sent, verified. This page stops at draft. Sending is yours.' }), el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Open the drafts board (' + S.drafts.size + ')', onclick: () => open({ kind: 'drafts' }) })));
    if (h.id === 'vault') out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Open the run ledger (' + (S.runs.size >= 60 ? '60+' : S.runs.size) + ')', onclick: () => open({ kind: 'runs' }) })));
    if (h.id === 'market') out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Cash scoreboard', onclick: () => open({ kind: 'score' }) })));
    if (h.id === 'nabu') out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Open Luna \u00b7 demo learner', onclick: () => open({ kind: 'luna' }) })), el('p', { class: 'note', text: 'One learner\u2019s Lithuanian: the reading lens, her graph, and what twenty minutes should contain.' }));
    if (h.id === 'observatory') out.push(el('p', { class: 'note', text: 'Questions asked here go out with web search and without any of your case data.' }));
    if (h.id === 'square' || h.id === 'chimera') out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Convene the halls', onclick: () => open({ kind: 'convene' }) })));
    if (h.id === 'square') out.push(el('p', { class: 'note', text: 'Bring one claim. The courtyard returns: the claim, a counterexample, the impact if it is wrong, and the smallest repair.' }));
    const ros = OQ.rosterOf(h.id);
    if (ros.length) out.push(el('h3', { text: `Who is here (${ros.length})` }), el('div', { class: 'rows' }, ros.map((x, i) => el('button', { class: 'row', onclick: () => { close(); openTalk(h.id, i); } }, tag(x.kind === 'lens' ? 'inferred' : x.kind === 'council' ? 'CHECK' : 'DECIDE', x.kind === 'lens' ? 'lens' : x.kind === 'council' ? 'council' : 'villager'), el('span', { class: 't' }, x.n + (x.role ? ' \u00b7 ' + x.role : ''), el('small', { text: x.how + (x.push ? ' Push back: it ' + x.push + '.' : '') }))))), el('p', { class: 'note', text: 'Pick one to talk through it. A lens named after a person is a method; nobody here speaks as that person.' }));
    out.push(el('h3', { text: h.all ? 'Every case, most urgent first' : 'Cases in this hall' }));
    out.push(list.length ? el('div', { class: 'rows' }, list.map(caseRow)) : el('p', { class: 'sub', text: 'No cases here. Ask something through this lens and file the answer as a case.' }));
    out.push(storeNote());
    if (asks.length) out.push(el('h3', { text: 'Recent answers from this hall' }), el('div', { class: 'rows' }, asks.map((a) => el('button', { class: 'row', onclick: () => open({ kind: 'answer', id: a.runId, from: v }) }, tag('', short(a.at)), el('span', { class: 't', text: a.q })))));
    return out;
  }
  function vMine(v) { return vHall({ kind: 'hall', id: v.id }); }

  // ---- case ------------------------------------------------------------------
  // The first time anything is saved into an empty store, the whole bundled snapshot goes in with it.
  // Otherwise saving one case would make the other nine vanish from view.
  async function adoptBundled() { if (S.cases.size || !S.bundled.length || (S.db && !S.ready.cases)) return; const all = S.bundled.slice(); for (const b of all) S.cases.set(b.workId, b); if (!S.db) return; const ids = all.map((b) => b.workId); await save('meta', 'adopting', { v: 1, ids, done: false, at: nowISO() }); Promise.all(all.map((b) => save('cases', b.workId, b))).then((rs) => { if (rs.every((r) => r.saved)) save('meta', 'adopting', { v: 1, ids, done: true, at: nowISO() }); }); }
  // if a tab closed halfway through that, the next visit finishes the job
  let resuming = false;
  async function resumeAdoption() { const m = S.meta.get('adopting'); if (resuming || !m || m.done || !S.db || !S.ready.cases || !S.ready.meta) return; resuming = true; try { for (const b of S.bundled) if ((m.ids || []).includes(b.workId) && !S.cases.has(b.workId)) await save('cases', b.workId, b); await save('meta', 'adopting', Object.assign({}, m, { done: true, at: nowISO() })); } finally { resuming = false; } }
  async function saveCase(c, patch) { await adoptBundled(); const cur = caseById(c.workId) || c, next = Object.assign({}, cur, patch, { updatedAt: nowISO() }); return save('cases', c.workId, next); }
  function vCase(v) {
    const c = caseById(v.id); if (!c) return [head('This case is gone'), el('p', { text: 'It may have been removed on another device.' })];
    const st = OQ.STATUS[c.status] || {}, h = OQ.hallOfCase(c), ok = canEdit('cases');
    const out = [head(c.title, [tag(c.status, st.word || c.status), ' ', c.source === 'fixture' ? tag('fixture', 'fixture: placeholder data') : c.source === 'report' ? tag('reported', 'from the Dec 17 auto run') : c.source === 'claude' ? tag('inferred', 'filed from an answer') : tag('observed', 'yours'), el('span', { text: `  ${h.name} \u00b7 owner ${c.owner || 'you'} \u00b7 due ${c.due || 'none'} \u00b7 updated ${short(c.updatedAt)}` })])];
    if (c.badDone) out.push(el('div', { class: 'warnbox', text: 'Something marked this case done without a receipt. It is shown as a next check until a receipt is recorded.' }));
    out.push(el('div', { class: 'next' }, el('small', { text: 'Next move' }), c.next || 'None written.'));
    if (c.needs) out.push(el('div', { class: 'warnbox' }, el('b', { text: 'What unblocks it: ' }), c.needs));
    out.push(el('h3', { text: 'Claims' }));
    const claims = c.claims || [];
    out.push(claims.length ? el('div', { class: 'rows' }, claims.map((k, i) => el('button', { class: 'row', onclick: () => open({ kind: 'claim', id: c.workId, i, from: v }) }, tag(k.status, (OQ.CLAIM[k.status] || {}).word || k.status), el('span', { class: 't', text: k.text })))) : el('p', { class: 'sub', text: 'No claims yet.' }));
    out.push(el('div', { class: 'inline', style: 'margin-top:10px' }, el('input', { type: 'text', id: 'claim-new', placeholder: 'Add a claim', 'aria-label': 'New claim' }), el('select', { id: 'claim-status', 'aria-label': 'Status of the new claim' }, ['observed', 'reported', 'inferred', 'unknown', 'contradicted'].map((s) => el('option', { value: s, text: s }))), el('button', { class: 'px', text: 'Add', disabled: !ok, onclick: async () => { const t = $('claim-new').value.trim().slice(0, 500); if (!t) return; const now = caseById(c.workId) || c, st = $('claim-status').value; $('claim-new').value = ''; const r = await saveCase(now, { claims: (now.claims || []).concat([{ text: t, status: st, src: 'you', at: nowISO() }]), source: now.source === 'fixture' ? 'mixed' : now.source }); clearDirty(); render(); if (!r.saved && !r.local) { const f = $('claim-new'); if (f) { f.value = t; f.dataset.dirty = '1'; } } } })));
    out.push(el('p', { class: 'note', text: 'Observed means you saw it at the source. If someone told you, it is reported.' }));
    out.push(el('h3', { text: 'Strongest challenge' }), el('p', { text: c.challenge || 'None written.' }));
    out.push(el('h3', { text: 'What would settle it' }), el('p', { text: c.verify || 'None written.' }));
    out.push(el('h3', { text: 'Receipt' }), c.receipt ? el('p', null, tag('observed', 'receipt'), ' ' + (c.receipt.locator || ''), el('span', { class: 'note', text: '  ' + short(c.receipt.at) })) : el('p', { class: 'sub', text: 'None. The chest in this chamber stays locked, and the case cannot be marked done.' }));
    if (c.proposedNext && c.proposedNext !== c.next) out.push(el('div', { class: 'warnbox' }, el('b', { text: 'The village proposes: ' }), c.proposedNext + ' ', el('button', { class: 'chip', disabled: !ok, text: 'Accept as the next move', onclick: async () => { await saveCase(c, { next: c.proposedNext, proposedNext: '' }); render(); } })));
    if ((c.log || []).length) out.push(el('h3', { text: 'Village log' }), el('div', { class: 'rows' }, c.log.slice().reverse().map((g) => el('div', { class: 'row' }, tag(g.by === 'you' ? 'observed' : g.kind === 'review' ? 'CHECK' : 'inferred', (g.by === 'you' ? 'you' : (OQ.hallById(g.hallId) || {}).name || g.by) + ' \u00b7 ' + short(g.at)), el('span', { class: 't', text: g.text })))), el('p', { class: 'note', text: 'Entries from the village are reasoning by one worker through a hall\'s lens. They are not observations.' }));
    out.push(el('h3', { text: 'Change it' }));
    out.push(el('div', { class: 'field' }, el('label', { for: 'case-next', text: 'Next move' }), el('textarea', { id: 'case-next', value: c.next || '' })));
    out.push(el('div', { class: 'lab', text: 'Status' }), el('div', { class: 'chips', style: 'margin-top:6px' }, Object.keys(OQ.STATUS).map((s) => el('button', { class: 'chip', 'aria-pressed': String(c.status === s), disabled: !ok, text: OQ.STATUS[s].word, onclick: async () => {
      const next = $('case-next').value.trim();
      if (s === 'DONE' && !c.receipt) { open({ kind: 'receipt', id: c.workId, from: v, wantDone: true }); return; }
      await saveCase(c, { status: s, next, phase: s === 'DONE' ? 'closed' : c.phase === 'closed' ? 'collect' : c.phase }); render();
    } }))));
    out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Save next move', disabled: !ok, onclick: async () => { const r = await saveCase(c, { next: $('case-next').value.trim().slice(0, 1000) }); if (r.saved || r.local) clearDirty(); render(); } }), el('button', { class: 'px', text: 'Ask about this case', onclick: () => openAsk({ hallId: h.id, workId: c.workId }) }), el('button', { class: 'px', text: 'Walk to its chamber', onclick: () => { G.goToCase(c.workId); close(); } }), v.from ? back('Back', v.from) : back(h.name, { kind: 'hall', id: h.id })));
    if (!ok) out.push(el('p', { class: 'note', text: 'Waiting for the store before edits are allowed, so nothing saved elsewhere gets overwritten.' }));
    out.push(storeNote());
    return out;
  }
  const CLAIM_HELP = {
    observed: 'Gold. You saw this at the source. It can carry a decision.',
    reported: 'Copper. Someone or some file said it. Nobody here has seen it at the source.',
    inferred: 'Silver. Reasoned from other claims. It is only as good as what it rests on.',
    unknown: 'Bare rock. Nobody knows yet. This is a question, not a fact.',
    contradicted: 'Red crystal. Another source says otherwise. Settle it before acting.',
    fixture: 'Painted plaster. Placeholder data from the first build of OQ. It looks like a claim and is not one.',
  };
  function vClaim(v) {
    const c = caseById(v.id), k = c && (c.claims || [])[v.i]; if (!k) return [head('This claim is gone')];
    const ok = canEdit('cases');
    return [head('Claim', [tag(k.status, (OQ.CLAIM[k.status] || {}).word || k.status), '  in: ' + c.title]),
      el('div', { class: 'next' }, k.text), el('p', { text: CLAIM_HELP[k.status] || '' }),
      k.src ? el('p', { class: 'note', text: 'Source: ' + k.src }) : null, k.was ? el('p', { class: 'note', text: 'The fixture labelled this "' + k.was + '". That label was part of the placeholder.' }) : null,
      el('h3', { text: 'Change its status' }),
      el('div', { class: 'chips' }, ['observed', 'reported', 'inferred', 'unknown', 'contradicted'].map((s) => el('button', { class: 'chip', 'aria-pressed': String(k.status === s), disabled: !ok, text: s, onclick: async () => { const now = caseById(c.workId) || c, claims = (now.claims || []).slice(), j = claims.findIndex((x) => x.text === k.text && x.at === k.at); if (j < 0) { render(); return; } claims[j] = Object.assign({}, claims[j], { status: s, src: 'you', at: nowISO() }); await saveCase(now, { claims }); open({ kind: 'claim', id: c.workId, i: j }); } }))),
      el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Remove this claim', disabled: !ok, onclick: async () => { const now = caseById(c.workId) || c, claims = (now.claims || []).filter((x) => !(x.text === k.text && x.at === k.at)); await saveCase(now, { claims }); open({ kind: 'case', id: c.workId }); } }), back('Back to the case', { kind: 'case', id: c.workId }))];
  }
  function vChallenge(v) {
    const c = caseById(v.id); if (!c) return [head('This case is gone')];
    return [head('The raven', 'The strongest alternative to: ' + c.title), el('div', { class: 'next' }, el('small', { text: 'Challenge' }), c.challenge || 'None written.'),
      el('h3', { text: 'What would settle it' }), el('p', { text: c.verify || 'None written.' }),
      el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Have Claude argue the other side', onclick: () => openAsk({ hallId: OQ.hallOfCase(c).id, workId: c.workId, mode: 'honest', q: 'Argue the strongest case that my current reading of this case is wrong. Then name the single cheapest observation that would tell us who is right.' }) }), back('Back to the case', { kind: 'case', id: c.workId }))];
  }
  const receiptDraft = new Map();
  function vReceipt(v) {
    const c = caseById(v.id); if (!c) return [head('This case is gone')];
    const ok = canEdit('cases');
    if (c.receipt && !v.wantDone && !receiptDraft.has(c.workId)) return [head('Receipt', c.title), el('div', { class: 'next' }, el('small', { text: 'What was observed, and where' }), c.receipt.locator || ''), el('p', { class: 'note', text: 'Recorded ' + short(c.receipt.at) + ' by ' + (c.receipt.kind || 'you') }), el('div', { class: 'btns' }, back('Back to the case', { kind: 'case', id: c.workId }))];
    return [head(v.wantDone ? 'Done needs a receipt' : 'The chest is locked', c.title),
      el('p', { text: 'A case is done when you have seen the deciding fact at its destination. ' + (c.verify ? 'For this case: ' + c.verify : '') }),
      el('div', { class: 'field' }, el('label', { for: 'receipt-text', text: 'What did you observe, and where? (a URL, a file, a bank line, a name and a time)' }), el('textarea', { id: 'receipt-text', value: receiptDraft.get(c.workId) || '', oninput: (e) => receiptDraft.set(c.workId, e.target.value) })),
      el('div', { class: 'btns' }, el('button', { class: 'px gold', text: v.wantDone ? 'Record receipt and mark done' : 'Record receipt', disabled: !ok, onclick: async () => { const t = $('receipt-text').value.trim().slice(0, 1500); if (!t) { $('receipt-text').focus(); return; } const r = await saveCase(caseById(c.workId) || c, Object.assign({ receipt: { kind: 'you', locator: t, at: nowISO() }, badDone: false }, v.wantDone ? { status: 'DONE', phase: 'closed' } : {})); if (!r.saved && !r.local) { render(); return; } receiptDraft.delete(c.workId); open({ kind: 'case', id: c.workId }); } }), back('Back to the case', { kind: 'case', id: c.workId }))];
  }

  // ---- ask -------------------------------------------------------------------
  function openAsk(o) { o = o || {}; if (!askState.running) { if (o.hallId) askState.hallId = o.hallId; else { const n = G.near && G.near(); if (n && n.kind === 'hall' && !OQ.hallById(n.id)?.exhibit) askState.hallId = n.id; } askState.workId = o.workId || null; if (o.mode) askState.mode = o.mode; if (o.q) askState.q = o.q; if (o.hallId || o.q) { askState.out = ''; askState.err = ''; askState.sources = []; askState.runId = null; } } open({ kind: 'ask' }); const q = $('ask-q'); if (q && !askState.running) q.focus(); }
  OQ.openAsk = openAsk;
  function buildPrompt(A, short) {
    A = A || askState;
    const h = OQ.hallById(A.hallId) || OQ.hallById('chimera'), lens = lensOf(h), sc = score(), c = A.workId && caseById(A.workId), m = A.mode;
    const rules = [
      'You are answering inside OQ Village, one person\'s private decision desk. This is one call by one worker. A hall is a lens, not a separate reviewer.',
      'Rules:',
      '- You have observed nothing. Every new claim you make is "inferred", unless it restates a stored claim, in which case keep its stored status. Statuses: observed, reported, inferred, unknown, contradicted.',
      '- Claims marked "fixture" are placeholder data. Never use them as evidence.',
      '- Cash means money that cleared. Replies, interest and calls are pipeline, never cash.',
      '- You cannot send, post, buy, book, trade or sign up for anything. You may draft. Label any message DRAFT, NOT SENT.',
      '- Invent no contacts, numbers, quotes, testimonials or sources. If you do not know, say "unknown" and name the cheapest observation that would settle it.',
      '- Candor over agreement. If something is weak, say where it breaks and how to find out.',
      '- Plain text only. No markdown symbols, no headers with #, no asterisks. Short sentences.',
    ];
    const fmt = {
      answer: 'Answer in exactly this shape:\nVERDICT: one or two sentences.\nCLAIMS:\n- [status] claim (up to five)\nSTRONGEST CHALLENGE: one line.\nCHEAPEST OBSERVATION: the one check that would change the verdict.\nNEXT MOVE: one action and who does it.',
      insane: 'Mode: go insane. Be stranger, sharper and more ambitious. The evidence rules above do not loosen. Shape:\nTHREE STRANGE OPTIONS: numbered, two lines each.\nBUILD FIRST: which one, and the narrowest first step.\nWHAT WOULD KILL IT: one observation.\nNEXT MOVE: one action.',
      actions: 'Mode: just give me actions. Shape:\nACTIONS: a numbered list of at most seven steps. The first step is obvious and takes under ten minutes. No explanation, no lesson.',
      prompt: 'Mode: give me a prompt. Output only one self-contained, copy-ready prompt block for another AI chat. It must carry all the context it needs. Nothing before or after it.',
      honest: 'Mode: be honest. Shape:\nJUDGMENT: your actual view, plainly.\nWHERE IT BREAKS: the weakest point.\nWHAT WOULD CHANGE MY MIND: specific observations.\nNEXT MOVE: one action.',
    }[m];
    const brief = 'Reply as the keeper of this hall, speaking to someone walking past. At most 80 words. The first sentence is the verdict. Label a guess as inferred. End with one line: NEXT MOVE: one action.';
    if (h.id === 'perspective') return { web: false, text: [rules.join('\n'), 'This is a fictional four-lens council voiced in one model call, not real people or independent reviewers. Assess the specific question. Do not diagnose, inflate achievements, confirm unsupported exceptional status, or infer medical conditions. If relevant, ask about sleep, context, or available resources without assuming a problem. If immediate safety is at issue, prioritize immediate real-world support. Never include private case records or scoreboards.', 'Output five labeled paragraphs: ARISTOTLE LENS (premises and proportional action); IBN SINA LENS (wellbeing and practical balance); FEYNMAN LENS (falsifiable evidence); SAPOLSKY LENS (situational context); COUNCIL VERDICT (uncertainty, strongest disagreement, one reversible next step). No invented quotations. If insufficient context, acknowledge it.', 'Question: ' + A.q].join('\n\n') };
    if (h.web) return { web: true, text: [rules[0], 'Lens: ' + h.name + '. ' + lens.text, 'Use web search. Separate what the sources say from what you infer. Name each source. If the sources disagree or are thin, say so.', short ? 'Plain text only. At most 90 words. Say what the sources say, then what is still unknown.' : 'Plain text only, short sentences. Shape:\nANSWER: two to four sentences.\nWHAT THE SOURCES SAY: up to five lines.\nWHAT IS STILL UNKNOWN: one or two lines.', 'Question: ' + A.q].join('\n\n') };
    const personal = h.id === 'tea' || h.id === 'hanash' || h.id === 'kettle';
    const ctx = [
      'About the person: a statistician and Python programmer who keeps three scoreboards apart: cash (money collected, then net dollars per hour), Nabu (what a person can do on the live product without the founder there), and research and art (problems nobody has answered). Terse. Wants ambitious thinking and narrow execution.',
      `Scoreboards now: cash cleared $${sc.cashCleared || 0}; warm asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}; warm contacts on file ${sc.contacts || 0}; Nabu reuse by someone else ${sc.nabuReuse || 0}; target ${sc.targetAmount || 'not set'} by ${sc.targetDate || 'not set'}.`,
      'Open cases (JSON): ' + JSON.stringify(sorted(cases()).filter((x) => x.status !== 'DONE').map((x) => ({ id: x.workId, title: x.title, status: x.status, next: x.next, needs: x.needs || undefined, source: x.source }))),
    ];
    if (c) ctx.push('Case in focus (JSON): ' + JSON.stringify({ title: c.title, status: c.status, next: c.next, needs: c.needs, claims: c.claims, challenge: c.challenge, verify: c.verify, receipt: c.receipt || null, source: c.source }));
    const parts = [rules.join('\n'), 'Lens: ' + h.name + '. ' + lens.text].concat(personal ? ['This is a personal question. Answer it personally and plainly, as a thoughtful friend would. No productivity plan, no list unless asked.'] : ctx, personal ? [] : [short ? brief : fmt], ['Question: ' + A.q]);
    return { web: false, text: parts.join('\n\n') };
  }
  let abort = null, busy = false;
  // Every call to Claude goes through here, so every call leaves a run record with a start and an end.
  let chain = Promise.resolve();
  // Calls are queued, never refused: the autopilot and a round you started take turns.
  function callClaude(o) { const p = chain.then(() => callInner(o)); chain = p.catch(() => {}); return p; }
  async function callInner(o) {
    if (!S.sample) return { err: 'No model provider is connected. Use Ask desk handoff or export a private snapshot to work with ChatGPT or Claude.' };
    const h = OQ.hallById(o.hallId) || OQ.hallById('chimera'), runId = rid('run-' + h.id), started = Date.now();
    const run = { v: 1, runId, hallId: h.id, workId: o.workId || null, worker: 'claude, called from this page', mode: o.mode || 'answer', via: o.via || 'desk', startedAt: nowISO(), ended: false };
    busy = true; S.localRuns.set(runId, run); save('runs', runId, run);
    abort = new AbortController();
    let text = '', sources = [], web = false, err = '';
    try {
      o.onStart && o.onStart(runId);
      if (o.web) { try { web = !!(await S.sample.limits()).webSearch; } catch (_) { web = false; } }
      let to = 0; const ctl = abort;
      const res = await Promise.race([S.sample(o.prompt, { signal: ctl.signal, cache: false, modelTier: o.tier || 'default', webSearch: web || undefined, onText: (t) => { text = t.text; o.onText && o.onText(text); } }), new Promise((_, rej) => { to = setTimeout(() => { try { ctl.abort(); } catch (_) {} rej({ code: 'timeout', message: 'no answer after ' + Math.round((OQ.callTimeoutMs || 120000) / 1000) + ' seconds' }); }, OQ.callTimeoutMs || 120000); })]).finally(() => clearTimeout(to));
      text = (res && res.text) || text; sources = (res && res.sources) || [];
    } catch (e) { text = (e && e.text) || text; err = e && e.code === 'not_granted' ? 'Claude was not allowed for this page, so nothing was asked.' : e && e.code === 'rate_limited' ? 'Rate limited. Wait a minute, then ask again.' : e && e.name === 'AbortError' ? 'Stopped.' : 'The call failed: ' + ((e && (e.message || e.code)) || 'unknown error'); }
    finally { S.localRuns.delete(runId); busy = false; abort = null; }
    const endedAt = nowISO();
    await save('runs', runId, Object.assign({}, run, { ended: true, endedAt, ms: Date.now() - started, receipt: err ? { kind: 'failed', note: err } : { kind: 'answer', chars: text.length, sources: sources.length } }));
    if (!err && text && o.q) await save('asks', runId, { v: 1, runId, hallId: h.id, workId: o.workId || null, mode: o.mode || 'answer', via: o.via || 'desk', q: o.q, a: text.slice(0, 12000), sources: sources.slice(0, 12).map((x) => ({ url: String(x.url || ''), title: String(x.title || '') })), at: endedAt });
    return { text, sources, web, err, runId };
  }
  async function runAsk() {
    const q = ($('ask-q').value || '').trim(); askState.q = q;
    if (!q || askState.running) return;
    const p = buildPrompt(askState, false);
    if(!S.sample) { askState.err='No live model provider. Copy the handoff prompt below into ChatGPT or Claude.'; render(); return; }
    Object.assign(askState, { running: true, out: '', err: '', sources: [], runId: null, started: Date.now() });
    render();
    const r = await callClaude({ hallId: askState.hallId, workId: askState.workId, mode: askState.mode, q, prompt: p.text, web: p.web, tier: askState.mode === 'insane' || askState.mode === 'honest' ? 'complex' : 'default',
      onStart: (id) => { askState.runId = id; if (current && current.kind === 'ask') render(); },
      onText: (t) => { askState.out = t; const n = $('ask-out'); if (n) n.textContent = t; } });
    Object.assign(askState, { running: false, out: r.text || askState.out, err: r.err || '', sources: r.sources || [], web: r.web, runId: r.runId || askState.runId });
    if (current && current.kind === 'ask') render();
  }
  function sourcesList(list) { const ok = (list || []).filter((s) => /^https?:\/\//.test(s.url || '')); return ok.length ? [el('h3', { text: 'Sources' }), el('div', { class: 'rows' }, ok.map((s) => el('div', { class: 'row' }, el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.title || s.url }))))] : []; }
  function section(text, name) { const m = new RegExp('(?:^|\\n)\\s*' + name + '\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*[A-Z][A-Z ]{3,}:|$)').exec(text); return m ? m[1].trim() : ''; }
  let filing = false;
  async function fileAsCase() {
    if (filing) return; filing = true; try { await fileAsCaseInner(); } finally { filing = false; }
  }
  async function fileAsCaseInner() {
    const t = askState.out, h = OQ.hallById(askState.hallId), allowed = ['reported', 'inferred', 'unknown', 'contradicted'];
    const claims = (section(t, 'CLAIMS').match(/^\s*-\s*\[(\w+)\]\s*(.+)$/gm) || []).map((line) => { const m = /\[(\w+)\]\s*(.+)$/.exec(line); const s = m[1].toLowerCase(); return { text: m[2].trim(), status: allowed.includes(s) ? s : s === 'observed' ? 'reported' : 'inferred', src: 'claude, ' + askState.runId }; }).slice(0, 6);
    const id = rid('case');
    await adoptBundled();
    await save('cases', id, { v: 1, workId: id, title: askState.q.slice(0, 110), hallId: h.id, phase: 'collect', status: 'CHECK', owner: 'you', due: '', next: section(t, 'NEXT MOVE') || section(t, 'BUILD FIRST') || '', needs: '', claims, challenge: section(t, 'STRONGEST CHALLENGE') || section(t, 'WHERE IT BREAKS') || section(t, 'WHAT WOULD KILL IT'), verify: section(t, 'CHEAPEST OBSERVATION') || section(t, 'WHAT WOULD CHANGE MY MIND'), source: 'claude', receipt: null, runId: askState.runId, updatedAt: nowISO() });
    open({ kind: 'case', id });
  }
  async function copyText(t, btn) { try { await navigator.clipboard.writeText(t); btn.textContent = 'Copied'; } catch (_) { const r = document.createRange(), n = $('ask-out') || board.querySelector('pre'); if (n) { r.selectNodeContents(n); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } btn.textContent = 'Selected: press copy'; } }
  let dictOn = false, dictFor = '', dictBtn = '', dictBase = '', dictWired = false;
  // one set of handlers for the whole page; each microphone button just says which field is listening
  function dictate(fieldId, btnId) {
    const d = S.dict, b = $(btnId); if (!d) { if (b) b.textContent = 'No mic here'; return; }
    if (dictOn) { d.stop().catch(() => {}); return; }
    if (!dictWired) { dictWired = true;
      d.onFinal(({ text }) => { dictBase += text + ' '; const f = $(dictFor); if (f) { f.value = dictBase; f.dataset.dirty = '1'; if (dictFor === 'ask-q') askState.q = dictBase; } });
      d.onPartial(({ text }) => { const f = $(dictFor); if (f) f.value = dictBase + text; });
      d.onState(({ state }) => { dictOn = state === 'listening'; const x = $(dictBtn); if (x) x.textContent = dictOn ? 'Stop' : 'Speak'; }); }
    dictFor = fieldId; dictBtn = btnId; const f = $(fieldId); dictBase = f && f.value ? f.value + ' ' : '';
    d.start().catch((e) => { dictOn = false; const x = $(btnId); if (x) x.textContent = e && e.code === 'not_granted' ? 'Mic not allowed' : 'Speak'; });
  }
  function vAsk() {
    const h = OQ.hallById(askState.hallId) || OQ.hallById('chimera'), lens = lensOf(h), c = askState.workId && caseById(askState.workId), mode = OQ.MODES.find((m) => m.id === askState.mode) || OQ.MODES[0];
    const out = [head('Ask', ['One call to Claude, through one lens. ', askState.running ? tag('live', 'live ' + String(askState.runId).slice(-5)) : tag('', 'idle')])];
    out.push(el('div', { class: 'field' }, el('label', { for: 'ask-hall', text: 'Lens' }), el('select', { id: 'ask-hall', disabled: askState.running, onchange: (e) => { askState.hallId = e.target.value; askState.q = $('ask-q').value; render(); } }, OQ.HALLS.map((x) => el('option', { value: x.id, text: x.name, selected: x.id === h.id })))), el('p', { class: 'note', text: lens.text + (h.web ? ' Your case data is not sent from this hall.' : '') }));
    if (c) out.push(el('p', null, tag(c.status, 'case in focus'), ' ' + c.title + ' ', el('button', { class: 'chip', text: 'drop', onclick: () => { askState.workId = null; askState.q = $('ask-q').value; render(); } })));
    if (!h.web) out.push(el('div', { class: 'lab', text: 'Mode' }), el('div', { class: 'chips', style: 'margin:6px 0 2px' }, OQ.MODES.map((m) => el('button', { class: 'chip', 'aria-pressed': String(m.id === mode.id), disabled: askState.running, text: m.label, onclick: () => { askState.mode = m.id; askState.q = $('ask-q').value; render(); } }))), el('p', { class: 'note', text: mode.hint }));
    out.push(el('div', { class: 'field' }, el('label', { for: 'ask-q', text: 'Your question' }), el('textarea', { id: 'ask-q', value: askState.q, placeholder: 'What should I do first today?', oninput: (e) => { askState.q = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runAsk(); } })));
    const micBtn = S.dict ? el('button', { class: 'px', id: 'ask-mic', text: dictOn && dictFor === 'ask-q' ? 'Stop listening' : 'Speak', onclick: () => dictate('ask-q', 'ask-mic') }) : null;
    out.push(el('div', { class: 'btns' }, askState.running ? el('button', { class: 'px', text: 'Stop', onclick: () => abort && abort.abort() }) : el('button', { class: 'px gold', text: S.sample ? 'Ask Claude' : 'Prepare handoff', onclick: runAsk }), micBtn, el('span', { class: 'note', text: S.sample ? 'Ctrl or Cmd + Enter also asks.' : 'No live model provider; manual handoff available.' })));
    if(!S.sample) {
      out.push(el('p',{class:'note',text:'The generated prompt can include your current cases and scores. Review it before sharing.'}),
        el('button',{class:'px',text:'Generate prompt for ChatGPT or Claude',onclick:()=> {
          const q=($('ask-q').value||'').trim(); if(!q)return;
          askState.q=q; const prompt=buildPrompt(askState,false).text;
          const field=$('handoff-prompt'); field.value=prompt; field.focus(); field.select();
        }}),
        el('textarea',{id:'handoff-prompt',readonly:true,'aria-label':'Handoff prompt',rows:6,placeholder:'Generated prompt appears here. Select and copy.'}),
        el('label',{for:'handoff-answer',text:'Paste a response you have reviewed (optional)'}),
        el('textarea',{id:'handoff-answer',rows:5,placeholder:'External answer — not a verified observation'}),
        el('button',{class:'px',text:'File as external draft',onclick:async()=>{
          const body=$('handoff-answer').value.trim(); if(!body)return;
          const id=rid('external'); const r=await save('drafts',id,{v:1,id,title:'External assistant: '+(askState.q||'Handoff').slice(0,90),body:body.slice(0,12000),state:'DRAFT, NOT SENT',note:'Manually pasted; provider and claims not verified.',at:nowISO()});
          if(r.saved)open({kind:'drafts'});
        }}));
    }
    if (askState.err) out.push(el('div', { class: 'warnbox', text: askState.err }));
    if (askState.running || askState.out) {
      out.push(el('div', { class: 'answer' + (askState.running ? ' live' : ''), id: 'ask-out', text: askState.out || 'Thinking...' }));
      out.push(el('div', { class: 'runline' }, tag(askState.running ? 'live' : '', askState.running ? 'run in flight' : 'run ended'), el('span', { text: String(askState.runId) + ' \u00b7 one worker \u00b7 lens: ' + h.name + (askState.web ? ' \u00b7 web search on' : '') })));
      if (!askState.running) {
        out.push(sourcesList(askState.sources));
        out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Copy', onclick: (e) => copyText(askState.out, e.currentTarget) }), !h.web && askState.mode !== 'prompt' ? el('button', { class: 'px', text: 'File as a case', disabled: !canEdit('cases'), onclick: fileAsCase }) : null, el('button', { class: 'px', text: 'Save as a draft', disabled: !canEdit('drafts'), onclick: async () => { const id = rid('draft'); await save('drafts', id, { v: 1, id, title: askState.q.slice(0, 90), body: askState.out.slice(0, 12000), state: 'DRAFT, NOT SENT', runId: askState.runId, at: nowISO() }); open({ kind: 'drafts' }); } })));
        out.push(el('p', { class: 'note', text: 'This is one answer from one call. It is reasoning, not an observation. Filing it as a case marks every claim as inferred or reported.' }));
      }
    }
    return out;
  }
  function vAnswer(v) {
    const a = S.asks.get(v.id); if (!a) return [head('That answer is gone')];
    const h = OQ.hallById(a.hallId) || {};
    return [head(a.q, [tag('', short(a.at)), '  ' + (h.name || a.hallId) + ' \u00b7 ' + a.mode + ' \u00b7 ' + a.runId]), el('div', { class: 'answer', id: 'ask-out', text: a.a }), sourcesList(a.sources), el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Copy', onclick: (e) => copyText(a.a, e.currentTarget) }), el('button', { class: 'px', text: 'Ask a follow-up', onclick: () => openAsk({ hallId: a.hallId, workId: a.workId, q: '' }) }), v.from ? back('Back', v.from) : null)];
  }

  // ---- brief, scoreboards, map, ledger, drafts -------------------------------
  function vBrief() {
    const sc = score(), list = sorted(cases()), b = S.meta.get('brief') || { items: [] }, ok = canEdit('meta');
    const decide = list.filter((c) => c.status === 'DECIDE'), wait = list.filter((c) => c.status === 'WAITING'), check = list.filter((c) => c.status === 'CHECK');
    const out = [head("Today's brief", 'Built from the cases and scoreboards as they stand. Nothing here is a claim about work in progress.')];
    if ((b.items || []).length) out.push(el('h3', { text: 'Do first' }), el('div', null, b.items.map((it, i) => el('label', { class: 'check' }, el('input', { type: 'checkbox', id: 'brief-' + i, checked: it.done, disabled: !ok, onchange: async (e) => { const items = b.items.map((x, j) => (j === i ? Object.assign({}, x, { done: e.target.checked }) : x)); await save('meta', 'brief', Object.assign({}, b, { items, updatedAt: nowISO() })); } }), el('span', { text: it.text })))));
    out.push(el('h3', { text: 'Decide now (' + decide.length + ')' }), decide.length ? el('div', { class: 'rows' }, decide.map(caseRow)) : el('p', { class: 'sub', text: 'Nothing is waiting on a decision.' }));
    out.push(el('h3', { text: 'Waiting on you (' + wait.length + ')' }), wait.length ? el('div', { class: 'rows' }, wait.map(caseRow)) : el('p', { class: 'sub', text: 'Nothing is blocked on an input from you.' }));
    out.push(el('h3', { text: 'Next checks (' + check.length + ')' }), check.length ? el('div', { class: 'rows' }, check.map(caseRow)) : el('p', { class: 'sub', text: 'No checks scheduled.' }));
    out.push(el('h3', { text: 'Unchanged' }), el('p', { text: `Cash cleared $${sc.cashCleared || 0}. Asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}. Warm contacts on file ${sc.contacts || 0}.` }));
    out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Ask: what first?', onclick: () => openAsk({ hallId: 'chimera', mode: 'actions', q: 'Given the cases and scoreboards as they stand, what do I do first today?' }) }), el('button', { class: 'px', text: 'Scoreboards', onclick: () => open({ kind: 'score' }) })));
    return out;
  }
  function vScore() {
    const sc = score(), ok = canEdit('meta');
    const put = async (patch) => { await save('meta', 'scoreboard', Object.assign({}, sc, patch, { updatedAt: nowISO() })); render(); };
    const stepper = (key, label) => el('div', { class: 'step' }, el('button', { class: 'px', 'aria-label': 'One fewer ' + label, disabled: !ok || !(sc[key] > 0), text: '\u2212', onclick: () => put({ [key]: Math.max(0, (sc[key] || 0) - 1) }) }), el('span', { class: 'big', text: String(sc[key] || 0) }), el('button', { class: 'px', 'aria-label': 'One more ' + label, disabled: !ok, text: '+', onclick: () => put({ [key]: (sc[key] || 0) + 1 }) }));
    return [head('Three scoreboards', 'Kept apart. A number moves only when you move it.'),
      el('div', { class: 'grid3' },
        el('div', { class: 'card' }, el('h3', { text: 'Cash' }), el('div', { class: 'big', text: '$' + Number(sc.cashCleared || 0).toLocaleString() }), el('p', { class: 'note', text: 'Money that cleared in your own bank app. Replies, interest and calls are pipeline.' }),
          el('div', { class: 'field' }, el('label', { for: 'sc-cash', text: 'Cash cleared, in dollars' }), el('input', { type: 'number', id: 'sc-cash', min: '0', step: '1', value: String(sc.cashCleared || 0) })),
          el('div', { class: 'lab', text: 'Warm asks you sent' }), stepper('asksSent', 'ask sent'), el('div', { class: 'lab', style: 'margin-top:10px', text: 'Warm contacts on file' }), stepper('contacts', 'contact')),
        el('div', { class: 'card' }, el('h3', { text: 'Nabu' }), el('p', { class: 'note', text: 'What a person can do on the live product without you there.' }),
          el('div', { class: 'lab', text: 'People who reused it unprompted' }), stepper('nabuReuse', 'reuse'),
          el('div', { class: 'field' }, el('label', { for: 'sc-url', text: 'Canonical live URL' }), el('input', { type: 'text', id: 'sc-url', value: sc.nabuUrl || '', placeholder: 'not given yet' }))),
        el('div', { class: 'card' }, el('h3', { text: 'Research and art' }), el('p', { class: 'note', text: 'Problems whose answers nobody knows yet. No company or CV line required.' }),
          el('div', { class: 'field' }, el('label', { for: 'sc-res', text: 'The open problem you are on' }), el('textarea', { id: 'sc-res', value: sc.researchNote || '' })))),
      el('h3', { text: 'Target' }),
      el('div', { class: 'inline' }, el('label', { class: 'lab', for: 'sc-amt', text: 'Amount' }), el('input', { type: 'text', id: 'sc-amt', value: sc.targetAmount || '', placeholder: 'not set' }), el('label', { class: 'lab', for: 'sc-date', text: 'By' }), el('input', { type: 'date', id: 'sc-date', value: sc.targetDate || '' })),
      el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Save scoreboards', disabled: !ok, onclick: async () => { await put({ cashCleared: Math.max(0, Number($('sc-cash').value) || 0), nabuUrl: $('sc-url').value.trim().slice(0, 300), researchNote: $('sc-res').value.trim().slice(0, 2000), targetAmount: $('sc-amt').value.trim().slice(0, 60), targetDate: $('sc-date').value }); clearDirty(); render(); } }), el('button', { class: 'px', text: "Today's brief", onclick: () => open({ kind: 'brief' }) })),
      !sc.targetDate ? el('p', { class: 'note', text: 'No target is set. The Council gate has nothing to gate on until there is a date and a number.' }) : null];
  }
  function vMap() {
    const live = liveRuns();
    return [head('The road', OQ.VILLAGE_HALLS.length + ' halls, west to east. Pick one to walk there.'), el('div', { class: 'rows' }, OQ.VILLAGE_HALLS.map((h) => { const k = G.counts.get(h.id) || { open: 0 }; return el('button', { class: 'row', onclick: () => { G.travelTo(h.id); close(); } }, live.has(h.id) ? tag('live', 'live') : k.open ? tag(k.DECIDE ? 'DECIDE' : k.WAITING ? 'WAITING' : 'CHECK', k.open + ' open') : tag('', 'quiet'), el('span', { class: 't' }, h.name, el('small', { text: lensOf(h).text }))); }))];
  }
  function vRuns() {
    const rows = [...S.runs.values()].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
    const ok = canEdit('runs');
    return [head('Run ledger', 'Every call this page made to Claude. A run with no end and no heartbeat is unknown, not live.'),
      rows.length ? el('div', { class: 'rows' }, rows.map((r) => { const local = S.localRuns.has(r.runId), age = Date.now() - Date.parse(r.startedAt || 0), state = r.ended ? (r.receipt && r.receipt.kind === 'failed' ? 'failed' : 'ended') : local || age < LIVE_MS ? 'live' : 'stale'; return el('div', { class: 'row' }, tag(state === 'live' ? 'live' : state === 'stale' || state === 'failed' ? 'warn' : '', state), el('span', { class: 't' }, r.runId, el('small', { text: `${(OQ.hallById(r.hallId) || {}).name || r.hallId} \u00b7 ${r.mode || ''} \u00b7 started ${short(r.startedAt)}${r.ms ? ' \u00b7 ' + (r.ms / 1000).toFixed(1) + ' s' : ''}${r.receipt && r.receipt.chars ? ' \u00b7 ' + r.receipt.chars + ' chars' : ''}${state === 'stale' ? ' \u00b7 never reported an end' : ''}` })), state === 'stale' ? el('button', { class: 'chip', disabled: !ok, text: 'mark ended, outcome unknown', onclick: () => save('runs', r.runId, Object.assign({}, r, { ended: true, endedAt: nowISO(), receipt: { kind: 'failed', note: 'closed by hand, outcome unknown' } })) }) : S.asks.has(r.runId) ? el('button', { class: 'chip', text: 'read', onclick: () => open({ kind: 'answer', id: r.runId, from: { kind: 'runs' } }) }) : null); })) : el('p', { class: 'sub', text: 'No runs yet. Ask something and the first record appears here.' }),
      el('div', { class: 'btns' }, back('Vault', { kind: 'hall', id: 'vault' }))];
  }
  function vDrafts() {
    const rows = [...S.drafts.entries()].map(([key, d]) => Object.assign({}, d, { id: key })).sort((a, b) => String(b.at).localeCompare(String(a.at))), sc = score(), ok = canEdit('drafts');
    const out = [head('Drafts board', 'Everything here is unsent. This page cannot send. You choose the recipient and send it yourself.')];
    if (!rows.length) out.push(el('p', { class: 'sub', text: 'No drafts. Save an answer as a draft from the Ask desk.' }));
    for (const d of rows) out.push(el('h3', null, d.title || d.id, ' ', tag('warn', d.state || 'DRAFT, NOT SENT')), el('pre', { class: 'draft', text: d.body || '' }), d.note ? el('p', { class: 'note', text: d.note }) : null,
      el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Copy', onclick: (e) => copyText(d.body || '', e.currentTarget) }), d.countsAsAsk ? el('button', { class: 'px', disabled: !canEdit('meta'), text: 'I sent one myself (+1 ask)', onclick: async () => { await save('meta', 'scoreboard', Object.assign({}, sc, { asksSent: (sc.asksSent || 0) + 1, updatedAt: nowISO() })); render(); } }) : null, el('button', { class: 'px', disabled: !ok, text: 'Delete', onclick: async () => { S.drafts.delete(d.id); if (S.db) { try { await S.db.doc('drafts/' + d.id).delete(); } catch (_) {} } render(); } })));
    out.push(el('p', { class: 'note', text: `Asks sent so far: ${sc.asksSent || 0} of ${sc.asksGoal || 10}. A reply is pipeline. Only a cleared deposit moves the cash scoreboard.` }), el('div', { class: 'btns' }, back('Council cottage', { kind: 'hall', id: 'council' })));
    return out;
  }


  // ---- talk: a running conversation with the keeper of whichever hall you are at ----
  // Each line a keeper says is one real call to Claude, with a run record. They keep the thread between visits.
  const MOOD = { observatory: 'dreamy, speaks in distances and slow time', library: 'precise, quietly funny, hates sloppy quotation', pedagogue: 'patient but relentless about deadlines', quantws: 'skeptical, wants the baseline before the story', quantlab: 'gleeful about breaking things on purpose', math: 'terse, elegant, mildly disappointed by hand-waving', nabu: 'devoted to readers, suspicious of demos', swe: 'blunt, practical, allergic to things that do not run', verify: 'calm, trusts nothing second-hand', sprint: 'impatient, always watching the clock', kettle: 'warm gossip who refuses to talk shop', chimera: 'the right hand: dry, loyal, sees the whole board, says the uncomfortable thing first', square: 'a crier who loves an argument', council: 'careful, procedural, will not be rushed into sending anything', market: 'a haggler who counts only what cleared', diwan: 'well travelled, obsessed with who holds what and where', tea: 'gentle, unhurried, asks how you actually are', artists: 'restless, provocative, bored by the safe idea', maestro: 'theatrical, hears everything as arrangement', citadel: 'gruff guard who assumes things will break', vault: 'laconic archivist: if it has no receipt it did not happen', recovery: 'kind, methodical, good at picking up dropped threads', majlis: 'grave and humane, asks who is affected', hanash: 'family: teasing, protective, uninterested in scoreboards' };
  const talk = { hallId: 'chimera', who: -1, running: false, runId: null, err: '' };
  const tkey = () => talk.hallId + (talk.who >= 0 ? '_' + talk.who : '');
  const turnsOf = (id) => ((S.talks.get(id) || {}).turns || []);
  const whoEntry = () => (talk.who >= 0 ? OQ.rosterOf(talk.hallId)[talk.who] : null);
  const speaker = (h) => { const e = whoEntry(); return e ? (e.kind === 'person' ? e.n : 'the bearer of the ' + e.n) : OQ.keeperName(h); };
  function persona(h) {
    if (h.id === 'perspective') {
      const e = whoEntry() || OQ.keeperEntry(h.id);
      return ['You are a fictional OQ Village lens, not the real person whose name it borrows. One model call, not an independent expert. Your role: ' + e.n + ' — ' + e.role + '. ' + e.how, 'Respond thoughtfully and directly in one to four sentences. Evaluate a concrete decision or claim, not the person\'s value. Do not invent facts, diagnose, exaggerate accomplishments, encourage unsafe decisions, or use invented quotes. Ask for missing context if materially relevant. If the visitor expresses imminent danger, encourage immediate real-world help. Only the current conversation is available.'].join('\n');
    }
    const lens = lensOf(h), sc = score(), mine = sorted(h.all ? cases() : cases().filter((c) => OQ.hallOfCase(c).id === h.id)).filter((c) => c.status !== 'DONE');
    const fit = (OQ.FITS.find((f) => f.id === G.fit) || {}).name, last = [...S.collabs.values()][0], e = whoEntry(), pers = e || OQ.keeperEntry(h.id);
    return [
      `You are ${speaker(h)}, ${e ? (e.kind === 'person' ? e.role + ' in ' : 'at home in ') : 'who keeps '}${h.name}, a villager in OQ Village: a small pixel village that is one person's private decision desk. You are a fictional character voiced by Claude, one call per line you speak.`,
      e && e.kind === 'person' ? 'You are an invented villager. If your name happens to belong to a real person, you are not that person and you claim nothing about them or their life.' : '',
      pers && pers.push ? `Your known weakness, which you half admit when pressed: you ${pers.push}.` : '',
      e && e.kind !== 'person' ? `You are the villager who carries the "${e.n}"${e.role ? ' (' + e.role + ')' : ''}. The personality and method above are that lens as the village registered it, and they are yours. You are a fictional villager. Where the lens carries a real person's name, you are not that person and make no claim about them: never say you are them, never quote them, never imitate their catchphrases. If asked, say you carry a lens that borrows the name for a way of thinking.` : '',
      `Be a whole person, not a help desk. ${pers ? 'Your personality, exactly as registered for you: ' + pers.how + ' Let that temperament drive every line: word choice, patience, what you notice first, what annoys you.' : 'Temper: ' + (MOOD[h.id] || 'plain-spoken') + '.'} You have opinions, moods, humour and a memory of this conversation. You may say whatever you like: joke, tease, disagree, refuse, change the subject, ask something back, comment on the music or the weather or the other halls. Talk like someone leaning on a doorframe: one to four sentences, no lists unless asked, no "how can I help".`,
      `Your trade: ${lens.text}`,
      'Things that stay true even in character: you never invent facts about the visitor\'s real life (money, contacts, results, people, events). All you know of it is in the notes below. Claims marked fixture are stage props, not facts. You cannot send, post, buy or book anything; you can draft. If asked whether you are conscious, alive or real, answer honestly and in your own voice: you are a character an AI is voicing, and nobody knows what, if anything, that is like from the inside.',
      'You may begin a line with exactly one stage tag from this list, and use no other brackets: [laughs] [scowls] [warm] [idea] [hums].',
      `What you can see right now: it is ${G.night > 0.6 ? 'night' : G.night > 0.15 ? 'dusk' : 'day'} in the village. The visitor is the person whose village this is, wearing: ${fit}. ${(OQ.music.on) ? 'They are playing the ' + OQ.music.name().toLowerCase() + ' as they talk to you.' : 'They are not playing an instrument.'} ${G.inside ? 'You are both inside your hall.' : 'You are standing outside your hall.'}`,
      `Notes on your desk. Scoreboards: cash cleared $${sc.cashCleared || 0}; warm asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}; Nabu reuse ${sc.nabuReuse || 0}. ${h.all ? 'Every open case' : 'Open cases in your hall'} (JSON): ${JSON.stringify(mine.map((c) => ({ title: c.title, status: c.status, next: c.next, needs: c.needs || undefined, claims: (c.claims || []).map((k) => `[${k.status}] ${k.text}`) })))}${last ? ' Last time the halls convened, on "' + String(last.q).slice(0, 120) + '", the summary was: ' + String(last.synth || '').slice(0, 500) : ''}`,
    ].filter(Boolean).join('\n');
  }
  const TAGS = { laughs: 'laugh', scowls: 'anger', warm: 'heart', idea: 'idea', hums: 'note' };
  function splitTag(t) { const m = /^\s*\[(\w+)\]\s*/.exec(t || ''); return m && TAGS[m[1]] ? { emote: TAGS[m[1]], tag: m[1], text: t.slice(m[0].length) } : { text: t || '' }; }
  let bubbleUntil = 0, bubbleHall = null;
  let bubbleWho = -1;
  function bubble(hallId, text, who) { const b = $('bubble'); b.textContent = text; bubbleHall = hallId; bubbleWho = who == null ? -1 : who; bubbleUntil = performance.now() + Math.min(16000, 5000 + text.length * 55); b.classList.add('on'); }
  (function follow() { const b = $('bubble'); if (b.classList.contains('on')) { const p = performance.now() < bubbleUntil && !current ? G.npcPos(bubbleHall, bubbleWho) : null; if (!p) b.classList.remove('on'); else { b.style.left = Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, p.x - b.offsetWidth / 2)) + 'px'; b.style.top = Math.max(60, p.y - b.offsetHeight - 6) + 'px'; } } requestAnimationFrame(follow); })();
  function talkPaint() {
    const h = OQ.hallById(talk.hallId) || OQ.hallById('chimera'), live = talk.running, turns = turnsOf(tkey()).slice(-6), out = $('talk-out'), who = speaker(h), sel = $('talk-lens'), ros = OQ.rosterOf(h.id);
    if (sel.dataset.hall !== h.id) { sel.dataset.hall = h.id; sel.replaceChildren(el('option', { value: '-1', text: OQ.keeperName(h) }), ...ros.map((x, i) => (x.n === OQ.KEEPER[h.id] ? null : el('option', { value: String(i), text: x.n + (x.role ? ' \u00b7 ' + x.role : '') }))).filter(Boolean)); }
    sel.value = String(talk.who); sel.disabled = live; sel.parentElement.hidden = sel.options.length < 2;
    $('talk-who').replaceChildren(live ? tag('live', 'live ' + String(talk.runId || '').slice(-5)) : tag('', 'talking to'), ' ' + who + ' \u00b7 ' + h.name);
    out.replaceChildren(...[...turns.map((t) => el('p', { class: t.r === 'u' ? 'me' : 'them' }, el('b', { text: t.r === 'u' ? 'You: ' : who.replace(/^the /, 'The ') + ': ' }), t.r === 'u' ? t.t : splitTag(t.t).text)), live ? el('p', { class: 'them', id: 'talk-live', text: '...' }) : null, talk.err ? el('p', { class: 'them', text: talk.err }) : null].filter(Boolean));
    out.hidden = !out.childNodes.length; out.scrollTop = out.scrollHeight;
    $('talk-say').disabled = live; $('talk-stop').hidden = !live; for (const c of document.querySelectorAll('#talk-chips button')) c.disabled = live;
    $('talk-play').textContent = OQ.music.auto ? 'Stop playing' : 'Play ' + OQ.music.name().toLowerCase() + ' for them';
  }
  function openTalk(hallId, who) {
    const destination = hallId || G.nearHall();
    if (OQ.hallById(destination)?.exhibit) { open({ kind: 'nobel' }); return; }
    if (current) close();
    if (!talk.running) { talk.hallId = hallId || G.nearHall() || 'chimera'; talk.who = who != null && who >= 0 && OQ.rosterOf(talk.hallId)[who] && OQ.rosterOf(talk.hallId)[who].n !== OQ.KEEPER[talk.hallId] ? who : -1; }
    $('talk').classList.add('on'); $('help') && $('help').remove(); talk.err = ''; talkPaint(); if (!coarseT) $('talk-q').focus();
  }
  const coarseT = matchMedia('(pointer: coarse)').matches;
  OQ.openTalk = openTalk;
  setInterval(() => { if (!$('talk').classList.contains('on') || talk.running) return; const id = G.nearHall(); if (id && !OQ.hallById(id)?.exhibit && id !== talk.hallId) { talk.hallId = id; talk.who = -1; talk.err = ''; talkPaint(); } }, 400);
  $('talk-lens').addEventListener('change', (e) => { if (talk.running) return; talk.who = Number(e.target.value); talk.err = ''; talkPaint(); });
  async function say(line) {
    line = (line || '').trim().slice(0, 2000); if (!line || talk.running) return;
    if (S.conn !== 'local' && !(S.db && S.ready.talks)) { talk.err = 'Still loading your earlier conversations. Try again in a moment.'; talkPaint(); return; }
    const h = OQ.hallById(talk.hallId) || OQ.hallById('chimera'), key = tkey(), prior = turnsOf(key).slice(-12), at = nowISO();
    const msgs = [];
    for (const t of prior) msgs.push({ role: t.r === 'u' ? 'user' : 'assistant', content: t.t });
    msgs.push({ role: 'user', content: line });
    while (msgs.length && msgs[0].role !== 'user') msgs.shift();
    msgs[0] = { role: 'user', content: persona(h) + '\n\nThe conversation starts here.\n\n' + msgs[0].content };
    const mine = prior.concat([{ r: 'u', t: line, at }]);
    S.talks.set(key, { v: 1, turns: mine, updatedAt: at });
    talk.running = true; talk.err = ''; talk.runId = null; talkPaint();
    const r = await callClaude({ hallId: h.id, mode: 'talk', via: 'talk', q: line, prompt: msgs, tier: 'default', onStart: (id) => { talk.runId = id; talkPaint(); }, onText: (t) => { const n = $('talk-live'); if (n) n.textContent = splitTag(t).text; } });
    talk.running = false;
    if (r.err || !r.text) { talk.err = r.err || 'No answer came back.'; talkPaint(); return; }
    const sp = splitTag(r.text);
    await save('talks', key, { v: 1, turns: mine.concat([{ r: 'a', t: r.text.slice(0, 2000), at: nowISO(), runId: r.runId }]).slice(-24), updatedAt: nowISO() });
    if (sp.emote) G.emote(h.id, sp.emote, talk.who);
    bubble(h.id, sp.text, talk.who); talkPaint();
  }
  $('talk').addEventListener('submit', (e) => { e.preventDefault(); const q = $('talk-q').value; $('talk-q').value = ''; say(q); });
  $('talk-q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.target.blur(); e.stopPropagation(); } });
  $('talk-x').onclick = () => { $('talk').classList.remove('on'); $('talk-q').blur(); };
  $('talk-stop').onclick = () => { if (abort) abort.abort(); };
  $('talk-greet').onclick = () => say('(walks up and greets you)');
  $('talk-needle').onclick = () => say('(needles you, half joking, to see how you take it)');
  $('talk-work').onclick = () => say('What are you working on, and what is in your way?');
  $('talk-play').onclick = () => { if (OQ.music.auto) { OQ.music.setAuto(false); return; } if (OQ.music.start()) { syncPlay(); say('(plays the ' + OQ.music.name().toLowerCase() + ' for you, and waits to hear what you make of it)'); } };
  $('talk-forget').onclick = async () => { if (talk.running) return; const oldTalk=S.talks.get(tkey()); S.talks.delete(tkey()); if (S.conn==='shared') { try { await OQ.shared.save(OQ.portable.snapshot(S)); } catch(e) { if(oldTalk) S.talks.set(tkey(),oldTalk); toast(e.message); } } else if (!S.db && S.conn==='local') { try { OQ.portable.persist(OQ.portable.snapshot(S)); } catch(e) { if(oldTalk) S.talks.set(tkey(),oldTalk); toast('NOT SAVED: '+e.message); } } if (S.db) { try { await S.db.doc('talks/' + tkey()).delete(); } catch (_) {} } talkPaint(); };
  $('talk-mic').onclick = () => dictate('talk-q', 'talk-mic');
  function syncPlay() { $('b-play').textContent = (OQ.music.on ? 'Put away ' : 'Play ') + OQ.music.name().toLowerCase(); if ($('talk').classList.contains('on')) talkPaint(); }

  // ---- convene: every hall works one question, in turn, each reading the halls before it ----
  const conv = { q: '', running: false, stop: false, notes: [], synth: '', err: '', at: null, audit: false };
  const AUDIT_Q = 'Rate your own environment, and whether this village could function on its own without its owner supervising.';
  // what is true of the village, computed, so no hall has to guess
  function villageFacts() {
    const list = cases(), sc = score(), claims = list.flatMap((c) => c.claims || []);
    return [
      'The village is a web page. Nothing in it runs unless its owner has the page open.',
      'A villager speaks only when the owner clicks or types. Each line is one call to Claude. No villager can start work, wake another hall, keep a schedule, or check on anything while the owner is away.',
      'No hall can send, post, pay, book, or reach any outside system. Drafts stay drafts until the owner sends them. Only the Observatory can search the web, and only when asked.',
      `Memory: cases, scoreboards, drafts, run records and conversations persist in the page's store (${S.conn==='shared'?'shared, revisioned':S.db ? 'connected' : 'browser-local, not synced'}). A villager recalls only the last 12 lines of a conversation.`,
      `Work on the books: ${list.filter((c) => c.status !== 'DONE').length} open cases; ${list.filter((c) => c.status === 'WAITING').length} are waiting on the owner; ${list.filter((c) => c.source === 'fixture').length} hold placeholder data; ${list.filter((c) => c.receipt).length} have a receipt. Of ${claims.length} claims, ${claims.filter((k) => k.status === 'observed').length} were observed at the source.`,
      `Ledger: ${S.runs.size >= 60 ? 'at least 60' : S.runs.size} calls to Claude on record. Cash cleared $${sc.cashCleared || 0}. Warm asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}.`,
      `The village has ${OQ.HALLS.length} halls, furnished rooms, a newspaper, strays and music. None of that changes what the halls can do.`,
    ];
  }
  const scoreOf = (t, k) => { const m = new RegExp(k + '\\s*:\\s*(\\d+(?:\\.\\d+)?)\\s*(?:/|out of)\\s*10', 'i').exec(t || ''); return m ? Math.max(0, Math.min(10, Number(m[1]))) : null; };
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  async function runConvene(audit, swarm) {
    audit = audit === true; swarm = swarm === true;
    const q = audit ? AUDIT_Q : ($('conv-q').value || '').trim(); if (!q || conv.running) return;
    Object.assign(conv, { q, running: true, stop: false, notes: [], synth: '', err: '', at: nowISO(), audit, swarm, voices: 0 }); render();
    const facts = villageFacts();
    const open_ = sorted(cases()).filter((c) => c.status !== 'DONE').map((c) => ({ title: c.title, status: c.status, next: c.next, hall: OQ.hallOfCase(c).name, placeholder: c.source === 'fixture' || undefined })), sc = score();
    for (const h of OQ.HALLS) {
      if (conv.stop) break;
      const before = conv.notes.filter((n) => n.text && !/^nothing from here/i.test(n.text)).slice(-8).map((n) => `${OQ.hallById(n.hallId).name}: ${n.text.slice(0, 240)}`).join('\n');
      const ke = OQ.keeperEntry(h.id);
      const ros = OQ.rosterOf(h.id);
      const swarmPrompt = swarm ? [`You are writing for every voice registered in ${h.name} in OQ Village, one person's private decision desk. This is one call speaking as several villagers, so their agreement is not independent evidence.`, 'The voices, each with its registered personality:\n' + (ros.length ? ros : [{ n: OQ.keeperName(h), role: '', how: lensOf(h).text, push: '' }]).map((x) => `- ${x.n}${x.role ? ' (' + x.role + ')' : ''}: ${x.how}`).join('\n'), 'Rules: invent no facts about the person\'s real life. Placeholder cases are not evidence. A lens that carries a real person\'s name is a method: write what that lens notices, never as that person, and never quote them. Plain text, no markdown.', h.web ? '' : `Scoreboards: cash cleared $${sc.cashCleared || 0}; asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}. Open cases (JSON): ${JSON.stringify(open_)}`, before ? 'What earlier halls said:\n' + before : '', 'Write exactly one line for each voice above, in that voice\'s temperament, in the same order, in this shape:\nName: what this voice sees or would do, in at most 22 words.\nNothing before or after the lines.', 'The question: ' + q].filter(Boolean).join('\n\n') : null;
      const prompt = swarm ? swarmPrompt : audit ? [`You are ${OQ.keeperName(h)} of ${h.name}, a villager in OQ Village, which is one person's private decision desk built as a pixel village. You are a fictional character voiced by Claude.`, ke ? `Your personality, as registered: ${ke.how}` : '', `Your trade: ${lensOf(h).text}`, 'These are the facts of the village. They are true whether or not you like them:\n- ' + facts.join('\n- '), before ? 'What the halls before you said:\n' + before : 'You speak first.', 'The owner has asked every hall to rate two things, honestly, from where it stands. Do not flatter the owner or the village. A village that only moves when its owner clicks is not autonomous, however nice the rooms are. Answer in exactly this shape, in your own voice, plain text:\nENVIRONMENT: n/10. One sentence on your room, your tools, and what you can and cannot reach.\nAUTONOMY: n/10. One sentence on whether the village could function without its owner supervising.\nNEED: the one thing that would raise your lower score.'].filter(Boolean).join('\n\n') : [`You are ${OQ.keeperName(h)} of ${h.name} in OQ Village, one person's private decision desk. The whole village has been convened on one question. This is one worker speaking through many lenses in turn, so agreement between halls is not independent evidence.`, `Your lens: ${lensOf(h).text}`, OQ.rosterOf(h.id).length ? 'The lenses registered in your hall: ' + OQ.rosterOf(h.id).map((x) => x.n + (x.role ? ' (' + x.role + ')' : '')).join('; ') + '. Use the one or two that bite on this question and name them as lenses. A lens named after a person is a method: never speak as that person or quote them.' : '', 'Rules: invent no facts about the person\'s real life. Placeholder cases are not evidence. Mark a guess as inferred. Plain text, no markdown.', h.web ? '' : `Scoreboards: cash cleared $${sc.cashCleared || 0}; asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}. Open cases (JSON): ${JSON.stringify(open_)}`, before ? 'What the halls before you said:\n' + before : 'You speak first.', 'Add only what your lens sees that the others have not said, in at most 55 words. Build on, or disagree with, one earlier hall by name if you can. If your lens truly has nothing to add, say exactly: Nothing from here.', 'The question: ' + q].filter(Boolean).join('\n\n');
      const note = { hallId: h.id, text: '', err: '' }; conv.notes.push(note); render();
      const r = await callClaude({ hallId: h.id, mode: 'convene', via: swarm ? 'swarm' : 'convene', prompt, tier: swarm ? 'default' : 'quick', onText: (t) => { note.text = t; const n = $('conv-' + h.id); if (n) n.textContent = t; } });
      note.text = r.text || note.text; note.err = r.err || ''; note.runId = r.runId; if (audit) { note.env = scoreOf(note.text, 'ENVIRONMENT'); note.auto = scoreOf(note.text, 'AUTONOMY'); } if (swarm) { note.voices = (note.text.match(/^[^\n:]{2,60}:\s*\S/gm) || []).length; conv.voices += note.voices; }
      if (current && current.kind === 'convene') render();
      if (r.err) { conv.err = `Stopped at ${h.name}: ${r.err}`; break; }
    }
    const said = conv.notes.filter((n) => n.text && !n.err && !/^nothing from here/i.test(n.text));
    if (swarm) for (const n of said) n.short = n.text.slice(0, 900);
    const envs = conv.notes.map((n) => n.env).filter((v) => v != null), autos = conv.notes.map((n) => n.auto).filter((v) => v != null);
    conv.env = mean(envs); conv.auto = mean(autos);
    if (said.length >= 2) {
      const prompt = audit ? ['You are Chimera, the right hand of OQ Village. Every hall has just rated its environment and the village\'s ability to function without its owner. Write the verdict for the owner.', 'Rules: use only the facts and what the halls said. One worker voiced every hall, so the scores are opinions through different lenses, not independent measurements. Do not soften the result. Plain text, no markdown.', `The page computed the averages: environment ${conv.env == null ? 'no scores' : conv.env.toFixed(1) + '/10'}, autonomy ${conv.auto == null ? 'no scores' : conv.auto.toFixed(1) + '/10'}.`, 'Facts:\n- ' + facts.join('\n- '), 'Shape:\nVERDICT: two sentences. Can the village run without its owner today, yes or no, and why.\nWHAT WORKS: up to three lines.\nWHAT IS MISSING: up to four lines, most important first.\nNEXT MOVE: the one change that would raise autonomy the most.', 'The halls:\n' + said.map((n) => `${OQ.hallById(n.hallId).name}: ${n.text}`).join('\n')].join('\n\n') : ['You are Chimera, the right hand of OQ Village. The halls were convened on a question and each spoke in turn. Write the summary.', 'Rules: use only what the halls said. One worker voiced every hall, so do not treat agreement as confirmation. Invent nothing. Plain text, no markdown.', 'Shape:\nAGREED: up to three lines.\nSPLIT: where two named halls disagree, and what would settle it.\nNOBODY KNOWS: the open facts.\nNEXT MOVE: one action and who does it.', 'The question: ' + conv.q, 'The halls:\n' + said.map((n) => `${OQ.hallById(n.hallId).name}: ${n.text}`).join('\n')].join('\n\n');
      const r = await callClaude({ hallId: 'chimera', mode: 'convene-summary', via: 'convene', prompt, tier: 'default', onText: (t) => { conv.synth = t; const n = $('conv-synth'); if (n) n.textContent = t; } });
      conv.synth = r.text || conv.synth; if (r.err) conv.err = (conv.err ? conv.err + ' ' : '') + 'Summary failed: ' + r.err;
      if (conv.synth) { const id = rid('collab'); await save('collabs', id, { v: 1, id, kind: audit ? 'audit' : swarm ? 'swarm' : 'convene', voices: conv.voices || null, q: conv.q, env: conv.env, auto: conv.auto, synth: conv.synth.slice(0, 4000), notes: conv.notes.map((n) => ({ hallId: n.hallId, text: (n.text || '').slice(0, swarm ? 3000 : 600), runId: n.runId || null, env: n.env == null ? null : n.env, auto: n.auto == null ? null : n.auto })), halls: said.length, at: nowISO() }); }
    } else if (!conv.err) conv.err = 'Fewer than two halls had anything to add, so there is nothing to summarize.';
    conv.running = false; if (current && current.kind === 'convene') render();
  }
  function vConvene(v) {
    const past = v.id ? S.collabs.get(v.id) : null, c = past ? { q: past.q, notes: past.notes || [], synth: past.synth, running: false, err: '', audit: past.kind === 'audit', swarm: past.kind === 'swarm', voices: past.voices, env: past.env, auto: past.auto } : conv;
    const out = [head('Convene the halls', 'One question. Every hall answers in turn through its own lens, each reading the halls before it. Then Chimera sums up.')];
    if (!past) out.push(el('div', { class: 'field' }, el('label', { for: 'conv-q', text: 'The question for the whole village' }), el('textarea', { id: 'conv-q', value: conv.q, disabled: conv.running, placeholder: 'What is the one thing I should finish this week?', oninput: (e) => { if (!conv.running) conv.q = e.target.value; } })),
      el('div', { class: 'btns' }, conv.running ? el('button', { class: 'px', text: 'Stop after this hall', onclick: () => { conv.stop = true; } }) : el('button', { class: 'px gold', text: 'Convene all ' + OQ.HALLS.length + ' halls', disabled: !S.sample, onclick: () => runConvene(false) }), conv.running ? null : el('button', { class: 'px', text: 'Swarm all ' + Object.values(OQ.ROSTER).reduce((a, r) => a + r.entries.length, 0) + ' voices', disabled: !S.sample, onclick: () => runConvene(false, true) }), conv.running ? null : el('button', { class: 'px', text: 'Have the village rate itself', disabled: !S.sample, onclick: () => runConvene(true) }), el('span', { class: 'note', text: S.sample ? `That is ${OQ.HALLS.length + 1} calls to Claude, one after another. Each gets a run record.` : 'Convening works on the saved page.' })));
    else out.push(el('div', { class: 'next' }, el('small', { text: 'The question, ' + short(past.at) }), past.q));
    if (c.err) out.push(el('div', { class: 'warnbox', text: c.err }));
    if (c.audit) { const sc = (v) => (v == null ? '\u2013' : v.toFixed(1)), live = c.running ? { env: mean(c.notes.map((n) => n.env).filter((x) => x != null)), auto: mean(c.notes.map((n) => n.auto).filter((x) => x != null)) } : c; out.push(el('h3', { text: 'How the village rates itself' }), el('div', { class: 'grid3' }, el('div', { class: 'card' }, el('h3', { text: 'Environment' }), el('div', { class: 'big', text: sc(live.env) + ' / 10' }), el('p', { class: 'note', text: 'Rooms, tools, and what a hall can reach.' })), el('div', { class: 'card' }, el('h3', { text: 'Runs without you' }), el('div', { class: 'big', text: sc(live.auto) + ' / 10' }), el('p', { class: 'note', text: 'Whether the village could function unsupervised.' }))), el('h3', { text: 'What is true, whatever the scores say' }), el('ul', null, villageFacts().map((f) => el('li', { text: f }))), el('p', { class: 'note', text: 'The scores are opinions from one worker speaking through each hall in turn. The list above is computed.' })); }
    if (c.synth || (c.running && c.notes.length === OQ.HALLS.length)) out.push(el('h3', { text: "Chimera's summary" }), el('div', { class: 'answer', id: 'conv-synth', text: c.synth || 'Thinking...' }), el('p', { class: 'note', text: 'One worker voiced every hall in sequence. Agreement between halls is not independent evidence.' }),
      !c.running ? el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Copy', onclick: (e) => copyText(c.synth, e.currentTarget) }), el('button', { class: 'px', text: 'File as a case', disabled: !canEdit('cases'), onclick: () => { Object.assign(askState, { q: c.q, out: c.synth.replace(/^NOBODY KNOWS:/m, 'CHEAPEST OBSERVATION:').replace(/^SPLIT:/m, 'STRONGEST CHALLENGE:'), hallId: 'chimera', runId: 'convene' }); fileAsCase(); } })) : null);
    if (c.notes.length) out.push(el('h3', { text: `The halls (${c.notes.length} of ${OQ.HALLS.length})` + (c.swarm ? ` \u00b7 ${c.voices || 0} voices` : '') }), el('div', { class: 'rows' }, c.notes.map((n) => el('div', { class: 'row' }, tag(n.err ? 'warn' : /^nothing from here/i.test(n.text || '') ? '' : 'inferred', ((OQ.hallById(n.hallId) || {}).name || n.hallId) + (n.env != null || n.auto != null ? ' \u00b7 ' + (n.env == null ? '?' : n.env) + ' / ' + (n.auto == null ? '?' : n.auto) : '')), el('span', { class: 't', id: 'conv-' + n.hallId, style: 'white-space:pre-wrap', text: n.err || n.text || '...' })))));
    const olds = [...S.collabs.values()].filter((x) => !past || x.id !== past.id).slice(0, 5);
    if (olds.length) out.push(el('h3', { text: 'Earlier rounds' }), el('div', { class: 'rows' }, olds.map((x) => el('button', { class: 'row', onclick: () => open({ kind: 'convene', id: x.id }) }, tag('', short(x.at)), el('span', { class: 't', text: x.q })))));
    if (past) out.push(el('div', { class: 'btns' }, back('New round', { kind: 'convene' })));
    return out;
  }

  // ---- atlas: the whole road, zoomed out, click any hall ---------------------
  function vAtlas() {
    const maxW = Math.max(300, Math.min(1560, dim.clientWidth - (dim.clientWidth < 560 ? 28 : 72))), a = G.atlas(maxW), live = liveRuns();
    const wrap = el('div', { class: 'atlaswrap', style: `width:${maxW}px;height:${a.height}px` });
    a.canvas.className = 'atlascv'; wrap.append(a.canvas);
    const go = (id) => open({ kind: 'hall', id, from: { kind: 'atlas' } });
    a.canvas.addEventListener('click', (e) => { const r = a.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const h = a.hits.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h); if (h) go(h.id); });
    for (const t of a.hits) {
      const h = OQ.hallById(t.id), k = G.counts.get(t.id) || { open: 0 };
      wrap.append(el('button', { class: 'atlaslab', style: `left:${Math.round(t.cx)}px;top:${Math.max(0, Math.round(t.top) - 24)}px`, onclick: () => go(t.id) }, h.name, live.has(t.id) ? el('i', { class: 'pip live', text: 'live' }) : null, ['DECIDE', 'WAITING', 'CHECK'].map((s) => (k[s] ? el('i', { class: 'pip ' + s, title: OQ.STATUS[s].word, text: String(k[s]) }) : null))));
    }
    return [head('The whole road', 'Zoomed out, in daylight. Click a hall to open it. Green is decide now, orange is waiting on you, yellow is a next check.'), wrap,
      el('div', { class: 'btns' }, el('button', { class: 'px', text: 'List of halls', onclick: () => open({ kind: 'map' }) }), el('button', { class: 'px', text: "Today's paper", onclick: () => open({ kind: 'paper' }) }))];
  }

  // ---- the village paper: printed from the store, nothing invented -----------
  function paperFacts() {
    const list = sorted(cases()), sc = score(), claims = list.flatMap((c) => c.claims || []), by = {};
    for (const k of claims) by[k.status] = (by[k.status] || 0) + 1;
    const today = new Date().toDateString(), runs = [...S.runs.values()], runsToday = runs.filter((r) => new Date(r.startedAt).toDateString() === today);
    return { list, sc, by, nClaims: claims.length, runs, runsToday, asks: [...S.asks.values()].slice(0, 4), drafts: [...S.drafts.values()],
      decide: list.filter((c) => c.status === 'DECIDE'), wait: list.filter((c) => c.status === 'WAITING'), check: list.filter((c) => c.status === 'CHECK'), doneN: list.filter((c) => c.status === 'DONE').length };
  }
  let editing = false;
  async function writeEditorial() {
    if (editing) return; editing = true; render();
    const f = paperFacts();
    const facts = { date: new Date().toDateString(), cashCleared: f.sc.cashCleared || 0, asksSent: f.sc.asksSent || 0, asksGoal: f.sc.asksGoal || 10, warmContacts: f.sc.contacts || 0, target: f.sc.targetDate ? f.sc.targetAmount + ' by ' + f.sc.targetDate : 'not set', claimsByStatus: f.by, callsToClaudeToday: f.runsToday.length, unsentDrafts: f.drafts.length,
      cases: f.list.map((c) => ({ title: c.title, status: c.status, next: c.next, needs: c.needs || undefined, placeholderData: c.source === 'fixture' || undefined })) };
    const prompt = 'You are the editor of a small village newspaper. The village is one person\'s private decision desk. Write today\'s editorial from the facts below and nothing else.\nRules: use only these facts. Invent no events, people, quotes or numbers. Fixture or placeholder cases are not news; say so if you mention them. Dry, plain, a little wry. No flattery. Plain text, no markdown.\nShape: the first line is a headline in capitals of at most eight words. Then 110 to 140 words in two short paragraphs. End with one line that starts "The paper\'s advice:" and names one action.\n\nFacts (JSON): ' + JSON.stringify(facts);
    const r = await callClaude({ hallId: 'square', mode: 'editorial', via: 'paper', prompt, tier: 'default' });
    editing = false;
    if (!r.err && r.text) await save('meta', 'paper', { v: 1, editorial: r.text.slice(0, 4000), runId: r.runId, at: nowISO() }); else { paperErr = r.err || 'Nothing came back.'; }
    if (current && current.kind === 'paper') render();
  }
  let paperErr = '';
  function vPaper() {
    const f = paperFacts(), sc = f.sc, d = new Date(), ed = S.meta.get('paper'), gold = f.by.observed || 0, fix = f.by.fixture || 0;
    const link = (c) => el('button', { class: 'plink', onclick: () => open({ kind: 'case', id: c.workId, from: { kind: 'paper' } }), text: c.title });
    const real = (l) => l.find((c) => c.source !== 'fixture'), lead = real(f.decide) || real(f.wait) || real(f.check) || f.decide[0] || f.wait[0] || f.check[0];
    const art = (h, ...body) => el('article', null, el('h4', { text: h }), ...body);
    const P = (t) => el('p', { text: t });
    const cols = [];
    if (lead) cols.push(el('article', { class: 'lead' }, el('h3', { text: (lead.status === 'DECIDE' ? 'Decision due: ' : lead.status === 'WAITING' ? 'Held up: ' : 'Under check: ') + lead.title }), P(lead.next || 'No next move is written.'), lead.needs ? P('What unblocks it: ' + lead.needs) : null, lead.challenge ? P('The raven says: ' + lead.challenge) : null, el('p', null, link(lead), lead.source === 'fixture' ? ' (placeholder data)' : '')));
    cols.push(art(`Cash stands at $${Number(sc.cashCleared || 0).toLocaleString()}`, P(`${sc.asksSent || 0} of ${sc.asksGoal || 10} warm asks have gone out. ${sc.contacts || 0} warm contacts are on file. ${f.drafts.length} draft${f.drafts.length === 1 ? ' sits' : 's sit'} unsent on the Council board.`), P(sc.targetDate ? `The target is ${sc.targetAmount || 'an unnamed amount'} by ${sc.targetDate}.` : 'No target date or amount has been set.')));
    cols.push(art('From the mines', P(`${f.nClaims} claims lie under the road. ${gold ? gold + ' are gold, seen at the source.' : 'None is gold: nothing has been seen at the source.'} ${f.by.reported || 0} are copper (reported), ${f.by.inferred || 0} silver (inferred), ${f.by.unknown || 0} bare rock, ${f.by.contradicted || 0} red.`), fix ? P(`${fix} more are painted plaster: placeholders from the first build, waiting for real inputs.`) : null));
    if (f.wait.length) cols.push(art(`Waiting on the owner (${f.wait.length})`, el('ul', null, f.wait.map((c) => el('li', null, link(c), c.needs ? ' \u2014 ' + c.needs : '')))));
    if (f.decide.length > 1 || (f.decide.length && lead !== f.decide[0])) cols.push(art('Also for decision', el('ul', null, f.decide.filter((c) => c !== lead).map((c) => el('li', null, link(c), ' \u2014 ' + (c.next || ''))))));
    if (f.check.length) cols.push(art(`Next checks (${f.check.length})`, el('ul', null, f.check.filter((c) => c !== lead).map((c) => el('li', null, link(c), ' \u2014 ' + (c.next || ''))))));
    cols.push(art('The ledger', P(f.runs.length >= 60 ? 'The ledger shows the last 60 calls to Claude; there are at least that many. Each has a start and an end in the Vault.' : f.runs.length ? `${f.runsToday.length} call${f.runsToday.length === 1 ? '' : 's'} to Claude today, ${f.runs.length} on record. Each has a start and an end in the Vault.` : 'No calls to Claude are on record. No hall has done any work.'), f.asks.length ? el('ul', null, f.asks.map((a) => el('li', null, el('button', { class: 'plink', text: a.q, onclick: () => open({ kind: 'answer', id: a.runId, from: { kind: 'paper' } }) }), ' (' + ((OQ.hallById(a.hallId) || {}).name || a.hallId) + ')'))) : null));
    { const lc = [...S.collabs.values()][0]; if (lc) cols.push(art(lc.kind === 'audit' ? `The village rates itself: ${lc.auto == null ? '?' : lc.auto.toFixed(1)} of 10 for running alone` : 'The halls convened', P(lc.kind === 'audit' ? `${lc.halls} halls scored their environment ${lc.env == null ? '?' : lc.env.toFixed(1)} of 10.` : `${lc.halls} halls spoke on: ${lc.q}`), el('p', { class: 'edtext', text: String(lc.synth || '').slice(0, 700) }), el('p', null, el('button', { class: 'plink', text: 'Read every hall', onclick: () => open({ kind: 'convene', id: lc.id }) })), el('p', { class: 'fine', text: 'One worker voiced every hall. Agreement is not confirmation.' }))); }
    { const rp = S.meta.get('report'), work = cases().flatMap((c) => (c.log || []).filter((g) => g.by === 'village').map((g) => [g.at, c, g])).sort((a, b) => String(b[0]).localeCompare(String(a[0]))).slice(0, 4), asks = [...S.inbox.values()].filter((i) => i.state === 'open').length; if (work.length || rp) cols.push(art(`The village worked by itself${asks ? '; ' + asks + ' question' + (asks === 1 ? '' : 's') + ' for the owner' : ''}`, rp && rp.text ? el('p', { class: 'edtext', text: rp.text.slice(0, 600) }) : null, work.length ? el('ul', null, work.map(([at, c, g]) => el('li', null, link(c), ' \u2014 ' + ((OQ.hallById(g.hallId) || {}).name || 'village') + ', ' + short(at) + ': ' + g.text.slice(0, 140)))) : null, el('p', null, el('button', { class: 'plink', text: 'Open the inbox', onclick: () => open({ kind: 'inbox' }) }), ' \u00b7 ', el('button', { class: 'plink', text: 'Control room', onclick: () => open({ kind: 'auto' }) })), el('p', { class: 'fine', text: 'Work by the village is reasoning, not observation.' }))); }
    cols.push(art('Nabu', P(`${sc.nabuReuse || 0} people have reused it without the founder there. ${sc.nabuUrl ? 'Live at ' + sc.nabuUrl + '.' : 'The live address has not been given to the village.'}`)));
    cols.push(art('Weather', P(G.night > 0.6 ? 'Night over the road. Lamps lit, fireflies out.' : G.night > 0.15 ? 'Low sun over the mountains.' : 'Fair and clear over the mountains.')));
    cols.push(el('article', { class: 'editorial' }, el('h4', { text: 'Editorial' }), ed && ed.editorial ? [el('p', { class: 'edtext', text: ed.editorial }), el('p', { class: 'fine', text: `Opinion, written by Claude on ${short(ed.at)} from the facts printed here (${ed.runId}). Not an observation.` })] : P('No editorial has been commissioned.'), paperErr ? el('p', { class: 'fine', text: paperErr }) : null,
      el('button', { class: 'pbtn', disabled: editing || !canEdit('meta'), text: editing ? 'The editor is writing...' : ed && ed.editorial ? 'Commission a new editorial' : "Commission today's editorial", onclick: () => { paperErr = ''; writeEditorial(); } })));
    return [el('div', { class: 'paper' }, el('button', { class: 'x', 'aria-label': 'Close', onclick: close, text: '\u00d7' }),
      el('div', { class: 'mast' }, el('h2', { id: 'board-title', text: 'The OQ Crier' }), el('div', { class: 'dateline' }, el('span', { text: d.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) }), el('span', { text: 'One road, ' + OQ.HALLS.length + ' halls' }), el('span', { text: (S.db && !usingBundled() ? 'Printed from the store at ' : 'Printed from the bundled snapshot at ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }))),
      el('div', { class: 'cols' }, cols),
      el('p', { class: 'fine', text: 'Build ' + OQ.BUILD.n + ' of the village, ' + OQ.BUILD.at + '. ' }), el('p', { class: 'fine', text: 'Every line above the editorial is computed from the cases, scoreboards and run ledger as they stand. Nothing is reported that did not happen.' }))];
  }

  // what the autonomy layer (auto.js) builds on
  G.liveCheck = () => { const m = new Map([...liveRuns()].map(([h, id]) => [h, id.slice(-5)])); if (m.size !== G.liveHalls.size || [...m.keys()].some((k) => !G.liveHalls.has(k))) { G.liveHalls = m; refreshBoard(); } };
  setInterval(G.liveCheck, 15000);
  OQ.ui = { userRunning: () => askState.running || conv.running || talk.running || editing, S, save, saveCase, callClaude, cases, caseById, sorted, score, lensOf, canEdit, el, tag, head, back, caseRow, open, close, render: () => render(), refresh: () => refreshBoard(), section, nowISO, short, rid, copyText, storeNote, isBusy: () => busy, current: () => current };
  OQ.views = OQ.views || {}; OQ.dataHooks = OQ.dataHooks || [];

  OQ.views.handoff = function() {
    const out=[head('Handoff & backup','Manual collaboration · not live sync'),
      el('p',{text:'Export contains private cases, conversations, drafts and learner data. Review it before attaching it to either assistant. Never commit backups to a public repository.'}),
      el('button',{class:'px gold',text:'Download private backup',onclick:()=>OQ.portable.download(OQ.portable.snapshot(S))}),
      el('p',{text:'Ask either assistant to propose changes with case IDs and evidence labels. Review and apply them on the case board. No assistant can mark work complete or send messages here.'})];
    if(S.conn==='local') out.push(el('h3',{text:'Restore your own backup'}),
      el('input',{id:'backup-file',type:'file',accept:'.json,application/json'}),
      el('button',{class:'px',text:'Replace local state from backup',onclick:async()=>{
        const f=$('backup-file').files[0]; if(!f)return;
        try {
          if(f.size>4*1024*1024)throw Error('Backup exceeds 4 MB');
          const data=OQ.portable.validate(JSON.parse(await f.text()));
          // Only restore trusted backups: this is not an AI patch importer.
          if(!confirm('Replace all browser-local village data? Export a backup first. Restore only a backup you trust.'))return;
          OQ.portable.persist(data); location.reload();
        } catch(e){toast('Restore failed: '+e.message);}
      }}));
    return out;
  };
  $('b-handoff').onclick=()=>open({kind:'handoff'});
  function adoptShared(data) {
    if (!data.snapshot)return;
    for(const k of OQ.portable.keys){S[k].clear();for(const [id,v] of data.snapshot.collections[k]){const item=k==='cases'?tidyCase(v,id):v;if(item)S[k].set(id,item);}}
    S.conn='shared';setStore('ok','shared · revision '+data.revision);onData();
  }
  OQ.views.shared=function(){
    const sh=OQ.shared, data=sh.data, out=[head('Shared workspace','Authenticated · revisioned · proposals require approval')];
    if(!sh.connected){
      out.push(el('p',{text:'The public village is a demo. Sign in with your workspace token to use shared state. Local state will not be uploaded automatically.'}),
        el('label',{for:'shared-token',text:'Workspace token'}),el('input',{id:'shared-token',type:'password',autocomplete:'off'}),
        el('button',{class:'px gold',text:'Connect',onclick:async()=>{const t=$('shared-token').value;try{if(S.db)throw Error('Open the standalone site to connect');const d=await sh.login(t);adoptShared(d);render();}catch(e){toast(e.message);}}}));
      return out;
    }
    out.push(el('p',{text:(sh.role==='owner'?'Owner':'Scoped assistant')+' · revision '+data.revision}),
      el('div',{class:'btns'},el('button',{class:'px',text:'Refresh shared state',onclick:async()=>{try{adoptShared(await sh.refresh());render();}catch(e){toast(e.message);}}}),el('button',{class:'px',text:'Disconnect',onclick:()=>location.reload()})));
    if(sh.role==='owner')out.push(el('h3',{text:'Import a reviewed backup to shared state'}),
      el('input',{id:'shared-backup',type:'file',accept:'.json,application/json'}),
      el('button',{class:'px',text:'Replace shared snapshot',onclick:async()=>{try{const f=$('shared-backup').files[0];if(!f)return;if(f.size>4*1024*1024)throw Error('Backup exceeds 4 MB');const snapshot=OQ.portable.validate(JSON.parse(await f.text()));if(!confirm('Replace the shared snapshot? Download a backup first. Tasks and audit records are retained.'))return;await sh.save(snapshot);adoptShared(sh.data);render();}catch(e){toast(e.message);}}}));
    if(sh.role==='owner')out.push(el('h3',{text:'Assign a task'}),el('label',{for:'task-assignee',text:'Assignee'}),el('select',{id:'task-assignee'},['chatgpt','claude','openai-api','anthropic-api'].map(x=>el('option',{value:x,text:x}))),
      el('textarea',{id:'task-prompt',placeholder:'Task, context you approve sharing, acceptance criteria',rows:6}),
      el('label',{for:'task-date',text:'Optional scheduled start (local time)'}),el('input',{id:'task-date',type:'datetime-local'}),
      el('button',{class:'px gold',text:'Approve and queue task',onclick:async()=>{try{let d=$('task-date').value;await sh.act('create',{id:crypto.randomUUID(),assignee:$('task-assignee').value,prompt:$('task-prompt').value.trim(),not_before:d?Date.parse(d)/1000:0});adoptShared(sh.data);render();}catch(e){toast(e.message);}}}),
      el('p',{class:'note',text:'Manual agents receive only the prompt you supply. API tasks remain queued unless model calls are explicitly enabled on the server. Acceptance does not apply edits.'}));
    out.push(el('h3',{text:'Tasks'}));
    for(const t of Object.values(data.tasks||{}).reverse()){
      const action=(name,label,body={})=>el('button',{class:'chip',text:label,onclick:async()=>{try{await sh.act(name,{id:t.id,...body});adoptShared(sh.data);render();}catch(e){toast(e.message);}}});
      const buttons=[];
      if(sh.role==='owner'){
        if(t.status==='review')buttons.push(action('review','Accept proposal',{accept:true}),action('review','Reject',{accept:false}));
        if(['queued','running','review','failed'].includes(t.status))buttons.push(action('cancel','Cancel'));
      }else if(t.status==='queued'||(t.status==='running'&&t.lease_until<Date.now()/1000))buttons.push(action('claim','Claim task'));
      else if(t.status==='running'){
        buttons.push(el('textarea',{id:'result-'+t.id,placeholder:'Proposed answer; cite evidence and uncertainty',rows:4}),el('button',{class:'chip',text:'Submit proposal',onclick:async()=>{try{await sh.act('submit',{id:t.id,lease_id:t.lease_id,result:$('result-'+t.id).value});render();}catch(e){toast(e.message);}}}));
      }
      out.push(el('div',{class:'warnbox'},tag('',t.status), ' '+t.assignee,el('p',{text:t.prompt}),t.result?el('div',{class:'answer',text:t.result}):null,el('div',{class:'btns'},buttons)));
    }
    if(sh.role==='owner')out.push(el('button',{class:'px',text:'View audit ledger',onclick:async()=>{try{const events=await sh.request('events');const n=$('shared-events');n.textContent=JSON.stringify(events,null,2);}catch(e){toast(e.message);}}}),el('pre',{id:'shared-events',style:'white-space:pre-wrap;overflow-wrap:anywhere'}));
    return out;
  };
  $('b-shared').onclick=()=>open({kind:'shared'});

  // ---- wiring ----------------------------------------------------------------
  G.onUse = (it) => {
    if (it.kind === 'hall') {
      if (OQ.hallById(it.id)?.exhibit && OQ.block.active) open({ kind: 'nobel' });
      else if (!G.enter(it.id)) open({ kind: 'hall', id: it.id });
    }
    else if (it.kind === 'exit') G.exit();
    else if (it.kind === 'talk') openTalk(it.id, it.who);
    else if (it.kind === 'use') { const v = it.view; if (v.kind === 'ask') openAsk(v); else open(v); }
    else if (it.kind === 'mine' || it.kind === 'board') {
      if (OQ.hallById(it.id)?.exhibit) open({ kind: 'nobel' });
      else open({ kind: 'hall', id: it.id });
    }
    else if (it.kind === 'case') open({ kind: 'case', id: it.id });
    else if (it.kind === 'claim') open({ kind: 'claim', id: it.id, i: it.i });
    else if (it.kind === 'challenge') open({ kind: 'challenge', id: it.id });
    else if (it.kind === 'receipt') open({ kind: 'receipt', id: it.id });
    else open({ kind: it.kind });
  };
  OQ.go = (view) => open(view);
  const coarse = matchMedia('(pointer: coarse)').matches;
  G.onNear = (it) => { const p = $('prompt'); if (!it || G.paused) { p.classList.remove('on'); return; } p.replaceChildren(el('kbd', { text: coarse ? 'Use' : 'E' }), it.label); if (!coarse && (it.kind === 'hall' || it.kind === 'talk') && !OQ.hallById(it.id)?.exhibit) p.append(el('span', { class: 'note', text: '   T to talk' })); p.classList.add('on'); };
  $('b-conv').onclick = () => open({ kind: 'convene' });
  $('b-play').onclick = () => { OQ.music.toggle(); syncPlay(); }; $('b-inst').onclick = () => { OQ.music.cycle(); syncPlay(); };
  const say2 = (t) => { const p = $('prompt'); p.textContent = t; p.classList.add('on'); clearTimeout(say2.t); say2.t = setTimeout(() => { if (!G.near()) p.classList.remove('on'); }, 1800); };
  $('b-fit').onclick = () => { const f = G.cycleFit(); say2('Outfit: ' + f.name); };
  $('b-hat').onclick = () => { const f = G.cycleHat(); say2('Hat: ' + f.name); };
  $('b-war').onclick = () => { const on = G.setWar(!G.war); $('b-war').classList.toggle('gold', on); say2(on ? 'Warrior mode. F slams the ground.' : 'Warrior mode off.'); }; $('b-brief').onclick = () => open({ kind: 'brief' }); $('b-map').onclick = () => open({ kind: 'atlas' }); $('b-paper').onclick = () => open({ kind: 'paper' }); $('b-talk').onclick = () => openTalk();
  $('p-cash').onclick = $('p-asks').onclick = $('p-nabu').onclick = () => open({ kind: 'score' });
  let blocksBusy = false;
  async function toggleBlocks() {
    if (blocksBusy) return; const b = $('b-blocks');
    if (OQ.block.active) { OQ.block.leave(); b.textContent = 'Blocks'; return; }
    blocksBusy = true; b.textContent = 'Building...'; if (G.inside) G.exit();
    try { await OQ.block.enter(); b.textContent = 'Pixels'; $('help') && $('help').remove(); } catch (e) { b.textContent = 'Blocks'; const p = $('prompt'); p.textContent = 'The block world could not start: ' + ((e && e.message) || 'no 3D here'); p.classList.add('on'); setTimeout(() => p.classList.remove('on'), 5000); }
    blocksBusy = false;
  }
  $('b-blocks').onclick = toggleBlocks;
  const SKY = ['clock', 'day', 'dusk', 'night'];
  const skyLabel = () => { $('b-sky').textContent = 'Sky: ' + (G.timeMode === 'clock' ? 'your clock' : G.timeMode); };
  $('b-sky').onclick = () => { G.timeMode = SKY[(SKY.indexOf(G.timeMode) + 1) % SKY.length]; skyLabel(); };
  $('b-menu').onclick = () => { const on = document.body.classList.toggle('menu-open'); $('b-menu').setAttribute('aria-expanded', String(on)); };
  $('more').addEventListener('click', (e) => { if (e.target.closest('button')) document.body.classList.remove('menu-open'); });
  $('help-x').onclick = () => { $('help').remove(); try { localStorage.setItem('oq-help', '1'); } catch (_) {} };
  try { if (localStorage.getItem('oq-help')) $('help').remove(); } catch (_) {}
  for (const b of document.querySelectorAll('#pad button[data-k]')) {
    const k = b.dataset.k, on = (e) => { e.preventDefault(); G.press(k, 1); }, off = () => G.press(k, 0);
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  $('pad-use').onclick = () => G.use();
  addEventListener('keydown', (e) => { if (current || (e.target.matches && e.target.matches('input,textarea,select')) || OQ.music.on) return; if (e.key === 'x' || e.key === 'X') { toggleBlocks(); return; } if (e.key === 'o' || e.key === 'O') { open({ kind: 'auto' }); e.preventDefault(); return; } if (e.key === 'u' || e.key === 'U') { open({ kind: 'inbox' }); e.preventDefault(); return; } if (e.key === '/') { openAsk({}); e.preventDefault(); } else if (e.key === 't' || e.key === 'T') { openTalk(); e.preventDefault(); } else if (e.key === 'p' || e.key === 'P') { OQ.music.toggle(); syncPlay(); } else if (e.key === 'i' || e.key === 'I') { OQ.music.cycle(); syncPlay(); } else if (e.key === 'c' || e.key === 'C') { $('b-fit').click(); } else if (e.key === 'h' || e.key === 'H') { $('b-hat').click(); } else if (e.key === 'k' || e.key === 'K') { $('b-war').click(); } else if (e.key === 'v' || e.key === 'V') { open({ kind: 'convene' }); e.preventDefault(); } else if (e.key === 'n' || e.key === 'N') { open({ kind: 'paper' }); e.preventDefault(); } else if (e.key === 'm' || e.key === 'M') { open({ kind: 'atlas' }); e.preventDefault(); } else if (e.key === 'b' || e.key === 'B') { open({ kind: 'brief' }); e.preventDefault(); } });

  async function start(hot) {
    try { const r = await fetch('seed/cases.json'); if (r.ok) S.bundled = await r.json(); } catch (_) { S.bundled = []; }
    G.init($('view'));
    sig = signature(); G.setVillage(OQ.makeWorld(cases()), false);
    if (hot && hot.g) G.restore(hot.g);
    if (hot && hot.ask) Object.assign(askState, { q: hot.ask.q || '', mode: hot.ask.mode || 'answer', hallId: hot.ask.hallId || 'chimera' });
    skyLabel(); syncPlay(); onData();
    try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => ({ g: G.state(), ask: { q: askState.q, mode: askState.mode, hallId: askState.hallId } })); } catch (_) {}
    connect();
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})();
