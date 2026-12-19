"""Convert a trusted ORIGINAL fixture seed to a private local restore file."""
import argparse, json
from pathlib import Path
from datetime import datetime, timezone
p=argparse.ArgumentParser()
p.add_argument('seed',type=Path); p.add_argument('output',type=Path)
a=p.parse_args()
cases=json.loads(a.seed.read_text())
assert isinstance(cases,list) and cases, 'Expected nonempty case list'
ids=[c['workId'] for c in cases]
assert len(ids)==len(set(ids)), 'Duplicate IDs'
assert all(isinstance(c.get('title'),str) and isinstance(c.get('claims'),list) for c in cases)
data=dict(format='oq-village-state',version=1,exportedAt=datetime.now(timezone.utc).isoformat(),collections={k:[] for k in ['cases','runs','asks','halls','drafts','meta','talks','collabs','inbox','luna']})
data['collections']['cases']=[[c['workId'],c] for c in cases]
with a.output.open('x',encoding='utf8') as f: json.dump(data,f,indent=2)
print('Created a PRIVATE restore file. Do not commit or publish it.')
