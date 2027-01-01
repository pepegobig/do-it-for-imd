// Pepe as a small 3D figure with ink lines. Each part moves by itself: only the head turns when he talks to the visitor.
import * as THREE from "three";
import type { Parts } from "./mesh.ts";

const steps = (() => { const t = new THREE.DataTexture(new Uint8Array([70, 150, 215, 255]), 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
/** Flat colour in a few soft steps, like a drawing, with a thin light from behind. */
export function toon(color: number, glow = 0.06) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: steps, emissive: color, emissiveIntensity: glow });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "{ float edge = 1.0 - max(dot(normalize(vViewPosition), normal), 0.0); outgoingLight += outgoingLight * smoothstep(0.62, 0.9, edge) * 1.1; }\n#include <opaque_fragment>"); };
  return m;
}
/** The same paint for a shape with many colours, which its points carry. */
export function toonPaint() { const m = toon(0xffffff, 0); m.vertexColors = true; return m; }
export const INK = new THREE.MeshBasicMaterial({ color: 0x07090a, side: THREE.BackSide });
/** The ink line around a shape: the same shape, a little thicker, from behind. It keeps its width on the screen. */
INK.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <project_vertex>", "vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); vec3 out_ = normalize(normalMatrix * normal); mvPosition.xyz += out_ * clamp(-mvPosition.z * 0.0026, 0.004, 0.03); gl_Position = projectionMatrix * mvPosition;").replace("#include <common>", "#include <common>\n#define USE_INK"); };
export function outlined(geometry: THREE.BufferGeometry, material: THREE.Material) { const g = new THREE.Group(), body = new THREE.Mesh(geometry, material), ink = new THREE.Mesh(geometry, INK); body.castShadow = true; g.add(body, ink); return g; }

