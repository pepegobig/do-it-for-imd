// Neon signs: letters of one stroke, bent from glass tubes. Small letters are 1 high, tall ones 1.7. Of the capitals there are only G and C.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Stroke = [number, number][];
const D = Math.PI / 180, arc = (cx: number, cy: number, rx: number, from: number, to: number, ry = rx): Stroke => { const n = Math.max(3, Math.ceil(Math.abs(to - from) / 14)); return Array.from({ length: n + 1 }, (_, i) => { const a = (from + ((to - from) * i) / n) * D; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; }); };
const ring = arc(0.5, 0.5, 0.5, 40, 400), hump = (x: number, w: number): Stroke => [[x, 0.45], ...arc(x + w / 2, 1 - w / 2, w / 2, 180, 0), [x + w, 0]];
/** width, then the strokes */
const FONT: Record<string, [number, ...Stroke[]]> = {
  a: [1, ring, [[1, 1], [1, 0]]], b: [1, ring, [[0, 1.7], [0, 0]]], c: [0.86, arc(0.5, 0.5, 0.5, 48, 312)], d: [1, ring, [[1, 1.7], [1, 0]]], e: [1, [[0.02, 0.5], [0.98, 0.5], ...arc(0.5, 0.5, 0.5, 8, 312)]],
  f: [0.66, [[0.78, 1.62], ...arc(0.62, 1.34, 0.32, 80, 180), [0.3, 0]], [[0, 1], [0.66, 1]]], g: [1, ring, [[1, 1], [1, -0.12], ...arc(0.55, -0.12, 0.45, 0, -150)]], h: [0.92, [[0, 1.7], [0, 0]], hump(0, 0.92)], i: [0.06, [[0.03, 1], [0.03, 0]], arc(0.03, 1.42, 0.05, 0, 360)],
  k: [0.8, [[0, 1.7], [0, 0]], [[0.74, 1], [0, 0.36]], [[0.26, 0.58], [0.8, 0]]], l: [0.06, [[0.03, 1.7], [0.03, 0]]], m: [1.44, [[0, 1], [0, 0]], hump(0, 0.72), hump(0.72, 0.72)], n: [0.92, [[0, 1], [0, 0]], hump(0, 0.92)], o: [1, ring], p: [1, ring, [[0, 1], [0, -0.62]]],
  r: [0.62, [[0, 1], [0, 0]], [[0, 0.5], ...arc(0.42, 0.56, 0.42, 172, 62)]], s: [0.74, [...arc(0.37, 0.745, 0.255, 40, 262), ...arc(0.37, 0.255, 0.255, 82, -140)]], t: [0.66, [[0.3, 1.5], [0.3, 0.3], ...arc(0.58, 0.3, 0.28, 180, 285)], [[0, 1], [0.66, 1]]], u: [0.92, [[0, 1], [0, 0.46], ...arc(0.46, 0.46, 0.46, 180, 360), [0.92, 1]], [[0.92, 1], [0.92, 0]]],
  v: [0.9, [[0, 1], [0.45, 0], [0.9, 1]]], w: [1.4, [[0, 1], [0.35, 0], [0.7, 0.86], [1.05, 0], [1.4, 1]]], y: [0.9, [[0, 1], [0.47, 0.02]], [[0.9, 1], [0.24, -0.56]]], G: [1.62, [...arc(0.85, 0.85, 0.85, 42, 360), [1.0, 0.85]]], C: [1.5, arc(0.85, 0.85, 0.85, 46, 314)], "4": [1.02, [[0.74, 0], [0.74, 1.62], [0, 0.48], [1.02, 0.48]]], " ": [0.55], ">": [0.6, [[0, 1], [0.6, 0.5], [0, 0]]], "<": [0.6, [[0.6, 1], [0, 0.5], [0.6, 0]]], "!": [0.06, [[0.03, 1.7], [0.03, 0.5]], arc(0.03, 0.05, 0.05, 0, 360)],
};
export interface Neon { root: THREE.Group; wide: number; light: (power: number) => void; paint: (color: number) => void }
/** A sign in the plane z = 0, centred, with small letters of `size` metres. */
export function neon(text: string, size: number, color: number, power = 5): Neon {
  const gap = 0.3; let x = 0; const strokes: Stroke[] = [];
  for (const ch of text) { const [w, ...lines] = FONT[ch] ?? FONT[" "]!; for (const l of lines) strokes.push(l.map(([a, b]) => [a + x, b])); x += w + gap; }
  x -= gap; const root = new THREE.Group(), tubes: THREE.BufferGeometry[] = [], mounts: THREE.BufferGeometry[] = [];
  for (const s of strokes) {
    const path = new THREE.CurvePath<THREE.Vector3>(), pts = s.map(([a, b]) => new THREE.Vector3((a - x / 2) * size, b * size, 0));
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i]!, pts[i + 1]!));
    tubes.push(new THREE.TubeGeometry(path, Math.min(60, Math.max(4, Math.ceil(path.getLength() / size / 0.07))), size * 0.052, 7)); const a = pts[0]!, b = pts.at(-1)!; for (const p of [a, b]) { tubes.push(new THREE.SphereGeometry(size * 0.055, 8, 6).translate(p.x, p.y, p.z)); mounts.push(new THREE.CylinderGeometry(size * 0.018, size * 0.018, size * 0.3, 5).rotateX(Math.PI / 2).translate(p.x, p.y, -size * 0.17)); }
  }
  const glass = new THREE.MeshBasicMaterial({ color }), tone = new THREE.Color(color);
  // the light on the wall behind the tubes
  const px = 96, pad = 1.3, c = document.createElement("canvas"); c.width = Math.min(2048, Math.round((x + pad * 2) * px)); c.height = Math.round((2.3 + pad * 2) * px); const g = c.getContext("2d")!, k = c.width / (x + pad * 2); g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#fff"; g.shadowColor = "#fff";
  for (const [blur, alpha, wide] of [[k * 0.75, 0.5, 0.22], [k * 0.3, 0.5, 0.12]] as const) { g.shadowBlur = blur; g.globalAlpha = alpha; g.lineWidth = wide * k; for (const s of strokes) { g.beginPath(); s.forEach(([a, b], i) => { const u = (a + pad) * k, v = c.height - (b + 0.6 + pad) * k; if (i) g.lineTo(u, v); else g.moveTo(u, v); }); g.stroke(); } }
  const map = new THREE.CanvasTexture(c), glow = new THREE.MeshBasicMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), back = new THREE.Mesh(new THREE.PlaneGeometry((x + pad * 2) * size, (2.3 + pad * 2) * size).translate(0, (0.55) * size, -size * 0.3), glow);
  root.add(new THREE.Mesh(mergeGeometries(tubes.map((t) => t.toNonIndexed())), glass), new THREE.Mesh(mergeGeometries(mounts.map((t) => t.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.5 })), back);
  const light = (p: number) => { glass.color.copy(tone).multiplyScalar(0.12 + p * power).addScalar(p * power * 0.12); glow.color.copy(tone).multiplyScalar(p * 0.5); }; light(1);
  return { root, wide: x * size, light, paint: (n) => { tone.set(n); light(1); } };
}
