"""OQ shared HTTP API and static village. Authenticated owner and scoped worker tokens."""
import os, hmac, json, time, threading, re, logging
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from .store import Store,Problem,require,ROOT
from .providers import call
LOG=logging.getLogger('oq')
ROLE_ENV={'owner':'OQ_OWNER_TOKEN','chatgpt':'OQ_CHATGPT_TOKEN','claude':'OQ_CLAUDE_TOKEN'}
def role(header):
    token=header.removeprefix('Bearer ') if header.startswith('Bearer ') else ''
    if token:
        for actor,var in ROLE_ENV.items():
            k=os.getenv(var,'')
            if len(k)>=32 and hmac.compare_digest(token,k):return actor
    raise Problem(401,'Valid workspace token required')
def task_activity(task, at):
    # A claim grants a lease, not proof of worker progress.
    if task['status']=='running': return 'leased' if task.get('lease_until',0)>at else 'lease-expired'
    if task['status']=='queued' and task.get('not_before',0)>at: return 'scheduled'
    return task['status']
def configured():
    return bool(len(set(v for v in (os.getenv(k,'') for k in ROLE_ENV.values()) if v)) == len([v for v in (os.getenv(k,'') for k in ROLE_ENV.values()) if v]) and os.getenv('OQ_OWNER_TOKEN') and len(os.getenv('OQ_OWNER_TOKEN'))>=32 and (not os.getenv('RENDER') or os.getenv('DATABASE_URL')))
def worker(store,stop):
    # No model spending unless explicitly opted in by environment and owner queues individual tasks.
    while not stop.wait(3):
        try:
            store.recover()
            if os.getenv('OQ_ENABLE_MODEL_CALLS')!='yes':continue
            data=store.read()
            for actor in ['openai-api','anthropic-api']:
                envs=('OPENAI_API_KEY','OQ_OPENAI_MODEL') if actor=='openai-api' else ('ANTHROPIC_API_KEY','OQ_ANTHROPIC_MODEL')
                if not all(os.getenv(k) for k in envs):continue
                for t in data['tasks'].values():
                    if t['assignee']!=actor or t['status'] not in ('queued','running') or t['not_before']>time.time() or (t['status']=='running' and t['lease_until']>time.time()) or t['attempts']>=3:continue
                    try: claim=store.task(actor,'claim',{'id':t['id']})['value']
                    except Problem:continue
                    body={'id':t['id'],'lease_id':claim['lease_id']}
                    try:
                        answer,pid,usage=call(actor,t['prompt'])
                        store.task(actor,'submit',dict(body,result=answer,provider_id=pid,usage=usage))
                    except Exception as e:
                        try:store.task(actor,'fail',dict(body,error=type(e).__name__))
                        except Problem:pass
                    break
        except Exception: LOG.exception('Worker iteration failed')
class Handler(BaseHTTPRequestHandler):
    store=None
    def log_message(self,fmt,*args):LOG.info(fmt,*args)
    def output(self,status,obj):
        b=json.dumps(obj,ensure_ascii=False).encode(); self.send_response(status); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
    def body(self):
        n=int(self.headers.get('Content-Length','0')); require(0<n<=4*1024*1024,'Invalid request size',413)
        try:b=json.loads(self.rfile.read(n))
        except Exception:raise Problem(400,'Invalid JSON')
        require(isinstance(b,dict),'JSON object required');return b
    def do_GET(self): self.handle_request('GET')
    def do_POST(self): self.handle_request('POST')
    def do_PUT(self): self.handle_request('PUT')
    def handle_request(self,method):
        try:
            path=urlparse(self.path).path
            if path=='/healthz':return self.output(200,{'status':'ok','shared_ready':bool(self.store and configured()),'model_calls':os.getenv('OQ_ENABLE_MODEL_CALLS')=='yes'})
            if path=='/api/status' and method=='GET':return self.output(200,{'shared_ready':bool(self.store and configured())})
            if path.startswith('/api/'):
                require(self.store and configured(),'Workspace setup required',503)
                actor=role(self.headers.get('Authorization',''))
                if path=='/api/state' and method=='GET':
                    d=self.store.read()
                    # Agents receive only tasks explicitly supplied to their role, not full private case data.
                    if actor!='owner': d={'revision':d['revision'],'tasks':{k:v for k,v in d['tasks'].items() if v['assignee']==actor}}
                    return self.output(200,d)
                if path=='/api/state' and method=='PUT':
                    require(actor=='owner','Owner approval required',403);b=self.body(); require(type(b.get('revision')) is int,'Revision required')
                    return self.output(200,self.store.put(actor,b['revision'],b.get('snapshot')))
                if path=='/api/metrics' and method=='GET':
                    require(actor=='owner','Owner approval required',403)
                    d=self.store.read();counts={};activity={};at=time.time()
                    for t in d['tasks'].values():
                        counts[t['status']]=counts.get(t['status'],0)+1
                        state=task_activity(t,at)
                        activity[state]=activity.get(state,0)+1
                    return self.output(200,{'revision':d['revision'],'task_counts':counts,'task_activity':activity,'model_attempts_24h':sum(x['at']>=at-86400 for x in d.get('model_attempts',[]))})
                if path=='/api/events' and method=='GET':
                    require(actor=='owner','Owner approval required',403); return self.output(200,self.store.events(int(parse_qs(urlparse(self.path).query).get('after',['0'])[0])))
                if path.startswith('/api/tasks/') and method=='POST':
                    action=path.split('/')[-1];return self.output(200,self.store.task(actor,action,self.body()))
                raise Problem(404,'Not found')
            require(method=='GET','Not found',404)
            if path=='/':path='/index.html'
            require(path=='/index.html' or re.fullmatch(r'/js/[a-z0-9-]+\.js',path) or path=='/seed/cases.json','Not found',404)
            p=ROOT/path.lstrip('/');require(p.is_file(),'Not found',404)
            b=p.read_bytes(); mime='text/html; charset=utf-8' if path.endswith('.html') else 'application/javascript; charset=utf-8' if path.endswith('.js') else 'application/json'
            self.send_response(200);self.send_header('Content-Type',mime); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Referrer-Policy','no-referrer'); self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        except Problem as e:self.output(e.status,{'error':e.msg})
        except (ValueError,TypeError,KeyError):self.output(400,{'error':'Invalid request'})
        except Exception:LOG.exception('Request failed');self.output(500,{'error':'Internal error'})
def main():
    logging.basicConfig(level=logging.INFO)
    # Never use ephemeral SQLite on a cloud host.
    Handler.store=Store() if (not os.getenv('RENDER') or os.getenv('DATABASE_URL')) else None
    stop=threading.Event()
    if Handler.store:threading.Thread(target=worker,args=(Handler.store,stop),daemon=True).start()
    server=ThreadingHTTPServer(('0.0.0.0',int(os.getenv('PORT','8000'))),Handler)
    try:server.serve_forever()
    finally:stop.set();server.server_close()
if __name__=='__main__':main()
