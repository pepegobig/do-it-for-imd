// The ghost ships: scans of real 17th-century ships that glow, burn away in the beam, sink, break on the rocks, or dive.
import * as THREE from "three"; import type { GLTF } from "three/addons/loaders/GLTFLoader.js"; import type { ShipKind } from "./levels.ts"; import type { Ship } from "./sim.ts"; import type { Swell } from "./ocean.ts"; import type { Sparks } from "./effects.ts"; import { type Ghost, light, place, U } from "./shared.ts";

interface Build { file: string; scale: number; turn: number; tint: number; glow: number; lanterns: [number, number, number][]; long: number; high: number }
export const BUILD: Record<ShipKind, Build> = {
  sloop: { file: "dutch_ship_medium", scale: 1.32, turn: -Math.PI / 2, tint: 0x7fe6c4, glow: 1.15, lanterns: [[0, 9.3, -10.4]], long: 24, high: 23 },
  cutter: { file: "dutch_ship_medium", scale: 1.04, turn: -Math.PI / 2, tint: 0x86c6ff, glow: 1.4, lanterns: [[0, 9.3, -10.4]], long: 24, high: 23 },
  galleon: { file: "dutch_ship_large_01", scale: 1.5, turn: -Math.PI / 2, tint: 0xa79bff, glow: 1.2, lanterns: [[-1.6, 13.2, -13.6], [1.6, 13.2, -13.6]], long: 34, high: 30 },
  phantom: { file: "dutch_ship_large_02", scale: 1.2, turn: 0, tint: 0xd6ecff, glow: 1.6, lanterns: [], long: 34, high: 30 },
  captain: { file: "ship_pinnace", scale: 1.75, turn: 0, tint: 0xff5636, glow: 1.6, lanterns: [[0, 14.4, -19], [-2.6, 13.4, -18.4], [2.6, 13.4, -18.4]], long: 40, high: 32 },
};
export const FILES = [...new Set(Object.values(BUILD).map((b) => b.file))];
export const metres = (r: number) => 62 + 250 * Math.max(0, r) ** 1.25;

const halo = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.12, "rgba(255,255,255,.55)"); g.addColorStop(0.4, "rgba(255,255,255,.12)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
/** A small light with a halo. `power` is brighter than white, so it glows on the picture. */
export function glow(colour: number, size: number, power: number) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: new THREE.Color(colour).multiplyScalar(power), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.scale.setScalar(size); s.renderOrder = 15; return s; }

