// Luna: the Lithuanian knowledge graph for one learner.
//
// A node is one thing that can be known. An edge is a reason one thing blocks, confuses or feeds another.
// Nothing here claims the learner knows anything: every node starts as an ASSUMPTION from the B1 band,
// and only becomes observed when she produces it unaided. The tab keeps those apart on purpose.
//
// Lithuanian examples are written out in full and glossed. Where a form was uncertain it was left out.
(function () {
  const OQ = (window.OQ = window.OQ || {});

  // ---- who this is tuned for -------------------------------------------------
  OQ.LUNA_LEARNER = {
    id: 'demo-learner', name: 'Demo learner', target: 'Lithuanian', level: 'B1', shaky: true,
    l1: 'uk', l1Name: 'Ukrainian',
    weakest: 'case',
    domain: 'security',
    domainName: 'Security research, disinformation, Lithuania\u2013Ukraine policy',
    note: 'Example learner profile, not a real measured learner. Everything the graph says about her is an assumption until she answers something unaided.',
    l1Note: 'No study of Ukrainian speakers learning Lithuanian turned up. These notes are reasoned across from the Russian-speaker research and from where Ukrainian itself differs from Lithuanian, so treat them as inferred. One finding is worth holding on to: in a study of Russian-speaking learners, a rich case system in the first language did not reliably help, so do not assume her Ukrainian carries her.',
    exam: 'The state language exam maps II kategorija to B1 and III kategorija to B2. A new basic A1 category came into force on 1 January 2026.',
    forms: 'A Lithuanian lemma shows up in only about three different forms in real running text, not in all of its 100-plus possible ones. The paradigm is big; what she actually meets is not.',
  };

  // ---- bands -----------------------------------------------------------------
  // A shaky B1 is assumed solid below B1, unreliable at B1, and not expected above it.
  OQ.LUNA_BANDS = { A1: { prior: 0.88, label: 'below her level' }, A2: { prior: 0.74, label: 'below her level' }, B1: { prior: 0.42, label: 'her frontier' }, B2: { prior: 0.12, label: 'above her level' } };

  // ---- grammar and form nodes -------------------------------------------------
  // k: kind. g = grammar rule, f = ending/form, l = lexis pack, s = skill.
  // u: how Ukrainian helps or hurts. '+' transfers and helps, '-' transfers and hurts, '' neutral.
  const G = [
    // ---- the case system: what she says breaks ----
    ['case-nom', 'g', 'A1', 'Nominative: the subject, and the trap of reaching for it', 'Analitik\u0117 skaito ataskait\u0105.', 'The analyst reads the report.', '+', 'The idea of a case transfers whole from Ukrainian. The documented signature error in Lithuanian as a foreign language is not a wrong ending but the citation form: reaching for the nominative when the sentence demands something else.'],
    ['case-acc', 'g', 'A1', 'Accusative: the direct object', 'Ra\u0161au ataskait\u0105.', 'I am writing a report.', '+', 'Matches Ukrainian closely. The endings differ, the job does not.'],
    ['case-gen-poss', 'g', 'A1', 'Genitive: of, belonging to', 'Tyrimo i\u0161vados.', 'The findings of the study.', '+', 'Direct match with the Ukrainian genitive.'],
    ['case-dat', 'g', 'A2', 'Dative: to whom, for whom', 'Para\u0161iau kolegai.', 'I wrote to a colleague.', '+', 'Matches. Lithuanian uses it in more places than Ukrainian does.'],
    ['case-ins', 'g', 'A2', 'Instrumental: with what, by what means', 'Va\u017eiuoju autobusu.', 'I travel by bus.', '+', 'Matches the Ukrainian instrumental of means.'],
    ['case-loc', 'g', 'A2', 'Locative: where, with NO preposition', 'Dirbu Vilniuje.', 'I work in Vilnius.', '-', 'Ukrainian puts a preposition before the locative. Lithuanian does not. Adding one here is the single most common Ukrainian-speaker slip.'],
    ['case-voc', 'g', 'A2', 'Vocative: addressing someone', 'Kolega, pa\u017ei\u016br\u0117k.', 'Colleague, have a look.', '+', 'Ukrainian has a living vocative too, so this one is nearly free.'],

    // ---- the B1 frontier: where case choice stops being obvious ----
    ['gen-negation', 'g', 'B1', 'Genitive of negation', 'Matau ataskait\u0105. Nematau ataskaitos.', 'I see the report. I do not see the report.', '+', 'Ukrainian does the same thing, so this transfers. Worth confirming rather than drilling.'],
    ['gen-partitive', 'g', 'B1', 'Partitive genitive: some of something', 'Duok vandens.', 'Give me some water.', '+', 'Ukrainian has the same partitive move.'],
    ['gen-prep', 'g', 'B1', 'Prepositions that take the genitive', 'Be duomen\u0173. D\u0117l gr\u0117sm\u0117s. I\u0161 \u0161altinio.', 'Without data. Because of the threat. From a source.', '-', 'The set of prepositions does not line up with Ukrainian. These must be learned as a list, not reasoned out.'],
    ['gen-verb', 'g', 'B1', 'Verbs that demand the genitive', 'Laukiu atsakymo. Ie\u0161kau \u0161altinio. Bijau klaidos.', 'I am waiting for an answer. I am looking for a source. I fear a mistake.', '-', 'Several of these take a different case in Ukrainian, so the wrong ending feels right.'],
    ['dat-reikia', 'g', 'B1', 'Dative with reikia, patinka, skauda', 'Man reikia duomen\u0173. Jai patinka \u0161is metodas.', 'I need data. She likes this method.', '+', 'Ukrainian builds these the same way, with the person in the dative.'],
    ['dat-verb', 'g', 'B1', 'Verbs that demand the dative', 'Pad\u0117jau kolegai. D\u0117koju jums. Skambinu vadovui.', 'I helped a colleague. I thank you. I am calling the manager.', '', 'Mostly matches Ukrainian; padėti and skambinti are the ones to check.'],
    ['ins-predicate', 'g', 'B1', 'Instrumental for a role or profession', 'Dirbu analitike.', 'I work as an analyst.', '+', 'Ukrainian does exactly this.'],
    ['ins-prep-su', 'g', 'B1', 'su + instrumental', 'Kalb\u0117jau su vadove.', 'I spoke with the manager.', '+', 'Matches Ukrainian.'],
    ['ins-verb', 'g', 'B1', 'Verbs that demand the instrumental', 'Naudojuosi duomenimis. Domiuosi saugumu.', 'I use data. I am interested in security.', '-', 'These are reflexive AND instrumental at once, which is two things to get right.'],
    ['acc-time', 'g', 'B1', 'Accusative for duration', 'Dirbau vis\u0105 dien\u0105.', 'I worked all day.', '+', 'Matches Ukrainian.'],
    ['prep-po', 'g', 'B1', 'po: two cases, two meanings', 'Po susitikimo. Po vien\u0105 dokument\u0105.', 'After the meeting. One document each.', '-', 'Lithuanian po does not map onto Ukrainian по. Learn the two patterns separately.'],
    ['prep-per', 'g', 'B1', 'per + accusative', 'Per savait\u0119. Per klaid\u0105.', 'Within a week. By mistake.', '-', 'False friend with Ukrainian перед and через; the case and the sense both differ.'],
    ['numeral-case', 'g', 'B1', 'Numerals force a case on what is counted', 'Vienas \u0161altinis. Du \u0161altiniai. Penki \u0161altiniai. Deimt \u0161altini\u0173.', 'One source. Two sources. Five sources. Ten sources.', '-', 'Ukrainian switches at five too, but not on the same pattern. Numbers from 11 to 19 and 10 upward take the genitive plural.'],

    // ---- endings themselves: the confusable pairs ----
    ['f-1decl', 'f', 'A2', '1st declension: -as, -is, -ys (masculine)', '\u0161altinis, \u0161altinio, \u0161altiniui, \u0161altin\u012f', 'source: nom, gen, dat, acc', '', 'The commonest masculine pattern.'],
    ['f-2decl', 'f', 'A2', '2nd declension: -a, -\u0117 (feminine)', 'ataskaita, ataskaitos, ataskaitai, ataskait\u0105', 'report: nom, gen, dat, acc', '', 'The commonest feminine pattern.'],
    ['f-3decl', 'f', 'B1', '3rd declension: -is (feminine)', '\u0161alis, \u0161alies, \u0161aliai, \u0161al\u012f', 'country: nom, gen, dat, acc', '-', 'Looks masculine, behaves feminine. A reliable trap.'],
    ['f-4decl', 'f', 'B1', '4th declension: -us', 'saugumas is 1st; but: medus, medaus', 'honey: nom, gen', '', 'Rarer, but it appears in ordinary text.'],
    ['f-5decl', 'f', 'B2', '5th declension: -uo, and duktė/sesuo', 'vanduo, vandens', 'water: nom, gen', '', 'Small class, high frequency members.'],
    ['f-conf-o-a', 'f', 'B1', 'Confusable: -o (gen sg) against -\u0105 (acc sg)', 'Nematau ataskaitos. Matau ataskait\u0105.', 'I do not see the report. I see the report.', '-', 'The pair that most often goes wrong under time pressure.'],
    ['f-conf-ai-ais', 'f', 'B1', 'Confusable: -ais (ins pl) against -ai (nom pl)', '\u0160altiniai sutampa. Naudojuosi \u0161altiniais.', 'The sources agree. I use the sources.', '-', 'One letter apart, different job.'],
    ['f-conf-u-ais', 'f', 'B1', 'Confusable: -\u0173 (gen pl) against -ams (dat pl)', 'Deimt \u0161altini\u0173. Pad\u0117jau kolegoms.', 'Ten sources. I helped the colleagues.', '', 'The genitive plural is everywhere once numerals appear.'],
    ['f-adj-agree', 'f', 'B1', 'Adjectives agree in case, number and gender', 'Svarbus klausimas. Svarbi i\u0161vada. Svarbiame tyrime.', 'An important question. An important finding. In an important study.', '+', 'Ukrainian does this too, so the habit is there; only the endings are new.'],

    // ---- the verb system ----
    ['v-present', 'g', 'A1', 'Present tense, three conjugations', 'dirbu, dirbi, dirba', 'I work, you work, he/she works', '+', ''],
    ['v-past', 'g', 'A2', 'Simple past', 'dirbau, dirbai, dirbo', 'I worked, you worked, he/she worked', '+', ''],
    ['v-future', 'g', 'A2', 'Future with -s-', 'dirbsiu, dirbsi, dirbs', 'I will work, you will work, he/she will work', '', 'Formed differently from Ukrainian but regular.'],
    ['v-freq-past', 'g', 'B1', 'Past frequentative: used to, would', 'Dirbdavau nam\u0173.', 'I used to work from home.', '-', 'Ukrainian has no single tense for this. Easy to miss when reading, rarely produced.'],
    ['v-aspect', 'g', 'B1', 'Aspect by prefix, with no clean pairs', 'skaityti / perskaityti; ra\u0161yti / para\u0161yti', 'to read / to read through; to write / to write (complete)', '-', 'The biggest Slavic trap. Lithuanian aspect is lexical, not grammatical: there is no paired system to map onto. At B1 a prefix mostly derives a NEW verb rather than perfecting the old one, as eiti gives ateiti, i\u0161eiti, u\u017eeiti, praeiti. Hunting for the pair produces a verb that means something else.'],
    ['v-reflexive', 'g', 'B1', 'Reflexive -si-, and where it moves', 'mokytis, mokausi, pasimokyti', 'to study, I study, to study a bit', '-', 'In a prefixed verb the -si- jumps inside the word. Ukrainian keeps -ся at the end always.'],
    ['v-gov', 'g', 'B1', 'Verb government: which case a verb takes', 'Klausiu kolegos. Klausausi \u012fra\u0161o.', 'I ask a colleague. I listen to the recording.', '-', 'This is where her case endings break in real sentences: the ending is chosen by the verb, not the meaning.'],

    // ---- participles: everywhere in policy and news prose ----
    ['p-active', 'g', 'B1', 'Active participle: the -\u0105s/-antis forms', 'Did\u0117janti gr\u0117sm\u0117.', 'A growing threat.', '-', 'Lithuanian uses participles far more than Ukrainian does, especially in official and analytical prose. Under-read rather than mis-produced.'],
    ['p-passive', 'g', 'B1', 'Passive participle: -tas, -ta, -mas', 'Paskelbta ataskaita. Finansuojamas projektas.', 'A published report. A funded project.', '-', 'Official Lithuanian runs on these. Her reading will be full of them.'],
    ['p-adverbial', 'g', 'B1', 'Half-participle and gerund: -damas, -ant', 'Skaitydama ataskait\u0105, radau klaid\u0105.', 'While reading the report, I found an error.', '-', 'The state B1 syllabus does not name these, but a 620,000-word corpus study found 128 of 200 common verbs appear as non-finite forms at least a tenth of the time. Her reading will contain them whether or not her course did.'],
    ['p-impersonal', 'g', 'B1', 'Impersonal passive in official text', 'Nutarta skirti finansavim\u0105.', 'It was decided to allocate funding.', '-', 'Ministry notices and Seimas documents run on this. For her reading it is not an advanced extra, it is the register.'],

    // ---- syntax and discourse ----
    ['s-wordorder', 'g', 'B1', 'Word order carries emphasis, not grammar', 'Ataskait\u0105 para\u0161\u0117 kolega.', 'It was a colleague who wrote the report.', '+', 'Ukrainian works the same way. A real advantage over English speakers.'],
    ['s-subordinate', 'g', 'B1', 'Subordinate clauses: kad, kuris, jeigu', 'Manau, kad duomen\u0173 nepakanka.', 'I think there is not enough data.', '+', ''],
    ['s-reported', 'g', 'B2', 'Reported speech with the participle', 'Sak\u0117 atvyks\u012fs.', 'He said he would come.', '-', 'A distinctly Lithuanian construction with no Ukrainian equivalent.'],

    // ---- sound ----
    ['a-stress', 's', 'B1', 'Mobile stress and the four accent classes', 'k\u00e1lba (she speaks) / kalb\u00e0 (language, acc)', 'stress moves and changes the word', '-', 'Ukrainian stress is mobile too, so the habit exists, but Lithuanian adds pitch. Affects listening more than it affects being understood.'],
    ['a-listening', 's', 'B1', 'Listening at native speed', '', '', '', 'Measured separately from reading. Nothing is assumed here until she tries it.'],
    ['a-speaking', 's', 'B1', 'Producing under time pressure', '', '', '', 'The gap between recognising a case and choosing it in half a second.'],
  ];

  // ---- lexis packs: her field first -------------------------------------------
  // Each entry: lemma, gloss, band, and the grammar node it most often appears with.
  const LEX = {
    security: {
      name: 'Security, disinformation and policy',
      why: 'Built for research reading: think-tank reports, ministry and embassy notices, and Lithuanian security coverage.',
      words: [
        ['saugumas', 'security', 'A2', 'f-1decl'], ['gr\u0117sm\u0117', 'threat', 'B1', 'f-2decl'], ['gynyba', 'defence', 'B1', 'f-2decl'],
        ['poveikis', 'influence, impact', 'B1', 'f-1decl'], ['dezinformacija', 'disinformation', 'B1', 'f-2decl'], ['propaganda', 'propaganda', 'A2', 'f-2decl'],
        ['melagiena', 'fake news', 'B1', 'f-2decl'], ['naratyvas', 'narrative', 'B1', 'f-1decl'], ['\u0161altinis', 'source', 'A2', 'f-1decl'],
        ['patikimumas', 'reliability', 'B1', 'f-1decl'], ['tyrimas', 'study, investigation', 'A2', 'f-1decl'], ['duomenys', 'data (plural only)', 'A2', 'f-conf-u-ais'],
        ['analiz\u0117', 'analysis', 'A2', 'f-2decl'], ['metodas', 'method', 'A2', 'f-1decl'], ['imtis', 'sample', 'B2', 'f-3decl'],
        ['rodiklis', 'indicator', 'B1', 'f-1decl'], ['vertinimas', 'assessment', 'B1', 'f-1decl'], ['i\u0161vada', 'conclusion, finding', 'B1', 'f-2decl'],
        ['prielaida', 'assumption', 'B1', 'f-2decl'], ['ataskaita', 'report', 'A2', 'f-2decl'], ['santrauka', 'summary', 'B1', 'f-2decl'],
        ['straipsnis', 'article', 'A2', 'f-1decl'], ['leidinys', 'publication', 'B1', 'f-1decl'], ['prane\u0161imas', 'presentation, announcement', 'A2', 'f-1decl'],
        ['savivaldyb\u0117', 'municipality', 'B1', 'f-2decl'], ['ministerija', 'ministry', 'A2', 'f-2decl'], ['vyriausyb\u0117', 'government', 'A2', 'f-2decl'],
        ['\u012fstatymas', 'law, statute', 'B1', 'f-1decl'], ['sprendimas', 'decision', 'A2', 'f-1decl'], ['parama', 'support, aid', 'B1', 'f-2decl'],
        ['finansavimas', 'funding', 'B1', 'f-1decl'], ['partneryst\u0117', 'partnership', 'B1', 'f-2decl'], ['kvietimas', 'call, invitation', 'B1', 'f-1decl'],
        ['parai\u0161ka', 'application', 'B1', 'f-2decl'], ['projektas', 'project', 'A1', 'f-1decl'], ['sutartis', 'contract, agreement', 'B1', 'f-3decl'],
        ['s\u0105junga', 'union, alliance', 'B1', 'f-2decl'], ['s\u0105jungininkas', 'ally', 'B1', 'f-1decl'], ['derybos', 'negotiations', 'B1', 'f-conf-u-ais'],
        ['karas', 'war', 'A2', 'f-1decl'], ['pab\u0117g\u0117lis', 'refugee', 'B1', 'f-1decl'], ['sienos apsauga', 'border protection', 'B1', 'gen-poss'],
        ['\u017evalgyba', 'intelligence (agency)', 'B2', 'f-2decl'], ['atgrasymas', 'deterrence', 'B2', 'f-1decl'], ['pa\u017eeid\u017eiamumas', 'vulnerability', 'B2', 'f-1decl'],
        // the words that carry an election-interference story, which the first pass left out
        ['kampanija', 'campaign', 'A2', 'f-2decl'], ['\u012ftaka', 'influence', 'B1', 'f-2decl'],
        ['platforma', 'platform', 'A2', 'f-2decl'], ['rinkimai', 'election (plural only)', 'B1', 'f-1decl'],
        ['institucija', 'institution', 'A2', 'f-2decl'], ['valstyb\u0117', 'state, country', 'A2', 'f-2decl'],
        ['komisija', 'commission', 'A2', 'f-2decl'], ['tinklas', 'network', 'A2', 'f-1decl'],
        ['elgsena', 'behaviour', 'B1', 'f-2decl'], ['taisykl\u0117', 'rule', 'A2', 'f-2decl'],
        ['u\u017esienis', 'abroad, foreign parts', 'B1', 'f-1decl'], ['rink\u0117jas', 'voter', 'B1', 'f-1decl'],
        ['tyr\u0117jas', 'researcher', 'A2', 'f-1decl'], ['sklaida', 'spread, diffusion', 'B1', 'f-2decl'],
      ],
    },
  };

  // ---- edges -------------------------------------------------------------------
  // requires: a blocks b. contrasts: confusable pair. interferes: Ukrainian pulls the wrong way.
  const E = [
    ['case-nom', 'case-acc', 'requires'], ['case-acc', 'gen-negation', 'requires'], ['case-gen-poss', 'gen-partitive', 'requires'],
    ['case-gen-poss', 'gen-prep', 'requires'], ['case-gen-poss', 'gen-verb', 'requires'], ['case-dat', 'dat-reikia', 'requires'],
    ['case-dat', 'dat-verb', 'requires'], ['case-ins', 'ins-predicate', 'requires'], ['case-ins', 'ins-prep-su', 'requires'],
    ['case-ins', 'ins-verb', 'requires'], ['case-acc', 'acc-time', 'requires'], ['case-acc', 'prep-per', 'requires'],
    ['case-gen-poss', 'numeral-case', 'requires'], ['f-1decl', 'f-conf-o-a', 'requires'], ['f-2decl', 'f-conf-o-a', 'requires'],
    ['f-1decl', 'f-conf-ai-ais', 'requires'], ['f-1decl', 'f-conf-u-ais', 'requires'], ['f-1decl', 'f-3decl', 'requires'],
    ['f-1decl', 'f-adj-agree', 'requires'], ['f-2decl', 'f-adj-agree', 'requires'],
    ['v-present', 'v-past', 'requires'], ['v-past', 'v-freq-past', 'requires'], ['v-present', 'v-future', 'requires'],
    ['v-present', 'v-reflexive', 'requires'], ['v-present', 'v-aspect', 'requires'], ['v-aspect', 'p-passive', 'requires'],
    ['v-present', 'p-active', 'requires'], ['p-active', 'p-adverbial', 'requires'], ['p-passive', 'p-impersonal', 'requires'],
    ['v-gov', 'gen-verb', 'requires'], ['v-gov', 'dat-verb', 'requires'], ['v-gov', 'ins-verb', 'requires'],
    ['s-subordinate', 's-reported', 'requires'], ['p-active', 's-reported', 'requires'],
    ['gen-negation', 'f-conf-o-a', 'contrasts'], ['case-loc', 'gen-prep', 'contrasts'], ['prep-po', 'prep-per', 'contrasts'],
    ['ins-verb', 'v-reflexive', 'contrasts'], ['f-3decl', 'f-1decl', 'contrasts'], ['numeral-case', 'f-conf-u-ais', 'contrasts'],
    ['case-loc', 'case-loc', 'interferes'], ['v-aspect', 'v-aspect', 'interferes'], ['gen-prep', 'gen-prep', 'interferes'],
    ['prep-po', 'prep-po', 'interferes'], ['p-passive', 'p-passive', 'interferes'], ['v-reflexive', 'v-reflexive', 'interferes'],
    ['gen-verb', 'gen-verb', 'interferes'], ['ins-verb', 'ins-verb', 'interferes'], ['numeral-case', 'numeral-case', 'interferes'],
    ['f-3decl', 'f-3decl', 'interferes'], ['prep-per', 'prep-per', 'interferes'], ['a-stress', 'a-stress', 'interferes'],
  ];

  // ---- assembly -----------------------------------------------------------------
  const CASE_IDS = new Set(['case-nom', 'case-acc', 'case-gen-poss', 'case-dat', 'case-ins', 'case-loc', 'case-voc', 'gen-negation', 'gen-partitive', 'gen-prep', 'gen-verb', 'dat-reikia', 'dat-verb', 'ins-predicate', 'ins-prep-su', 'ins-verb', 'acc-time', 'prep-po', 'prep-per', 'numeral-case', 'v-gov']);
  // How hard each point is for a learner at this level, 1 easy to 5 hard. The order of the B1 case
  // and verb points follows the ranking in the research note: government first, then the citation-form
  // trap, then negation, then the rest.
  const HARD = { 'v-gov': 5, 'gen-verb': 5, 'dat-verb': 4, 'ins-verb': 5, 'case-nom': 3, 'gen-negation': 2, 'dat-reikia': 2,
    'v-aspect': 5, 'p-passive': 4, 'p-active': 4, 'p-adverbial': 5, 'p-impersonal': 4, 'numeral-case': 4, 'gen-partitive': 3,
    'prep-po': 4, 'prep-per': 3, 'gen-prep': 4, 'f-3decl': 4, 'f-conf-o-a': 3, 'f-conf-ai-ais': 3, 'f-conf-u-ais': 3,
    'ins-predicate': 2, 'ins-prep-su': 2, 'acc-time': 2, 'case-loc': 3, 'v-reflexive': 4, 'v-freq-past': 3, 'f-adj-agree': 3,
    'a-stress': 4, 'a-listening': 4, 'a-speaking': 5, 's-wordorder': 1, 's-subordinate': 2, 's-reported': 5, 'f-4decl': 3, 'f-5decl': 4 };
  const nodes = G.map(([id, k, band, label, lt, en, u, why]) => ({
    id, kind: k, band, label, lt, en, uk: u, why,
    caseWork: CASE_IDS.has(id) || id.startsWith('f-'),
    hard: HARD[id] || 3,
    prior: OQ.LUNA_BANDS[band].prior,
  }));
  for (const n of nodes) n.prior = Math.max(0.04, n.prior * (1.3 - n.hard * 0.14));
  // Her reported weak spot lowers the assumed strength of everything to do with case choice.
  for (const n of nodes) if (n.caseWork && n.band === 'B1') n.prior = Math.round(n.prior * 0.62 * 100) / 100;
  // Where Ukrainian helps, assume a little more; where it misleads, assume less.
  for (const n of nodes) { if (n.uk === '+') n.prior = Math.min(0.95, n.prior + 0.12); if (n.uk === '-') n.prior = Math.max(0.05, n.prior - 0.1); n.prior = Math.round(n.prior * 100) / 100; }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = E.filter(([a, b]) => byId.has(a) && byId.has(b)).map(([a, b, kind]) => ({ a, b, kind }));
  for (const n of nodes) { n.blocks = edges.filter((e) => e.a === n.id && e.kind === 'requires').map((e) => e.b); n.needs = edges.filter((e) => e.b === n.id && e.kind === 'requires').map((e) => e.a); n.confuse = edges.filter((e) => e.kind === 'contrasts' && (e.a === n.id || e.b === n.id)).map((e) => (e.a === n.id ? e.b : e.a)); n.interfere = edges.some((e) => e.kind === 'interferes' && e.a === n.id); }
  // how much is downstream of each node, so the planner can pick what unblocks the most
  for (const n of nodes) { const seen = new Set(); const walk = (id) => { for (const b of (byId.get(id) || { blocks: [] }).blocks) if (!seen.has(b)) { seen.add(b); walk(b); } }; walk(n.id); n.downstream = seen.size; }

  OQ.LUNA = {
    nodes, edges, byId, lexis: LEX,
    node: (id) => byId.get(id),
    pack: () => LEX[OQ.LUNA_LEARNER.domain] || LEX.security,
    // Every claim about her carries how it is known, exactly as a case claim does in the village.
    STATUS: { assumed: { word: 'assumed', col: '#9fc4e8', note: 'from the B1 band and what the owner reported. Nobody has seen her do it.' }, helped: { word: 'with help', col: '#d0763a', note: 'she got it right with the gloss open.' }, observed: { word: 'observed', col: '#f6d24a', note: 'she produced it unaided.' }, missed: { word: 'missed', col: '#e0483f', note: 'she got it wrong unaided.' } },
  };
})();
