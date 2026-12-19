"""Test Blocks against Render's same-origin library and strict CSP."""
import os, subprocess, sys, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
root=Path(os.environ.get("OQ_ROOT",Path(__file__).resolve().parents[1]))
port="8757"
url=f"http://127.0.0.1:{port}/"
env=dict(os.environ, RENDER="true",PORT=port,PYTHONDONTWRITEBYTECODE="1")
with subprocess.Popen([sys.executable, "-m", "server.app"],cwd=root,env=env, stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as s:
    try:
        for _ in range(40):
            try:
                with urlopen(url,timeout=1) as f:
                    assert "script-src 'self';" in f.headers["Content-Security-Policy"]
                break
            except OSError: time.sleep(.2)
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None,
               args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
            pg=b.new_page(viewport={"width":1200,"height":800})
            pg.set_default_timeout(20000)
            faults, blocks, requests=[],[],[]
            pg.on("pageerror",lambda e:faults.append(str(e)))
            pg.on("console",lambda c:blocks.append(c.text) if "violates the following Content Security Policy" in c.text else None)
            pg.on("request",lambda q:requests.append(q.url) if q.resource_type=="script" else None)
            pg.route("**/*",lambda route:route.continue_() if route.request.url.startswith(url) else route.abort())
            pg.goto(url,wait_until="domcontentloaded")
            pg.wait_for_function("OQ.game.village && OQ.store.conn==='local'")
            pg.locator("#b-blocks").click()
            if "--baseline" in sys.argv:
                expect(pg.locator("#prompt")).to_contain_text("The 3D library could not be loaded.")
                assert not pg.evaluate("OQ.block.active")
                assert blocks, "CSP reason was not observed"
                print("Build20 reproduced: Blocks refused by same-origin script CSP:",blocks[0][:260])
            else:
                expect(pg.locator("#b-blocks")).to_have_text("Pixels")
                expect(pg.locator("#view3d")).to_be_visible()
                assert pg.evaluate("OQ.block.active && window.THREE.REVISION === '128'")
                assert pg.evaluate("!!document.querySelector('#view3d').getContext('webgl2')")
                assert url+"js/vendor-three-r128.js" in requests, requests
                assert all(r.startswith(url) for r in requests), requests
                pg.locator("#b-blocks").click()
                expect(pg.locator("#b-blocks")).to_have_text("Blocks")
                expect(pg.locator("#view")).to_be_visible()
                pg.locator("#b-blocks").click()
                expect(pg.locator("#b-blocks")).to_have_text("Pixels")
                pg.get_by_role("button", name="Zoom out").click()
                pg.get_by_role("button", name="Library", exact=True).click()
                pg.get_by_role("button", name="Go inside", exact=True).click()
                pg.wait_for_function("OQ.game.inside==='library' && !OQ.block.active")
                expect(pg.locator("#view")).to_be_visible()
                expect(pg.locator("#b-blocks")).to_have_text("Blocks")
                assert not faults and not blocks, (faults,blocks)
                print("PASS: strict same-origin CSP, local Three.js r128 loaded; actual WebGL2 block render and exit.")
            b.close()
    finally:
        s.terminate()
