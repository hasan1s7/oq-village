import os,tempfile,unittest,copy,threading,json,urllib.request,urllib.error
from pathlib import Path
from http.server import ThreadingHTTPServer
from server.store import Store,Problem,seed
from server.app import Handler,task_activity
class Backend(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.store=Store(str(Path(self.tmp.name)/'db.sqlite3'))
        os.environ.update(OQ_OWNER_TOKEN='o'*40,OQ_CHATGPT_TOKEN='g'*40,OQ_CLAUDE_TOKEN='c'*40)
    def tearDown(self):self.tmp.cleanup()
    def test_revision_conflict_and_restart(self):
        s=seed();s['collections']['cases'][0][1]['next']='verified local write'
        self.store.put('owner',0,s)
        with self.assertRaises(Problem) as e:self.store.put('owner',0,seed())
        self.assertEqual(e.exception.status,409)
        self.assertEqual(Store(self.store.url).read()['snapshot'],s)
        self.assertEqual(len(self.store.events()),1)
    def test_receipt_gate(self):
        s=seed();s['collections']['cases'][0][1]['status']='DONE'
        with self.assertRaises(Problem):self.store.put('owner',0,s)
    def test_task_full_cycle_and_scope(self):
        b={'id':'one','prompt':'Check evidence','assignee':'claude'}
        self.store.task('owner','create',b)
        self.assertEqual(self.store.task('owner','create',b)['revision'],1)
        with self.assertRaises(Problem):self.store.task('chatgpt','claim',{'id':'one'})
        t=self.store.task('claude','claim',{'id':'one'})['value']
        with self.assertRaises(Problem):self.store.task('claude','submit',{'id':'one','lease_id':'wrong','result':'no'})
        self.store.task('claude','submit',{'id':'one','lease_id':t['lease_id'],'result':'Proposed check'})
        with self.assertRaises(Problem):self.store.task('claude','review',{'id':'one','accept':True})
        self.store.task('owner','review',{'id':'one','accept':True})
        self.assertEqual(self.store.read()['tasks']['one']['status'],'accepted')
        self.assertEqual(self.store.read()['snapshot'],seed())
        self.assertEqual(len(self.store.events()),4)
    def test_claim_race(self):
        self.store.task('owner','create',{'id':'race','prompt':'test','assignee':'chatgpt'})
        outcomes=[]
        def claim():
            try:self.store.task('chatgpt','claim',{'id':'race'});outcomes.append(True)
            except Problem:outcomes.append(False)
        ts=[threading.Thread(target=claim) for _ in range(6)]
        for t in ts:t.start()
        for t in ts:t.join()
        self.assertEqual(sum(outcomes),1)
    def test_model_disabled_by_default(self):
        os.environ.pop('OQ_ENABLE_MODEL_CALLS',None)
        self.store.task('owner','create',{'id':'a','prompt':'test','assignee':'openai-api'})
        with self.assertRaises(Problem):self.store.task('openai-api','claim',{'id':'a'})
    def test_recovery_and_persisted_budget(self):
        import unittest.mock
        from unittest.mock import patch
        os.environ.update(OQ_ENABLE_MODEL_CALLS='yes',OQ_MAX_CALLS_PER_DAY='1')
        try:
            for tid in ['a','b']:self.store.task('owner','create',{'id':tid,'prompt':'test','assignee':'openai-api'})
            self.store.task('openai-api','claim',{'id':'a'})
            with self.assertRaises(Problem) as e:self.store.task('openai-api','claim',{'id':'b'})
            self.assertEqual(e.exception.status,429)
            self.assertEqual(len(Store(self.store.url).read()['model_attempts']),1)
            self.store.task('owner','create',{'id':'expired','prompt':'test','assignee':'claude'})
            import time
            t=time.time()
            with patch('server.store.now',return_value=t+1):self.store.task('claude','claim',{'id':'expired'})
            with patch('server.store.now',return_value=t+602):self.store.task('claude','claim',{'id':'expired'})
            with patch('server.store.now',return_value=t+1203):self.store.task('claude','claim',{'id':'expired'})
            with patch('server.store.now',return_value=t+1804):self.store.recover()
            self.assertEqual(self.store.read()['tasks']['expired']['status'],'failed')
        finally:
            os.environ.pop('OQ_ENABLE_MODEL_CALLS',None);os.environ.pop('OQ_MAX_CALLS_PER_DAY',None)
    def test_task_activity_distinguishes_leases_from_progress(self):
        self.assertEqual(task_activity({'status':'running','lease_until':101},100),'leased')
        self.assertEqual(task_activity({'status':'running','lease_until':100},100),'lease-expired')
        self.assertEqual(task_activity({'status':'queued','not_before':101},100),'scheduled')
        self.assertEqual(task_activity({'status':'queued','not_before':100},100),'queued')
        for status in ('review','accepted','rejected','failed','cancelled'):
            self.assertEqual(task_activity({'status':status},100),status)
    def test_http_auth_and_scoped_reads(self):
        Handler.store=self.store
        srv=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        th=threading.Thread(target=srv.serve_forever,daemon=True);th.start()
        base=f'http://127.0.0.1:{srv.server_port}'
        def request(path,token='',body=None,method='GET'):
            req=urllib.request.Request(base+path,data=json.dumps(body).encode() if body else None,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req) as r:return r.status,json.load(r)
            except urllib.error.HTTPError as e:return e.code,json.load(e)
        try:
            self.assertEqual(request('/api/state')[0],401)
            self.assertIn('snapshot',request('/api/state','o'*40)[1])
            self.assertNotIn('snapshot',request('/api/state','c'*40)[1])
            self.assertEqual(request('/api/state','c'*40,{'revision':0,'snapshot':seed()},'PUT')[0],403)
            self.assertEqual(request('/server/app.py')[0],404)
            self.assertEqual(request('/api/tasks/create','o'*40,{'id':'x','prompt':'review','assignee':'claude'},'POST')[0],200)
            self.assertEqual(request('/api/state','g'*40)[1]['tasks'],{})
            self.assertIn('x',request('/api/state','c'*40)[1]['tasks'])
        finally:srv.shutdown();srv.server_close()
if __name__=='__main__':unittest.main()
