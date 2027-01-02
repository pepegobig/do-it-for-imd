// Works out how light bounces through the two places: a light map for the slabs and a grid of light probes for everything that moves.
// The light of the sun itself stays out, because the game draws it with moving shadows. What the sun sends around corners is in.
// node --experimental-strip-types tools/bake.mjs <folder with the downloads> [arena-noon ...] [--rays 192]
import fs from "node:fs"; import path from "node:path"; import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"; import sharp from "sharp";
import { LIGHTS, NORMALS, PAD, corner, faces, place, probes } from "../src/places.ts"; import { BARE, SKINS } from "../src/skins.ts";
const means = JSON.parse(fs.readFileSync(new URL("../src/means.json", import.meta.url)));

/** The sky picture as a small map of radiance, without the disc of the sun. */
function sky(file) {
  const b = fs.readFileSync(file); let at = 0; const line = () => { let s = ""; while (b[at] !== 10) s += String.fromCharCode(b[at++]); at++; return s; }; while (line() !== ""); const [, H, , W] = line().split(" ").map((v) => +v || 0), OW = 64, OH = 32, out = new Float32Array(OW * OH * 3), scan = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) { at += 4; for (let c = 0; c < 4; c++) { let x = 0; while (x < W) { const n = b[at++]; if (n > 128) { const v = b[at++]; for (let k = 0; k < n - 128; k++) scan[c * W + x++] = v; } else for (let k = 0; k < n; k++) scan[c * W + x++] = b[at++]; } }
    for (let x = 0; x < W; x++) { const e = scan[3 * W + x] ? 2 ** (scan[3 * W + x] - 136) : 0, o = (Math.floor((y * OH) / H) * OW + Math.floor((x * OW) / W)) * 3; for (let c = 0; c < 3; c++) out[o + c] += (Math.min(6, scan[c * W + x] * e) * OW * OH) / (W * H); } }
  return { map: out, W: OW, H: OH };
}
function setup(key, folder) {
  const [id] = key.split("-"), P = place(id), L = LIGHTS[key], F = faces(P), boxes = [], lamps = [], albedo = [];
  const add = (p, s, rgb, slab, glow) => { boxes.push(p[0] - s[0] / 2, p[1] - s[1] / 2, p[2] - s[2] / 2, p[0] + s[0] / 2, p[1] + s[1] / 2, p[2] + s[2] / 2); albedo.push({ rgb, slab, glow }); };
  P.slabs.forEach((s, i) => {
    if (s.light) { if (s.s[1] <= 0.03) { lamps.push({ p: [s.p[0], s.p[1] - 0.03, s.p[2]], area: s.s[0] * s.s[2], w: s.s[0], d: s.s[2], l: s.light.map((v) => v * L.lamps) }); return; } add(s.p, s.s, [0, 0, 0], i, s.light); return; }
    if (!s.draw || !s.baked) return; const m = SKINS[s.skin], k = m ? (m.plain ? [1, 1, 1] : means[s.skin]) : BARE[s.skin]; add(s.p, s.s, s.tint.map((v, c) => Math.min(0.9, v * k[c])), i, null);
  });
  for (const t of P.things) if (t.box) { const q = Math.abs(Math.sin(t.yaw)) > 0.7, [w, h, d] = t.box.map((v) => v * (t.size ?? 1)); add([t.x, t.y + h / 2, t.z], q ? [d, h, w] : [w, h, d], [t.shade ?? 0.25, t.shade ?? 0.25, t.shade ?? 0.25], -1, null); }
  const side = new Int32Array(P.slabs.length * 6).fill(-1); F.list.forEach((f, i) => { side[f.slab * 6 + f.side] = i; });
  return { P, L, F, boxes: new Float32Array(boxes), albedo, lamps, side, sky: sky(`${folder}/${L.picture === "day" ? "derelict_airfield_02" : "zwartkops_straight_sunset"}/light.hdr`), tree: tree(boxes) };
}
/** A tree of boxes: [min, max] for each node, children or a leaf with one box. */
function tree(b) {
  const nodes = [], build = (ids) => { const me = nodes.length; const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; for (const i of ids) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b[i * 6 + k]); hi[k] = Math.max(hi[k], b[i * 6 + 3 + k]); } const n = { lo, hi, leaf: ids.length === 1 ? ids[0] : -1, right: 0 }; nodes.push(n); if (ids.length === 1) return me; const e = [0, 1, 2].sort((p, q) => hi[q] - lo[q] - (hi[p] - lo[p]))[0]; ids.sort((p, q) => b[p * 6 + e] + b[p * 6 + 3 + e] - b[q * 6 + e] - b[q * 6 + 3 + e]); const m = ids.length >> 1; build(ids.slice(0, m)); n.right = build(ids.slice(m)); return me; };
  build([...Array(b.length / 6).keys()]); const f = new Float32Array(nodes.length * 6), g = new Int32Array(nodes.length * 2); nodes.forEach((n, i) => { f.set([...n.lo, ...n.hi], i * 6); g[i * 2] = n.leaf; g[i * 2 + 1] = n.right; }); return { f, g };
}
const stack = new Int32Array(64); let hitBox = -1, hitAxis = 0, hitT = 0;
function trace(T, ox, oy, oz, dx, dy, dz, max) {
  const { f, g } = T, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = max, found = -1, axis = 0; stack[sp++] = 0;
  while (sp) { const n = stack[--sp], o = n * 6; let a = (f[o] - ox) * ix, b = (f[o + 3] - ox) * ix, x0 = a < b ? a : b, x1 = a < b ? b : a; a = (f[o + 1] - oy) * iy; b = (f[o + 4] - oy) * iy; const y0 = a < b ? a : b, y1 = a < b ? b : a; a = (f[o + 2] - oz) * iz; b = (f[o + 5] - oz) * iz; const z0 = a < b ? a : b, z1 = a < b ? b : a;
    const near = x0 > y0 ? (x0 > z0 ? x0 : z0) : y0 > z0 ? y0 : z0, far = x1 < y1 ? (x1 < z1 ? x1 : z1) : y1 < z1 ? y1 : z1; if (near > far || far < 0 || near >= best) continue; const leaf = g[n * 2]; if (leaf < 0) { stack[sp++] = n + 1; stack[sp++] = g[n * 2 + 1]; continue; } if (near > 1e-4) { best = near; found = leaf; axis = near === x0 ? 0 : near === y0 ? 1 : 2; } }
  hitBox = found; hitAxis = axis; hitT = best; return found >= 0;
}
const inside = (S, x, y, z) => { const b = S.boxes; for (let i = 0; i < b.length; i += 6) if (x > b[i] && y > b[i + 1] && z > b[i + 2] && x < b[i + 3] && y < b[i + 4] && z < b[i + 5]) return true; return false; };
/** What comes back from a direction: sky, a lamp face or a lit surface. map holds the light on every texel, the sun included. */
function seen(S, map, ox, oy, oz, dx, dy, dz, out, mean) {
  if (!trace(S.tree, ox, oy, oz, dx, dy, dz, 400)) { const k = S.sky, u = (Math.atan2(dz, dx) / (2 * Math.PI) + 0.5) * k.W, v = (Math.acos(Math.max(-1, Math.min(1, dy))) / Math.PI) * k.H, o = ((v | 0) * k.W + (u | 0) % k.W) * 3; for (let c = 0; c < 3; c++) out[c] = k.map[o + c] * S.L.sky[c]; return; }
  const a = S.albedo[hitBox]; if (a.glow) { for (let c = 0; c < 3; c++) out[c] = a.glow[c]; return; } if (a.slab < 0) { for (let c = 0; c < 3; c++) out[c] = a.rgb[c] * mean[c] * 0.3183; return; }
  const o = hitBox * 6, b = S.boxes, x = ox + dx * hitT, y = oy + dy * hitT, z = oz + dz * hitT, neg = hitAxis === 0 ? dx > 0 : hitAxis === 1 ? dy > 0 : dz > 0, side = hitAxis * 2 + (neg ? 1 : 0), fi = S.side[a.slab * 6 + side]; if (fi < 0) { out[0] = out[1] = out[2] = 0; return; } const fx = (x - b[o]) / (b[o + 3] - b[o]), fy = (y - b[o + 1]) / (b[o + 4] - b[o + 1]), fz = (z - b[o + 2]) / (b[o + 5] - b[o + 2]), u = side === 0 ? 1 - fz : side === 1 ? fz : side === 5 ? 1 - fx : fx, v = side === 2 ? 1 - fz : side === 3 ? fz : fy, F = S.F.list[fi], t = ((F.y + Math.min(F.h - 1, (v * F.h) | 0)) * S.F.size[0] + F.x + Math.min(F.w - 1, (u * F.w) | 0)) * 3;
  for (let c = 0; c < 3; c++) out[c] = a.rgb[c] * map[t + c] * 0.3183;
}
function lampLight(S, x, y, z, n, out, n4) { // light that comes straight from the lamps, each seen from several points
  for (const l of S.lamps) for (let i = 0; i < n4; i++) for (let j = 0; j < n4; j++) { const px = l.p[0] + ((i + Math.random()) / n4 - 0.5) * l.w - x, py = l.p[1] - y, pz = l.p[2] + ((j + Math.random()) / n4 - 0.5) * l.d - z, d2 = px * px + py * py + pz * pz, d = Math.sqrt(d2); if (py <= 0 || d > 34) continue; const cos = n ? (px * n[0] + py * n[1] + pz * n[2]) / d : 1; if (cos <= 0) continue; if (trace(S.tree, x, y, z, px / d, py / d, pz / d, d - 0.01)) continue; const e = (l.area * (py / d) * cos) / d2 / (n4 * n4); for (let c = 0; c < 3; c++) out[c] += l.l[c] * e; if (out.length > 3) { const w = [px / d, py / d, pz / d]; for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out[3 + c * 3 + k] += l.l[c] * e * w[k]; } }
}
function texel(S, f, i, j, r) { const s = S.P.slabs[f.slab], p = corner(s, f.side, (i + 0.5) / f.w, (j + 0.5) / f.h), n = NORMALS[f.side]; r[0] = p[0] + n[0] * 0.008; r[1] = p[1] + n[1] * 0.008; r[2] = p[2] + n[2] * 0.008; return n; }

