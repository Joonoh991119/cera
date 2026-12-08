"""Live test: a person moves an element behind the others, then reloads. Does the reloaded tab keep the order every other tab shows?

What used to go wrong: the server handed the board out in the order the elements arrived. A tab that loads a list takes list order
for stacking order and rewrites every key that disagrees, so the reloaded tab (and anyone who opened the board later) fell back to the
old order, with a version bump the other tabs never saw. Now a whole board leaves the server in key order (server/zkeys.py stack_order).
Second part: something written straight to the API without a stacking key, while a tab is open. An open tab used to put it at the
bottom and a tab that loaded later on top, and neither told the server. Now the server gives it a key on the way in.

The name (live_*.py) keeps it out of unittest discover. It needs Playwright (Python).
    python3 tests/live/live_order.py                      # Chromium
    python3 tests/live/live_order.py --browser webkit
It opens a board with no tunnel in a temporary CERA_HOME (--home, default: a new folder under $TMPDIR) and closes it when done.
~/.cera is never touched. The result goes to stdout as one JSON document; the exit code is 1 if anything failed.
"""
from __future__ import annotations

import os as _os_lang

_os_lang.environ["CERA_LANG"] = "ko"   # the name field is found by its Korean label; set before spawning the CLI

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOARD_URL = re.compile(r"/api/whiteboard/boards/[a-z0-9]+$")
JS_SCENE = "() => window.__wbapi.getSceneElementsIncludingDeleted().filter(e => !e.isDeleted).map(e => [e.id, e.index, e.version])"


def open_site(home: Path):
    env = dict(os.environ, CERA_HOME=str(home), CERA_DIST=str(ROOT / "web" / "dist"))
    out = subprocess.run([sys.executable, str(ROOT / "bin" / "cera"), "start", "--tunnel", "none", "--ttl", "1h",
                          "--title", "순서 시험", "--json"], env=env, capture_output=True, text=True, timeout=60)
    if out.returncode != 0:
        raise SystemExit("보드를 못 열었다: " + out.stderr[-800:])
    st = json.loads(out.stdout)
    return st["id"], st["links"].get("local") or st["links"]["edit"], env


def post(url, els):
    base, rest = url.split("/?k=", 1)
    key, _, bid = rest.partition("#b=")
    h = {"X-Whiteboard": "1", "X-Tb-Key": key, "X-Tb-Name": urllib.parse.quote("순서 시험"), "Content-Type": "application/json"}
    if not bid:
        with urllib.request.urlopen(urllib.request.Request(base + "/api/whiteboard/boards", headers=h), timeout=10) as r:
            bid = json.loads(r.read())[0]["id"]
    req = urllib.request.Request("%s/api/whiteboard/boards/%s/elements" % (base, bid), method="POST", headers=h,
                                 data=json.dumps({"client": "order-live", "elements": els}).encode())
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


def box(i, key, x):
    return {"id": i, "type": "rectangle", "x": x, "y": x, "width": 160, "height": 110, "angle": 0, "strokeColor": "#1e1e1e",
            "backgroundColor": "#ffec99", "fillStyle": "solid", "strokeWidth": 2, "strokeStyle": "solid", "roughness": 0, "opacity": 100,
            "groupIds": [], "frameId": None, "index": key, "roundness": None, "seed": 1, "version": 1, "versionNonce": 1, "isDeleted": False,
            "boundElements": None, "updated": int(time.time() * 1000), "link": None, "locked": False}


def join(ctx, url, name, log):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: log.append("[pageerror:%s] %s" % (name, str(e)[:300])))
    pg.goto(url)
    try:
        pg.wait_for_selector("input[aria-label='이름']", timeout=8000)
        pg.fill("input[aria-label='이름']", name)
        pg.click("button.wb-primary")
    except Exception:   # noqa: BLE001 — the name was already given in this browser context
        pass
    pg.wait_for_selector(".excalidraw canvas", timeout=30000)
    time.sleep(2)
    return pg


