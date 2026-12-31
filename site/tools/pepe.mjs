// Sculpts the Pepe of the front page out of math shapes (signed distances), so that he is our own figure. Writes public/world/pepe.bin.
// node tools/pepe.mjs      He looks to -z, his feet are at y = 0, and he is 2.05 high. The page makes him smaller.
import fs from "node:fs"; import { MeshoptSimplifier } from "meshoptimizer"; import { pack } from "./pack.mjs";
await MeshoptSimplifier.ready;
const { hypot, min, max, abs, sqrt, sin, cos, PI } = Math;
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => max(a, min(b, v)), blend = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); }; // a soft union
const ball = (c, r) => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = hypot(a, b, d), g = hypot(a / r[0], b / r[1], d / r[2]); return g < 1e-9 ? -min(...r) : (k * (k - 1)) / g; };
const rod = (a, b, ra, rb = ra) => (x, y, z) => { const p = [x - a[0], y - a[1], z - a[2]], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1); return hypot(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - mix(ra, rb, t); };
const both = (f) => (x, y, z) => f(abs(x), y, z), soft = (k, ...f) => (x, y, z) => f.reduce((m, g, i) => (i ? blend(m, g(x, y, z), k) : g(x, y, z)), 0), cut = (f, g) => (x, y, z) => max(f(x, y, z), -g(x, y, z)), inside = (f, g) => (x, y, z) => max(f(x, y, z), g(x, y, z));
const chain = (pts, r) => { const rods = pts.slice(1).map((p, i) => rod(pts[i], p, r)); return (x, y, z) => min(...rods.map((f) => f(x, y, z))); };

// the head: a wide face, two lobes on top that end in the eye bulges, full cheeks
const skull = soft(0.13, ball([0, 1.49, 0.03], [0.585, 0.4, 0.5]), both(ball([0.275, 1.735, 0.07], [0.31, 0.3, 0.4])), both(ball([0.3, 1.4, -0.1], [0.32, 0.27, 0.36])), ball([0, 1.36, -0.24], [0.44, 0.22, 0.3]));
const eyeAt = [0.262, 1.7, -0.335], eyeR = 0.198, bulge = soft(0.07, skull, both(ball([eyeAt[0], eyeAt[1] + 0.03, eyeAt[2] + 0.05], [0.235, 0.215, 0.215])));
const socket = both((x, y, z) => { const d = hypot(x - eyeAt[0], y - eyeAt[1], z - eyeAt[2] ) - eyeR - 0.012; return max(d, y - eyeAt[1] - 0.045 - (eyeAt[2] - z) * 0.1, z - eyeAt[2] + 0.02); }); // the lid covers the upper part, so he looks tired
const face = (x, y, z) => { const lipLine = 1.335 + 0.035 * cos(x * 3.4); return lipLine; };
const lipArc = (up) => Array.from({ length: 15 }, (_, i) => { const a = ((i / 14) * 2 - 1) * 1.02, x = sin(a) * 0.43, z = -0.24 - cos(a) * 0.315; return [x, face(x) + up + 0.018 * cos(a * 2.2), z]; });
const lips = soft(0.012, chain(lipArc(0.046), 0.05), chain(lipArc(-0.046), 0.052));
const head = cut(bulge, socket), eyes = both(ball(eyeAt, [eyeR, eyeR, eyeR]));
const pupils = both((x, y, z) => { const d = hypot(x - eyeAt[0], y - eyeAt[1], z - eyeAt[2]) - eyeR - 0.006, q = hypot(x - eyeAt[0] + 0.045, y - eyeAt[1] + 0.035) - 0.088; return max(abs(d) - 0.012, q, z - eyeAt[2]); });
const shine = both((x, y, z) => { const d = hypot(x - eyeAt[0], y - eyeAt[1], z - eyeAt[2]) - eyeR - 0.02, q = min(hypot(x - eyeAt[0] + 0.015, y - eyeAt[1] + 0.006) - 0.027, hypot(x - eyeAt[0] + 0.072, y - eyeAt[1] + 0.066) - 0.016); return max(abs(d) - 0.01, q, z - eyeAt[2]); });
// the body: a round shirt with short sleeves, wide shorts, short legs with three toes
const belly = soft(0.1, ball([0, 0.64, 0], [0.665, 0.62, 0.485]), ball([0, 0.99, 0.02], [0.55, 0.28, 0.4])), hem = (x, y, z) => 0.44 + 0.014 * sin(x * 9 + z * 5) - y, sleeves = inside(both(rod([0.42, 1.04, 0], [0.69, 0.87, 0], 0.165, 0.15)), (x, y, z) => (abs(x) - 0.68) * 0.82 + (0.84 - y) * 0.57), shirt = inside(soft(0.06, belly, sleeves), (x, y, z) => max(hem(x, y, z), y - 1.24));
const seat = soft(0.1, ball([0, 0.52, 0], [0.6, 0.22, 0.44]), both(rod([0.31, 0.44, 0], [0.33, 0.27, 0], 0.285, 0.275))), shorts = inside(seat, (x, y, z) => max(0.165 + 0.008 * sin(x * 14) - y, y - 0.6));
const leg = soft(0.05, rod([0.34, 0.34, 0], [0.34, 0.07, 0.01], 0.092, 0.082), ball([0.35, 0.055, -0.06], [0.1, 0.058, 0.14]), rod([0.3, 0.04, -0.15], [0.275, 0.035, -0.235], 0.036), rod([0.355, 0.04, -0.16], [0.36, 0.035, -0.255], 0.038), rod([0.41, 0.04, -0.14], [0.445, 0.035, -0.215], 0.034));
const arm = soft(0.045, rod([0.63, 0.98, 0], [0.7, 0.74, 0.01], 0.082, 0.076), rod([0.7, 0.74, 0.01], [0.7, 0.52, -0.05], 0.076, 0.07), ball([0.7, 0.45, -0.07], [0.085, 0.1, 0.095]), rod([0.67, 0.46, -0.12], [0.62, 0.47, -0.19], 0.035), rod([0.71, 0.4, -0.1], [0.71, 0.33, -0.13], 0.035), rod([0.75, 0.41, -0.05], [0.77, 0.34, -0.06], 0.033));
const flip = (f) => (x, y, z) => f(-x, y, z);

