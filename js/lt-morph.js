/* ------------------------------------------------------------------------
 * lt-morph.js -- offline Lithuanian morphological analyser
 *
 * No dependencies, no network, no build step. Written for a browser
 * reading tool (Chrome extension content script / ES module).
 *
 * Design in one paragraph:
 *   Inflection tables are DATA (PARADIGMS below). At load time every
 *   paradigm slot is turned into a reverse rule: "a form ending in -ui may
 *   be the dative singular of a 1st-declension noun whose lemma ends in
 *   -as". analyse() tries every matching reverse rule, rebuilds the
 *   candidate lemma, and looks it up in LEXICON. A lemma that is found
 *   gives a confident analysis; one that is not gives a low-confidence
 *   guess flagged guess:true. Nothing is precomputed per word form, so the
 *   module stays small and starts instantly.
 *
 * Conventions:
 *   - All code, identifiers and comments are ASCII English.
 *   - Lithuanian data (endings, stems, lemmas) keeps its diacritics.
 *   - Every table is commented so a native speaker can correct it.
 *
 * Accuracy warning: this is one engineer's reconstruction of the standard
 * paradigms, not a copy of a published dictionary. Places marked UNSURE
 * are the ones to check first. All English glosses are my own
 * translations, not taken from any dictionary.
 * --------------------------------------------------------------------- */

'use strict';

/* ====================================================================
 * 0. Letter helpers
 * ==================================================================== */

/* The Lithuanian alphabet, lowercase, in the order used for sorting. */
const LT_LETTERS = 'aąbcčdeęėfghiįyjklmnoprsštuųūvzž';

/* Letters that only appear in Lithuanian (good signal for isLithuanian). */
const LT_ONLY = 'ąčęėįšųūž';

/* Letters that basically never appear in native Lithuanian words. */
const NON_LT = 'qwx';

const VOWELS = new Set('aąeęėiįyouųū'.split(''));

function endsWith(s, suf) {
  return s.length >= suf.length && s.slice(s.length - suf.length) === suf;
}

function chop(s, suf) {
  return s.slice(0, s.length - suf.length);
}

/* Palatalisation before a following -i- : t -> c-caron, d -> dz-caron.
 * This is the single most common stem change in the language:
 *   katė  -> kačių     (gen pl of a 2nd-declension -ė noun)
 *   matė  -> mačiau    (1sg past of matyti)
 *   dantis-> dančiui   (dat sg of a masculine 3rd-declension noun)      */
function soften(stem) {
  if (endsWith(stem, 't')) return chop(stem, 't') + 'č';
  if (endsWith(stem, 'd')) return chop(stem, 'd') + 'dž';
  return stem;
}

/* Inverse of soften(). Lossy, so it returns every candidate: a stem that
 * already ends in c-caron might be an underlying -t- or a real -c-caron
 * (e.g. "pasaka" vs "kačių"). The lexicon lookup sorts it out. */
function harden(stem) {
  const out = [stem];
  if (endsWith(stem, 'dž')) out.push(chop(stem, 'dž') + 'd');
  else if (endsWith(stem, 'č')) out.push(chop(stem, 'č') + 't');
  return out;
}

/* A stem in -j- swallows the -i- of a following ending. This is why
 * atvejis has the genitive atvejo and the instrumental atveju (not
 * atvejio, atvejiu), and why naujas has the superlative naujausias.
 * It does NOT apply everywhere -- the adjective dative plural keeps it
 * (naujiems) -- so it is switched on per paradigm, not globally. */
function joinJ(stem, end) {
  if (endsWith(stem, 'j') && end.charAt(0) === 'i' && end.length > 1 &&
      VOWELS.has(end.charAt(1)))
    return stem + end.slice(1);
  if (endsWith(stem, 'i') && end.charAt(0) === 'i') return stem + end.slice(1);
  return stem + end;
}

/* Devoicing/absorption before the future marker -s-:
 *   dirbti -> dirbs      (plain)
 *   nešti  -> neš        (s + s collapses)
 *   vežti  -> veš        (z-caron + s -> s-caron)
 *   megzti -> megs       (z + s -> s)                                   */
function futureBase(infStem) {
  const last = infStem.slice(-1);
  if (last === 's' || last === 'š') return infStem;
  if (last === 'z') return chop(infStem, 'z') + 's';
  if (last === 'ž') return chop(infStem, 'ž') + 'š';
  return infStem + 's';
}

/* Candidate infinitive stems for a given future base. Inverse of the
 * above, again many-to-one so it returns a list. */
function futureBaseInverse(fb) {
  const out = [];
  if (endsWith(fb, 's')) {
    out.push(chop(fb, 's'));          // dirbs -> dirb
    out.push(fb);                     // ves   -> ves (vesti)
    out.push(chop(fb, 's') + 'z');    // megs  -> megz
  }
  if (endsWith(fb, 'š')) {
    out.push(fb);                     // neš -> neš (nešti)
    out.push(chop(fb, 'š') + 'ž');    // veš -> vež (vežti)
  }
  if (!endsWith(fb, 's') && !endsWith(fb, 'š')) out.push(fb);
  return out;
}

/* The imperative marker -k- fuses with a stem-final velar:
 *   bėgti -> bėk,  degti -> dek,  but  dirbti -> dirbk, sakyti -> sakyk */
function imperativeStem(infStem) {
  const last = infStem.slice(-1);
  if (last === 'g' || last === 'k') return chop(infStem, last);
  return infStem;
}

/* ====================================================================
 * 1. Feature vocabulary
 * ==================================================================== */

const CASES = ['nom', 'gen', 'dat', 'acc', 'ins', 'loc', 'voc'];

const CASE_NAME = {
  nom: 'nominative', gen: 'genitive', dat: 'dative', acc: 'accusative',
  ins: 'instrumental', loc: 'locative', voc: 'vocative'
};

const NUM_NAME = { sg: 'singular', pl: 'plural' };

const GENDER_NAME = { m: 'masculine', f: 'feminine', n: 'neuter' };

const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: '5th' };

const PERSON_NAME = { 1: 'first person', 2: 'second person', 3: 'third person' };

const TENSE_NAME = {
  pres: 'present', past: 'simple past', freq: 'past frequentative',
  fut: 'future'
};

/* How likely a slot is to be what you actually meet in running text.
 * Used only for ranking, never for correctness. Hand-tuned, and the
 * numbers are opinions, not corpus counts -- adjust freely. */
const SLOT_PRIOR = {
  'nom_sg': 1.00, 'gen_sg': 0.96, 'acc_sg': 0.94, 'loc_sg': 0.78,
  'dat_sg': 0.72, 'ins_sg': 0.76, 'voc_sg': 0.30,
  'nom_pl': 0.92, 'gen_pl': 0.90, 'acc_pl': 0.86, 'loc_pl': 0.66,
  'dat_pl': 0.64, 'ins_pl': 0.72, 'voc_pl': 0.18
};

const VERB_PRIOR = {
  'pres_3': 1.00, 'pres_1sg': 0.90, 'pres_2sg': 0.80, 'pres_1pl': 0.72,
  'pres_2pl': 0.66,
  'past_3': 0.96, 'past_1sg': 0.84, 'past_2sg': 0.70, 'past_1pl': 0.66,
  'past_2pl': 0.58,
  'fut_3': 0.84, 'fut_1sg': 0.74, 'fut_2sg': 0.66, 'fut_1pl': 0.60,
  'fut_2pl': 0.56,
  'freq_3': 0.52, 'freq_1sg': 0.44, 'freq_2sg': 0.38, 'freq_1pl': 0.34,
  'freq_2pl': 0.32,
  'cond_1sg': 0.52, 'cond_2sg': 0.46, 'cond_3': 0.56, 'cond_1pl': 0.38,
  'cond_2pl': 0.36,
  'imp_2sg': 0.52, 'imp_1pl': 0.34, 'imp_2pl': 0.46,
  'inf': 1.00
};

const CEFR_PRIOR = { A1: 1.00, A2: 0.97, B1: 0.93, 'B2+': 0.88 };

/* ====================================================================
 * 2. Nominal paradigms
 *
 * Each paradigm maps a slot name (case_number) to the ending that is
 * glued onto the STEM. The stem is the lemma with `lemmaEnd` removed.
 * `soft:` lists slots whose ending triggers t/d palatalisation.
 * `alt:`  lists extra accepted endings for a slot (variation, or forms
 *         I am not fully sure about -- over-generating is harmless in an
 *         analyser, under-generating is not).
 * ==================================================================== */

const NOUN_PARADIGMS = {

  /* --- 1st declension, masculine ------------------------------------ */

  /* vyras 'man', namas 'house', darbas 'work' */
  n1as: {
    decl: 1, gender: 'm', lemmaEnd: 'as',
    e: {
      nom_sg: 'as', gen_sg: 'o', dat_sg: 'ui', acc_sg: 'ą', ins_sg: 'u',
      loc_sg: 'e', voc_sg: 'e',
      nom_pl: 'ai', gen_pl: 'ų', dat_pl: 'ams', acc_pl: 'us',
      ins_pl: 'ais', loc_pl: 'uose', voc_pl: 'ai'
    },
    /* Personal names take -ai in the vocative (Jonas -> Jonai); common
     * nouns take -e (vyras -> vyre). Both are accepted here.
     * A stem in -j- has a soft locative: vėjas -> vėjyje. */
    alt: { voc_sg: ['ai', 'au'], loc_sg: ['yje'] }
  },

  /* brolis 'brother', vilkas? no -- e.g. brolis, kelis, svetys-type -is */
  n1is: {
    decl: 1, gender: 'm', lemmaEnd: 'is',
    e: {
      nom_sg: 'is', gen_sg: 'io', dat_sg: 'iui', acc_sg: 'į', ins_sg: 'iu',
      loc_sg: 'yje', voc_sg: 'i',
      nom_pl: 'iai', gen_pl: 'ių', dat_pl: 'iams', acc_pl: 'ius',
      ins_pl: 'iais', loc_pl: 'iuose', voc_pl: 'iai'
    },
    /* medis -> medzio, medziui, medziai; paukstis -> pauksciui, pauksciai.
     * The palatalisation hits every ending that starts with -i- plus a
     * vowel, but not -is, -i, -yje: medis, medi, medyje stay hard. */
    soft: ['gen_sg', 'dat_sg', 'ins_sg', 'nom_pl', 'gen_pl', 'dat_pl',
           'acc_pl', 'ins_pl', 'loc_pl', 'voc_pl'],
    jAbsorb: true,
    alt: { voc_sg: ['y'] }
  },

  /* arklys 'horse', gaidys 'rooster'. Identical to n1is except nom/voc sg. */
  n1ys: {
    decl: 1, gender: 'm', lemmaEnd: 'ys',
    e: {
      nom_sg: 'ys', gen_sg: 'io', dat_sg: 'iui', acc_sg: 'į', ins_sg: 'iu',
      loc_sg: 'yje', voc_sg: 'y',
      nom_pl: 'iai', gen_pl: 'ių', dat_pl: 'iams', acc_pl: 'ius',
      ins_pl: 'iais', loc_pl: 'iuose', voc_pl: 'iai'
    },
    soft: ['gen_sg', 'dat_sg', 'ins_sg', 'nom_pl', 'gen_pl', 'dat_pl',
           'acc_pl', 'ins_pl', 'loc_pl', 'voc_pl'],
    jAbsorb: true
  },

  /* kelias 'road', svečias 'guest'. Soft ja-stem of the 1st declension. */
  n1ias: {
    decl: 1, gender: 'm', lemmaEnd: 'ias',
    e: {
      nom_sg: 'ias', gen_sg: 'io', dat_sg: 'iui', acc_sg: 'ią', ins_sg: 'iu',
      loc_sg: 'yje', voc_sg: 'y',
      nom_pl: 'iai', gen_pl: 'ių', dat_pl: 'iams', acc_pl: 'ius',
      ins_pl: 'iais', loc_pl: 'iuose', voc_pl: 'iai'
    },
    soft: ['gen_sg', 'dat_sg', 'ins_sg', 'nom_pl', 'gen_pl', 'dat_pl',
           'acc_pl', 'ins_pl', 'loc_pl', 'voc_pl'],
    jAbsorb: true,
    alt: { voc_sg: ['iau'], loc_sg: ['iuje'] }
  },

  /* --- 2nd declension ----------------------------------------------- */

  /* ranka 'hand', diena 'day', knyga 'book'. Feminine, but a handful of
   * masculine nouns use it too, so gender comes from the lexicon. */
  n2a: {
    decl: 2, gender: 'f', lemmaEnd: 'a',
    e: {
      nom_sg: 'a', gen_sg: 'os', dat_sg: 'ai', acc_sg: 'ą', ins_sg: 'a',
      loc_sg: 'oje', voc_sg: 'a',
      nom_pl: 'os', gen_pl: 'ų', dat_pl: 'oms', acc_pl: 'as',
      ins_pl: 'omis', loc_pl: 'ose', voc_pl: 'os'
    }
  },

  /* vyšnia 'cherry', valia 'will', marška-type soft a-stem. */
  n2ia: {
    decl: 2, gender: 'f', lemmaEnd: 'ia',
    e: {
      nom_sg: 'ia', gen_sg: 'ios', dat_sg: 'iai', acc_sg: 'ią', ins_sg: 'ia',
      loc_sg: 'ioje', voc_sg: 'ia',
      nom_pl: 'ios', gen_pl: 'ių', dat_pl: 'ioms', acc_pl: 'ias',
      ins_pl: 'iomis', loc_pl: 'iose', voc_pl: 'ios'
    },
    jAbsorb: true
  },

  /* katė 'cat', gatvė 'street'. Note the genitive plural -ių with
   * palatalisation: katė -> kačių, valandė-type -> ...                 */
  n2e: {
    decl: 2, gender: 'f', lemmaEnd: 'ė',
    e: {
      nom_sg: 'ė', gen_sg: 'ės', dat_sg: 'ei', acc_sg: 'ę', ins_sg: 'e',
      loc_sg: 'ėje', voc_sg: 'e',
      nom_pl: 'ės', gen_pl: 'ių', dat_pl: 'ėms', acc_pl: 'es',
      ins_pl: 'ėmis', loc_pl: 'ėse', voc_pl: 'ės'
    },
    soft: ['gen_pl']
  },

  /* --- 3rd declension (i-stems) -------------------------------------- */

  /* akis 'eye' (f), naktis 'night' (f). Dative singular -iai.
   * Genitive plural is idiosyncratic: akių but ausų, naktų, moterų.
   * The lexicon field `gpl` overrides it per lemma.                     */
  n3f: {
    decl: 3, gender: 'f', lemmaEnd: 'is',
    e: {
      nom_sg: 'is', gen_sg: 'ies', dat_sg: 'iai', acc_sg: 'į', ins_sg: 'imi',
      loc_sg: 'yje', voc_sg: 'ie',
      nom_pl: 'ys', gen_pl: 'ių', dat_pl: 'ims', acc_pl: 'is',
      ins_pl: 'imis', loc_pl: 'yse', voc_pl: 'ys'
    },
    soft: ['dat_sg', 'gen_pl'],
    alt: { gen_pl: ['ų'] }
  },

  /* dantis 'tooth' (m), vagis 'thief' (m). Differs from the feminine
   * only in the dative singular: dančiui, not dančiai. */
  n3m: {
    decl: 3, gender: 'm', lemmaEnd: 'is',
    e: {
      nom_sg: 'is', gen_sg: 'ies', dat_sg: 'iui', acc_sg: 'į', ins_sg: 'imi',
      loc_sg: 'yje', voc_sg: 'ie',
      nom_pl: 'ys', gen_pl: 'ių', dat_pl: 'ims', acc_pl: 'is',
      ins_pl: 'imis', loc_pl: 'yse', voc_pl: 'ys'
    },
    soft: ['dat_sg', 'gen_pl'],
    alt: { gen_pl: ['ų'] }
  },

  /* --- 4th declension (u-stems) -------------------------------------- */

  /* sūnus 'son', turgus 'market', lietus 'rain'. */
  n4us: {
    decl: 4, gender: 'm', lemmaEnd: 'us',
    e: {
      nom_sg: 'us', gen_sg: 'aus', dat_sg: 'ui', acc_sg: 'ų', ins_sg: 'umi',
      loc_sg: 'uje', voc_sg: 'au',
      nom_pl: 'ūs', gen_pl: 'ų', dat_pl: 'ums', acc_pl: 'us',
      ins_pl: 'umis', loc_pl: 'uose', voc_pl: 'ūs'
    }
  },

  /* profesorius, vaisius, skaičius. Singular is 4th declension, plural
   * is the soft 1st declension. Watch the clash: acc sg -ių equals
   * gen pl -ių, and nom sg -ius equals acc pl -ius.                     */
  n4ius: {
    decl: 4, gender: 'm', lemmaEnd: 'ius',
    e: {
      nom_sg: 'ius', gen_sg: 'iaus', dat_sg: 'iui', acc_sg: 'ių',
      ins_sg: 'iumi', loc_sg: 'iuje', voc_sg: 'iau',
      nom_pl: 'iai', gen_pl: 'ių', dat_pl: 'iams', acc_pl: 'ius',
      ins_pl: 'iais', loc_pl: 'iuose', voc_pl: 'iai'
    },
    jAbsorb: true
  },

  /* muziejus, pavojus, aliejus, tramvajus: a -j- stem of the 4th
   * declension. Singular like sunus, plural like the 1st declension
   * (muziejai, muziejams, muziejuose), because the -j- has already
   * done the work the -i- does elsewhere. */
  n4jus: {
    decl: 4, gender: 'm', lemmaEnd: 'us',
    e: {
      nom_sg: 'us', gen_sg: 'aus', dat_sg: 'ui', acc_sg: 'ų', ins_sg: 'umi',
      loc_sg: 'uje', voc_sg: 'au',
      nom_pl: 'ai', gen_pl: 'ų', dat_pl: 'ams', acc_pl: 'us',
      ins_pl: 'ais', loc_pl: 'uose', voc_pl: 'ai'
    }
  },

  /* --- 5th declension (n- and r-stems) -------------------------------
   * Here the lemma is NOT stem+ending: vanduo has the stem vanden-.
   * The lexicon gives the oblique stem explicitly in the `stem` field. */

  /* akmuo 'stone', vanduo 'water', ruduo 'autumn'. Stem in -en-. */
  n5en: {
    decl: 5, gender: 'm', lemmaEnd: 'uo', stemBased: true,
    e: {
      nom_sg: 'NOM', gen_sg: 's', dat_sg: 'iui', acc_sg: 'į', ins_sg: 'iu',
      loc_sg: 'yje', voc_sg: 'ie',
      nom_pl: 'ys', gen_pl: 'ų', dat_pl: 'ims', acc_pl: 'is',
      ins_pl: 'imis', loc_pl: 'yse', voc_pl: 'ys'
    },
    /* gen sg drops the -i- of the stem: akmen- + s -> akmens */
    genSgDrop: true
  },

  /* šuo 'dog'. Stem in -un-, and the instrumental singular is -imi. */
  n5un: {
    decl: 5, gender: 'm', lemmaEnd: 'uo', stemBased: true,
    e: {
      nom_sg: 'NOM', gen_sg: 's', dat_sg: 'iui', acc_sg: 'į', ins_sg: 'imi',
      loc_sg: 'yje', voc_sg: 'ie',
      nom_pl: 'ys', gen_pl: 'ų', dat_pl: 'ims', acc_pl: 'is',
      ins_pl: 'imis', loc_pl: 'yse', voc_pl: 'ys'
    },
    genSgDrop: false,
    alt: { voc_sg: ['iau'] }
  },

  /* sesuo 'sister', duktė 'daughter'. Feminine r-stems. Dative singular
   * is -iai (feminine), unlike the -en- masculines.
   * UNSURE: the instrumental singular is given as both seserimi and
   * seseria in the sources I checked; both are accepted below.          */
  n5er: {
    decl: 5, gender: 'f', lemmaEnd: '', stemBased: true,
    e: {
      nom_sg: 'NOM', gen_sg: 's', dat_sg: 'iai', acc_sg: 'į', ins_sg: 'imi',
      loc_sg: 'yje', voc_sg: 'ie',
      nom_pl: 'ys', gen_pl: 'ų', dat_pl: 'ims', acc_pl: 'is',
      ins_pl: 'imis', loc_pl: 'yse', voc_pl: 'ys'
    },
    genSgDrop: false,
    alt: { ins_sg: ['ia'] }
  }
};

/* ====================================================================
 * 3. Adjective paradigms
 *
 * Endings are listed masculine singular, masculine plural, feminine
 * singular, feminine plural -- in the fixed case order of CASES minus
 * the vocative (adjectives share the nominative in the vocative).
 * ==================================================================== */

const ADJ_PARADIGMS = {

  /* geras / gera 'good'; naujas / nauja 'new'. The commonest type. */
  a_as: {
    lemmaEnd: 'as', femLemmaEnd: 'a',
    m_sg: { nom: 'as', gen: 'o', dat: 'am', acc: 'ą', ins: 'u', loc: 'ame' },
    m_pl: { nom: 'i', gen: 'ų', dat: 'iems', acc: 'us', ins: 'ais', loc: 'uose' },
    f_sg: { nom: 'a', gen: 'os', dat: 'ai', acc: 'ą', ins: 'a', loc: 'oje' },
    f_pl: { nom: 'os', gen: 'ų', dat: 'oms', acc: 'as', ins: 'omis', loc: 'ose' },
    /* The "neuter" (impersonal) form: Man gera. 'I feel good.' */
    neut: 'a',
    adv: 'ai'
  },

  /* žalias / žalia 'green'; tuščias / tuščia 'empty'. The soft (ja-stem)
   * counterpart of geras. Note that the masculine nominative and dative
   * plural go back to the hard stem: tuščias -> tušti, tuštiems. */
  a_ias: {
    lemmaEnd: 'ias', femLemmaEnd: 'ia',
    m_sg: { nom: 'ias', gen: 'io', dat: 'iam', acc: 'ią', ins: 'iu', loc: 'iame' },
    m_pl: { nom: 'i', gen: 'ių', dat: 'iems', acc: 'ius', ins: 'iais', loc: 'iuose' },
    f_sg: { nom: 'ia', gen: 'ios', dat: 'iai', acc: 'ią', ins: 'ia', loc: 'ioje' },
    f_pl: { nom: 'ios', gen: 'ių', dat: 'ioms', acc: 'ias', ins: 'iomis', loc: 'iose' },
    neut: 'ia',
    adv: 'iai'
  },

  /* gražus / graži 'beautiful'; sunkus / sunki 'heavy, difficult'. */
  a_us: {
    lemmaEnd: 'us', femLemmaEnd: 'i',
    m_sg: { nom: 'us', gen: 'aus', dat: 'iam', acc: 'ų', ins: 'iu', loc: 'iame' },
    m_pl: { nom: 'ūs', gen: 'ių', dat: 'iems', acc: 'ius', ins: 'iais', loc: 'iuose' },
    f_sg: { nom: 'i', gen: 'ios', dat: 'iai', acc: 'ią', ins: 'ia', loc: 'ioje' },
    f_pl: { nom: 'ios', gen: 'ių', dat: 'ioms', acc: 'ias', ins: 'iomis', loc: 'iose' },
    neut: 'u',
    adv: 'iai'
  },

  /* didelis / didelė 'big'. Masculine nominative plural is -i: dideli. */
  a_is: {
    lemmaEnd: 'is', femLemmaEnd: 'ė',
    m_sg: { nom: 'is', gen: 'io', dat: 'iam', acc: 'į', ins: 'iu', loc: 'iame' },
    m_pl: { nom: 'i', gen: 'ių', dat: 'iems', acc: 'ius', ins: 'iais', loc: 'iuose' },
    f_sg: { nom: 'ė', gen: 'ės', dat: 'ei', acc: 'ę', ins: 'e', loc: 'ėje' },
    f_pl: { nom: 'ės', gen: 'ių', dat: 'ėms', acc: 'es', ins: 'ėmis', loc: 'ėse' },
    neut: 'u',
    adv: 'iai'
  },

  /* medinis / medinė 'wooden'; the -inis sub-type takes -iai in the
   * masculine nominative plural (mediniai), not -i.
   * UNSURE: I kept the rest of the plural identical to a_is and also
   * accept the noun-like -iams/-iais, so analysis never misses. */
  a_inis: {
    lemmaEnd: 'is', femLemmaEnd: 'ė',
    m_sg: { nom: 'is', gen: 'io', dat: 'iam', acc: 'į', ins: 'iu', loc: 'iame' },
    m_pl: { nom: 'iai', gen: 'ių', dat: 'iems', acc: 'ius', ins: 'iais', loc: 'iuose' },
    f_sg: { nom: 'ė', gen: 'ės', dat: 'ei', acc: 'ę', ins: 'e', loc: 'ėje' },
    f_pl: { nom: 'ės', gen: 'ių', dat: 'ėms', acc: 'es', ins: 'ėmis', loc: 'ėse' },
    altm_pl: { nom: ['i'], dat: ['iams'] },
    neut: 'u',
    adv: 'iai'
  }
};

