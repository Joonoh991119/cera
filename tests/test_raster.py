"""Tests for server/raster.py (board_snapshot's standard-library raster, plan 09 WP-3 / B4).
The fixture is the 07 eval board (Playwright hand-drawn flow, graph, formulas). Runs on /usr/bin/python3 (3.9)."""
from __future__ import annotations

import copy
import importlib.util
import json
import math
import random
import struct
import time
import unittest
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cera_raster_t", HERE / "server" / "raster.py")
rs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rs)
FIX = json.loads((HERE / "tests" / "fixtures" / "rough07.json").read_text(encoding="utf-8"))


def decode(png):
    """-> (w, h, rows) for the 8-bit grayscale, filter-0 PNGs raster.py writes."""
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    w, h, depth, color = struct.unpack(">IIBB", png[16:26])
    assert (depth, color) == (8, 0)
    i, idat = 8, b""
    while i < len(png):
        n = struct.unpack(">I", png[i:i + 4])[0]
        t = png[i + 4:i + 8]
        if t == b"IDAT":
            idat += png[i + 8:i + 8 + n]
        i += 12 + n
    raw = zlib.decompress(idat)
    rows = [raw[y * (w + 1) + 1:(y + 1) * (w + 1)] for y in range(h)]
    assert all(raw[y * (w + 1)] == 0 for y in range(h))
    return w, h, rows


def darkest(rows, r, x0, y0, s):
    """Darkest pixel inside board box r = (x, y, w, h)."""
    a0, b0 = max(0, int((r[0] - x0) * s)), max(0, int((r[1] - y0) * s))
    a1, b1 = min(len(rows[0]), int((r[0] + r[2] - x0) * s) + 1), min(len(rows), int((r[1] + r[3] - y0) * s) + 1)
    return min((min(rows[y][a0:a1]) for y in range(b0, b1) if a1 > a0), default=255)


def el(**k):
    base = {"id": k.pop("id"), "x": 0, "y": 0, "width": 0, "height": 0, "angle": 0, "strokeColor": "#1e1e1e", "strokeWidth": 2,
            "isDeleted": False}
    base.update(k)
    return base


