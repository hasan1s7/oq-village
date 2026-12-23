// OQ Village data: the halls, their lenses, and what each one is for.
// Hall names and the lenses marked src:'file' come from the village file you built.
// Lenses marked src:'inferred' are guesses from the hall's name. Edit them in the hall's board.
(function () {
  const OQ = (window.OQ = window.OQ || {});
  const C = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // left to right along the road
  OQ.HALLS = [
    { id: 'observatory', name: 'Observatory', kind: 'dome', w: 14, roof: 'blue', lens: 'World feed. Public web sources only. Nothing private leaves the village from here.', src: 'file', web: true, hat: 'wizard', hatCol: '#34547a', shirt: '#4f76a0' },
    { id: 'library', name: 'Library', kind: 'house', w: 14, roof: 'red', wall: 'brick', lens: 'Translation and original passages.', src: 'file', keys: ['linguistics'], hat: 'scholar', hatCol: '#3a2a4a', shirt: '#7a3b32' },
    { id: 'pedagogue', name: 'Pedagogue Hall', kind: 'house', w: 16, roof: 'straw', wall: 'timber', tower: true, lens: 'Academic: deadlines, requirements, learning.', src: 'file', keys: ['academic'], hat: 'scholar', hatCol: '#2a2a3a', shirt: '#8a6a2a' },
    { id: 'quantws', name: 'Quant workshop', kind: 'house', w: 16, roof: 'blue', wall: 'stone', lens: 'Uncertainty, baselines, blind scoring.', src: 'file', keys: ['quant'], hat: 'cap', hatCol: '#34547a', shirt: '#5c7686', apron: '#c9c2b0' },
    { id: 'quantlab', name: 'Quant lab', kind: 'house', w: 13, roof: 'green', wall: 'wood', lens: 'Simulation and stress tests before any claim.', src: 'inferred', hat: 'cap', hatCol: '#3f6a40', shirt: '#e8e2d0' },
    { id: 'math', name: 'Mathematics Hall', kind: 'math', w: 16, roof: 'lav', lens: 'Proofs, models, baselines.', src: 'file', hat: 'none', shirt: '#8a7ab4', hair: '#c9c2b0' },
    { id: 'nabu', name: 'Nabu hall', kind: 'wide', w: 24, roof: 'terra', lens: 'Nabu, the reading layer. What can a person do on the live product without you there?', src: 'file', keys: ['product'], hat: 'turban', hatCol: '#c9773f', shirt: '#e8dcc0' },
    { id: 'swe', name: 'SWE Hall', kind: 'house', w: 15, roof: 'blue', wall: 'brick', annex: true, lens: 'Product behavior, runnable artifacts.', src: 'file', keys: ['engineering'], hat: 'helm', shirt: '#4a5a80' },
    { id: 'verify', name: 'Verification', kind: 'house', w: 15, roof: 'slate', wall: 'stone', lens: 'The decisive fact, checked at the destination.', src: 'file', keys: ['verification'], hat: 'hood', hatCol: '#3f5564', shirt: '#5c7686' },
    { id: 'sprint', name: 'Sprint studio', kind: 'house', w: 13, roof: 'red', wall: 'wood', lens: 'One narrow build with a time box.', src: 'inferred', hat: 'cap', hatCol: '#b9523c', shirt: '#e0a83a' },
    { id: 'kettle', name: 'Copper Kettle Cafe', kind: 'cafe', w: 12, roof: 'red', lens: 'Break. No work is assigned here.', src: 'inferred', hat: 'chef', shirt: '#f3ead8', apron: '#d9503f' },
    { id: 'chimera', name: "Chimera's house", kind: 'house', w: 16, roof: 'brown', wall: 'timber', tower: true, lens: 'Chimera, the right hand. Dispatch desk: every open case comes through here.', src: 'file', keys: ['dispatch'], all: true, hat: 'hood', hatCol: '#7a5238', shirt: '#3f6a5a' },
    { id: 'square', name: 'Village square', kind: 'fountain', w: 15, roof: null, lens: 'Courtyard review: claim, counterexample, impact, smallest repair.', src: 'file', hat: 'none', shirt: '#b0413a' },
    { id: 'council', name: 'Council cottage', kind: 'house', w: 14, roof: 'brown', wall: 'timber', lens: 'Release desk. The action gate: advice, draft, awaiting approval, sent, verified.', src: 'file', hat: 'beret', hatCol: '#553623', shirt: '#6a4a8a' },
    { id: 'market', name: 'Market', kind: 'market', w: 17, roof: 'terra', lens: 'Commercial: buyers and cash. Cash means money that cleared.', src: 'file', keys: ['commercial'], hat: 'turban', hatCol: '#e0a83a', shirt: '#2f9a94' },
    { id: 'diwan', name: 'Diwan', kind: 'house', w: 15, roof: 'purple', wall: 'brick', lens: 'The Philosophers Diwan: separates fact, inference and value judgment, and keeps the strongest dissent. Also holds the logistics cases.', src: 'file', keys: ['logistics'], hat: 'turban', hatCol: '#7a62a8', shirt: '#e8dcc0' },
    { id: 'tea', name: 'Jasmine Tea Garden', kind: 'cafe', w: 12, roof: 'teal', lens: 'Personal questions get personal answers. No productivity plan.', src: 'inferred', hat: 'none', shirt: '#3f9a94', hair: '#1c1c22' },
    { id: 'artists', name: 'Hall of Artists', kind: 'house', w: 14, roof: 'red', wall: 'timber', annex: true, lens: 'Research and art: problems whose answers nobody knows yet.', src: 'file', keys: ['creative'], hat: 'beret', hatCol: '#b9523c', shirt: '#2a2a3a' },
    { id: 'maestro', name: "Maestro's house", kind: 'house', w: 16, roof: 'purple', wall: 'timber', tower: true, lens: 'Sequencing: many parts into one piece.', src: 'inferred', hat: 'none', shirt: '#1c1c22', hair: '#e8e2d0' },
    { id: 'citadel', name: 'Citadel', kind: 'castle', w: 16, roof: 'slate', lens: 'Risk: what must not break, and who could break it.', src: 'inferred', hat: 'helm', shirt: '#5c7686' },
    { id: 'vault', name: 'Vault', kind: 'castle', w: 15, roof: 'slate', lens: 'Receipts: run records, sources, and what was verified.', src: 'inferred', hat: 'hood', hatCol: '#2a2d34', shirt: '#5a6370' },
    { id: 'recovery', name: 'Recovery desk', kind: 'house', w: 13, roof: 'brown', wall: 'wood', lens: 'Resume interrupted work.', src: 'file', keys: ['coordination'], hat: 'cap', hatCol: '#553623', shirt: '#a8703f' },
    { id: 'majlis', name: 'Majlis al-Akhlaq', nameAr: '\u0645\u062c\u0644\u0633 \u0627\u0644\u0623\u062e\u0644\u0627\u0642', kind: 'mosque', w: 16, roof: 'green', lens: 'Ethics council: who is affected, and what you will not do.', src: 'inferred', hat: 'turban', hatCol: '#f3ead8', shirt: '#3f6a40' },
    { id: 'hanash', name: 'Hanash home', kind: 'house', w: 15, roof: 'red', wall: 'timber', annex: true, lens: 'Home. Private matters stay off the scoreboards.', src: 'inferred', hat: 'none', shirt: '#b0413a' },
    { id: 'perspective', name: 'Hall of Perspective', kind: 'house', w: 19, roof: 'purple', wall: 'stone', tower: true, lens: 'A fictional council of four lenses: Aristotle distinguishes conclusions from premises; Ibn Sina asks about the whole person and wellbeing; Richard Feynman asks what evidence could falsify a claim; Robert Sapolsky asks about circumstances, stress and sleep. Disagree constructively. Judge the specific claim or decision, not the person. Never diagnose or promise greatness.', src: 'inferred', hat: 'scholar', hatCol: '#574382', shirt: '#6a4a8a' },
  ];
  OQ.HALLS.forEach((h, i) => { h.seed = 11 + i * 7; h.wpx = h.w * 8; h.keys = (h.keys || []).concat([h.id]); });
  // Exhibit rooms are on the map, but never count as live worker halls or case destinations.
  const nobel = { id: 'nobel', name: 'Nobel Hall', kind: 'math', w: 22, roof: 'straw', wall: 'stone',
    lens: 'Six wings of ideas that changed what people could know, make, imagine, or organize.',
    exhibit: true, seed: 11 + OQ.HALLS.length * 7, wpx: 176 };
  OQ.VILLAGE_HALLS = [...OQ.HALLS, nobel];
  OQ.hallById = (id) => OQ.VILLAGE_HALLS.find((h) => h.id === id);
  // which hall a case lives in: cases carry either a hall id or one of the old desk keys
  OQ.hallOfCase = (c) => OQ.HALLS.find((h) => h.keys.includes(c.hallId)) || OQ.hallById('chimera');

  // bumped on every update, so you can tell which version you are looking at (hover the store pill, or read the paper's footer)
  OQ.BUILD = { n: 22, at: '2026-12-23' };
  OQ.STATUS = {
    DECIDE: { word: 'Decide now', col: '#9ad27a', rgb: C('#9ad27a') },
    WAITING: { word: 'Waiting on you', col: '#e9a96a', rgb: C('#e9a96a') },
    CHECK: { word: 'Next check', col: '#e8d16a', rgb: C('#e8d16a') },
    DONE: { word: 'Verified done', col: '#8fb8d9', rgb: C('#8fb8d9') },
  };
  OQ.CLAIM = {
    observed: { word: 'observed', col: '#f6d24a', ore: 'gold' },
    reported: { word: 'reported', col: '#d0763a', ore: 'copper' },
    inferred: { word: 'inferred', col: '#9fc4e8', ore: 'silver' },
    unknown: { word: 'unknown', col: '#8a8d97', ore: 'bare rock' },
    contradicted: { word: 'contradicted', col: '#e0483f', ore: 'red crystal' },
    fixture: { word: 'fixture', col: '#d8ccae', ore: 'painted plaster' },
  };
  OQ.MODES = [
    { id: 'answer', label: 'Answer', hint: 'Verdict first, then the evidence.' },
    { id: 'insane', label: 'Go insane', hint: 'Stranger, sharper, more ambitious. The evidence rules do not loosen.' },
    { id: 'actions', label: 'Just give me actions', hint: 'An ordered list. The first move is obvious. No lesson.' },
    { id: 'prompt', label: 'Give me a prompt', hint: 'One self-contained block, ready to copy.' },
    { id: 'honest', label: 'Be honest', hint: 'The actual judgment, and what would change it.' },
  ];
})();
