// A tiny file for meshes: a JSON head, then positions (16 bit), normals (8 bit), texture places (16 bit) and triangles of each part.
// src/world/mesh.ts reads it. The site's security rules allow no WebAssembly, so the usual compressed formats do not work here.
export function pack(parts) {
  const head = [], bufs = []; let at = 0; const add = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4, from = at; bufs.push(b, Buffer.alloc(pad)); at += b.length + pad; return from; };
  for (const { name, pos, nor, uv, idx } of parts) {
    const n = pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
    const mid = lo.map((l, k) => (l + hi[k]) / 2), size = Math.max(...lo.map((l, k) => (hi[k] - l) / 2)) || 1, P = new Int16Array(n * 4), N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { P[i * 4 + k] = Math.round(((pos[i * 3 + k] - mid[k]) / size) * 32767); N[i * 4 + k] = Math.round(nor[i * 3 + k] * 127); }
    const h = { name, n, i: idx.length, mid, size, p: add(P), q: add(N), t: add(n < 65536 ? new Uint16Array(idx) : new Uint32Array(idx)) }; if (uv) { const T = new Float32Array(uv); h.u = add(T); } head.push(h);
  }
  const text = Buffer.from(JSON.stringify(head)), pad = (4 - (text.length % 4)) % 4, first = Buffer.alloc(4); first.writeUInt32LE(text.length + pad); return Buffer.concat([first, text, Buffer.alloc(pad, 32), ...bufs]);
}
