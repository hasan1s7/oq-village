"""Revisioned state, task leases and audit ledger. SQLite local; PostgreSQL on host."""
import json, sqlite3, os, time, uuid, hashlib
from pathlib import Path
from contextlib import contextmanager
KEYS=['cases','runs','asks','halls','drafts','meta','talks','collabs','inbox','luna']
ROOT=Path(__file__).resolve().parents[1]
def now(): return time.time()
class Problem(Exception):
    def __init__(self,status,msg): self.status,self.msg=status,msg
def require(ok,msg,status=400):
    if not ok: raise Problem(status,msg)
def seed():
    return dict(format='oq-village-state',version=1,collections={k:([[c['workId'],c] for c in json.loads((ROOT/'seed/cases.json').read_text())] if k=='cases' else []) for k in KEYS})
def validate(s):
    require(isinstance(s,dict) and s.get('format')=='oq-village-state' and s.get('version')==1,'Invalid snapshot')
    cs=s.get('collections'); require(isinstance(cs,dict) and set(cs)==set(KEYS),'Invalid collections')
    for k,rows in cs.items():
        require(isinstance(rows,list) and len(rows)<=10000,'Invalid collection')
        ids=set()
        for a in rows:
            require(isinstance(a,list) and len(a)==2 and isinstance(a[0],str) and a[0] and isinstance(a[1],dict) and a[0] not in ids,'Invalid or duplicate record')
            ids.add(a[0])
            if k=='cases':
                c=a[1]; require(c.get('workId')==a[0] and isinstance(c.get('title'),str) and isinstance(c.get('claims'),list),'Invalid case')
                require(c.get('status') in ['WAITING','DECIDE','CHECK','DONE'],'Invalid case status')
                require(all(isinstance(x,dict) and isinstance(x.get('text'),str) and x.get('status') in ['observed','reported','inferred','unknown','contradicted','fixture'] for x in c['claims']),'Invalid evidence')
                if c['status']=='DONE': require(isinstance(c.get('receipt'),dict) and c['receipt'].get('kind')=='you' and bool(str(c['receipt'].get('locator','')).strip()),'Owner receipt required')
    return s
