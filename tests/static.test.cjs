const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('all HTML script paths resolve and use no root-relative URLs',()=>{
 const html=fs.readFileSync('index.html','utf8'), matches=[...html.matchAll(/<script src="([^"]+)"/g)];
 const paths=matches.map(([,path])=>path);
 assert.equal(paths.length,new Set(paths).size,'script paths must be unique');
 for(const path of ['js/core.js','js/game.js','js/ui.js','js/auto.js','js/nobel-data.js','js/nobel.js','js/village-media.js']) assert.ok(paths.includes(path),path);
 assert.ok(paths.indexOf('js/nobel-data.js')<paths.indexOf('js/nobel.js'));
 assert.ok(paths.indexOf('js/ui.js')<paths.indexOf('js/nobel.js'));
 for(const [,path] of matches){assert.ok(!path.startsWith('/'));assert.ok(fs.existsSync(path),path);}
 assert.ok(html.includes('id="b-handoff"'));
});
test('bundled cases are demo fixtures, not claims of completed work',()=>{
 const cases=JSON.parse(fs.readFileSync('seed/cases.json','utf8'));
 assert.equal(cases.length,4);
 for(const c of cases){assert.match(c.workId,/^demo-/);assert.equal(c.source,'fixture');assert.notEqual(c.status,'DONE');assert.equal(c.receipt,null);assert.ok(c.claims.every(x=>x.status==='fixture'));}
});
