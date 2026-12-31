// Signs that are painted on a canvas: the road sign with the pot, the marquees, small plates.
import * as THREE from "three";

export const DISPLAY = '"Dela Gothic One", sans-serif', TEXT = '"Familjen Grotesk Variable", sans-serif', HAND = '"Sniglet", sans-serif';
export interface Paint { map: THREE.CanvasTexture; draw: (paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) => void }
export function canvas(w: number, h: number): Paint {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!, map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map, draw: (paint) => { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); paint(x, w, h); map.needsUpdate = true; } };
}
export const round = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
/** The largest letters that fit. */
export function fit(c: CanvasRenderingContext2D, text: string, face: string, most: number, wide: number) { let s = most; do c.font = `${s}px ${face}`; while (c.measureText(text).width > wide && (s -= 2) > 8); return s; }

const post = (h: number, r = 0.055) => new THREE.CylinderGeometry(r, r, h, 10).translate(0, h / 2, 0);
export const STEEL = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: 0.75, roughness: 0.42 });
/** A board on posts in the ground. `lit` lets it be read in the dark, like the foil of a road sign in the light of a car. */
export function board(w: number, h: number, foot: number, paint: Paint, { posts = 2, lit = 0.55, back = 0x7d868b, edge = 0.05 } = {}) {
  const root = new THREE.Group(), front = new THREE.MeshStandardMaterial({ map: paint.map, emissiveMap: paint.map, emissive: 0xffffff, emissiveIntensity: lit, roughness: 0.45, transparent: true, alphaTest: 0.5 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, foot + h / 2, edge / 2 + 0.004), front), rear = new THREE.Mesh(new THREE.BoxGeometry(w * 0.985, h * 0.98, edge).translate(0, foot + h / 2, 0), new THREE.MeshStandardMaterial({ color: back, metalness: 0.4, roughness: 0.6 }));
  root.add(face, rear); for (let i = 0; i < posts; i++) { const p = new THREE.Mesh(post(foot + h * 0.9), STEEL); p.position.set(posts === 1 ? 0 : (i - 0.5) * w * 0.62, 0, -edge / 2 - 0.07); p.castShadow = true; root.add(p); } rear.castShadow = true; return { root, face, front };
}
/** A row of small bulbs around a marquee. They run around, one after the other. */
export function bulbs(w: number, h: number, y: number, color: number) {
  const n = Math.round((w + h) * 2 / 0.24), at: [number, number][] = []; for (let i = 0; i < n; i++) { let d = (i / n) * (w + h) * 2; const p: [number, number] = d < w ? [d - w / 2, h / 2] : (d -= w) < h ? [w / 2, h / 2 - d] : (d -= h) < w ? [w / 2 - d, -h / 2] : [-w / 2, d - w - h / 2]; at.push(p); }
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), n), m = new THREE.Matrix4(), c = new THREE.Color(); at.forEach(([x, v], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y + v, 0.07)));
  return { mesh, run: (t: number) => { for (let i = 0; i < n; i++) mesh.setColorAt(i, c.set(color).multiplyScalar((i + Math.floor(t * 7)) % 4 === 0 ? 4.5 : 0.7)); mesh.instanceColor!.needsUpdate = true; } };
}
/** A small plate that counts, next to a toy. */
export class Plate { private paint: Paint = canvas(512, 256); readonly root: THREE.Group; private was = ""; constructor(foot = 0.72) { this.root = board(0.92, 0.46, foot, this.paint, { posts: 1, lit: 0.75, back: 0x2a2d33, edge: 0.03 }).root; }
  say(big: string, small: string, color = "#ffcf6b") { const key = big + small; if (key === this.was) return; this.was = key; this.paint.draw((c, w, h) => { c.fillStyle = "#14161b"; c.beginPath(); c.roundRect(4, 4, w - 8, h - 8, 26); c.fill(); c.strokeStyle = color; c.lineWidth = 6; c.stroke(); c.textAlign = "center"; c.fillStyle = color; fit(c, big, DISPLAY, 74, w - 60); c.fillText(big, w / 2, 122); c.fillStyle = "#dfe5e8"; fit(c, small, TEXT, 38, w - 60); c.fillText(small, w / 2, 192); }); } }
