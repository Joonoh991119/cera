// node --test tests/shapes.test.mjs -- 'hold for a shape': closed hand loops -> rectangle · diamond · ellipse, everything else unchanged
// Fixtures are synthetic strokes from tests/fixtures/strokes/gen.mjs (seeded; see the limits written there).
import "./_lang-ko.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recognizeShape, closeLoop, cornerGap, typeForGap, directionSpread, sideRuns, leansLikeParallelogram, writingNearby, shapeForStroke, shapeSpec, snapScene, keepScene, SHAPE_MIN_PX } from "../src/features/ink/shapes.js";
import { pointsAlong } from "../src/features/ink/along.js";
import { families } from "./fixtures/strokes/families.mjs";

const load = (f) => JSON.parse(readFileSync(new URL(`./fixtures/strokes/${f}.json`, import.meta.url))).strokes;
const share = (xs, ok) => xs.filter(ok).length / xs.length;
const pct = (r) => `${(r * 100).toFixed(1)}%`;
/** What the board does with a fixture stroke: shape type, or null (left as drawn) */
const outcome = (x) => {
  const r = recognizeShape(x.points, { zoom: x.zoom });
  if (!r || writingNearby({ x: x.x + r.x, y: x.y + r.y, w: r.width, h: r.height }, x.others || [], 0)) return null;
  return r.type;
};
/** Polyline through corners, n points per segment */
const poly = (V, n = 20) => { const o = []; for (let i = 1; i < V.length; i++) for (let k = 0; k < n; k++) o.push([V[i - 1][0] + (V[i][0] - V[i - 1][0]) * k / n, V[i - 1][1] + (V[i][1] - V[i - 1][1]) * k / n]); o.push(V[V.length - 1]); return o; };
const ring = (r, n, cx = r, cy = r) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / (n - 1) * 2 * Math.PI), cy + r * Math.sin(i / (n - 1) * 2 * Math.PI)]);

for (const type of ["rectangle", "diamond", "ellipse"]) {
  test(`${type}: 40 px 부터, zoom 0.5–2, 흔들림 · 겹침 · 틈(정확히 15% 포함) 에서 맞힘 ≥ 90%`, () => {
    const s = load(type);
    assert.ok(s.length >= 60);
    const groups = [
      ...["wobble", "overlap", "gap"].map((c) => [c, s.filter((x) => x.cond === c)]),
      ...[0.5, 1, 1.5, 2].map((z) => [`zoom ${z}`, s.filter((x) => x.zoom === z)]),
      ["diagram context", s.filter((x) => x.others.length)],
      ["exactly 15%", s.filter((x) => x.edge)],
    ];
    for (const [name, g] of groups) {
      assert.ok(g.length >= 10, name);
      const r = share(g, (x) => outcome(x) === type);
      assert.ok(r >= 0.9, `${type}/${name}: ${pct(r)}`);
    }
    assert.ok(Math.min(...s.map((x) => x.short)) < 45);   // the set really starts near 40 px (shorter side)
  });
}

test("열린 곡선 · 밑줄 · S · 지그재그 · U · 체크 · 화살표는 도형이 되지 않는다(≤ 5%)", () => {
  const s = load("open");
  assert.ok(s.length >= 60);
  assert.ok(share(s, (x) => recognizeShape(x.points)) <= 0.05);
});