const swell = { y: 0, sx: 0, sz: 0 }, v = new THREE.Vector3(), rnd = (a: number, b: number) => a + Math.random() * (b - a);
export class Hull {
  readonly root = new THREE.Group(); private tilt = new THREE.Group(); private near: THREE.Object3D[] = []; private far: THREE.Object3D[] = []; readonly kind: ShipKind; private build: Build; private side = 1; private lights: THREE.Sprite[] = []; id = -1; private owed = 0; private mist = 0; private seen = 0; private pitch = 0; private roll = 0;
  readonly g: Ghost = { uBurn: { value: 0 }, uSeen: { value: 0 }, uTint: { value: new THREE.Color() }, uLit: { value: 0 }, uDeep: { value: 0 }, uHome: { value: new THREE.Matrix4() } };
  constructor(kind: ShipKind, gltf: GLTF) {
    this.kind = kind; const b = (this.build = BUILD[kind]); this.g.uTint.value.set(b.tint).lerp(new THREE.Color(0.75, 0.85, 1), kind === "captain" ? 0.06 : 0.42).multiplyScalar(b.glow); const model = gltf.scene.clone(true), made = new Map<THREE.Material, THREE.Material>(); model.rotation.y = b.turn; model.scale.setScalar(b.scale);
    model.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const old = m.material as THREE.MeshStandardMaterial, sails = old.name === "sails";
      if (!made.has(old)) { const c = old.clone(); c.name = old.name; if (sails) { c.alphaTest = 0.5; c.transparent = false; c.roughness = 0.9; } if (old.name === "rigging") c.color.setScalar(0.55); c.envMapIntensity = 0.9; made.set(old, light(c, this.g, sails ? "cloth" : "solid")); }
      m.material = made.get(old)!; m.layers.enable(1); m.layers.enable(2); let n: THREE.Object3D | null = o; while (n && !/^(near|far)-/.test(n.name)) n = n.parent; (n?.name.startsWith("far") ? this.far : this.near).push(m);
    });
    this.tilt.add(model); this.root.add(this.tilt); for (const p of b.lanterns) { const s = glow(kind === "captain" ? 0xff5a2a : b.tint, kind === "captain" ? 7 : 4.5, 5); s.position.set(...p).multiplyScalar(b.scale); this.tilt.add(s); this.lights.push(s); } this.root.visible = false;
  }
  take(s: Ship) { this.id = s.id; this.side = s.id % 2 ? 1 : -1; this.g.uBurn.value = 0; this.seen = 0; this.g.uSeen.value = 0; this.g.uDeep.value = 0; this.root.visible = true; this.owed = 0; this.pitch = this.roll = 0; }
  drop() { this.id = -1; this.root.visible = false; }
  /** A random point of the ship that the fire can come from. */
  private somewhere() { const b = this.build; return this.tilt.localToWorld(v.set(rnd(-3, 3), rnd(2, b.high * 0.75), rnd(-b.long * 0.36, b.long * 0.36)).multiplyScalar(b.scale)); }
  update(s: Ship, t: number, dt: number, sea: Swell, sparks: Sparks, wake: THREE.Vector4, calm: boolean, near = 230) {
    const b = this.build, d = metres(s.r), g = this.g; place(s.a, d, this.root.position); const to = Math.atan2(-this.root.position.x, -this.root.position.z), slant = this.side * (0.62 - 0.4 * (1 - s.r)); this.root.rotation.y = to + slant;
    const fx = Math.sin(to + slant), fz = Math.cos(to + slant), p = this.root.position, half = b.long * b.scale * 0.36; sea.at(p.x + fx * half, p.z + fz * half, t, swell); const bow = swell.y; sea.at(p.x - fx * half, p.z - fz * half, t, swell); const stern = swell.y; sea.at(p.x, p.z, t, swell); const across = swell.sx * fz - swell.sz * fx, ease = 1 - Math.exp(-dt * 2.6);
    this.pitch += (Math.atan2(bow - stern, half * 2) * -0.9 - this.pitch) * ease; this.roll += (across * 0.55 + this.side * 0.05 + Math.sin(t * 0.7 + s.id) * 0.03 - this.roll) * ease; let y = (bow + stern + swell.y * 2) / 4 - 0.4 * b.scale, pitch = this.pitch, roll = this.roll, wakeOn = s.state === "sail" ? 1 : 0; const hurt = 1 - s.hp / s.maxHp;
    let seen = s.kind === "phantom" ? 0.05 + s.lit * 0.95 + U.uFlash.value * 0.9 + (s.r < 0.16 ? 0.3 : 0) + hurt * 0.35 : 1; let burn = hurt * 0.62;
    if (s.state === "sink") { const k = s.t / 5.5; burn = Math.max(g.uBurn.value, 0.62 + 0.42 * Math.min(1, s.t / 3.2)); y -= (b.high * b.scale + 6) * k * k * 0.92; pitch += this.side * 0.75 * Math.min(1, s.t / 3.5) ** 1.5; roll += 0.5 * this.side * Math.min(1, s.t / 3); wakeOn = 0; seen = 1; }
    else if (s.state === "crash") { const k = Math.min(1, s.t / 3); y += 1.5 * Math.sin(Math.min(1, s.t * 3) * Math.PI) - 13 * k * k; roll += this.side * 0.9 * Math.min(1, s.t * 1.1) ** 0.7; pitch -= 0.22 * Math.min(1, s.t * 4); seen = 1 - Math.max(0, k - 0.45) / 0.55; }
    else if (s.state === "dive") { const down = s.t < 1.9, k = down ? s.t / 1.9 : 1 - (s.t - 1.9) / 2.1; y -= (b.high * b.scale + 10) * k * k; pitch += (down ? 0.6 : -0.55) * Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5); wakeOn = 0; seen = 1; }
    this.seen += (Math.min(1, seen) - this.seen) * (1 - Math.exp(-dt * (s.state === "crash" ? 9 : s.t < 3 && s.state === "sail" ? 1.1 : 7))); g.uSeen.value = this.seen; g.uBurn.value += (burn - g.uBurn.value) * (1 - Math.exp(-dt * 6)); g.uLit.value = s.lit;
    p.y = y; this.tilt.rotation.set(pitch, 0, roll); this.root.updateMatrixWorld(true); g.uHome.value.copy(this.tilt.matrixWorld).invert(); const close = d < near; for (const o of this.near) o.visible = close; for (const o of this.far) o.visible = !close;
    const flicker = 0.8 + 0.2 * Math.sin(t * 13 + s.id) * Math.sin(t * 7.3); for (const l of this.lights) { l.material.opacity = this.seen * flicker * (s.state === "sink" ? Math.max(0, 1 - s.t) : 1); }
    wake.set(p.x, p.z, fx, fz); const fire = (s.state === "sail" ? s.lit * (0.35 + hurt) : s.state === "sink" ? Math.max(0, 1.6 - s.t * 0.35) : 0) * (calm ? 0.4 : 1); this.owed += dt * 46 * fire * b.scale;
    for (; this.owed > 1; this.owed--) { const q = this.somewhere(); if (q.y < 0) continue; sparks.add({ x: q.x, y: q.y, z: q.z, vx: rnd(-2, 2), vy: rnd(3, 9), vz: rnd(-2, 2), size: rnd(0.12, 0.42), life: rnd(0.9, 2.4), r: 6, g: rnd(1.4, 2.6), b: 0.35, glow: 1, drag: 0.5, fall: -1.5, long: 1 }); if (Math.random() < 0.13) sparks.add({ x: q.x, y: q.y, z: q.z, vx: rnd(-1, 1), vy: rnd(3, 6), vz: rnd(-1, 1), size: rnd(1.4, 2.6), grow: 2.6, life: rnd(2, 3.6), r: 0.16, g: 0.16, b: 0.18, a: 0.34, drag: 0.4 }); }
    // cold mist that crawls around the hull
    if ((this.mist -= dt) < 0 && s.state === "sail" && this.seen > 0.03) { this.mist = rnd(0.12, 0.3); const c = g.uTint.value, a = 0.05 * (0.35 + 0.65 * this.seen), along = rnd(-1, 1) * half * 1.3, off = rnd(-1, 1) * 5; sparks.add({ x: p.x + fx * along + fz * off, y: rnd(0.8, 3.4), z: p.z + fz * along - fx * off, vx: rnd(-1, 1), vy: rnd(0.1, 0.7), vz: rnd(-1, 1), size: rnd(3.5, 6) * b.scale, grow: 1.1, life: rnd(2.4, 4), r: c.r, g: c.g, b: c.b, a, glow: 1 }); }
    // the bow throws spray
    if (s.state === "sail" && s.stun <= 0 && Math.random() < dt * 7 * b.scale) for (let i = 0; i < 3; i++) sparks.add({ x: p.x + fx * half * 1.25 + rnd(-2, 2), y: 1.5, z: p.z + fz * half * 1.25 + rnd(-2, 2), vx: fx * 3 + rnd(-3, 3), vy: rnd(3, 8), vz: fz * 3 + rnd(-3, 3), size: rnd(0.5, 1.1), grow: 1.8, life: rnd(0.7, 1.4), a: 0.3 * this.seen, drag: 0.8, fall: 9 });
    return wakeOn * Math.min(1, 0.25 + this.seen);
  }
}
