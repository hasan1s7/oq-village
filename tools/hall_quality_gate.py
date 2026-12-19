#!/usr/bin/env python3
"""Run independent, read-only OQ hall checks on the local checkout.

Requires Playwright + Chromium. This never opens a URL other than a newly
launched local fixture server; no browser profile, API credentials or cases
outside the public fictional seed are read.
"""
import argparse
import hashlib
import json
import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect

MANUAL = {
    "outcome": "A person unfamiliar with the hall completes its named task, without coaching, in a clean fixture.",
    "differentiation": "Blind evidence that using this hall adds decision value over a generic/default route.",
    "accessibility_manual": "Actual keyboard-only and screen-reader task review; verify focus order, contrast, and zoom/reflow.",
    "visual_quality": "Reviewer confirms hierarchy, legibility, and recognizable room identity on two viewport sizes.",
    "operating_reliability": "Representative session demonstrates trustworthy states and recovery. Score only the declared operating mode.",
}
PERSONAL = {"kettle", "tea", "hanash"}
ANCHORS = {
    "chimera": ("Inbox", re.compile("What the village needs from you", re.I)),
    "council": (re.compile("Open the drafts board"), re.compile("Drafts board")),
    "vault": (re.compile("Open the run ledger"), re.compile("Run ledger")),
    "market": ("Cash scoreboard", re.compile("Scoreboard", re.I)),
    "artists": ("Rotating gallery", re.compile("Rotating gallery")),
    "maestro": ("Village playlist", re.compile("Village playlist")),
    "nabu": (re.compile("Open Luna"), re.compile("Luna", re.I)),
}
def require(condition, why):
    if not condition:
        raise AssertionError(why)

def result(check, note):
    return {"state": check, "evidence": note}

def gate(fn):
    try:
        return result("pass", fn())
    except Exception as exc:
        return result("fail", str(exc).splitlines()[0][:220])

def runtime_fingerprint(root):
    fingerprint = hashlib.sha256()
    for rel in [Path("index.html"), Path("seed/cases.json"), Path("requirements.txt"),
                *sorted(p.relative_to(root) for p in (root / "js").glob("*.js")),
                *sorted(p.relative_to(root) for p in (root / "server").glob("*.py"))]:
        b = (root / rel).read_bytes()
        fingerprint.update(str(rel).encode() + b"\0" + str(len(b)).encode() + b"\0" + b)
    return fingerprint.hexdigest()

