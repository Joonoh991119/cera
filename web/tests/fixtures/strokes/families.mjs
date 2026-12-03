// Closed hand loops outside the main fixtures, made on the fly (seeded): tilted boxes and diamonds, other polygons, long shapes.
// shapes.test.mjs checks that none of them turns into the wrong shape more often than recorded; the bench in _workspace compares versions.
// expect: the shape a person meant ("rectangle" | "diamond" | "ellipse"), or null when it is none of the three (any shape is then wrong).

function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

/** Closed outline through v as f(t), t in [0, 1) by length */
const loopThrough = (v) => {
  const L = v.map((p, i) => Math.hypot(v[(i + 1) % v.length][0] - p[0], v[(i + 1) % v.length][1] - p[1]));
  const total = L.reduce((a, b) => a + b, 0);
  return (t) => {
    let d = (((t % 1) + 1) % 1) * total;
    for (let i = 0; i < v.length; i++) {
      if (d <= L[i] || i === v.length - 1) { const u = L[i] ? Math.min(1, d / L[i]) : 0, a = v[i], b = v[(i + 1) % v.length]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
      d -= L[i];
    }
    return v[0];
  };
};
const oval = (w, h) => (t) => [w / 2 + (w / 2) * Math.cos(t * 2 * Math.PI), h / 2 + (h / 2) * Math.sin(t * 2 * Math.PI)];
const ngon = (n, r, a0) => Array.from({ length: n }, (_, i) => [r + r * Math.cos(a0 + (i * 2 * Math.PI) / n), r + r * Math.sin(a0 + (i * 2 * Math.PI) / n)]);

/** One stroke along f: start anywhere, ±3% past or short of the start, tilted by deg, slow wobble (share of size) + tremor, uneven point spacing */
function stroke(R, f, size, deg, wobble = [0.005, 0.02]) {
  const U = (a, b) => a + (b - a) * R();
  const t0 = U(0, 1), extent = 1 + U(-0.03, 0.03), c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  const ph = [U(0, 6.3), U(0, 6.3)], fq = U(1, 3), wob = size * U(...wobble);
  const out = [];
  let acc = 0, step = U(2, 7), last = null;
  for (let i = 0; i <= 1200; i++) {
    const u = i / 1200;
    let [x, y] = f(t0 + extent * u);
    x += wob * Math.sin(fq * 6.28 * u + ph[0]); y += wob * Math.sin(fq * 6.28 * u + ph[1]);
    const p = [x * c - y * s, x * s + y * c];
    if (last) { acc += Math.hypot(p[0] - last[0], p[1] - last[1]); }
    last = p;
    if (!out.length || acc >= step) { out.push([p[0] + U(-0.6, 0.6), p[1] + U(-0.6, 0.6)]); acc = 0; step = U(2, 7); }
  }
  return out;
}

export function families(seed = 20261203, per = 40) {
  const R = rng(seed), U = (a, b) => a + (b - a) * R();
  const fam = [];
  const add = (name, expect, make) => fam.push({ name, expect, strokes: Array.from({ length: per }, make) });
  for (let deg = 5; deg <= 40; deg += 5) {
    add(`box tilted ${deg}°`, "rectangle", () => { const h = U(80, 180), w = h * U(1, 2.5); return stroke(R, loopThrough([[0, 0], [w, 0], [w, h], [0, h]]), h, deg * (R() < 0.5 ? 1 : -1)); });
    add(`diamond tilted ${deg}°`, "diamond", () => { const h = U(100, 200), w = h * U(0.8, 1.8); return stroke(R, loopThrough([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]), Math.min(w, h), deg * (R() < 0.5 ? 1 : -1)); });
  }
  for (const deg of [15, 30, 45]) add(`ellipse 2:1 tilted ${deg}°`, "ellipse", () => { const h = U(80, 140); return stroke(R, oval(2 * h, h), h, deg); });
  for (const asp of [3, 4, 6]) {
    add(`box ${asp}:1`, "rectangle", () => { const h = U(50, 80); return stroke(R, loopThrough([[0, 0], [asp * h, 0], [asp * h, h], [0, h]]), h, U(-4, 4)); });
    add(`ellipse ${asp}:1`, "ellipse", () => { const h = U(50, 80); return stroke(R, oval(asp * h, h), h, U(-4, 4)); });
  }
  add("pentagon", null, () => stroke(R, loopThrough(ngon(5, U(60, 100), -Math.PI / 2)), 160, U(-20, 20)));
  add("hexagon flat top", null, () => stroke(R, loopThrough(ngon(6, U(60, 100), 0)), 160, U(-5, 5)));
  add("hexagon pointy top", null, () => stroke(R, loopThrough(ngon(6, U(60, 100), -Math.PI / 2)), 160, U(-5, 5)));
  add("octagon", null, () => stroke(R, loopThrough(ngon(8, U(60, 100), Math.PI / 8)), 160, U(-5, 5)));
  add("triangle", null, () => { const s = U(100, 180); return stroke(R, loopThrough([[s / 2, 0], [s, s * 0.87], [0, s * 0.87]]), s, U(-10, 10)); });
  add("parallelogram", null, () => { const h = U(70, 120), k = h * U(0.3, 0.6); return stroke(R, loopThrough([[k, 0], [2 * h + k, 0], [2 * h, h], [0, h]]), h, U(-4, 4)); });
  add("trapezoid", null, () => { const h = U(70, 120); return stroke(R, loopThrough([[0.4 * h, 0], [1.6 * h, 0], [2 * h, h], [0, h]]), h, U(-4, 4)); });
  // Everyday strokes near the edges of the checks: slightly tilted boxes, small boxes, and quick loops that arrive as a few points
  for (const deg of [8, 9]) add(`box tilted ${deg}°`, "rectangle", () => { const h = U(70, 200), w = h * U(1, 2.5); return stroke(R, loopThrough([[0, 0], [w, 0], [w, h], [0, h]]), h, deg * (R() < 0.5 ? 1 : -1)); });
  add("small box 45-60 px", "rectangle", () => { const h = U(45, 60), w = h * U(1, 1.5); return stroke(R, loopThrough([[0, 0], [w, 0], [w, h], [0, h]]), h, U(-3, 3)); });
  for (const [lo, hi, uneven] of [[9, 12, 0.5], [9, 12, 0.9], [13, 22, 0.9]])
    add(`ellipse ${lo}-${hi} points, uneven ${uneven}`, "ellipse", () => { const h = U(70, 220); return few(R, oval(h * U(1, 2.2), h), Math.floor(U(lo, hi + 1)), uneven); });
  add("wobbly circle", "ellipse", () => { const h = U(80, 160); return stroke(R, oval(h, h * U(0.9, 1.1)), h, 0, [0.03, 0.05]); });
  add("ellipse end pulled to start", "ellipse", () => { const h = U(50, 70); return pulledShut(R, oval(h * U(1, 1.8), h), h); });
  return fam;
}

/** A quick loop that arrives as k points (fast mouse, touch): the hand speeds up and slows down (uneven 0–1), ends up to 6% past or short of the start */
function few(R, f, k, uneven) {
  const U = (a, b) => a + (b - a) * R();
  const t0 = U(0, 1), extent = 1 + U(-0.06, 0.06), ph = U(0, 6.28);
  return Array.from({ length: k }, (_, i) => { const u = i / (k - 1), [x, y] = f(t0 + extent * (u + (uneven * Math.sin(2 * Math.PI * u + ph)) / (2 * Math.PI))); return [x + U(-1, 1), y + U(-1, 1)]; });
}

/** A mouse loop in whole pixels that ends 5.5–8 px past its start; the board then moves the last point onto the start (it does so within 8 px), leaving a small hook */
function pulledShut(R, f, size) {
  const U = (a, b) => a + (b - a) * R();
  const per = lengthOf(f), over = U(5.5, 8), extent = 1 + over / per, n = Math.floor((per * extent) / 3), t0 = U(0, 1), ph = U(0, 6.28), wob = 0.012 * size;
  const raw = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, [x, y] = f(t0 + extent * u); return [Math.round(x + wob * Math.sin(4 * Math.PI * u + ph) + U(-0.6, 0.6)), Math.round(y + wob * Math.cos(4 * Math.PI * u + ph) + U(-0.6, 0.6))]; });
  const pts = raw.filter((p, i) => !i || p[0] !== raw[i - 1][0] || p[1] !== raw[i - 1][1]);
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) <= 8) pts[pts.length - 1] = [...pts[0]];
  return pts;
}
const lengthOf = (f, m = 400) => { let L = 0; for (let i = 1; i <= m; i++) { const a = f((i - 1) / m), b = f(i / m); L += Math.hypot(b[0] - a[0], b[1] - a[1]); } return L; };
