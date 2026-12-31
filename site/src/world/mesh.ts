// Reads the small mesh files that tools/pack.mjs writes.
import * as THREE from "three";

interface Head { name: string; n: number; i: number; mid: number[]; size: number; p: number; q: number; t: number; u?: number }
export type Parts = Record<string, THREE.BufferGeometry>;
export async function meshes(url: string): Promise<Parts> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const data = await r.arrayBuffer(), size = new DataView(data).getUint32(0, true), at = 4 + size, head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))) as Head[], out: Parts = {};
  for (const h of head) {
    const g = new THREE.BufferGeometry(), P = new Int16Array(data, at + h.p, h.n * 4), pos = new Float32Array(h.n * 3);
    for (let i = 0; i < h.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (P[i * 4 + k]! / 32767) * h.size + h.mid[k]!;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(data, at + h.q, h.n * 4), 4), 3, 0, true));
    if (h.u !== undefined) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(data, at + h.u, h.n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(h.n < 65536 ? new Uint16Array(data, at + h.t, h.i) : new Uint32Array(data, at + h.t, h.i), 1));
    out[h.name] = g;
  }
  return out;
}