class Raster(unittest.TestCase):
    def test_every_stroke_leaves_ink(self):
        """Criterion 2: every stroke of the fixture has dark pixels inside its box; long edge within max_edge."""
        els = FIX["elements"]
        for edge in (1024, 1568, 256):
            r = rs.render(els, max_edge=edge)
            w, h, rows = decode(r["png"])
            self.assertEqual((w, h), (r["width"], r["height"]))
            self.assertLessEqual(max(w, h), edge)
            for e in els:
                if e["type"] == "freedraw":
                    self.assertLess(darkest(rows, rs.element_box(e), r["x0"], r["y0"], r["scale"]), 100, (edge, e["id"]))

    def test_text_is_a_gray_bar_not_ink(self):
        t = el(id="t", type="text", x=0, y=0, width=200, height=30, text="hello", fontSize=24)
        b = el(id="b", type="rectangle", x=-50, y=-50, width=300, height=130)
        r = rs.render([t, b], max_edge=600)
        _, _, rows = decode(r["png"])
        d = darkest(rows, (20, 10, 160, 10), r["x0"], r["y0"], r["scale"])
        self.assertEqual(d, rs.TEXT_GRAY)
        self.assertLess(darkest(rows, (-52, -52, 4, 130), r["x0"], r["y0"], r["scale"]), 100)

    def test_arrowheads(self):
        def wing_ink(head):
            a = el(id="a", type="arrow", x=0, y=0, points=[[0, 0], [200, 0]], endArrowhead=head, startArrowhead=None, width=200)
            r = rs.render([a], max_edge=800, scale=2, pad=30)
            _, _, rows = decode(r["png"])
            return darkest(rows, (180, -12, 10, 6), r["x0"], r["y0"], r["scale"])   # above the shaft, near the tip
        self.assertLess(wing_ink("arrow"), 100)
        self.assertLess(wing_ink("triangle"), 100)
        self.assertEqual(wing_ink(None), 255)

    def test_mono_and_color(self):
        hi = el(id="h", type="freedraw", x=0, y=0, points=[[0, 0], [100, 0]], strokeColor="#ffec99", strokeWidth=8)
        r = rs.render([hi], mono=True)
        self.assertLess(min(min(row) for row in decode(r["png"])[2]), 50)
        r = rs.render([hi], mono=False)
        self.assertGreater(min(min(row) for row in decode(r["png"])[2]), 150)
        self.assertIsNone(rs.gray_of("transparent", False))

    def test_pick(self):
        box = el(id="box", type="rectangle", x=0, y=0, width=100, height=50, boundElements=[{"id": "lab", "type": "text"}])
        lab = el(id="lab", type="text", x=10, y=10, width=50, height=20, containerId="box", text="A")
        fr = el(id="tbpage-1", type="frame", x=500, y=0, width=400, height=300, customData={"tbPage": 1})
        kid = el(id="kid", type="freedraw", x=550, y=50, points=[[0, 0], [10, 10]], frameId="tbpage-1")
        out = el(id="out", type="freedraw", x=2000, y=2000, points=[[0, 0], [10, 10]])
        gone = el(id="gone", type="rectangle", x=0, y=0, width=5, height=5, isDeleted=True)
        allv = [box, lab, fr, kid, out, gone]
        got, missing = rs.pick(allv, ids=["lab", "nope"])
        self.assertEqual({e["id"] for e in got}, {"box", "lab"})
        self.assertEqual(missing, ["nope"])
        self.assertEqual({e["id"] for e in rs.pick(allv, ids=["tbpage-1"])[0]}, {"tbpage-1", "kid"})
        self.assertEqual({e["id"] for e in rs.pick(allv, region=(1990, 1990, 30, 30))[0]}, {"out"})
        self.assertEqual({e["id"] for e in rs.pick(allv, frame=fr)[0]}, {"tbpage-1", "kid"})
        self.assertEqual(len(rs.pick(allv)[0]), 5)
        r = rs.render(rs.pick(allv, frame=fr)[0], frame=fr, max_edge=400)
        self.assertEqual((r["x0"], r["y0"], r["width"]), (500, 0, 400))

    def test_scale_rule_and_char_height(self):
        """B4: scale toward ~56 px letters but never past max_edge or 4x; same rule as the tab (jobs.js renderScale)."""
        f1 = rs.pick(FIX["elements"], ids=FIX["regions"]["F1"])[0]
        ch = rs.char_height(f1)
        self.assertTrue(10 < ch < 80, ch)
        r = rs.render(f1, max_edge=1024, scale=56 / ch)
        self.assertAlmostEqual(r["scale"], 56 / ch, places=6)
        self.assertLess(r["width"], 1024)
        r = rs.render(FIX["elements"], max_edge=512, scale=4)
        self.assertLessEqual(max(r["width"], r["height"]), 512)
        self.assertEqual(rs.fit_scale(10, 10, 1568, None), rs.MAX_SCALE)
        self.assertEqual(rs.char_height([el(id="t", type="text", fontSize=36), el(id="u", type="text", fontSize=20), el(id="v", type="text", fontSize=28)]), 28)
        self.assertIsNone(rs.char_height([]))

    def test_big_board_under_a_second(self):
        """Criterion 2: 1,410 strokes in under 1 s."""
        base = [e for e in FIX["elements"] if e["type"] == "freedraw"]
        big = []
        for i in range(1410):
            e = copy.deepcopy(base[i % len(base)])
            e["id"] = "b%d" % i
            e["x"] += (i // len(base)) * 900
            big.append(e)
        t = time.time()
        r = rs.render(big, max_edge=1568)
        self.assertLess(time.time() - t, 1.0)
        self.assertEqual(r["count"], 1410)

    def test_broken_elements_do_not_crash(self):
        junk = [{"id": "a", "type": "freedraw", "x": "x", "points": [[None, 1], "z", [1e308, 2]]},
                {"id": "b", "type": "ellipse", "x": float("nan"), "width": 10, "height": 10},
                {"id": "c", "type": "text", "text": None, "width": 5, "height": 5},
                {"id": "d", "type": "weird"}, "notadict",
                el(id="e", type="rectangle", x=0, y=0, width=50, height=50, angle=0.5)]
        r = rs.render(junk, max_edge=256)
        self.assertTrue(rs.png_size(r["png"]))
        with self.assertRaises(ValueError):
            rs.render([], max_edge=256)

class RasterR1(unittest.TestCase):
    """Review r1 regressions (04_review_WP-3_*_r1)."""

    def test_png_size_needs_a_complete_ihdr(self):
        good = rs.png_bytes(3, 2, bytes([255]) * 6)
        self.assertEqual(rs.png_size(good), (3, 2))
        self.assertIsNone(rs.png_size(good[:24]))                       # truncated IHDR
        bad = bytearray(good); bad[30] ^= 1
        self.assertIsNone(rs.png_size(bytes(bad)))                      # CRC broken
        self.assertIsNone(rs.png_size(b"\x89PNG\r\n\x1a\n" + b"\x00" * 40))

    def test_empty_id_list_draws_nothing(self):
        self.assertEqual(rs.pick(FIX["elements"], ids=[]), ([], []))

    def test_rotated_line_region(self):
        line = el(id="l", type="line", x=0, y=40, points=[[0, 0], [100, 0]], angle=math.pi / 2, width=100)
        self.assertEqual([e["id"] for e in rs.pick([line], region=(49, 39, 2, 2))[0]], ["l"])   # drawn vertically through (50, 40)
        self.assertEqual(rs.pick([line], region=(5, 39, 2, 2))[0], [])

    def test_region_in_a_page_crops_to_the_region(self):
        page = el(id="tbpage-1", type="frame", x=0, y=0, width=4000, height=3000, customData={"tbPage": 1})
        s = el(id="s", type="freedraw", x=100, y=100, points=[[0, 0], [5, 40]], frameId="tbpage-1", strokeWidth=1)
        far = el(id="far", type="freedraw", x=95, y=100, points=[[0, 0], [3000, 2000]], frameId="tbpage-1", strokeWidth=1)
        picked = rs.pick([page, s], region=(90, 90, 50, 50))[0]
        self.assertEqual([e["id"] for e in picked], ["s"])
        self.assertEqual([e["id"] for e in rs.pick([page, s], region=(-1, -1, 5000, 5000))[0]], ["tbpage-1", "s"])
        r = rs.render(rs.pick([page, s, far], region=(90, 90, 50, 50))[0], max_edge=1024, scale=4, crop=(90, 90, 50, 50))
        self.assertGreaterEqual(r["x0"], 90)
        self.assertLessEqual(r["width"] / r["scale"], 50 + 1e-6)           # the picture is the region, not the long stroke's reach
        self.assertEqual(r["scale"], 4)
        with self.assertRaises(ValueError):
            rs.render([s], crop=(900, 900, 5, 5))

    def test_time_budget_and_cancel(self):
        heavy = [el(id="h%d" % i, type="freedraw", x=0, y=i * 3, strokeWidth=2,
                    points=[[k * 2.0, (k % 7) * 3.0] for k in range(2000)]) for i in range(200)]
        t = time.time()
        with self.assertRaises(rs.RasterTimeout):
            rs.render(heavy, max_edge=1568, scale=4, budget_s=0.3)
        self.assertLess(time.time() - t, 1.5)
        with self.assertRaises(rs.RasterTimeout):
            rs.render(heavy, max_edge=1568, cancelled=lambda: True)

    def test_absurd_stroke_width_does_not_blank_the_picture(self):
        a = el(id="a", type="freedraw", x=0, y=0, points=[[0, 0], [100, 0]], strokeWidth=1)
        big = el(id="b", type="rectangle", x=200, y=0, width=50, height=50, strokeWidth=1e9)
        r = rs.render([a, big], max_edge=512)
        self.assertGreater(r["scale"], 0.5)

    def test_scene_tag_matches_js(self):
        """web/tests/jobs.test.mjs computes the same value."""
        self.assertEqual(rs.scene_tag([{"id": "b", "version": 3, "versionNonce": 9}, {"id": "a", "version": 12}, {"id": "c"}, {"id": "한", "version": 2.0}]),
                         "4-2db59f12")


class RasterR2(unittest.TestCase):
    """Review r2 (04_review_WP-3_neon_r2, written by Codex) — each one reproduced first."""

    def test_r2_truncated_png_is_not_complete(self):
        """R1-01: the first 33 bytes of a good PNG (IHDR only, no IDAT/IEND) must not count as a picture."""
        good = rs.png_bytes(3, 2, bytes([255]) * 6)
        self.assertTrue(rs.png_complete(good))
        self.assertFalse(rs.png_complete(good[:33]))
        self.assertFalse(rs.png_complete(good[:-1]))                     # IEND cut
        bad = bytearray(good); bad[40] ^= 1
        self.assertFalse(rs.png_complete(bytes(bad)))                    # IDAT CRC broken

    def test_r2_scene_tag_sees_version_nonce(self):
        """R1-02: same id and version, different versionNonce (two people edited at once) -> different tags."""
        a = [{"id": "x", "version": 5, "versionNonce": 111, "text": "A"}]
        b = [{"id": "x", "version": 5, "versionNonce": 222, "text": "B"}]
        self.assertNotEqual(rs.scene_tag(a), rs.scene_tag(b))

    def test_r2_budget_is_checked_inside_one_stroke(self):
        """new: one 60-point line with a 3 ms budget must time out, not return a PNG after ~15 ms."""
        line = el(id="l", type="line", x=0, y=0, strokeWidth=4, points=[[k * 20.0, (k % 2) * 300.0] for k in range(60)])
        with self.assertRaises(rs.RasterTimeout):
            rs.render([line], max_edge=1568, scale=4, budget_s=0.003)


class RasterR3(unittest.TestCase):
    """Review r3 (04_review_WP-3_neon_r3): the budget is checked by time, not by element / segment counts."""

    def test_r3_budget_inside_text_bars(self):
        """one rotated text with 5000 lines: past the budget it stops soon, it does not draw every bar first."""
        t = el(id="t", type="text", x=0, y=0, width=1500, height=1500, angle=math.pi / 4, text="a\n" * 5000, fontSize=20)
        t0 = time.time()
        with self.assertRaises(rs.RasterTimeout):
            rs.render([t], max_edge=1568, scale=4, budget_s=0.05)
        self.assertLess(time.time() - t0, 0.5)

    def test_r3_budget_with_few_short_heavy_strokes(self):
        """15 thick strokes of 15 segments each (no count-based check ever fires): still stops near the budget."""
        heavy = [el(id="h%d" % i, type="freedraw", x=0, y=i * 2, strokeWidth=64, points=[[k * 4.0, (k % 2) * 60.0] for k in range(16)])
                 for i in range(15)]
        t0 = time.time()
        with self.assertRaises(rs.RasterTimeout):
            rs.render(heavy, max_edge=1568, scale=4, budget_s=0.05)
        self.assertLess(time.time() - t0, 0.5)


def pen(region, sw):
    """The fixture formula region drawn with pen width sw (as p5a drew F1t-F4t at 4 and F1-F4 at 1.5)."""
    return [dict(e, strokeWidth=sw, simulatePressure=True) for e in copy.deepcopy(rs.pick(FIX["elements"], ids=FIX["regions"][region])[0])]


def stroke_px(rows):
    """Median over ink pixels of the shorter of its horizontal and vertical ink runs (>= the true width on curves)."""
    h, w = len(rows), len(rows[0])
    ink = [[v < 128 for v in r] for r in rows]
    hr = [[0] * w for _ in range(h)]
    for y in range(h):
        x = 0
        while x < w:
            if ink[y][x]:
                x1 = x
                while x1 < w and ink[y][x1]:
                    x1 += 1
                for k in range(x, x1):
                    hr[y][k] = x1 - x
                x = x1
            else:
                x += 1
    runs = []
    for x in range(w):
        y = 0
        while y < h:
            if ink[y][x]:
                y1 = y
                while y1 < h and ink[y1][x]:
                    y1 += 1
                runs += [min(hr[k][x], y1 - y) for k in range(y, y1)]
                y = y1
            else:
                y += 1
    runs.sort()
    return runs[len(runs) // 2] if runs else 0


def _line(pts, d=1.4):
    out = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / d))
        seg = [[a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n] for k in range(n + 1)]
        out += seg if not out else seg[1:]
    return out


