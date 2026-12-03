// Pen stroke correction: 'hold for a shape'. A closed hand-drawn loop becomes a clean rectangle, diamond or ellipse. Pure logic (tests: web/tests/shapes.test.mjs).
// Original code. Only three answers are possible, so instead of finding corners in general we ask where the loop goes inside its own bounding box:
// a box runs through the four corners of its bounds, an ellipse cuts them at 1 - 1/√2 of the way to the middle, a diamond touches only the side middles.
// Other closed loops can share the ellipse's corner gap (a box tilted 15°, a hexagon), so an ellipse must also head every way evenly: in the units
// of its own bounds any upright ellipse is a circle, whose direction runs through all angles at an even pace, while a polygon spends its whole
// length on a few directions. The pen samples a smooth hand motion, so where a quick stroke left only a few points the check first runs a curve
// through them (the chords between sparse points are the sensor's, not the hand's).
// Likewise a parallelogram can share the box's corner gap: a box, upright or tilted, never has one pair of sides lying flat along its bounds while
// the other pair leans.
//
// Order: size gate -> closed? (trim a short overshoot, keep a long tail = open) -> 64 points at equal steps around the loop -> corner gap picks one type
// (with a no-answer band between types) -> an ellipse must head every way evenly, a box must not be a parallelogram -> that type's outline must fit
// the loop -> no side may be missing (an open U is not a box).
// When unsure, return null: the stroke stays as drawn — a wrong guess costs more than a missed one.
// Writing guard (writingNearby): a loop drawn right after letter-sized strokes in a row is a letter (ㅇ ㅁ), whatever its size; labels and arrows are not writing.

import { lengths, pointsAlong } from "./along.js";

export const SHAPE_MIN_PX = 60;   // Screen px: loops with a smaller diagonal are left alone (plan rule; zoom-aware)
export const CLOSE_FRAC = 0.2;    // Closed when the start-end gap (after trimming an overshoot) is under this share of the perimeter
export const TAIL_FRAC = 0.2;     // ... and the trimmed overshoot is at most this share (a longer tail means an open stroke: keep it)
export const MAX_POINTS = 2048;   // Longer strokes are decimated first (time stays bounded)
export const WRITE_MS = 1500;     // Strokes finished this long before the loop started count as 'just written'
const N = 64;                     // Points around the loop
// Corner gap bands (ideal: box 0, ellipse 0.29, diamond 0.5). Hand loops drift about ±0.1 (rounded corners, up to ~7° of tilt, a corner cut
// by the closing step); a gap between two bands is no answer. Synthetic fixtures: box ≤ 0.17, ellipse 0.24–0.33, diamond ≥ 0.40.
const BANDS = [["rectangle", -Infinity, 0.195], ["ellipse", 0.215, 0.36], ["diamond", 0.38, Infinity]];
const SPREAD_K = [4, 5, 6];       // Direction patterns checked: 4 side directions (a box or diamond of any tilt), 5 (pentagon), 6 (hexagon)
const SPREAD_MAX = 0.45;          // An ellipse: for each pattern, how strongly the loop's directions line up with it (0 = spread evenly, 1 = only
                                  // those directions) stays below this. Drawn ellipses ≤ 0.41 (quick ones of 9 points too), drawn polygons ≥ 0.5;
                                  // a circle whose radius ripples ±3% six times reads 0.44, a hexagon with half-rounded corners 0.48.