test("한글 ㅇ ㅁ ㅂ ㅎ — 글자 40–160 px, zoom 0.5–2, 글 속에서 도형 오변환 ≤ 5%", () => {
  const s = load("hangul"), ctx = s.filter((x) => x.ctx);
  for (const j of ["ieung", "mieum", "bieup", "hieut"]) {
    const g = ctx.filter((x) => x.letter === j);
    assert.ok(g.length >= 40, j);
    const r = share(g, (x) => outcome(x));
    assert.ok(r <= 0.05, `${j}: ${pct(r)}`);
  }
  for (const z of [0.5, 1, 1.5, 2]) assert.ok(share(ctx.filter((x) => x.zoom === z), (x) => outcome(x)) <= 0.05, `zoom ${z}`);
  for (const [a, b] of [[40, 60], [60, 100], [100, 161]]) assert.ok(share(ctx.filter((x) => x.size >= a && x.size < b), (x) => outcome(x)) <= 0.05, `${a}-${b}px`);
  // Without context (the first stroke on a line) a big ㅇ / one-stroke ㅁ is a circle / box: shape alone cannot tell. Reported, and capped against regressions
  const iso = s.filter((x) => !x.ctx), shapeOnly = share(s, (x) => recognizeShape(x.points, { zoom: x.zoom }));
  console.log(`# hangul in words ${pct(share(ctx, (x) => outcome(x)))} (n=${ctx.length}), first on a line ${pct(share(iso, (x) => outcome(x)))} (n=${iso.length}), shape test alone ${pct(shapeOnly)}`);
  assert.ok(share(iso, (x) => outcome(x)) <= 0.5);
});

test("귀퉁이 틈 — 상자는 귀퉁이를 지나고(0), 타원은 비켜 가며(≈0.29), 마름모는 가장 멀다(0.5)", () => {
  const bx = (L) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of L) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
  const gapOf = (V) => { const L = pointsAlong(V, 64, { closed: true }); return cornerGap(L, bx(L)); };
  const ell = (w, h) => Array.from({ length: 200 }, (_, i) => [w / 2 * Math.cos(i / 200 * 2 * Math.PI), h / 2 * Math.sin(i / 200 * 2 * Math.PI)]);
  assert.ok(gapOf([[0, 0], [300, 0], [300, 100], [0, 100]]) < 0.02);                          // a wide box
  assert.ok(Math.abs(gapOf(ell(300, 100)) - (1 - Math.SQRT1_2)) < 0.02);                    // any aspect: measured in the box's own units
  assert.ok(Math.abs(gapOf([[50, 0], [100, 80], [50, 160], [0, 80]]) - 0.5) < 0.02);
  const rot = (V, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return V.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
  assert.ok(gapOf(rot([[0, 0], [100, 0], [100, 100], [0, 100]], 7)) < 0.15);                // a box drawn 7° off is still a box
  // one corner cut off by the closing chord (the stroke stopped short of its start corner) does not turn a box into an ellipse
  assert.ok(gapOf([[0, 30], [0, 100], [100, 100], [100, 0], [30, 0]]) < 0.05);
});

test("귀퉁이 틈의 띠 — 띠 사이는 답 없음", () => {
  assert.equal(typeForGap(0.05), "rectangle"); assert.equal(typeForGap(0.19), "rectangle");
  assert.equal(typeForGap(0.2), null);                                   // between box and ellipse
  assert.equal(typeForGap(0.22), "ellipse"); assert.equal(typeForGap(0.29), "ellipse"); assert.equal(typeForGap(0.35), "ellipse");
  assert.equal(typeForGap(0.37), null);                                  // between ellipse and diamond
  assert.equal(typeForGap(0.39), "diamond"); assert.equal(typeForGap(0.5), "diamond");
});

const bxOf = (L) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of L) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
const rotate = (V, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return V.map(([x, y]) => [x * c - y * s, x * s + y * c]); };