def _circle(cx, cy, r, d=1.4):
    n = max(8, int(2 * math.pi * r / d))
    return [[cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)] for k in range(n + 1)]


HANGUL = [  # 한 글 수 식, each syllable 40 x 40, written jamo by jamo (review r1, fable b2)
    [_line([(8, 4), (20, 4)]), _line([(2, 10), (26, 10)]), _circle(14, 20, 6), _line([(32, 0), (32, 30)]), _line([(32, 14), (40, 14)]),
     _line([(6, 30), (6, 40), (34, 40)])],
    [_line([(6, 2), (30, 2), (28, 12)]), _line([(0, 18), (40, 18)]), _line([(6, 24), (30, 24), (30, 30), (6, 30), (6, 38), (32, 38)])],
    [_line([(20, 2), (6, 16)]), _line([(20, 4), (34, 16)]), _line([(0, 22), (40, 22)]), _line([(20, 22), (20, 40)])],
    [_line([(14, 2), (4, 16)]), _line([(14, 4), (24, 16)]), _line([(34, 0), (34, 22)]), _line([(6, 26), (32, 26), (30, 40)])]]


def hangul(sw=1.5, x=0, y=0, scale=1.0, **kw):
    """'한글수식' as pen strokes, syllables 40 x scale tall."""
    out = []
    for k, syl in enumerate(HANGUL):
        for pts in syl:
            out.append(el(id="h%d" % len(out), type="freedraw", x=x + 60 * k * scale, y=y, strokeWidth=sw, simulatePressure=True,
                          points=[[a * scale, b * scale] for a, b in pts], **kw))
    return out