def agree(a, b, wait=5.0):
    end = time.time() + wait
    while time.time() < end:
        if a.evaluate(JS_SCENE) == b.evaluate(JS_SCENE):
            return True
        time.sleep(0.25)
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--browser", default="chromium", choices=["chromium", "webkit", "firefox"])
    ap.add_argument("--home")
    a = ap.parse_args()
    from playwright.sync_api import sync_playwright

    home = Path(a.home) if a.home else Path(tempfile.mkdtemp(prefix="cera-order-"))
    sid, url, env = open_site(home)
    out, log = {}, []
    try:
        ids = ["ord-a", "ord-b", "ord-c", "ord-d"]
        post(url, [box(i, k, 40 * n) for n, (i, k) in enumerate(zip(ids, ["a0", "a1", "a2", "a3"]))])
        with sync_playwright() as p:
            br = getattr(p, a.browser).launch()
            ctx = br.new_context(viewport={"width": 1280, "height": 800}, locale="ko-KR")
            A, B = join(ctx, url, "민수", log), join(ctx, url, "지영", log)
            out["1_loaded_in_drawn_order"] = [e[0] for e in A.evaluate(JS_SCENE)] == ids
            A.click("button.wb-tool[title^='선택']")
            # the person sends d back by one twice (a, d, b, c), then brings a forward by one (d, a, b, c): only keys change
            for eid, key, times in (("ord-d", "ControlOrMeta+BracketLeft", 2), ("ord-a", "ControlOrMeta+BracketRight", 1)):
                for _ in range(times):
                    A.evaluate("(i) => window.__wbapi.updateScene({appState: {selectedElementIds: {[i]: true}}})", eid)
                    time.sleep(0.3)
                    A.keyboard.press(key)
                    time.sleep(0.6)
            before = A.evaluate(JS_SCENE)
            out["order_after_moves"] = [e[0] for e in before]
            out["2_person_reordered"] = out["order_after_moves"] == ["ord-d", "ord-a", "ord-b", "ord-c"]
            out["3_other_tab_follows"] = agree(A, B)
            time.sleep(1.5)   # let the save land
            with A.expect_response(lambda r: bool(BOARD_URL.search(r.url.split("?")[0])) and r.request.method == "GET") as got:
                A.reload()
            served = [(e["id"], e.get("index")) for e in got.value.json()["elements"] if not e.get("isDeleted")]
            A.wait_for_selector(".excalidraw canvas", timeout=30000)
            time.sleep(2.5)
            after = A.evaluate(JS_SCENE)
            out["served"] = served
            out["4_served_bottom_to_top"] = [i for i, _ in served] == out["order_after_moves"]
            out["5_reloaded_tab_keeps_order_keys_versions"] = after == before
            out["6_tabs_agree_after_reload"] = agree(A, B)
            C = join(ctx, url, "새사람", log)
            out["7_new_tab_agrees"] = C.evaluate(JS_SCENE) == B.evaluate(JS_SCENE) == before
            # written straight to the API with no key and with a malformed one, while A, B and C are open; D opens afterwards
            for k in ("no-key", "bad-key"):
                e = box(k, "a00", 200)
                if k == "no-key":
                    del e["index"]
                post(url, [e])
            time.sleep(1.5)
            D = join(ctx, url, "나중", log)
            a_now, d_now = A.evaluate(JS_SCENE), D.evaluate(JS_SCENE)
            out["after_keyless"] = a_now
            out["8_keyless_lands_on_top_everywhere"] = [e[0] for e in a_now][-2:] == ["no-key", "bad-key"] and a_now == d_now == B.evaluate(JS_SCENE)
            out["9_no_page_errors"] = not log
            br.close()
    finally:
        subprocess.run([sys.executable, str(ROOT / "bin" / "cera"), "stop", sid], env=env, capture_output=True, timeout=60)
        if not a.home:
            shutil.rmtree(home, ignore_errors=True)
    out["log"] = log[:10]
    checks = {k: v for k, v in out.items() if k[0].isdigit()}
    out["failed"] = [k for k, v in checks.items() if v is not True]
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 1 if out["failed"] or len(checks) < 9 else 0


if __name__ == "__main__":
    sys.exit(main())
