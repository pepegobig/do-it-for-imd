// Sculpting with math shapes (signed distances), for the figures of the front page: pepe.mjs and adam.mjs.
import { MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready;
const { hypot, min, max, abs, sqrt, sin, cos, PI } = Math;
export const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => max(a, min(b, v)), blend = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); }; // a soft union
export const ball = (c, r) => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = hypot(a, b, d), g = hypot(a / r[0], b / r[1], d / r[2]); return g < 1e-9 ? -min(...r) : (k * (k - 1)) / g; };
export const rod = (a, b, ra, rb = ra) => (x, y, z) => { const p = [x - a[0], y - a[1], z - a[2]], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1); return hypot(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - mix(ra, rb, t); };
export const both = (f) => (x, y, z) => f(abs(x), y, z), soft = (k, ...f) => (x, y, z) => f.reduce((m, g, i) => (i ? blend(m, g(x, y, z), k) : g(x, y, z)), 0), cut = (f, g) => (x, y, z) => max(f(x, y, z), -g(x, y, z)), inside = (f, g) => (x, y, z) => max(f(x, y, z), g(x, y, z));
export const chain = (pts, r) => { const rods = pts.slice(1).map((p, i) => rod(pts[i], p, r)); return (x, y, z) => min(...rods.map((f) => f(x, y, z))); };
/** Surface nets: one point in each cell that the surface crosses. The normals come from the shape itself, so they are perfectly smooth. */
export function mesh(f, box, step, triangles) {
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
/** An ink line on a surface: the points are pushed onto the shape, and a thin tube follows them. */
export function ink(name, f, pts, r) {
  const on = pts.map((p) => { let q = [...p]; for (let i = 0; i < 24; i++) { const e = 0.004, g = [f(q[0] + e, q[1], q[2]) - f(q[0] - e, q[1], q[2]), f(q[0], q[1] + e, q[2]) - f(q[0], q[1] - e, q[2]), f(q[0], q[1], q[2] + e) - f(q[0], q[1], q[2] - e)], l = hypot(...g) || 1, d = f(...q); q = q.map((c, k) => c - (g[k] / l) * d * 0.8); } return q; });
  const pos = [], nor = [], idx = [], S = 6; on.forEach((p, i) => { const a = on[max(0, i - 1)], b = on[min(on.length - 1, i + 1)], t = [0, 1, 2].map((k) => b[k] - a[k]), l = hypot(...t), T = t.map((c) => c / l), u0 = abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], U = [T[1] * u0[2] - T[2] * u0[1], T[2] * u0[0] - T[0] * u0[2], T[0] * u0[1] - T[1] * u0[0]], ul = hypot(...U), V = U.map((c) => c / ul), W = [T[1] * V[2] - T[2] * V[1], T[2] * V[0] - T[0] * V[2], T[0] * V[1] - T[1] * V[0]], w = r * sqrt(max(0.05, sin((PI * (i + 0.6)) / (on.length + 0.2)))); for (let s = 0; s < S; s++) { const c = cos((s / S) * 2 * PI), d = sin((s / S) * 2 * PI), m = [0, 1, 2].map((k) => V[k] * c + W[k] * d); pos.push(p[0] + m[0] * w, p[1] + m[1] * w, p[2] + m[2] * w); nor.push(...m); if (i < on.length - 1) { const q = i * S + s, n = i * S + ((s + 1) % S); idx.push(q, n, q + S, n, n + S, q + S); } } });
  return { name, pos, nor, idx };
}
export const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
