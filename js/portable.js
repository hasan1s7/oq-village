// Browser-only portable state. No credentials, external writes, or simulated runs.
(function () {
  const OQ = window.OQ;
  const keys = ['cases','runs','asks','halls','drafts','meta','talks','collabs','inbox','luna'];
  const key = 'oq-village:portable:v1:' + location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  let last = null;
  const snapshot = (S) => ({format:'oq-village-state', version:1, exportedAt:new Date().toISOString(),
    collections:Object.fromEntries(keys.map(k=>[k, k==='cases' && !S.cases.size ? S.bundled.map(c=>[c.workId,c]) : [...S[k]]]))});
  function validate(s) {
    if (!s || s.format !== 'oq-village-state' || s.version !== 1 || !s.collections) throw Error('Not an OQ Village v1 backup');
    for (const k of keys) {
      const a=s.collections[k];
      if (!Array.isArray(a) || a.length > 10000) throw Error('Invalid collection: '+k);
      const ids=new Set();
      for (const row of a) {
        if (!Array.isArray(row) || row.length!==2 || typeof row[0]!=='string' || !row[0] || ids.has(row[0]) || !row[1] || typeof row[1]!=='object' || Array.isArray(row[1])) throw Error('Invalid record: '+k);
        ids.add(row[0]);
        if(k==='cases' && (row[1].workId!==row[0] || typeof row[1].title!=='string' || !Array.isArray(row[1].claims))) throw Error('Invalid case');
      }
    }
    return s;
  }
  function read() {
    last=localStorage.getItem(key);
    return last ? validate(JSON.parse(last)) : null;
  }
  function persist(s) {
    const value=JSON.stringify(validate(s));
    if(localStorage.getItem(key)!==last) throw Error('Another tab changed this village; reload before writing');
    localStorage.setItem(key,value); last=value;
  }
  function download(s) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}));
    const a=document.createElement('a'); a.href=url; a.download='oq-village-private-backup.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  OQ.portable={keys,key,snapshot,validate,read,persist,download};
})();
