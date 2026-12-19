"""Agent CLI: environment OQ_URL and OQ_TOKEN. Never put tokens in command-line args."""
import os,sys,json,urllib.request,urllib.error
base=os.environ['OQ_URL'].rstrip('/')
token=os.environ['OQ_TOKEN']
if not base.startswith('https://') and not base.startswith('http://127.0.0.1:'):raise SystemExit('HTTPS required')
def req(path,body=None):
    r=urllib.request.Request(base+'/api/'+path,data=json.dumps(body).encode() if body is not None else None,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urllib.request.urlopen(r,timeout=120) as x:return json.load(x)
try:
    action=sys.argv[1] if len(sys.argv)>1 else 'list'
    if action=='list':data=req('state')
    elif action=='claim':data=req('tasks/claim',{'id':sys.argv[2]})
    elif action=='submit':data=req('tasks/submit',{'id':sys.argv[2],'lease_id':sys.argv[3],'result':sys.stdin.read()})
    else:raise SystemExit('list | claim TASK_ID | submit TASK_ID LEASE_ID < proposal.txt')
    print(json.dumps(data,indent=2))
except urllib.error.HTTPError as e:print(e.read().decode(),file=sys.stderr);sys.exit(1)
