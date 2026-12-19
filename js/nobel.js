// Nobel Hall is an offline exhibit, never a worker, chat persona, or case source.
(function () {
  'use strict';
  const OQ = window.OQ, U = OQ.ui, { el, head, back, open, close, tag } = U;
  const wings = window.OQ_NOBEL_HALL;
  const sourceUrl = /^https:\/\/www\.nobelprize\.org\/prizes\/(physics|chemistry|medicine|literature|peace|economic-sciences)\/\d{4}\/[a-z0-9-]+\/facts\/$/;
  const subtitles = {
    physics: 'New ways to describe matter, light, and spacetime.',
    chemistry: 'New ways to see, build, and change matter.',
    medicine: 'New accounts of life, disease, and intervention.',
    literature: 'New ways to tell a story or hear a voice.',
    peace: 'New forms of protection, resistance, and reconciliation.',
    economics: 'New ways to reason about incentives, institutions, and welfare.',
  };
  function floorButton() {
    const inside = OQ.game.inside === 'nobel';
    return el('button', { class: 'px', type: 'button', text: inside ? 'Back to the gallery floor' : 'Enter the pixel gallery', onclick: () => {
      if (!inside) OQ.enterHallPixels('nobel');
      close();
    } });
  }
  function wingTile(wing, from) {
    const { mark, col } = OQ.nobelWingArt[wing.id];
    return el('button', { type: 'button', class: 'row card', style: 'align-items:center;min-height:70px;border:1px solid #648176',
      onclick: () => open({ kind: 'nobel', id: wing.id, from }) },
      el('span', { class: 'tag', 'aria-hidden': 'true', style: 'background:' + col, text: mark }),
      el('span', { class: 't' }, wing.title, el('small', { text: wing.laureates.length + ' laureates' })));
  }
  OQ.views.nobel = function (v) {
    if (!Array.isArray(wings) || wings.length !== 6) return head('Nobel Hall', 'The exhibit could not load.');
    const wing = wings.find((w) => w.id === v.id), directory = { kind: 'nobel', from: v.from };
    if (!wing) return [
      head('Nobel Hall', 'Six wings · thirty-six laureates · selected for changes that opened a new line of inquiry or practice.'),
      OQ.hallScenarioCard ? OQ.hallScenarioCard('nobel', directory) : null,
      el('div', { class: 'grid3', style: 'margin:18px 0 8px;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))' }, wings.map((w) => wingTile(w, v.from))),
      el('p', { class: 'note', text: 'This is a curated selection, not a universal ranking. Shared prizes and discoveries remain shared. Economic Sciences is the Sveriges Riksbank Prize in Memory of Alfred Nobel.' }),
      el('div', { class: 'btns' }, floorButton(), v.from ? back('Village map', v.from) : null),
    ];
    const withinWing = { ...directory, id: wing.id };
    if (!Number.isInteger(v.i) || !wing.laureates[v.i]) return [
      head(wing.title + ' wing', subtitles[wing.id]),
      el('div', { class: 'rows', style: 'margin-top:14px' }, wing.laureates.map(([name, year], i) => el('button', {
        type: 'button', class: 'row', onclick: () => open({ ...withinWing, i }),
      }, tag('', String(year)), el('span', { class: 't', text: name })))),
      el('div', { class: 'btns' }, back('All six wings', directory), floorButton()),
    ];
    const [name, year, url, breakthrough, lens] = wing.laureates[v.i];
    const officialPrize = sourceUrl.test(url) ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: 'Nobel Prize award record (opens in a new tab)' }) : null;
    return [
      head(name, [tag('', String(year)), ' ', wing.title + ' · Exhibit ' + (v.i + 1) + ' of ' + wing.laureates.length]),
      el('h3', { text: 'What changed' }), el('p', { text: breakthrough }),
      el('p', { class: 'next' }, el('small', { text: 'Try this OQ lens · an exhibit prompt, not a quotation' }), lens),
      el('div', { class: 'btns' }, officialPrize),
      el('nav', { class: 'btns', 'aria-label': 'Exhibit navigation' }, back(wing.title + ' wing', withinWing),
        el('button', { type: 'button', class: 'px', disabled: v.i === 0, text: 'Previous laureate', onclick: () => open({ ...withinWing, i: v.i - 1 }) }),
        el('button', { type: 'button', class: 'px', disabled: v.i === wing.laureates.length - 1, text: 'Next laureate', onclick: () => open({ ...withinWing, i: v.i + 1 }) })),
    ];
  };
})();
