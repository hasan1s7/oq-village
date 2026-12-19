"""Read-only hall navigation QA; no durable state edits or model calls."""
import json, os, re, subprocess, sys, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

root = Path(os.environ.get("OQ_ROOT", Path(__file__).resolve().parents[1]))
port = os.environ.get("OQ_PORT", "8756")
url = f"http://127.0.0.1:{port}/"
env = dict(os.environ, RENDER="true", PORT=port, PYTHONDONTWRITEBYTECODE="1")
with subprocess.Popen([sys.executable, "-m", "server.app"], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as s:
    try:
        for _ in range(40):
            try:
                with urlopen(url + "healthz", timeout=1) as f:
                    assert json.load(f)["status"] == "ok"
                break
            except OSError:
                time.sleep(0.2)
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None, args=["--no-sandbox"])
            for name, viewport, touch in [
                ("desktop", dict(width=1440,height=900), False),
                ("mobile", dict(width=320,height=700),True),
            ]:
                pg = b.new_page(viewport=viewport,has_touch=touch,is_mobile=touch,reduced_motion="reduce")
                pg.set_default_timeout(5000)
                err, writes = [], []
                pg.on("pageerror", lambda e: err.append(str(e)))
                pg.on("request", lambda q: writes.append(q.method) if q.method not in ("GET","HEAD") else None)
                pg.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
                pg.goto(url,wait_until="domcontentloaded")
                pg.wait_for_function("window.OQ?.game?.village && OQ.store.conn === 'local'")
                halls = pg.evaluate("OQ.VILLAGE_HALLS.map(({id,name})=>({id,name}))")
                assert len(halls) == 25
                def act(loc):
                    loc.tap() if touch else loc.click()
                def map_open():
                    if not pg.locator("#b-map").is_visible():
                        act(pg.locator("#b-menu"))
                    act(pg.locator("#b-map"))
                def use():
                    if touch:
                        act(pg.locator("#pad-use"))
                    else:
                        pg.keyboard.press("e")
                findings, hotspots = [], 0
                for j,hall in enumerate(halls):
                    key = hall["id"]
                    map_open()
                    labels = pg.locator(".hall-touch-directory .row") if touch else pg.locator(".atlaslab")
                    assert labels.count() == len(halls)
                    if j == 0:
                        info = pg.evaluate("""() => {const board=document.querySelector('#board'); return {
                          boardOverflow:board.scrollWidth-board.clientWidth,
                          shortestLabel:Math.round(Math.min(...Array.from(document.querySelectorAll('.atlaslab, .hall-touch-directory .row'),e=>e.getBoundingClientRect().height))),
                          canvasClip:document.querySelector('.atlascv').getBoundingClientRect().right > board.getBoundingClientRect().right
                        }}""")
                    act(labels.nth(j))
                    expect(pg.locator("#board-title")).to_contain_text(hall["name"])
                    if key == "square":
                        assert not pg.get_by_role("button", name="Go inside",exact=True).is_visible()
                        expect(pg.get_by_role("button",name="Convene the halls")).to_be_visible()
                        act(pg.get_by_role("button",name="Close",exact=True))
                        findings.append((key,"open square"))
                        continue
                    entry = "Enter the pixel gallery" if key=="nobel" else "Go inside"
                    act(pg.get_by_role("button",name=entry,exact=True))
                    pg.wait_for_function("(id)=>OQ.game.inside===id", arg=key)
                    # Physical interactions are exercised from standing positions. Positioning only avoids a walk through every landscape.
                    data = pg.evaluate("""() => {
                      const {focus,spawn,inter,solid}=OQ.game.world;
                      const floor=spawn.y+24, ctr=floor-12;
                      const important=inter.filter(s=>s.kind==='use');
                      const range=(i) => Math.max(i.y-ctr,0,ctr-Math.max(i.y+i.h,i.approachY??i.y+i.h));
                      const out=important.filter(i=>1.5*range(i)-3>=12).map(i=>[i.label,range(i)]);
                      return {floor,focus, important:important.map(({x,w,view,label})=>({x,w,view,label})), out,
                        board: inter.filter(i=>i.kind==='board').length, exit: inter.filter(i=>i.kind==='exit').length,
                        spawnFree: !solid(Math.floor((spawn.x+4)/8),Math.floor((spawn.y+12)/8))};
                    }""")
                    assert data["board"] == data["exit"] == 1 and data["spawnFree"], (key,data)
                    for kind in ("board", "exit"):
                        pg.evaluate("kind=>{const w=OQ.game.world; const t=w.inter.find(i=>i.kind===kind); OQ.game.place(t.x+t.w/2-4,w.spawn.y)}", kind)
                        pg.wait_for_function("kind=>OQ.game.near()?.kind===kind",arg=kind)
                        use()
                        if kind == "board":
                            expect(pg.locator("#board-title")).to_contain_text(hall["name"])
                            act(pg.get_by_role("button",name="Close",exact=True))
                            if "--patched" in sys.argv:
                                for target in data["important"]:
                                    pg.evaluate("t=>OQ.game.place(t.x+t.w/2-4,OQ.game.world.spawn.y)",target)
                                    pg.wait_for_function("t=>OQ.game.near()?.kind==='use' && OQ.game.near().x===t.x",arg=target)
                                    use()
                                    try:
                                        pg.wait_for_function("t=>OQ.ui.current()?.kind===t.view.kind",arg=target)
                                    except Exception as exc:
                                        raise AssertionError((name, key, target["label"], pg.evaluate("OQ.ui.current()?.kind"))) from exc
                                    act(pg.get_by_role("button",name="Close",exact=True))
                                    hotspots += 1
                    pg.wait_for_function("OQ.game.inside===null")
                    if "--patched" in sys.argv: assert not data["out"], (key,data["out"])
                    findings.append((key,data["out"]))
                assert not err and not writes,(err,writes)
                print(json.dumps({"viewport":name,"hallCount":len(halls),"standingControlsExercised":hotspots,"map":info,"nonStandingTargets":[x for x in findings if x[1]],"errors":err,"writes":writes}),flush=True)
                pg.close()
            b.close()
    finally:
        s.terminate()