/* The pronominal (definite) adjective: gerasis / geroji 'the good one'.
 * Built on the same stem. These are literal suffixes, not stem+ending
 * combinations, because the second half is a frozen pronoun. */
const ADJ_DEFINITE = {
  a_as: {
    m_sg: { nom: 'asis', gen: 'ojo', dat: 'ajam', acc: 'ąjį', ins: 'uoju', loc: 'ajame' },
    m_pl: { nom: 'ieji', gen: 'ųjų', dat: 'iesiems', acc: 'uosius', ins: 'aisiais', loc: 'uosiuose' },
    f_sg: { nom: 'oji', gen: 'osios', dat: 'ajai', acc: 'ąją', ins: 'ąja', loc: 'ojoje' },
    f_pl: { nom: 'osios', gen: 'ųjų', dat: 'osioms', acc: 'ąsias', ins: 'osiomis', loc: 'osiose' }
  },
  a_us: {
    m_sg: { nom: 'usis', gen: 'iojo', dat: 'iajam', acc: 'ųjį', ins: 'iuoju', loc: 'iajame' },
    m_pl: { nom: 'ieji', gen: 'iųjų', dat: 'iesiems', acc: 'iuosius', ins: 'iaisiais', loc: 'iuosiuose' },
    f_sg: { nom: 'ioji', gen: 'iosios', dat: 'iajai', acc: 'iąją', ins: 'iąja', loc: 'iojoje' },
    f_pl: { nom: 'iosios', gen: 'iųjų', dat: 'iosioms', acc: 'iąsias', ins: 'iosiomis', loc: 'iosiose' }
  },
  a_is: {
    m_sg: { nom: 'ysis', gen: 'iojo', dat: 'iajam', acc: 'įjį', ins: 'iuoju', loc: 'iajame' },
    m_pl: { nom: 'ieji', gen: 'iųjų', dat: 'iesiems', acc: 'iuosius', ins: 'iaisiais', loc: 'iuosiuose' },
    f_sg: { nom: 'ėji', gen: 'ėsios', dat: 'ėjai', acc: 'ėją', ins: 'ėja', loc: 'ėjoje' },
    f_pl: { nom: 'ėsios', gen: 'ėsiųjų', dat: 'ėsioms', acc: 'ąsias', ins: 'ėsiomis', loc: 'ėsiose' }
  }
};
ADJ_DEFINITE.a_inis = ADJ_DEFINITE.a_is;
/* zalias -> zaliasis, zalioji: same shape as gerasis on a soft stem. */
ADJ_DEFINITE.a_ias = {
  m_sg: { nom: 'iasis', gen: 'iojo', dat: 'iajam', acc: 'iąjį', ins: 'iuoju', loc: 'iajame' },
  m_pl: { nom: 'ieji', gen: 'iųjų', dat: 'iesiems', acc: 'iuosius', ins: 'iaisiais', loc: 'iuosiuose' },
  f_sg: { nom: 'ioji', gen: 'iosios', dat: 'iajai', acc: 'iąją', ins: 'iąja', loc: 'iojoje' },
  f_pl: { nom: 'iosios', gen: 'iųjų', dat: 'iosioms', acc: 'iąsias', ins: 'iosiomis', loc: 'iosiose' }
};

/* ====================================================================
 * 4. Verb morphology
 *
 * A Lithuanian verb is fully described by three principal parts:
 *   infinitive, 3rd person present, 3rd person past.
 *      dirbti, dirba, dirbo      -- 1st conjugation
 *      mylėti, myli, mylėjo      -- 2nd conjugation
 *      rašyti,  rašo, rašė       -- 3rd conjugation
 * Everything else below is derived from those three.
 *
 * Stems used:
 *   infStem  = infinitive minus -ti / -tis        (dirb-)
 *   presStem = 3sg present minus its vowel        (dirb-)
 *   pastStem = 3sg past minus its vowel           (dirb-)
 *   futBase  = futureBase(infStem)                (dirbs-)
 * ==================================================================== */

/* Conjugation is read off the 3rd person present vowel. */
function conjOf(pres3) {
  if (endsWith(pres3, 'a')) return 1;
  if (endsWith(pres3, 'o')) return 3;
  if (endsWith(pres3, 'i')) return 2;
  return 1;
}

/* Personal endings, indexed [tense][conj]. The order in each array is
 * 1sg, 2sg, 3 (both numbers), 1pl, 2pl. Lithuanian has no separate 3pl. */
const PRES_ENDINGS = {
  1: ['u', 'i', 'a', 'ame', 'ate'],
  2: ['iu', 'i', 'i', 'ime', 'ite'],
  3: ['au', 'ai', 'o', 'ome', 'ote']
};

/* Past endings. The class is decided by the vowel of the 3rd person:
 *   -o  past  (dirbo)  -> PAST_O
 *   -ė  past  (matė)   -> PAST_E, and the 1sg softens: mat- -> mačiau */
const PAST_O = ['au', 'ai', 'o', 'ome', 'ote'];
const PAST_E = ['iau', 'ei', 'ė', 'ėme', 'ėte'];

const FUT_ENDINGS = ['iu', 'i', '', 'ime', 'ite'];
const FREQ_ENDINGS = ['davau', 'davai', 'davo', 'davome', 'davote'];
/* The 1pl/2pl conditional has two accepted shapes; both are listed. */
const COND_ENDINGS = ['čiau', 'tum', 'tų', 'tume', 'tute'];
const COND_ALT = { 1: ['tumei'], 3: ['tumėme'], 4: ['tumėte'] };
const IMP_ENDINGS = ['k', null, null, 'kime', 'kite'];
/* The imperative has no 1st singular and no 3rd person, so its slots do
 * not line up with PERSON_SLOT: index 0 is the 2nd singular. */
const IMP_PERSON = ['2sg', null, null, '1pl', '2pl'];

/* Reflexive counterparts. Same slot order. */
const PRES_REFL = {
  1: ['uosi', 'iesi', 'asi', 'amės', 'atės'],
  2: ['iuosi', 'iesi', 'isi', 'imės', 'itės'],
  3: ['ausi', 'aisi', 'osi', 'omės', 'otės']
};
const PAST_O_REFL = ['ausi', 'aisi', 'osi', 'omės', 'otės'];
const PAST_E_REFL = ['iausi', 'eisi', 'ėsi', 'ėmės', 'ėtės'];
const FUT_REFL = ['iuosi', 'iesi', 'is', 'imės', 'itės'];
const FREQ_REFL = ['davausi', 'davaisi', 'davosi', 'davomės', 'davotės'];
const COND_REFL = ['čiausi', 'tumeisi', 'tųsi', 'tumėmės', 'tumėtės'];
const IMP_REFL = ['kis', null, null, 'kimės', 'kitės'];

const PERSON_SLOT = ['1sg', '2sg', '3', '1pl', '2pl'];

/* --------------------------------------------------------------------
 * Participles
 *
 * Lithuanian has an unusually rich participle system; these are the
 * four you actually meet in ordinary prose, plus the two adverbials.
 *
 *  present active   dirbantis / dirbąs, dirbanti   "working"
 *  past active      dirbęs, dirbusi                "having worked"
 *  past passive     dirbtas, dirbta                "worked, done"
 *  present passive  dirbamas, dirbama              "being worked"
 *  half-participle  dirbdamas, dirbdama            "while working" (same subject)
 *  gerund           dirbant, dirbus                "while/after working" (any subject)
 * ------------------------------------------------------------------ */

/* The present active participle is built on presStem + -an-/-in-.
 * Note the mixed stem: -tiems but -cius. That is not a typo; the
 * palatalised c-caron appears only before -i + back vowel. */
const PART_PRES_SUFFIX = {
  m_sg: { nom: 'tis', gen: 'čio', dat: 'čiam', acc: 'tį', ins: 'čiu', loc: 'čiame' },
  m_pl: { nom: 'tys', gen: 'čių', dat: 'tiems', acc: 'čius', ins: 'čiais', loc: 'čiuose' },
  f_sg: { nom: 'ti', gen: 'čios', dat: 'čiai', acc: 'čią', ins: 'čia', loc: 'čioje' },
  f_pl: { nom: 'čios', gen: 'čių', dat: 'čioms', acc: 'čias', ins: 'čiomis', loc: 'čiose' }
};

/* The short (older, still very common) present active participle:
 * dirbąs / dirbą, mylįs / mylį. Built straight on presStem. */
const PART_PRES_SHORT = { 1: ['ąs', 'ą'], 2: ['įs', 'į'], 3: ['ąs', 'ą'] };

/* Past active participle, built on pastStem. */
const PART_PAST_SUFFIX = {
  m_sg: { nom: 'ęs', gen: 'usio', dat: 'usiam', acc: 'usį', ins: 'usiu', loc: 'usiame' },
  m_pl: { nom: 'ę', gen: 'usių', dat: 'usiems', acc: 'usius', ins: 'usiais', loc: 'usiuose' },
  f_sg: { nom: 'usi', gen: 'usios', dat: 'usiai', acc: 'usią', ins: 'usia', loc: 'usioje' },
  f_pl: { nom: 'usios', gen: 'usių', dat: 'usioms', acc: 'usias', ins: 'usiomis', loc: 'usiose' }
};

/* Past passive participle: infStem + -tas, declined like the adjective
 * geras. Present passive: 3sg present + -mas (dirbamas, matomas,
 * mylimas), also declined like geras. Both are generated through the
 * a_as adjective paradigm rather than listed here. */

/* --------------------------------------------------------------------
 * Prefixes and particles
 *
 * Prefixed verbs are real, separate lemmas (rašyti 'write' vs parašyti
 * 'write down, finish writing'), so the analyser reports the prefixed
 * infinitive as the lemma. The particles ne-, ne-be-, te-, te-be-, be-
 * are NOT part of the lemma; they are reported as flags.
 * ------------------------------------------------------------------ */

/* Derivational verbal prefixes, longest first so matching is greedy. */
const VERB_PREFIXES = [
  'pasi', 'nusi', 'susi', 'išsi', 'atsi', 'apsi', 'užsi', 'persi', 'prisi',
  'prasi', 'parsi', 'įsi',
  'api', 'ati', 'par', 'per', 'pra', 'pri', 'pro', 'ant',
  'ap', 'at', 'iš', 'nu', 'pa', 'su', 'už', 'į', 'da'
];

/* Preverbal particles. Order matters: the longest string wins.
 *   ne-    negation                       nedirba   'does not work'
 *   nebe-  'no longer'                    nebedirba
 *   te-    'only / let him'               tedirba   'let him work'
 *   tebe-  'still'                        tebedirba
 *   be-    continuative, also in gerunds  bedirbdamas
 *   besi-  continuative + reflexive       besimokantis
 * They stack before a derivational prefix: ne-pa-rašė -> neparašė. */
const VERB_PARTICLES = [
  { p: 'nebe', neg: true, asp: 'no longer' },
  { p: 'tebe', asp: 'still' },
  { p: 'nesi', neg: true, refl: true },
  { p: 'besi', asp: 'continuative', refl: true },
  { p: 'tesi', asp: 'only', refl: true },
  { p: 'ne', neg: true },
  { p: 'te', asp: 'only / permissive' },
  { p: 'be', asp: 'continuative' }
];

/* --------------------------------------------------------------------
 * The small set of verbs whose stems cannot be derived by rule.
 * Each entry overrides individual slots of the generated paradigm.
 * ------------------------------------------------------------------ */
const VERB_OVERRIDES = {
  /* 'to be' -- suppletive present, and a future 3sg "bus", not "būs". */
  'būti': {
    pres_1sg: 'esu', pres_2sg: 'esi', pres_3: 'yra',
    pres_1pl: 'esame', pres_2pl: 'esate',
    fut_3: 'bus',
    /* the short present participle is esąs/esanti, not būsantis */
    extra: ['esąs', 'esanti', 'esą', 'esantis', 'esančios', 'esant',
            'nėra', 'tėra', 'tebėra', 'nebėra', 'tebuvo', 'tebus',
            'būtų', 'esą']
  },
  /* 'to go' -- present stem ein-, past ej- */
  'eiti': { extra: ['einant', 'ėjęs', 'ėjusi'] },
  /* 'to give' -- present duod-, past dav- */
  'duoti': { extra: [] },
  /* 'to put' -- present ded-, past dėj- */
  'dėti': { extra: [] },
  /* 'to get' -- present gaun-, past gav- */
  'gauti': { extra: [] },
  /* 'to find' -- present rand-, past rad- */
  'rasti': { extra: [] }
};

/* ====================================================================
 * 5. Closed classes
 *
 * Pronouns and the low numerals are small and irregular, so they are
 * listed form by form rather than generated. Each block is written as
 * six space-separated forms in the fixed order
 *      nom gen dat acc ins loc
 * and "-" marks a gap. Block keys are m_sg, m_pl, f_sg, f_pl and
 * c_sg / c_pl for the common-gender personal pronouns.
 * ==================================================================== */

const PRONOUN_TABLE = [
  /* --- personal --- */
  ['aš', 'I', 'pers', { c_sg: 'aš manęs man mane manimi manyje' }],
  ['tu', 'you (sg)', 'pers', { c_sg: 'tu tavęs tau tave tavimi tavyje' }],
  ['jis', 'he, it', 'pers', {
    m_sg: 'jis jo jam jį juo jame',
    m_pl: 'jie jų jiems juos jais juose' }],
  ['ji', 'she, it', 'pers', {
    f_sg: 'ji jos jai ją ja joje',
    f_pl: 'jos jų joms jas jomis jose' }],
  ['mes', 'we', 'pers', { c_pl: 'mes mūsų mums mus mumis mumyse' }],
  ['jūs', 'you (pl/polite)', 'pers', { c_pl: 'jūs jūsų jums jus jumis jumyse' }],
  /* reflexive: no nominative, used for all persons */
  ['savęs', 'oneself', 'refl', { c_sg: '- savęs sau save savimi savyje' }],

  /* --- demonstrative --- */
  ['tas', 'that', 'dem', {
    m_sg: 'tas to tam tą tuo tame',
    m_pl: 'tie tų tiems tuos tais tuose',
    f_sg: 'ta tos tai tą ta toje',
    f_pl: 'tos tų toms tas tomis tose' }],
  ['šis', 'this', 'dem', {
    m_sg: 'šis šio šiam šį šiuo šiame',
    m_pl: 'šie šių šiems šiuos šiais šiuose',
    f_sg: 'ši šios šiai šią šia šioje',
    f_pl: 'šios šių šioms šias šiomis šiose' }],
  ['anas', 'that one over there', 'dem', {
    m_sg: 'anas ano anam aną anuo aname',
    m_pl: 'anie anų aniems anuos anais anuose',
    f_sg: 'ana anos anai aną ana anoje',
    f_pl: 'anos anų anoms anas anomis anose' }],

  /* --- interrogative / relative --- */
  ['kas', 'who, what', 'int', { c_sg: 'kas ko kam ką kuo kame' }],
  ['kuris', 'which, who (relative)', 'rel', {
    m_sg: 'kuris kurio kuriam kurį kuriuo kuriame',
    m_pl: 'kurie kurių kuriems kuriuos kuriais kuriuose',
    f_sg: 'kuri kurios kuriai kurią kuria kurioje',
    f_pl: 'kurios kurių kurioms kurias kuriomis kuriose' }],
  ['koks', 'what kind of', 'int', {
    m_sg: 'koks kokio kokiam kokį kokiu kokiame',
    m_pl: 'kokie kokių kokiems kokius kokiais kokiuose',
    f_sg: 'kokia kokios kokiai kokią kokia kokioje',
    f_pl: 'kokios kokių kokioms kokias kokiomis kokiose' }],
  ['toks', 'such, that kind of', 'dem', {
    m_sg: 'toks tokio tokiam tokį tokiu tokiame',
    m_pl: 'tokie tokių tokiems tokius tokiais tokiuose',
    f_sg: 'tokia tokios tokiai tokią tokia tokioje',
    f_pl: 'tokios tokių tokioms tokias tokiomis tokiose' }],
  ['joks', 'no, none (adj)', 'neg', {
    m_sg: 'joks jokio jokiam jokį jokiu jokiame',
    m_pl: 'jokie jokių jokiems jokius jokiais jokiuose',
    f_sg: 'jokia jokios jokiai jokią jokia jokioje',
    f_pl: 'jokios jokių jokioms jokias jokiomis jokiose' }],

  /* --- indefinite / quantifying --- */
  ['niekas', 'nobody, nothing', 'neg', { c_sg: 'niekas nieko niekam nieką niekuo niekame' }],
  ['viskas', 'everything', 'indef', { c_sg: 'viskas visko viskam viską viskuo viskame' }],
  ['kažkas', 'someone, something', 'indef', { c_sg: 'kažkas kažko kažkam kažką kažkuo kažkame' }],
  ['pats', 'oneself, the very', 'emph', {
    m_sg: 'pats paties pačiam patį pačiu pačiame',
    m_pl: 'patys pačių patiems pačius pačiais pačiuose',
    f_sg: 'pati pačios pačiai pačią pačia pačioje',
    f_pl: 'pačios pačių pačioms pačias pačiomis pačiose' }],
  ['visas', 'all, whole', 'quant', {
    m_sg: 'visas viso visam visą visu visame',
    m_pl: 'visi visų visiems visus visais visuose',
    f_sg: 'visa visos visai visą visa visoje',
    f_pl: 'visos visų visoms visas visomis visose' }],
  ['kiekvienas', 'each, every', 'quant', {
    m_sg: 'kiekvienas kiekvieno kiekvienam kiekvieną kiekvienu kiekviename',
    m_pl: 'kiekvieni kiekvienų kiekvieniems kiekvienus kiekvienais kiekvienuose',
    f_sg: 'kiekviena kiekvienos kiekvienai kiekvieną kiekviena kiekvienoje',
    f_pl: 'kiekvienos kiekvienų kiekvienoms kiekvienas kiekvienomis kiekvienose' }],
  ['kitas', 'other, another, next', 'quant', {
    m_sg: 'kitas kito kitam kitą kitu kitame',
    m_pl: 'kiti kitų kitiems kitus kitais kituose',
    f_sg: 'kita kitos kitai kitą kita kitoje',
    f_pl: 'kitos kitų kitoms kitas kitomis kitose' }],
  ['keli', 'a few, several', 'quant', {
    m_pl: 'keli kelių keliems kelis keliais keliuose',
    f_pl: 'kelios kelių kelioms kelias keliomis keliose' }],
  ['kai kas', 'some people, something', 'indef', { c_sg: '- - - - - -' }]
];

/* Indeclinable possessives. jo / jos / jų double as the genitive of the
 * personal pronouns, which is exactly why they look like possessives. */
const POSSESSIVES = [
  ['mano', 'my'], ['tavo', 'your (sg)'], ['savo', "one's own"],
  ['jo', 'his, its'], ['jos', 'her, its'], ['mūsų', 'our'],
  ['jūsų', 'your (pl/polite)'], ['jų', 'their']
];

/* ====================================================================
 * 6. Numerals
 *
 * Case government of the counted noun -- the thing learners get wrong:
 *   1            agrees in case and number        vienas vyras
 *   2-9          agrees, plural                   trys vyrai
 *   10, 11-19,
 *   20,30..90,
 *   100, 1000    GENITIVE PLURAL                  dešimt vyrų
 *   21, 32 ...   the last digit decides           dvidešimt vienas vyras
 * ==================================================================== */

const NUMERAL_TABLE = [
  ['vienas', 1, 'agree', {
    m_sg: 'vienas vieno vienam vieną vienu viename',
    m_pl: 'vieni vienų vieniems vienus vienais vienuose',
    f_sg: 'viena vienos vienai vieną viena vienoje',
    f_pl: 'vienos vienų vienoms vienas vienomis vienose' }],
  ['du', 2, 'agree', {
    m_pl: 'du dviejų dviem du dviem dviejuose',
    f_pl: 'dvi dviejų dviem dvi dviem dviejose' }],
  ['trys', 3, 'agree', {
    m_pl: 'trys trijų trims tris trimis trijuose',
    f_pl: 'trys trijų trims tris trimis trijose' }],
  ['keturi', 4, 'agree', {
    m_pl: 'keturi keturių keturiems keturis keturiais keturiuose',
    f_pl: 'keturios keturių keturioms keturias keturiomis keturiose' }],
  ['penki', 5, 'agree', {
    m_pl: 'penki penkių penkiems penkis penkiais penkiuose',
    f_pl: 'penkios penkių penkioms penkias penkiomis penkiose' }],
  ['šeši', 6, 'agree', {
    m_pl: 'šeši šešių šešiems šešis šešiais šešiuose',
    f_pl: 'šešios šešių šešioms šešias šešiomis šešiose' }],
  ['septyni', 7, 'agree', {
    m_pl: 'septyni septynių septyniems septynis septyniais septyniuose',
    f_pl: 'septynios septynių septynioms septynias septyniomis septyniose' }],
  ['aštuoni', 8, 'agree', {
    m_pl: 'aštuoni aštuonių aštuoniems aštuonis aštuoniais aštuoniuose',
    f_pl: 'aštuonios aštuonių aštuonioms aštuonias aštuoniomis aštuoniose' }],
  ['devyni', 9, 'agree', {
    m_pl: 'devyni devynių devyniems devynis devyniais devyniuose',
    f_pl: 'devynios devynių devynioms devynias devyniomis devyniose' }]
];

/* Indeclinable (in practice) numerals that force the genitive plural. */
const NUMERAL_FLAT = [
  ['dešimt', 10], ['vienuolika', 11], ['dvylika', 12], ['trylika', 13],
  ['keturiolika', 14], ['penkiolika', 15], ['šešiolika', 16],
  ['septyniolika', 17], ['aštuoniolika', 18], ['devyniolika', 19],
  ['dvidešimt', 20], ['trisdešimt', 30], ['keturiasdešimt', 40],
  ['penkiasdešimt', 50], ['šešiasdešimt', 60], ['septyniasdešimt', 70],
  ['aštuoniasdešimt', 80], ['devyniasdešimt', 90],
  ['šimtas', 100], ['du šimtai', 200], ['trys šimtai', 300],
  ['keturi šimtai', 400], ['penki šimtai', 500], ['šeši šimtai', 600],
  ['septyni šimtai', 700], ['aštuoni šimtai', 800], ['devyni šimtai', 900],
  ['tūkstantis', 1000], ['milijonas', 1000000]
];

/* The teens decline like 2nd-declension -a nouns (vienuolika,
 * vienuolikos, vienuolikai, vienuoliką, vienuolika, vienuolikoje) and
 * still take the genitive plural. Those forms are generated. */

/* ====================================================================
 * 7. Prepositions and the case they govern
 *
 * This is the single most useful table in the file for a reading tool:
 * it is what lets the analyser say WHY a given ending is there.
 * Format: [preposition, [cases], gloss, note]
 * When a preposition has two cases, the meaning changes with the case.
 * ==================================================================== */

