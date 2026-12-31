// The sea: long swells that the game also works out for the ships (Swell), and on top of them two patches of real wave spectrum, turned
// into waves on the graphics card with an inverse Fourier transform. Where the water folds over itself, foam appears and fades slowly.
import * as THREE from "three"; import { FullScreenQuad } from "three/addons/postprocessing/Pass.js"; import { LIGHT, random, U } from "./shared.ts";

const WAVES = 6;
export class Swell {
  readonly waves = Array.from({ length: WAVES }, () => new THREE.Vector4()); readonly steep = { value: 0.75 };
  /** `sea` is the height of the big waves: 0.4 is calm, 2 is a storm. */
  set(sea: number, wind: number) {
    const rnd = random(5);
    [150, 104, 73, 55, 41, 31].forEach((length, i) => { const dir = wind + (rnd() - 0.5) * 1.5, k = (2 * Math.PI) / length; this.waves[i].set(Math.sin(dir) * k, -Math.cos(dir) * k, sea * length * 0.0092, Math.sqrt(9.81 * k)); });
  }
  /** Height and slope of the swell at a place of the sea. */
  at(x: number, z: number, t: number, out: { y: number; sx: number; sz: number }) {
    let px = x, pz = z;
    for (let pass = 0; pass < 3; pass++) {
      let dx = 0, dz = 0, y = 0, sx = 0, sz = 0;
      for (const w of this.waves) { const k = Math.hypot(w.x, w.y), f = w.x * px + w.y * pz - w.w * t, c = Math.cos(f), s = Math.sin(f); dx += (w.x / k) * w.z * c * this.steep.value; dz += (w.y / k) * w.z * c * this.steep.value; y += w.z * s; sx += w.x * w.z * c; sz += w.y * w.z * c; }
      out.y = y; out.sx = sx; out.sz = sz; px = x - dx; pz = z - dz;
    }
    return out;
  }
}

const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