if (!isMainThread) {
  const S = setup(workerData.key, workerData.folder), W = S.F.size[0], sun = new Float32Array(workerData.sun), lamp = new Float32Array(workerData.lamp), got = new Float32Array(workerData.got), map = new Float32Array(workerData.map), bad = new Uint8Array(workerData.bad), p = [0, 0, 0], o = [0, 0, 0];
  parentPort.on("message", (m) => {
    for (let k = m.part; k < S.F.list.length; k += m.of) {
      const f = S.F.list[k]; for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
        const t = (f.y + j) * W + f.x + i, n = texel(S, f, i, j, p); if (m.do === "direct") { if (inside(S, p[0], p[1], p[2])) { bad[t] = 1; continue; } const c = n[0] * S.L.to[0] + n[1] * S.L.to[1] + n[2] * S.L.to[2]; if (c > 0 && !trace(S.tree, p[0], p[1], p[2], ...S.L.to, 400)) for (let q = 0; q < 3; q++) sun[t * 3 + q] = S.L.sun[q] * c; const e = [0, 0, 0]; lampLight(S, p[0], p[1], p[2], n, e, 2); lamp.set(e, t * 3); continue; }
        if (bad[t]) continue; const a = n[1] ? [1, 0, 0] : [0, 1, 0], bx = a[1] * n[2] - a[2] * n[1], by = a[2] * n[0] - a[0] * n[2], bz = a[0] * n[1] - a[1] * n[0], cx = n[1] * bz - n[2] * by, cy = n[2] * bx - n[0] * bz, cz = n[0] * by - n[1] * bx, N = Math.round(Math.sqrt(m.rays)); let r = 0, g = 0, b = 0; const ju = Math.random(), jv = Math.random();
        for (let u = 0; u < N; u++) for (let v = 0; v < N; v++) { const q = Math.sqrt((u + Math.random()) / N), h = ((v + Math.random() * 0.9 + jv) / N) * 6.28318, x = q * Math.cos(h), y = q * Math.sin(h), z = Math.sqrt(1 - q * q); seen(S, map, p[0], p[1], p[2], bx * x + cx * y + n[0] * z, by * x + cy * y + n[1] * z, bz * x + cz * y + n[2] * z, o, m.mean); r += o[0]; g += o[1]; b += o[2]; } void ju; const e = Math.PI / (N * N); got[t * 3] = r * e; got[t * 3 + 1] = g * e; got[t * 3 + 2] = b * e;
      }
    }
    parentPort.postMessage("done");
  });
  parentPort.postMessage("ready");
} else {
  const args = process.argv.slice(2), ri = args.indexOf("--rays"), rays = ri < 0 ? 196 : +args.splice(ri, 2)[1], [folder, ...want] = args, out = path.resolve("../games/crash-yard/assets"); fs.mkdirSync(out, { recursive: true });
  for (const key of want.length ? want : Object.keys(LIGHTS)) {
    const t0 = Date.now(), S = setup(key, folder), [W, H] = S.F.size, shared = (n, b = 4) => new SharedArrayBuffer(n * b), d = { key, folder, sun: shared(W * H * 3), lamp: shared(W * H * 3), got: shared(W * H * 3), map: shared(W * H * 3), bad: shared(W * H, 1) }, crew = [0, 1].map(() => new Worker(new URL(import.meta.url), { workerData: d, execArgv: ["--experimental-strip-types", "--no-warnings"] }));
    const all = (m) => Promise.all(crew.map((w, part) => new Promise((ok, no) => { w.once("message", ok); w.once("error", no); if (m) w.postMessage({ ...m, part, of: crew.length }); }))); await all(); await all({ do: "direct" });
    const sun = new Float32Array(d.sun), lamp = new Float32Array(d.lamp), got = new Float32Array(d.got), map = new Float32Array(d.map), bad = new Uint8Array(d.bad), good = S.F.list.reduce((n, f) => n + f.w * f.h, 0), mean = [0, 0, 0], sum = () => { mean.fill(0); for (let i = 0; i < map.length; i++) { map[i] = sun[i] + lamp[i] + got[i]; mean[i % 3] += map[i] / good; } }; sum();
    for (const n of [36, 49, rays]) { await all({ do: "gather", rays: n, mean: [...mean] }); if (n === rays) { // smooth the noise within each face
        const copy = new Float32Array(got); for (const f of S.F.list) for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) { const t = (f.y + j) * W + f.x + i; if (bad[t]) continue; let w = 0; const a = [0, 0, 0]; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { if (i + x < 0 || j + y < 0 || i + x >= f.w || j + y >= f.h) continue; const q = t + y * W + x; if (bad[q]) continue; const k = (x ? 1 : 2) * (y ? 1 : 2); w += k; for (let c = 0; c < 3; c++) a[c] += copy[q * 3 + c] * k; } for (let c = 0; c < 3; c++) got[t * 3 + c] = a[c] / w; } } sum(); }
    for (const w of crew) await w.terminate();
    // Probes: light from all sides, split into an even part and a direction.
    const G = probes(S.P), [nx, ny, nz] = G.n, cells = nx * ny * nz, sh = new Float32Array(cells * 12), dead = new Uint8Array(cells), o3 = [0, 0, 0], NR = 400;
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (z * ny + y) * nx + x, p = [G.from[0] + G.step[0] * Math.max(0.12, Math.min(nx - 1.12, x)), G.from[1] + G.step[1] * y, G.from[2] + G.step[2] * Math.max(0.12, Math.min(nz - 1.12, z))]; if (inside(S, ...p)) { dead[i] = 1; continue; } const a = new Float64Array(12); for (let r = 0; r < NR; r++) { const c = 1 - (2 * (r + 0.5)) / NR, s = Math.sqrt(1 - c * c), h = r * 2.39996, w = [s * Math.cos(h), c, s * Math.sin(h)]; seen(S, map, ...p, ...w, o3, mean); for (let k = 0; k < 3; k++) { a[k * 4] += (Math.PI / NR) * o3[k]; for (let q = 0; q < 3; q++) a[k * 4 + 1 + q] += ((2 * Math.PI) / NR) * o3[k] * w[q]; } } const l = new Array(12).fill(0); lampLight(S, ...p, null, l, 1); for (let k = 0; k < 3; k++) { a[k * 4] += l[k] * 0.25; for (let q = 0; q < 3; q++) a[k * 4 + 1 + q] += l[3 + k * 3 + q] * 0.5; } sh.set(a, i * 12); }
    for (let turn = 0; turn < 6; turn++) { const was = new Uint8Array(dead); for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = (z * ny + y) * nx + x; if (!was[i]) continue; let n = 0; const a = new Float64Array(12); for (const [q, w, e] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = x + q, Y = y + w, Z = z + e; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue; const j = (Z * ny + Y) * nx + X; if (was[j]) continue; n++; for (let k = 0; k < 12; k++) a[k] += sh[j * 12 + k]; } if (n) { dead[i] = 0; for (let k = 0; k < 12; k++) sh[i * 12 + k] = a[k] / n; } } }
    const half = (v) => { const f = new Float32Array([v]), u = new Uint32Array(f.buffer)[0], s = (u >> 16) & 0x8000, e = ((u >> 23) & 255) - 112, m = (u >> 13) & 1023; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | m; }, bin = new Uint16Array(cells * 12); for (let c = 0; c < 3; c++) for (let i = 0; i < cells; i++) for (let k = 0; k < 4; k++) bin[(c * cells + i) * 4 + k] = half(sh[i * 12 + c * 4 + k]); fs.writeFileSync(`${out}/probes-${key}.bin`, Buffer.from(bin.buffer));
    // The map without the sun. Texels inside other slabs and the gaps between the fields take the value of a neighbour.
    const val = new Float32Array(W * H * 3), ok = new Uint8Array(W * H); for (const f of S.F.list) for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) { const t = (f.y + j) * W + f.x + i; if (bad[t]) continue; ok[t] = 1; for (let c = 0; c < 3; c++) val[t * 3 + c] = lamp[t * 3 + c] + got[t * 3 + c]; }
    for (let n = 0; n < 12; n++) { const was = new Uint8Array(ok); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = y * W + x; if (was[t]) continue; let k = 0; const a = [0, 0, 0]; for (const [q, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + q, Y = y + w; if (X < 0 || Y < 0 || X >= W || Y >= H || !was[Y * W + X]) continue; k++; for (let c = 0; c < 3; c++) a[c] += val[(Y * W + X) * 3 + c]; } if (k) { ok[t] = 1; for (let c = 0; c < 3; c++) val[t * 3 + c] = a[c] / k; } } }
    const tops = Float32Array.from(val).sort(), max = Math.max(0.05, tops[Math.floor(tops.length * 0.9992)]), px = Buffer.alloc(W * H * 3); for (let i = 0; i < val.length; i++) { const v = Math.min(1, val[i] / max); px[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) + Math.random() * 0.8 - 0.4); }
    const webp = await sharp(px, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 92, effort: 5, smartSubsample: true }).toBuffer(); fs.writeFileSync(`${out}/light-${key}.webp`, webp); const note = new URL("../src/maxima.json", import.meta.url), all2 = fs.existsSync(note) ? JSON.parse(fs.readFileSync(note)) : {}; all2[key] = +max.toFixed(3); fs.writeFileSync(note, JSON.stringify(all2) + "\n");
    console.log(key, `${W}x${H}`, "texels", good, "buried", bad.reduce((n, v) => n + v, 0), "mean light", mean.map((v) => v.toFixed(2)).join(" "), "max", max.toFixed(2), Math.round(webp.length / 1024), "KB,", Math.round((Date.now() - t0) / 1000), "s");
  }
}
