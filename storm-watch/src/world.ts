// The whole picture of the game: it reads the rules (Sim) and shows them. It changes nothing in the rules.
import * as THREE from "three"; import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js"; import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Lightning, Rain, Sparks } from "./effects.ts"; import { Coast, makeBoat, makeCoin, type Maps } from "./coast.ts"; import { Ocean, WAKES } from "./ocean.ts"; import { Picture } from "./post.ts"; import { LAMP, place, U } from "./shared.ts"; import { BUILD, FILES, Hull, metres } from "./ships.ts"; import { type Night, NIGHTS, Sky } from "./sky.ts"; import type { ShipKind } from "./levels.ts"; import { type Boat, COIN_LIFE, type Ship, type Sim } from "./sim.ts";

export interface Quality { name: "low" | "medium" | "high"; fft: number; fine: boolean; samples: number; steps: number; shadow: number; rain: number; sparks: number; ratio: number; /** metres from which on a ship is drawn with fewer triangles */ near: number }
export const QUALITY: Record<Quality["name"], Quality> = {
  low: { name: "low", fft: 64, fine: false, samples: 0, steps: 14, shadow: 256, rain: 900, sparks: 500, ratio: 0.85, near: 110 },
  medium: { name: "medium", fft: 128, fine: false, samples: 0, steps: 20, shadow: 512, rain: 2400, sparks: 1100, ratio: 1.15, near: 220 },
  high: { name: "high", fft: 256, fine: true, samples: 4, steps: 30, shadow: 1024, rain: 3900, sparks: 2200, ratio: 1.6, near: 400 },
};
const D = Math.PI / 180, tmp = new THREE.Vector3(), rnd = (a: number, b: number) => a + Math.random() * (b - a), sm = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const FALLBACK: Ship = { id: 0, kind: "sloop", lane: 0, a: 0, r: 1, hp: 1, maxHp: 1, speed: 0, phase: 0, lit: 0, dark: 0, state: "sail", t: 9, push: 0, stun: 0, dives: 0, nextLane: 0 };

