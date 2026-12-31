// The night sky: stars, the moon with its craters, and clouds that the moon and the lightning light up. The sea and the ships reflect it.
import * as THREE from "three"; import { U } from "./shared.ts";

export interface Night {
  zenith: number[]; horizon: number[]; glow: number[]; glowAt: number; moon: { at: [number, number]; size: number; colour: number[]; light: number[] };
  cloud: { cover: number; soft: number; colour: number[] }; air: { thick: number; height: number; shine: number }; stars: number;
  sea: number; wind: number; from: number; foam: number; rain: number; storm: number; beam: number[]; exposure: number;
}
const D = Math.PI / 180;
export class Sky {
  readonly mesh: THREE.Mesh; readonly scene = new THREE.Scene(); private cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private eye = new THREE.CubeCamera(1, 9500, this.cube);
  readonly u = { ...U, uZenith: { value: new THREE.Vector3() }, uHorizon: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uGlowDir: { value: new THREE.Vector3() }, uMoonFace: { value: new THREE.Vector3() }, uMoonSize: { value: 0.03 }, uCloud: { value: new THREE.Vector3() }, uCloudCol: { value: new THREE.Vector3() }, uStars: { value: 1 }, uDisc: { value: 1 }, /** the moon and the size of the picture, on the plane one metre in front of the camera */ uMoonAt: { value: new THREE.Vector4() } };
  constructor() {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader: "varying vec3 vDir; varying vec4 vClip; void main() { vDir = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; vClip = gl_Position; }", fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vDir; varying vec4 vClip; uniform vec4 uMoonAt; uniform float uTime, uFlash, uMoonSize, uStars, uDisc; uniform vec3 uMoonDir, uMoonCol, uAirCol, uFlashDir, uZenith, uHorizon, uGlow, uGlowDir, uMoonFace, uCloud, uCloudCol; uniform sampler2D uNoise;
      float clouds(vec2 p) { float n = texture2D(uNoise, p).r * 0.55 + texture2D(uNoise, p * 2.3 + 0.17).a * 0.29 + texture2D(uNoise, p * 6.1 - 0.4).r * 0.16; return smoothstep(uCloud.x, uCloud.x + uCloud.y, n); }
      void main() { vec3 d = normalize(vDir); float up = max(d.y, 0.0), m = max(dot(d, uMoonDir), 0.0);
        vec3 c = mix(uHorizon, uZenith, pow(up, 0.42)); vec2 flat_ = normalize(d.xz + 1e-5); c += uGlow * pow(max(dot(flat_, uGlowDir.xz), 0.0), 2.5) * exp(-up * 5.5);
        vec3 q = d * 130.0; vec3 id = floor(q); float h = fract(sin(dot(id, vec3(127.1, 311.7, 74.7))) * 43758.5453), dist = length(fract(q) - 0.5 - (vec3(fract(h * 91.7), fract(h * 47.3), fract(h * 17.9)) - 0.5) * 0.5);
        float star = step(0.985, h) * smoothstep(0.2, 0.0, dist) * (0.35 + 1.4 * pow(fract(h * 911.0), 6.0)) * (0.75 + 0.25 * sin(uTime * (2.0 + 5.0 * fract(h * 77.0)) + h * 60.0)); c += star * uStars * smoothstep(0.02, 0.3, up) * vec3(0.85, 0.92, 1.1);
        vec2 p = d.xz / (up + 0.16) * 0.055 + vec2(uTime * 0.00042, uTime * 0.00016); float n = clouds(p), toMoon = clouds(p + normalize(uMoonDir.xz - d.xz * 0.6 + 1e-4) * 0.022), haze = exp(-up * 9.0);
        float ang = acos(clamp(dot(d, uMoonDir), -1.0, 1.0)); vec2 mp = (vClip.xy / vClip.w * uMoonAt.zw - uMoonAt.xy) / uMoonSize; float disc = m > 0.5 ? 1.0 - smoothstep(0.97, 1.0, length(mp)) : 0.0; // measured on the picture, so the moon stays round near its edge
        float seas = smoothstep(0.42, 0.62, texture2D(uNoise, mp * 0.11 + 0.31).r), pits = texture2D(uNoise, mp * 0.35 + 0.1).g;
        vec3 face = uMoonFace * (0.72 + 0.28 * sqrt(max(1.0 - dot(mp, mp), 0.0))) * (1.0 - 0.45 * seas) * (0.86 + 0.2 * pits); float veil = 1.0 - n * 0.94; c = mix(c, face, disc * veil * uDisc);
        c += uMoonCol * veil * (exp(-ang * 11.0) * 0.55 + exp(-ang * 3.2) * 0.1);
        float rim = clamp(n * 1.25 - toMoon * 0.8, 0.0, 1.0); vec3 lit = uCloudCol * (0.5 + 0.5 * (1.0 - n)) + uMoonCol * (rim * (0.05 + 0.9 * pow(m, 7.0)) + pow(m, 40.0) * 0.45 * (1.0 - n * 0.6)) + uGlow * 0.35 * pow(max(dot(flat_, uGlowDir.xz), 0.0), 2.0) * exp(-up * 3.0);
        float fl = max(dot(d, uFlashDir), 0.0); lit += vec3(0.6, 0.68, 1.0) * uFlash * (0.12 + 1.6 * pow(fl, 9.0)) * (0.5 + n * 0.6 - toMoon * 0.3); c = mix(c, lit, n * (1.0 - haze * 0.65));
        c = mix(c, uAirCol + uMoonCol * (m * m * 0.07 + pow(m, 24.0) * 0.2) + vec3(0.55, 0.65, 0.95) * uFlash * 0.2, d.y < 0.0 ? 1.0 : exp(-up * 14.0) * 0.8); gl_FragColor = vec4(max(c, 0.0), 1.0); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(8000, 48, 32), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10; this.scene.add(this.mesh);
  }
  set(n: Night) {
    const v = (u: { value: THREE.Vector3 }, a: number[]) => u.value.fromArray(a), dir = (az: number, el: number, o: THREE.Vector3) => o.set(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(az * D) * Math.cos(el * D));
    v(this.u.uZenith, n.zenith); v(this.u.uHorizon, n.horizon); v(this.u.uGlow, n.glow); dir(n.glowAt, 0, this.u.uGlowDir.value); dir(...n.moon.at, U.uMoonDir.value); v(this.u.uMoonFace, n.moon.colour); this.u.uMoonSize.value = n.moon.size; v(U.uMoonCol, n.moon.light);
    this.u.uCloud.value.set(n.cloud.cover, n.cloud.soft, 0); v(this.u.uCloudCol, n.cloud.colour); this.u.uStars.value = n.stars; U.uAirCol.value.fromArray(n.horizon); U.uAir.value.set(n.air.thick, n.air.height, n.air.shine); v(U.uBeamCol, n.beam);
  }
  look(c: THREE.PerspectiveCamera) { const t = Math.tan((c.fov * D) / 2), v = U.uMoonDir.value.clone().transformDirection(c.matrixWorldInverse); this.u.uMoonAt.value.set(v.x / Math.max(0.01, -v.z), v.y / Math.max(0.01, -v.z), t * c.aspect, t); }
  /** Pictures of the sky for reflections: one for the sea, one for the standard materials. */
  reflect(r: THREE.WebGLRenderer, old: THREE.Texture | null) {
    this.u.uDisc.value = 0; this.eye.update(r, this.scene); this.u.uDisc.value = 1; const g = new THREE.PMREMGenerator(r), env = g.fromCubemap(this.cube.texture).texture; g.dispose(); old?.dispose(); return { sea: this.cube.texture, env };
  }
}

const base = { stars: 1, beam: [1, 0.85, 0.6], exposure: 1.3, storm: 0, rain: 0 };
/** The five nights. */
export const NIGHTS: Record<string, Night> = {
  dusk: { ...base, zenith: [0.006, 0.014, 0.036], horizon: [0.03, 0.038, 0.06], glow: [0.34, 0.12, 0.05], glowAt: -34, moon: { at: [26, 13], size: 0.021, colour: [1.5, 1.45, 1.3], light: [0.16, 0.18, 0.23] }, cloud: { cover: 0.5, soft: 0.2, colour: [0.016, 0.02, 0.034] }, air: { thick: 0.0011, height: 42, shine: 0.3 }, stars: 0.7, sea: 0.55, wind: 9, from: 2.7, foam: 0.15 },
  midnight: { ...base, zenith: [0.004, 0.011, 0.03], horizon: [0.014, 0.026, 0.05], glow: [0, 0, 0], glowAt: 0, moon: { at: [-17, 12.5], size: 0.034, colour: [2.6, 2.7, 2.8], light: [0.42, 0.52, 0.72] }, cloud: { cover: 0.47, soft: 0.17, colour: [0.008, 0.013, 0.026] }, air: { thick: 0.0011, height: 40, shine: 0.5 }, sea: 0.95, wind: 12, from: 2.4, foam: 0.45 },
  mist: { ...base, zenith: [0.012, 0.022, 0.03], horizon: [0.034, 0.052, 0.058], glow: [0, 0, 0], glowAt: 0, moon: { at: [14, 14], size: 0.026, colour: [0.8, 0.95, 0.92], light: [0.24, 0.32, 0.32] }, cloud: { cover: 0.4, soft: 0.3, colour: [0.026, 0.04, 0.046] }, air: { thick: 0.0052, height: 26, shine: 0.7 }, stars: 0.15, sea: 0.5, wind: 7, from: 3, foam: 0.1, beam: [1, 0.9, 0.7], exposure: 1.25 },
  harvest: { ...base, zenith: [0.01, 0.007, 0.018], horizon: [0.05, 0.022, 0.02], glow: [0.16, 0.04, 0.02], glowAt: 8, moon: { at: [8, 10.5], size: 0.062, colour: [2.5, 0.95, 0.34], light: [0.62, 0.27, 0.13] }, cloud: { cover: 0.5, soft: 0.13, colour: [0.02, 0.011, 0.014] }, air: { thick: 0.0014, height: 40, shine: 0.5 }, stars: 0.5, sea: 1.1, wind: 13, from: 2.9, foam: 0.5, beam: [1, 0.88, 0.68] },
  storm: { ...base, zenith: [0.008, 0.012, 0.018], horizon: [0.022, 0.03, 0.038], glow: [0, 0, 0], glowAt: 0, moon: { at: [-24, 22], size: 0.028, colour: [0.9, 1, 1.1], light: [0.15, 0.19, 0.25] }, cloud: { cover: 0.33, soft: 0.3, colour: [0.018, 0.024, 0.032] }, air: { thick: 0.0021, height: 60, shine: 0.3 }, stars: 0, sea: 1.75, wind: 19, from: 2.6, foam: 1, rain: 1, storm: 1, beam: [1, 0.9, 0.72] },
};