test("방향이 고르게 퍼지는가 — 원은 모든 방향을 고루, 상자 · 마름모(기울어도) · 오각 · 육각은 몇 방향에 몰린다", () => {
  const spread = (V) => directionSpread(V, bxOf(V));
  const drawn = (V) => poly([...V, V[0]]);   // a polygon as a pen draws it: points all along its sides
  const ell = (w, h, n = 200) => Array.from({ length: n }, (_, i) => [w / 2 * Math.cos(i / n * 2 * Math.PI), h / 2 * Math.sin(i / n * 2 * Math.PI)]);
  const ngon = (n, a0 = 0) => Array.from({ length: n }, (_, i) => [80 * Math.cos(a0 + i * 2 * Math.PI / n), 80 * Math.sin(a0 + i * 2 * Math.PI / n)]);
  assert.ok(spread(ell(100, 100)) < 0.1); assert.ok(spread(ell(400, 80)) < 0.1);   // any upright ellipse is a circle in its own units
  for (const deg of [0, 15, 20, 30]) assert.ok(spread(drawn(rotate([[0, 0], [120, 0], [120, 120], [0, 120]], deg))) > 0.8, `box ${deg}°`);
  assert.ok(spread(drawn(rotate([[60, 0], [120, 90], [60, 180], [0, 90]], 25))) > 0.8);
  for (const V of [ngon(5, -Math.PI / 2), ngon(6), ngon(6, Math.PI / 6)]) assert.ok(spread(drawn(V)) > 0.7);
  // A quick ellipse that arrives as 9 points, bunched where the hand slowed down: the hand moved along a curve between them, not along chords
  const quick = Array.from({ length: 9 }, (_, i) => { const u = i / 8, a = 2 * Math.PI * (u + 0.9 * Math.sin(2 * Math.PI * u) / (2 * Math.PI)); return [120 * Math.cos(a), 60 * Math.sin(a)]; });
  assert.ok(spread(quick) < 0.45, spread(quick).toFixed(2));
  assert.ok(spread(ell(240, 120, 9)) < 0.2);
  // near the limit: a circle whose radius ripples ±3% six times is still an ellipse; a hexagon with half-rounded corners is not
  const ripple = Array.from({ length: 300 }, (_, i) => { const t = i / 299 * 2 * Math.PI, r = 100 * (1 + 0.03 * Math.cos(6 * t)); return [r * Math.cos(t), r * Math.sin(t)]; });
  const roundHex = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; for (let j = -10; j <= 10; j++) { const t = a + j / 10 * Math.PI / 6; roundHex.push([50 * Math.cos(a) + 50 * Math.cos(t), 50 * Math.sin(a) + 50 * Math.sin(t)]); } }
  roundHex.push(roundHex[0]);
  assert.equal(recognizeShape(ripple)?.type, "ellipse");
  assert.equal(recognizeShape(roundHex), null);
  assert.equal(recognizeShape(roundHex.map(([x, y]) => [x * 0.5 + 0.5 * 100 * Math.cos(Math.atan2(y, x)), y * 0.5 + 0.5 * 100 * Math.sin(Math.atan2(y, x))]))?.type, "ellipse");   // halfway to a circle
});

test("평행사변형 — 마주 보는 두 변만 기울면 상자가 아니다(기운 상자 · 둥근 상자 · 한 변만 비뚠 상자는 상자)", () => {
  const sl = (V) => { const L = pointsAlong(V, 128, { closed: true }); return leansLikeParallelogram(sideRuns(L, bxOf(L))); };
  assert.ok(sl([[30, 0], [230, 0], [200, 100], [0, 100]]));                       // top and bottom flat, both sides lean the same way
  assert.ok(sl([[0, 30], [100, 0], [100, 170], [0, 200]]));                       // the same, standing up
  assert.ok(sl([[80, 0], [230, 0], [150, 100], [0, 100]]));                      // a steep lean: the flat sides cover only about 2/3 of the bounds
  assert.ok(!sl([[0, 0], [200, 0], [200, 100], [0, 100]]));
  for (const deg of [3, 8, 10]) assert.ok(!sl(rotate([[0, 0], [200, 0], [200, 80], [0, 80]], deg)), `box ${deg}°`);
  assert.ok(!sl([[0, 0], [70, 0], [60, 50], [0, 50]]));                          // a sloppy small box: one side leans, the other stands
  // the decision on the four runs [top, bottom, left, right]: a flat pair ≥ 0.5 each, the other pair ≤ 0.3 each
  assert.ok(leansLikeParallelogram([0.5, 0.6, 0.3, 0.1])); assert.ok(leansLikeParallelogram([0.1, 0.3, 0.5, 0.9]));
  assert.ok(!leansLikeParallelogram([0.49, 0.9, 0.1, 0.1])); assert.ok(!leansLikeParallelogram([0.9, 0.9, 0.31, 0.1]));
  assert.ok(!leansLikeParallelogram([0.35, 0.35, 0.3, 0.3]));                    // a box ~10° off: every side about alike
  const runs = sideRuns(pointsAlong(poly([[20, 0], [220, 0], [200, 100], [0, 100], [20, 0]]), 1024, { closed: true }), { x0: 0, y0: 0, x1: 220, y1: 100, w: 220, h: 100 });
  assert.ok(Math.abs(runs[0] - 200 / 220) < 0.02 && Math.abs(runs[1] - 200 / 220) < 0.02, String(runs));
  assert.ok(Math.abs(runs[2] - 0.25) < 0.03, String(runs));                       // the left side leans 1 in 5: only its last 25 px are within 5 px of the edge
});