def run(args):
    root = args.repo.resolve()
    args.fingerprint = runtime_fingerprint(root)
    seed = json.loads((root / "seed" / "cases.json").read_text())
    require(isinstance(seed, list) and seed and all(
        c.get("source") == "fixture" and c.get("workId", "").startswith("demo-") and not c.get("receipt")
        for c in seed), "Refusing to run: bundled cases are not purely fictional.")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    # Do not pass ambient model/DB credentials to the fixture process.
    env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
    env.update(RENDER="true", PORT=str(port), PYTHONDONTWRITEBYTECODE="1")
    server = subprocess.Popen([sys.executable, "-m", "server.app"], cwd=root, env=env,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                with urlopen(base + "/healthz", timeout=.2) as f:
                    health = json.load(f)
                break
            except OSError:
                require(server.poll() is None, "Local fixture server exited.")
                time.sleep(.1)
        else:
            raise RuntimeError("Local fixture server did not start.")
        require(health == {"status":"ok","shared_ready":False,"model_calls":False},
                "Refusing fixture with shared access or model calls enabled.")
        report = browser_audit(args, base, seed)
        require(args.fingerprint == runtime_fingerprint(root),
                "Runtime files changed during the audit; no release evidence was written. Rerun a frozen checkout.")
        return report
    finally:
        server.terminate()
        try:
            server.wait(timeout=4)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()

def browser_audit(args, base, seed):
    cutoff = 3000
    expect.set_options(timeout=cutoff)
    receipt = json.loads(args.receipts.read_text()) if args.receipts else {}
    require(not receipt or (receipt.get("build"), receipt.get("fingerprint")) ==
            (args.build, args.fingerprint), "Independent receipts must match both label and exact content fingerprint.")
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        try:
            return audit_profiles(browser, args, base, seed, receipt, cutoff)
        finally:
            browser.close()

def audit_profiles(browser, args, base, seed, receipt, cutoff):
    profiles = {}
    for name, params in {
        "desktop": {"viewport":{"width":1440,"height":900}},
        "touch": {"viewport":{"width":390,"height":760},"is_mobile":True,"has_touch":True},
    }.items():
        ctx = browser.new_context(reduced_motion="reduce", **params)
        page = ctx.new_page()
        page.set_default_timeout(cutoff)
        errors, writes = [], []
        page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
        def clean_route(route, writes=writes):
            q = route.request
            if q.method != "GET":
                writes.append(q.method + " " + q.url.split("?")[0])
                route.abort()
            elif q.url.startswith(base + "/"):
                route.continue_()
            else:
                route.abort()
        page.route("**/*", clean_route)
        page.goto(base, wait_until="domcontentloaded")
        page.wait_for_function("window.OQ?.ui && OQ.store?.conn === 'local' && OQ.game?.village")
        profiles[name] = (page, errors, writes)
    halls = profiles["desktop"][0].evaluate(
        "OQ.VILLAGE_HALLS.map(h=>({id:h.id,name:h.name,exhibit:!!h.exhibit,quiet:!!h.quiet}))")
    require(len(halls) > 0 and len({h["id"] for h in halls}) == len(halls), "Hall inventory invalid.")
    report = {"schema":1, "build":args.build, "content_fingerprint":args.fingerprint, "mode":"local fictional fixture; no provider or shared DB",
              "standard":"all applicable automated checks pass; every manual score strictly exceeds 9.5",
              "hall_count":len(halls), "halls":[]}
    for hall in halls:
        dims = {}
        for profile, (page, errors, writes) in profiles.items():
            error_n, write_n = len(errors), len(writes)
            current = {}
            for key, fn in [
                ("entry", lambda: enter(page, hall, profile)),
                ("accessibility_basic", lambda: basic_a11y(page, hall)),
                ("truthful_empty_state", lambda: truth(page, hall)),
                ("fictional_scenario", lambda: scenario(page, hall, profile)),
                ("working_control", lambda: role_control(page, hall, seed, profile)),
            ]:
                if key != "entry" and current["entry"]["state"] != "pass":
                    current[key] = result("blocked", "Room could not be entered; not scored.")
                else:
                    if key == "fictional_scenario" and not page.locator("#board").get_by_role("button", name=re.compile(r"^Try this hall")).count():
                        current[key] = result("blocked", "No all-hall worked example on this build.")
                    else:
                        current[key] = gate(fn)
            current["no_side_effects"] = gate(lambda: no_effects(errors, writes, error_n, write_n))
            dims[profile] = current
        dims["manual"] = manual(hall, receipt)
        states = [item["state"] for group in dims.values() for item in group.values()]
        state = "fail" if "fail" in states else "blocked" if "blocked" in states else "pass"
        report["halls"].append({**hall, "state":state, "dimensions":dims})
        if args.verbose:
            issues = [profile + "/" + key for profile in profiles for key, row in dims[profile].items() if row["state"] not in ("pass", "blocked")]
            print(hall["id"] + ": " + state + (" — " + ", ".join(issues) if issues else ""), file=sys.stderr, flush=True)
    report["totals"] = {key:sum(h["state"] == key for h in report["halls"])
                        for key in ("pass","blocked","fail")}
    report["state"] = "fail" if report["totals"]["fail"] else "blocked" if report["totals"]["blocked"] else "pass"
    return report

def activate(page, selector, profile):
    control = page.locator(selector)
    if profile == "touch":
        control.tap()
    else:
        control.focus()
        page.keyboard.press("Enter")

def enter(page, hall, profile):
    board = page.locator("#board")
    if board.is_visible():
        page.keyboard.press("Escape")
        expect(board).not_to_be_visible()
    if profile == "touch" and not page.locator("#b-map").is_visible():
        activate(page, "#b-menu", profile)
    activate(page, "#b-map", profile)
    expect(board.locator("#board-title")).to_have_text("The whole road")
    lab = board.get_by_role("button", name=re.compile("^" + re.escape(hall["name"]) + r"(?:\b|$)"))
    expect(lab).to_have_count(1)
    if profile == "touch":
        lab.tap()
    else:
        lab.focus()
        page.keyboard.press("Enter")
    expect(board.locator("#board-title")).to_contain_text(hall["name"])
    return f"Zoom out → {hall['name']} via {'touch' if profile == 'touch' else 'focused keyboard activation'}."

def basic_a11y(page, hall):
    shell = page.locator("#board")
    expect(shell).to_have_attribute("role","dialog")
    expect(shell).to_have_attribute("aria-modal","true")
    label = shell.get_attribute("aria-labelledby")
    require(label == "board-title" and shell.locator("#board-title").is_visible(), "Unnamed dialog.")
    require(shell.get_by_role("button", name="Close", exact=True).count() == 1, "No named close.")
    require(shell.evaluate("n=>n.scrollWidth <= n.clientWidth+2"), "Dialog content overflows horizontally.")
    page.keyboard.press("Tab")
    require(shell.evaluate("n=>n.contains(document.activeElement)"), "Focus left the modal.")
    return "Named modal/exit, initial Tab stayed inside, content fits viewport."

def truth(page, hall):
    shell = page.locator("#board")
    require(page.evaluate("OQ.store.runs.size === 0"), "Read-only fixture manufactured a run.")
    if hall["quiet"]:
        expect(shell.get_by_text(re.compile("No tasks, model calls, or scores start here"))).to_be_visible()
        require(not shell.get_by_role("button", name="Ask through this lens").count(), "Quiet room surfaced an ask action.")
        return "Explicit no-task quiet room; no run was invented."
    if hall["exhibit"]:
        require(not shell.get_by_role("button", name="Ask through this lens").count(), "Static exhibit appears deployable.")
        expect(shell.get_by_text(re.compile("thirty-six laureates"))).to_be_visible()
        return "Read-only exhibition; no worker affordance and no generated run."
    expect(shell.get_by_text("no run in flight", exact=True)).to_be_visible()
    return "Clean fixture shows no active run; no run was invented."

def scenario(page, hall, profile):
    shell = page.locator("#board")
    button = shell.get_by_role("button", name=re.compile(r"^Try this hall"))
    button.tap() if profile == "touch" else button.click()
    options = shell.get_by_role("group", name="Choose a next move").get_by_role("button")
    expect(options).to_have_count(3)
    options.first.tap() if profile == "touch" else options.first.click()
    expect(shell.get_by_text("Proof in real work:", exact=True)).to_be_visible()
    button = shell.get_by_role("button", name=re.compile(re.escape(hall["name"]) + r"$"))
    button.tap() if profile == "touch" else button.click()
    expect(shell.locator("#board-title")).to_contain_text(hall["name"])
    return "Fictional decision, review rationale, proof criterion, and return; never real work."

def role_control(page, hall, seed, profile):
    shell = page.locator("#board")
    if hall["quiet"]:
        go = shell.get_by_role("button", name="Go inside", exact=True)
        go.tap() if profile == "touch" else go.click()
        expect(shell).not_to_be_visible()
        require(page.evaluate("OQ.game.inside") == hall["id"], "Quiet room interior did not open.")
        page.keyboard.press("Escape") if profile == "desktop" else None
        return "Entered an intentional quiet interior without asking or dispatching."
    if hall["id"] in ANCHORS:
        name, title = ANCHORS[hall["id"]]
        ctl = shell.get_by_role("button", name=name)
        expect(ctl).to_have_count(1)
        ctl.tap() if profile == "touch" else ctl.click()
        expect(shell.locator("#board-title")).to_contain_text(title)
        return "Hall-specific control opens expected view; downstream outcome not inferred."
    if hall["exhibit"]:
        wing = shell.get_by_role("button", name=re.compile(r"6 laureates$"))
        expect(wing).to_have_count(6)
        wing.first.tap() if profile == "touch" else wing.first.click()
        expect(shell.locator("#board-title")).to_have_text("Physics wing")
        return "Six wing entry points; first wing opened. Human exhibit-use still untested."
    c = shell.get_by_role("button", name="Ask through this lens", exact=True)
    c.tap() if profile == "touch" else c.click()
    q = shell.locator("#ask-q")
    marker = "Fictional release audit: compare one planning option."
    q.fill(marker)
    gen = shell.get_by_role("button",name=re.compile("Generate prompt"))
    gen.tap() if profile == "touch" else gen.click()
    prompt = shell.locator("#handoff-prompt").input_value()
    require("Lens: " + hall["name"] in prompt and marker in prompt, "Prompt not bound to requested hall and question.")
    if hall["id"] in PERSONAL or hall["id"] == "observatory":
        require(not any(c["title"] in prompt for c in seed), "Personal/public lookup prompt included fixture case context.")
        return "Hall-bound local handoff; no sampled case title crossed the personal/public boundary."
    # For unscoped asks, propagate only cases intentionally selected by a user.
    require(not any(c["title"] in prompt for c in seed),
            "Case-less handoff still includes open fixture case context; test does not imply automatic transmission.")
    return "Hall-bound local handoff contains no unrelated fixture case titles."

def no_effects(errors, writes, before_err, before_write):
    require(len(errors) == before_err, "Unhandled page error: " + "; ".join(errors[before_err:])[:140])
    require(len(writes) == before_write, "A non-GET attempt was blocked by the fixture harness.")
    return "No unhandled page error or browser network write on this journey."

def manual(hall, receipts):
    raw = receipts.get("halls", {}).get(hall["id"], {})
    out = {}
    for key, rubric in MANUAL.items():
        entry = raw.get(key)
        if not isinstance(entry, dict) or any(not isinstance(entry.get(f), str) or not entry[f].strip()
                for f in ("reviewer", "evidence", "fixture_or_session", "observed_at")):
            out[key] = result("blocked", rubric)
            continue
        score = entry.get("score")
        require(type(score) in (int, float) and 0 <= score <= 10, "Invalid independent receipt score.")
        out[key] = {"state":"pass" if score > 9.5 else "fail", "score":score,
                    "evidence":entry["evidence"],"reviewer":entry["reviewer"],
                    "fixture_or_session":entry["fixture_or_session"],"observed_at":entry["observed_at"]}
    return out

if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--repo", type=Path, default=Path.cwd(), help="Local OQ Village checkout; never a remote URL.")
    a.add_argument("--build", required=True, help="Exact commit or content identifier of the checkout.")
    a.add_argument("--receipts", type=Path, help="Private, build-matched independent manual receipts.")
    a.add_argument("--chromium", default=os.environ.get("CHROMIUM_PATH"))
    a.add_argument("--verbose", action="store_true", help="Print each completed hall to stderr.")
    a.add_argument("--report", type=Path, help="Write the JSON report to this local path.")
    args = a.parse_args()
    report = run(args)
    blob = json.dumps(report, indent=2, ensure_ascii=False)
    if args.report:
        args.report.write_text(blob+"\n")
        print(json.dumps({k:report[k] for k in ("build","content_fingerprint","hall_count","totals","state")}))
    else:
        print(blob)
    sys.exit({"pass":0,"fail":1,"blocked":2}[report["state"]])

