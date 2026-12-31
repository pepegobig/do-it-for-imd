// One light model for everything: the sea, the ships, the rocks, the rain and the air all read these values, so a change is seen everywhere.
import * as THREE from "three";

/** Tileable value noise. `size` is the period in cells. */
function lattice(size: number, dims: number, rnd: () => number) { const a = new Float32Array(size ** dims); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; }
export function random(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ease = (t: number) => t * t * (3 - 2 * t);

/** r: soft clouds, g: cells (foam), b: fine noise, a: a second cloud pattern */
function flatNoise(n = 256) {
  const rnd = random(7), out = new Uint8Array(n * n * 4), octave = [4, 8, 16, 32, 64].map((p) => ({ p, a: lattice(p, 2, rnd), b: lattice(p, 2, rnd) }));
  const at = (l: Float32Array, p: number, u: number, v: number) => { const x = u * p, y = v * p, i = Math.floor(x), j = Math.floor(y), f = ease(x - i), g = ease(y - j), c = (a: number, b: number) => l[(a % p) + (b % p) * p]; return (c(i, j) * (1 - f) + c(i + 1, j) * f) * (1 - g) + (c(i, j + 1) * (1 - f) + c(i + 1, j + 1) * f) * g; };
  const cells = 14, spots = Array.from({ length: cells * cells }, () => [rnd(), rnd()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n; let a = 0, b = 0, w = 0.5;
    for (const o of octave) { a += w * at(o.a, o.p, u, v); b += w * at(o.b, o.p, u, v); w *= 0.5; }
    const cx = Math.floor(u * cells), cy = Math.floor(v * cells); let d1 = 9, d2 = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const s = spots[((cx + i + cells) % cells) + ((cy + j + cells) % cells) * cells], d = Math.hypot(cx + i + s[0] - u * cells, cy + j + s[1] - v * cells); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    const k = (x + y * n) * 4; out[k] = a * 255; out[k + 1] = Math.min(255, (1 - Math.min(1, (d2 - d1) * 1.7)) * 255); out[k + 2] = rnd() * 255; out[k + 3] = b * 255;
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function solidNoise(n = 32) {
  const rnd = random(19), out = new Uint8Array(n ** 3), layers = [4, 8, 16].map((p) => ({ p, l: lattice(p, 3, rnd) }));
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, w = 0.57;
    for (const { p, l } of layers) {
      const q = [x, y, z].map((c) => (c / n) * p), i = q.map(Math.floor), f = q.map((c, k) => ease(c - i[k])); let s = 0;
      for (let c = 0; c < 8; c++) { const o = [c & 1, (c >> 1) & 1, c >> 2]; s += l[((i[0] + o[0]) % p) + ((i[1] + o[1]) % p) * p + ((i[2] + o[2]) % p) * p * p] * o.reduce((m, b, k) => m * (b ? f[k] : 1 - f[k]), 1); }
      v += w * s; w *= 0.5;
    }
    out[x + y * n + z * n * n] = Math.min(255, v * 255);
  }
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
export const LAMP = new THREE.Vector3(0, 44, 0);
export const U = {
  uTime: { value: 0 }, uLamp: { value: LAMP }, uBeam: { value: new THREE.Vector4(0, -0.1, 0.16, 1) }, uBeamCol: v3(1, 0.86, 0.62),
  uMoonDir: v3(0, 0.3, -1), uMoonCol: v3(0.2, 0.25, 0.35), uAirCol: v3(), uAir: v3(0.002, 60, 0.4), uFlash: { value: 0 }, uFlashDir: v3(0, 0.3, -1),
  uNoise: { value: flatNoise() }, uNoise3: { value: solidNoise() }, uShadow: { value: null as THREE.Texture | null }, uShadowMat: { value: new THREE.Matrix4() },
};
/** Points of the game: degrees from straight ahead and metres from the lamp, on the sea. */
export const place = (angle: number, metres: number, out = new THREE.Vector3()) => { const a = (angle * Math.PI) / 180; return out.set(Math.sin(a) * metres, 0, -Math.cos(a) * metres); };

export const LIGHT = /* glsl */ `
uniform float uTime, uFlash; uniform vec3 uLamp, uBeamCol, uMoonDir, uMoonCol, uAirCol, uAir, uFlashDir; uniform vec4 uBeam;
uniform sampler2D uNoise; uniform highp sampler3D uNoise3; uniform highp sampler2D uShadow; uniform mat4 uShadowMat;
// How much of the lamp's light goes towards p: a hot core where the lens is tilted, and a dimmer fan over the whole width of the beam.
float beamShape(vec3 p) {
  vec3 d = p - uLamp; float L = max(length(d), 0.01); vec3 n = d / L;
  float az = atan(n.x, -n.z) - uBeam.x, el = asin(clamp(n.y, -1.0, 1.0)); az -= 6.2831853 * floor((az + 3.14159265) / 6.2831853);
  float a = az / uBeam.z, e = (el - uBeam.y) / 0.13;
  float core = exp(-a * a * 2.6 - e * e), fan = (1.0 - smoothstep(0.35, 1.18, abs(a))) * (1.0 - smoothstep(-0.005, 0.05, el)) * smoothstep(-1.25, -0.5, el);
  return (core * 1.15 + fan * 0.42) * uBeam.w;
}
// The shaft in the air: a cone that starts as wide as the lens.
float beamAir(vec3 p) {
  vec3 ax = vec3(sin(uBeam.x) * cos(uBeam.y), sin(uBeam.y), -cos(uBeam.x) * cos(uBeam.y)), d = p - uLamp; float along = dot(d, ax); if (along < 0.0) return 0.0;
  float off = length(d - ax * along) / (1.0 + along * uBeam.z * 0.82); return (exp(-off * off * 2.2) + 0.16 * exp(-off * off * 0.5)) * uBeam.w * smoothstep(0.6, 3.0, along);
}
float beamFall(float L) { return 1.0 / (1.0 + L * L * 0.000024); }
float beamShadow(vec3 p) {
  vec4 q = uShadowMat * vec4(p, 1.0); if (q.w <= 1.0) return 1.0;
  vec3 s = q.xyz / q.w * 0.5 + 0.5; if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) return 1.0;
  return s.z - 0.0009 > texture(uShadow, s.xy).r ? 0.12 : 1.0;
}
vec3 airColour(vec3 d) {
  float m = max(dot(d, uMoonDir), 0.0);
  return uAirCol + uMoonCol * uAir.z * (m * m * 0.18 + pow(m, 24.0) * 0.5) + vec3(0.55, 0.65, 0.95) * uFlash * (0.16 + 0.3 * max(dot(d, uFlashDir), 0.0));
}
float airAmount(vec3 cam, vec3 d, float L) { float y = abs(d.y) < 1e-4 ? 1e-4 : d.y; return 1.0 - exp(-uAir.x * uAir.y * exp(-max(cam.y, 0.0) / uAir.y) * (1.0 - exp(clamp(-L * y / uAir.y, -30.0, 30.0))) / y); }
vec3 throughAir(vec3 c, vec3 p, vec3 cam) { vec3 v = p - cam; float L = length(v); v /= L; return mix(c, airColour(v), clamp(airAmount(cam, v, L), 0.0, 1.0)); }
`;

export interface Ghost { uBurn: { value: number }; uSeen: { value: number }; uTint: { value: THREE.Color }; uLit: { value: number }; uDeep: { value: number }; /** from the world to the ship, so the burn marks stay in place */ uHome: { value: THREE.Matrix4 } }
/** Teaches a standard material the lamp, the lightning and the air of this world. With `ghost` it can also burn away. */
export function light(m: THREE.MeshStandardMaterial, ghost?: Ghost, kind: "solid" | "cloth" | "wet" = "solid") {
  const cloth = kind === "cloth";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, ghost ?? {});
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt, vLocal; uniform float uTime; ${ghost ? "uniform mat4 uHome;" : ""}`)
      .replace("#include <project_vertex>", /* glsl */ `vec4 atWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atWorld = instanceMatrix * atWorld;
        #endif
        atWorld = modelMatrix * atWorld; vLocal = ${ghost ? "(uHome * atWorld).xyz" : "atWorld.xyz"};
        ${cloth ? "atWorld.xyz += normalize(mat3(modelMatrix) * objectNormal + 1e-5) * (sin(uTime * 2.1 + vLocal.y * 0.5 + vLocal.x * 0.4) * 0.22 + sin(uTime * 5.3 + vLocal.y * 1.6 + vLocal.x) * 0.06);" : ""}
        vAt = atWorld.xyz; vec4 mvPosition = viewMatrix * atWorld; gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt, vLocal;\n${LIGHT}
      ${ghost ? "uniform float uBurn, uSeen, uLit, uDeep; uniform vec3 uTint; vec3 fire = vec3(0.0);" : ""}`)
      .replace("#include <alphamap_fragment>", `#include <alphamap_fragment>\n${ghost ? /* glsl */ `
        { vec3 q = vLocal * 0.055; float n = texture(uNoise3, q).r * 0.62 + texture(uNoise3, q * 3.7 + 0.31).r * 0.38;
          float grey = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, 0.35) * ${cloth ? "0.8" : "0.62"};
          ${cloth ? "if (texture(uNoise, vLocal.xy * 0.035 + vLocal.z * 0.02).g * 0.6 + n * 0.62 > 0.83) discard;" : ""}
          float b = uBurn * 1.2 - 0.12, k = (n - 0.24) * 1.75 - b; if (k < 0.0) discard;
          float edge = 1.0 - smoothstep(0.0, 0.05 + 0.1 * uBurn, k), wide = 1.0 - smoothstep(0.0, 0.3, k);
          fire = step(0.012, uBurn) * (vec3(9.0, 3.1, 0.55) * edge * edge * 1.3 + vec3(1.5, 0.22, 0.02) * wide * uBurn) * (0.45 + uLit * 0.8);
          diffuseColor.rgb *= 1.0 - wide * uBurn * 0.85;
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTime * 37.0820393); if (dither > uSeen) discard; }` : ""}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${kind === "wet" ? "{ float dry = smoothstep(0.5, 9.0, vAt.y + texture(uNoise, vAt.xz * 0.03).r * 5.0 - 2.5); diffuseColor.rgb *= mix(0.34, 0.8, dry); roughnessFactor = mix(0.22, 0.85, dry); }" : ""}`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        { vec3 L = uLamp - vAt; float far = length(L); L /= far; vec3 l = normalize((viewMatrix * vec4(L, 0.0)).xyz), v = normalize(vViewPosition), h = normalize(l + v);
          float shape = beamShape(vAt), lit = max(dot(normal, l), 0.0) * 0.86 + 0.14;
          float r = max(roughnessFactor, 0.16), a2 = r * r * r * r, nh = max(dot(normal, h), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
          vec3 base = diffuseColor.rgb * (1.0 - metalnessFactor * 0.8);
          outgoingLight += uBeamCol * shape * beamFall(far) * ${ghost ? "(0.35 + 0.65 * uSeen) *" : ""} (base * lit * 10.5 + mix(vec3(0.04), diffuseColor.rgb, metalnessFactor) * a2 / (3.14159 * d * d + 1e-4) * max(dot(normal, l), 0.0) * 2.0);
          vec3 fl = normalize((viewMatrix * vec4(uFlashDir, 0.0)).xyz); outgoingLight += diffuseColor.rgb * vec3(0.7, 0.8, 1.1) * uFlash * (0.35 + 1.1 * max(dot(normal, fl), 0.0));
          ${ghost ? /* glsl */ `float rim = 1.0 - abs(dot(normal, v)); float low = exp(-max(vAt.y, 0.0) * 0.12);
          float haze = texture(uNoise3, vLocal * 0.045 + vec3(0.0, -uTime * 0.09, uTime * 0.03)).r; haze = smoothstep(0.3, 0.75, haze);
          outgoingLight += uTint * (rim * rim * (0.08 + 0.5 * haze) * 0.6 + (0.4 + 1.5 * haze * haze) * dot(diffuseColor.rgb, vec3(0.62)) + 0.012 + haze * 0.022 + low * 0.05) * (1.0 - 0.7 * uLit) * (1.0 - uDeep);
          outgoingLight += fire;` : ""} outgoingLight = throughAir(outgoingLight, vAt, cameraPosition); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `air${ghost ? "ghost" : ""}${kind}`;
  return m;
}