// Wrong shapes that the earlier recognizer (by corner count, 2026-12-02) produced on the same seeded set: the current one may not do worse
// in any family. Families not listed: 0. (Run _workspace/.../bench.mjs for the full table against older versions.)
const WRONG_BEFORE = { "box tilted 25°": 1, "box tilted 30°": 5, "box tilted 35°": 11, "diamond tilted 35°": 7, "box tilted 40°": 19, "diamond tilted 40°": 18,
  "hexagon flat top": 14, "hexagon pointy top": 13, "octagon": 40, "parallelogram": 6 };

test("기운 상자 · 마름모, 오각 · 육각 · 팔각형, 긴 꼴 — 틀린 도형이 예전보다 늘지 않고, 긴 상자 · 타원은 그대로 알아본다", () => {
  for (const f of families()) {
    const got = f.strokes.map((s) => recognizeShape(s)?.type || null);
    const wrong = got.filter((t) => t && t !== f.expect).length;
    assert.ok(wrong <= (WRONG_BEFORE[f.name] || 0), `${f.name}: ${wrong} wrong (before ${WRONG_BEFORE[f.name] || 0})`);
    // boxes and diamonds drawn 15–30° off, pentagons, hexagons: never an ellipse (they head only a few ways)
    if (/^(box|diamond) tilted (15|20|25|30)°$|^pentagon$|^hexagon/.test(f.name)) assert.equal(got.filter((t) => t === "ellipse").length, 0, `${f.name} as ellipse`);
    if (/^(box|ellipse) \d:1$|^ellipse 2:1 tilted 15°$|tilted 5°$|^wobbly circle$/.test(f.name)) assert.ok(got.filter((t) => t === f.expect).length >= 0.9 * got.length, `${f.name} recognized`);
  }
});

// Strokes the earlier recognizer (2026-12-02) took as the meant shape, out of 40, in families near the edges of the checks: slightly tilted boxes,
// small boxes, quick loops that arrive as a few points, a loop whose end the board pulled onto its start. The current one may miss at most 1 more (3%).
const RIGHT_BEFORE = { "box tilted 8°": 39, "box tilted 9°": 22, "box tilted 10°": 10, "small box 45-60 px": 40, "ellipse 9-12 points, uneven 0.5": 36,
  "ellipse 9-12 points, uneven 0.9": 24, "ellipse 13-22 points, uneven 0.9": 39, "ellipse end pulled to start": 40 };

test("살짝 기운 상자 · 작은 상자 · 점이 몇 개뿐인 빠른 타원 · 끝이 시작점으로 당겨진 타원 — 예전만큼 알아본다", () => {
  const fam = families().filter((f) => f.name in RIGHT_BEFORE);
  assert.equal(fam.length, Object.keys(RIGHT_BEFORE).length);
  for (const f of fam) {
    const right = f.strokes.filter((s) => recognizeShape(s)?.type === f.expect).length;
    assert.ok(right >= RIGHT_BEFORE[f.name] - 1, `${f.name}: ${right}/40 (before ${RIGHT_BEFORE[f.name]})`);
  }
});

