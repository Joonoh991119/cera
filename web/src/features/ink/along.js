// Walking a pen path by length: pure logic shared by straighten.js and shapes.js (tests: web/tests/along.test.mjs).
// Pen points arrive unevenly (fast moves leave gaps, pauses pile points up), so anything that compares shapes or turns first re-places
// points at equal length steps. One cumulative-length array and one forward sweep serve every caller: O(points + samples).

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Cumulative length at each point (cum[0] = 0) */
export function lengths(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]));
  return cum;
}

/** For n stops at equal length steps, calls visit(i, t): the stop lies on the segment points[i-1] -> points[i] at fraction t. closed: stops span the whole loop and the last one comes before the start again */
function sweep(path, n, closed, visit) {
  const cum = lengths(path), total = cum[cum.length - 1];
  const span = closed ? n : Math.max(1, n - 1);
  let i = 1;
  for (let k = 0; k < n; k++) {
    const at = (k / span) * total;
    while (i < cum.length - 1 && cum[i] < at) i++;
    const seg = cum[i] - cum[i - 1];
    visit(i, seg > 0 ? Math.min(1, Math.max(0, (at - cum[i - 1]) / seg)) : 0);
  }
}

const mix = (a, b, t) => a + (b - a) * t;

/** n points at equal length steps along points (the first is the start). closed: the step back from the end to the start is part of the path */
export function pointsAlong(points, n, { closed = false } = {}) {
  const path = closed ? [...points, points[0]] : points;
  if (path.length < 2) return Array.from({ length: n }, () => [path[0][0], path[0][1]]);
  const out = [];
  sweep(path, n, closed, (i, t) => out.push([mix(path[i - 1][0], path[i][0], t), mix(path[i - 1][1], path[i][1], t)]));
  return out;
}

/** A per-point value (pen pressure) read at n equal length steps along an open path, so a stroke's thickness profile can move to new points */
export function valuesAlong(points, values, n) {
  if (points.length < 2) return Array.from({ length: n }, () => values[0]);
  const out = [];
  sweep(points, n, false, (i, t) => out.push(mix(values[i - 1], values[i], t)));
  return out;
}