const HUG_BAND = 0.05;            // Parallelogram check: a loop point lies along a bounds side when it is within this share of that side's length
const HUG_FLAT = 0.5, HUG_LEAN = 0.3;   // ... both sides of one pair run along ≥ HUG_FLAT of their length, while neither of the other pair passes HUG_LEAN
// Accept only when the outline error (share of the diagonal) is below this. Boxes drawn ~10° off sit around 0.1; a box limit of 0.1 itself would
// also take a few more diamonds drawn 35° off (squarish ones read as boxes 10° off) than the earlier recognizer did.
const FIT_MAX = { rectangle: 0.098, diamond: 0.07, ellipse: 0.08 };
const MISSING_SIDE = 0.7;         // A box or diamond side whose middle run this long (share of the side) is not drawn = an open U

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function bounds(p) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of p) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** Closed loop or not. A short overshoot past the start is trimmed at the tail point nearest the start; a long tail means the stroke is open. Returns the trimmed points or null */
export function closeLoop(p, frac = CLOSE_FRAC, tailFrac = TAIL_FRAC) {
  const cum = lengths(p);
  const L = cum[cum.length - 1];
  if (!L) return null;
  let best = -1, bd = Infinity;
  for (let i = 1; i < p.length; i++) {
    if (cum[i] < 0.6 * L) continue;   // only the last 40% can close the loop
    const d = dist(p[i], p[0]);
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0 || bd >= frac * (cum[best] + bd) || L - cum[best] > tailFrac * L) return null;   // gap vs the loop's perimeter (drawn part + gap), as the plan says
  return p.slice(0, best + 1);
}

/**
  * How far the loop stays out of the corners of its bounds, measured in the bounds' own units (so a wide box and a square read alike).
  * For each corner: the smallest step, x share + y share, from that corner to any loop point. The answer is the mean of the middle two of the four,
  * so one sloppy or cut-off corner does not decide. Box ≈ 0, ellipse ≈ 1 - 1/√2 ≈ 0.29, diamond ≈ 0.5.
  */
export function cornerGap(loop, b) {
  const w = b.w || 1, h = b.h || 1;
  const reach = [Infinity, Infinity, Infinity, Infinity];   // top-left, top-right, bottom-right, bottom-left
  for (const [x, y] of loop) {
    const l = (x - b.x0) / w, r = (b.x1 - x) / w, t = (y - b.y0) / h, d = (b.y1 - y) / h;
    reach[0] = Math.min(reach[0], l + t); reach[1] = Math.min(reach[1], r + t);
    reach[2] = Math.min(reach[2], r + d); reach[3] = Math.min(reach[3], l + d);
  }
  reach.sort((p, q) => p - q);
  return (reach[1] + reach[2]) / 2;
}

/** The shape a corner gap stands for, or null between bands */
export function typeForGap(gap) {
  const band = BANDS.find(([, lo, hi]) => gap >= lo && gap < hi);
  return band ? band[0] : null;
}

/**
  * How strongly the loop's directions bunch into a polygon pattern, after scaling its bounds to a unit square: walk it in 64 equal steps and, for each
  * k in SPREAD_K, average the step directions turned k times around the circle. An evenly heading loop (a circle) averages to 0 for every k; a box of
  * any tilt has only 4 directions (k = 4 → near 1), a hexagon 6, and so on. The answer is the largest of these averages (0–1).
  */
export function directionSpread(path, b) {
  const w = b.w || 1, h = b.h || 1, M = 64;
  const q = pointsAlong(throughSparse(path).map(([x, y]) => [(x - b.x0) / w, (y - b.y0) / h]), M, { closed: true });
  const dir = q.map((p, i) => { const n = q[(i + 1) % M]; return Math.atan2(n[1] - p[1], n[0] - p[0]); });
  let most = 0;
  for (const k of SPREAD_K) {
    let c = 0, s = 0;
    for (const d of dir) { c += Math.cos(k * d); s += Math.sin(k * d); }
    most = Math.max(most, Math.hypot(c, s) / M);
  }
  return most;
}

/**
  * A closed path with a curve run through wherever its points are sparse: a step longer than 1/128 of the loop gets extra points on a smooth curve
  * through its neighbours (each step's parameter grows with the square root of its length, which keeps the curve from looping on uneven steps).
  * Where the pen left points close together the curve stays on them, so a hand-drawn corner stays a corner.
  */
function throughSparse(path) {
  const p = path.filter((a, i) => i === 0 || dist(a, path[i - 1]) > 1e-6);
  const n = p.length;
  if (n < 4) return p;
  const fine = lengths([...p, p[0]])[n] / 128;
  const knot = (a, c) => Math.max(1e-9, Math.sqrt(dist(a, c)));
  const at = (a, c, ta, tc, t) => { const u = (t - ta) / (tc - ta); return [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u]; };
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    out.push(p1);
    const step = dist(p1, p2);
    if (step <= fine) continue;
    const t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3), m = Math.ceil(step / fine);
    for (let j = 1; j < m; j++) {
      const t = t1 + ((t2 - t1) * j) / m;
      const a1 = at(p0, p1, 0, t1, t), a2 = at(p1, p2, t1, t2, t), a3 = at(p2, p3, t2, t3, t);
      out.push(at(at(a1, a2, 0, t2, t), at(a2, a3, t1, t3, t), t1, t2, t));
    }
  }
  return out;
}