const PREPOSITIONS = [
  /* --- genitive --- */
  ['be', ['gen'], 'without', 'be pinigų = without money'],
  ['dėl', ['gen'], 'because of, about', 'dėl tavęs = because of you'],
  ['iki', ['gen'], 'until, up to', 'iki ryto = until morning'],
  ['ligi', ['gen'], 'until, up to', 'older variant of iki'],
  ['iš', ['gen'], 'from, out of', 'iš namų = from home'],
  ['nuo', ['gen'], 'from, since', 'nuo pirmadienio = from Monday'],
  ['prie', ['gen'], 'near, at, by', 'prie stalo = at the table'],
  ['ant', ['gen'], 'on, onto', 'ant stalo = on the table'],
  ['virš', ['gen'], 'above', 'virš miesto = above the city'],
  ['tarp', ['gen'], 'between, among', 'tarp mūsų = between us'],
  ['šalia', ['gen'], 'beside, next to', 'šalia manęs = next to me'],
  ['vietoj', ['gen'], 'instead of', 'vietoj kavos = instead of coffee'],
  ['link', ['gen'], 'towards', 'namų link = towards home'],
  ['anot', ['gen'], 'according to (a person)', 'anot jo = according to him'],
  ['pagal', ['acc'], 'according to, along', 'pagal sutartį = under the contract'],
  ['anapus', ['gen'], 'on the other side of', ''],
  ['šiapus', ['gen'], 'on this side of', ''],
  ['išilgai', ['gen'], 'along', ''],
  ['nepaisant', ['gen'], 'in spite of', ''],
  ['dėka', ['gen'], 'thanks to', 'postposed: tavo dėka'],
  ['viduryje', ['gen'], 'in the middle of', ''],
  ['aplinkui', ['gen'], 'around', ''],

  /* --- accusative --- */
  ['į', ['acc'], 'into, to', 'į miestą = into town'],
  ['apie', ['acc'], 'about, around', 'apie darbą = about work'],
  ['pas', ['acc'], "to/at someone's", 'pas gydytoją = at the doctor'],
  ['per', ['acc'], 'through, across, during, within',
    'per savaitę = within a week'],
  ['prieš', ['acc'], 'before, against, ago', 'prieš metus = a year ago'],
  ['pro', ['acc'], 'past, through', 'pro langą = through the window'],
  ['palei', ['acc'], 'along, alongside', ''],
  ['aplink', ['acc'], 'around', 'aplink namą = around the house'],
  ['priešais', ['acc'], 'opposite, facing', ''],
  ['skersai', ['acc'], 'across', ''],

  /* --- instrumental --- */
  ['su', ['ins'], 'with (accompaniment)', 'su draugu = with a friend'],
  ['ties', ['ins'], 'at, by, level with', 'ties langu = by the window'],
  ['sulig', ['ins'], 'up to, as far as', ''],

  /* --- two cases, two meanings --- */
  ['po', ['ins', 'gen', 'acc'], 'under / after / around, each',
    'po stalu (ins) = under the table; po pietų (gen) = after lunch; ' +
    'po miestą (acc) = around the town; po du (acc) = two each'],
  ['už', ['gen', 'acc'], 'behind, beyond / for, in exchange for',
    'už namo (gen) = behind the house; už pinigus (acc) = for money'],
  ['prieš', ['acc'], 'before, against', ''],
  ['tarp', ['gen'], 'between', '']
];

/* ====================================================================
 * 8. Verb government
 *
 * Which case a verb puts its object in. The default for a transitive
 * verb is the accusative; the lists below are the ones that are not.
 * Each verb in the LEXICON also carries its own `gov` field, but these
 * groups are what you want to teach.
 * ==================================================================== */

const GOVERNMENT_GROUPS = {
  gen: {
    label: 'takes the genitive',
    why: 'verbs of wanting, asking, waiting, fearing and seeking put ' +
         'their object in the genitive',
    verbs: ['norėti', 'prašyti', 'ieškoti', 'laukti', 'klausti', 'reikėti',
            'trūkti', 'bijoti', 'tikėtis', 'siekti', 'klausytis', 'gailėtis',
            'atsisakyti', 'vengti', 'nekęsti', 'pasigesti', 'pavydėti',
            'geisti', 'mokytis', 'imtis', 'griebtis', 'laikytis', 'tikėtis']
  },
  dat: {
    label: 'takes the dative',
    why: 'verbs of helping, pleasing, telephoning, belonging and ' +
         'answering put their object in the dative',
    verbs: ['padėti', 'patikti', 'skambinti', 'atsakyti', 'dėkoti',
            'pritarti', 'vadovauti', 'priklausyti', 'trukdyti', 'atleisti',
            'pranešti', 'siūlyti', 'parodyti', 'pavykti', 'rūpėti',
            'reikėti', 'duoti', 'rašyti', 'sakyti', 'pasakyti', 'prieštarauti',
            'tarnauti', 'kenkti', 'skaudėti', 'pavykti', 'tikti']
  },
  ins: {
    label: 'takes the instrumental',
    why: 'verbs of using, being interested, boasting, becoming and ' +
         'complaining put their object in the instrumental',
    verbs: ['naudotis', 'domėtis', 'rūpintis', 'didžiuotis', 'tapti',
            'dirbti', 'tikėti', 'vadintis', 'skųstis', 'užsiimti',
            'kvepėti', 'džiaugtis', 'sirgti', 'važiuoti', 'remtis',
            'stebėtis', 'piktintis', 'dalintis', 'keistis']
  }
};

/* ====================================================================
 * 9. Case-assignment rules that are not about a single word
 * ==================================================================== */

const SYNTAX_RULES = [
  {
    id: 'gen-of-negation',
    label: 'genitive of negation',
    text: 'A negated transitive verb takes the genitive where the ' +
          'positive takes the accusative: matau knygą -> nematau knygos.'
  },
  {
    id: 'nera-gen',
    label: 'nera + genitive',
    text: '"There is no X" uses nera plus the genitive: nera laiko.'
  },
  {
    id: 'partitive-gen',
    label: 'partitive genitive',
    text: 'An indefinite quantity of something takes the genitive rather ' +
          'than the accusative: duok vandens "give (some) water", ' +
          'nupirk duonos "buy (some) bread".'
  },
  {
    id: 'numeral-gen-pl',
    label: 'numeral + genitive plural',
    text: 'From ten upwards (and 11-19, the tens, hundreds, thousands) ' +
          'the counted noun stands in the genitive plural: dešimt knygų, ' +
          'dvidešimt metų. Two to nine agree instead: trys knygos.'
  },
  {
    id: 'reikia-dat-gen',
    label: 'reikia + dative + genitive',
    text: 'The impersonal reikia puts the person in the dative and the ' +
          'thing needed in the genitive: man reikia pinigu.'
  },
  {
    id: 'ins-predicate',
    label: 'instrumental predicate',
    text: 'A role or profession after dirbti/tapti/buti stands in the ' +
          'instrumental: dirbu mokytoju "I work as a teacher".'
  },
  {
    id: 'time-acc',
    label: 'bare accusative of duration',
    text: 'Duration with no preposition uses the accusative: visa diena ' +
          '-> visa diena / visa diena dirbau.'
  }
];

/* Enclitic particles that are glued onto the end of a word.
 *   -gi   emphasis / contrast   kas -> kasgi "who on earth"
 *   -si   reflexive (handled in the verb engine)
 * Only -gi is stripped here; it attaches to almost anything. */
const ENCLITICS = ['gi'];

/* ====================================================================
 * 10. LEXICON -- nouns
 *
 * One line per lemma:   lemma | paradigm | CEFR | gloss | options
 *
 * paradigm  one of the keys of NOUN_PARADIGMS, or "irr" for a noun
 *           with an explicit form list in NOUN_IRREGULAR.
 * CEFR      my own guess at the band a learner meets the word in.
 * gloss     MY OWN TRANSLATION. Not taken from any dictionary; treat
 *           it as a hint, not an authority.
 * options   comma-separated key=value or bare flags:
 *             pl        plural-only noun (pluralia tantum)
 *             g=m|f     gender override (e.g. masculine 2nd declension)
 *             gpl=X     genitive plural ending, where it is not the
 *                       default for the paradigm (3rd declension is
 *                       idiosyncratic: akiu but ausu, nakciu but moteru)
 *             stem=X    oblique stem for the 5th declension
 *
 * To correct an entry, change the line. Nothing else depends on it.
 * ==================================================================== */