def cursive(sw=1.5):
    """Joined writing 25 tall: one long stroke per word plus short t-bars (review r1, opus r2)."""
    s = [el(id="w%d" % i, type="freedraw", x=x, y=0, strokeWidth=sw, points=[[k * 8, (k % 2) * 25] for k in range(n)])
         for i, (x, n) in enumerate(((0, 25), (220, 22), (420, 22)))]
    return s + [el(id="t%d" % j, type="freedraw", x=x, y=8, strokeWidth=sw, points=[[0, 0], [9, 0]]) for j, x in enumerate((30, 60, 240, 440))]


def korean(scale=1.0):
    """'한국어' 30 x scale tall with small gaps between the jamo, as people leave them (review r1, opus r2)."""
    def circ(d):
        return [[d / 2 + d / 2 * math.cos(2 * math.pi * k / 12), d / 2 + d / 2 * math.sin(2 * math.pi * k / 12)] for k in range(13)]
    parts = [(4, 0, [[0, 0], [6, 0]]), (0, 4, [[0, 0], [14, 0]]), (2, 7, circ(9)), (19, 0, [[0, 0], [0, 20]]), (19, 9, [[0, 0], [5, 0]]),
             (3, 21, [[0, 0], [0, 8], [16, 8]]), (32, 0, [[0, 0], [20, 0], [20, 8]]), (30, 12, [[0, 0], [26, 0]]), (43, 12, [[0, 0], [0, 6]]),
             (34, 20, [[0, 0], [18, 0], [18, 9]]), (62, 6, circ(11)), (76, 11, [[0, 0], [5, 0]]), (82, 0, [[0, 0], [0, 28]])]
    return [el(id="k%d" % i, type="freedraw", x=x * scale, y=y * scale, strokeWidth=1.5, points=[[a * scale, b * scale] for a, b in p])
            for i, (x, y, p) in enumerate(parts)]