/** How far the loop runs along each side of its bounds, [top, bottom, left, right], each a share of that side: the extent of the loop points lying
  * within HUG_BAND × the side's length of it */
export function sideRuns(loop, b) {
  const run = (near, axis, len) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of loop) if (near(p)) { lo = Math.min(lo, p[axis]); hi = Math.max(hi, p[axis]); }
    return hi > lo ? (hi - lo) / (len || 1) : 0;
  };
  return [run((p) => p[1] - b.y0 <= HUG_BAND * b.w, 0, b.w), run((p) => b.y1 - p[1] <= HUG_BAND * b.w, 0, b.w),
    run((p) => p[0] - b.x0 <= HUG_BAND * b.h, 1, b.h), run((p) => b.x1 - p[0] <= HUG_BAND * b.h, 1, b.h)];
}

/**
  * Parallelogram (or the like) from sideRuns: one pair of opposite sides each has the loop running along ≥ HUG_FLAT of it, while neither side of
  * the other pair passes HUG_LEAN. A box tilted a little runs along all four sides about equally; a sloppy box with one leaning side still runs
  * along the opposite one.
  */
export function leansLikeParallelogram([top, bottom, left, right]) {
  const leans = (flat, lean) => Math.min(...flat) >= HUG_FLAT && Math.max(...lean) <= HUG_LEAN;
  return leans([top, bottom], [left, right]) || leans([left, right], [top, bottom]);
}

function outline(type, b, m = 96) {
  const cx = b.x0 + b.w / 2, cy = b.y0 + b.h / 2, rx = b.w / 2, ry = b.h / 2;
  if (type === "ellipse") return Array.from({ length: m }, (_, i) => { const a = (i / m) * 2 * Math.PI; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  const v = type === "rectangle"
    ? [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]
    : [[cx, b.y0], [b.x1, cy], [cx, b.y1], [b.x0, cy]];
  const out = [];
  for (let s = 0; s < 4; s++) {
    const a = v[s], c = v[(s + 1) % 4];
    for (let k = 0; k < m / 4; k++) { const t = k / (m / 4); out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); }
  }
  return out;
}

const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
function toPolygon(p, poly) { let d = Infinity; for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length])); return d; }

/** Two-way outline error as a share of the diagonal: the 90th percentile of the distances stroke->outline and outline->stroke.
  * A high percentile (not the mean) so a missed corner counts: a box against an ellipse is off only near its 4 corners. */
export function fitError(loop, type, b = bounds(loop)) {
  const diag = Math.hypot(b.w, b.h) || 1;
  const o = outline(type, b);
  const d = [];
  for (const p of loop) d.push(toPolygon(p, o));
  for (const q of o) d.push(toPolygon(q, loop));
  d.sort((x, y) => x - y);
  return d[Math.floor(d.length * 0.9)] / diag;
}

/** Longest run (share of one side) of a box or diamond side that the drawn path does not come near. The closing segment from the end back to the start does not count as drawn */
export function missingSide(path, type, b, tol) {
  const o = outline(type, b, 96), per = 24;
  let worst = 0;
  for (let side = 0; side < 4; side++) {
    let run = 0, best = 0;
    for (let k = 0; k <= per; k++) {
      const q = o[(side * per + k) % o.length];
      let d = Infinity;
      for (let i = 1; i < path.length && d > tol; i++) d = Math.min(d, segDist(q, path[i - 1], path[i]));
      run = d > tol ? run + 1 : 0; best = Math.max(best, run);
    }
    worst = Math.max(worst, best / per);
  }
  return worst;
}

const decimate = (p, max = MAX_POINTS) => {
  if (p.length <= max) return p;
  const step = p.length / (max - 1), out = [];
  for (let i = 0; i < max - 1; i++) out.push(p[Math.floor(i * step)]);
  out.push(p[p.length - 1]);
  return out;
};

