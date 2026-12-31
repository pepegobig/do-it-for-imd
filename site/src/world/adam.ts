// Adam on his surfboard, after his cartoon avatar. tools/adam.mjs made the shapes.
import * as THREE from "three";
import type { Parts } from "./mesh.ts";
import { outlined, toon } from "./pepe.ts";

/** A drawing on the cloth: wavy patches on the beanie, stripes on the shorts and the board. It needs no picture. */
function print(m: THREE.MeshToonMaterial, color: number, where: string) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms["uInk"] = { value: new THREE.Color(color) }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn;").replace("#include <begin_vertex>", "#include <begin_vertex>\n vOwn = position;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn; uniform vec3 uInk;").replace("#include <color_fragment>", `#include <color_fragment>\n { vec3 p = vOwn; float k = ${where}; diffuseColor.rgb = mix(diffuseColor.rgb, uInk, k); totalEmissiveRadiance = mix(totalEmissiveRadiance, uInk * 0.45, k); }`); }; m.customProgramCacheKey = () => where; return m;
}
const LIT = 0.7; // he is in the sun, while the hall is dark
export class Adam {
  readonly root = new THREE.Group(); private body = new THREE.Group(); private legs: THREE.Group; private arms: THREE.Group[] = []; readonly board: THREE.Group; private t = 0;
  /** 0: he sits on the board and waits, 1: he stands. */
  stand = 0; lean = 0; cheer = 0;
  constructor(parts: Parts) {
    const add = (to: THREE.Group, name: string, color: number, glow = LIT, m = toon(color, glow)) => { const o = outlined(parts[name]!, m); to.add(o); return o; };
    add(this.body, "skin", 0xdcd5bf); add(this.body, "hair", 0x38291f, 0.6); add(this.body, "cap", 0, LIT, print(toon(0x7fb9d4, LIT), 0x4f8fb4, "smoothstep(0.05, 0.12, sin(p.x * 23.0 + sin(p.y * 19.0) * 1.7) * sin(p.y * 26.0 + sin(p.z * 21.0 + p.x * 9.0) * 1.9))"));
    add(this.body, "shades", 0x0b0c0f, 0.4); this.body.add(new THREE.Mesh(parts["glint"]!, new THREE.MeshBasicMaterial({ color: 0xffffff })), new THREE.Mesh(parts["rings"]!, new THREE.MeshBasicMaterial({ color: 0xd9dde2 })), new THREE.Mesh(parts["lines"]!, new THREE.MeshBasicMaterial({ color: 0x1c1512 })));
    add(this.body, "shirt", 0xf4f1ea); add(this.body, "shorts", 0, LIT, print(toon(0x1f6f8a, LIT), 0xffc65a, "step(0.55, sin(p.y * 60.0 + sin(p.x * 14.0) * 1.4))")); for (const [name, x] of [["armL", -0.38], ["armR", 0.4]] as const) { const joint = new THREE.Group(), inner = add(new THREE.Group(), name, 0xdcd5bf); joint.position.set(x, 0.94, 0.06); inner.position.set(-x, -0.94, -0.06); joint.add(inner); this.body.add(joint); this.arms.push(joint); }
    this.legs = add(this.body, "legs", 0xdcd5bf); this.board = add(this.root, "board", 0, LIT, print(toon(0xfff3dc, LIT), 0xff5f6d, "step(abs(p.z), 0.03) + step(0.72, p.x) * step(p.x, 0.86) + step(0.92, p.x) * step(p.x, 0.97)")); this.root.add(this.body);
  }
  update(dt: number, calm: boolean) {
    this.t += dt; const t = this.t, s = this.stand, k = calm ? 0.2 : 1; this.cheer = Math.max(0, this.cheer - dt * 0.5); this.legs.visible = s > 0.08; this.body.position.y = -0.4 * (1 - s) + Math.sin(t * 5.3) * 0.012 * s * k; this.body.rotation.z = -this.lean * 0.3 + Math.sin(t * 1.7) * 0.03 * k; this.body.rotation.x = 0.1 * s + Math.sin(t * 2.3) * 0.03 * s * k; this.body.scale.y = 1 - 0.06 * s * (0.5 + 0.5 * Math.sin(t * 3.1)) * k;
    this.arms[0]!.rotation.set(0, 0, Math.sin(t * 2.6) * 0.16 * s * k + this.lean * 0.35 - this.cheer * 1.1 + (1 - s) * 0.95); this.arms[1]!.rotation.set(0, 0, Math.sin(t * 2.9 + 1) * 0.16 * s * k + this.lean * 0.35 + this.cheer * 1.15 - (1 - s) * 0.8);
  }
}
