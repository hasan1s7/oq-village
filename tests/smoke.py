"""Run with python + playwright and Chromium; no AI calls."""
import subprocess, time, json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with subprocess.Popen(['python','-m','http.server','8765','--bind','127.0.0.1','--directory',str(root.parent)], stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as server:
    try:
        time.sleep(.5)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            # Hosted as a project subpath, not /.
            url='http://127.0.0.1:8765/'+root.name+'/'
            page.goto(url,wait_until='domcontentloaded')
            page.wait_for_function("window.OQ && OQ.ui && OQ.store.conn==='local'")
            assert page.evaluate('OQ.ui.cases().length')==4
            assert page.evaluate('OQ.HALLS.length')>=20
            page.evaluate("OQ.ui.open({kind:'case',id:'demo-release'})")
            page.locator('#case-next').fill('Smoke test saved next move')
            page.get_by_role('button',name='Save next move').click()
            page.reload(wait_until='domcontentloaded')
            page.wait_for_function("window.OQ && OQ.store.conn==='local'")
            assert page.evaluate("OQ.ui.caseById('demo-release').next")=='Smoke test saved next move'
            assert page.evaluate('OQ.ui.cases().length')==4
            page.evaluate("OQ.ui.open({kind:'ask',hallId:'chimera'})")
            page.locator('#ask-q').fill('What should I verify?')
            page.get_by_role('button',name='Generate prompt for ChatGPT or Claude').click()
            assert 'What should I verify?' in page.locator('#handoff-prompt').input_value()
            page.locator('#handoff-answer').fill('A proposed test, not an observation.')
            page.get_by_role('button',name='File as external draft').click()
            assert page.evaluate('OQ.store.drafts.size')==1
            assert page.evaluate('OQ.store.runs.size')==0
            page.evaluate("OQ.ui.open({kind:'handoff'})")
            with page.expect_download() as d:
                page.get_by_role('button',name='Download private backup').click()
            file=d.value.path()
            backup=json.loads(file.read_text())
            assert backup['version']==1 and len(backup['collections']['cases'])==4
            assert len(backup['collections']['drafts'])==1
            page.evaluate("OQ.ui.saveCase(OQ.ui.caseById('demo-release'),{next:'changed after export'})")
            page.locator('#backup-file').set_input_files(str(file))
            page.once('dialog',lambda x:x.accept())
            with page.expect_navigation(wait_until='domcontentloaded'):
                page.get_by_role('button',name='Replace local state from backup').click()
            page.wait_for_function("window.OQ && OQ.store.conn==='local'")
            assert page.evaluate("OQ.ui.caseById('demo-release').next")=='Smoke test saved next move'
            page.evaluate("OQ.auto.setOn(true)")
            assert page.evaluate('OQ.auto.on') is False
            assert page.evaluate('OQ.store.runs.size')==0
            assert not errors,errors
            browser.close()
            print('PASS: project subpath, seed, persistence, full case adoption, manual prompt/draft, no fake runs, export, restore, disabled autopilot; no JS page errors')
    finally:
        server.terminate()