/**
  * points: freedraw points (relative to the element). opts: { zoom } (the size gate is in screen px).
  * Returns { type: 'rectangle'|'diamond'|'ellipse', x, y, width, height, err, gap } in the same coordinates, or null to leave the stroke unchanged.
 */
export function recognizeShape(points, { zoom = 1, minPx = SHAPE_MIN_PX } = {}) {
  if (!points || points.length < 4) return null;   // a fast touch box can arrive as 5–6 points
  const pts = decimate(points);
  const raw = bounds(pts);
  if (Math.hypot(raw.w, raw.h) * (zoom || 1) < minPx) return null;
  const closed = closeLoop(pts);
  if (!closed) return null;
  const loop = pointsAlong(closed, N, { closed: true });
  const b = bounds(loop);
  if (Math.min(b.w, b.h) < 0.15 * Math.max(b.w, b.h)) return null;   // a flat loop (scribble on a line) is not a shape
  const gap = cornerGap(loop, b);
  const type = typeForGap(gap);
  if (!type) return null;
  if (type === "ellipse" && directionSpread(closed, b) >= SPREAD_MAX) return null;   // a few side directions: a tilted box or diamond, a hexagon
  if (type === "rectangle" && leansLikeParallelogram(sideRuns(pointsAlong(closed, 2 * N, { closed: true }), b))) return null;   // a parallelogram
  const err = fitError(loop, type, b);
  if (!(err < FIT_MAX[type])) return null;
  if (type !== "ellipse" && missingSide(pointsAlong(closed, N), type, b, 0.12 * Math.min(b.w, b.h)) >= MISSING_SIDE) return null;
  return { type, x: b.x0, y: b.y0, width: b.w, height: b.h, err, gap };
}

/**
  * Writing guard: was this loop written as a letter? box = the loop's scene bounds { x, y, w, h }; others = other live freedraw strokes { x, y, w, h, t }
  * (t = when last changed, ms); t0 = when the loop started; parts = bounds of existing boxes · ellipses · diamonds.
  * Writing = a letter-sized stroke finished within WRITE_MS before it, within 1.2 × the loop's size and at least 0.2 × its size
  * (letters next to a ㅇ are about its size; a small label 'A' beside a big box is not). Not counted: strokes inside the loop or inside an existing
  * shape (labels), strokes much bigger than it, and arrows ending at or just before it (long, thin, lying along their own long axis, gap < 0.25 × size).
 */