def graph(sw=1.5):
    """The fixture's hand-drawn graph, pen strokes only: 5 circles (64 x 60) with a letter (about 30 tall) in each and 6 edges.
    -> (strokes, board boxes (x0, y0, x1, y1) of the 5 letters)."""
    els = [dict(copy.deepcopy(e), strokeWidth=sw, simulatePressure=True) for e in rs.pick(FIX["elements"], ids=FIX["regions"]["graph"])[0]
           if e["type"] == "freedraw"]
    circles = [rs._point_box(e) for e in els if 55 <= e["width"] <= 70 and 55 <= e["height"] <= 70]
    letters = []
    for c in circles:
        inner = [rs._point_box(e) for e in els if max(e["width"], e["height"]) < 40 and c[0] < e["x"] < c[2] and c[1] < e["y"] < c[3]]
        letters.append((min(b[0] for b in inner), min(b[1] for b in inner), max(b[2] for b in inner), max(b[3] for b in inner)))
    return els, letters


def boxes(sw=1.5, w=170, h=80, gap=90, n=3):
    """n hand-drawn boxes with arrows between them and a Hangul label 24 tall in each (review r2, fable b1: n = 3).
    -> (strokes, board boxes of the labels' syllables)."""
    els, syl, cnt = [], [], [0]

    def fd(pts):
        cnt[0] += 1
        return el(id="bx%d" % cnt[0], type="freedraw", x=pts[0][0], y=pts[0][1], strokeWidth=sw, simulatePressure=True,
                  points=[[p[0] - pts[0][0], p[1] - pts[0][1]] for p in pts])
    for k in range(n):
        x = k * (w + gap)
        els.append(fd(_line([(x, 0), (x + w, 0), (x + w, h), (x, h), (x, 0)])))
        for j, s in enumerate(HANGUL[:2]):   # two syllables, 40 x 0.6 = 24 tall
            els += [fd([(x + 30 + 36 * j + a * 0.6, 28 + b * 0.6) for a, b in pts]) for pts in s]
            syl.append((x + 30 + 36 * j, 28, x + 30 + 36 * j + 24, 28 + 24))
        if k < n - 1:
            els.append(fd(_line([(x + w + 5, h / 2), (x + w + gap - 5, h / 2)])))
            els.append(fd(_line([(x + w + gap - 17, h / 2 - 8), (x + w + gap - 5, h / 2), (x + w + gap - 17, h / 2 + 8)])))
    return els, syl


def node(d=120, label_scale=0.7):
    """One hand-drawn circle (diameter d) around a '한국어' label 30 x label_scale tall (review r2, opus r2_lh)."""
    c = el(id="c", type="freedraw", x=0, y=0, strokeWidth=1.5, points=[[d / 2 + d / 2 * math.cos(k / 4), d / 2 + d / 2 * math.sin(k / 4)] for k in range(26)])
    return [c] + [dict(e, id="n" + e["id"], x=e["x"] + d / 4, y=e["y"] + d * 0.375) for e in korean(label_scale)]


