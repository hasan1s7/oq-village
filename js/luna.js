// Luna: one learner's whole Lithuanian experience, inside the village.
//
// Five panes. Read (the lens over real text), Graph (what she knows, and what that is based on),
// Drill (her weakest case endings, in her own field), Plan (what twenty minutes should contain),
// Log (every piece of evidence, and whether she had help).
//
// The rule the whole tab is built on: a guess about her is never shown as a fact about her.
// Every node carries how it is known, and the graph shows the two apart.
(function () {
  // Her field vocabulary joins the offline analyser's lexicon: a word she actually reads should
  // outrank a lemma invented from an ending alone.
  try { if (window.LTMorph && window.LTMorph.learn && window.OQ && window.OQ.LUNA) window.LTMorph.learn(window.OQ.LUNA.pack().words || []); } catch (e) {}
  const OQ = window.OQ, U = OQ.ui, S = U.S, el = U.el, tag = U.tag, L = OQ.LUNA, LR = OQ.LUNA_LEARNER, $ = (id) => document.getElementById(id);
  const HALF_LIFE = 9 * 24 * 3600 * 1000; // what is not revisited drifts back toward the assumption

  // ---- texts in her field, written for practice, not copied from anywhere -----
  const TEXTS = [
    { id: 'kvietimas', title: 'Kvietimas teikti parai\u0161kas', en: 'A call for applications', kind: 'Ministry notice',
      body: 'Lietuvos Respublikos u\u017esienio reikal\u0173 ministerija skelbia kvietim\u0105 teikti parai\u0161kas. Projekt\u0173 tikslas \u2013 stiprinti Lietuvos ir Ukrainos savivaldybi\u0173 partneryst\u0119. Parai\u0161kas gali teikti savivaldyb\u0117s ir nevyriausybin\u0117s organizacijos. Vienam projektui skiriama iki \u0161imto t\u016bkstan\u010di\u0173 eur\u0173. Parai\u0161kos priimamos iki kovo trisde\u0161imt pirmos dienos. Daugiau informacijos rasite ministerijos svetain\u0117je.' },
    { id: 'gresme', title: 'Informacin\u0117 gr\u0117sm\u0117', en: 'The information threat', kind: 'Threat assessment',
      body: '\u017dvalgybos tarnybos vertina, kad informacin\u0117 gr\u0117sm\u0117 did\u0117ja. Pernai buvo u\u017efiksuota daugiau poveikio operacij\u0173 negu u\u017epernai. Dezinformacija da\u017eniausiai platinama socialiniuose tinkluose. Tyr\u0117jai analizuoja \u0161altini\u0173 patikimum\u0105 ir naratyv\u0173 sklaid\u0105. Be patikim\u0173 duomen\u0173 sunku \u012fvertinti tikr\u0105j\u012f povei\u0137\u012f.'.replace('\u0137', 'k') },
    { id: 'metodas', title: 'Tyrimo metodas', en: 'The method section', kind: 'Research methods',
      body: 'Tyrimo imtis buvo nedidel\u0117, tod\u0117l i\u0161vados yra preliminarios. Duomenys buvo renkami tris m\u0117nesius. Naudojom\u0117s vie\u0161ai prieinamais \u0161altiniais. Rezultatai rodo silpn\u0105 koreliacij\u0105 tarp dviej\u0173 rodikli\u0173. Prie\u0161 darant i\u0161vadas reikia daugiau duomen\u0173.' },
  ];

  // ---- drills: her weak spots, in sentences from her field --------------------
  const DRILLS = [
    ['gen-negation', 'Nema\u010diau ___ .', 'I did not see the report.', ['ataskait\u0105', 'ataskaitos', 'ataskaitai', 'ataskaita'], 1, 'Negation turns a direct object into the genitive. Ukrainian does the same, so trust that instinct here.'],
    ['f-conf-o-a', 'Ma\u010diau ___ .', 'I saw the report.', ['ataskaitos', 'ataskait\u0105', 'ataskaitai', 'ataskaita'], 1, 'A plain direct object takes the accusative: -\u0105. The pair -os and -\u0105 is the one that slips most under time pressure.'],
    ['gen-prep', 'Negalime dirbti be ___ .', 'We cannot work without data.', ['duomenys', 'duomenis', 'duomen\u0173', 'duomenims'], 2, 'be always takes the genitive. Duomenys exists only in the plural, so the genitive is duomen\u0173.'],
    ['gen-verb', 'Laukiu ___ .', 'I am waiting for an answer.', ['atsakymas', 'atsakym\u0105', 'atsakymo', 'atsakymui'], 2, 'Laukti demands the genitive. The meaning feels like a direct object, which is exactly why the accusative is tempting.'],
    ['dat-reikia', '___ reikia daugiau laiko.', 'I need more time.', ['A\u0161', 'Man', 'Mane', 'Manimi'], 1, 'With reikia the person goes in the dative and the thing needed in the genitive. Ukrainian builds it the same way.'],
    ['ins-prep-su', 'Kalb\u0117jau su ___ .', 'I spoke with the manager.', ['vadov\u0117', 'vadov\u0119', 'vadove', 'vadov\u0117s'], 2, 'su takes the instrumental. For a 2nd-declension feminine noun in -\u0117 the instrumental singular is -e.'],
    ['ins-predicate', 'Ji dirba ___ .', 'She works as an analyst.', ['analitik\u0117', 'analitik\u0119', 'analitike', 'analitik\u0117s'], 2, 'A role or profession after dirbti goes in the instrumental, just as in Ukrainian.'],
    ['case-loc', 'Dirbu ___ .', 'I work in Vilnius.', ['\u012f Vilni\u0173', 'Vilniuje', 'prie Vilniaus', 'Vilniaus'], 1, 'The locative carries in by itself. No preposition. This is the slip Ukrainian pulls hardest toward, because Ukrainian needs one.'],
    ['numeral-case', 'Radau de\u0161imt ___ .', 'I found ten sources.', ['\u0161altiniai', '\u0161altinius', '\u0161altini\u0173', '\u0161altiniams'], 2, 'Ten and above take the genitive plural, and so does everything from eleven to nineteen.'],
    ['numeral-case', 'Radau penkis ___ .', 'I found five sources.', ['\u0161altiniai', '\u0161altinius', '\u0161altini\u0173', '\u0161altiniui'], 1, 'Two to nine agree with the noun instead of governing it, so here the accusative plural follows penkis.'],
    ['ins-verb', 'Naudojuosi vie\u0161ais ___ .', 'I use public sources.', ['\u0161altiniai', '\u0161altinius', '\u0161altiniais', '\u0161altini\u0173'], 2, 'Naudotis is reflexive and takes the instrumental. Two things at once, which is why it breaks.'],
    ['prep-per', 'Atsakysiu per ___ .', 'I will answer within a week.', ['savait\u0117', 'savait\u0119', 'savait\u0117s', 'savaite'], 1, 'per takes the accusative. Do not let Ukrainian \u0447\u0435\u0440\u0435\u0437 choose the ending for you.'],
    ['acc-time', 'Dirbau vis\u0105 ___ .', 'I worked all day.', ['diena', 'dien\u0105', 'dienos', 'dienai'], 1, 'Duration goes in the accusative, and the adjective agrees with it.'],
    ['f-3decl', 'Tai svarbu m\u016bs\u0173 ___ .', 'That matters to our country.', ['\u0161alis', '\u0161alies', '\u0161aliai', '\u0161al\u012f'], 2, '\u0160alis looks masculine and is feminine, 3rd declension. The dative singular is -iai.'],
    ['dat-verb', 'Pad\u0117jau ___ .', 'I helped a colleague.', ['kolega', 'koleg\u0105', 'kolegai', 'kolegos'], 2, 'Pad\u0117ti takes the dative, not the accusative.'],
    ['gen-partitive', 'Duok ___ .', 'Give me some water.', ['vanduo', 'vanden\u012f', 'vandens', 'vandeniu'], 2, 'Some of something is the partitive genitive. The accusative would mean all of it.'],
    ['v-reflexive', 'Noriu ___ lietuvi\u0173 kalbos.', 'I want to learn Lithuanian.', ['mokyti', 'mokytis', 'mokausi', 'pasimokyti'], 1, 'After noriu comes the infinitive, and the reflexive -si stays on the end of it.'],
    ['f-adj-agree', 'Tai ___ klausimas.', 'That is an important question.', ['svarbi', 'svarbus', 'svarb\u0173', 'svarbaus'], 1, 'The adjective agrees with klausimas: masculine, nominative, singular.'],
    ['prep-po', 'Po ___ para\u0161ysiu santrauk\u0105.', 'After the meeting I will write a summary.', ['susitikimas', 'susitikim\u0105', 'susitikimo', 'susitikimui'], 2, 'po meaning after takes the genitive. po meaning one each takes the accusative, which is a different pattern to learn separately.'],
    ['v-gov', 'Klausiu ___ .', 'I am asking a colleague.', ['kolega', 'koleg\u0105', 'kolegos', 'kolegai'], 2, 'Klausti takes the genitive of the person asked. The verb picks the case, not the meaning.'],
    ['f-conf-u-ais', 'Pad\u0117jau ___ .', 'I helped the colleagues.', ['kolegos', 'kolegas', 'koleg\u0173', 'kolegoms'], 3, 'Dative plural is -ams or -oms. The genitive plural -\u0173 is the one that crowds it out.'],
    ['v-aspect', 'Vakar ___ vis\u0105 ataskait\u0105.', 'Yesterday I read the whole report.', ['skai\u010diau', 'perskai\u010diau', 'skaitau', 'skaitydavau'], 1, 'The prefix per- carries it through to the end. Do not map Ukrainian aspect pairs one to one: Lithuanian prefixes change the meaning as well.'],
    ['p-passive', 'Projektas yra ___ .', 'The project is funded.', ['finansuoti', 'finansavo', 'finansuojamas', 'finansavimas'], 2, 'A passive participle, agreeing with projektas. Official Lithuanian runs on these.'],
    ['case-acc', 'Ra\u0161au ___ .', 'I am writing a report.', ['ataskaita', 'ataskait\u0105', 'ataskaitos', 'ataskaitai'], 1, 'A plain direct object: accusative.'],
  ].map((d, i) => ({ id: 'd' + i, node: d[0], lt: d[1], en: d[2], opts: d[3], right: d[4], why: d[5] }));

  // ---- her state --------------------------------------------------------------
  const blank = () => ({ v: 1, nodes: {}, log: [], updatedAt: U.nowISO() });
  const state = () => Object.assign(blank(), S.luna && S.luna.get('state'));
  function nodeState(id) {
    const n = L.node(id), st = state().nodes[id];
    if (!n) return null;
    if (!st || !st.seen) return { strength: n.prior, status: 'assumed', seen: 0, right: 0, helped: 0 };
    // what was shown unaided counts; what was shown with the gloss open counts for less, and decays faster
    const age = Date.now() - Date.parse(st.at || 0), decay = Math.pow(0.5, age / HALF_LIFE);
    const strength = Math.max(0, Math.min(1, n.prior + (st.strength - n.prior) * decay));
    return { strength, status: st.status || 'assumed', seen: st.seen || 0, right: st.right || 0, helped: st.helped || 0, at: st.at };
  }
  const pct = (v) => Math.round(v * 100) + '%';
  async function record(nodeId, ok, helped, what) {
    const s = state(), cur = s.nodes[nodeId] || { strength: (L.node(nodeId) || { prior: 0.4 }).prior, seen: 0, right: 0, helped: 0 };
    const step = helped ? 0.07 : 0.18, next = ok ? Math.min(1, cur.strength + step) : Math.max(0, cur.strength - (helped ? 0.1 : 0.22));
    s.nodes[nodeId] = { strength: Math.round(next * 1000) / 1000, seen: cur.seen + 1, right: cur.right + (ok ? 1 : 0), helped: cur.helped + (helped ? 1 : 0), status: helped ? 'helped' : ok ? 'observed' : 'missed', at: U.nowISO() };
    s.log = (s.log || []).concat([{ at: U.nowISO(), node: nodeId, ok, helped, what: String(what || '').slice(0, 160) }]).slice(-60);
    s.updatedAt = U.nowISO();
    await U.save('luna', 'state', s);
  }

  // what to work on: weak, due, and unblocking the most
  function queue(n) {
    const rows = L.nodes.filter((x) => x.band === 'B1' || (x.band === 'A2' && nodeState(x.id).strength < 0.6)).map((x) => {
      const st = nodeState(x.id);
      const need = 1 - st.strength, reach = 1 + x.downstream * 0.08, mine = x.caseWork && LR.weakest === 'case' ? 1.35 : 1, pull = x.interfere ? 1.2 : 1;
      return { node: x, st, score: need * reach * mine * pull };
    });
    rows.sort((a, b) => b.score - a.score);
    return n ? rows.slice(0, n) : rows;
  }
  const drillsFor = (id) => DRILLS.filter((d) => d.node === id);

  // ---- the lens ----------------------------------------------------------------
  // LTMorph is the offline analyser. Where it has nothing, the lens says so rather than guessing.
  function analyse(word, prev) {
    const w = word.toLowerCase();
    const M = window.LTMorph;
    let out = M && typeof M.analyse === 'function' ? (M.analyse(w, { prev: prev }) || []) : [];
    const pack = L.pack(), hit = pack.words.find(([lemma]) => lemma.toLowerCase() === w);
    if (hit && !out.some((a) => a.lemma === hit[0])) out = [{ lemma: hit[0], gloss: hit[1], confidence: 1, why: 'listed in her field pack', pos: 'n' }].concat(out);
    for (const a of out) if (!a.gloss) { const m = pack.words.find(([lemma]) => lemma.toLowerCase() === String(a.lemma || '').toLowerCase()); if (m) { a.gloss = m[1]; a.band = m[2]; a.node = m[3]; } }
    return out;
  }
  const CASE_NODE = { nom: 'case-nom', gen: 'case-gen-poss', dat: 'case-dat', acc: 'case-acc', ins: 'case-ins', loc: 'case-loc', voc: 'case-voc' };
  const CASE_NAME = { nom: 'nominative', gen: 'genitive', dat: 'dative', acc: 'accusative', ins: 'instrumental', loc: 'locative', voc: 'vocative' };

  // ---- panes --------------------------------------------------------------------
  let pane = 'read', textId = TEXTS[0].id, ownText = '', picked = null, ask = null, drill = null, graphSel = null;

  function header() {
    const q = queue(1)[0], st = state();
    return [U.head('Luna \u00b7 ' + LR.name, [tag('inferred', LR.level + ', shaky'), ' ', tag('', LR.l1Name + ' first language'), ' ', tag('warn', 'weakest: case endings'), el('span', { text: '  ' + LR.domainName })]),
      el('div', { class: 'chips', style: 'margin:10px 0 4px' }, [['read', 'Read'], ['graph', 'Graph'], ['drill', 'Drill'], ['plan', 'Plan'], ['log', 'Log (' + (st.log || []).length + ')']].map(([k, lab]) => el('button', { class: 'chip', 'aria-pressed': String(pane === k), text: lab, onclick: () => { pane = k; U.render(); } }))),
      q ? el('p', { class: 'note', text: 'Next weakest: ' + q.node.label + '.' }) : null];
  }

  function vRead() {
    const t = ownText ? { id: 'own', title: 'Your own text', en: '', kind: 'pasted', body: ownText } : TEXTS.find((x) => x.id === textId) || TEXTS[0];
    const out = [el('div', { class: 'chips' }, TEXTS.map((x) => el('button', { class: 'chip', 'aria-pressed': String(!ownText && x.id === t.id), text: x.title, onclick: () => { ownText = ''; textId = x.id; picked = null; U.render(); } })).concat([el('button', { class: 'chip', 'aria-pressed': String(!!ownText), text: 'Paste your own', onclick: () => { ownText = ownText || ' '; picked = null; U.render(); } })]))];
    if (ownText) out.push(el('div', { class: 'field' }, el('label', { for: 'luna-own', text: 'Lithuanian text from your own reading' }), el('textarea', { id: 'luna-own', value: ownText.trim(), placeholder: 'Paste anything in Lithuanian.', onchange: (e) => { ownText = e.target.value || ' '; picked = null; U.render(); } })));
    else out.push(el('p', { class: 'note', text: t.kind + '. ' + t.en + '. Written for practice here, not taken from a real document.' }));
    const words = t.body.split(/(\s+)/);
    const bareAt = (i) => (words[i] || '').replace(/[^\u0100-\u017fa-zA-Z\u0105\u010d\u0119\u0117\u012f\u0161\u0173\u016b\u017e]/g, '');
    const prevOf = (i) => { for (let k = i - 1; k >= 0 && k > i - 4; k--) { const b = bareAt(k); if (b) return b; } return ''; };
    out.push(el('div', { class: 'ltext' }, words.map((w, i) => {
      if (/^\s+$/.test(w)) return document.createTextNode(w);
      const bare = w.replace(/[^\u0100-\u017fa-zA-Z\u0105\u010d\u0119\u0117\u012f\u0161\u0173\u016b\u017e]/g, '');
      if (!bare) return document.createTextNode(w);
      const a = analyse(bare, prevOf(i))[0], node = a && (a.node || (a.case && CASE_NODE[a.case]));
      const st = node ? nodeState(node) : null;
      const cls = 'lw' + (st ? (st.strength < 0.45 ? ' weak' : st.strength < 0.7 ? ' mid' : '') : ' unk') + (picked === i ? ' on' : '');
      return el('button', { class: cls, text: w, onclick: () => { picked = picked === i ? null : i; ask = null; U.render(); } });
    })));
    if (picked != null) {
      const w = words[picked], bare = bareAt(picked), list = analyse(bare, prevOf(picked));
      // Glossing works best as a question, not a reveal: a meta-analysis of 42 studies found
      // multiple-choice glosses beat plain translations, and hover-to-reveal ranked lowest.
      const real = list.find((a) => a.gloss && a.gloss.length > 1);
      if (real && (!ask || ask.w !== bare)) {
        const pack = L.pack(), pool = pack.words.filter(([, g]) => g !== real.gloss).sort(() => Math.random() - 0.5).slice(0, 2).map((x) => x[1]);
        ask = { w: bare, opts: [real.gloss].concat(pool).sort(() => Math.random() - 0.5), right: real.gloss, node: real.node || (real.case && CASE_NODE[real.case]), done: null };
      }
      if (ask && ask.w === bare && ask.done == null) {
        out.push(el('div', { class: 'answer' }, el('h3', { text: bare }), el('p', { text: 'Which one is it? Answering first is worth more than being told.' }),
          el('div', { class: 'chips' }, ask.opts.map((o) => el('button', { class: 'chip', text: o, onclick: async () => { ask.done = o; U.render(); if (ask.node) await record(ask.node, o === ask.right, false, bare + ' = ' + o); U.render(); } }))),
          el('div', { class: 'btns' }, el('button', { class: 'px', text: 'I do not know, just show me', onclick: async () => { ask.done = '?'; U.render(); if (ask.node) await record(ask.node, false, true, bare); U.render(); } }))));
        return out;
      }
      if (ask && ask.w === bare && ask.done !== '?') out.push(el('p', null, tag(ask.done === ask.right ? 'observed' : 'contradicted', ask.done === ask.right ? 'right, unaided' : 'not that one'), el('span', { text: '  ' + bare + ' = ' + ask.right })));
      const card = [el('h3', { text: bare })];
      if (!list.length) card.push(el('p', { class: 'sub', text: 'The offline analyser does not have this word. It is not guessing.' }));
      list.slice(0, 3).forEach((a, k) => {
        const node = a.node || (a.case && CASE_NODE[a.case]), n = node && L.node(node), st = node ? nodeState(node) : null;
        card.push(el('div', { class: 'glossrow' },
          el('div', null, el('b', { text: a.lemma || bare }), a.gloss ? el('span', { text: ' \u2014 ' + a.gloss }) : null, a.band ? el('span', { class: 'note', text: '  ' + a.band }) : null, k ? tag('', 'also possible') : null),
          el('div', { class: 'note', text: [a.pos, a.case ? CASE_NAME[a.case] : null, a.number, a.gender === 'f' ? 'feminine' : a.gender === 'm' ? 'masculine' : null, a.tense, a.person].filter(Boolean).join(' \u00b7 ') || '' }),
          a.why ? el('div', { class: 'note', text: 'Why that ending: ' + a.why }) : null,
          n ? el('div', null, tag(st.strength < 0.45 ? 'warn' : 'inferred', n.label + ' \u00b7 ' + pct(st.strength) + ' \u00b7 ' + L.STATUS[st.status].word), ' ', el('button', { class: 'chip', text: 'Drill this', onclick: () => { pane = 'drill'; drill = null; graphSel = node; U.render(); } })) : null,
          a.confidence != null && a.confidence < 0.8 ? el('div', { class: 'note', text: 'The analyser is not certain of this reading.' }) : null));
      });
      out.push(el('div', { class: 'answer' }, card));
      if (list.length) out.push(el('p', { class: 'note', text: 'Opening a gloss counts as help. The graph records that separately from what she gets unaided.' }));
    } else out.push(el('p', { class: 'note', text: 'Tap any word. Red means the grammar behind it is her weak ground; grey means the analyser has nothing for it.' }));
    return out;
  }

  function vGraph() {
    const W = 680, colX = { A1: 70, A2: 220, B1: 390, B2: 580 }, groups = {};
    for (const n of L.nodes) { (groups[n.band] = groups[n.band] || []).push(n); }
    const pos = {}; let H = 0;
    for (const band of ['A1', 'A2', 'B1', 'B2']) { const list = groups[band] || []; list.forEach((n, i) => { pos[n.id] = { x: colX[band], y: 54 + i * 25 }; }); H = Math.max(H, 54 + list.length * 25 + 16); }
    const cv = el('canvas', { width: String(W), height: String(H), class: 'lgraph' });
    const g = cv.getContext('2d');
    g.fillStyle = '#1a2b26'; g.fillRect(0, 0, W, H);
    for (const band of ['A1', 'A2', 'B1', 'B2']) { const x = colX[band]; g.fillStyle = band === 'B1' ? 'rgba(242,201,76,.09)' : 'rgba(255,255,255,.03)'; g.fillRect(x - 62, 24, 124, H - 32); g.fillStyle = band === 'B1' ? '#f2c94c' : '#a9bcb1'; g.font = '600 11px ui-monospace,monospace'; g.textAlign = 'center'; g.fillText(band + ' \u00b7 ' + OQ.LUNA_BANDS[band].label, x, 16); }
    for (const e of L.edges) { const a = pos[e.a], b = pos[e.b]; if (!a || !b || e.kind === 'interferes') continue; g.strokeStyle = e.kind === 'contrasts' ? 'rgba(224,72,63,.35)' : 'rgba(169,188,177,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(a.x + 58, a.y); g.bezierCurveTo(a.x + 90, a.y, b.x - 90, b.y, b.x - 58, b.y); g.stroke(); }
    const hit = [];
    for (const n of L.nodes) {
      const p = pos[n.id], st = nodeState(n.id), w = 116, h = 19, x = p.x - w / 2, y = p.y - h / 2;
      g.fillStyle = '#16241f'; g.fillRect(x, y, w, h);
      g.fillStyle = st.status === 'assumed' ? 'rgba(159,196,232,.30)' : st.status === 'observed' ? 'rgba(246,210,74,.55)' : st.status === 'helped' ? 'rgba(208,118,58,.5)' : 'rgba(224,72,63,.5)';
      g.fillRect(x, y, Math.max(2, w * st.strength), h);
      g.strokeStyle = graphSel === n.id ? '#f2c94c' : n.interfere ? 'rgba(224,72,63,.6)' : 'rgba(169,188,177,.3)'; g.lineWidth = graphSel === n.id ? 2 : 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      g.fillStyle = '#e8e3d5'; g.font = '10px ui-monospace,monospace'; g.textAlign = 'left';
      let lab = n.label; while (g.measureText(lab).width > w - 10 && lab.length > 4) lab = lab.slice(0, -2);
      g.fillText(lab + (lab === n.label ? '' : '\u2026'), x + 5, y + 13);
      hit.push({ id: n.id, x, y, w, h });
    }
    cv.addEventListener('click', (ev) => { const r = cv.getBoundingClientRect(), sx = (ev.clientX - r.left) * (W / r.width), sy = (ev.clientY - r.top) * (H / r.height); const f = hit.find((t) => sx >= t.x && sx <= t.x + t.w && sy >= t.y && sy <= t.y + t.h); graphSel = f ? f.id : null; U.render(); });
    const out = [el('div', { class: 'gwrap' }, cv),
      el('p', { class: 'note', text: 'Columns are CEFR bands. The bar inside each box is how strong she is assumed or observed to be. A red outline marks where Ukrainian pulls the wrong way; a red line joins a confusable pair. Lines run from what must come first to what it unlocks.' }),
      el('div', { class: 'chips', style: 'margin:8px 0' }, Object.entries(L.STATUS).map(([k, v]) => el('span', { class: 'chip', style: 'cursor:default' }, el('i', { style: 'display:inline-block;width:9px;height:9px;background:' + v.col + ';margin-right:6px' }), v.word)))];
    const n = graphSel && L.node(graphSel);
    if (n) {
      const st = nodeState(n.id);
      out.push(el('h3', { text: n.label }), el('p', null, tag('', n.band), ' ', tag(st.status === 'observed' ? 'observed' : st.status === 'missed' ? 'contradicted' : st.status === 'helped' ? 'reported' : 'inferred', L.STATUS[st.status].word), el('span', { text: '  ' + pct(st.strength) + (st.seen ? '  from ' + st.seen + ' answer' + (st.seen === 1 ? '' : 's') + ', ' + st.helped + ' with help' : '') })),
        el('p', { class: 'note', text: L.STATUS[st.status].note }));
      if (n.lt) out.push(el('div', { class: 'next' }, el('small', { text: 'Example' }), n.lt + (n.en ? '  \u2014  ' + n.en : '')));
      if (n.why) out.push(el('p', null, el('b', { text: n.uk === '-' ? 'Ukrainian pulls the wrong way: ' : n.uk === '+' ? 'Ukrainian helps here: ' : 'Note: ' }), n.why));
      if (n.needs.length) out.push(el('p', { class: 'note', text: 'Rests on: ' + n.needs.map((x) => L.node(x).label).join('; ') }));
      if (n.blocks.length) out.push(el('p', { class: 'note', text: 'Unlocks: ' + n.blocks.map((x) => L.node(x).label).join('; ') }));
      if (n.confuse.length) out.push(el('p', { class: 'note', text: 'Confusable with: ' + n.confuse.map((x) => L.node(x).label).join('; ') }));
      const ds = drillsFor(n.id);
      out.push(el('div', { class: 'btns' }, ds.length ? el('button', { class: 'px gold', text: 'Drill this (' + ds.length + ')', onclick: () => { pane = 'drill'; drill = null; U.render(); } }) : el('span', { class: 'note', text: 'No drill written for this one yet.' })));
    }
    return out;
  }

  function vDrill() {
    const pool = graphSel && drillsFor(graphSel).length ? drillsFor(graphSel) : queue(6).flatMap((q) => drillsFor(q.node.id));
    if (!pool.length) return [el('p', { class: 'sub', text: 'Nothing to drill.' })];
    if (!drill) drill = { item: pool[Math.floor(Math.random() * pool.length)], peeked: false, answered: null };
    const d = drill.item, n = L.node(d.node), st = nodeState(d.node), ok = U.canEdit('luna');
    const out = [el('p', null, tag(st.strength < 0.45 ? 'warn' : 'inferred', n.label), el('span', { class: 'note', text: '  ' + pct(st.strength) + '  ' + L.STATUS[st.status].word })),
      el('div', { class: 'next' }, el('small', { text: d.en }), d.lt)];
    out.push(el('div', { class: 'chips', style: 'margin:10px 0' }, d.opts.map((o, i) => {
      const chosen = drill.answered === i, right = i === d.right;
      return el('button', { class: 'chip', disabled: drill.answered != null || !ok, 'aria-pressed': String(chosen), style: drill.answered != null ? (right ? 'background:#9ad27a;color:#1c120c' : chosen ? 'background:#e0483f;color:#fff' : '') : '', text: o,
        onclick: async () => { drill.answered = i; U.render(); await record(d.node, right, drill.peeked, d.lt.replace('___', o)); U.render(); } });
    })));
    if (drill.answered == null) out.push(el('div', { class: 'btns' }, el('button', { class: 'px', text: drill.peeked ? 'Rule is open' : 'Show me the rule', disabled: drill.peeked, onclick: () => { drill.peeked = true; U.render(); } }), el('span', { class: 'note', text: 'Looking first is fine. It is recorded as help, and counts for less.' })));
    if (drill.peeked || drill.answered != null) out.push(el('div', { class: 'answer' + (drill.answered === d.right ? ' live' : '') }, el('b', { text: drill.answered == null ? 'The rule: ' : drill.answered === d.right ? 'Right. ' : 'Not that one. The answer is ' + d.opts[d.right] + '. ' }), d.why));
    if (drill.answered != null) out.push(el('div', { class: 'btns' }, el('button', { class: 'px gold', text: 'Next', onclick: () => { drill = null; U.render(); } }), graphSel ? el('button', { class: 'px', text: 'Stop drilling just this one', onclick: () => { graphSel = null; drill = null; U.render(); } }) : null));
    if (!ok) out.push(el('p', { class: 'note', text: 'Waiting for the store, so nothing she does here would be kept yet.' }));
    return out;
  }

  function vPlan() {
    const q = queue(5), pack = L.pack(), st = state(), done = (st.log || []).filter((x) => Date.now() - Date.parse(x.at) < 86400000).length;
    const out = [el('p', { text: 'Twenty minutes, in this order. The order comes from the graph: weakest first, but weighted toward what unlocks the most and where Ukrainian misleads.' }),
      el('div', { class: 'rows' }, q.map((r, i) => el('div', { class: 'row' }, tag(i === 0 ? 'DECIDE' : 'CHECK', (i === 0 ? '5 min' : i < 3 ? '4 min' : '3 min')), el('span', { class: 't' }, r.node.label, el('small', { text: (r.node.uk === '-' ? 'Ukrainian pulls the wrong way here. ' : '') + (r.node.downstream ? 'Unlocks ' + r.node.downstream + ' further things. ' : '') + 'Assumed ' + pct(r.st.strength) + ', ' + L.STATUS[r.st.status].word + '.' })), drillsFor(r.node.id).length ? el('button', { class: 'chip', text: 'start', onclick: () => { graphSel = r.node.id; drill = null; pane = 'drill'; U.render(); } }) : null))),
      el('h3', { text: 'Then read for five minutes' }), el('p', null, 'Open ', el('button', { class: 'chip', text: TEXTS[1].title, onclick: () => { pane = 'read'; textId = TEXTS[1].id; ownText = ''; U.render(); } }), ' or paste something from her own work. Tapping a word is allowed; it is logged as help.'),
      el('h3', { text: 'Field vocabulary' }), el('p', { class: 'note', text: pack.why }),
      el('div', { class: 'rows' }, pack.words.slice(0, 8).map(([w, gl, band]) => el('div', { class: 'row' }, tag('', band), el('span', { class: 't', text: w + ' \u2014 ' + gl })))),
      el('p', { class: 'note', text: pack.words.length + ' words in the pack. Every gloss is a translation written here, not taken from a dictionary.' }),
      el('h3', { text: 'What this rests on' }),
      el('p', { text: 'The reading pane asks before it tells because a meta-analysis of 42 glossing studies (3,802 learners) found multiple-choice glosses beat plain translations, and hover-to-reveal came last. Repeats are spaced evenly rather than on a widening schedule, because a review of 48 experiments found widening gaps no better. ' + LR.l1Note }),
      el('p', { class: 'note', text: LR.exam + ' ' + LR.forms }),
      el('h3', { text: 'What this plan is not' }),
      el('p', { text: 'Nothing here has measured her. The order rests on a B1 band prior, the owner\u2019s report that case endings break first, and Ukrainian as her first language. After about twenty answers the graph starts running on what she actually did instead.' }),
      done ? el('p', { class: 'note', text: done + ' answer' + (done === 1 ? '' : 's') + ' recorded in the last day.' }) : null];
    return out;
  }

  function vLog() {
    const s = state(), rows = (s.log || []).slice().reverse();
    if (!rows.length) return [el('p', { class: 'sub', text: 'No evidence yet. Every answer lands here, with whether she had the rule open.' })];
    const tot = rows.length, unaided = rows.filter((r) => !r.helped), right = unaided.filter((r) => r.ok).length;
    return [el('p', null, el('b', { text: tot + ' answers. ' }), unaided.length ? unaided.length + ' unaided, ' + right + ' of those right (' + Math.round((right / unaided.length) * 100) + '%).' : 'None unaided yet, so nothing is observed.'),
      el('div', { class: 'rows' }, rows.slice(0, 40).map((r) => el('div', { class: 'row' }, tag(r.helped ? 'reported' : r.ok ? 'observed' : 'contradicted', r.helped ? 'with help' : r.ok ? 'right' : 'wrong'), el('span', { class: 't' }, (L.node(r.node) || { label: r.node }).label, el('small', { text: r.what + '  \u00b7  ' + U.short(r.at) }))))),
      el('div', { class: 'btns' }, el('button', { class: 'px', text: 'Copy the evidence as text', onclick: (e) => U.copyText(rows.map((r) => [r.at, r.node, r.helped ? 'helped' : 'unaided', r.ok ? 'right' : 'wrong', r.what].join('\t')).join('\n'), e.currentTarget) }), el('button', { class: 'px', text: 'Start her over', disabled: !U.canEdit('luna'), onclick: async () => { await U.save('luna', 'state', blank()); U.render(); } }))];
  }

  OQ.views.luna = function () {
    const body = { read: vRead, graph: vGraph, drill: vDrill, plan: vPlan, log: vLog }[pane] || vRead;
    return [].concat(header(), body(), [U.storeNote()]).filter(Boolean);
  };
  OQ.dataHooks.push(() => { const c = U.current(); if (c && c.kind === 'luna') U.refresh(); });
  addEventListener('keydown', (e) => { if (U.current() || (e.target.matches && e.target.matches('input,textarea,select')) || OQ.music.on) return; if (e.key === 'l' || e.key === 'L') { OQ.go({ kind: 'luna' }); e.preventDefault(); } });
})();