/** One patch of the spectrum: `size` metres, waves between `short` and `long` metres. */
class Patch {
  readonly out: THREE.WebGLRenderTarget; readonly foam: THREE.WebGLRenderTarget[]; private spectrum: THREE.DataTexture; private work: THREE.WebGLRenderTarget[]; private flip = 0;
  private evolve; private butterfly; private fold; private fs = new FullScreenQuad(); readonly n: number; readonly size: number; private short: number; private long: number; private seed: number;
  constructor(n: number, size: number, short: number, long: number, seed: number) {
    this.n = n; this.size = size; this.short = short; this.long = long; this.seed = seed;
    const target = (mips: boolean) => { const t = new THREE.WebGLRenderTarget(n, n, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: mips ? THREE.LinearFilter : THREE.NearestFilter, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, generateMipmaps: mips }); return t; };
    this.out = target(true); this.work = [target(false), target(false)];
    this.foam = [0, 1].map(() => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }));
    this.spectrum = new THREE.DataTexture(new Float32Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.FloatType); this.spectrum.minFilter = this.spectrum.magFilter = THREE.NearestFilter;
    this.evolve = quad(/* glsl */ `precision highp float; precision highp int; uniform sampler2D h0; uniform float t, L; uniform int N; layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      vec2 mul(vec2 p, vec2 q) { return vec2(p.x*q.x - p.y*q.y, p.x*q.y + p.y*q.x); }
      void main() { ivec2 i = ivec2(gl_FragCoord.xy); vec2 n = vec2(i.x < N/2 ? i.x : i.x - N, i.y < N/2 ? i.y : i.y - N), k = n * 6.2831853 / L; float m = length(k); vec4 s = texelFetch(h0, i, 0);
        if (m < 1e-5) { a = b = vec4(0.0); return; } float w = sqrt(9.81 * m) * t; vec2 e = vec2(cos(w), sin(w)), h = mul(s.xy, e) + mul(vec2(s.z, -s.w), vec2(e.x, -e.y)), ih = vec2(-h.y, h.x);
        vec2 dx = -ih * k.x / m, dz = -ih * k.y / m, dxz = h * k.x * k.y / m, sx = ih * k.x, sz = ih * k.y, dxx = h * k.x * k.x / m, dzz = h * k.y * k.y / m;
        a = vec4(dx + vec2(-h.y, h.x), dz + vec2(-dxz.y, dxz.x)); b = vec4(sx + vec2(-sz.y, sz.x), dxx + vec2(-dzz.y, dzz.x)); }`, { h0: { value: this.spectrum }, t: { value: 0 }, L: { value: size }, N: { value: n } });
    this.butterfly = quad(/* glsl */ `precision highp float; precision highp int; uniform sampler2D p, q; uniform int N, S; uniform bool across; layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      vec4 mul(vec2 e, vec4 v) { return vec4(e.x*v.x - e.y*v.y, e.x*v.y + e.y*v.x, e.x*v.z - e.y*v.w, e.x*v.w + e.y*v.z); }
      void main() { ivec2 c = ivec2(gl_FragCoord.xy); int i = across ? c.x : c.y, half_ = S / 2, even = (i / S) * half_ + i % half_, odd = even + N / 2; ivec2 e = across ? ivec2(even, c.y) : ivec2(c.x, even), o = across ? ivec2(odd, c.y) : ivec2(c.x, odd);
        float g = 6.2831853 * float(i) / float(S); vec2 w = vec2(cos(g), sin(g)); a = texelFetch(p, e, 0) + mul(w, texelFetch(p, o, 0)); b = texelFetch(q, e, 0) + mul(w, texelFetch(q, o, 0)); }`, { p: { value: null }, q: { value: null }, N: { value: n }, S: { value: 2 }, across: { value: true } });
    this.fold = quad(/* glsl */ `precision highp float; uniform sampler2D a, b, old; uniform float keep, bias; out vec4 c; void main() { ivec2 i = ivec2(gl_FragCoord.xy); float xz = texelFetch(a, i, 0).w; vec2 d = texelFetch(b, i, 0).zw * 1.25;
        float j = (1.0 + d.x) * (1.0 + d.y) - xz * xz * 1.5; c = vec4(clamp(max(texelFetch(old, i, 0).r * keep - 0.0015, (bias - j) * 1.6), 0.0, 1.2), 0.0, 0.0, 1.0); }`, { a: { value: null }, b: { value: null }, old: { value: null }, keep: { value: 0.985 }, bias: { value: 0.55 } });
  }
  /** Waves that a wind of `speed` m/s makes towards `dir`. */
  wind(speed: number, dir: number, gain: number, bias: number) {
    const { n, size } = this, d = this.spectrum.image.data as Float32Array, rnd = random(this.seed), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const dk = (2 * Math.PI) / size, peak = 0.855 * 9.81 / speed, wx = Math.sin(dir), wz = -Math.cos(dir), h = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const kx = (i < n / 2 ? i : i - n) * dk, kz = (j < n / 2 ? j : j - n) * dk, k = Math.hypot(kx, kz), g1 = gauss(), g2 = gauss(); if (k < 1e-6) continue;
      const length = (2 * Math.PI) / k; if (length < this.short || length > this.long) continue;
      const w = Math.sqrt(9.81 * k), sigma = w > peak ? 0.09 : 0.07, r = Math.exp(-((w - peak) ** 2) / (2 * sigma * sigma * peak * peak)), S = (0.0081 * 9.81 ** 2 / w ** 5) * Math.exp(-1.25 * (peak / w) ** 4) * 3.3 ** r;
      const c = (kx * wx + kz * wz) / k, spread = 0.06 + 0.94 * (c > 0 ? c ** 2 : 0.04 * c * c), dwdk = 9.81 / (2 * w), amp = gain * Math.sqrt(2 * S * (spread * 2 / Math.PI) * dwdk / k * dk * dk) * Math.exp(-((this.short * 0.6 / length) ** 2)) * 0.5;
      h[(i + j * n) * 2] = g1 * amp; h[(i + j * n) * 2 + 1] = g2 * amp;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (i + j * n) * 2, b = (((n - i) % n) + ((n - j) % n) * n) * 2; d.set([h[a], h[a + 1], h[b], h[b + 1]], a * 2); }
    this.spectrum.needsUpdate = true; this.fold.uniforms.bias.value = bias;
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget) { this.fs.material = m; r.setRenderTarget(to); this.fs.render(r); }
  update(r: THREE.WebGLRenderer, t: number, dt: number) {
    this.evolve.uniforms.t.value = t; let from = this.work[0], to = this.work[1]; this.pass(r, this.evolve, from); const u = this.butterfly.uniforms;
    for (const across of [true, false]) for (let s = 2; s <= this.n; s *= 2) { u.p.value = from.textures[0]; u.q.value = from.textures[1]; u.S.value = s; u.across.value = across; const last = !across && s === this.n; this.pass(r, this.butterfly, last ? this.out : to); [from, to] = [to, from]; }
    const f = this.fold.uniforms; f.a.value = this.out.textures[0]; f.b.value = this.out.textures[1]; f.old.value = this.foam[this.flip].texture; f.keep.value = Math.pow(0.45, dt); this.flip ^= 1; this.pass(r, this.fold, this.foam[this.flip]);
  }
  get foamMap() { return this.foam[this.flip].texture; }
}