def _fd(i, pts, sw=1.5):
    return el(id=i, type="freedraw", x=pts[0][0], y=pts[0][1], strokeWidth=sw, simulatePressure=True,
              points=[[p[0] - pts[0][0], p[1] - pts[0][1]] for p in pts])


def k4(sw=1.5, letter="digits"):
    """Review r3 (opus r3_graphs): 4 circles (d 70) with one label 30 tall each and all 6 edges, rim to rim — more edges than letter
    strokes. letter: "digits" (1-4, one stroke each) or "A" (two strokes). -> (strokes, board boxes of the labels)."""
    C = [(0, 0), (300, 0), (0, 300), (300, 300)]
    digits = [[[(0, 6), (8, 0), (8, 30)]], [[(0, 4), (8, 0), (16, 8), (0, 30), (16, 30)]], [[(0, 0), (16, 6), (4, 14), (16, 22), (0, 30)]],
              [[(12, 30), (12, 0), (0, 20), (16, 20)]]]
    a = [[(0, 30), (8, 0), (16, 30)], [(3, 15), (13, 17)]]
    els, boxes = [], []
    for k, (x, y) in enumerate(C):
        els.append(_fd("c%d" % k, [(x + 35 * math.cos(2 * math.pi * j / 24), y + 35 * math.sin(2 * math.pi * j / 24)) for j in range(25)], sw))
        for j, pts in enumerate(digits[k] if letter == "digits" else a):
            els.append(_fd("L%d%d" % (k, j), [(x - 8 + px, y - 15 + py) for px, py in pts], sw))
        boxes.append((x - 8, y - 15, x + 8, y + 15))
    for i in range(4):
        for j in range(i + 1, 4):
            (x0, y0), (x1, y1) = C[i], C[j]
            d = math.hypot(x1 - x0, y1 - y0)
            ux, uy = (x1 - x0) / d, (y1 - y0) / d
            els.append(_fd("e%d%d" % (i, j), _line([(x0 + 36 * ux, y0 + 36 * uy), (x1 - 36 * ux, y1 - 36 * uy)]), sw))
    return els, boxes


def brace_system(sw=1.5, h=40):
    """Review r3 (fable a6): a system of equations { x + x = o / x - x = o with letters h tall and a brace 2.4 h tall (a tall narrow
    stroke touching the letters). -> (strokes, board boxes of the x / o letters)."""
    n = [0]

    def fd(pts):
        n[0] += 1
        return _fd("s%d" % n[0], pts, sw)

    def x_(x, y):
        return [fd(_line([(x, y), (x + 0.6 * h, y + h)])), fd(_line([(x + 0.6 * h, y), (x, y + h)]))]

    def o_(x, y):
        w = 0.7 * h
        return [fd([(x + w / 2 + w / 2 * math.cos(k / 6), y + h / 2 + h / 2 * math.sin(k / 6)) for k in range(40)])]

    def bar(x, y, w):
        return [fd(_line([(x, y), (x + w, y + 1)]))]
    b = 2.4 * h
    w = 0.1 * b
    els = [fd(_line([(w, 0), (w / 2, 0.05 * b), (w / 2, 0.45 * b), (0, 0.5 * b), (w / 2, 0.55 * b), (w / 2, 0.95 * b), (w, b)]))]
    boxes = []
    for r in range(2):
        y = r * 1.4 * h
        els += x_(20, y) + bar(55, y + h / 2, 0.6 * h)   # + in the first row, - in the second
        if r == 0:
            els.append(fd(_line([(55 + 0.3 * h, y + 0.2 * h), (56 + 0.3 * h, y + 0.8 * h)])))
        els += x_(90, y) + bar(125, y + 0.38 * h, 0.5 * h) + bar(125, y + 0.62 * h, 0.5 * h) + o_(155, y)
        boxes += [(20, y, 20 + 0.6 * h, y + h), (90, y, 90 + 0.6 * h, y + h), (155, y, 155 + 0.7 * h, y + h)]
    return els, boxes


def head_scale(els):
    """The scale HEAD's default snapshot used for these strokes (56 / char_height, 0.25-4)."""
    ch = rs.char_height(els)
    return min(4.0, max(0.25, 56 / ch)) if ch else None


def ink_height(out, box, rows=None):
    """Ink height in px of the letter whose board box (from its points) is box = (x0, y0, x1, y1), measured on the picture: the first
    and last rows with ink in the letter's columns, within the box and a margin of 0.2 x its height (the pen width; a circle or box
    drawn around the letter stays outside)."""
    rows = rows if rows is not None else decode(out["png"])[2]
    s, m = out["scale"], 0.2 * (box[3] - box[1])
    px0, px1 = max(0, int((box[0] - out["x0"]) * s)), int((box[2] - out["x0"]) * s) + 1
    py0, py1 = max(0, int((box[1] - m - out["y0"]) * s)), min(len(rows), int((box[3] + m - out["y0"]) * s) + 1)
    inked = [y for y in range(py0, py1) if any(v < 128 for v in rows[y][px0:px1])]
    return inked[-1] - inked[0] + 1 if inked else 0