export class World {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(50, 1, 0.5, 9500); readonly calm: boolean;
  private sky = new Sky(); private ocean!: Ocean; private picture!: Picture; private rain!: Rain; private sparks!: Sparks; private bolt = new Lightning(); private coast!: Coast; private maps!: Maps; private models: Record<string, GLTF> = {}; private moon = new THREE.DirectionalLight(); private env: THREE.Texture | null = null;
  private hulls: Hull[] = []; private coins: { o: THREE.Object3D; id: number; gone: number }[] = []; private boats: { o: THREE.Object3D; id: number }[] = []; private rings: { x: number; z: number; age: number; size: number }[] = [];
  night: Night = NIGHTS.dusk; quality: Quality = QUALITY.high; time = 40; private frame = 0; private yaw = 0; private focus = -0.12; private shake = 0; private dip = 0; private hurt = 0; private nextBolt = 5; private view = 0; private scale = 1; private extras: Ship[] = [];
  /** 0: the camera at sea in front of the lighthouse (title), 1: the keeper's place. */
  at = 0; onThunder: (near: number, wait: number) => void = () => {};
  constructor(canvas: HTMLCanvasElement) {
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", depth: false, stencil: false }); this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    this.scene.add(this.sky.mesh, this.bolt.mesh, this.moon, this.moon.target);
  }
  async load(step: (part: number) => void) {
    const files = [...FILES, "coastal_cliff_02", "namaqualand_cliff_02", "modular_wooden_pier", "lateral_sea_marker"], kinds = ["plaster", "iron", "copper", "ground"] as const, all = files.length + kinds.length * 2; let done = 0; const tick = <T>(v: T) => { step(++done / all); return v; };
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), pictures = new THREE.TextureLoader(), image = async (name: string, colour: boolean) => { const t = await pictures.loadAsync(`./assets/${name}.webp`); if (colour) t.colorSpace = THREE.SRGBColorSpace; return tick(t); };
    const [glb, tex] = await Promise.all([Promise.all(files.map(async (f) => [f, tick(await loader.loadAsync(`./assets/${f}.glb`))] as const)), Promise.all(kinds.map(async (k) => { const [map, normalMap] = await Promise.all([image(`${k}-diff`, true), image(`${k}-nor`, false)]); return [k, { map, normalMap }] as const; }))]);
    this.models = Object.fromEntries(glb); this.maps = Object.fromEntries(tex) as Maps; for (const g of Object.values(this.models)) g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.attributes.normal) m.geometry.computeVertexNormals(); });
    this.coast = new Coast(this.maps, this.models); this.scene.add(this.coast.root); const start: [ShipKind, number][] = [["sloop", 3], ["cutter", 3], ["galleon", 2], ["phantom", 2], ["captain", 1]]; for (const [k, n] of start) for (let i = 0; i < n; i++) this.hull(k);
    let planks: THREE.Texture | null = null; this.models.modular_wooden_pier.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name === "planks") planks = m.map; }); for (let i = 0; i < 12; i++) { const o = makeCoin(); o.visible = false; this.scene.add(o); this.coins.push({ o, id: -1, gone: 0 }); } for (let i = 0; i < 2; i++) { const o = makeBoat(this.maps, planks); o.visible = false; this.scene.add(o); this.boats.push({ o, id: -1 }); }
    this.extras = [{ ...FALLBACK, id: 2, kind: "galleon", a: 21, r: 0.22 }, { ...FALLBACK, id: 5, kind: "sloop", a: -4, r: 0.36 }, { ...FALLBACK, id: 7, kind: "cutter", a: 46, r: 0.5 }];
  }
  private hull(kind: ShipKind) { const h = new Hull(kind, this.models[BUILD[kind].file]); this.hulls.push(h); this.scene.add(h.root); return h; }
  setQuality(q: Quality) {
    this.quality = q; this.scale = 1; for (const o of [this.ocean?.mesh, this.rain?.mesh, this.sparks?.mesh]) if (o) { this.scene.remove(o); o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    this.picture = new Picture(q.samples, q.steps, q.shadow); this.ocean = new Ocean(q.fine, q.fft); Object.assign(this.ocean.u, this.picture.depth); (this.ocean.mesh.material as THREE.ShaderMaterial).uniforms = this.ocean.u; this.rain = new Rain(q.rain); this.sparks = new Sparks(q.sparks, this.picture.depth); this.scene.add(this.ocean.mesh, this.rain.mesh, this.sparks.mesh); this.setNight(this.night); this.resize();
  }
  setNight(n: Night) {
    this.night = n; this.sky.set(n); const { sea, env } = this.sky.reflect(this.renderer, this.env); this.env = env; this.ocean.u.uSky.value = sea; this.scene.environment = env; this.scene.environmentIntensity = 2.4; this.ocean.weather(n.sea, n.wind, n.from + Math.PI, n.foam);
    this.moon.color.setRGB(n.moon.light[0], n.moon.light[1], n.moon.light[2]); this.moon.intensity = 6; this.moon.position.copy(U.uMoonDir.value).multiplyScalar(500); this.rain.u.uMuch.value = n.rain; this.rain.mesh.visible = n.rain > 0; this.nextBolt = 2.5; U.uFlash.value = 0; this.picture.last.uniforms.uExposure.value = n.exposure;
  }
  resize() { const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio || 1, this.quality.ratio) * this.scale; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.picture.size(s.x, s.y); this.camera.aspect = w / h; }
  /** Lowers or raises the number of pixels, so that the game stays smooth. */
  tune(scale: number) { if (Math.abs(scale - this.scale) < 0.03) return; this.scale = scale; this.resize(); }
  get pixels() { return this.scale; }

  private lens() { const a = this.camera.aspect, fov = a > 1.25 ? 50 : a > 0.8 ? 58 : 72, half = Math.atan(Math.tan((fov / 2) * D) * a); return { fov, half, follow: Math.min(0.9, Math.max(0.4, 1 - (half * 0.86) / (82 * D))) }; }
  private setCamera(dt: number, azimuth: number) {
    const { fov, half, follow } = this.lens(), c = this.camera; this.view += (this.at - this.view) * (1 - Math.exp(-dt * 1.5)); if (Math.abs(this.at - this.view) < 0.004) this.view = this.at; this.yaw += (azimuth * follow - this.yaw) * (1 - Math.exp(-dt * 5)); const y = this.yaw, f = sm(this.view), upright = c.aspect < 0.9, back = upright ? 20 : 15, right = Math.tan(half * (upright ? 0.9 : 0.84)) * back, rise = upright ? 11 : 8.2, breathe = this.calm ? 0 : 1;
    const keeper = tmp.set(LAMP.x - Math.sin(y) * back + Math.cos(y) * right, LAMP.y + rise + Math.sin(this.time * 0.6) * 0.05 * breathe, LAMP.z + Math.cos(y) * back + Math.sin(y) * right).clone(), wide = c.aspect > 1, drift = Math.sin(this.time * 0.05) * breathe; // the title: behind the headland, with the lighthouse on the right and the ships beyond it
    const boat = new THREE.Vector3((wide ? -20 : 2) + drift * 7, 27 + Math.sin(this.time * 0.4) * 0.5 * breathe, wide ? 88 : 128), home = boat.clone().add(new THREE.Vector3(Math.sin((wide ? -9 : 0) * D) * 300, 300 * Math.tan((wide ? 1.5 : -8) * D), -300));
    c.position.lerpVectors(boat, keeper, f); if (f > 0 && f < 1) c.position.y += Math.sin(f * Math.PI) * 12; const look = new THREE.Vector3(Math.sin(y) * 300, LAMP.y + rise - 300 * Math.tan((wide ? 10.5 : 15) * D), -Math.cos(y) * 300).add(new THREE.Vector3(keeper.x, 0, keeper.z)); c.fov = fov + (1 - f) * (wide ? -2 : 0); c.up.set(0, 1, 0); c.lookAt(home.lerp(look, f)); if (this.shake > 0) { const s = this.shake * this.shake * (this.calm ? 0.15 : 1), n = (k: number) => Math.sin(this.time * 37 + k * 12.9) * Math.sin(this.time * 23 + k * 7.7); c.position.x += n(1) * s * 0.7; c.position.y += n(2) * s * 0.7; c.rotateZ(n(3) * s * 0.03); c.rotateX(n(4) * s * 0.015); }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  /** The angle on the sea that a point of the screen shows. */
  aim(x: number, y: number) { const c = this.camera, d = new THREE.Vector3((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(c).sub(c.position).normalize(), t = d.y < -0.015 ? Math.min(420, -c.position.y / d.y) : 420; return Math.atan2(c.position.x + d.x * t, -(c.position.z + d.z * t)) / D; }
  screen(angle: number, r: number, up: number) { const p = place(angle, metres(r)).setY(up).project(this.camera); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight, seen: p.z < 1 && Math.abs(p.x) < 1.1 }; }
  pan(angle: number) { return Math.max(-0.9, Math.min(0.9, (angle * D - this.yaw) * 1.1)); }

  // What the game tells the picture
  ring(a: number, r: number, size: number) { const p = place(a, metres(r)); this.rings.push({ x: p.x, z: p.z, age: 0, size }); if (this.rings.length > 6) this.rings.shift(); }
  splash(a: number, r: number, size: number) {
    this.ring(a, r, size); const p = place(a, metres(r)).clone(), n = Math.round(26 * size); for (let i = 0; i < n; i++) { const w = Math.random() * 6.28, k = rnd(1, 7) * size; this.sparks.add({ x: p.x + Math.cos(w) * k * 0.9, y: rnd(0, 2), z: p.z + Math.sin(w) * k * 0.9, vx: Math.cos(w) * k * 0.9, vy: rnd(5, 17) * Math.sqrt(size), vz: Math.sin(w) * k * 0.9, size: rnd(0.8, 2.2) * size, grow: 2.6, life: rnd(1, 2.3), a: 0.5, drag: 0.5, fall: 10 }); } }
  souls(a: number, r: number, tint: number, size: number) { const p = place(a, metres(r)).clone(), c = new THREE.Color(tint); for (let i = 0; i < 22 * size; i++) this.sparks.add({ x: p.x + rnd(-6, 6), y: rnd(2, 12), z: p.z + rnd(-6, 6), vx: rnd(-2, 2), vy: rnd(5, 13), vz: rnd(-2, 2), size: rnd(0.4, 1.3) * size, grow: 0.5, life: rnd(1.6, 3.4), r: c.r * 1.5, g: c.g * 1.5, b: c.b * 1.5, a: 0.3, glow: 1, drag: 0.35, long: 1 }); }
  crash(a: number) { this.shake = Math.min(1.15, this.shake + 0.95); this.dip = 1; this.hurt = 1; this.splash(a, 0, 2.1); }
  jolt(k: number) { this.shake = Math.min(1, this.shake + k); }
  blow() { this.shake = Math.min(1, this.shake + 0.35); const y = this.yaw; for (let i = 0; i < 60; i++) { const a = rnd(-1.3, 1.3), d = rnd(60, 100); this.sparks.add({ x: Math.sin(a) * d, y: rnd(1, 5), z: -Math.cos(a) * d, vx: Math.sin(a) * rnd(30, 60), vy: rnd(1, 5), vz: -Math.cos(a) * rnd(30, 60), size: rnd(2, 5), grow: 5, life: rnd(1.4, 2.8), a: 0.2, drag: 0.7 }); } void y; }
  took(id: number) { const c = this.coins.find((q) => q.id === id); if (!c) return; c.gone = 0.001; const p = c.o.position; for (let i = 0; i < 22; i++) this.sparks.add({ x: p.x, y: p.y, z: p.z, vx: rnd(-7, 7), vy: rnd(-1, 9), vz: rnd(-7, 7), size: rnd(0.2, 0.5), life: rnd(0.5, 1.1), r: 5, g: 3, b: 0.8, glow: 1, drag: 1, fall: 5, long: 1 }); }
  strike(angle = rnd(-65, 65), far = rnd(700, 2400)) { this.bolt.strike(angle, far, Math.min(1.2, 1500 / far)); this.onThunder(Math.max(0.15, 1.25 - far / 2100), far / 900); }
  clear() { for (const h of this.hulls) h.drop(); for (const c of this.coins) { c.id = -1; c.gone = 0; c.o.visible = false; } for (const b of this.boats) { b.id = -1; b.o.visible = false; } this.rings = []; this.sparks.clear(); }

  /** One step of the world. `sim` is missing on the title. */
  update(dt: number, sim: Sim | null) {
    this.time += dt; const t = this.time; U.uTime.value = t; this.shake = Math.max(0, this.shake - dt * 1.3); this.dip = Math.max(0, this.dip - dt * 1.6); this.hurt = Math.max(0, this.hurt - dt * 1.1); this.picture.last.uniforms.uHurt.value = this.hurt; const swell = this.ocean.swell, bump = { y: 0, sx: 0, sz: 0 };
    const azimuth = sim ? sim.beam * D : Math.sin(t * 0.16) * 0.8 + 0.12, half = ((sim ? sim.level.beam.width : 18) / 2) * D, power = 1 - this.dip * (0.55 + 0.45 * Math.sin(t * 61) * Math.sin(t * 43)); const ships = sim ? sim.ships : this.extras; let close: Ship | null = null;
    for (const s of ships) { if (!sim) { s.a += dt * 0.35 * (s.id % 2 ? 1 : -1); s.r -= dt * 0.0045; if (s.r < 0.12) { s.r = 1; s.a = rnd(-12, 50); s.t = 0; s.id += 3; } s.t += dt; s.phase += dt; const off = Math.abs(((s.a * D - azimuth) / half)); s.lit += ((off < 1 ? 1 : 0) - s.lit) * Math.min(1, dt * 4); } if (s.state === "sail" && (s.lit > 0.2 || Math.abs(s.a * D - azimuth) < half * 1.6) && (!close || s.r < close.r)) close = s; }
    const aimAt = close ? metres(close.r) : 210, want = Math.atan2((close ? 7 : 0) - LAMP.y, aimAt); this.focus += (want - this.focus) * (1 - Math.exp(-dt * 4.5)); U.uBeam.value.set(azimuth, this.focus, half * 1.08, power); this.setCamera(dt, azimuth);
    if (this.night.storm && (this.nextBolt -= dt) < 0) { this.nextBolt = rnd(5, 12); this.strike(); } this.bolt.update(dt, this.calm);
    // ships
    const wake = this.ocean.u.uWake.value, on = this.ocean.u.uWakeOn.value; on.fill(0); let slot = 0; for (const h of this.hulls) if (h.id >= 0 && !ships.some((s) => s.id === h.id && s.kind === h.kind)) h.drop();
    for (const s of ships) { let h = this.hulls.find((q) => q.id === s.id && q.kind === s.kind); if (!h) { h = this.hulls.find((q) => q.id < 0 && q.kind === s.kind) ?? this.hull(s.kind); h.take(s); } const k = slot < WAKES ? slot : WAKES - 1, w = h.update(s, t, dt, swell, this.sparks, wake[k], this.calm, this.quality.near); if (slot++ < WAKES) on[k] = w; }
    // coins
    const live = sim?.coins ?? []; for (const c of this.coins) if (c.gone > 0) { c.gone += dt; c.o.position.y += dt * 26; c.o.rotation.y += dt * 22; c.o.scale.setScalar(Math.max(0.01, 1.15 - c.gone * 1.9)); if (c.gone > 0.6) { c.gone = 0; c.id = -1; c.o.visible = false; } } else if (c.id >= 0 && !live.some((q) => q.id === c.id)) { c.id = -1; c.o.visible = false; }
    for (const q of live) { let c = this.coins.find((x) => x.id === q.id); if (!c) { c = this.coins.find((x) => x.id < 0); if (!c) { const o = makeCoin(); this.scene.add(o); c = { o, id: -1, gone: 0 }; this.coins.push(c); } c.id = q.id; c.gone = 0; } const p = place(q.a, metres(q.r), c.o.position); swell.at(p.x, p.z, t, bump); const up = sm(q.age / 0.9), down = sm((q.age - COIN_LIFE + 1.4) / 1.4); p.y = bump.y - 5 + up * 9.4 - down * 9.5 + Math.sin(t * 1.7 + q.phase) * 0.4; c.o.visible = q.age > 0; c.o.rotation.y = t * (1.9 + q.held * 14) + q.phase; c.o.scale.setScalar(1 + q.held * 1.2 + q.r * 0.35); }
    // fishing boats
    const sea = sim?.boats ?? []; for (const b of this.boats) if (b.id >= 0 && !sea.some((q) => q.id === b.id)) { b.id = -1; b.o.visible = false; }
    for (const q of sea) { let b = this.boats.find((x) => x.id === q.id); if (!b) { b = this.boats.find((x) => x.id < 0) ?? this.boats[0]; b.id = q.id; b.o.visible = true; b.o.position.set(0, 0, 0); } this.sail(b.o, q, t, dt); }
    // rings of splashes
    this.rings = this.rings.filter((r) => (r.age += dt) < 6); const ru = this.ocean.u.uRing.value; ru.forEach((v, i) => { const r = this.rings[i]; if (r) v.set(r.x, r.z, 3 + r.age * 6.5 * r.size ** 0.5 + 3 * r.size, Math.max(0, 1 - r.age / 6) ** 1.4 * 1.2); else v.w = 0; });
    this.coast.seen = this.view < 0.97; this.coast.update(t, azimuth, power, (x, z) => swell.at(x, z, t, bump).y); this.sparks.update(dt); this.rain.u.uEye.value.copy(this.camera.position);
  }
  private sail(o: THREE.Object3D, q: Boat, t: number, dt: number) {
    const d = 68 + (metres(q.r) - 64) * 0.92, p = place(q.a, d), last = o.position; const vx = p.x - last.x, vz = p.z - last.z; if (last.lengthSq() < 1) o.rotation.y = Math.atan2(-p.x, -p.z) + 0.6; else if (Math.hypot(vx, vz) > dt * 0.4) { let turn = Math.atan2(vx, vz) - o.rotation.y; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI; o.rotation.y += turn * Math.min(1, dt * 1.6); }
    const s = { y: 0, sx: 0, sz: 0 }; this.ocean.swell.at(p.x, p.z, t, s); const gone = q.state === "gone" ? Math.min(1, q.t / 2.4) : 0; o.position.set(p.x, s.y - 0.5 - gone * 11, p.z); const c = Math.cos(o.rotation.y), n = Math.sin(o.rotation.y); o.rotation.x = -(s.sx * n + s.sz * c) * 0.9 - gone * 0.7; o.rotation.z = (s.sx * c - s.sz * n) * 0.9 + Math.sin(t * 1.1) * 0.05 + gone * 0.5; const l = o.getObjectByName("lamp") as THREE.Sprite; l.material.opacity = (q.left < 8 ? 0.6 + 0.4 * Math.sin(t * 9) : 1) * (1 - gone); l.scale.setScalar(5 + q.lit * 2);
  }
  draw(dt: number) { this.frame++; const r = this.renderer; r.info.reset(); this.sky.look(this.camera); this.ocean.update(r, this.time, Math.min(dt, 0.1)); this.picture.render(r, this.scene, this.camera, 1 + this.night.air.thick * 90 + this.night.rain * 0.25, this.frame); }
  /** Compiles all shaders before the first round, so that nothing stutters later. */
  async warm() { const shown = this.hulls.map((h) => h.root.visible); for (const h of this.hulls) h.root.visible = true; for (const c of this.coins) c.o.visible = true; for (const b of this.boats) b.o.visible = true; await this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); this.hulls.forEach((h, i) => (h.root.visible = shown[i])); for (const c of this.coins) c.o.visible = false; for (const b of this.boats) b.o.visible = false; }
}