class Store:
    def __init__(self, database=None):
        self.url=database or os.getenv('DATABASE_URL') or os.getenv('OQ_SQLITE','private/oq.sqlite3')
        self.pg=self.url.startswith(('postgres://','postgresql://'))
        if not self.pg: Path(self.url).parent.mkdir(parents=True,exist_ok=True)
        with self.tx() as c:
            self.q(c,'CREATE TABLE IF NOT EXISTS oq_state (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL)')
            self.q(c,'CREATE TABLE IF NOT EXISTS oq_events (seq INTEGER PRIMARY KEY, data TEXT NOT NULL)')
            self.q(c,'INSERT INTO oq_state(id,revision,data) VALUES(1,0,?) ON CONFLICT(id) DO NOTHING',(json.dumps(dict(snapshot=seed(),tasks={},model_attempts=[])),))
    def q(self,c,sql,params=()): return c.execute(sql.replace('?', '%s') if self.pg else sql,params)
    @contextmanager
    def tx(self):
        if self.pg:
            import psycopg
            c=psycopg.connect(self.url)
        else:
            c=sqlite3.connect(self.url,timeout=15)
            c.execute('BEGIN IMMEDIATE')
        try:
            yield c; c.commit()
        except BaseException: c.rollback(); raise
        finally: c.close()
    def row(self,c,lock=False):
        r,d=self.q(c,'SELECT revision,data FROM oq_state WHERE id=1'+(' FOR UPDATE' if lock and self.pg else '')).fetchone()
        return r,json.loads(d)
    def read(self):
        with self.tx() as c:
            r,d=self.row(c); return dict(revision=r,**d)
    def events(self,after=0):
        with self.tx() as c:
            return [dict(seq=r,**json.loads(d)) for r,d in self.q(c,'SELECT seq,data FROM oq_events WHERE seq>? ORDER BY seq LIMIT 250',(after,)).fetchall()]
    def change(self,actor,action,fn,expected=None):
        with self.tx() as c:
            r,d=self.row(c,True)
            require(expected is None or expected==r,'Revision conflict; refresh and reapply',409)
            value,detail,changed=fn(d,r)
            if not changed:return dict(revision=r,value=value)
            rev=r+1
            self.q(c,'UPDATE oq_state SET revision=?,data=? WHERE id=1',(rev,json.dumps(d)))
            self.q(c,'INSERT INTO oq_events(seq,data) VALUES(?,?)',(rev,json.dumps(dict(actor=actor,action=action,at=now(),detail=detail,state_hash=hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest()))))
            return dict(revision=rev,value=value)
    def put(self,actor,expected,s):
        validate(s)
        def edit(d,r):
            d['snapshot']=s; return s,{'collections':len(s['collections'])},True
        return self.change(actor,'snapshot.replace',edit,expected)
    def recover(self):
        def edit(d,r):
            expired=[]
            for t in d['tasks'].values():
                if t['status']=='running' and t['lease_until']<now() and t['attempts']>=3:
                    t.update(status='failed',error='Lease expired after maximum attempts',lease_until=0)
                    expired.append(t['id'])
            return expired,{'tasks':expired},bool(expired)
        return self.change('system','task.recover',edit)
    def task(self,actor,action,body):
        def work(d,r):
            tasks=d['tasks']; tid=body.get('id')
            require(isinstance(tid,str) and 0<len(tid)<=80,'Task id required')
            t=tasks.get(tid)
            if action=='create':
                require(actor=='owner','Owner approval required',403)
                if t:
                    require(t['prompt']==body.get('prompt') and t['assignee']==body.get('assignee'),'Idempotency key already used',409)
                    return t,{},False
                p=body.get('prompt'); a=body.get('assignee')
                require(isinstance(p,str) and 0<len(p)<=20000 and a in ['chatgpt','claude','openai-api','anthropic-api'],'Invalid task')
                require(len(tasks)<5000,'Task capacity reached',409)
                t=dict(id=tid,prompt=p,assignee=a,status='queued',created_at=now(),not_before=max(now(),float(body.get('not_before',0))),attempts=0,base_revision=r,lease_until=0,result=None)
                tasks[tid]=t
            else:
                require(t is not None,'Task not found',404)
                if action=='claim':
                    require(actor==t['assignee'],'Not assigned to this worker',403)
                    require((t['status']=='queued' or (t['status']=='running' and t['lease_until']<now())) and t['not_before']<=now() and t['attempts']<3,'Task unavailable',409)
                    if actor.endswith('-api'):
                        require(os.getenv('OQ_ENABLE_MODEL_CALLS')=='yes','Model calls disabled',403)
                        recent=[x for x in d.get('model_attempts',[]) if x['at']>=now()-86400]
                        limit=max(0,min(20,int(os.getenv('OQ_MAX_CALLS_PER_DAY','0'))))
                        require(sum(x['actor']==actor for x in recent)<limit,'Daily call budget exhausted',429)
                        recent.append({'actor':actor,'at':now()});d['model_attempts']=recent
                    t.update(status='running',lease_until=now()+600,lease_id=uuid.uuid4().hex,attempts=t['attempts']+1)
                elif action=='submit':
                    require(actor==t['assignee'],'Not assigned to this worker',403)
                    require(t['status']=='running' and t['lease_until']>=now() and body.get('lease_id')==t.get('lease_id'),'Lease expired or changed',409)
                    result=body.get('result'); require(isinstance(result,str) and 0<len(result)<=30000,'Invalid proposal')
                    t.update(status='review',result=result,receipt=dict(kind='proposal',actor=actor,at=now(),provider_id=body.get('provider_id') if actor.endswith('-api') else None,usage=body.get('usage') if actor.endswith('-api') else None),lease_until=0)
                elif action=='fail':
                    require(actor==t['assignee'] and t['status']=='running' and body.get('lease_id')==t.get('lease_id'),'Lease changed',409)
                    t.update(status='queued' if t['attempts']<3 else 'failed',not_before=now()+min(600,30*2**t['attempts']),lease_until=0,error=str(body.get('error','Failed'))[:300])
                elif action=='review':
                    require(actor=='owner','Owner approval required',403)
                    require(t['status']=='review','No proposal to review',409)
                    require(type(body.get('accept')) is bool,'Decision required')
                    t.update(status='accepted' if body['accept'] else 'rejected',reviewed_at=now())
                elif action=='cancel':
                    require(actor=='owner','Owner approval required',403)
                    require(t['status'] in ['queued','running','review','failed'],'Already closed',409); t.update(status='cancelled',lease_until=0)
                else: raise Problem(404,'Unknown action')
            return t,{'task':tid,'status':t['status'],'assignee':t['assignee']},True
        return self.change(actor,'task.'+action,work)