class ThinPen(unittest.TestCase):
    """09 plan WP-9 (r1 decision R3): the letter height of handwriting from its points, strokes of one letter counted together,
    and the thin render (pen at most PEN_THIN x letter height; highlighters stay light)."""

    def test_letter_height_of_multi_stroke_letters(self):
        for scale in (1.0, 0.75, 1.25):
            lh = rs.pen_letter_height(hangul(scale=scale))
            self.assertTrue(30 * scale <= lh <= 50 * scale, (scale, lh))
        self.assertTrue(20 <= rs.pen_letter_height(cursive()) <= 31)
        for scale in (1.0, 1.5):   # jamo that do not touch still count as one syllable
            self.assertTrue(22 * scale <= rs.pen_letter_height(korean(scale)) <= 38 * scale, scale)
        for r in ("F2", "F2t"):   # a fraction (bar between two rows) is no taller than its tallest glyph
            f = rs.pick(FIX["elements"], ids=FIX["regions"][r])[0]
            tallest = max(b[3] - b[1] for b in (rs._point_box(e) for e in f) if b[3] - b[1] > 0.1 * (b[2] - b[0]))
            self.assertLessEqual(rs.pen_letter_height(f), tallest, r)
        for r in ("F1", "F2", "F3", "F4"):   # the 07 formulas: not far from the stroke-box median used for the scale before
            f = rs.pick(FIX["elements"], ids=FIX["regions"][r])[0]
            self.assertTrue(0.6 * rs.char_height(f) <= rs.pen_letter_height(f) <= 1.6 * rs.char_height(f), r)

    def test_letter_height_beside_hand_drawn_shapes(self):
        """Review r2 (S1): circles, boxes and edges drawn with the pen are not part of the letters they hold or touch — the letter
        height is 0.7-1.4 x the letters' own height (it was the shapes' height: graph 218, a node 120)."""
        for sw in (1.5, 4):
            els, letters = graph(sw)
            true = sorted(b[3] - b[1] for b in letters)[2]
            lh = rs.pen_letter_height(els)
            self.assertTrue(0.7 * true <= lh <= 1.4 * true, (sw, lh, true))
            els, syl = boxes(sw)
            lh = rs.pen_letter_height(els)
            self.assertTrue(0.7 * 24 <= lh <= 1.4 * 24, (sw, lh))
        lab = node()[1:]
        lh = rs.pen_letter_height(node())
        self.assertTrue(0.7 * rs.pen_letter_height(lab) <= lh <= 1.4 * rs.pen_letter_height(lab), lh)
        self.assertEqual(rs.pen_letter_height(boxes(1.5)[0][:1]), 80)   # a box alone: its own height

    def test_letter_height_of_many_strokes_is_quick_and_the_same_each_time(self):
        """Review r2 (S4): it was the square of the stroke count (18400 strokes 7.9 s). Many strokes: measured on an even sample,
        0.3 s at most for 18000 strokes (3.9), the same value for the same input."""
        base = [e for e in FIX["elements"] if e["type"] == "freedraw"]
        els = [dict(base[i % len(base)], id="s%d" % i, x=base[i % len(base)]["x"] + (i // len(base)) * 900) for i in range(18000)]
        t0 = time.time()
        lh = rs.pen_letter_height(els)
        self.assertLess(time.time() - t0, 0.3)
        self.assertEqual(lh, rs.pen_letter_height(els))
        one = rs.pen_letter_height(base)
        self.assertTrue(0.8 * one <= lh <= 1.25 * one, (lh, one))   # the sample measures what the whole set holds

    def test_letter_height_sample_is_fixed(self):
        """Review r3 (T3): strokes of mixed heights give one fixed value from the fixed-seed sample of LH_SAMPLE strokes — not the value of
        all of them, not another sample (a seedless or unsampled version measures something else)."""
        r = random.Random(7)
        els = [el(id="m%d" % i, type="freedraw", x=100 * (i % 50), y=200 * (i // 50), points=[[0, 0], [2, round(r.uniform(10, 60), 1)]])
               for i in range(2000)]
        self.assertEqual(rs.pen_letter_height(els), 43.0)
        self.assertLessEqual(rs.LH_SAMPLE, 500)

    def test_letter_height_is_the_two_thirds_quantile(self):
        """One step leaves stacked jamo (글: ㄱ over ㅡ over ㄹ) short, so the height is the 2/3 quantile of the strokes' groups, not the
        median (review r2: boxes labelled '한글' measured 15.6 for 24) nor the tallest."""
        apart = [el(id="q%d" % k, type="freedraw", x=100 * k, y=0, points=[[0, 0], [2, h]]) for k, h in enumerate((10, 20, 30, 40, 50, 60))]
        self.assertEqual(rs.pen_letter_height(apart), 50)
        self.assertEqual(rs.pen_letter_height(list(reversed(apart))), 50)

    def test_letter_height_ignores_the_stroke_width(self):
        for sw in (1, 4, 8, 16):
            self.assertEqual(rs.pen_letter_height(hangul(sw=sw)), rs.pen_letter_height(hangul(sw=1.5)))

    def test_one_or_two_strokes(self):
        self.assertEqual(rs.pen_letter_height([el(id="a", type="freedraw", strokeWidth=4, points=[[0, 0], [10, 30]])]), 30)
        two = [el(id="a", type="freedraw", points=[[0, 0], [0, 30]]), el(id="b", type="freedraw", x=3, y=10, points=[[0, 0], [12, 0]])]
        self.assertEqual(rs.pen_letter_height(two), 30)
        self.assertIsNone(rs.pen_letter_height([el(id="f", type="freedraw", points=[[0, 0], [300, 1]])]))   # a flat line: no letters
        self.assertIsNone(rs.pen_letter_height([]))
        self.assertIsNone(rs.pen_letter_height([el(id="d", type="freedraw", points=[[0, 0], [1, 3], [2, 0]])]))   # 4 or less: no letters

    def test_thin_render_caps_the_pen(self):
        """pen_max (board units, radius) caps freedraw only; without it the picture is the same as before."""
        f = pen("F2t", 4)
        ch = rs.char_height(f)
        plain = rs.render(f, max_edge=1568, scale=56 / ch)
        thin = rs.render(f, max_edge=1568, scale=56 / ch, pen_max=rs.PEN_THIN * rs.pen_letter_height(f))
        self.assertEqual(plain["png"], rs.render(f, max_edge=1568, scale=56 / ch, pen_max=None)["png"])
        lh_px = rs.pen_letter_height(f) * thin["scale"]
        self.assertLessEqual(stroke_px(decode(thin["png"])[2]) / lh_px, 0.35)
        f8 = pen("F2t", 8)   # a pen this wide is capped: thinner than the plain raster
        lh8 = rs.pen_letter_height(f8)
        self.assertLess(stroke_px(decode(rs.render(f8, scale=56 / lh8, pen_max=rs.PEN_THIN * lh8)["png"])[2]),
                        stroke_px(decode(rs.render(f8, scale=56 / lh8)["png"])[2]) * 0.8)
        for sw in (4, 8):   # the cap is PEN_THIN: stroke about 0.16 x letter (0.25 would read heavy)
            h = hangul(sw=sw)
            lh = rs.pen_letter_height(h)
            px = stroke_px(decode(rs.render(h, scale=56 / lh, pen_max=rs.PEN_THIN * lh)["png"])[2]) / 56
            self.assertTrue(0.08 <= px <= 0.2, (sw, px))
        box = [el(id="b", type="rectangle", x=0, y=0, width=50, height=50, strokeWidth=4)]
        self.assertEqual(rs.render(box, pen_max=0.1)["png"], rs.render(box)["png"])   # shapes keep their width

    def test_thin_render_keeps_a_highlighter_light(self):
        """A see-through stroke (highlighter, opacity 50) across the letters must not turn into a dark thin line (a strike-through)."""
        f = hangul()
        hl = el(id="hl", type="freedraw", x=0, y=20, strokeWidth=10, opacity=50, points=[[0, 0], [220, 0]])
        out = rs.render(f + [hl], scale=2, pen_max=rs.PEN_THIN * rs.pen_letter_height(f))
        rows = decode(out["png"])[2]
        y = int((20 - out["y0"]) * out["scale"])
        x = int((50 - out["x0"]) * out["scale"])   # between syllables 1 and 2: only the highlighter
        self.assertGreater(rows[y][x], 150)
        self.assertLess(rows[y][x], 250)
        band = [k for k in range(len(rows)) if rows[k][x] < 250]   # it keeps its width (pen 10: about 30 board units), only lighter
        self.assertGreaterEqual(len(band), 20 * out["scale"], len(band))
        self.assertEqual(rs.render([hl], scale=2)["png"], rs.render([dict(hl, opacity=100)], scale=2)["png"])   # no pen_max: as before


if __name__ == "__main__":
    unittest.main()