const SKIN = 0x5d8f38, WHITE = 0xf4f6ee, LIPS = 0xa9583c, SHORTS = 0xc08f52, BLACK = 0x07090a, ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
export const TALL = 1.36; // metres
export class Pepe {
  readonly root = new THREE.Group(); private pose = new THREE.Group(); private down = 99; private body = new THREE.Group(); private head = new THREE.Group(); private face = new THREE.Group(); private legs: THREE.Group[] = []; private arms: THREE.Group[] = [];
  private lids: THREE.Group; private mouth: THREE.Group; private yaw = 0; private pitch = 0; private stride = 0; private pace = 0; private t = Math.random() * 9; private swingAt = 9; private hop = 0; private blink = 3;
  /** Where he looks, from his own body: radians to the left and up. */
  readonly gaze = { yaw: 0, pitch: 0 }; talking = 0; speed = 0; reach = 0; cheer = 0; /** 1: he sits on the floor with his legs in front of him. */ sit = 0;
  constructor(parts: Parts, shirt = 0x0b45f5) {
    const add = (to: THREE.Group, name: string, color: number, line = true, glow?: number) => { const m = toon(color, glow), o = line ? outlined(parts[name]!, m) : new THREE.Mesh(parts[name]!, m); to.add(o); return o as THREE.Group; };
    const ink = (to: THREE.Group, name: string) => to.add(new THREE.Mesh(parts[name]!, new THREE.MeshBasicMaterial({ color: BLACK })));
    const joint = (x: number, y: number, z: number, parent: THREE.Group) => { const at = new THREE.Group(), inner = new THREE.Group(); at.position.set(x, y, z); inner.position.set(-x, -y, -z); at.add(inner); parent.add(at); return [at, inner] as const; };
    const [neck, skull] = joint(0, 1.16, 0.02, this.body); this.head = neck; add(skull, "head", SKIN); ink(skull, "inkHead");
    const [jaw, lips] = joint(0, 1.34, -0.4, skull); this.mouth = jaw; add(lips, "lips", LIPS);
    this.face.add(new THREE.Mesh(parts["eyes"]!, toon(WHITE, 0.3)), new THREE.Mesh(parts["pupils"]!, new THREE.MeshBasicMaterial({ color: BLACK })), new THREE.Mesh(parts["shine"]!, new THREE.MeshBasicMaterial({ color: 0xffffff }))); skull.add(this.face);
    // the lids: green shells that close over the eyes
    this.lids = new THREE.Group(); for (const x of [-0.262, 0.262]) { const lid = new THREE.Mesh(new THREE.SphereGeometry(0.208, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(SKIN)), at = new THREE.Group(); at.position.set(x, 1.7, -0.335); at.add(lid); this.lids.add(at); } skull.add(this.lids);
    add(this.body, "shirt", shirt); ink(this.body, "inkBody"); add(this.body, "shorts", SHORTS);
    for (const [name, x] of [["legL", -0.34], ["legR", 0.34]] as const) { const [hip, l] = joint(x, 0.36, 0, this.pose); add(l, name, SKIN); this.legs.push(hip); }
    for (const [name, x] of [["armL", -0.6], ["armR", 0.6]] as const) { const [shoulder, l] = joint(x, 1.0, 0, this.body); add(l, name, SKIN); this.arms.push(shoulder); }
    this.pose.add(this.body); this.root.add(this.pose); this.root.scale.setScalar(TALL / 2.05);
  }
  /** Something in his right hand, for example a paddle. */
  hold(o: THREE.Object3D) { o.position.set(0.7, 0.43, -0.1).sub(new THREE.Vector3(0.6, 1.0, 0)); this.arms[1]!.add(o); }
  swing() { this.swingAt = 0; }
  jump() { this.hop = 1; }
  /** The ground goes away under him: he lands on his back, lies there for a moment, and gets up. */
  fall() { this.down = 0; this.cheer = 0; }
  get lies() { return this.down < 2.9; }
  headAt(out: THREE.Vector3) { return this.head.getWorldPosition(out).add(new THREE.Vector3(0, 0.62 * this.root.scale.y * 1.5, 0)); }
  update(dt: number) {
    this.t += dt; const t = this.t, k = ease(dt, 5.5); this.yaw += (THREE.MathUtils.clamp(this.gaze.yaw, -2.45, 2.45) - this.yaw) * k; this.pitch += (THREE.MathUtils.clamp(this.gaze.pitch, -0.5, 0.55) - this.pitch) * k;
    // a head that turns far also leans a little, like somebody who looks over the shoulder
    const far = Math.max(0, Math.abs(this.yaw) - 1.2) * Math.sign(this.yaw), nod = this.talking > 0 ? Math.sin(t * 11) * 0.035 : 0; this.head.rotation.set(this.pitch * Math.cos(this.yaw) + nod, this.yaw, -this.pitch * Math.sin(this.yaw) * 0.6 + far * 0.1, "YXZ"); this.head.position.x = far * -0.05;
    this.pace += (this.speed - this.pace) * ease(dt, 9); this.stride += dt * (3 + this.pace * 3.2) * Math.min(1, this.pace * 1.5); const go = Math.min(1, this.pace / 1.6), s = Math.sin(this.stride * 2), c = Math.cos(this.stride * 2); this.hop = Math.max(0, this.hop - dt * 2.2); const up = Math.sin(this.hop * Math.PI);
    this.legs[0]!.rotation.x = s * 0.95 * go; this.legs[1]!.rotation.x = -s * 0.95 * go; this.legs[0]!.position.y = 0.36 + Math.max(0, c) * 0.07 * go; this.legs[1]!.position.y = 0.36 + Math.max(0, -c) * 0.07 * go;
    this.body.position.y = Math.abs(c) * 0.05 * go + Math.sin(t * 1.9) * 0.008 * (1 - go); this.body.rotation.set(-0.07 * go, s * 0.09 * go, c * 0.06 * go); this.body.scale.set(1 + Math.sin(t * 1.9) * 0.006, 1 - Math.sin(t * 1.9) * 0.006 + up * 0.06, 1); this.root.position.y = up * 0.42;
    this.down += dt; const d = this.down, lie = d < 0.42 ? (d / 0.42) ** 1.6 : d < 2.1 ? 1 : d < 2.9 ? 0.5 + 0.5 * Math.cos(((d - 2.1) / 0.8) * Math.PI) : 0, kick = d < 2.1 ? lie : 0; this.pose.rotation.x = lie * 1.5; this.pose.position.set(0, lie * 0.55 + (d < 0.42 ? Math.sin((d / 0.42) * Math.PI) * 0.75 : d < 0.7 ? Math.sin(((d - 0.42) / 0.28) * Math.PI) * 0.14 : 0), -lie * 0.7); if (this.sit) { this.pose.position.y -= this.sit * 0.34; this.legs[0]!.rotation.x = this.sit * 1.42; this.legs[1]!.rotation.x = this.sit * 1.42; } if (kick) { this.legs[0]!.rotation.x = kick * (1.1 + Math.sin(d * 13) * 0.3); this.legs[1]!.rotation.x = kick * (1.1 - Math.sin(d * 13) * 0.3); }
    this.swingAt += dt; const w = this.swingAt < 0.5 ? Math.sin((this.swingAt / 0.5) * Math.PI) : 0; this.arms[0]!.rotation.set(-s * 0.8 * go - this.cheer * 2.7, 0, -this.cheer * 0.35 - 0.04 - lie * 1.15 - this.sit * 0.35); this.arms[1]!.rotation.set(s * 0.8 * go + this.reach * 1.35 + w * 1.7 - this.cheer * 2.7, w * 0.7, this.cheer * 0.35 + 0.04 + lie * 1.15 + this.sit * 0.35); this.cheer = Math.max(0, this.cheer - dt * 0.8);
    this.talking = Math.max(0, this.talking - dt); const open = this.talking > 0 ? 0.55 + 0.45 * Math.sin(t * 17) * Math.sin(t * 7.3) : 0; this.mouth.scale.set(1 - open * 0.1, 1 + open * 0.55, 1);
    if ((this.blink -= dt) < 0) this.blink = 2.2 + Math.random() * 3.5; const shut = this.blink < 0.13 ? 1 : 0; for (const l of this.lids.children) l.rotation.x = shut ? -1.5 : 0.28; this.lids.visible = true;
  }
}
