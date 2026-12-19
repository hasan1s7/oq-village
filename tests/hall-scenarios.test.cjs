const fs = require('node:fs'), vm = require('node:vm'), test = require('node:test'), assert = require('node:assert/strict');
test('every map destination has a unique, read-only scenario with one best option and hidden feedback', () => {
  const w = {}; vm.runInNewContext(fs.readFileSync('js/data.js', 'utf8'), { window: w });
  const O = w.OQ; let opened;
  O.views = {};
  O.ui = {el:(tag,attrs,...kids)=>({tag,attrs,kids}),head:(title,sub)=>({title,sub}),back:(label,view)=>({label,view}),open:v=>{opened=v;}};
  vm.runInNewContext(fs.readFileSync('js/hall-scenarios.js','utf8'),{window:w});
  const scenario = O.views['hall-scenario'], unique=new Set();
  const feedback = view => view.find(n=>n?.attrs?.class==='next');
  for (const h of O.VILLAGE_HALLS) {
    const origin = {kind:h.exhibit?'nobel':'hall',id:h.id};
    const card=O.hallScenarioCard(h.id,origin);
    assert.ok(card,h.id); card.kids[0].attrs.onclick(); assert.equal(opened.id,h.id);
    const view=scenario(opened); assert.match(view[0].sub,/no task, run or score/);
    assert.equal(feedback(view),undefined); unique.add(view[0].title);
    const options=view.find(n=>n?.attrs?.class==='rows').kids[0];
    assert.equal(options.length,3);
    let best=0;
    for (const [i,option] of options.entries()) {
      option.attrs.onclick(); assert.equal(opened.answer,i);
      const f=feedback(scenario(opened)); assert.ok(f);
      assert.ok(f.kids[2].kids[1].length>5);
      if(f.kids[0].attrs.text==='Best fit for this example') best++;
    }
    assert.equal(best,1,h.id);
  }
  assert.equal(unique.size,O.VILLAGE_HALLS.length);
  assert.equal(O.hallScenarioCard('__proto__',{}),null);
  assert.equal(scenario({id:'__proto__'}).title,'Scenario not available');
  assert.equal(O.HALLS.filter(h=>!O.canAssignHall(h)).map(h=>h.id).join(','),'kettle,tea');
});