const LEX_NOUNS = [
/* --- her field: security, disinformation and municipal research ------
 * Added so the words she reads every day are lexicon-backed rather than
 * guessed off an ending. Glosses are hers/mine, not from a dictionary. */
'grėsmė|n2e|B1|threat',
'gynyba|n2a|B1|defence',
'poveikis|n1is|B1|influence, impact',
'dezinformacija|n2a|B1|disinformation',
'propaganda|n2a|B1|propaganda',
'melagiena|n2a|B1|fake news',
'naratyvas|n1as|B1|narrative',
'šaltinis|n1is|B1|source',
'patikimumas|n1as|B1|reliability',
'analizė|n2e|B1|analysis',
'imtis|n3f|B1|sample|gpl=ių',
'rodiklis|n1is|B1|indicator',
'vertinimas|n1as|B1|assessment',
'išvada|n2a|B1|conclusion, finding',
'prielaida|n2a|B1|assumption',
'santrauka|n2a|B1|summary',
'leidinys|n1ys|B1|publication',
'savivaldybė|n2e|B1|municipality',
'ministerija|n2a|B1|ministry',
'vyriausybė|n2e|B1|government',
'finansavimas|n1as|B1|funding',
'partnerystė|n2e|B1|partnership',
'kvietimas|n1as|B1|call, invitation',
'sąjunga|n2a|B1|union, alliance',
'sąjungininkas|n1as|B1|ally',
'pabėgėlis|n1is|B1|refugee',
'žvalgyba|n2a|B1|intelligence (agency)',
'atgrasymas|n1as|B1|deterrence',
'pažeidžiamumas|n1as|B1|vulnerability',
'kampanija|n2a|B1|campaign',
'įtaka|n2a|B1|influence',
'platforma|n2a|B1|platform',
'rinkimai|n1as|B1|election (plural only)|pl',
'institucija|n2a|B1|institution',
'komisija|n2a|B1|commission',
'elgsena|n2a|B1|behaviour',
'užsienis|n1is|B1|abroad, foreign parts',
'rinkėjas|n1as|B1|voter',
'tyrėjas|n1as|B1|researcher',
'sklaida|n2a|B1|spread, diffusion',


/* --- people, family, society ------------------------------------- */
'žmogus|irr|A1|person, human',
'vyras|n1as|A1|man; husband',
'moteris|n3f|A1|woman|gpl=ų',
'vaikas|n1as|A1|child',
'berniukas|n1as|A1|boy',
'mergaitė|n2e|A1|girl',
'mergina|n2a|A2|young woman, girlfriend',
'vaikinas|n1as|A2|young man, boyfriend',
'tėvas|n1as|A1|father',
'motina|n2a|A2|mother',
'mama|n2a|A1|mum',
'tėtis|n1is|A1|dad',
'tėvai|n1as|A1|parents|pl',
'sūnus|n4us|A1|son',
'duktė|n5er|A2|daughter|stem=dukter',
'dukra|n2a|A1|daughter',
'brolis|n1is|A1|brother',
'sesuo|n5er|A1|sister|stem=seser',
'senelis|n1is|A1|grandfather',
'senelė|n2e|A1|grandmother',
'močiutė|n2e|A2|granny',
'teta|n2a|A2|aunt',
'dėdė|n2e|A2|uncle|g=m',
'pusbrolis|n1is|A2|male cousin',
'pusseserė|n2e|A2|female cousin',
'anūkas|n1as|B1|grandson',
'žmona|n2a|A1|wife',
'šeima|n2a|A1|family',
'giminė|n2e|B1|relative; kin',
'draugas|n1as|A1|friend (m)',
'draugė|n2e|A1|friend (f)',
'draugystė|n2e|B1|friendship',
'kaimynas|n1as|A2|neighbour (m)',
'kaimynė|n2e|A2|neighbour (f)',
'svečias|n1ias|A2|guest',
'kūdikis|n1is|B1|baby',
'paauglys|n1ys|B1|teenager',
'jaunimas|n1as|B1|young people',
'vaikystė|n2e|B1|childhood',
'tauta|n2a|B1|nation, people',
'visuomenė|n2e|B2+|society',
'lietuvis|n1is|A1|Lithuanian (m)',
'lietuvė|n2e|A1|Lithuanian (f)',
'užsienietis|n1is|B1|foreigner',
'pilietis|n1is|B1|citizen',
'gyventojas|n1as|B1|inhabitant, resident',
'vardas|n1as|A1|first name',
'pavardė|n2e|A1|surname',
'pavadinimas|n1as|A2|name of a thing, title',
'amžius|n4ius|A2|age; century',
'gyvenimas|n1as|A1|life',
'mirtis|n3f|B1|death',

/* --- body, health ------------------------------------------------ */
'kūnas|n1as|A2|body',
'galva|n2a|A1|head',
'akis|n3f|A1|eye',
'ausis|n3f|A1|ear|gpl=ų',
'nosis|n3f|A1|nose',
'burna|n2a|A1|mouth',
'dantis|n3m|A1|tooth|gpl=ų',
'liežuvis|n1is|B1|tongue',
'veidas|n1as|A2|face',
'plaukas|n1as|A1|hair',
'ranka|n2a|A1|hand, arm',
'koja|n2a|A1|leg, foot',
'pirštas|n1as|A2|finger, toe',
'kaklas|n1as|A2|neck',
'petys|n1ys|B1|shoulder',
'nugara|n2a|A2|back',
'pilvas|n1as|A2|belly, stomach',
'širdis|n3f|A2|heart',
'kraujas|n1as|B1|blood',
'kaulas|n1as|B1|bone',
'oda|n2a|B1|skin',
'pėda|n2a|B1|foot',
'kelis|n1is|B1|knee',
'sveikata|n2a|A2|health',
'liga|n2a|A2|illness',
'ligonis|n1is|B1|patient, sick person',
'skausmas|n1as|A2|pain',
'vaistas|n1as|A2|medicine',
'vaistinė|n2e|A2|pharmacy',
'gydytojas|n1as|A1|doctor',
'ligoninė|n2e|A2|hospital',
'slaugytoja|n2a|B1|nurse (f)',
'sužeidimas|n1as|B2+|injury',
'gydymas|n1as|B1|treatment',
'jėga|n2a|B1|strength, force',

/* --- home and household ------------------------------------------ */
'namas|n1as|A1|house',
'namai|n1as|A1|home|pl',
'butas|n1as|A1|flat, apartment',
'kambarys|n1ys|A1|room',
'virtuvė|n2e|A1|kitchen',
'vonia|n2ia|A2|bathroom, bathtub',
'durys|n3f|A1|door|pl,gpl=ų',
'langas|n1as|A1|window',
'siena|n2a|A2|wall',
'grindys|n3f|B1|floor|pl,gpl=ų',
'lubos|n2a|B1|ceiling|pl',
'stogas|n1as|B1|roof',
'laiptai|n1as|B1|stairs|pl',
'raktas|n1as|A2|key',
'baldas|n1as|B1|piece of furniture',
'stalas|n1as|A1|table',
'kėdė|n2e|A1|chair',
'lova|n2a|A1|bed',
'spinta|n2a|A2|wardrobe, cupboard',
'lentyna|n2a|B1|shelf',
'kilimas|n1as|B1|carpet',
'veidrodis|n1is|B1|mirror',
'lempa|n2a|A2|lamp',
'puodas|n1as|B1|pot',
'lėkštė|n2e|A2|plate',
'šaukštas|n1as|A2|spoon',
'šakutė|n2e|A2|fork',
'peilis|n1is|A2|knife',
'puodelis|n1is|A1|cup',
'stiklinė|n2e|A2|drinking glass',
'butelis|n1is|A2|bottle',
'šaldytuvas|n1as|A2|fridge',
'viryklė|n2e|B1|cooker, stove',
'kiemas|n1as|B1|yard, courtyard',
'sodas|n1as|A2|garden',
'tvora|n2a|B2+|fence',
'garažas|n1as|B1|garage',
'daiktas|n1as|A2|thing, object',
'dėžė|n2e|A2|box',
'maišas|n1as|B1|bag, sack',
'krepšys|n1ys|A2|bag, basket',

/* --- food and drink ----------------------------------------------- */
'maistas|n1as|A1|food',
'duona|n2a|A1|bread',
'sūris|n1is|A1|cheese',
'sviestas|n1as|A2|butter',
'pienas|n1as|A1|milk',
'kiaušinis|n1is|A1|egg',
'mėsa|n2a|A1|meat',
'vištiena|n2a|A2|chicken (meat)',
'jautiena|n2a|B1|beef',
'kiauliena|n2a|B1|pork',
'žuvis|n3f|A1|fish|gpl=ų',
'bulvė|n2e|A1|potato',
'morka|n2a|A2|carrot',
'kopūstas|n1as|A2|cabbage',
'svogūnas|n1as|A2|onion',
'pomidoras|n1as|A1|tomato',
'agurkas|n1as|A1|cucumber',
'salotos|n2a|A2|salad|pl',
'daržovė|n2e|A2|vegetable',
'vaisius|n4ius|A1|fruit',
'obuolys|n1ys|A1|apple',
'kriaušė|n2e|A2|pear',
'bananas|n1as|A1|banana',
'apelsinas|n1as|A1|orange',
'citrina|n2a|A2|lemon',
'uoga|n2a|A2|berry',
'braškė|n2e|A2|strawberry',
'vynuogė|n2e|B1|grape',
'cukrus|n4us|A1|sugar',
'druska|n2a|A1|salt',
'pipiras|n1as|B1|pepper',
'aliejus|n4jus|A2|oil',
'miltai|n1as|B1|flour|pl',
'ryžiai|n1is|A2|rice|pl',
'makaronai|n1as|A2|pasta|pl',
'sriuba|n2a|A1|soup',
'desertas|n1as|B1|dessert',
'tortas|n1as|A2|cake',
'pyragas|n1as|A2|pie, cake',
'ledai|n1as|A1|ice cream|pl',
'saldainis|n1is|A2|sweet, candy',
'šokoladas|n1as|A1|chocolate',
'arbata|n2a|A1|tea',
'kava|n2a|A1|coffee',
'vanduo|n5en|A1|water|stem=vanden',
'sultys|n3f|A1|juice|pl',
'alus|n4us|A2|beer',
'vynas|n1as|A2|wine',
'pusryčiai|n1is|A1|breakfast|pl',
'pietūs|n4us|A1|lunch|pl',
'vakarienė|n2e|A1|dinner',
'užkandis|n1is|B1|snack',
'receptas|n1as|B1|recipe; prescription',
'skonis|n1is|B1|taste',
'valgis|n1is|A2|dish, meal',
'meniu|irr|A2|menu',
'padavėjas|n1as|A2|waiter',

/* --- time --------------------------------------------------------- */
'laikas|n1as|A1|time',
'metas|n1as|B1|time, moment',
'diena|n2a|A1|day',
'naktis|n3f|A1|night|gpl=ų',
'rytas|n1as|A1|morning',
'vakaras|n1as|A1|evening',
'popietė|n2e|A2|afternoon',
'valanda|n2a|A1|hour',
'minutė|n2e|A1|minute',
'sekundė|n2e|A2|second',
'savaitė|n2e|A1|week',
'savaitgalis|n1is|A1|weekend',
'mėnuo|irr|A1|month',
'metai|n1as|A1|year|pl',
'šimtmetis|n1is|B1|century',
'sezonas|n1as|B1|season',
'pavasaris|n1is|A1|spring',
'vasara|n2a|A1|summer',
'ruduo|n5en|A1|autumn|stem=ruden',
'žiema|n2a|A1|winter',
'pirmadienis|n1is|A1|Monday',
'antradienis|n1is|A1|Tuesday',
'trečiadienis|n1is|A1|Wednesday',
'ketvirtadienis|n1is|A1|Thursday',
'penktadienis|n1is|A1|Friday',
'šeštadienis|n1is|A1|Saturday',
'sekmadienis|n1is|A1|Sunday',
'sausis|n1is|A1|January',
'vasaris|n1is|A1|February',
'kovas|n1as|A1|March',
'balandis|n1is|A1|April',
'gegužė|n2e|A1|May',
'birželis|n1is|A1|June',
'liepa|n2a|A1|July',
'rugpjūtis|n1is|A1|August',
'rugsėjis|n1is|A1|September',
'spalis|n1is|A1|October',
'lapkritis|n1is|A1|November',
'gruodis|n1is|A1|December',
'data|n2a|A2|date',
'gimtadienis|n1is|A1|birthday',
'šventė|n2e|A1|holiday, celebration',
'atostogos|n2a|A1|holiday, vacation|pl',
'praeitis|n3f|B1|the past',
'ateitis|n3f|B1|the future',
'dabartis|n3f|B2+|the present',
'pradžia|n2ia|A2|beginning',
'pabaiga|n2a|A2|end',
'akimirka|n2a|B1|moment, instant',
'laikotarpis|n1is|B2+|period of time',
'amžinybė|n2e|B2+|eternity',

/* --- work and office ---------------------------------------------- */
'darbas|n1as|A1|work, job',
'darbuotojas|n1as|A2|employee',
'darbdavys|n1ys|B1|employer',
'vadovas|n1as|A2|manager, leader',
'vadybininkas|n1as|B1|manager (commercial)',
'direktorius|n4ius|A2|director',
'kolega|n2a|A2|colleague|g=m',
'kolegė|n2e|A2|colleague (f)',
'bendradarbis|n1is|B1|co-worker',
'komanda|n2a|A2|team; command',
'skyrius|n4ius|B1|department, section',
'padalinys|n1ys|B2+|unit, division',
'įmonė|n2e|B1|company',
'bendrovė|n2e|B1|company, corporation',
'organizacija|n2a|B1|organisation',
'įstaiga|n2a|B1|institution, office',
'biuras|n1as|A2|office',
'kabinetas|n1as|A2|office room',
'susirinkimas|n1as|A2|meeting',
'posėdis|n1is|B1|formal meeting, session',
'pasitarimas|n1as|B1|consultation meeting',
'pokalbis|n1is|A2|conversation; interview',
'derybos|n2a|B2+|negotiations|pl',
'sutartis|n3f|B1|contract',
'susitarimas|n1as|B1|agreement',
'sąskaita|n2a|A2|invoice; bank account',
'mokėjimas|n1as|B1|payment',
'atlyginimas|n1as|A2|salary',
'alga|n2a|B1|wage, pay',
'premija|n2a|B1|bonus',
'mokestis|n1is|B1|fee, tax',
'biudžetas|n1as|B1|budget',
'išlaidos|n2a|B1|expenses|pl',
'pajamos|n2a|B1|income|pl',
'pelnas|n1as|B1|profit',
'nuostolis|n1is|B2+|loss',
'terminas|n1as|B1|deadline; term',
'grafikas|n1as|B1|schedule, chart',
'tvarkaraštis|n1is|A2|timetable',
'kalendorius|n4ius|A2|calendar',
'ataskaita|n2a|B1|report',
'dokumentas|n1as|A2|document',
'failas|n1as|A2|file',
'aplankas|n1as|B1|folder',
'laiškas|n1as|A1|letter',
'paštas|n1as|A1|post, mail',
'žinutė|n2e|A1|message',
'pranešimas|n1as|B1|notice, announcement',
'prašymas|n1as|A2|request; application',
'paraiška|n2a|B2+|application form, bid',
'anketa|n2a|B1|form, questionnaire',
'pareigos|n2a|B1|duties, position|pl',
'pareiškimas|n1as|B2+|statement, declaration',
'įspėjimas|n1as|B2+|warning, notice',
'pastaba|n2a|B1|remark, note',
'nurodymas|n1as|B1|instruction',
'taisyklė|n2e|A2|rule',
'įstatymas|n1as|B1|law',
'projektas|n1as|A2|project; draft',
'užduotis|n3f|A2|task',
'tikslas|n1as|A2|goal, aim',
'rezultatas|n1as|A2|result',
'sprendimas|n1as|B1|decision; solution',
'pasiūlymas|n1as|B1|offer, proposal',
'klausimas|n1as|A1|question',
'atsakymas|n1as|A1|answer',
'problema|n2a|A2|problem',
'galimybė|n2e|B1|possibility, opportunity',
'rizika|n2a|B1|risk',
'kokybė|n2e|B1|quality',
'kiekis|n1is|B1|quantity, amount',
'klientas|n1as|A2|client, customer',
'tiekėjas|n1as|B2+|supplier',
'partneris|n1is|B1|partner',
'rinka|n2a|B1|market (economic)',
'pardavimas|n1as|B1|sale, selling',
'pirkimas|n1as|B1|purchase',
'prekė|n2e|A2|product, goods item',
'paslauga|n2a|A2|service',
'kaina|n2a|A1|price',
'nuolaida|n2a|A2|discount',
'parašas|n1as|B1|signature',
'antspaudas|n1as|B2+|stamp, seal',
'priedas|n1as|B1|attachment, supplement',
'patvirtinimas|n1as|B1|confirmation',
'komandiruotė|n2e|B2+|business trip',
'kvalifikacija|n2a|B2+|qualification',
'patirtis|n3f|B1|experience',
'įgūdis|n1is|B2+|skill',
'mokymai|n1as|B1|training|pl',
'seminaras|n1as|B1|seminar',
'konferencija|n2a|B1|conference',
'pristatymas|n1as|B1|presentation; delivery',
'karjera|n2a|B1|career',
'pokytis|n1is|B2+|change, shift',
'pakeitimas|n1as|B1|alteration, replacement',
'etatas|n1as|B2+|staff position',
'pamaina|n2a|B2+|work shift',
'viršvalandis|n1is|B2+|overtime hour',
'pertrauka|n2a|A2|break',
'poilsis|n1is|A2|rest',
'profesija|n2a|A2|profession',
'pareigybė|n2e|B2+|job position',
'konkursas|n1as|B1|competition, tender',
'sąlyga|n2a|B1|condition, term',
'atsakomybė|n2e|B2+|responsibility',
'teisė|n2e|B1|right; law',
'pareiga|n2a|B1|duty, obligation',
'leidimas|n1as|B1|permission, permit',
'vieta|n2a|A1|place, seat',
'adresas|n1as|A1|address',
'numeris|n1is|A1|number',
'sąrašas|n1as|A2|list',
'lentelė|n2e|B1|table (of data)',
'pavyzdys|n1ys|A2|example',
'versija|n2a|B1|version',

/* --- technology ---------------------------------------------------- */
'kompiuteris|n1is|A1|computer',
'telefonas|n1as|A1|telephone',
'spausdintuvas|n1as|B1|printer',
'ekranas|n1as|A2|screen',
'klaviatūra|n2a|B1|keyboard',
'tinklas|n1as|B1|network',
'internetas|n1as|A1|internet',
'svetainė|n2e|A2|website',
'nuoroda|n2a|B1|link, reference',
'slaptažodis|n1is|A2|password',
'prisijungimas|n1as|B1|login',
'vartotojas|n1as|B1|user',
'duomenys|n3m|B1|data|pl',
'informacija|n2a|A2|information',
'sistema|n2a|B1|system',
'programa|n2a|A2|programme, software',
'įranga|n2a|B1|equipment',
'prietaisas|n1as|B2+|device',
'technologija|n2a|B1|technology',
'paieška|n2a|B1|search',
'laikmena|n2a|B2+|storage medium',

/* --- town, travel, places ------------------------------------------ */
'miestas|n1as|A1|town, city',
'kaimas|n1as|A2|village, countryside',
'gatvė|n2e|A1|street',
'aikštė|n2e|A2|square',
'kelias|n1ias|A1|road, way',
'takas|n1as|B1|path',
'tiltas|n1as|B1|bridge',
'kelionė|n2e|A2|journey, trip',
'bilietas|n1as|A1|ticket',
'stotis|n3f|A1|station',
'uostas|n1as|B1|port',
'lėktuvas|n1as|A1|aeroplane',
'traukinys|n1ys|A1|train',
'autobusas|n1as|A1|bus',
'troleibusas|n1as|A2|trolleybus',
'tramvajus|n4jus|B1|tram',
'automobilis|n1is|A1|car',
'mašina|n2a|A1|car; machine',
'dviratis|n1is|A1|bicycle',
'motociklas|n1as|B1|motorcycle',
'vairuotojas|n1as|A2|driver',
'keleivis|n1is|B1|passenger',
'bagažas|n1as|A2|luggage',
'lagaminas|n1as|A2|suitcase',
'žemėlapis|n1is|A2|map',
'kryptis|n3f|B1|direction',
'atstumas|n1as|B1|distance',
'greitis|n1is|B1|speed',
'eismas|n1as|B2+|traffic',
'stotelė|n2e|A1|bus stop',
'viešbutis|n1is|A1|hotel',
'registratūra|n2a|B2+|reception desk',
'parduotuvė|n2e|A1|shop',
'turgus|n4us|A2|market',
'centras|n1as|A2|centre',
'bankas|n1as|A1|bank',
'mokykla|n2a|A1|school',
'universitetas|n1as|A1|university',
'biblioteka|n2a|A1|library',
'muziejus|n4jus|A1|museum',
'teatras|n1as|A2|theatre',
'kinas|n1as|A1|cinema',
'restoranas|n1as|A1|restaurant',
'kavinė|n2e|A1|cafe',
'baras|n1as|A2|bar',
'bažnyčia|n2ia|A2|church',
'policija|n2a|A2|police',
'ambasada|n2a|B1|embassy',
'šalis|n3f|A1|country',
'valstybė|n2e|B1|state',
'sostinė|n2e|A2|capital city',
'kraštas|n1as|B1|region, land; edge',
'rajonas|n1as|B1|district',
'pasaulis|n1is|A2|world',
'Lietuva|n2a|A1|Lithuania',
'Vilnius|n4ius|A1|Vilnius',
'Kaunas|n1as|A1|Kaunas',
'Europa|n2a|A2|Europe',

/* --- nature -------------------------------------------------------- */
'gamta|n2a|A2|nature',
'oras|n1as|A1|air; weather',
'dangus|n4us|A2|sky',
'saulė|n2e|A1|sun',
'mėnulis|n1is|A2|moon',
'žvaigždė|n2e|A2|star',
'debesis|n3m|A2|cloud|gpl=ų',
'lietus|n4us|A1|rain',
'sniegas|n1as|A1|snow',
'vėjas|n1as|A1|wind',
'audra|n2a|B1|storm',
'ledas|n1as|B1|ice',
'šaltis|n1is|A2|cold, frost',
'šiluma|n2a|B1|warmth, heat',
'temperatūra|n2a|A2|temperature',
'jūra|n2a|A1|sea',
'ežeras|n1as|A2|lake',
'upė|n2e|A1|river',
'upelis|n1is|B1|stream',
'sala|n2a|B1|island',
'kalnas|n1as|A2|mountain',
'slėnis|n1is|B2+|valley',
'miškas|n1as|A1|forest',
'medis|n1is|A1|tree; wood',
'lapas|n1as|A2|leaf; sheet of paper',
'šaka|n2a|B1|branch',
'šaknis|n3f|B1|root|gpl=ų',
'gėlė|n2e|A1|flower',
'žolė|n2e|A2|grass',
'laukas|n1as|A2|field',
'pieva|n2a|B1|meadow',
'akmuo|n5en|A2|stone|stem=akmen',
'smėlis|n1is|B1|sand',
'žemė|n2e|A1|earth, ground, land',
'ugnis|n3f|B1|fire',
'gyvūnas|n1as|A2|animal',
'šuo|n5un|A1|dog|stem=šun',
'katė|n2e|A1|cat',
'arklys|n1ys|A2|horse',
'karvė|n2e|A2|cow',
'kiaulė|n2e|B1|pig',
'avis|n3f|B1|sheep',
'paukštis|n1is|A2|bird',
'višta|n2a|A2|hen',
'gaidys|n1ys|B1|rooster',
'žvėris|n3m|B1|wild animal',
'vabzdys|n1ys|B2+|insect',
'bitė|n2e|B1|bee',
'musė|n2e|B1|fly',
'voras|n1as|B1|spider',

/* --- clothes ------------------------------------------------------- */
'drabužis|n1is|A2|garment, item of clothing',
'marškiniai|n1is|A2|shirt|pl',
'kelnės|n2e|A1|trousers|pl',
'sijonas|n1as|A2|skirt',
'suknelė|n2e|A1|dress',
'švarkas|n1as|B1|jacket, blazer',
'striukė|n2e|A2|jacket',
'paltas|n1as|A2|coat',
'megztinis|n1is|A2|sweater',
'batas|n1as|A1|shoe',
'kojinė|n2e|A2|sock',
'kepurė|n2e|A2|cap, hat',
'pirštinė|n2e|B1|glove',
'šalikas|n1as|B1|scarf',
'diržas|n1as|B1|belt',
'rankinė|n2e|A2|handbag',
'laikrodis|n1is|A1|clock, watch',
'žiedas|n1as|B1|ring',
'akiniai|n1is|A2|glasses|pl',

/* --- money --------------------------------------------------------- */
'pinigai|n1as|A1|money|pl',
'euras|n1as|A1|euro',
'centas|n1as|A1|cent',
'kortelė|n2e|A2|card',
'kreditas|n1as|B1|credit',
'paskola|n2a|B1|loan',
'skola|n2a|B1|debt',
'santaupos|n2a|B2+|savings|pl',
'investicija|n2a|B2+|investment',
'turtas|n1as|B1|wealth, property',
'vertė|n2e|B1|value',
'grąža|n2a|B2+|change (money); return',

/* --- school and learning -------------------------------------------- */
'mokinys|n1ys|A1|pupil',
'studentas|n1as|A1|student',
'mokytojas|n1as|A1|teacher',
'dėstytojas|n1as|B1|lecturer',
'profesorius|n4ius|B1|professor',
'pamoka|n2a|A1|lesson',
'paskaita|n2a|B1|lecture',
'egzaminas|n1as|A2|exam',
'pažymys|n1ys|B1|mark, grade',
'sąsiuvinis|n1is|A1|notebook',
'knyga|n2a|A1|book',
'vadovėlis|n1is|A2|textbook',
'pieštukas|n1as|A1|pencil',
'rašiklis|n1is|A1|pen',
'popierius|n4ius|A2|paper',
'žodynas|n1as|A2|dictionary',
'kalba|n2a|A1|language; speech',
'žodis|n1is|A1|word',
'sakinys|n1ys|A2|sentence',
'raidė|n2e|A1|letter of the alphabet',
'skaičius|n4ius|A1|number',
'taisyklė|n2e|A2|rule',
'klaida|n2a|A2|mistake',
'mokslas|n1as|B1|science, learning',
'tyrimas|n1as|B1|research, study',
'teorija|n2a|B1|theory',
'praktika|n2a|B1|practice; internship',
'metodas|n1as|B1|method',
'priemonė|n2e|B1|means, tool',
'įrankis|n1is|B1|tool',
'žinios|n2ia|A2|knowledge; news|pl',
'atmintis|n3f|B1|memory',
'protas|n1as|B1|mind, reason',

/* --- culture and free time ------------------------------------------ */
'istorija|n2a|A2|history; story',
'kultūra|n2a|B1|culture',
'menas|n1as|B1|art',
'muzika|n2a|A1|music',
'daina|n2a|A1|song',
'filmas|n1as|A1|film',
'laikraštis|n1is|A2|newspaper',
'žurnalas|n1as|A2|magazine',
'straipsnis|n1is|B1|article',
'nuotrauka|n2a|A2|photograph',
'paveikslas|n1as|B1|painting, picture',
'spektaklis|n1is|B1|stage performance',
'sportas|n1as|A1|sport',
'žaidimas|n1as|A2|game',
'rungtynės|n2e|B1|match, game|pl',
'taškas|n1as|B1|point; dot',
'pergalė|n2e|B1|victory',
'pralaimėjimas|n1as|B2+|defeat',
'laisvalaikis|n1is|B1|free time',
'pomėgis|n1is|B1|hobby',
'šokis|n1is|A2|dance',
'dainininkas|n1as|B1|singer',
'rašytojas|n1as|B1|writer',
'aktorius|n4ius|B1|actor',

/* --- abstract, discourse -------------------------------------------- */
'dalykas|n1as|A2|thing, matter, subject',
'dalis|n3f|A2|part',
'visuma|n2a|B2+|whole',
'grupė|n2e|A2|group',
'rūšis|n3f|B1|kind, species',
'tipas|n1as|B1|type',
'forma|n2a|B1|form, shape',
'spalva|n2a|A1|colour',
'dydis|n1is|B1|size',
'ilgis|n1is|B1|length',
'plotis|n1is|B2+|width',
'aukštis|n1is|B1|height',
'svoris|n1is|B1|weight',
'prasmė|n2e|B1|sense, meaning',
'reikšmė|n2e|B1|meaning, significance',
'mintis|n3f|A2|thought',
'idėja|n2a|A2|idea',
'nuomonė|n2e|A2|opinion',
'tiesa|n2a|A2|truth',
'melas|n1as|B1|lie',
'būdas|n1as|A2|way, manner; character',
'priežastis|n3f|B1|cause, reason',
'pasekmė|n2e|B2+|consequence',
'svarba|n2a|B1|importance',
'valdžia|n2ia|B1|authority, government',
'galia|n2ia|B1|power',
'laisvė|n2e|B1|freedom',
'tvarka|n2a|A2|order',
'taika|n2a|B1|peace',
'karas|n1as|B1|war',
'meilė|n2e|A2|love',
'jausmas|n1as|B1|feeling',
'džiaugsmas|n1as|B1|joy',
'liūdesys|n1ys|B2+|sadness',
'baimė|n2e|B1|fear',
'viltis|n3f|B1|hope',
'svajonė|n2e|B1|dream, aspiration',
'sapnas|n1as|B1|dream (in sleep)',
'laimė|n2e|A2|happiness, luck',
'nelaimė|n2e|B1|misfortune, accident',
'pavojus|n4jus|B1|danger',
'saugumas|n1as|B1|safety, security',
'pagalba|n2a|A2|help',
'parama|n2a|B1|support',
'dėmesys|n1ys|B1|attention',
'rūpestis|n1is|B1|worry, care',
'poreikis|n1is|B1|need',
'noras|n1as|A2|wish, desire',
'pasirinkimas|n1as|B1|choice',
'aplinkybė|n2e|B2+|circumstance',
'padėtis|n3f|B1|situation, position',
'situacija|n2a|B1|situation',
'įvykis|n1is|B1|event',
'atvejis|n1is|B1|case, instance',
'proga|n2a|A2|occasion, chance',
'žingsnis|n1is|A2|step',
'veiksmas|n1as|B1|action',
'veikla|n2a|B1|activity',
'elgesys|n1ys|B1|behaviour',
'įprotis|n1is|B1|habit',
'tradicija|n2a|B1|tradition',
'paprotys|n1ys|B2+|custom',
'religija|n2a|B1|religion',
'tikėjimas|n1as|B1|faith, belief',
'Dievas|n1as|B1|God',
'siela|n2a|B1|soul',
'skirtumas|n1as|B1|difference',
'panašumas|n1as|B2+|similarity',
'tęsinys|n1ys|B2+|continuation',
'pradininkas|n1as|B2+|founder',
'tvarkaraštis|n1is|A2|schedule',
'eilė|n2e|A2|queue; row',
'pusė|n2e|A1|half; side',
'viršus|n4us|B1|top',
'apačia|n2ia|B1|bottom',
'vidurys|n1ys|B1|middle',
'priekis|n1is|B1|front',
'galas|n1as|A2|end, tip',
'šonas|n1as|B1|side',
'kampas|n1as|B1|corner, angle',
'riba|n2a|B1|limit, border',
'siena|n2a|A2|wall; border',
'plotas|n1as|B2+|area',
'erdvė|n2e|B2+|space',
'būsena|n2a|B2+|state, condition',
'ženklas|n1as|B1|sign',
'simbolis|n1is|B2+|symbol',
'garsas|n1as|B1|sound',
'balsas|n1as|B1|voice; vote',
'triukšmas|n1as|B1|noise',
'tyla|n2a|B1|silence',
'šviesa|n2a|A2|light',
'tamsa|n2a|B1|darkness',
'kvapas|n1as|B1|smell',
'vaizdas|n1as|B1|view, image'
];

/* ====================================================================
 * 11. LEXICON -- verbs
 *
 * One line per lemma:
 *     infinitive | 3sg present | 3sg past | government | CEFR | gloss
 *
 * Those three principal parts are all a Lithuanian verb needs: every
 * other form in the language is derived from them (see section 4).
 *   - conjugation is read off the present vowel: -a = 1st, -i = 2nd,
 *     -o = 3rd.
 *   - a reflexive verb has -tis in the infinitive and -si on the
 *     present and past; the -si is stripped before the stem is cut.
 *
 * government: the case this verb puts its object in.
 *     acc  accusative (the default for a transitive verb)
 *     gen  genitive   -- noriu kavos, laukiu autobuso
 *     dat  dative     -- padedu draugui, skambinu mamai
 *     ins  instrumental -- naudojuosi kompiuteriu, dirbu mokytoju
 *     -    intransitive, or no single object case
 * A verb may of course take more than one; only the most useful one
 * for a learner is recorded.
 *
 * Glosses are MY OWN translations.
 * ==================================================================== */