/** Surface nets: one point in each cell that the surface crosses. The normals come from the shape itself, so they are perfectly smooth. */
function mesh(f, box, step, triangles) {
  const n = [0, 1, 2].map((k) => Math.ceil((box[1][k] - box[0][k]) / step) + 1), at = (i, j, k) => i + n[0] * (j + n[1] * k), v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f(box[0][0] + i * step, box[0][1] + j * step, box[0][2] + k * step);
  const id = new Int32Array(v.length).fill(-1), pos = [], idx = [], corner = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]), edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const d = corner.map(([a, b, c]) => v[at(i + a, j + b, k + c)]); if (d.every((x) => x > 0) || d.every((x) => x <= 0)) continue; let s = [0, 0, 0], m = 0;
    for (const [a, b] of edges) if (d[a] > 0 !== d[b] > 0) { const t = d[a] / (d[a] - d[b]); for (let q = 0; q < 3; q++) s[q] += mix(corner[a][q], corner[b][q], t); m++; }
    id[at(i, j, k)] = pos.length / 3; pos.push(box[0][0] + (i + s[0] / m) * step, box[0][1] + (j + s[1] / m) * step, box[0][2] + (k + s[2] / m) * step);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const a = v[at(i, j, k)] > 0;
    for (const [d, u, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) { const b = v[at(i + d[0], j + d[1], k + d[2])] > 0; if (a === b) continue; const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => id[at(i - x * u[0] - y * w[0], j - x * u[1] - y * w[1], k - x * u[2] - y * w[2])]); idx.push(...(a ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]])); } }
  const P = new Float32Array(pos), [few] = MeshoptSimplifier.simplify(new Uint32Array(idx), P, 3, triangles * 3, 0.02, ["LockBorder"]), used = new Map(), out = [], tri = []; for (const i of few) { if (!used.has(i)) { used.set(i, out.length / 3); out.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } tri.push(used.get(i)); }
  const nor = [], e = step * 0.4; for (let i = 0; i < out.length; i += 3) { const [x, y, z] = [out[i], out[i + 1], out[i + 2]], g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = hypot(...g) || 1; nor.push(g[0] / l, g[1] / l, g[2] / l); }
  return { pos: out, nor, idx: tri };
}
const H = [[-0.75, 0.95, -0.72], [0.75, 2.2, 0.68]], B = [[-0.95, -0.05, -0.62], [0.95, 1.35, 0.62]], half = (b) => [[0, b[0][1], b[0][2]], b[1]];
const parts = [["head", head, H, 0.018, 4400], ["eyes", eyes, H, 0.02, 700], ["pupils", pupils, H, 0.011, 500], ["shine", shine, H, 0.0085, 240], ["lips", lips, H, 0.014, 1100], ["shirt", shirt, B, 0.02, 2800], ["shorts", shorts, B, 0.024, 1300], ["legR", leg, half(B), 0.014, 700], ["legL", flip(leg), [[-0.95, B[0][1], B[0][2]], [0, B[1][1], B[1][2]]], 0.014, 700], ["armR", arm, half(B), 0.015, 800], ["armL", flip(arm), [[-0.95, B[0][1], B[0][2]], [0, B[1][1], B[1][2]]], 0.015, 800]]
  .map(([name, f, box, step, n]) => { const m = mesh(f, box, step, n); console.log(name, m.pos.length / 3, "points", m.idx.length / 3, "triangles"); return { name, ...m }; });