export function writingNearby(box, others, t0, { ms = WRITE_MS, parts = [] } = {}) {
  const S = Math.max(box.w, box.h) || 1;
  const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const inside = (x, y, b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
  for (const o of others) {
    if (!(o.t >= t0 - ms && o.t <= t0 + 50)) continue;
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    if (inside(cx, cy, box) || parts.some((p) => inside(cx, cy, p))) continue;   // a label in this loop or in another box
    if (Math.max(o.w, o.h) > 2 * S || Math.max(o.w, o.h) < 0.2 * S) continue;   // a big drawing, or a small mark next to a big shape
    const gx = Math.max(0, Math.max(box.x, o.x) - Math.min(box.x + box.w, o.x + o.w));
    const gy = Math.max(0, Math.max(box.y, o.y) - Math.min(box.y + box.h, o.y + o.h));
    if (Math.hypot(gx, gy) > 1.2 * S) continue;
    const xo = overlap(box.x, box.x + box.w, o.x, o.x + o.w), yo = overlap(box.y, box.y + box.h, o.y, o.y + o.h);
    const sameLine = yo >= 0.3 * Math.min(box.h, o.h || 1), stacked = xo >= 0.3 * Math.min(box.w, o.w || 1);
    const horiz = o.w >= o.h, long = Math.max(o.w, o.h) >= 0.4 * S && Math.min(o.w, o.h) < 0.25 * Math.max(o.w, o.h);
    if (long && gx + gy < 0.25 * S && (horiz ? !stacked : !sameLine)) continue;   // an arrow pointing at the loop
    return true;
  }
  return false;
}

/** True when box lies inside one of parts (a small overhang, 5% of the part's size, still counts as inside) */
export function insideAny(box, parts) {
  return parts.some((p) => { const m = 0.05 * Math.max(p.w, p.h);
    return box.x >= p.x - m && box.y >= p.y - m && box.x + box.w <= p.x + p.w + m && box.y + box.h <= p.y + p.h + m; });
}

/** Scene bounds of a freedraw element (its points can go left of or above x, y) */
export function inkBox(e) {
  const b = bounds(e.points && e.points.length ? e.points : [[0, 0]]);
  return { x: e.x + b.x0, y: e.y + b.y0, w: b.w, h: b.h, t: e.updated || 0 };
}
/** Other live freedraw strokes changed within ms before t0, as inkBox()es */
export const recentInk = (all, exceptId, t0, ms = WRITE_MS) =>
  all.filter((e) => e.type === "freedraw" && !e.isDeleted && e.id !== exceptId && (e.updated || 0) >= t0 - ms).map(inkBox);

/**
  * The whole decision for a held stroke, in scene units: the recognized shape, or null when it is not a shape or looks like writing.
  * all = scene elements including deleted; t0 = when the stroke started (ms, same clock as element.updated).
 */
export function shapeForStroke(el, all, { zoom = 1, t0 = Date.now() } = {}) {
  if (!el || el.type !== "freedraw" || el.isDeleted) return null;
  const r = recognizeShape(el.points, { zoom });
  if (!r) return null;
  const parts = all.filter((e) => !e.isDeleted && (e.type === "rectangle" || e.type === "ellipse" || e.type === "diamond"))
    .map((e) => ({ x: Math.min(e.x, e.x + e.width), y: Math.min(e.y, e.y + e.height), w: Math.abs(e.width), h: Math.abs(e.height) }));
  const box = { x: el.x + r.x, y: el.y + r.y, w: r.width, h: r.height };
  if (insideAny(box, parts)) return null;   // drawn inside an existing box / ellipse / diamond: a label (ㅇ ㅁ in a box), never snapped
  if (writingNearby(box, recentInk(all, el.id, t0), t0, { parts })) return null;
  return r;
}

const nonce = (rand) => Math.floor(rand() * 2 ** 31);
const bump = (e, o, rand, now) => ({ ...e, ...o, version: e.version + 1, versionNonce: nonce(rand), updated: now });

/** Skeleton for convertToExcalidrawElements: color, opacity and stroke width carried over from the stroke, clean lines (roughness 0) */
export function shapeSpec(el, r, { round = false } = {}) {
  return {
    type: r.type, x: el.x + r.x, y: el.y + r.y, width: Math.max(1, r.width), height: Math.max(1, r.height),
    strokeColor: el.strokeColor, backgroundColor: "transparent", fillStyle: "solid", strokeStyle: "solid", opacity: el.opacity,
    strokeWidth: el.strokeWidth, roughness: 0,
    roundness: round && r.type !== "ellipse" ? { type: r.type === "rectangle" ? 3 : 2 } : null,
    frameId: el.frameId || null, groupIds: [],
  };
}

/** The scene with the stroke deleted (version +1) and the shape added: one change, one undo step */
export function snapScene(all, strokeId, shape, { rand = Math.random, now = Date.now() } = {}) {
  return [...all.map((e) => (e.id === strokeId ? bump(e, { isDeleted: true }, rand, now) : e)), shape];
}

/**
  * 'Keep as drawn': the stroke back and the shape deleted (both version +1), or null to do nothing.
  * Nothing happens unless the shape is still there, untouched since the snap (same version), and the stroke is still deleted at its snap version:
  * a collaborator who deleted or changed the shape, or an undo, wins.
 */
export function keepScene(all, snap, { rand = Math.random, now = Date.now() } = {}) {
  const st = all.find((e) => e.id === snap.stroke), sh = all.find((e) => e.id === snap.shape);
  if (!st || !sh || !st.isDeleted || sh.isDeleted || st.version !== snap.strokeV || sh.version !== snap.shapeV) return null;
  return all.map((e) => (e === st ? bump(e, { isDeleted: false }, rand, now) : e === sh ? bump(e, { isDeleted: true }, rand, now) : e));
}