const LEX_VERBS = [
/* --- her field: verbs of research, funding and influence --------------
 * The -uoti family is regular but absent above, and analizavo loses to a
 * genitive singular without it. Government marked where it is not the
 * accusative, since that is the part she cannot read off the word. */
'analizuoti|analizuoja|analizavo|acc|B1|to analyse',
'finansuoti|finansuoja|finansavo|acc|B1|to fund',
'koordinuoti|koordinuoja|koordinavo|acc|B2|to coordinate',
'organizuoti|organizuoja|organizavo|acc|B1|to organise',
'publikuoti|publikuoja|publikavo|acc|B2|to publish',
'manipuliuoti|manipuliuoja|manipuliavo|ins|B2|to manipulate',
'interpretuoti|interpretuoja|interpretavo|acc|B2|to interpret',
'cituoti|cituoja|citavo|acc|B1|to quote',
'tikrinti|tikrina|tikrino|acc|B1|to check, to verify',
'skleisti|skleidžia|skleidė|acc|B1|to spread',
'paskleisti|paskleidžia|paskleidė|acc|B2|to spread, to disseminate',
'veikti|veikia|veikė|acc|A2|to act; to affect',
'paveikti|paveikia|paveikė|acc|B1|to influence, to affect',
'remtis|remiasi|rėmėsi|ins|B1|to rely on, to be based on',
'bendradarbiauti|bendradarbiauja|bendradarbiavo|ins|B1|to cooperate',
'grėsti|gresia|grėsė|dat|B2|to threaten (takes the dative)',
'pasitikėti|pasitiki|pasitikėjo|ins|B1|to trust (takes the instrumental)',
'abejoti|abejoja|abejojo|ins|B1|to doubt (takes the instrumental)',
'vadovauti|vadovauja|vadovavo|dat|B1|to lead (takes the dative)',
'atstovauti|atstovauja|atstovavo|dat|B2|to represent (takes the dative)',
'reikalauti|reikalauja|reikalavo|gen|B1|to demand (takes the genitive)',
'siekti|siekia|siekė|gen|B1|to aim at (takes the genitive)',
'laukti|laukia|laukė|gen|A2|to wait for (takes the genitive)',
'vertinti|vertina|vertino|acc|B1|to assess',


/* --- the core, highest-frequency verbs ----------------------------- */
'būti|yra|buvo|ins|A1|to be',
'turėti|turi|turėjo|acc|A1|to have',
'galėti|gali|galėjo|-|A1|can, to be able',
'norėti|nori|norėjo|gen|A1|to want',
'reikėti|reikia|reikėjo|gen|A1|to be needed (impersonal)',
'mokėti|moka|mokėjo|acc|A1|to know how to; to pay',
'žinoti|žino|žinojo|acc|A1|to know (a fact)',
'pažinti|pažįsta|pažino|acc|B1|to know (a person), to recognise',
'suprasti|supranta|suprato|acc|A1|to understand',
'matyti|mato|matė|acc|A1|to see',
'girdėti|girdi|girdėjo|acc|A1|to hear',
'žiūrėti|žiūri|žiūrėjo|acc|A1|to look, to watch',
'klausytis|klausosi|klausėsi|gen|A1|to listen to',
'kalbėti|kalba|kalbėjo|acc|A1|to speak',
'sakyti|sako|sakė|acc|A1|to say',
'pasakyti|pasako|pasakė|acc|A1|to say, to tell',
'pasakoti|pasakoja|pasakojo|acc|B1|to tell, to narrate',
'klausti|klausia|klausė|gen|A1|to ask a question',
'paklausti|paklausia|paklausė|gen|A1|to ask',
'atsakyti|atsako|atsakė|dat|A1|to answer',
'prašyti|prašo|prašė|gen|A1|to ask for, to request',
'dėkoti|dėkoja|dėkojo|dat|A1|to thank',
'padėkoti|padėkoja|padėkojo|dat|A2|to thank',
'dirbti|dirba|dirbo|ins|A1|to work',
'gyventi|gyvena|gyveno|-|A1|to live',
'daryti|daro|darė|acc|A1|to do, to make',
'padaryti|padaro|padarė|acc|A1|to do, to make (completed)',
'duoti|duoda|davė|acc|A1|to give',
'paduoti|paduoda|padavė|acc|A2|to hand over',
'imti|ima|ėmė|acc|A1|to take',
'paimti|paima|paėmė|acc|A1|to take',
'atimti|atima|atėmė|acc|B1|to take away, to subtract',
'gauti|gauna|gavo|acc|A1|to get, to receive',
'dėti|deda|dėjo|acc|A2|to put',
'uždėti|uždeda|uždėjo|acc|B1|to put on',
'padėti|padeda|padėjo|dat|A1|to help; to put down',
'rasti|randa|rado|acc|A1|to find',
'atrasti|atranda|atrado|acc|B2+|to discover',
'prarasti|praranda|prarado|acc|B1|to lose',
'pamesti|pameta|pametė|acc|B1|to mislay, to lose',

/* --- motion --------------------------------------------------------- */
'eiti|eina|ėjo|-|A1|to go, to walk',
'ateiti|ateina|atėjo|-|A1|to come',
'išeiti|išeina|išėjo|-|A1|to leave, to go out',
'nueiti|nueina|nuėjo|-|A2|to go off to',
'įeiti|įeina|įėjo|-|A2|to enter',
'pereiti|pereina|perėjo|acc|B1|to cross, to go over',
'praeiti|praeina|praėjo|-|B1|to pass by, to go past',
'važiuoti|važiuoja|važiavo|ins|A1|to go by vehicle',
'atvažiuoti|atvažiuoja|atvažiavo|-|A1|to arrive by vehicle',
'išvažiuoti|išvažiuoja|išvažiavo|-|A2|to depart by vehicle',
'nuvykti|nuvyksta|nuvyko|-|B1|to get to, to travel to',
'skristi|skrenda|skrido|-|A2|to fly',
'bėgti|bėga|bėgo|-|A2|to run',
'vaikščioti|vaikščioja|vaikščiojo|-|A2|to walk about',
'plaukti|plaukia|plaukė|-|A2|to swim, to sail',
'keliauti|keliauja|keliavo|-|A2|to travel',
'grįžti|grįžta|grįžo|-|A1|to return, to come back',
'likti|lieka|liko|-|A2|to remain',
'pasilikti|pasilieka|pasiliko|-|B1|to stay behind',
'sustoti|sustoja|sustojo|-|A2|to stop',
'skubėti|skuba|skubėjo|-|A2|to hurry',
'vėluoti|vėluoja|vėlavo|-|A2|to be late',
'nešti|neša|nešė|acc|A2|to carry',
'atnešti|atneša|atnešė|acc|A2|to bring',
'vežti|veža|vežė|acc|B1|to transport, to drive something',
'siųsti|siunčia|siuntė|acc|A2|to send',
'nusiųsti|nusiunčia|nusiuntė|acc|A2|to send off',
'atsiųsti|atsiunčia|atsiuntė|acc|B1|to send here',
'kelti|kelia|kėlė|acc|B1|to lift, to raise',
'keltis|keliasi|kėlėsi|-|A2|to get up, to rise',
'persikelti|persikelia|persikėlė|-|B2+|to move house, to relocate',
'kilti|kyla|kilo|-|B1|to rise, to arise',
'kristi|krenta|krito|-|B1|to fall',
'pasiekti|pasiekia|pasiekė|acc|B1|to reach, to achieve',
'siekti|siekia|siekė|gen|B2+|to strive for',

/* --- posture, rest, daily routine ------------------------------------ */
'stovėti|stovi|stovėjo|-|A2|to stand',
'sėdėti|sėdi|sėdėjo|-|A1|to sit',
'gulėti|guli|gulėjo|-|A2|to lie',
'atsisėsti|atsisėda|atsisėdo|-|A2|to sit down',
'atsistoti|atsistoja|atsistojo|-|B1|to stand up',
'atsigulti|atsigula|atsigulė|-|B1|to lie down',
'miegoti|miega|miegojo|-|A1|to sleep',
'užmigti|užminga|užmigo|-|B1|to fall asleep',
'pabusti|pabunda|pabudo|-|B1|to wake up',
'ilsėtis|ilsisi|ilsėjosi|-|A2|to rest',
'pavargti|pavargsta|pavargo|-|A2|to get tired',
'prausti|prausia|prausė|acc|B1|to wash someone',
'praustis|prausiasi|prausėsi|-|B1|to wash oneself',
'rengtis|rengiasi|rengėsi|ins|B1|to dress; to get ready',
'apsirengti|apsirengia|apsirengė|acc|A2|to get dressed',
'nusirengti|nusirengia|nusirengė|-|B1|to undress',
'avėti|avi|avėjo|acc|B2+|to wear on the feet',
'nešioti|nešioja|nešiojo|acc|B1|to wear, to carry around',

/* --- eating, shopping, money ----------------------------------------- */
'valgyti|valgo|valgė|acc|A1|to eat',
'gerti|geria|gėrė|acc|A1|to drink',
'virti|verda|virė|acc|B1|to boil, to cook',
'gaminti|gamina|gamino|acc|A2|to make, to cook, to produce',
'kepti|kepa|kepė|acc|A2|to bake, to fry',
'pirkti|perka|pirko|acc|A1|to buy',
'nupirkti|nuperka|nupirko|acc|A1|to buy',
'parduoti|parduoda|pardavė|acc|A2|to sell',
'kainuoti|kainuoja|kainavo|acc|A1|to cost',
'sumokėti|sumoka|sumokėjo|acc|A2|to pay up',
'uždirbti|uždirba|uždirbo|acc|B1|to earn',
'taupyti|taupo|taupė|acc|B1|to save (money)',
'išleisti|išleidžia|išleido|acc|B1|to spend; to publish; to let out',
'skolinti|skolina|skolino|dat|B2+|to lend',
'skolintis|skolinasi|skolinosi|acc|B2+|to borrow',
'grąžinti|grąžina|grąžino|acc|B1|to give back',
'nuomoti|nuomoja|nuomojo|acc|B2+|to rent out',
'nuomotis|nuomojasi|nuomojosi|acc|B2+|to rent',

/* --- thinking, knowing, feeling --------------------------------------- */
'galvoti|galvoja|galvojo|-|A1|to think',
'manyti|mano|manė|-|A2|to think, to be of the opinion',
'mąstyti|mąsto|mąstė|-|B2+|to reason, to reflect',
'tikėti|tiki|tikėjo|ins|B1|to believe',
'tikėtis|tikisi|tikėjosi|gen|B1|to hope, to expect',
'pasitikėti|pasitiki|pasitikėjo|ins|B2+|to trust',
'abejoti|abejoja|abejojo|ins|B2+|to doubt',
'prisiminti|prisimena|prisiminė|acc|A2|to remember',
'atsiminti|atsimena|atsiminė|acc|B1|to recall',
'pamiršti|pamiršta|pamiršo|acc|A2|to forget',
'sužinoti|sužino|sužinojo|acc|A2|to find out',
'klysti|klysta|klydo|-|B1|to be mistaken',
'jausti|jaučia|jautė|acc|B1|to feel something',
'jaustis|jaučiasi|jautėsi|-|A2|to feel (a certain way)',
'mylėti|myli|mylėjo|acc|A1|to love',
'patikti|patinka|patiko|dat|A1|to please, to be liked by',
'mėgti|mėgsta|mėgo|acc|A1|to like',
'bijoti|bijo|bijojo|gen|A2|to be afraid of',
'džiaugtis|džiaugiasi|džiaugėsi|ins|A2|to be glad about',
'liūdėti|liūdi|liūdėjo|-|B1|to be sad',
'pykti|pyksta|pyko|-|B1|to be angry',
'juoktis|juokiasi|juokėsi|-|A2|to laugh',
'verkti|verkia|verkė|-|A2|to cry',
'šypsotis|šypsosi|šypsojosi|-|B1|to smile',
'stebėtis|stebisi|stebėjosi|ins|B2+|to be surprised at',
'domėtis|domisi|domėjosi|ins|B1|to be interested in',
'rūpintis|rūpinasi|rūpinosi|ins|B1|to look after',
'rūpėti|rūpi|rūpėjo|dat|B1|to matter to, to concern',

/* --- speaking and social life ------------------------------------------ */
'bendrauti|bendrauja|bendravo|-|B1|to communicate, to socialise',
'kalbėtis|kalbasi|kalbėjosi|-|A2|to talk with one another',
'pasikalbėti|pasikalba|pasikalbėjo|-|A2|to have a talk',
'susipažinti|susipažįsta|susipažino|-|A2|to get to know, to meet',
'susitikti|susitinka|susitiko|-|A2|to meet',
'sutikti|sutinka|sutiko|acc|A2|to agree; to meet',
'kviesti|kviečia|kvietė|acc|A2|to invite',
'pakviesti|pakviečia|pakvietė|acc|A2|to invite',
'sveikinti|sveikina|sveikino|acc|A2|to greet, to congratulate',
'atsiprašyti|atsiprašo|atsiprašė|gen|A1|to apologise',
'ginčytis|ginčijasi|ginčijosi|-|B2+|to argue',
'skųstis|skundžiasi|skundėsi|ins|B2+|to complain about',
'meluoti|meluoja|melavo|dat|B1|to lie, to tell lies',
'girti|giria|gyrė|acc|B2+|to praise',
'barti|bara|barė|acc|B2+|to scold',
'atleisti|atleidžia|atleido|dat|B1|to forgive; to dismiss',
'priimti|priima|priėmė|acc|B1|to accept, to receive',
'atsisakyti|atsisako|atsisakė|gen|B1|to refuse, to give up',
'prieštarauti|prieštarauja|prieštaravo|dat|B2+|to object to',
'skambinti|skambina|skambino|dat|A1|to telephone; to play an instrument',
'paskambinti|paskambina|paskambino|dat|A1|to make a phone call',

/* --- office and working life -------------------------------------------- */
'rašyti|rašo|rašė|acc|A1|to write',
'parašyti|parašo|parašė|acc|A1|to write (completed)',
'įrašyti|įrašo|įrašė|acc|B1|to enter, to record',
'pasirašyti|pasirašo|pasirašė|acc|B1|to sign',
'skaityti|skaito|skaitė|acc|A1|to read',
'perskaityti|perskaito|perskaitė|acc|A2|to read through',
'spausdinti|spausdina|spausdino|acc|B1|to print',
'kopijuoti|kopijuoja|kopijavo|acc|B1|to copy',
'ištrinti|ištrina|ištrynė|acc|B1|to delete',
'išsaugoti|išsaugo|išsaugojo|acc|B1|to save (a file)',
'spausti|spaudžia|spaudė|acc|B1|to press, to click',
'prisijungti|prisijungia|prisijungė|-|B1|to log in, to join',
'atsijungti|atsijungia|atsijungė|-|B2+|to log out',
'registruotis|registruojasi|registravosi|-|B1|to register',
'užsiregistruoti|užsiregistruoja|užsiregistravo|-|B1|to sign up',
'užpildyti|užpildo|užpildė|acc|B1|to fill in',
'pildyti|pildo|pildė|acc|B2+|to fill in, to complete',
'pateikti|pateikia|pateikė|acc|B2+|to submit, to present',
'teikti|teikia|teikė|acc|B2+|to provide',
'suteikti|suteikia|suteikė|acc|B2+|to grant',
'pristatyti|pristato|pristatė|acc|B1|to present; to deliver',
'parengti|parengia|parengė|acc|B2+|to draw up, to prepare',
'ruošti|ruošia|ruošė|acc|B1|to prepare',
'ruoštis|ruošiasi|ruošėsi|dat|B1|to get ready for',
'planuoti|planuoja|planavo|acc|B1|to plan',
'organizuoti|organizuoja|organizavo|acc|B1|to organise',
'valdyti|valdo|valdė|acc|B2+|to manage, to control',
'vadovauti|vadovauja|vadovavo|dat|B2+|to lead, to head',
'kontroliuoti|kontroliuoja|kontroliavo|acc|B2+|to control, to monitor',
'tikrinti|tikrina|tikrino|acc|B1|to check',
'patikrinti|patikrina|patikrino|acc|B1|to check (completed)',
'vertinti|vertina|vertino|acc|B2+|to assess, to value',
'matuoti|matuoja|matavo|acc|B1|to measure',
'skaičiuoti|skaičiuoja|skaičiavo|acc|B1|to count, to calculate',
'lyginti|lygina|lygino|acc|B2+|to compare',
'aiškinti|aiškina|aiškino|acc|B1|to explain',
'paaiškinti|paaiškina|paaiškino|acc|B1|to explain (completed)',
'aptarti|aptaria|aptarė|acc|B2+|to discuss',
'diskutuoti|diskutuoja|diskutavo|-|B2+|to debate',
'derėtis|derasi|derėjosi|-|B2+|to negotiate',
'tartis|tariasi|tarėsi|-|B2+|to confer, to consult',
'sutarti|sutaria|sutarė|-|B2+|to agree; to get on',
'informuoti|informuoja|informavo|acc|B2+|to inform',
'pranešti|praneša|pranešė|dat|B1|to notify, to report',
'skelbti|skelbia|skelbė|acc|B2+|to announce, to publish',
'patvirtinti|patvirtina|patvirtino|acc|B1|to confirm, to approve',
'tvirtinti|tvirtina|tvirtino|acc|B2+|to assert; to approve',
'pritarti|pritaria|pritarė|dat|B2+|to approve of, to endorse',
'atšaukti|atšaukia|atšaukė|acc|B1|to cancel',
'atidėti|atideda|atidėjo|acc|B1|to postpone',
'nukelti|nukelia|nukėlė|acc|B2+|to move to a later date',
'siūlyti|siūlo|siūlė|acc|B1|to offer, to suggest',
'pasiūlyti|pasiūlo|pasiūlė|acc|B1|to offer',
'reikalauti|reikalauja|reikalavo|gen|B2+|to demand',
'leisti|leidžia|leido|dat|B1|to allow; to spend time',
'drausti|draudžia|draudė|acc|B2+|to forbid',
'liepti|liepia|liepė|dat|B1|to order someone to',
'nuspręsti|nusprendžia|nusprendė|acc|B1|to decide',
'spręsti|sprendžia|sprendė|acc|B1|to decide, to solve',
'pasirinkti|pasirenka|pasirinko|acc|B1|to choose',
'rinktis|renkasi|rinkosi|acc|B1|to choose',
'rinkti|renka|rinko|acc|B1|to collect; to elect',
'skirti|skiria|skyrė|acc|B1|to allocate; to distinguish',
'skirtis|skiriasi|skyrėsi|ins|B2+|to differ',
'priklausyti|priklauso|priklausė|dat|B1|to belong to',
'dalyvauti|dalyvauja|dalyvavo|-|B1|to take part',
'dalintis|dalinasi|dalinosi|ins|B2+|to share',
'naudoti|naudoja|naudojo|acc|B1|to use',
'naudotis|naudojasi|naudojosi|ins|B1|to make use of',
'trukdyti|trukdo|trukdė|dat|B1|to disturb',
'tęsti|tęsia|tęsė|acc|B1|to continue',
'pradėti|pradeda|pradėjo|acc|A1|to begin',
'baigti|baigia|baigė|acc|A1|to finish',
'trukti|trunka|truko|acc|B1|to last',
'praleisti|praleidžia|praleido|acc|B1|to spend time; to miss',
'kartoti|kartoja|kartojo|acc|B1|to repeat',
'bandyti|bando|bandė|acc|A2|to try',
'mėginti|mėgina|mėgino|acc|B1|to attempt',
'stengtis|stengiasi|stengėsi|-|B1|to make an effort',
'pavykti|pavyksta|pavyko|dat|B1|to succeed (impersonal)',
'vykti|vyksta|vyko|-|B1|to take place; to travel',
'įvykti|įvyksta|įvyko|-|B1|to happen',
'atsitikti|atsitinka|atsitiko|-|B1|to happen',
'tapti|tampa|tapo|ins|B1|to become',
'keisti|keičia|keitė|acc|B1|to change something',
'keistis|keičiasi|keitėsi|ins|B1|to change, to exchange',
'pakeisti|pakeičia|pakeitė|acc|B1|to replace, to change',
'vadinti|vadina|vadino|acc|B1|to call, to name',
'vadintis|vadinasi|vadinosi|ins|B1|to be called',
'žadėti|žada|žadėjo|acc|B1|to promise; to intend',
'pažadėti|pažada|pažadėjo|acc|B1|to promise',

/* --- making, fixing, housekeeping ---------------------------------------- */
'kurti|kuria|kūrė|acc|B1|to create',
'sukurti|sukuria|sukūrė|acc|B1|to create (completed)',
'statyti|stato|statė|acc|B1|to build; to park',
'griauti|griauna|griovė|acc|B2+|to demolish',
'taisyti|taiso|taisė|acc|B1|to repair, to correct',
'pataisyti|pataiso|pataisė|acc|B1|to fix',
'sugesti|sugenda|sugedo|-|B2+|to break down',
'veikti|veikia|veikė|acc|B1|to work, to function; to act',
'valyti|valo|valė|acc|A2|to clean',
'plauti|plauna|plovė|acc|A2|to wash',
'skalbti|skalbia|skalbė|acc|B1|to do the laundry',
'tvarkyti|tvarko|tvarkė|acc|A2|to tidy, to put in order',
'atidaryti|atidaro|atidarė|acc|A1|to open',
'uždaryti|uždaro|uždarė|acc|A1|to close',
'įjungti|įjungia|įjungė|acc|A2|to switch on',
'išjungti|išjungia|išjungė|acc|A2|to switch off',
'saugoti|saugo|saugojo|acc|B1|to protect, to keep',
'slėpti|slepia|slėpė|acc|B2+|to hide',
'rodyti|rodo|rodė|acc|A2|to show',
'parodyti|parodo|parodė|acc|A2|to show',
'stebėti|stebi|stebėjo|acc|B1|to observe',
'pastebėti|pastebi|pastebėjo|acc|B1|to notice',
'atrodyti|atrodo|atrodė|-|A2|to look, to seem',
'augti|auga|augo|-|A2|to grow',
'auginti|augina|augino|acc|B1|to raise, to grow something',
'didėti|didėja|didėjo|-|B2+|to increase',
'mažėti|mažėja|mažėjo|-|B2+|to decrease',

/* --- school, sport, culture ---------------------------------------------- */
'mokytis|mokosi|mokėsi|gen|A1|to study, to learn',
'mokyti|moko|mokė|acc|A2|to teach',
'išmokti|išmoksta|išmoko|acc|A2|to learn, to master',
'studijuoti|studijuoja|studijavo|acc|A2|to study at university',
'lankyti|lanko|lankė|acc|B1|to attend, to visit regularly',
'aplankyti|aplanko|aplankė|acc|B1|to visit',
'lankytis|lankosi|lankėsi|-|B2+|to pay a visit',
'žaisti|žaidžia|žaidė|acc|A1|to play',
'šokti|šoka|šoko|-|A1|to dance; to jump',
'dainuoti|dainuoja|dainavo|acc|A1|to sing',
'groti|groja|grojo|ins|A2|to play an instrument',
'piešti|piešia|piešė|acc|A2|to draw',
'fotografuoti|fotografuoja|fotografavo|acc|B1|to photograph',
'sportuoti|sportuoja|sportavo|-|A2|to do sport',
'laimėti|laimi|laimėjo|acc|B1|to win',
'pralaimėti|pralaimi|pralaimėjo|acc|B1|to lose a game',
'kovoti|kovoja|kovojo|-|B1|to fight',
'remti|remia|rėmė|acc|B2+|to support',
'ginti|gina|gynė|acc|B2+|to defend',
'pulti|puola|puolė|acc|B2+|to attack',

/* --- health, life events -------------------------------------------------- */
'gydyti|gydo|gydė|acc|B1|to treat, to cure',
'sirgti|serga|sirgo|ins|A2|to be ill with',
'skaudėti|skauda|skaudėjo|acc|A2|to hurt (impersonal)',
'sveikti|sveiksta|sveiko|-|B2+|to get better',
'gimti|gimsta|gimė|-|A2|to be born',
'mirti|miršta|mirė|-|B1|to die',
'vesti|veda|vedė|acc|B1|to lead; to marry (of a man)',
'tekėti|teka|tekėjo|-|B1|to flow; to marry (of a woman)',
'tuoktis|tuokiasi|tuokėsi|-|B2+|to get married',
'gimdyti|gimdo|gimdė|acc|B2+|to give birth',
'laukti|laukia|laukė|gen|A1|to wait for',
'ieškoti|ieško|ieškojo|gen|A1|to look for',
'teisti|teisia|teisė|acc|B2+|to judge',
'bausti|baudžia|baudė|acc|B2+|to punish',
'vogti|vagia|vogė|acc|B2+|to steal',
'apgauti|apgauna|apgavo|acc|B2+|to deceive',
'pasiimti|pasiima|pasiėmė|acc|A2|to take with one',
'atkreipti|atkreipia|atkreipė|acc|B2+|to turn, to draw (attention)',
'išrasti|išranda|išrado|acc|B2+|to invent'
];

/* ====================================================================
 * 12. LEXICON -- adjectives
 *
 *     lemma | type | CEFR | gloss
 *
 * type is one of a_as (geras/gera), a_ias (zalias/zalia),
 * a_us (grazus/grazi), a_is (didelis/didele) and a_inis
 * (medinis/medine -- the sub-type whose masculine nominative plural
 * is -iai, not -i).
 *
 * Comparatives (-esnis) and superlatives (-iausias) are generated from
 * the stem and are not listed. They are regular for all of these
 * except didelis -> didesnis/didziausias and geras -> geresnis, which
 * the engine handles by truncating "didel-" to "did-".
 * ==================================================================== */

const LEX_ADJ = [
/* --- the basics ---------------------------------------------------- */
'geras|a_as|A1|good',
'blogas|a_as|A1|bad',
'naujas|a_as|A1|new',
'senas|a_as|A1|old',
'jaunas|a_as|A1|young',
'didelis|a_is|A1|big',
'mažas|a_as|A1|small',
'ilgas|a_as|A1|long',
'trumpas|a_as|A1|short',
'aukštas|a_as|A2|tall, high',
'žemas|a_as|A2|low, short',
'platus|a_us|B1|wide',
'siauras|a_as|B1|narrow',
'storas|a_as|A2|thick, fat',
'plonas|a_as|A2|thin',
'gilus|a_us|B1|deep',
'sunkus|a_us|A1|heavy; difficult',
'lengvas|a_as|A1|light; easy',
'greitas|a_as|A2|fast',
'lėtas|a_as|A2|slow',
'vidutinis|a_inis|B1|average, medium',

/* --- colour -------------------------------------------------------- */
'baltas|a_as|A1|white',
'juodas|a_as|A1|black',
'raudonas|a_as|A1|red',
'geltonas|a_as|A1|yellow',
'žalias|a_ias|A1|green',
'mėlynas|a_as|A1|blue',
'pilkas|a_as|A2|grey',
'rudas|a_as|A2|brown',
'šviesus|a_us|A2|light (in colour), bright',
'tamsus|a_us|A2|dark',

/* --- weather, physical quality --------------------------------------- */
'šiltas|a_as|A1|warm',
'šaltas|a_as|A1|cold',
'karštas|a_as|A1|hot',
'vėsus|a_us|B1|cool',
'sausas|a_as|A2|dry',
'šlapias|a_ias|A2|wet',
'švarus|a_us|A2|clean',
'nešvarus|a_us|A2|dirty',
'purvinas|a_as|B1|muddy, dirty',
'minkštas|a_as|A2|soft',
'kietas|a_as|A2|hard',
'šviežias|a_ias|A2|fresh',
'tuščias|a_ias|A2|empty',
'pilnas|a_as|A2|full',
'atviras|a_as|B1|open',
'uždaras|a_as|B1|closed',

/* --- taste ----------------------------------------------------------- */
'skanus|a_us|A1|tasty',
'saldus|a_us|A2|sweet',
'rūgštus|a_us|B1|sour',
'sūrus|a_us|B1|salty',
'kartus|a_us|B1|bitter',
'aštrus|a_us|B1|spicy, sharp',

/* --- evaluation ------------------------------------------------------ */
'gražus|a_us|A1|beautiful',
'bjaurus|a_us|B1|ugly, nasty',
'malonus|a_us|A2|pleasant',
'smagus|a_us|A2|fun, enjoyable',
'įdomus|a_us|A1|interesting',
'nuobodus|a_us|A2|boring',
'juokingas|a_as|A2|funny',
'rimtas|a_as|B1|serious',
'nuostabus|a_us|B1|wonderful',
'puikus|a_us|A2|excellent',
'baisus|a_us|A2|terrible, frightening',
'keistas|a_as|B1|strange',
'įprastas|a_as|B2+|usual',
'normalus|a_us|A2|normal',
'nepaprastas|a_as|B2+|extraordinary',
'svarbus|a_us|A2|important',
'reikalingas|a_as|A2|necessary',
'naudingas|a_as|B1|useful',
'žalingas|a_as|B2+|harmful',
'brangus|a_us|A1|expensive; dear',
'pigus|a_us|A1|cheap',
'nemokamas|a_as|A2|free of charge',
'teisingas|a_as|B1|correct, just',
'neteisingas|a_as|B1|wrong, unjust',
'tikras|a_as|B1|real, genuine',
'aiškus|a_us|B1|clear',
'sudėtingas|a_as|B1|complicated',
'paprastas|a_as|A2|simple, ordinary',
'galimas|a_as|B1|possible',
'būtinas|a_as|B1|essential, obligatory',
'privalomas|a_as|B2+|compulsory',
'laisvas|a_as|A2|free, vacant',
'užimtas|a_as|A2|busy, occupied',

/* --- people ----------------------------------------------------------- */
'linksmas|a_as|A2|cheerful',
'liūdnas|a_as|A2|sad',
'piktas|a_as|A2|angry',
'ramus|a_us|A2|calm',
'garsus|a_us|B1|loud; famous',
'tylus|a_us|A2|quiet',
'stiprus|a_us|A2|strong',
'silpnas|a_as|A2|weak',
'sveikas|a_as|A1|healthy',
'alkanas|a_as|A1|hungry',
'sotus|a_us|B1|full (not hungry)',
'turtingas|a_as|B1|rich',
'laimingas|a_as|A2|happy',
'nelaimingas|a_as|B1|unhappy',
'protingas|a_as|B1|clever',
'kvailas|a_as|B1|stupid',
'atsakingas|a_as|B2+|responsible',
'darbštus|a_us|B1|hard-working',
'tingus|a_us|B1|lazy',
'draugiškas|a_as|B1|friendly',
'mandagus|a_us|B1|polite',
'griežtas|a_as|B1|strict',
'švelnus|a_us|B1|gentle, soft',
'drąsus|a_us|B1|brave',
'kantrus|a_us|B2+|patient',
'sąžiningas|a_as|B2+|honest',
'patikimas|a_as|B2+|reliable',
'žinomas|a_as|B1|known',
'nežinomas|a_as|B1|unknown',
'populiarus|a_us|B1|popular',
'patyręs|a_as|B2+|experienced',

/* --- space, time, relation --------------------------------------------- */
'artimas|a_as|B1|close, near',
'tolimas|a_as|B1|distant',
'panašus|a_us|B1|similar',
'skirtingas|a_as|B1|different',
'vienodas|a_as|B1|identical, the same',
'bendras|a_as|B1|common, joint',
'asmeninis|a_inis|B1|personal',
'viešas|a_as|B1|public',
'privatus|a_us|B2+|private',
'oficialus|a_us|B2+|official',
'svetimas|a_as|B1|foreign, somebody else as',
'savas|a_as|B1|one as own',
'gimtas|a_as|B1|native',
'vietinis|a_inis|B1|local',
'tarptautinis|a_inis|B1|international',
'valstybinis|a_inis|B2+|state, national',
'nuolatinis|a_inis|B2+|permanent',
'laikinas|a_as|B2+|temporary',
'ankstesnis|a_is|B1|earlier, previous',
'vėlesnis|a_is|B1|later',
'būsimas|a_as|B2+|future',
'dabartinis|a_inis|B1|current',
'šiuolaikinis|a_inis|B2+|contemporary',
'modernus|a_us|B1|modern',
'galutinis|a_inis|B2+|final',
'pradinis|a_inis|B1|initial, primary',
'paskutinis|a_inis|A2|last',
'saugus|a_us|B1|safe',
'pavojingas|a_as|B1|dangerous',
'tikslus|a_us|B2+|precise',
'patogus|a_us|A2|comfortable, convenient',
'nepatogus|a_us|B1|uncomfortable',
'jaukus|a_us|B1|cosy',
'erdvus|a_us|B2+|spacious',
'tiesioginis|a_inis|B2+|direct',
'netiesioginis|a_inis|B2+|indirect',
'slaptas|a_as|B2+|secret',

/* --- material and domain ------------------------------------------------ */
'medinis|a_inis|B1|wooden',
'geležinis|a_inis|B2+|iron',
'auksinis|a_inis|B2+|golden',
'sidabrinis|a_inis|B2+|silver',
'stiklinis|a_inis|B2+|glass',
'popierinis|a_inis|B2+|paper',
'plastikinis|a_inis|B2+|plastic',
'teisinis|a_inis|B2+|legal',
'finansinis|a_inis|B2+|financial',
'techninis|a_inis|B2+|technical',
'socialinis|a_inis|B2+|social',
'politinis|a_inis|B2+|political',
'ekonominis|a_inis|B2+|economic',
'kultūrinis|a_inis|B2+|cultural',
'mokslinis|a_inis|B2+|scientific',
'elektroninis|a_inis|B1|electronic',

/* --- ordinal numerals (they behave as adjectives) ------------------------ */
'pirmas|a_as|A1|first',
'antras|a_as|A1|second',
'trečias|a_ias|A1|third',
'ketvirtas|a_as|A1|fourth',
'penktas|a_as|A1|fifth',
'šeštas|a_as|A1|sixth',
'septintas|a_as|A1|seventh',
'aštuntas|a_as|A1|eighth',
'devintas|a_as|A1|ninth',
'dešimtas|a_as|A1|tenth',
'vienuoliktas|a_as|A2|eleventh',
'dvyliktas|a_as|A2|twelfth',
'dvidešimtas|a_as|A2|twentieth',
'šimtasis|a_as|B2+|hundredth'
];