test("크기 문턱은 계획대로 화면 대각선 60 px(확대 반영)", () => {
  const box = (s) => poly([[0, 0], [s, 0], [s, s], [0, s], [0, 0]], 21);
  assert.equal(recognizeShape(box(64))?.type, "rectangle");   // 64×64 (diagonal 90) — the reviewer's repro
  assert.equal(recognizeShape(box(40)), null);                 // diagonal 57 < 60
  assert.equal(recognizeShape(box(40), { zoom: 2 })?.type, "rectangle");
  assert.equal(recognizeShape(box(64), { zoom: 0.5 }), null);
  assert.equal(SHAPE_MIN_PX, 60);
});

test("열린 획의 꼬리는 자르지 않는다 — 사각형을 닫고 200 px 더 그으면 그대로", () => {
  const tail = poly([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0], [-200, 0]]);
  assert.equal(recognizeShape(tail), null);
  assert.equal(closeLoop(tail), null);
  const arc = (sweep) => Array.from({ length: 100 }, (_, i) => [100 * Math.cos(i / 99 * sweep), 100 * Math.sin(i / 99 * sweep)]);
  assert.ok(closeLoop(arc(2.25 * Math.PI)).length < 100);   // a 12% overshoot is still trimmed
  assert.equal(closeLoop(arc(1.4 * Math.PI)), null);
});

test("세 변만 그린 U 는 열린 채로 — 닫는 가상 선분을 변으로 치지 않는다", () => {
  for (const [w, h] of [[80, 200], [60, 200], [200, 80]]) assert.equal(recognizeShape(poly([[0, 0], [0, h], [w, h], [w, 0]])), null, `${w}x${h}`);
});

test("빠른 터치처럼 점이 드문 획도 인식(꼭짓점 + 시작점 6점)", () => {
  assert.equal(recognizeShape([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0], [0, 0]])?.type, "rectangle");
  assert.equal(recognizeShape([[0, 0], [100, 0], [100, 100], [0, 100], [0, 2]])?.type, "rectangle");
});

test("한 획 판정 < 5 ms — 100,000 점 원(긴 획은 줄여서 본다)", () => {
  const big = ring(100, 100000);
  for (let i = 0; i < 12; i++) recognizeShape(big);
  const ts = [];
  for (let i = 0; i < 31; i++) { const t0 = performance.now(); recognizeShape(big); ts.push(performance.now() - t0); }
  ts.sort((a, b) => a - b);
  assert.ok(ts[15] < 5, `median ${ts[15].toFixed(2)} ms`);
  assert.equal(recognizeShape(big)?.type, "ellipse");
});

test("글쓰기 판정 — 옆 · 아래 최근 획은 글, 안의 글 · 닿는 화살표 · 오래된 획은 아님", () => {
  const box = { x: 100, y: 100, w: 60, h: 60 };
  const beside = { x: 175, y: 95, w: 2, h: 70, t: -400 };
  assert.ok(writingNearby(box, [beside], 0));
  assert.ok(!writingNearby(box, [{ ...beside, t: -3000 }], 0));                       // long ago
  assert.ok(!writingNearby(box, [{ x: 115, y: 125, w: 30, h: 8, t: -300 }], 0));      // a label inside: a box drawn around it
  assert.ok(!writingNearby(box, [{ x: 0, y: 125, w: 100, h: 12, t: -300 }], 0));      // an arrow ending at the left side
  assert.ok(writingNearby(box, [{ x: 95, y: 90, w: 70, h: 2, t: -300 }], 0));         // a bar just above (ㅎ): lies across, not along
});

