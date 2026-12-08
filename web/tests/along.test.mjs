// node --test tests/along.test.mjs -- points and values spaced evenly by length along a pen path (shared by straighten.js and shapes.js)
import "./_lang-ko.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { lengths, pointsAlong, valuesAlong } from "../src/features/ink/along.js";

const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const near = (a, b, eps = 1e-9) => assert.ok(gap(a, b) < eps, `${a} vs ${b}`);

test("누적 길이 — 첫 값 0, 같은 점은 길이를 더하지 않는다", () => {
  assert.deepEqual(lengths([[0, 0], [3, 4], [3, 4], [3, 10]]), [0, 5, 5, 11]);
  assert.deepEqual(lengths([[1, 1]]), [0]);
});

test("열린 길 — 시작 · 끝을 지나고 간격이 모두 같다(꺾인 ㄱ 자 길)", () => {
  const path = [[0, 0], [60, 0], [60, 40]];   // length 100
  const p = pointsAlong(path, 11);
  assert.equal(p.length, 11);
  near(p[0], [0, 0]); near(p[10], [60, 40]); near(p[6], [60, 0]);
  for (let k = 1; k < 10; k++) if (k !== 6 && k !== 7) assert.ok(Math.abs(gap(p[k - 1], p[k]) - 10) < 1e-9);
});

test("닫힌 고리 — 끝에서 시작으로 돌아오는 선분까지 걷고, 시작점을 두 번 내지 않는다", () => {
  const sq = [[0, 0], [100, 0], [100, 100], [0, 100]];   // perimeter 400 with the closing side
  const p = pointsAlong(sq, 8, { closed: true });
  assert.equal(p.length, 8);
  const want = [[0, 0], [50, 0], [100, 0], [100, 50], [100, 100], [50, 100], [0, 100], [0, 50]];
  p.forEach((q, k) => near(q, want[k]));
});

test("드문 점 · 겹친 점 · 한 점 — 모자라거나 넘치지 않는다", () => {
  const dup = [[0, 0], [0, 0], [10, 0], [10, 0], [20, 0]];
  const p = pointsAlong(dup, 5);
  p.forEach((q, k) => near(q, [k * 5, 0]));
  assert.deepEqual(pointsAlong([[7, 7], [7, 7]], 3), [[7, 7], [7, 7], [7, 7]]);
  assert.deepEqual(pointsAlong([[2, 3]], 2, { closed: true }), [[2, 3], [2, 3]]);
  assert.equal(pointsAlong([[0, 0], [1, 0]], 2048).length, 2048);
});

test("값 옮기기 — 점마다의 값(필압)을 길이 비율대로 사이값으로", () => {
  const path = [[0, 0], [10, 0], [40, 0]];
  assert.deepEqual(valuesAlong(path, [0, 1, 0.4], 5).map((v) => +v.toFixed(6)), [0, 1, 0.8, 0.6, 0.4]);
  assert.deepEqual(valuesAlong([[5, 5], [5, 5]], [0.3, 0.9], 3), [0.3, 0.3, 0.3]);
});