/** An ink line on a surface: the points are pushed onto the shape, and a thin tube follows them. */
function ink(name, f, pts, r) {
  const on = pts.map((p) => { let q = [...p]; for (let i = 0; i < 24; i++) { const e = 0.004, g = [f(q[0] + e, q[1], q[2]) - f(q[0] - e, q[1], q[2]), f(q[0], q[1] + e, q[2]) - f(q[0], q[1] - e, q[2]), f(q[0], q[1], q[2] + e) - f(q[0], q[1], q[2] - e)], l = hypot(...g) || 1, d = f(...q); q = q.map((c, k) => c - (g[k] / l) * d * 0.8); } return q; });
  const pos = [], nor = [], idx = [], S = 6; on.forEach((p, i) => { const a = on[max(0, i - 1)], b = on[min(on.length - 1, i + 1)], t = [0, 1, 2].map((k) => b[k] - a[k]), l = hypot(...t), T = t.map((c) => c / l), u0 = abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], U = [T[1] * u0[2] - T[2] * u0[1], T[2] * u0[0] - T[0] * u0[2], T[0] * u0[1] - T[1] * u0[0]], ul = hypot(...U), V = U.map((c) => c / ul), W = [T[1] * V[2] - T[2] * V[1], T[2] * V[0] - T[0] * V[2], T[0] * V[1] - T[1] * V[0]], w = r * sqrt(max(0.05, sin((PI * (i + 0.6)) / (on.length + 0.2)))); for (let s = 0; s < S; s++) { const c = cos((s / S) * 2 * PI), d = sin((s / S) * 2 * PI), m = [0, 1, 2].map((k) => V[k] * c + W[k] * d); pos.push(p[0] + m[0] * w, p[1] + m[1] * w, p[2] + m[2] * w); nor.push(...m); if (i < on.length - 1) { const q = i * S + s, n = i * S + ((s + 1) % S); idx.push(q, n, q + S, n, n + S, q + S); } } });
  return { name, pos, nor, idx };
}
const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const inks = [ink("i", head, line(22, (t) => [0.012 * sin(t * 5) - 0.03 * t * t, 2.0 - 0.42 * t, 0.12 + 0.5 * sin(t * 1.7)]), 0.0125), ink("i", lips, line(30, (t) => { const a = (t * 2 - 1) * 1.05, x = sin(a) * 0.45; return [x, face(x) + 0.018 * cos(a * 2.2), -0.3 - cos(a) * 0.36]; }), 0.0085)];
for (const s of [1, -1]) { inks.push(ink("i", head, line(16, (t) => { const a = PI * (0.98 - 0.96 * t); return [s * (eyeAt[0] + cos(a) * 0.215), eyeAt[1] + 0.065 + sin(a) * 0.085, eyeAt[2] - 0.24]; }), 0.011), ink("i", head, line(12, (t) => { const a = PI * (1.15 + 0.7 * t); return [s * (eyeAt[0] + cos(a) * 0.2), eyeAt[1] - 0.06 + sin(a) * 0.15, eyeAt[2] - 0.2]; }), 0.0075), ink("i", shirt, line(10, (t) => [s * (0.5 - 0.03 * sin(t * 3)), 1.0 - 0.2 * t, 0.42]), 0.009)); }
const all = { name: "inkHead", pos: [], nor: [], idx: [] }, body = { name: "inkBody", pos: [], nor: [], idx: [] }; inks.forEach((m) => { const t = m.pos[1] > 1.12 ? all : body, o = t.pos.length / 3; t.pos.push(...m.pos); t.nor.push(...m.nor); t.idx.push(...m.idx.map((i) => i + o)); });
const bin = pack([...parts, all, body]); fs.writeFileSync("public/world/pepe.bin", bin); console.log("pepe.bin", Math.round(bin.length / 1024), "KB");