export const WAKES = 10;
export class Ocean {
  readonly mesh: THREE.Mesh; readonly swell = new Swell(); private patches: Patch[]; readonly u;
  constructor(fine: boolean, fft: number) {
    this.patches = [new Patch(fft, 210, 6, 58, 11), new Patch(fft, 31, 0.5, 6, 23)];
    const around = fine ? 440 : 260, rings = fine ? 230 : 140, pos = new Float32Array((around + 1) * (rings + 1) * 3), index: number[] = [];
    for (let j = 0, k = 0; j <= rings; j++) { const q = j / rings, d = 14 + 330 * q ** 1.5 + 6200 * q ** 9; for (let i = 0; i <= around; i++, k += 3) { const a = (i / around) * Math.PI * 2; pos[k] = Math.sin(a) * d; pos[k + 2] = -Math.cos(a) * d; if (i < around && j < rings) { const o = j * (around + 1) + i, b = o + around + 1; index.push(o, o + 1, b, b, o + 1, b + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9000);
    const [a, b] = this.patches;
    this.u = { ...U, uWave: { value: this.swell.waves }, uSteep: this.swell.steep, uSky: { value: null as THREE.CubeTexture | null }, uDepth: { value: null as THREE.Texture | null }, uScreen: { value: new THREE.Vector2(1, 1) }, uClip: { value: new THREE.Vector2(1, 9000) },
      uDisp0: { value: a.out.textures[0] }, uDer0: { value: a.out.textures[1] }, uDisp1: { value: b.out.textures[0] }, uDer1: { value: b.out.textures[1] }, uFoam0: { value: a.foamMap }, uFoam1: { value: b.foamMap }, uSize: { value: new THREE.Vector2(a.size, b.size) },
      uWake: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uWakeOn: { value: new Float32Array(WAKES) }, uDeepCol: { value: new THREE.Vector3(0.004, 0.018, 0.026) }, uFoamy: { value: 1 }, uRing: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) } };
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: /* glsl */ `
      precision highp float; uniform vec4 uWave[${WAVES}]; uniform float uSteep, uTime; uniform sampler2D uDisp0, uDisp1; uniform vec2 uSize; out vec3 vAt; out vec2 vFlat; out float vLift;
      void main() { vec3 p = position; vec2 x = p.xz; float d = length(x); vec3 o = vec3(0.0);
        for (int i = 0; i < ${WAVES}; i++) { vec4 w = uWave[i]; float f = dot(w.xy, x) - w.w * uTime, k = length(w.xy); o.xz += w.xy / k * w.z * uSteep * cos(f); o.y += w.z * sin(f); }
        o += textureLod(uDisp0, x / uSize.x, 0.0).xyz * (1.0 - smoothstep(500.0, 1500.0, d)); o += textureLod(uDisp1, x / uSize.y, 0.0).xyz * (1.0 - smoothstep(60.0, 190.0, d)); o *= 1.0 - smoothstep(1500.0, 4200.0, d);
        vFlat = x; vLift = o.y; vAt = p + o; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0); }`, fragmentShader: /* glsl */ `
      precision highp float; precision highp int; ${LIGHT}
      uniform vec4 uWave[${WAVES}], uWake[${WAKES}], uRing[6]; uniform float uWakeOn[${WAKES}], uFoamy; uniform highp sampler2D uDepth; uniform samplerCube uSky; uniform sampler2D uDer0, uDer1, uFoam0, uFoam1; uniform vec2 uSize, uScreen, uClip; uniform vec3 uDeepCol;
      in vec3 vAt; in vec2 vFlat; in float vLift; out vec4 colour;
      float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
      void main() {
        vec2 x = vFlat; vec3 V = cameraPosition - vAt; float far = length(V); V /= far; vec2 s = vec2(0.0);
        for (int i = 0; i < ${WAVES}; i++) { vec4 w = uWave[i]; s += w.xy * w.z * cos(dot(w.xy, x) - w.w * uTime); }
        float f1 = 1.0 - smoothstep(120.0, 700.0, far), f2 = 1.0 - smoothstep(25.0, 170.0, far); vec4 d0 = texture(uDer0, x / uSize.x), d1 = texture(uDer1, x / uSize.y); vec2 y = mat2(0.8, 0.6, -0.6, 0.8) * x; vec2 fine = texture(uDer1, y / (uSize.y * 0.27) + uTime * 0.012).xy;
        s += d0.xy + d1.xy * (0.35 + 0.65 * f1) + fine * 0.42 * f2; vec3 N = normalize(vec3(-s.x, 1.0, -s.y)); float slope = clamp(length(s), 0.0, 1.5);
        float nv = max(dot(N, V), 0.02), rough = mix(0.34, 0.13, f1), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) / (1.0 + 2.2 * rough); vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.015;
        // foam: folding water, the wakes of the ships, rings of splashes, and where the sea touches rocks and hulls
        float cells = texture(uNoise, x * 0.045 + s * 0.05).g, small = texture(uNoise, x * 0.19 - s * 0.03).g, cloud = texture(uNoise, x * 0.009 + uTime * 0.002).r;
        float foam = texture(uFoam0, x / uSize.x).r * 1.15 + texture(uFoam1, x / uSize.y).r * 0.5 * f1;
        for (int i = 0; i < ${WAKES}; i++) { if (uWakeOn[i] <= 0.0) continue; vec2 q = x - uWake[i].xy; vec2 dir = uWake[i].zw; float back = -dot(q, dir), side = abs(dot(q, vec2(-dir.y, dir.x))); if (back < -24.0 || back > 95.0 || side > 34.0) continue;
          float hull = exp(-pow(max(abs(back) - 9.0, 0.0) / 5.0, 2.0) - side * side / 26.0), open = 3.0 + max(back, 0.0) * 0.2; foam += uWakeOn[i] * (hull * 0.42 + step(0.0, back + 14.0) * exp(-max(back, 0.0) / 34.0) * (exp(-pow((side - open) / 1.9, 2.0)) * 0.62 + exp(-side * side / (open * open)) * 0.4)); }
        for (int i = 0; i < 6; i++) { if (uRing[i].w <= 0.0) continue; float q = length(x - uRing[i].xy); q += (cloud - 0.5) * uRing[i].z * 0.7 + (cells - 0.5) * 2.0; foam += uRing[i].w * (exp(-pow((q - uRing[i].z) / (1.5 + uRing[i].z * 0.24), 2.0)) * 0.72 + 0.62 * exp(-q * q / (uRing[i].z * uRing[i].z * 0.5 + 1.0))); }
        vec2 uv = gl_FragCoord.xy / uScreen; float z = texture(uDepth, uv).r; float solid = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)), mine = uClip.x * uClip.y / (uClip.y - gl_FragCoord.z * (uClip.y - uClip.x)); float gap = (solid - mine) * (0.35 + 0.65 * V.y);
        float shore = gap > 0.0 ? exp(-gap * 0.42) : 0.0; foam += shore * (0.3 + 0.45 * cloud + 0.22 * sin(uTime * 1.3 + x.x * 0.12 + x.y * 0.15 + cloud * 9.0));
        foam *= uFoamy; float lace = cells * 0.62 + small * 0.5; foam = smoothstep(0.32, 0.95, foam * (0.42 + lace) + (lace - 0.62) * 0.35 * min(foam * 2.0, 1.0)); foam = clamp(foam, 0.0, 1.0);
        // light: the sky, the moon's path, the lamp, lightning
        vec3 sky = textureLod(uSky, R, rough * 7.0).rgb; float facing = clamp(0.42 + dot(d0.xy * 1.5 + d1.xy * f1 + s * 0.35, -uMoonDir.xz) * 1.7 + (d0.x + d1.x * f1) * 0.5, 0.0, 1.7);
        vec3 c = mix(uDeepCol * (0.4 + 1.3 * facing * facing + 0.6 * smoothstep(-1.0, 4.0, vLift)), sky * (0.7 + 0.5 * facing), F) + (uMoonCol * 0.02 + uAirCol * 0.16) * facing * facing * (0.35 + 0.65 * smoothstep(-2.0, 3.0, vLift));
        vec3 H = normalize(uMoonDir + V); c += uMoonCol * ggx(max(dot(N, H), 0.0), rough * 0.9) * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * max(dot(N, uMoonDir), 0.0) * 1.15;
        vec3 L = uLamp - vAt; float ld = length(L); L /= ld; float beam = beamShape(vAt) * beamFall(ld); if (beam > 0.002) beam *= beamShadow(vAt + vec3(0.0, 0.4, 0.0)); vec3 HL = normalize(L + V); float nl = max(dot(N, L), 0.0);
        vec3 lamp = uBeamCol * beam; c += lamp * (ggx(max(dot(N, HL), 0.0), 0.24) * 0.2 + (0.05 + 0.3 * slope) * vec3(0.3, 0.74, 0.66) * (0.15 + 1.1 * nl) + 0.09 * smoothstep(0.0, 3.5, vLift) * vec3(0.3, 1.0, 0.8));
        c += vec3(0.6, 0.72, 1.0) * uFlash * (0.05 + 0.5 * F + 0.5 * ggx(max(dot(N, normalize(uFlashDir + V)), 0.0), 0.35) * 0.08);
        vec3 white = uAirCol * 1.5 + uMoonCol * (0.05 + 0.16 * max(dot(N, uMoonDir), 0.0)) + lamp * (0.6 + 2.2 * nl) + vec3(0.6, 0.7, 1.0) * uFlash * 0.4; c = mix(c, white * (0.62 + 0.38 * small), foam * 0.88);
        colour = vec4(throughAir(c, vAt, cameraPosition), 1.0); }` });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  /** `sea`: height of the swell, `wind`: m/s, `dir`: radians, `foamy`: how white the sea gets. */
  weather(sea: number, wind: number, dir: number, foamy: number) { this.swell.set(sea, dir); this.patches[0].wind(wind, dir, 0.75 + foamy * 1.25, 0.42 + foamy * 0.26); this.patches[1].wind(wind, dir, 0.85 + foamy * 0.75, 0.38 + foamy * 0.16); this.u.uFoamy.value = 0.8 + foamy * 0.4; }
  update(r: THREE.WebGLRenderer, t: number, dt: number) { for (const p of this.patches) p.update(r, t, dt); this.u.uFoam0.value = this.patches[0].foamMap; this.u.uFoam1.value = this.patches[1].foamMap; }
}