/* ====================================================================
 * 13. LEXICON -- adverbs
 *
 *     lemma | CEFR | gloss
 *
 * Adverbs regularly derived from an adjective (gerai from geras,
 * graziai from grazus) are generated, not listed; the list below is
 * for adverbs that are words in their own right.
 * ==================================================================== */

const LEX_ADV = [
'labai|A1|very',
'truputį|A1|a little',
'šiek tiek|A2|a little, somewhat',
'daug|A1|much, many',
'mažai|A1|little, few',
'pakankamai|B1|enough',
'per daug|A2|too much',
'beveik|A2|almost',
'visiškai|B1|completely',
'apskritai|B2+|in general',
'iš dalies|B2+|partly',
'dar|A1|still, yet, more',
'jau|A1|already',
'tik|A1|only',
'net|A2|even',
'taip pat|A1|also',
'irgi|A2|too, as well',
'kartu|A2|together',
'atskirai|B1|separately',
'vėl|A1|again',
'visada|A1|always',
'niekada|A1|never',
'dažnai|A1|often',
'retai|A2|rarely',
'kartais|A1|sometimes',
'kasdien|A2|every day',
'kasmet|B1|every year',
'dabar|A1|now',
'tada|A1|then',
'vakar|A1|yesterday',
'šiandien|A1|today',
'rytoj|A1|tomorrow',
'užvakar|B1|the day before yesterday',
'poryt|B1|the day after tomorrow',
'anksti|A2|early',
'vėlai|A2|late',
'anksčiau|A2|earlier, formerly',
'vėliau|A2|later',
'tuoj|A2|right away',
'netrukus|B1|soon',
'seniai|B1|long ago',
'neseniai|B1|recently',
'pagaliau|B1|at last',
'galiausiai|B2+|finally',
'paskui|A2|afterwards',
'iš pradžių|B1|at first',
'kol kas|B1|for now',
'greitai|A1|quickly; soon',
'lėtai|A2|slowly',
'ilgai|A2|for a long time',
'trumpai|B1|briefly',
'čia|A1|here',
'ten|A1|there',
'visur|A2|everywhere',
'niekur|A2|nowhere',
'kažkur|B1|somewhere',
'toli|A1|far',
'arti|A1|near',
'namie|A1|at home',
'namo|A1|homewards',
'lauke|A2|outside',
'viduje|A2|inside',
'viršuje|B1|above, upstairs',
'apačioje|B1|below, downstairs',
'priekyje|B1|in front',
'gale|B1|at the end, at the back',
'kairėje|A2|on the left',
'dešinėje|A2|on the right',
'tiesiai|A2|straight ahead',
'atgal|A2|back',
'pirmyn|B1|forward',
'aplinkui|B1|around',
'gerai|A1|well',
'blogai|A1|badly',
'taip|A1|yes; so, in this way',
'kaip|A1|how, as',
'kur|A1|where',
'kada|A1|when',
'kodėl|A1|why',
'kiek|A1|how much, how many',
'gal|A1|maybe',
'galbūt|A2|perhaps',
'turbūt|A2|probably',
'tikriausiai|B1|most likely',
'tikrai|A2|really, certainly',
'žinoma|A2|of course',
'be abejo|B1|undoubtedly',
'aišku|A2|clearly, of course',
'deja|B1|unfortunately',
'laimei|B2+|fortunately',
'pavyzdžiui|B1|for example',
'būtent|B2+|namely, precisely',
'iš tikrųjų|B1|in fact',
'vis dėlto|B2+|nevertheless',
'kartą|A2|once',
'du kartus|A2|twice',
'maždaug|B1|approximately',
'bent|B1|at least',
'daugiausia|B1|mostly, at most',
'ypač|B1|especially',
'greta|B2+|next to, alongside',
'kasnakt|B2+|every night',
'nebe|B1|no longer',
'vos|B2+|barely',
'vienas kitą|B2+|each other'
];

/* ====================================================================
 * 14. LEXICON -- conjunctions, particles, interjections
 *     lemma | pos | CEFR | gloss
 * ==================================================================== */

const LEX_FUNC = [
'ir|conj|A1|and',
'bei|conj|B1|and (formal, linking nouns)',
'arba|conj|A1|or',
'ar|conj|A1|or; question particle',
'bet|conj|A1|but',
'tačiau|conj|B1|however',
'o|conj|A1|and, whereas',
'nes|conj|A1|because',
'kadangi|conj|B1|since, because',
'todėl|conj|A2|therefore',
'kad|conj|A1|that; so that',
'jog|conj|B2+|that (formal)',
'jei|conj|A2|if',
'jeigu|conj|A2|if',
'nors|conj|B1|although',
'kai|conj|A1|when',
'kol|conj|B1|while, until',
'negu|conj|B1|than',
'nei|conj|B1|nor, than',
'tarsi|conj|B2+|as if',
'lyg|conj|B2+|as if, like',
'ne|part|A1|not',
'nebe|part|B1|no longer',
'te|part|B2+|let (3rd person imperative)',
'tegul|part|B1|let (3rd person imperative)',
'gi|part|B2+|emphatic enclitic',
'juk|part|B1|after all, you know',
'štai|part|B1|here is, behold',
'va|part|B2+|there, look',
'argi|part|B2+|really? surely not',
'nejaugi|part|B2+|surely not',
'matyt|part|B2+|apparently',
'rodos|part|B2+|it seems',
'ačiū|intj|A1|thank you',
'prašom|intj|A1|please; here you are',
'prašau|intj|A1|please',
'labas|intj|A1|hello',
'sveiki|intj|A1|hello (to several people)',
'atsiprašau|intj|A1|excuse me, sorry',
'viso gero|intj|A1|goodbye',
'iki|intj|A1|bye',
'sudie|intj|B1|farewell',
'taip|part|A1|yes'
];

/* ====================================================================
 * 15. Building the indexes
 * ==================================================================== */

/* Glue a stem and an ending together, collapsing a doubled -i-:
 * the soft present stem keli- plus the ending -iesi gives keliesi,
 * not keliiesi. */
function join(stem, end) {
  if (endsWith(stem, 'i') && end.charAt(0) === 'i') return stem + end.slice(1);
  return stem + end;
}

