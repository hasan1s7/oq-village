const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm=require('node:vm');
const source=fs.readFileSync('js/portable.js','utf8');
function env(storage=new Map(),pathname='/oq-village/') {
  const window={OQ:{}}, localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  vm.runInNewContext(source,{window,localStorage,location:{pathname},Date,Map,Set,JSON,Object,Error,Array});
  return window.OQ.portable;
}
function state(p) {
  return Object.assign(Object.fromEntries(p.keys.map(k=>[k,new Map()])),{bundled:[{workId:'fixture',title:'Fixture',claims:[]}]});
}
test('seed adoption in exported snapshot and persisted edit',()=>{
  const shared=new Map(),p=env(shared), S=state(p);
  assert.equal(p.read(),null);
  assert.equal(p.snapshot(S).collections.cases[0][0],'fixture');
  S.cases.set('fixture',{workId:'fixture',title:'Edited',claims:[]});
  p.persist(p.snapshot(S));
  assert.equal(env(shared).read().collections.cases[0][1].title,'Edited');
});
test('two tabs detect stale writes',()=>{
  const shared=new Map(), a=env(shared), b=env(shared);
  a.read();b.read();a.persist(a.snapshot(state(a)));
  assert.throws(()=>b.persist(b.snapshot(state(b))),/Another tab/);
});
test('reject bad versions, missing collections and duplicate IDs',()=>{
  const p=env(),s=p.snapshot(state(p));
  assert.throws(()=>p.validate({...s,version:2}),/v1 backup/);
  assert.throws(()=>p.validate({...s,collections:{}}),/Invalid collection/);
  s.collections.cases.push(s.collections.cases[0]);
  assert.throws(()=>p.validate(s),/Invalid record/);
});
test('reject inconsistent case identifier',()=>{
  const p=env(),s=p.snapshot(state(p));s.collections.cases[0][1].workId='different';
  assert.throws(()=>p.validate(s),/Invalid case/);
});
test('same project index.html and directory use same key, different project isolates',()=>{
  assert.equal(env(new Map(),'/oq-village/index.html').key,env().key);
  assert.notEqual(env(new Map(),'/other/').key,env().key);
});