const free = (o = {}) => ({ id: "s", type: "freedraw", x: 10, y: 20, points: poly([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]), strokeColor: "#e03131", strokeWidth: 2, opacity: 80,
  frameId: "f1", version: 5, versionNonce: 1, isDeleted: false, updated: 1000, ...o });
const opts = { rand: () => 0.5, now: 5000 };

test("도형 요소 — 색 · 불투명도 · 굵기(그대로) · frameId 를 획에서, roughness 0", () => {
  const r = recognizeShape(free().points);
  const sp = shapeSpec(free(), r, { round: true });
  assert.deepEqual([sp.type, sp.x, sp.y, sp.width, sp.height], ["rectangle", 10, 20, 100, 100]);
  assert.deepEqual([sp.strokeColor, sp.opacity, sp.strokeWidth, sp.roughness, sp.frameId], ["#e03131", 80, 2, 0, "f1"]);
  assert.deepEqual(sp.roundness, { type: 3 });
  assert.equal(shapeSpec(free(), { ...r, type: "ellipse" }, { round: true }).roundness, null);
});

test("바꾸기 — 한 번의 장면 변경: 획 isDeleted + version+1, 도형 추가", () => {
  const other = { id: "o", version: 3 };
  const next = snapScene([other, free()], "s", { id: "R", type: "rectangle", version: 1, isDeleted: false }, opts);
  assert.equal(next.length, 3);
  assert.equal(next[0], other);
  assert.deepEqual([next[1].isDeleted, next[1].version, next[1].updated], [true, 6, 5000]);
  assert.notEqual(next[1].versionNonce, 1);
  assert.equal(next[2].id, "R");
});

test("손그림으로 두기 — 둘 다 version+1, 누가 그 뒤에 지웠거나 옮겼거나 되돌렸으면 아무것도 안 함", () => {
  const shape = { id: "R", type: "rectangle", version: 1, versionNonce: 9, isDeleted: false };
  const after = snapScene([free()], "s", shape, opts);
  const snap = { stroke: "s", shape: "R", strokeV: 6, shapeV: 1 };
  const back = keepScene(after, snap, opts);
  assert.deepEqual(back.map((e) => [e.id, e.isDeleted, e.version]), [["s", false, 7], ["R", true, 2]]);
  // B deleted the shape: A's button must not bring the stroke back
  const bDeleted = after.map((e) => (e.id === "R" ? { ...e, isDeleted: true, version: 2 } : e));
  assert.equal(keepScene(bDeleted, snap, opts), null);
  // B moved the shape
  assert.equal(keepScene(after.map((e) => (e.id === "R" ? { ...e, x: 50, version: 2 } : e)), snap, opts), null);
  // Ctrl+Z already brought the stroke back
  assert.equal(keepScene(after.map((e) => (e.id === "s" ? { ...e, isDeleted: false, version: 7 } : e.id === "R" ? { ...e, isDeleted: true, version: 2 } : e)), snap, opts), null);
  assert.equal(keepScene(back, snap, opts), null);   // a second press does nothing
});

test("판정 전체(shapeForStroke) — 방금 쓴 글자 옆 고리는 그대로, 혼자면 도형", () => {
  const ring1 = free({ id: "o", points: ring(40, 60, 0, 0), x: 300, y: 300, updated: 10000 });
  const letter = free({ id: "a", points: poly([[0, -40], [0, 40]]), x: 355, y: 300, updated: 9600 });
  assert.equal(shapeForStroke(ring1, [ring1], { t0: 9800 })?.type, "ellipse");
  assert.equal(shapeForStroke(ring1, [ring1, letter], { t0: 9800 }), null);
  assert.equal(shapeForStroke(ring1, [ring1, { ...letter, isDeleted: true }], { t0: 9800 })?.type, "ellipse");
});

