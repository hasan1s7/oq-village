// OQ Village autopilot: the village works its own cases.
//
// What it does, by itself, while this page is open:
//   - a hall's keeper takes each open case one honest step further, by reasoning alone
//   - the Courtyard then attacks that step and logs the counterexample
//   - when the next step needs something only the owner has, it writes ONE precise question to the inbox
//   - when a message would get the deciding fact, it drafts it (DRAFT, NOT SENT)
//   - Chimera writes a report of what was done and what is needed
//   - then it stops. It does not spin: a case is worked again only after the owner adds something.
//
// What it never does: mark a case done (that needs a receipt you typed), overwrite your next move
// (it proposes one), send anything, or call a guess an observation. Every step is one real call
// with a run record, inside a budget you set.
(function () {
  const OQ = window.OQ, G = OQ.game, U = OQ.ui, S = U.S, el = U.el, tag = U.tag, $ = (id) => document.getElementById(id);
  const A = (OQ.auto = { on: false, state: 'off', budget: 20, used: [], job: null, note: '', feed: [], gapMs: 7000 });
  const TAB = 'tab-' + Math.random().toString(36).slice(2, 8), ts = (v) => (v ? Date.parse(v) || 0 : 0);
  let timer = 0, stepping = false, fails = 0; const cool = new Map();

  const inboxOpen = () => [...S.inbox.values()].filter((i) => i.state === 'open').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const hasAsk = (workId) => [...S.inbox.values()].some((i) => i.workId === workId && i.state === 'open');
  const real = (c) => c.source !== 'fixture';
  const cooling = (c) => (cool.get(c.workId) || 0) > Date.now();
  const needsWork = (c) => c.status !== 'DONE' && !cooling(c) && !hasAsk(c.workId) && (!c.worked || ts(c.inputAt) > ts(c.worked));
  const needsReview = (c) => c.status !== 'DONE' && !cooling(c) && real(c) && c.worked && ts(c.reviewed) < ts(c.worked) && (c.log || []).some((g) => g.kind === 'advance');
  // Quiet rooms may retain history, but are never automated work destinations.
  const dispatchableCases = () => U.cases().filter((c) => !OQ.hallOfCase(c).quiet);
  const lastWork = () => Math.max(0, ...dispatchableCases().map((c) => Math.max(ts(c.worked), ts(c.reviewed))));
  function queue() {
    const list = U.sorted(dispatchableCases()), q = [];
    for (const c of list) if (needsWork(c) && !real(c)) q.push({ type: 'ask', c });
    for (const c of list) if (needsWork(c) && real(c)) q.push({ type: 'advance', c });
    for (const c of list) if (needsReview(c)) q.push({ type: 'review', c });
    const rep = S.meta.get('report'); if (!q.length && lastWork() > ts(rep && rep.at)) q.push({ type: 'report' });
    return q;
  }
  const spent = () => { const cut = Date.now() - 3600000; A.used = A.used.filter((t) => t > cut); return A.used.length; };
  async function lease() { if (!S.db) return true; try { const ref = S.db.doc('meta/lease'); if (!ref.acquire) return true; const r = await ref.acquire({ holder: TAB, ttlMs: 90000 }); return !!r.acquired; } catch (e) { return true; } }

  // ---- prompts ---------------------------------------------------------------
  const RULES = 'Rules that hold whatever your temper: you have observed nothing and can reach nothing outside this village, so every new claim you make is "inferred". Claims marked fixture are placeholders, never evidence. Invent no facts, people, numbers or quotes about the owner\'s real life. You cannot send, post, pay or book; you may draft. Plain text, no markdown.';
  function who(h) { const ke = OQ.keeperEntry(h.id), ros = OQ.rosterOf(h.id).filter((x) => x.kind === 'lens'); return [`You are ${OQ.keeperName(h)}, who keeps ${h.name} in OQ Village, one person's private decision desk. You are a fictional villager voiced by Claude.`, ke ? `Your personality, as registered: ${ke.how}${ke.push ? ' Your known weakness: you ' + ke.push + '.' : ''}` : '', `Your trade: ${U.lensOf(h).text}`, ros.length ? 'Lenses kept in your hall: ' + ros.map((x) => x.n + (x.role ? ' (' + x.role + ')' : '')).join('; ') + '. Use one if it bites and name it as a lens. A lens named after a person is a method: never speak as that person.' : ''].filter(Boolean).join('\n'); }
  const caseJson = (c) => JSON.stringify({ title: c.title, status: c.status, phase: c.phase, next: c.next, needs: c.needs || undefined, claims: (c.claims || []).map((k) => `[${k.status}] ${k.text}`), challenge: c.challenge, verify: c.verify, receipt: c.receipt ? c.receipt.locator : null, recentLog: (c.log || []).slice(-4).map((g) => `${g.by === 'you' ? 'owner' : g.kind}: ${g.text}`) });
  const boards = () => { const sc = U.score(); return `Scoreboards: cash cleared $${sc.cashCleared || 0}; warm asks sent ${sc.asksSent || 0} of ${sc.asksGoal || 10}; warm contacts ${sc.contacts || 0}; Nabu reuse ${sc.nabuReuse || 0}.`; };
  const SHAPE = 'Answer in exactly this shape:\nNOTE: two sentences on what you worked out in this pass.\nPHASE: one of collect, challenge, verify, recommend\nCLAIM: [inferred] one new claim that follows from the stored claims, or none\nCHALLENGE: the strongest alternative reading in one line, or same\nASK OWNER: one precise question the owner can answer in a sentence or by pasting one thing, or nothing\nREASON: how that answer would change the decision\nDRAFT: a short message the owner could send themselves to get the deciding fact, or none\nSTATUS: WAITING if you are blocked on the owner, DECIDE if a decision is ready to make, CHECK otherwise\nNEXT: the next move in one line, and who makes it';

  // ---- jobs ------------------------------------------------------------------
  const logged = (c, entry) => (c.log || []).concat([entry]).slice(-14);
  const clean = (t) => { t = (t || '').trim(); return /^(none|nothing|same|n\/a|-)\.?$/i.test(t) ? '' : t; };
  async function addAsk(c, h, ask, why, runId) { const id = U.rid('ask'); await U.save('inbox', id, { v: 1, id, workId: c.workId, hallId: h.id, title: c.title, ask: ask.slice(0, 500), why: (why || '').slice(0, 400), runId: runId || null, state: 'open', createdAt: U.nowISO() }); }
  async function jobAsk(c) {
    // placeholder cases get no reasoning spent on them: the village asks for the real inputs and moves on
    const h = OQ.hallOfCase(c), at = U.nowISO();
    await addAsk(c, h, c.needs ? 'To work this case for real, the village needs: ' + c.needs : 'This case holds placeholder data. Is it a real case? If so, what is the first true fact about it?', 'Everything in this case is still placeholder data, so no hall can reason about it honestly.', null);
    await U.saveCase(c, { worked: at, log: logged(c, { at, by: 'village', hallId: h.id, kind: 'ask', text: 'Placeholder data. Asked the owner for the real inputs and stopped.' }) });
    return { hallId: h.id, text: 'Asked for real inputs' };
  }
  async function jobAdvance(c) {
    const h = OQ.hallOfCase(c);
    const prompt = [who(h), RULES, 'You are working this case by yourself. The owner is away and nobody will answer you during this pass. Take the case as far as reasoning alone can take it, then say exactly what you need. Do not repeat a question the log shows the owner already answered. If the owner has just answered something, use it.', boards(), 'The case (JSON): ' + caseJson(c), SHAPE].join('\n\n');
    const r = await U.callClaude({ hallId: h.id, workId: c.workId, mode: 'advance', via: 'auto', prompt, tier: 'default' });
    if (r.err || !r.text) throw new Error(r.err || 'No answer came back.');
    const t = r.text, sec = (k) => clean(U.section(t, k)), at = U.nowISO(), cur = U.caseById(c.workId) || c;
    const note = sec('NOTE') || t.slice(0, 300), phase = (sec('PHASE').toLowerCase().match(/collect|challenge|verify|recommend/) || [])[0], status = (sec('STATUS').toUpperCase().match(/WAITING|DECIDE|CHECK/) || [])[0];
    const claimText = sec('CLAIM').replace(/^\[\w+\]\s*/, ''), ask = sec('ASK OWNER'), draft = sec('DRAFT'), chal = sec('CHALLENGE'), next = sec('NEXT');
    // the owner may have closed the case while the hall was thinking: then only the log is touched
    const closed = cur.status === 'DONE' || !!cur.receipt;
    const patch = { worked: at, log: logged(cur, { at, by: 'village', hallId: h.id, kind: 'advance', runId: r.runId, text: note.slice(0, 600) }) };
    if (!closed) {
      patch.undo = { runId: r.runId, status: cur.status, phase: cur.phase, challenge: cur.challenge || '', proposedNext: cur.proposedNext || '' };
      if (phase) patch.phase = phase; if (status) patch.status = status; if (chal) patch.challenge = chal.slice(0, 400); if (next) patch.proposedNext = next.slice(0, 300);
      if (claimText && (cur.claims || []).length < 30 && !(cur.claims || []).some((k) => k.text === claimText)) patch.claims = (cur.claims || []).concat([{ text: claimText.slice(0, 300), status: 'inferred', src: 'village, ' + r.runId, at }]);
    }
    await U.saveCase(cur, patch);
    if (closed) return { hallId: h.id, text: 'The owner closed this case meanwhile. Logged the note and changed nothing else.' };
    if (ask) await addAsk(cur, h, ask, sec('REASON'), r.runId);
    if (draft) { const id = U.rid('draft'); await U.save('drafts', id, { v: 1, id, title: 'For: ' + cur.title, body: draft.slice(0, 4000), state: 'DRAFT, NOT SENT', note: 'Drafted by ' + OQ.keeperName(h) + ' on autopilot. Check every word before you send it yourself.', workId: cur.workId, runId: r.runId, at }); }
    return { hallId: h.id, text: note };
  }
  async function jobReview(c) {
    const h = OQ.hallById('square'), last = (c.log || []).filter((g) => g.kind === 'advance').slice(-1)[0];
    const prompt = [who(h), RULES, 'A hall has just worked this case by itself. Your job is courtyard review of that step. Be warm and hard to impress. Do not agree to be agreeable.', 'The case (JSON): ' + caseJson(c), 'The step under review: ' + (last ? last.text : 'none'), 'Answer in exactly this shape:\nCLAIM: the step\'s strongest claim, restated fairly in one line.\nCOUNTEREXAMPLE: the concrete situation in which it is wrong.\nIMPACT: what the owner loses if it is wrong.\nSMALLEST REPAIR: the least work that would settle it.'].join('\n\n');
    const r = await U.callClaude({ hallId: h.id, workId: c.workId, mode: 'review', via: 'auto', prompt, tier: 'default' });
    if (r.err || !r.text) throw new Error(r.err || 'No answer came back.');
    const at = U.nowISO(), cur = U.caseById(c.workId) || c, ce = clean(U.section(r.text, 'COUNTEREXAMPLE')), rep = clean(U.section(r.text, 'SMALLEST REPAIR'));
    await U.saveCase(cur, { reviewed: at, log: logged(cur, { at, by: 'village', hallId: h.id, kind: 'review', runId: r.runId, text: ((ce ? 'Counterexample: ' + ce + ' ' : '') + (rep ? 'Smallest repair: ' + rep : '') || r.text).slice(0, 600) }), verify: rep && !cur.receipt ? rep.slice(0, 400) : cur.verify });
    return { hallId: h.id, text: ce || 'Reviewed' };
  }
  async function jobReport() {
    const h = OQ.hallById('chimera'), since = ts((S.meta.get('report') || {}).at), entries = dispatchableCases().flatMap((c) => (c.log || []).filter((g) => g.by === 'village' && ts(g.at) > since).map((g) => `${c.title} / ${(OQ.hallById(g.hallId) || {}).name || g.hallId} / ${g.kind}: ${g.text}`));
    const prompt = [who(h), RULES, 'The village has just finished a round of work on its own. Write the report for the owner, who has been away. Use only the entries and questions below.', boards(), 'What the halls logged:\n' + (entries.slice(-24).join('\n') || 'nothing'), 'Questions now waiting for the owner:\n' + (inboxOpen().filter((i) => !OQ.hallById(i.hallId)?.quiet).map((i) => `- ${i.title}: ${i.ask}`).join('\n') || 'none'), 'Answer in exactly this shape:\nWORKED ON: up to four lines of reasoning, never a claim of verified completion.\nNEEDS YOU: the questions that matter most, most urgent first, up to four.\nSTOPPED BECAUSE: one line on why the village is now idle.\nFIRST MOVE: the single thing the owner should do first.'].join('\n\n');
    const r = await U.callClaude({ hallId: h.id, mode: 'report', via: 'auto', prompt, tier: 'default' });
    if (r.err || !r.text) throw new Error(r.err || 'No answer came back.');
    await U.save('meta', 'report', { v: 1, text: r.text.slice(0, 4000), runId: r.runId, at: U.nowISO(), by: 'autopilot', asks: inboxOpen().length });
    return { hallId: h.id, text: 'Report written' };
  }

  // ---- the loop --------------------------------------------------------------
  function paint() {
    const b = $('b-auto'); if (b) { b.textContent = 'Autopilot: ' + (A.on ? A.state : 'off'); b.classList.toggle('gold', A.on); }
    const n = inboxOpen().length, v = $('v-inbox'); if (v) { v.textContent = String(n); $('p-inbox').style.display = n || A.on ? '' : 'none'; }
    const cur = U.current(); if (cur && (cur.kind === 'auto' || cur.kind === 'inbox')) U.refresh();
  }
  function plan(ms) { clearTimeout(timer); if (A.on) timer = setTimeout(tick, ms); }
  async function tick() {
    if (!A.on || stepping) return;
    if (document.hidden) { A.state = 'paused: tab hidden'; paint(); return plan(15000); }
    if (S.db && !S.ready.cases) { A.state = 'waiting for the store'; paint(); return plan(3000); }
    if (!S.sample && queue().some((j) => j.type !== 'ask')) { A.state = 'cannot reach Claude here'; paint(); return plan(20000); }
    if (U.isBusy() || U.userRunning()) { A.state = 'waiting: you have a call running'; paint(); return plan(2500); }
    if (fails >= 3) { A.state = 'paused: calls are failing (' + A.note + '). Trying again in 5 minutes'; fails = 2; paint(); return plan(300000); }
    const q = queue();
    if (!q.length) { A.state = inboxOpen().length ? 'idle: waiting on you (' + inboxOpen().length + ')' : 'idle: nothing left to work'; A.job = null; paint(); return plan(20000); }
    const job = q[0];
    if (job.type !== 'ask' && spent() >= A.budget) { A.state = 'resting: ' + A.budget + ' calls this hour'; paint(); return plan(60000); }
    await step(job); plan(A.gapMs);
  }
  async function step(job) {
    if (stepping) return; stepping = true;
    try {
      if (!(await lease())) { A.state = 'another window is running the village'; paint(); return; }
      const h = job.type === 'report' ? OQ.hallById('chimera') : job.type === 'review' ? OQ.hallById('square') : OQ.hallOfCase(job.c);
      A.job = { type: job.type, hallId: h.id, title: job.c ? job.c.title : 'Report' }; A.state = (job.type === 'ask' ? 'asking' : job.type === 'report' ? 'reporting' : job.type === 'review' ? 'reviewing' : 'working') + ' at ' + h.name; paint();
      G.courier && G.courier(h.id);
      if (job.type !== 'ask') A.used.push(Date.now());
      const res = await (job.type === 'ask' ? jobAsk(job.c) : job.type === 'advance' ? jobAdvance(job.c) : job.type === 'review' ? jobReview(job.c) : jobReport());
      A.feed.unshift({ at: U.nowISO(), type: job.type, hallId: res.hallId, title: A.job.title, text: res.text }); A.feed.length = Math.min(A.feed.length, 30); A.note = ''; fails = 0;
    } catch (e) {
      A.note = String((e && e.message) || e); A.feed.unshift({ at: U.nowISO(), type: 'error', hallId: A.job && A.job.hallId, title: A.job && A.job.title, text: A.note });
      // A failed job changes nothing in the store. The case cools off for ten minutes so one bad case cannot hold the
      // village in a loop, and three failures in a row pause the whole autopilot.
      fails++; if (job.c) cool.set(job.c.workId, Date.now() + 600000); A.feed.length = Math.min(A.feed.length, 30);
      if (/rate limit/i.test(A.note)) { while (A.used.length < A.budget) A.used.push(Date.now()); }
      if (/not allowed/i.test(A.note)) { A.setOn(false); }
    } finally { stepping = false; A.job = null; if (A.on) A.state = 'between jobs'; paint(); }
  }
  A.setOn = function (v) { if(v && !S.sample) { A.on=false; A.state='no live AI provider'; A.note='Use manual handoff'; paint(); U.open({kind:'auto'}); return; } A.on = !!v; try { localStorage.setItem('oq-auto', A.on ? '1' : ''); } catch (_) {} clearTimeout(timer); A.state = A.on ? 'starting' : 'off'; paint(); if (A.on) plan(600); };
  A.stepOnce = async function () { if(!S.sample)return false; const q = queue(); if (!q.length || stepping) return false; await step(q[0]); return true; };
  A.queue = queue; A.inboxOpen = inboxOpen;

  // the owner answers a question: it becomes a claim in their name, and the case is workable again
  A.answer = async function (id, text, seen) {
    const it = S.inbox.get(id), c = it && U.caseById(it.workId), at = U.nowISO(); if (!it || !text.trim()) return;
    await U.save('inbox', id, Object.assign({}, it, { state: 'answered', answer: text.trim().slice(0, 2000), seen: !!seen, answeredAt: at }));
    if (c) cool.delete(c.workId);
    if (c) await U.saveCase(c, { inputAt: at, status: c.status === 'WAITING' ? 'CHECK' : c.status, source: c.source === 'fixture' ? 'mixed' : c.source, claims: (c.claims || []).concat([{ text: (it.ask.length > 140 ? it.ask.slice(0, 140) + '...' : it.ask) + ' Answer: ' + text.trim().slice(0, 400), status: seen ? 'observed' : 'reported', src: 'you', at }]), log: logged(c, { at, by: 'you', hallId: it.hallId, kind: 'answer', text: text.trim().slice(0, 400) }) });
    if (A.on) plan(800);
  };
  A.dismiss = async function (id) { const it = S.inbox.get(id); if (it) await U.save('inbox', id, Object.assign({}, it, { state: 'dismissed', answeredAt: U.nowISO() })); };
  A.undo = async function (workId) { const c = U.caseById(workId); if (!c || !c.undo) return; const u = c.undo, mine = 'village, ' + u.runId; await U.saveCase(c, { status: c.status === 'DONE' ? c.status : u.status, phase: c.status === 'DONE' ? c.phase : u.phase, challenge: u.challenge, claims: (c.claims || []).filter((k) => k.src !== mine), proposedNext: u.proposedNext || '', undo: null, log: logged(c, { at: U.nowISO(), by: 'you', hallId: OQ.hallOfCase(c).id, kind: 'undo', text: 'Undid the village\'s last change to this case.' }) }); };

  // ---- boards ----------------------------------------------------------------
  OQ.views.inbox = function () {
    const open = inboxOpen(), done = [...S.inbox.values()].filter((i) => i.state === 'answered').sort((a, b) => String(b.answeredAt).localeCompare(String(a.answeredAt))).slice(0, 6), ok = U.canEdit('inbox');
    const out = [U.head('What the village needs from you', open.length ? open.length + ' question' + (open.length === 1 ? '' : 's') + '. Each one is the single thing a hall could not get past by itself.' : 'Nothing is waiting on you.')];
    for (const it of open) { const c = U.caseById(it.workId), h = OQ.hallById(it.hallId) || {};
      out.push(el('h3', null, (h.name || 'Village') + ' \u00b7 ', el('button', { class: 'chip', text: it.title || 'case', onclick: () => c && U.open({ kind: 'case', id: c.workId, from: { kind: 'inbox' } }) })), el('div', { class: 'next' }, el('small', { text: 'Question' }), it.ask), it.why ? el('p', { class: 'note', text: 'Why it matters: ' + it.why }) : null,
        el('div', { class: 'field' }, el('label', { for: 'ans-' + it.id, text: 'Your answer' }), el('textarea', { id: 'ans-' + it.id, placeholder: 'One sentence, or paste the thing.' })),
        el('div', { class: 'btns' }, el('button', { class: 'px gold', disabled: !ok, text: 'I saw this myself', onclick: () => A.answer(it.id, $('ans-' + it.id).value, true) }), el('button', { class: 'px', disabled: !ok, text: 'Someone told me', onclick: () => A.answer(it.id, $('ans-' + it.id).value, false) }), el('button', { class: 'px', disabled: !ok, text: 'Not a real question', onclick: () => A.dismiss(it.id) }))); }
    if (open.length) out.push(el('p', { class: 'note', text: '"I saw this myself" files your answer as observed. "Someone told me" files it as reported. Either way the hall can work the case again.' }));
    if (done.length) out.push(el('h3', { text: 'Recently answered' }), el('div', { class: 'rows' }, done.map((i) => el('div', { class: 'row' }, tag(i.seen ? 'observed' : 'reported', i.seen ? 'observed' : 'reported'), el('span', { class: 't' }, i.ask, el('small', { text: i.answer }))))));
    out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Control room', onclick: () => U.open({ kind: 'auto' }) })), U.storeNote());
    return out;
  };
  OQ.views.auto = function () {
    const q = queue(), rep = S.meta.get('report'), stw = S.meta.get('steward'), n = spent(), autoRuns = [...S.runs.values()].filter((r) => r.via === 'auto').length + (S.runs.size >= 60 ? ' of the last 60' : '');
    const out = [U.head('Control room', [A.on ? tag('live', 'autopilot on') : tag('', 'autopilot off'), ' ' + A.state + (A.note ? ' \u00b7 last problem: ' + A.note : '')])];
    out.push(el('p', { text: 'On autopilot the halls work the open cases by themselves: one honest step each, a courtyard review of that step, one precise question to you where they are stuck, and a report. Then the village stops until you answer something.' }));
    out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: A.on ? 'Stop the autopilot' : 'Start the autopilot', onclick: () => { A.setOn(!A.on); U.render(); } }), el('button', { class: 'px', text: 'Run one step now', disabled: !S.sample || !q.length || stepping, onclick: async () => { await A.stepOnce(); U.render(); } }), el('button', { class: 'px', text: 'Inbox (' + inboxOpen().length + ')', onclick: () => U.open({ kind: 'inbox' }) })));
    out.push(el('div', { class: 'inline', style: 'margin-top:12px' }, el('label', { class: 'lab', for: 'auto-budget', text: 'Most calls to Claude per hour' }), el('select', { id: 'auto-budget', onchange: (e) => { A.budget = Number(e.target.value); try { localStorage.setItem('oq-auto-budget', String(A.budget)); } catch (_) {} } }, [6, 12, 20, 40].map((v) => el('option', Object.assign({ value: String(v), text: String(v) }, v === A.budget ? { selected: '' } : {})))), el('span', { class: 'note', text: n + ' used in the last hour. Autopilot calls on record: ' + autoRuns + '.' })));
    out.push(el('h3', { text: 'Next up (' + q.length + ')' }), q.length ? el('div', { class: 'rows' }, q.slice(0, 8).map((j) => el('div', { class: 'row' }, tag(j.type === 'advance' ? 'DECIDE' : j.type === 'review' ? 'CHECK' : j.type === 'report' ? 'DONE' : 'WAITING', { advance: 'work', review: 'review', report: 'report', ask: 'ask you' }[j.type]), el('span', { class: 't', text: j.c ? j.c.title : "Chimera's report" })))) : el('p', { class: 'sub', text: inboxOpen().length ? 'Nothing. Every open case is waiting on an answer from you.' : 'Nothing. No case can be taken further by reasoning alone.' }));
    if (A.feed.length) out.push(el('h3', { text: 'This session' }), el('div', { class: 'rows' }, A.feed.slice(0, 10).map((f) => el('div', { class: 'row' }, tag(f.type === 'error' ? 'warn' : 'inferred', ((OQ.hallById(f.hallId) || {}).name || 'village') + ' \u00b7 ' + f.type), el('span', { class: 't' }, f.title || '', el('small', { text: f.text }))))));
    if (rep && rep.text) out.push(el('h3', { text: "Chimera's last report" }), el('div', { class: 'answer', text: rep.text }), el('p', { class: 'note', text: 'Written ' + U.short(rep.at) + ' by ' + (rep.by || 'the village') + ' (' + rep.runId + '). One worker through one lens: reasoning, not observation.' }));
    out.push(el('h3', { text: 'When this page is closed' }), el('p', { text: stw ? 'The scheduled steward last worked the village ' + U.short(stw.at) + (stw.did ? ': ' + stw.did : '.') : 'No scheduled steward has reported in. The autopilot above runs only while this page is open.' }), stw && stw.runId ? el('p', { class: 'note', text: 'Steward run ' + stw.runId + '. It works from the store, in the cloud, on its own schedule.' }) : null);
    const undoable = U.cases().filter((c) => c.undo); if (undoable.length) out.push(el('h3', { text: 'Undo' }), el('div', { class: 'rows' }, undoable.slice(0, 6).map((c) => el('div', { class: 'row' }, el('span', { class: 't', text: c.title }), el('button', { class: 'chip', text: "undo the village's last change", onclick: async () => { await A.undo(c.workId); U.render(); } })))));
    out.push(el('p', { class: 'note', text: 'Limits that do not move: the village cannot mark a case done, cannot send anything, cannot observe anything, and proposes your next move without replacing it.' }));
    return out;
  };

  // ---- wiring ----------------------------------------------------------------
  OQ.dataHooks.push(() => { paint(); if (A.on && !stepping && queue().length && /^idle/.test(A.state)) plan(800); });
  $('b-auto').onclick = () => { if (!A.on && !S.sample && S.db) { U.open({ kind: 'auto' }); return; } A.setOn(!A.on); };
  $('p-inbox').onclick = () => U.open({ kind: 'inbox' });
  addEventListener('visibilitychange', () => { if (!document.hidden && A.on) plan(500); });
  try { const b = Number(localStorage.getItem('oq-auto-budget')); if (b) A.budget = b; /* Always require a fresh owner click to start autopilot. */ } catch (_) {}
  paint();
})();