function parseOpts(s) {
  const o = {};
  if (!s) return o;
  for (const part of s.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) o[part.trim()] = true;
    else o[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return o;
}

/* --- nouns ---------------------------------------------------------- */
const NOUNS = [];
const NOUN_BY_LEMMA = new Map();
const NOUN_BY_STEM = new Map();   /* 5th declension, keyed on the oblique stem */

for (const line of LEX_NOUNS) {
  const f = line.split('|');
  const opts = parseOpts(f[4]);
  const e = {
    lemma: f[0], para: f[1], cefr: f[2], gloss: f[3], pos: 'noun',
    plOnly: !!opts.pl, gpl: opts.gpl || null, stem: opts.stem || null
  };
  const p = NOUN_PARADIGMS[e.para];
  e.gender = opts.g || (p ? p.gender : 'm');
  e.decl = p ? p.decl : null;
  /* work out the stem the endings attach to:
   *   normal noun       lemma minus the nominative singular ending
   *   pluralia tantum   lemma is the nominative PLURAL, so cut that
   *   5th declension    given explicitly in the lexicon line          */
  if (!e.stem && p) {
    e.stem = e.plOnly ? chop(e.lemma, p.e.nom_pl) : chop(e.lemma, p.lemmaEnd);
  }
  NOUNS.push(e);
  if (!NOUN_BY_LEMMA.has(e.lemma)) NOUN_BY_LEMMA.set(e.lemma, []);
  NOUN_BY_LEMMA.get(e.lemma).push(e);
  if (e.stem) {
    if (!NOUN_BY_STEM.has(e.stem)) NOUN_BY_STEM.set(e.stem, []);
    NOUN_BY_STEM.get(e.stem).push(e);
    /* proper nouns keep their capital in the lemma but must still be
     * found when the reader lowercases the word */
    const ls = e.stem.toLowerCase();
    if (ls !== e.stem) {
      if (!NOUN_BY_STEM.has(ls)) NOUN_BY_STEM.set(ls, []);
      NOUN_BY_STEM.get(ls).push(e);
      const ll = e.lemma.toLowerCase();
      if (!NOUN_BY_LEMMA.has(ll)) NOUN_BY_LEMMA.set(ll, []);
      NOUN_BY_LEMMA.get(ll).push(e);
    }
  }
}

/* --- verbs ----------------------------------------------------------- */
const VERBS = [];
const VERB_BY_INF = new Map();
const VERB_BY_PRES = new Map();
const VERB_BY_PAST = new Map();

function mapPush(m, k, v) {
  if (!m.has(k)) m.set(k, []);
  m.get(k).push(v);
}

for (const line of LEX_VERBS) {
  const f = line.split('|');
  const e = { inf: f[0], lemma: f[0], pres3: f[1], past3: f[2],
              gov: f[3] === '-' ? null : f[3], cefr: f[4], gloss: f[5],
              pos: 'verb' };
  e.refl = endsWith(e.inf, 'tis');
  e.infStem = chop(e.inf, e.refl ? 'tis' : 'ti');
  /* strip the reflexive -si before cutting the stems */
  const p3 = e.refl ? chop(e.pres3, 'si') : e.pres3;
  const t3 = e.refl ? chop(e.past3, 'si') : e.past3;
  e.presBase = p3;
  e.pastBase = t3;
  e.conj = conjOf(p3);
  e.presStem = p3.slice(0, -1);               /* soft stem: jauci-, keli-  */
  if (endsWith(e.presStem, 'i')) {            /* hard stem: jaut-, kel-    */
    const h = harden(chop(e.presStem, 'i'));
    e.hardStem = h[h.length - 1];
  } else {
    e.hardStem = e.presStem;
  }
  e.pastType = endsWith(t3, 'ė') ? 'e' : 'o';
  e.pastStem = t3.slice(0, -1);
  e.futBase = futureBase(e.infStem);
  VERBS.push(e);
  mapPush(VERB_BY_INF, e.inf, e);
  mapPush(VERB_BY_PRES, p3, e);
  mapPush(VERB_BY_PAST, t3, e);
}

/* --- adjectives ------------------------------------------------------- */
const ADJS = [];
const ADJ_BY_LEMMA = new Map();
const ADJ_BY_STEM = new Map();
const ADJ_BY_DEGSTEM = new Map();
for (const line of LEX_ADJ) {
  const f = line.split('|');
  const e = { lemma: f[0], type: f[1], cefr: f[2], gloss: f[3], pos: 'adj' };
  const p = ADJ_PARADIGMS[e.type] || ADJ_PARADIGMS.a_as;
  e.stem = chop(e.lemma, p.lemmaEnd);
  /* didelis is the one common adjective whose comparative is cut back
   * to the root: didelis -> didesnis, didziausias. */
  e.degStem = (e.lemma === 'didelis') ? 'did' : e.stem;
  ADJS.push(e);
  mapPush(ADJ_BY_LEMMA, e.lemma, e);
  mapPush(ADJ_BY_STEM, e.stem, e);
  mapPush(ADJ_BY_DEGSTEM, e.degStem, e);
  if (e.degStem !== e.stem) mapPush(ADJ_BY_DEGSTEM, e.stem, e);
}

/* ====================================================================
 * 16. Reverse rules for nouns and adjectives
 *
 * A reverse rule says: "if the form ends in <end>, it may be <slot> of
 * a <para> word whose lemma is stem + <lemmaEnd>".
 * ==================================================================== */

const NOUN_RULES = [];
for (const name of Object.keys(NOUN_PARADIGMS)) {
  const p = NOUN_PARADIGMS[name];
  const add = (slot, end, isAlt) => {
    if (end === 'NOM') return;
    NOUN_RULES.push({
      end: end, para: name, slot: slot, lemmaEnd: p.lemmaEnd,
      stemBased: !!p.stemBased,
      soft: !!(p.soft && p.soft.indexOf(slot) >= 0),
      alt: !!isAlt
    });
  };
  for (const slot of Object.keys(p.e)) add(slot, p.e[slot], false);
  if (p.alt) for (const slot of Object.keys(p.alt))
    for (const end of p.alt[slot]) add(slot, end, true);
  /* a -j- stem swallows the -i- of the ending: atvejis -> atvejo, atveju */
  if (p.jAbsorb) for (const slot of Object.keys(p.e)) {
    const end = p.e[slot];
    if (end.length > 1 && end.charAt(0) === 'i' && VOWELS.has(end.charAt(1))) {
      NOUN_RULES.push({ end: end.slice(1), para: name, slot: slot,
                        lemmaEnd: p.lemmaEnd, stemBased: !!p.stemBased,
                        soft: false, requireJ: true });
    }
  }
}
NOUN_RULES.sort((a, b) => b.end.length - a.end.length);

const ADJ_RULES = [];
for (const name of Object.keys(ADJ_PARADIGMS)) {
  const p = ADJ_PARADIGMS[name];
  const blocks = { m_sg: ['m', 'sg'], m_pl: ['m', 'pl'],
                   f_sg: ['f', 'sg'], f_pl: ['f', 'pl'] };
  for (const b of Object.keys(blocks)) {
    for (const c of Object.keys(p[b])) {
      ADJ_RULES.push({ end: p[b][c], type: name, gender: blocks[b][0],
                       number: blocks[b][1], kase: c, form: 'plain' });
    }
    const altKey = 'alt' + b;
    if (p[altKey]) for (const c of Object.keys(p[altKey]))
      for (const end of p[altKey][c])
        ADJ_RULES.push({ end: end, type: name, gender: blocks[b][0],
                         number: blocks[b][1], kase: c, form: 'plain', alt: true });
    /* definite (pronominal) forms: gerasis, geroji, gerajam ... */
    const d = ADJ_DEFINITE[name];
    if (d && d[b]) for (const c of Object.keys(d[b]))
      ADJ_RULES.push({ end: d[b][c], type: name, gender: blocks[b][0],
                       number: blocks[b][1], kase: c, form: 'definite' });
  }
  /* the impersonal "neuter": Man salta. */
  ADJ_RULES.push({ end: p.neut, type: name, gender: 'n', number: null,
                   kase: null, form: 'neuter' });
  /* plain adverb: gerai, graziai */
  ADJ_RULES.push({ end: p.adv, type: name, gender: null, number: null,
                   kase: null, form: 'adverb' });
}

/* Comparative -esnis declines exactly like didelis (a_is);
 * superlative -iausias declines like zalias (a_ias). Both are built on
 * the bare adjective stem, so the reverse rule just carries the extra
 * material in front of the case ending. */
const CMP_BASE = ADJ_PARADIGMS.a_is;
const SUP_BASE = ADJ_PARADIGMS.a_ias;
const DEGREE_RULES = [];
(function buildDegreeRules() {
  const blocks = { m_sg: ['m', 'sg'], m_pl: ['m', 'pl'],
                   f_sg: ['f', 'sg'], f_pl: ['f', 'pl'] };
  for (const b of Object.keys(blocks)) {
    for (const c of Object.keys(CMP_BASE[b]))
      DEGREE_RULES.push({ end: 'esn' + CMP_BASE[b][c], degree: 'comparative',
                          gender: blocks[b][0], number: blocks[b][1], kase: c });
    for (const c of Object.keys(SUP_BASE[b]))
      DEGREE_RULES.push({ end: 'iaus' + SUP_BASE[b][c], degree: 'superlative',
                          gender: blocks[b][0], number: blocks[b][1], kase: c,
                          soft: true });
  }
  for (const r of DEGREE_RULES.slice())
    if (r.degree === 'superlative')
      DEGREE_RULES.push(Object.assign({}, r, { end: r.end.slice(1),
                                               requireJ: true }));
  DEGREE_RULES.push({ end: 'iau', degree: 'comparative', adverb: true, soft: true });
  DEGREE_RULES.push({ end: 'iausiai', degree: 'superlative', adverb: true, soft: true });
})();

/* ====================================================================
 * 17. Reverse rules for verbs
 * ==================================================================== */

const VERB_RULES = [];
function vr(end, o) {
  if (end === null || end === undefined) return;
  o.end = end;
  VERB_RULES.push(o);
}

(function buildVerbRules() {
  const vowelOf = { 1: 'a', 2: 'i', 3: 'o' };

  for (const conj of [1, 2, 3]) {
    const v = vowelOf[conj];
    PRES_ENDINGS[conj].forEach(function (e, i) {
      vr(e, { kind: 'pres', conj: conj, vowel: v, slot: 'pres_' + PERSON_SLOT[i],
              person: PERSON_SLOT[i], soft: (conj === 2 && i === 0),
              hardStem: (conj === 1 && i === 1) });
    });
    PRES_REFL[conj].forEach(function (e, i) {
      vr(e, { kind: 'pres', conj: conj, vowel: v, slot: 'pres_' + PERSON_SLOT[i],
              person: PERSON_SLOT[i], refl: true, soft: (conj === 2 && i === 0),
              hardStem: (conj === 1 && i === 1) });
    });
  }

  PAST_O.forEach(function (e, i) {
    vr(e, { kind: 'past', vowel: 'o', slot: 'past_' + PERSON_SLOT[i],
            person: PERSON_SLOT[i] });
  });
  PAST_E.forEach(function (e, i) {
    vr(e, { kind: 'past', vowel: 'ė', slot: 'past_' + PERSON_SLOT[i],
            person: PERSON_SLOT[i], soft: (i === 0) });
  });
  PAST_O_REFL.forEach(function (e, i) {
    vr(e, { kind: 'past', vowel: 'o', slot: 'past_' + PERSON_SLOT[i],
            person: PERSON_SLOT[i], refl: true });
  });
  PAST_E_REFL.forEach(function (e, i) {
    vr(e, { kind: 'past', vowel: 'ė', slot: 'past_' + PERSON_SLOT[i],
            person: PERSON_SLOT[i], refl: true, soft: (i === 0) });
  });

  FUT_ENDINGS.forEach(function (e, i) {
    vr(e, { kind: 'fut', slot: 'fut_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            bare: e === '' });
  });
  FUT_REFL.forEach(function (e, i) {
    vr(e, { kind: 'fut', slot: 'fut_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            refl: true });
  });

  FREQ_ENDINGS.forEach(function (e, i) {
    vr(e, { kind: 'inf', slot: 'freq_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            tense: 'freq' });
  });
  FREQ_REFL.forEach(function (e, i) {
    vr(e, { kind: 'inf', slot: 'freq_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            tense: 'freq', refl: true });
  });

  COND_ENDINGS.forEach(function (e, i) {
    vr(e, { kind: 'inf', slot: 'cond_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            mood: 'conditional' });
  });
  for (const k of Object.keys(COND_ALT))
    for (const e of COND_ALT[k])
      vr(e, { kind: 'inf', slot: 'cond_' + PERSON_SLOT[k], person: PERSON_SLOT[k],
              mood: 'conditional' });
  COND_REFL.forEach(function (e, i) {
    vr(e, { kind: 'inf', slot: 'cond_' + PERSON_SLOT[i], person: PERSON_SLOT[i],
            mood: 'conditional', refl: true });
  });

  IMP_ENDINGS.forEach(function (e, i) {
    if (!IMP_PERSON[i]) return;
    vr(e, { kind: 'imp', slot: 'imp_' + IMP_PERSON[i], person: IMP_PERSON[i],
            mood: 'imperative' });
  });
  IMP_REFL.forEach(function (e, i) {
    if (!IMP_PERSON[i]) return;
    vr(e, { kind: 'imp', slot: 'imp_' + IMP_PERSON[i], person: IMP_PERSON[i],
            mood: 'imperative', refl: true });
  });

  vr('ti', { kind: 'inf', slot: 'inf' });
  vr('tis', { kind: 'inf', slot: 'inf', refl: true });

  /* ---- participles ---- */
  const blocks = { m_sg: ['m', 'sg'], m_pl: ['m', 'pl'],
                   f_sg: ['f', 'sg'], f_pl: ['f', 'pl'] };

  /* present active: dirbantis / dirbanti, mylintis / mylinti */
  for (const infix of [['an', [1, 3]], ['in', [2]]]) {
    for (const b of Object.keys(blocks)) {
      for (const c of Object.keys(PART_PRES_SUFFIX[b])) {
        vr(infix[0] + PART_PRES_SUFFIX[b][c], {
          kind: 'pres', conjSet: infix[1], part: 'pres-active',
          gender: blocks[b][0], number: blocks[b][1], kase: c,
          slot: 'part_pres' });
      }
    }
  }
  /* short present active: dirbas / dirba, mylis / myli */
  for (const conj of [1, 2, 3]) {
    const s = PART_PRES_SHORT[conj];
    vr(s[0], { kind: 'pres', conjSet: [conj], part: 'pres-active-short',
               gender: 'm', number: 'sg', kase: 'nom', slot: 'part_pres' });
    vr(s[1], { kind: 'pres', conjSet: [conj], part: 'pres-active-short',
               gender: 'm', number: 'pl', kase: 'nom', slot: 'part_pres' });
  }
  /* past active: dirbes / dirbusi */
  for (const b of Object.keys(blocks)) {
    for (const c of Object.keys(PART_PAST_SUFFIX[b])) {
      const suf = PART_PAST_SUFFIX[b][c];
      vr(suf, { kind: 'past', vowelSet: ['o', 'ė'], part: 'past-active',
                gender: blocks[b][0], number: blocks[b][1], kase: c,
                slot: 'part_past', soft: suf.charAt(0) === 'u' });
    }
  }
  /* past passive: dirbtas / dirbta -- declines like geras */
  for (const b of Object.keys(blocks)) {
    for (const c of Object.keys(ADJ_PARADIGMS.a_as[b])) {
      vr('t' + ADJ_PARADIGMS.a_as[b][c], {
        kind: 'inf', part: 'past-passive', gender: blocks[b][0],
        number: blocks[b][1], kase: c, slot: 'part_pasv' });
    }
  }
  /* present passive: dirbamas, matomas, mylimas -- also like geras */
  for (const pair of [['am', [1]], ['om', [3]], ['im', [2]]]) {
    for (const b of Object.keys(blocks)) {
      for (const c of Object.keys(ADJ_PARADIGMS.a_as[b])) {
        vr(pair[0] + ADJ_PARADIGMS.a_as[b][c], {
          kind: 'pres', conjSet: pair[1], part: 'pres-passive',
          gender: blocks[b][0], number: blocks[b][1], kase: c,
          slot: 'part_pasv_pres' });
      }
    }
  }
  /* half-participle (pusdalyvis): dirbdamas, dirbdama, dirbdami, dirbdamos */
  vr('damas', { kind: 'inf', part: 'half', gender: 'm', number: 'sg', slot: 'part_half' });
  vr('dama', { kind: 'inf', part: 'half', gender: 'f', number: 'sg', slot: 'part_half' });
  vr('dami', { kind: 'inf', part: 'half', gender: 'm', number: 'pl', slot: 'part_half' });
  vr('damos', { kind: 'inf', part: 'half', gender: 'f', number: 'pl', slot: 'part_half' });
  vr('damasis', { kind: 'inf', part: 'half', gender: 'm', number: 'sg', refl: true, slot: 'part_half' });
  vr('damasi', { kind: 'inf', part: 'half', gender: 'f', number: 'sg', refl: true, slot: 'part_half' });
  /* gerund (padalyvis): dirbant, mylint, dirbus, dirbdavus, dirbsiant */
  vr('ant', { kind: 'pres', conjSet: [1, 3], part: 'gerund-pres', slot: 'ger' });
  vr('int', { kind: 'pres', conjSet: [2], part: 'gerund-pres', slot: 'ger' });
  vr('us', { kind: 'past', vowelSet: ['o', 'ė'], part: 'gerund-past',
             slot: 'ger', lexOnly: true });
  vr('davus', { kind: 'inf', part: 'gerund-freq', slot: 'ger' });
  vr('siant', { kind: 'inf', part: 'gerund-fut', slot: 'ger' });
  /* participle of necessity: darytinas */
  vr('tinas', { kind: 'inf', part: 'necessity', gender: 'm', number: 'sg', slot: 'part_nec' });
  vr('tina', { kind: 'inf', part: 'necessity', gender: 'f', number: 'sg', slot: 'part_nec' });
})();

VERB_RULES.sort(function (a, b) { return b.end.length - a.end.length; });

/* ====================================================================
 * 18. Closed-class form index
 * ==================================================================== */

const FORM_INDEX = new Map();
function addForm(form, a) {
  if (!form || form === '-') return;
  mapPush(FORM_INDEX, form, a);
}

(function buildClosed() {
  const order = ['nom', 'gen', 'dat', 'acc', 'ins', 'loc'];
  const blockInfo = {
    m_sg: ['m', 'sg'], m_pl: ['m', 'pl'], f_sg: ['f', 'sg'],
    f_pl: ['f', 'pl'], c_sg: [null, 'sg'], c_pl: [null, 'pl']
  };

  for (const row of PRONOUN_TABLE) {
    const lemma = row[0], gloss = row[1], sub = row[2], blocks = row[3];
    for (const b of Object.keys(blocks)) {
      const forms = blocks[b].split(/\s+/);
      forms.forEach(function (f, i) {
        addForm(f, { lemma: lemma, pos: 'pron', subtype: sub, gloss: gloss,
                     case: order[i], number: blockInfo[b][1],
                     gender: blockInfo[b][0], cefr: 'A1', base: 0.95 });
      });
    }
  }
  for (const row of POSSESSIVES)
    addForm(row[0], { lemma: row[0], pos: 'pron', subtype: 'poss',
                      gloss: row[1], case: null, number: null, gender: null,
                      cefr: 'A1', base: 0.8,
                      note: 'indeclinable possessive' });

  for (const row of NUMERAL_TABLE) {
    const lemma = row[0], val = row[1], govt = row[2], blocks = row[3];
    for (const b of Object.keys(blocks)) {
      const forms = blocks[b].split(/\s+/);
      forms.forEach(function (f, i) {
        addForm(f, { lemma: lemma, pos: 'num', gloss: String(val),
                     value: val, case: order[i], number: blockInfo[b][1],
                     gender: blockInfo[b][0], cefr: 'A1', base: 0.95,
                     counted: govt });
      });
    }
  }
  for (const row of NUMERAL_FLAT)
    addForm(row[0], { lemma: row[0], pos: 'num', gloss: String(row[1]),
                      value: row[1], case: null, number: null, gender: null,
                      cefr: 'A1', base: 0.9, counted: 'gen_pl' });

  for (const line of LEX_ADV) {
    const f = line.split('|');
    addForm(f[0], { lemma: f[0], pos: 'adv', cefr: f[1], gloss: f[2], base: 0.9 });
  }
  for (const line of LEX_FUNC) {
    const f = line.split('|');
    addForm(f[0], { lemma: f[0], pos: f[1], cefr: f[2], gloss: f[3], base: 0.95 });
  }
  for (const row of PREPOSITIONS)
    addForm(row[0], { lemma: row[0], pos: 'prep', cases: row[1], gloss: row[2],
                      note: row[3], cefr: 'A1', base: 0.95 });

  /* --- nouns whose paradigm cannot be generated ---------------------- */
  const irregularNouns = [
    { lemma: 'žmogus', gender: 'm', decl: 4, cefr: 'A1', gloss: 'person, human',
      sg: 'žmogus žmogaus žmogui žmogų žmogumi žmoguje žmogau',
      pl: 'žmonės žmonių žmonėms žmones žmonėmis žmonėse žmonės',
      note: 'suppletive plural: zmogus -> zmones' },
    { lemma: 'mėnuo', gender: 'm', decl: 5, cefr: 'A1', gloss: 'month',
      sg: 'mėnuo mėnesio mėnesiui mėnesį mėnesiu mėnesyje mėnesie',
      pl: 'mėnesiai mėnesių mėnesiams mėnesius mėnesiais mėnesiuose mėnesiai',
      note: 'mixed 5th/1st declension' }
  ];
  const caseOrder7 = ['nom', 'gen', 'dat', 'acc', 'ins', 'loc', 'voc'];
  for (const n of irregularNouns) {
    for (const num of ['sg', 'pl']) {
      if (!n[num]) continue;
      n[num].split(/\s+/).forEach(function (f, i) {
        addForm(f, { lemma: n.lemma, pos: 'noun', gender: n.gender,
                     decl: n.decl, case: caseOrder7[i], number: num,
                     cefr: n.cefr, gloss: n.gloss, note: n.note,
                     base: i === 6 ? 0.3 : 0.95 });
      });
    }
  }
  /* A few single forms that the regular paradigm gets wrong. */
  const irregularForms = [
    /* moteris shortens the genitive singular: moters, not moteries */
    ['moters', 'moteris', 'f', 3, 'gen', 'sg', 'A1', 'woman']
  ];
  for (const r of irregularForms)
    addForm(r[0], { lemma: r[1], pos: 'noun', gender: r[2], decl: r[3],
                    case: r[4], number: r[5], cefr: r[6], gloss: r[7],
                    base: 0.95, note: 'irregular form' });

  addForm('meniu', { lemma: 'meniu', pos: 'noun', gender: 'm', decl: null,
                     case: null, number: null, cefr: 'A2', gloss: 'menu',
                     note: 'indeclinable loanword', base: 0.9 });

  /* --- buti: the one verb with a suppletive present ------------------- */
  const buti = VERB_BY_INF.get('būti') ? VERB_BY_INF.get('būti')[0] : null;
  if (buti) {
    const spec = [
      ['esu', '1sg', 'pres'], ['esi', '2sg', 'pres'], ['yra', '3', 'pres'],
      ['esame', '1pl', 'pres'], ['esate', '2pl', 'pres'],
      ['bus', '3', 'fut'],
      ['nėra', '3', 'pres']
    ];
    for (const s of spec)
      addForm(s[0], { lemma: 'būti', pos: 'verb', tense: s[2],
                      person: s[1].slice(0, 1) === '3' ? 3 : Number(s[1][0]),
                      number: s[1].length > 1 ? s[1].slice(1) : null,
                      mood: 'indicative', reflexive: false,
                      negated: s[0] === 'nėra',
                      gloss: buti.gloss, cefr: 'A1', conj: 1, base: 0.98,
                      note: 'suppletive present of buti' });
    for (const p of [['esąs', 'm', 'sg'], ['esanti', 'f', 'sg'],
                     ['esą', 'm', 'pl'], ['esančios', 'f', 'pl'],
                     ['esantis', 'm', 'sg']])
      addForm(p[0], { lemma: 'būti', pos: 'verb', part: 'pres-active',
                      gender: p[1], number: p[2], case: 'nom',
                      tense: 'pres', mood: 'participle', reflexive: false,
                      gloss: buti.gloss, cefr: 'B1', base: 0.8 });
    addForm('esant', { lemma: 'būti', pos: 'verb', part: 'gerund-pres',
                       tense: 'pres', mood: 'gerund', reflexive: false,
                       gloss: buti.gloss, cefr: 'B2+', base: 0.7 });
  }
})();

/* ====================================================================
 * 19. Generation (used by lemmaOf verification, tests and the UI)
 * ==================================================================== */

function nounForms(entry) {
  const p = NOUN_PARADIGMS[entry.para];
  if (!p) return {};
  const stem = entry.stem;
  const out = {};
  for (const slot of Object.keys(p.e)) {
    let end = p.e[slot];
    if (end === 'NOM') { out[slot] = entry.lemma; continue; }
    if (slot === 'gen_pl' && entry.gpl) { out[slot] = stem + entry.gpl; continue; }
    const base = (p.soft && p.soft.indexOf(slot) >= 0) ? soften(stem) : stem;
    out[slot] = p.jAbsorb ? joinJ(base, end) : join(base, end);
  }
  if (entry.plOnly) for (const k of Object.keys(out))
    if (endsWith(k, '_sg')) delete out[k];
  return out;
}

function adjForms(entry) {
  const p = ADJ_PARADIGMS[entry.type];
  const out = {};
  const blocks = ['m_sg', 'm_pl', 'f_sg', 'f_pl'];
  for (const b of blocks) for (const c of Object.keys(p[b])) {
    let base = entry.stem;
    /* hard stem in the masculine nominative/dative plural of soft types:
     * tuscias -> tusti, tustiems */
    if (entry.type === 'a_ias' && b === 'm_pl' && (c === 'nom' || c === 'dat'))
      base = harden(entry.stem)[harden(entry.stem).length - 1];
    out[b + '_' + c] = join(base, p[b][c]);
  }
  out.neuter = entry.stem + p.neut;
  out.adverb = join(entry.stem, p.adv);
  out.comparative = entry.degStem + 'esnis';
  out.superlative = joinJ(soften(entry.degStem), 'iausias');
  out.comparative_adv = joinJ(soften(entry.degStem), 'iau');
  out.superlative_adv = joinJ(soften(entry.degStem), 'iausiai');
  return out;
}

function verbForms(entry) {
  const out = {};
  const e = entry;
  const put = function (k, v) { if (v) out[k] = v; };
  const presSet = e.refl ? PRES_REFL[e.conj] : PRES_ENDINGS[e.conj];
  presSet.forEach(function (end, i) {
    let stem = e.presStem;
    if (e.conj === 2 && i === 0) stem = soften(e.presStem);
    if (e.conj === 1 && i === 1) stem = e.hardStem;
    put('pres_' + PERSON_SLOT[i], join(stem, end));
  });
  const pastSet = e.pastType === 'e'
    ? (e.refl ? PAST_E_REFL : PAST_E)
    : (e.refl ? PAST_O_REFL : PAST_O);
  pastSet.forEach(function (end, i) {
    let stem = e.pastStem;
    if (e.pastType === 'e' && i === 0) stem = soften(e.pastStem);
    put('past_' + PERSON_SLOT[i], join(stem, end));
  });
  (e.refl ? FUT_REFL : FUT_ENDINGS).forEach(function (end, i) {
    put('fut_' + PERSON_SLOT[i], e.futBase + end);
  });
  (e.refl ? FREQ_REFL : FREQ_ENDINGS).forEach(function (end, i) {
    put('freq_' + PERSON_SLOT[i], e.infStem + end);
  });
  (e.refl ? COND_REFL : COND_ENDINGS).forEach(function (end, i) {
    put('cond_' + PERSON_SLOT[i], e.infStem + end);
  });
  (e.refl ? IMP_REFL : IMP_ENDINGS).forEach(function (end, i) {
    if (end) put('imp_' + IMP_PERSON[i], imperativeStem(e.infStem) + end);
  });
  put('inf', e.inf);
  const infix = e.conj === 2 ? 'in' : 'an';
  put('part_pres_m_sg', e.presStem.replace(/i$/, '') + infix + 'tis');
  put('part_pres_f_sg', e.presStem.replace(/i$/, '') + infix + 'ti');
  put('part_pres_short', e.presStem.replace(/i$/, '') +
      (e.conj === 2 ? 'įs' : 'ąs'));
  put('part_past_m_sg', e.pastStem + 'ęs');
  put('part_past_f_sg', e.pastStem + 'usi');
  put('part_pasv_m_sg', e.infStem + 'tas');
  put('part_pasv_f_sg', e.infStem + 'ta');
  put('part_pres_pasv_m_sg', e.presBase + 'mas');
  put('part_half_m_sg', e.infStem + (e.refl ? 'damasis' : 'damas'));
  put('part_half_f_sg', e.infStem + (e.refl ? 'damasi' : 'dama'));
  put('ger_pres', e.presStem.replace(/i$/, '') + infix + 't');
  put('ger_past', e.pastStem + 'us');
  return out;
}

/* ====================================================================
 * 20. Analysis
 * ==================================================================== */

const TYPE_LABEL = {
  a_as: '-as/-a', a_ias: '-ias/-ia', a_us: '-us/-i',
  a_is: '-is/-ė', a_inis: '-inis/-inė'
};

function dash(end) { return end ? '-' + end : 'zero ending'; }

function clamp(x) { return Math.max(0.05, Math.min(0.99, x)); }

function cefrP(c) { return CEFR_PRIOR[c] || 0.9; }

/* ---- builders ------------------------------------------------------ */

function mkNoun(e, slot, end, penalty) {
  const parts = slot.split('_');
  const kase = parts[0], num = parts[1];
  const why = end === null
    ? 'the dictionary form of a ' + ORDINAL[e.decl] + '-declension ' +
      GENDER_NAME[e.gender] + ' noun'
    : 'the ending ' + dash(end) + ' on a ' + ORDINAL[e.decl] +
      '-declension ' + GENDER_NAME[e.gender] + ' noun marks the ' +
      CASE_NAME[kase] + ' ' + NUM_NAME[num];
  return {
    lemma: e.lemma, pos: 'noun', case: kase, number: num, gender: e.gender,
    declension: e.decl, person: null, tense: null, mood: null,
    reflexive: false, gloss: e.gloss, cefr: e.cefr,
    score: (SLOT_PRIOR[slot] || 0.5) * cefrP(e.cefr) * (penalty || 1),
    why: why
  };
}

function mkAdj(e, r, end) {
  const label = TYPE_LABEL[e.type] || e.type;
  let why = 'the ending ' + dash(end) + ' on a ' + label + ' adjective';
  if (r.form === 'neuter')
    why = 'the ending ' + dash(end) + ' is the impersonal (neuter) form of ' +
          'the ' + label + ' adjective -- used with no noun, as in "man ' +
          e.stem + end + '"';
  else if (r.form === 'adverb')
    why = 'the ending ' + dash(end) + ' turns the ' + label +
          ' adjective into an adverb';
  else if (r.form === 'definite')
    why += ' is a definite (pronominal) form marking the ' +
           CASE_NAME[r.kase] + ' ' + NUM_NAME[r.number] + ' ' +
           GENDER_NAME[r.gender] + ', singling the noun out';
  else
    why += ' marks the ' + CASE_NAME[r.kase] + ' ' + NUM_NAME[r.number] +
           ' ' + GENDER_NAME[r.gender] + ', agreeing with its noun';
  const slot = r.kase ? r.kase + '_' + r.number : 'nom_sg';
  let base = (SLOT_PRIOR[slot] || 0.5) * cefrP(e.cefr);
  if (r.form === 'definite') base *= 0.45;
  if (r.form === 'neuter') base *= 0.55;
  if (r.form === 'adverb') base *= 0.8;
  if (r.alt) base *= 0.6;
  return {
    lemma: e.lemma, pos: r.form === 'adverb' ? 'adv' : 'adj',
    case: r.kase || null, number: r.number || null, gender: r.gender || null,
    declension: null, person: null, tense: null, mood: null, reflexive: false,
    definite: r.form === 'definite', gloss: e.gloss, cefr: e.cefr,
    score: base, why: why
  };
}

function mkDegree(e, r, end) {
  const word = r.degree === 'comparative' ? 'comparative' : 'superlative';
  const marker = r.degree === 'comparative' ? '-esnis/-esnė' : '-iausias/-iausia';
  let why;
  if (r.adverb)
    why = 'the ending ' + dash(end) + ' is the ' + word +
          ' of the adverb from ' + e.lemma;
  else
    why = 'the ' + word + ' marker ' + marker + ' plus the ending ' +
          dash(end) + ' marks the ' + CASE_NAME[r.kase] + ' ' +
          NUM_NAME[r.number] + ' ' + GENDER_NAME[r.gender];
  const slot = r.kase ? r.kase + '_' + r.number : 'nom_sg';
  return {
    lemma: e.lemma, pos: r.adverb ? 'adv' : 'adj',
    case: r.kase || null, number: r.number || null, gender: r.gender || null,
    declension: null, person: null, tense: null, mood: null, reflexive: false,
    degree: r.degree, gloss: e.gloss, cefr: e.cefr,
    score: (SLOT_PRIOR[slot] || 0.5) * cefrP(e.cefr) * 0.8,
    why: why
  };
}

function mkVerb(e, r, end) {
  const personDigit = r.person ? Number(r.person.charAt(0)) : null;
  const num = r.person && r.person.length > 1 ? r.person.slice(1)
            : (r.person === '3' ? null : null);
  let tense = null, mood = 'indicative';
  if (r.slot) {
    if (r.slot.indexOf('pres_') === 0) tense = 'pres';
    else if (r.slot.indexOf('past_') === 0) tense = 'past';
    else if (r.slot.indexOf('fut_') === 0) tense = 'fut';
    else if (r.slot.indexOf('freq_') === 0) tense = 'freq';
    else if (r.slot.indexOf('cond_') === 0) mood = 'conditional';
    else if (r.slot.indexOf('imp_') === 0) mood = 'imperative';
    else if (r.slot === 'inf') mood = 'infinitive';
  }
  if (r.mood) mood = r.mood;
  if (r.part) { mood = r.part.indexOf('gerund') === 0 ? 'gerund' : 'participle'; }

  let why;
  if (r.part) {
    const names = {
      'pres-active': 'present active participle ("the one who is ...-ing")',
      'pres-active-short': 'short present active participle',
      'past-active': 'past active participle ("the one who has ...-ed")',
      'past-passive': 'past passive participle ("...-ed", used like an adjective)',
      'pres-passive': 'present passive participle ("being ...-ed")',
      'half': 'half-participle (pusdalyvis): "while ...-ing", same subject as the main verb',
      'gerund-pres': 'gerund (padalyvis): "while ...-ing", a different subject',
      'gerund-past': 'past gerund: "having ...-ed"',
      'gerund-freq': 'frequentative gerund',
      'gerund-fut': 'future gerund',
      'necessity': 'participle of necessity ("to be ...-ed")'
    };
    why = 'the suffix ' + dash(end) + ' makes the ' + (names[r.part] || r.part) +
          ' of ' + e.inf;
    if (r.kase) why += ', here in the ' + CASE_NAME[r.kase] + ' ' +
                        NUM_NAME[r.number] + ' ' + GENDER_NAME[r.gender];
  } else if (r.slot === 'inf') {
    why = 'the ending ' + dash(end) + ' is the infinitive';
  } else if (mood === 'imperative') {
    why = 'the ending ' + dash(end) + ' is the imperative (' +
          PERSON_NAME[personDigit] + ' ' + (num ? NUM_NAME[num] : '') + ')';
  } else if (mood === 'conditional') {
    why = 'the ending ' + dash(end) + ' is the conditional/subjunctive, ' +
          PERSON_NAME[personDigit] + (num ? ' ' + NUM_NAME[num] : '');
  } else {
    why = 'the ending ' + dash(end) + ' marks the ' + PERSON_NAME[personDigit] +
          (num ? ' ' + NUM_NAME[num] : ' (both numbers)') + ' of the ' +
          TENSE_NAME[tense] + ', ' + ORDINAL[e.conj] + ' conjugation (3sg ' +
          e.pres3 + ')';
  }
  if (e.refl) why += '; the -si- marks the verb as reflexive';

  const slotKey = r.kase ? r.kase + '_' + r.number : null;
  const prior = r.part
    ? 0.62 * (slotKey ? (SLOT_PRIOR[slotKey] || 0.6) : 0.9)
    : (VERB_PRIOR[r.slot] || 0.5);
  return {
    lemma: e.inf, pos: 'verb', case: r.kase || null,
    number: r.number || num || null, gender: r.gender || null,
    declension: null, person: personDigit, tense: tense, mood: mood,
    reflexive: !!e.refl, participle: r.part || null,
    conjugation: e.conj, government: e.gov, gloss: e.gloss, cefr: e.cefr,
    score: prior * cefrP(e.cefr),
    why: why
  };
}

/* ---- lookups -------------------------------------------------------- */

function nounAnalyses(form, out) {
  for (const r of NOUN_RULES) {
    if (!endsWith(form, r.end) || form.length <= r.end.length) continue;
    const stem0 = chop(form, r.end);
    if (r.requireJ && !endsWith(stem0, 'j')) continue;
    const stems = r.soft ? harden(stem0) : [stem0];
    for (const st of stems) {
      const entries = NOUN_BY_STEM.get(st);
      if (!entries) continue;
      for (const e of entries) {
        if (e.para !== r.para) continue;
        if (e.plOnly && endsWith(r.slot, '_sg')) continue;
        if (!e.plOnly && e.gpl && r.slot === 'gen_pl' && r.end !== e.gpl) continue;
        out.push(mkNoun(e, r.slot, r.end, r.alt ? 0.6 : 1));
      }
    }
  }
  /* the dictionary form itself (nominative singular, or the nominative
   * plural of a pluralia tantum noun) */
  const direct = NOUN_BY_LEMMA.get(form);
  if (direct) for (const e of direct) {
    const p = NOUN_PARADIGMS[e.para];
    if (!p) continue;
    if (e.plOnly) out.push(mkNoun(e, 'nom_pl', p.e.nom_pl, 1));
    else out.push(mkNoun(e, 'nom_sg', p.stemBased ? null : p.e.nom_sg, 1));
  }
}

function adjAnalyses(form, out) {
  for (const r of ADJ_RULES) {
    if (!endsWith(form, r.end) || form.length <= r.end.length) continue;
    const st = chop(form, r.end);
    const cands = [st];
    /* soft types de-palatalise in the masculine nom/dat plural */
    if (r.type === 'a_ias' && r.number === 'pl' && r.gender === 'm') {
      for (const h of harden(st)) if (cands.indexOf(h) < 0) cands.push(h);
      const sf = soften(st);
      if (cands.indexOf(sf) < 0) cands.push(sf);
    }
    for (const c of cands) {
      const entries = ADJ_BY_STEM.get(c);
      if (!entries) continue;
      for (const e of entries) {
        if (e.type !== r.type) continue;
        out.push(mkAdj(e, r, r.end));
      }
    }
  }
  for (const r of DEGREE_RULES) {
    if (!endsWith(form, r.end) || form.length <= r.end.length) continue;
    const st0 = chop(form, r.end);
    if (r.requireJ && !endsWith(st0, 'j')) continue;
    const stems = r.soft ? harden(st0) : [st0];
    for (const st of stems) {
      const entries = ADJ_BY_DEGSTEM.get(st);
      if (!entries) continue;
      for (const e of entries) out.push(mkDegree(e, r, r.end));
    }
  }
}

function verbEntriesFor(r, form) {
  const res = [];
  const seen = new Set();
  const push = function (e) {
    if (!e || seen.has(e.inf)) return;
    seen.add(e.inf); res.push(e);
  };
  const byInf = function (stem, wantRefl) {
    const a = VERB_BY_INF.get(stem + 'ti') || [];
    const b = VERB_BY_INF.get(stem + 'tis') || [];
    for (const e of a.concat(b))
      if (wantRefl === null || !!e.refl === !!wantRefl) push(e);
  };

  if (r.bare) {                              /* future 3rd person: dirbs */
    for (const is of futureBaseInverse(form)) byInf(is, !!r.refl);
    return res;
  }
  if (!endsWith(form, r.end) || form.length <= r.end.length) return res;
  const stem0 = chop(form, r.end);
  const stems = r.soft ? harden(stem0) : [stem0];

  for (const st of stems) {
    if (r.kind === 'pres') {
      const conjs = r.conjSet || [r.conj];
      for (const c of conjs) {
        const v = c === 1 ? 'a' : c === 2 ? 'i' : 'o';
        const keys = [join(st, v)];
        if (r.hardStem) keys.push(join(soften(st) + 'i', v));
        for (const k of keys) {
          const es = VERB_BY_PRES.get(k);
          if (es) for (const e of es)
            if (e.conj === c && (r.part ? true : !!e.refl === !!r.refl)) push(e);
        }
      }
    } else if (r.kind === 'past') {
      const vs = r.vowelSet || [r.vowel];
      for (const v of vs) {
        const es = VERB_BY_PAST.get(st + v);
        if (es) for (const e of es)
          if (r.part ? true : !!e.refl === !!r.refl) push(e);
      }
    } else if (r.kind === 'inf') {
      byInf(st, r.part ? null : (r.refl === undefined ? false : !!r.refl));
    } else if (r.kind === 'fut') {
      for (const is of futureBaseInverse(st)) byInf(is, !!r.refl);
    } else if (r.kind === 'imp') {
      for (const cand of [st, st + 'g', st + 'k']) byInf(cand, !!r.refl);
    }
  }
  return res;
}

function verbAnalyses(form, out) {
  for (const r of VERB_RULES) {
    const entries = verbEntriesFor(r, form);
    for (const e of entries) out.push(mkVerb(e, r, r.end));
  }
}

function closedAnalyses(form, out) {
  const hits = FORM_INDEX.get(form);
  if (!hits) return;
  for (const h of hits) {
    const a = Object.assign({
      lemma: form, pos: 'other', case: null, number: null, gender: null,
      declension: null, person: null, tense: null, mood: null,
      reflexive: false
    }, h);
    a.score = (h.base || 0.9) * cefrP(h.cefr);
    delete a.base;
    if (!a.why) a.why = whyClosed(a, form);
    out.push(a);
  }
}

function whyClosed(a, form) {
  if (a.pos === 'pron' && a.case)
    return form + ' is the ' + CASE_NAME[a.case] + ' ' +
           (a.number ? NUM_NAME[a.number] : '') +
           ' of the pronoun ' + a.lemma;
  if (a.pos === 'pron') return form + ' is an indeclinable possessive pronoun';
  if (a.pos === 'num' && a.case)
    return form + ' is the ' + CASE_NAME[a.case] + ' ' +
           (a.number ? NUM_NAME[a.number] : '') + ' of the numeral ' + a.lemma;
  if (a.pos === 'num')
    return form + ' is a numeral; from ten upwards the counted noun stands ' +
           'in the genitive plural';
  if (a.pos === 'prep')
    return form + ' is a preposition and takes the ' +
           a.cases.map(function (c) { return CASE_NAME[c]; }).join(' or the ');
  if (a.pos === 'noun' && a.case)
    return form + ' is the ' + CASE_NAME[a.case] + ' ' + NUM_NAME[a.number] +
           ' of the irregular noun ' + a.lemma;
  if (a.pos === 'verb')
    return form + ' is an irregular form of ' + a.lemma;
  if (a.pos === 'adv') return form + ' is an adverb';
  if (a.pos === 'conj') return form + ' is a conjunction';
  if (a.pos === 'part') return form + ' is a particle';
  if (a.pos === 'intj') return form + ' is a fixed expression';
  return form + ' is a ' + a.pos;
}

/* ---- prefixes and particles ----------------------------------------- */

function prefixAnalyses(w, out, depth) {
  if (depth > 1) return;
  for (const pt of VERB_PARTICLES) {
    if (w.indexOf(pt.p) !== 0 || w.length - pt.p.length < 3) continue;
    const rest = w.slice(pt.p.length);
    const sub = [];
    verbAnalyses(rest, sub);
    prefixAnalyses(rest, sub, depth + 1);
    for (const a of sub) {
      if (a.pos !== 'verb') continue;
      const b = Object.assign({}, a);
      if (pt.neg) b.negated = true;
      if (pt.asp) b.aspect = pt.asp;
      if (pt.refl) {
        /* besi-/nesi-/tesi- carry the reflexive -si-, so the verb must be
         * a reflexive one: besimokantis belongs to mokytis, not mokyti. */
        if (b.lemma && endsWith(b.lemma, 'ti') && VERB_BY_INF.has(b.lemma + 's'))
          b.lemma = b.lemma + 's';
        else if (!a.reflexive) continue;
        b.reflexive = true;
      }
      b.score = a.score * 0.92;
      b.why = a.why + '; the prefixed particle ' + pt.p + '- ' +
        (pt.neg ? 'negates it (and a negated transitive verb takes the ' +
                  'genitive, not the accusative)'
                : "adds the sense '" + pt.asp + "'");
      out.push(b);
    }
  }
  for (const pfx of VERB_PREFIXES) {
    if (w.indexOf(pfx) !== 0 || w.length - pfx.length < 3) continue;
    const rest = w.slice(pfx.length);
    const sub = [];
    verbAnalyses(rest, sub);
    for (const a of sub) {
      if (a.pos !== 'verb') continue;
      const b = Object.assign({}, a);
      b.lemma = pfx + a.lemma;
      if (endsWith(pfx, 'si')) b.reflexive = true;
      b.score = a.score * 0.5;
      b.gloss = a.gloss + ' (prefixed with ' + pfx + '-)';
      b.derivedFrom = a.lemma;
      b.why = a.why + '; the prefix ' + pfx + '- builds a new verb on ' +
              a.lemma +
              (endsWith(pfx, 'si')
                ? ', and the -si- after the prefix makes it reflexive' : '');
      out.push(b);
    }
  }
}

/* ---- guessing for words that are not in the lexicon ------------------ */

const GUESS_VERB_ENDS = [
  'damas', 'damasis', 'antis', 'anti', 'intis', 'inti', 'ęs', 'usi',
  'ti', 'tis', 'tas', 'ta', 'davo', 'ėjo', 'avo', 'uoja', 'inėja',
  'čiau', 'tų', 'siu', 'kite'
];

/* Only the common paradigms are offered as guesses. Proposing an -ias or
 * -ius lemma for an unknown word is almost always noise. */
const GUESS_NOUN_PARAS = ['n1as', 'n1is', 'n1ys', 'n2a', 'n2e', 'n3f', 'n4us'];
const GUESS_ADJ_TYPES = ['a_as', 'a_us', 'a_is'];

function guessAnalyses(form) {
  const cand = [];
  for (const r of NOUN_RULES) {
    if (r.alt || r.requireJ) continue;
    if (GUESS_NOUN_PARAS.indexOf(r.para) < 0) continue;
    if (!endsWith(form, r.end) || form.length - r.end.length < 2) continue;
    const p = NOUN_PARADIGMS[r.para];
    if (p.stemBased) continue;
    const parts = r.slot.split('_');
    cand.push({
      lemma: chop(form, r.end) + r.lemmaEnd, pos: 'noun',
      case: parts[0], number: parts[1], gender: p.gender, declension: p.decl,
      person: null, tense: null, mood: null, reflexive: false,
      score: 0.10 + 0.035 * r.end.length * (SLOT_PRIOR[r.slot] || 0.5),
      guess: true, gloss: null, cefr: null,
      why: 'not in the lexicon; the ending ' + dash(r.end) +
           ' would fit the ' + CASE_NAME[parts[0]] + ' ' + NUM_NAME[parts[1]] +
           ' of a ' + ORDINAL[p.decl] + '-declension ' +
           GENDER_NAME[p.gender] + ' noun like ' + chop(form, r.end) + r.lemmaEnd
    });
  }
  /* an unknown word in -as/-a, -us/-i, -is/-e is at least as likely to be
   * an adjective as a participle, so offer that reading too */
  for (const r of ADJ_RULES) {
    if (r.form !== 'plain' || r.alt) continue;
    if (GUESS_ADJ_TYPES.indexOf(r.type) < 0) continue;
    if (!endsWith(form, r.end) || form.length - r.end.length < 3) continue;
    const p = ADJ_PARADIGMS[r.type];
    cand.push({
      lemma: chop(form, r.end) + p.lemmaEnd, pos: 'adj',
      case: r.kase, number: r.number, gender: r.gender, declension: null,
      person: null, tense: null, mood: null, reflexive: false,
      score: 0.09 + 0.032 * r.end.length *
             (SLOT_PRIOR[r.kase + '_' + r.number] || 0.5),
      guess: true, gloss: null, cefr: null,
      why: 'not in the lexicon; the ending ' + dash(r.end) +
           ' would fit the ' + CASE_NAME[r.kase] + ' ' + NUM_NAME[r.number] +
           ' ' + GENDER_NAME[r.gender] + ' of a ' + (TYPE_LABEL[r.type] ||
           r.type) + ' adjective like ' + chop(form, r.end) + p.lemmaEnd
    });
  }
  for (const end of GUESS_VERB_ENDS) {
    if (!endsWith(form, end) || form.length - end.length < 2) continue;
    cand.push({
      lemma: null, pos: 'verb', case: null, number: null, gender: null,
      declension: null, person: null, tense: null, mood: null,
      reflexive: endsWith(form, 'tis') || endsWith(form, 'sis'),
      score: (end === 'tas' || end === 'ta' || end === 'ti' ? 0.05 : 0.09) +
             0.03 * end.length,
      guess: true, gloss: null, cefr: null,
      why: 'not in the lexicon; ' + dash(end) + ' is a verb ending'
    });
  }
  cand.sort(function (a, b) { return b.score - a.score; });
  /* one reading per lemma+slot is enough */
  const seen = new Set(), out = [];
  for (const c of cand) {
    const k = [c.lemma, c.pos, c.case, c.number, c.gender].join('|');
    if (seen.has(k)) continue;
    seen.add(k); out.push(c);
    if (out.length >= 6) break;
  }
  return out;
}

/* ---- context --------------------------------------------------------- */

const PREP_BY_FORM = new Map();
for (const row of PREPOSITIONS)
  if (!PREP_BY_FORM.has(row[0])) PREP_BY_FORM.set(row[0], row);

const NUM_GEN_PL = new Set(NUMERAL_FLAT.map(function (r) { return r[0]; }));
const VERB_GOV_BY_FORM = null; /* resolved dynamically */

function contextHints(prev) {
  if (!prev) return [];
  const w = String(prev).toLowerCase().replace(/[^a-ząčęėįšųūž]/g, '');
  if (!w) return [];
  const hints = [];
  const prep = PREP_BY_FORM.get(w);
  if (prep)
    hints.push({ cases: prep[1], weight: 1.8, cause: 'prep', trigger: w,
      text: 'after the preposition "' + w + '", which takes the ' +
            prep[1].map(function (c) { return CASE_NAME[c]; }).join(' or the ') +
            (prep[3] ? ' (' + prep[3] + ')' : '') });
  if (NUM_GEN_PL.has(w))
    hints.push({ cases: ['gen'], number: 'pl', weight: 2.0, cause: 'numeral', trigger: w,
      text: 'after the numeral "' + w + '": from ten upwards the counted ' +
            'noun stands in the genitive plural' });
  /* a numeral from two to nine makes the noun agree in the plural */
  const numHit = (FORM_INDEX.get(w) || []).filter(function (h) {
    return h.pos === 'num' && h.counted === 'agree' && h.value >= 2;
  });
  if (numHit.length)
    hints.push({ cases: ['nom', 'acc'], number: 'pl', weight: 1.5,
      text: 'after the numeral "' + w + '" (2-9) the counted noun agrees ' +
            'with it in case and stands in the plural' });

  /* a negated verb, or nera: genitive of negation */
  if (w.indexOf('ne') === 0 || w === 'nėra') {
    const sub = [];
    verbAnalyses(w.slice(2), sub);
    if (w === 'nėra' || sub.length)
      hints.push({ cases: ['gen'], weight: 1.7,
        text: 'after a negated verb ("' + w + '"): the genitive of negation ' +
              'replaces the accusative object' });
  }
  /* verb government */
  const vsub = [];
  verbAnalyses(w, vsub);
  prefixAnalyses(w, vsub, 0);
  const govs = {};
  for (const a of vsub) if (a.government) govs[a.government] = a.lemma;
  for (const g of Object.keys(govs))
    hints.push({ cases: [g], weight: 1.6, cause: 'verb', trigger: govs[g],
      text: 'the verb ' + govs[g] + ' takes the ' + CASE_NAME[g] });
  return hints;
}

function applyContext(list, ctx) {
  if (!ctx || !ctx.prev) return list;
  const hints = contextHints(ctx.prev);
  if (!hints.length) return list;
  for (const a of list) {
    if (!a.case) continue;
    let matched = null;
    for (const h of hints) {
      if (h.cases.indexOf(a.case) >= 0 &&
          (!h.number || h.number === a.number)) {
        if (!matched || h.weight > matched.weight) matched = h;
      }
    }
    if (matched) {
      a.score *= matched.weight;
      a.why += '; ' + matched.text;
      if (matched.cause) { a.cause = matched.cause; a.trigger = matched.trigger || null; }
    } else {
      a.score *= 0.55;
    }
  }
  return list;
}

/* ---- the public entry point ------------------------------------------ */

function normalise(word) {
  return String(word === null || word === undefined ? '' : word)
    .toLowerCase()
    .replace(/[\u2019'`]/g, '')
    .replace(/^[^a-ząčęėįšųūž0-9]+|[^a-ząčęėįšųūž0-9]+$/g, '')
    .trim();
}

function dedupe(list) {
  const seen = new Map();
  for (const a of list) {
    const k = [a.lemma, a.pos, a.case || '', a.number || '', a.gender || '',
               a.tense || '', a.person || '', a.mood || '',
               a.participle || '', a.degree || '', !!a.definite,
               !!a.negated, !!a.reflexive].join('|');
    const prev = seen.get(k);
    if (!prev || a.score > prev.score) seen.set(k, a);
  }
  return Array.from(seen.values());
}

function analyse(form, ctx) {
  try {
    const w = normalise(form);
    if (!w) return [];
    let out = [];
    closedAnalyses(w, out);
    nounAnalyses(w, out);
    adjAnalyses(w, out);
    verbAnalyses(w, out);
    prefixAnalyses(w, out, 0);

    /* the enclitic -gi: kas -> kasgi, kur -> kurgi */
    if (endsWith(w, 'gi') && w.length > 4) {
      const base = chop(w, 'gi');
      const sub = [];
      closedAnalyses(base, sub);
      nounAnalyses(base, sub);
      adjAnalyses(base, sub);
      verbAnalyses(base, sub);
      for (const a of sub) {
        a.score *= 0.85;
        a.clitic = 'gi';
        a.why += '; the enclitic -gi adds emphasis and is not part of the word';
        out.push(a);
      }
    }

    out = dedupe(out);
    if (!out.length) out = guessAnalyses(w);
    applyContext(out, ctx);
    out.sort(function (a, b) { return b.score - a.score; });
    /* Confidence = how good this kind of analysis is at best, times this
     * analysis's share of the total weight. A form with one reading keeps
     * the full quality; a genuinely ambiguous form splits it, which is
     * the honest answer and is what the learner needs to see. */
    let sum = 0;
    for (const a of out) { a.w = Math.pow(Math.max(a.score, 0.01), 2); sum += a.w; }
    for (const a of out) {
      const quality = a.guess ? 0.35
        : a.derivedFrom ? 0.80
        : a.clitic ? 0.85
        : 0.95;
      a.confidence = Math.round(
        clamp(quality * Math.pow(a.w / sum, 0.6)) * 100) / 100;
      delete a.score; delete a.w;
    }
    return out.slice(0, 14);
  } catch (err) {
    return [];
  }
}

function lemmaOf(form, ctx) {
  const a = analyse(form, ctx);
  return a.length && a[0].lemma ? a[0].lemma : null;
}

function analyseSentence(text) {
  const words = String(text || '').split(/(\s+)/);
  const res = [];
  let prev = null;
  for (const t of words) {
    if (/^\s*$/.test(t)) continue;
    const w = normalise(t);
    if (!w) continue;
    res.push({ token: t, word: w, analyses: analyse(w, { prev: prev }) });
    prev = w;
  }
  return res;
}

/* ---- language detection ----------------------------------------------- */

const LT_STOPWORDS = new Set([
  'ir', 'yra', 'bet', 'kad', 'su', 'iš', 'ne', 'kaip', 'tai', 'bei', 'apie',
  'per', 'prie', 'nuo', 'už', 'po', 'be', 'dėl', 'į', 'o', 'ar', 'arba',
  'nes', 'jei', 'jeigu', 'kai', 'tik', 'dar', 'jau', 'labai', 'taip', 'man',
  'jis', 'ji', 'jie', 'mes', 'jūs', 'aš', 'tu', 'savo', 'mano', 'tavo',
  'buvo', 'bus', 'turi', 'gali', 'kuris', 'kuri', 'kurie', 'visi', 'kita'
]);

const LT_ENDING_RE =
  /(as|is|ys|us|ai|ei|ui|ą|ę|į|ų|ė|ės|ų|ais|ais|omis|imis|uose|ose|yse|oje|ėje|yje|ti|tis|ame|ate|ime|ite|ome|ote|ėjo|ųjų|iais|iuose|ių)$/;

function isLithuanian(text) {
  try {
    const t = String(text || '').toLowerCase();
    const letters = t.replace(/[^a-ząčęėįšųūž]/g, '');
    if (letters.length < 2) return false;
    let ltOnly = 0, bad = 0;
    for (const ch of letters) {
      if (LT_ONLY.indexOf(ch) >= 0) ltOnly++;
      if (NON_LT.indexOf(ch) >= 0) bad++;
    }
    let score = 0;
    score += Math.min((ltOnly / letters.length) * 14, 3.0);
    score -= (bad / letters.length) * 25;
    const words = t.split(/[^a-ząčęėįšųūž]+/).filter(Boolean);
    if (!words.length) return false;
    let stop = 0, known = 0, endings = 0;
    const sample = words.slice(0, 40);
    for (const w of sample) {
      if (LT_STOPWORDS.has(w)) stop++;
      if (LT_ENDING_RE.test(w)) endings++;
      if (FORM_INDEX.has(w)) { known++; continue; }
      const a = [];
      nounAnalyses(w, a);
      if (!a.length) verbAnalyses(w, a);
      if (!a.length) adjAnalyses(w, a);
      if (a.length) known++;
    }
    const n = sample.length;
    score += (stop / n) * 4.0 + (known / n) * 3.5 + (endings / n) * 1.2;
    /* a single word with a Lithuanian-only letter is already good evidence */
    if (n === 1 && ltOnly > 0) score += 1.0;
    return score >= 1.6;
  } catch (err) {
    return false;
  }
}

/* ====================================================================
 * 21. Public surface
 * ==================================================================== */

/* ENDINGS gathers every table the analyser reasons from, so a caller
 * (or a corrector) can inspect or patch them. */
const ENDINGS = {
  nouns: NOUN_PARADIGMS,
  adjectives: ADJ_PARADIGMS,
  adjectivesDefinite: ADJ_DEFINITE,
  verbs: {
    present: PRES_ENDINGS, presentReflexive: PRES_REFL,
    pastO: PAST_O, pastE: PAST_E,
    pastOReflexive: PAST_O_REFL, pastEReflexive: PAST_E_REFL,
    future: FUT_ENDINGS, futureReflexive: FUT_REFL,
    frequentative: FREQ_ENDINGS, conditional: COND_ENDINGS,
    imperative: IMP_ENDINGS,
    participlePresent: PART_PRES_SUFFIX, participlePast: PART_PAST_SUFFIX,
    prefixes: VERB_PREFIXES, particles: VERB_PARTICLES
  },
  prepositions: PREPOSITIONS,
  government: GOVERNMENT_GROUPS,
  syntax: SYNTAX_RULES,
  pronouns: PRONOUN_TABLE,
  numerals: { declined: NUMERAL_TABLE, flat: NUMERAL_FLAT },
  enclitics: ENCLITICS
};

const LEXICON = {
  nouns: NOUNS, verbs: VERBS, adjectives: ADJS,
  adverbs: LEX_ADV, functionWords: LEX_FUNC,
  pronouns: PRONOUN_TABLE, numerals: NUMERAL_TABLE,
  prepositions: PREPOSITIONS,
  size: NOUNS.length + VERBS.length + ADJS.length + LEX_ADV.length +
        LEX_FUNC.length + PRONOUN_TABLE.length + POSSESSIVES.length +
        NUMERAL_TABLE.length + NUMERAL_FLAT.length + PREPOSITIONS.length,
  note: 'All English glosses are my own translations, not taken from ' +
        'any dictionary.',
  lookup: function (lemma) {
    return (NOUN_BY_LEMMA.get(lemma) || [])
      .concat(VERB_BY_INF.get(lemma) || [])
      .concat(ADJ_BY_LEMMA.get(lemma) || []);
  }
};

const LTMorph = {
  analyse: analyse,
  analyze: analyse,
  lemmaOf: lemmaOf,
  isLithuanian: isLithuanian,
  analyseSentence: analyseSentence,
  generate: {
    noun: nounForms, adjective: adjForms, verb: verbForms
  },
  ENDINGS: ENDINGS,
  LEXICON: LEXICON,
  version: '1.0.0'
};

globalThis.LTMorph = LTMorph;

/* export default LTMorph;  (removed: this build is a classic script, not an ES module) */
/* export { analyse, lemmaOf, isLithuanian, analyseSentence, ENDINGS, LEXICON };  (removed: this build is a classic script, not an ES module) */