test("순서도 — 다른 상자 안의 라벨 · 상자 앞 25 px 에서 끝난 화살표 · 상자 옆 작은 'A' 뒤에도 도형이 된다", () => {
  const t0 = 20000;
  const box2 = free({ id: "b2", x: 300, y: 100, points: poly([[0, 0], [160, 0], [160, 100], [0, 100], [0, 0]]), updated: t0 + 500 });
  const box1 = { id: "b1", type: "rectangle", x: 100, y: 100, width: 160, height: 100, isDeleted: false };
  const label = free({ id: "l", x: 140, y: 140, points: poly([[0, 0], [60, 4], [80, 20]]), updated: t0 - 300 });     // (a) inside box1, 40 px from box2
  const arrow = free({ id: "a", x: 175, y: 150, points: poly([[0, 0], [100, 0], [88, -8], [100, 0], [88, 8]]), updated: t0 - 300 });   // (b) ends 25 px before box2
  const letterA = free({ id: "A", x: 270, y: 60, points: poly([[0, 20], [8, 0], [16, 20], [12, 12], [4, 12]]), updated: t0 - 300 });  // (c) a small 'A' up-left
  for (const near of [[box1, label], [arrow], [letterA]]) assert.equal(shapeForStroke(box2, [box2, ...near], { t0 })?.type, "rectangle", near.map((e) => e.id).join("+"));
  // a label written in the box2 spot's own row at letter size, but not inside a shape, still counts as writing
  const word = free({ id: "w", x: 250, y: 110, points: poly([[0, 0], [0, 80]]), updated: t0 - 300 });
  assert.equal(shapeForStroke(box2, [box2, word], { t0 }), null);
  assert.equal(shapeForStroke(box2, [box2, box1, { ...word, x: 150 }], { t0 })?.type, "rectangle");   // the same stroke inside box1 is a label
});

test("상자 안에 쓴 한글(ㅇ ㅁ ㅂ ㅎ, 맥락 있음 · 없음 모두)은 도형이 되지 않는다 — 0%", () => {
  const s = load("hangul");
  let snapped = 0;
  for (const x of s) {
    const el = free({ id: "k", x: x.x, y: x.y, points: x.points, updated: 0 });
    const r = recognizeShape(x.points, { zoom: x.zoom });
    const b = r ? { x: x.x + r.x, y: x.y + r.y, w: r.width, h: r.height } : { x: x.x, y: x.y, w: 1, h: 1 };
    const pad = Math.max(b.w, b.h) * 0.6;
    const around = { id: "box", type: ["rectangle", "ellipse", "diamond"][snapped % 3], x: b.x - pad, y: b.y - pad * 0.5, width: b.w + 2 * pad, height: b.h + pad, isDeleted: false };
    if (shapeForStroke(el, [el, around], { zoom: x.zoom, t0: 0 })) snapped++;
  }
  assert.equal(snapped, 0, `${snapped}/${s.length}`);
});

test("라벨을 먼저 쓰고 둘레에 상자 · 화살표 끝에 상자는 여전히 도형", () => {
  const t0 = 30000;
  const box = free({ id: "bx", x: 300, y: 100, points: poly([[0, 0], [160, 0], [160, 100], [0, 100], [0, 0]]), updated: t0 + 500 });
  const label = free({ id: "lb", x: 340, y: 140, points: poly([[0, 0], [50, 6], [70, 20]]), updated: t0 - 300 });
  const arrow = free({ id: "ar", x: 200, y: 150, points: poly([[0, 0], [100, 0], [88, -8], [100, 0], [88, 8]]), updated: t0 - 300 });
  assert.equal(shapeForStroke(box, [box, label], { t0 })?.type, "rectangle");
  assert.equal(shapeForStroke(box, [box, arrow], { t0 })?.type, "rectangle");
  assert.equal(shapeForStroke(box, [box, label, arrow], { t0 })?.type, "rectangle");
  // the same box drawn inside a bigger existing box is a label frame inside it: left alone
  const outer = { id: "o", type: "rectangle", x: 250, y: 60, width: 300, height: 200, isDeleted: false };
  assert.equal(shapeForStroke(box, [box, outer], { t0 }), null);
});
