// Same-origin API; tokens are held in memory only, never persisted or sent to third parties.
(function(){
  const OQ=window.OQ;
  let token='', data=null, role='owner';
  const request=async(path,method='GET',body)=>{
    const r=await fetch('/api/'+path,{method,headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:body===undefined?undefined:JSON.stringify(body)});
    const j=await r.json();if(!r.ok)throw Object.assign(Error(j.error||'Shared workspace unavailable'),{status:r.status});return j;
  };
  async function login(value){
    token=value;try{data=await request('state');role=data.snapshot?'owner':'agent';return data;}catch(e){token='';data=null;throw e;}
  }
  let chain=Promise.resolve();
  function save(snapshot){
    const run=chain.then(async()=>{const j=await request('state','PUT',{revision:data.revision,snapshot});data.revision=j.revision;data.snapshot=snapshot;return j;});
    chain=run.catch(()=>{});return run;
  }
  async function refresh(){await chain;data=await request('state');return data;}
  async function act(action,body){await chain;const r=await request('tasks/'+action,'POST',body);data=await request('state');return r.value;}
  OQ.shared={login,save,refresh,act,request,get data(){return data;},get role(){return role;},get connected(){return !!token&&!!data;}};
})();
