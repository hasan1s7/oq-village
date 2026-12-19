"""Fixed endpoint server-only provider adapters; no arbitrary tool execution."""
import os, json, urllib.request
def call(provider,prompt):
    if provider=='openai-api':
        key=os.environ['OPENAI_API_KEY']; model=os.environ['OQ_OPENAI_MODEL']
        url='https://api.openai.com/v1/responses'; h={'Authorization':'Bearer '+key}
        payload={'model':model,'input':prompt,'max_output_tokens':1200,'store':False}
    elif provider=='anthropic-api':
        key=os.environ['ANTHROPIC_API_KEY']; model=os.environ['OQ_ANTHROPIC_MODEL']
        url='https://api.anthropic.com/v1/messages'; h={'x-api-key':key,'anthropic-version':'2023-06-01'}
        payload={'model':model,'max_tokens':1200,'messages':[{'role':'user','content':prompt}]}
    else: raise ValueError('Unknown provider')
    h['Content-Type']='application/json'
    req=urllib.request.Request(url,data=json.dumps(payload).encode(),headers=h,method='POST')
    with urllib.request.urlopen(req,timeout=90) as r: data=json.load(r)
    if provider=='openai-api': text='\n'.join(x.get('text','') for o in data.get('output',[]) for x in o.get('content',[]) if x.get('type')=='output_text')
    else: text='\n'.join(x.get('text','') for x in data.get('content',[]) if x.get('type')=='text')
    if not text.strip(): raise RuntimeError('Provider returned no text')
    return text[:30000],data.get('id'),data.get('usage',{})
