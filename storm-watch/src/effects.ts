// Everything that flies: embers, spray, mist, rain and lightning.
import * as THREE from "three"; import { LIGHT, U, random } from "./shared.ts";

const DEPTH = "uniform highp sampler2D uDepth; uniform vec2 uScreen, uClip; float metres(float z) { return uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); }";
export interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; r: number; g: number; b: number; a: number; /** 1: glows by itself, 0: needs light */ glow: number; drag: number; fall: number; /** stretches along its way */ long: number }
const NEW: Spark = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 1, r: 1, g: 1, b: 1, a: 1, glow: 0, drag: 0, fall: 0, long: 0 };
export class Sparks {
  readonly mesh: THREE.Mesh; private list: (Spark & { age: number; turn: number })[] = []; private at: THREE.InstancedBufferAttribute; private tone: THREE.InstancedBufferAttribute; private way: THREE.InstancedBufferAttribute; readonly max: number; readonly u;
  constructor(max: number, depth: Record<"uDepth" | "uScreen" | "uClip", THREE.IUniform>) {
    this.max = max; const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.at = attr("at"); this.tone = attr("tone"); this.way = attr("way"); g.instanceCount = 0;
    this.u = { ...U, ...depth };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: /* glsl */ `
      attribute vec4 at, tone, way; varying vec2 vUv; varying vec4 vTone; varying vec3 vAt; varying float vGlow, vTurn;
      void main() { vec3 c = at.xyz; vec4 v = viewMatrix * vec4(c, 1.0); vec3 w = (viewMatrix * vec4(way.xyz, 0.0)).xyz; float len = length(w.xy); vec2 a = len > 0.01 ? w.xy / len : vec2(0.0, 1.0); vec2 q = position.xy * at.w; float stretch = 1.0 + min(len * 0.05, 5.0) * step(1.5, way.w - 2.0 * floor(way.w / 4.0) * 2.0);
        v.xy += a * q.y * stretch + vec2(a.y, -a.x) * q.x; vUv = position.xy; vTone = tone; vAt = c; vGlow = mod(way.w, 2.0); vTurn = fract(c.x * 0.13 + c.z * 0.07) * 6.28; gl_Position = projectionMatrix * v; }`, fragmentShader: /* glsl */ `
      precision highp float; ${LIGHT} ${DEPTH} varying vec2 vUv; varying vec4 vTone; varying vec3 vAt; varying float vGlow, vTurn;
      void main() { float d = dot(vUv, vUv); if (d > 1.0) discard; float a = (1.0 - d) * (1.0 - d); vec3 c = vTone.rgb;
        if (vGlow < 0.5) { vec2 r = mat2(cos(vTurn), sin(vTurn), -sin(vTurn), cos(vTurn)) * vUv; a *= 0.35 + 1.1 * texture2D(uNoise, r * 0.16 + vAt.xz * 0.011).r; vec3 L = uLamp - vAt; c *= uAirCol * 1.4 + uMoonCol * 0.16 + uBeamCol * beamShape(vAt) * beamFall(length(L)) * 1.5 + vec3(0.6, 0.7, 1.0) * uFlash * 0.35; }
        float solid = metres(texture2D(uDepth, gl_FragCoord.xy / uScreen).r), mine = metres(gl_FragCoord.z); a *= vTone.a * clamp((solid - mine) * 0.5 + 0.2, 0.0, 1.0); c = throughAir(c, vAt, cameraPosition);
        gl_FragColor = vec4(c * a, vGlow > 0.5 ? 0.0 : a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(p: Partial<Spark>) { if (this.list.length >= this.max) this.list.shift(); this.list.push({ ...NEW, ...p, age: 0, turn: 0 }); }
  update(dt: number) {
    let n = 0; const a = this.at.array as Float32Array, t = this.tone.array as Float32Array, w = this.way.array as Float32Array; this.list = this.list.filter((p) => (p.age += dt) < p.life);
    for (const p of this.list) {
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.fall * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = p.age / p.life, i = n++ * 4, fade = Math.min(1, f * 8) * (1 - f) * (p.glow ? 1 : 1 - f * 0.3);
      a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = p.size + p.grow * p.age; t[i] = p.r; t[i + 1] = p.g; t[i + 2] = p.b; t[i + 3] = p.a * fade; w[i] = p.vx; w[i + 1] = p.vy; w[i + 2] = p.vz; w[i + 3] = p.glow + (p.long ? 2 : 0);
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n; for (const b of [this.at, this.tone, this.way]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * 4); b.needsUpdate = true; }
  }
  clear() { this.list = []; }
}

/** Rain that only shows where light falls on it. */
export class Rain {
  readonly mesh: THREE.Mesh; readonly u = { ...U, uEye: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(7, -34, 4) }, uMuch: { value: 0 } };
  constructor(count: number) {
    const g = new THREE.InstancedBufferGeometry(), rnd = random(3), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = rnd();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: /* glsl */ `
      ${LIGHT} attribute vec4 seed; uniform vec3 uEye, uWind; uniform float uMuch; varying float vA; varying vec3 vC;
      void main() { float near = step(0.55, seed.w); vec3 box = mix(vec3(170.0, 70.0, 170.0), vec3(40.0, 26.0, 40.0), near); vec3 p = seed.xyz * box + uWind * uTime * (0.85 + 0.3 * seed.w); p = mod(p - uEye + box * 0.5, box) + uEye - box * 0.5;
        vec3 dir = normalize(uWind), v = normalize(p - uEye), side = normalize(cross(dir, v)); float w = mix(0.06, 0.012, near), l = mix(4.2, 1.9, near); vec3 q = p + dir * (position.y - 0.5) * l + side * position.x * w;
        vec3 L = uLamp - p; float d = length(L); vC = uBeamCol * beamShape(p) * beamFall(d) * 1.9 / (1.0 + 900.0 / (d * d * d + 60.0)) + uAirCol * 2.6 + uMoonCol * 0.12 + vec3(0.6, 0.7, 1.0) * uFlash * 0.3; vA = uMuch * step(seed.x, 1.0) * mix(smoothstep(16.0, 42.0, length(p - uEye)), smoothstep(1.0, 5.0, length(p - uEye)), near) * step(0.0, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0); }`,
      fragmentShader: "varying float vA; varying vec3 vC; void main() { gl_FragColor = vec4(vC * 0.42, vA); }" })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 22;
  }
}

/** A bolt: a jagged ribbon with branches. It lives for a third of a second, and U.uFlash lights the world with it. */
export class Lightning {
  readonly mesh: THREE.Mesh; private age = 9; private strength = 1; private bright = { value: 0 };
  constructor() { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { b: this.bright }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: "attribute float x; varying float vX; void main() { vX = x; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }", fragmentShader: "uniform float b; varying float vX; void main() { float c = 1.0 - abs(vX); gl_FragColor = vec4(vec3(0.55, 0.68, 1.0) * b * (pow(c, 1.5) * 1.2 + pow(c, 10.0) * 16.0), 1.0); }" })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; }
  strike(angle: number, far: number, strength = 1) {
    const rnd = Math.random, pos: number[] = [], x: number[] = [], idx: number[] = [], a = (angle * Math.PI) / 180, side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const run = (p: THREE.Vector3, end: THREE.Vector3, wide: number, depth: number) => {
      const n = depth ? 9 : 26, o = pos.length / 3; let drift = 0;
      for (let i = 0; i <= n; i++) { const f = i / n; drift += (rnd() - 0.5) * far * 0.035; const q = p.clone().lerp(end, f).addScaledVector(side, drift * (depth ? 0.5 : 1 - f * 0.4)), w = wide * (1 - f * 0.6); for (const s of [-1, 1]) { const v = q.clone().addScaledVector(side, s * w); pos.push(v.x, v.y, v.z); x.push(s); } if (i < n) { const k = o + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } if (!depth && i > 3 && i < 20 && rnd() < 0.24) run(q.clone(), q.clone().addScaledVector(side, (rnd() - 0.5) * far * 0.5).setY(q.y * (0.25 + rnd() * 0.3)), wide * 0.45, 1); } };
    const foot = new THREE.Vector3(Math.sin(a) * far, 0, -Math.cos(a) * far); run(foot.clone().setY(far * 0.52).addScaledVector(side, (rnd() - 0.5) * far * 0.25), foot, far * 0.0055, 0);
    const g = this.mesh.geometry; g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("x", new THREE.Float32BufferAttribute(x, 1)); g.setIndex(idx); this.age = 0; this.strength = strength; U.uFlashDir.value.copy(foot).setY(far * 0.3).normalize();
  }
  update(dt: number, calm: boolean) { this.age += dt; const t = this.age, on = t < 0.5, f = on ? Math.exp(-t * 9) * (calm ? 1 : 0.55 + 0.45 * Math.sign(Math.sin(t * 95))) + 0.55 * Math.exp(-(((t - 0.17) / 0.05) ** 2)) : 0; U.uFlash.value = f * this.strength * (calm ? 0.35 : 1); this.bright.value = f * 1.4; this.mesh.visible = on; }
}
