// The picture: glow, film colours, and the mirror of the wet floor.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const pass = (fragment: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: `varying vec2 vUv; ${fragment}`, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const target = (samples = 0, depth = false) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples });
export class Lens {
  private main: THREE.WebGLRenderTarget; private down = Array.from({ length: 5 }, () => target()); private up = Array.from({ length: 4 }, () => target()); private quad = new FullScreenQuad();
  private shrink = pass("uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 o) { vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 2.2, l) / (1.0 + l * 0.12); } return c; } void main() { vec3 c = g(vec2(0.0)) * 0.25 + (g(vec2(1.0)) + g(vec2(-1.0, 1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0))) * 0.125 + (g(vec2(2.0, 0.0)) + g(vec2(-2.0, 0.0)) + g(vec2(0.0, 2.0)) + g(vec2(0.0, -2.0))) * 0.0625; gl_FragColor = vec4(max(c, 0.0), 1.0); }", { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  private widen = pass("uniform sampler2D t, big; uniform vec2 px; void main() { vec3 c = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(t, vUv + vec2(x, y) * px).rgb * (2.0 - abs(float(x))) * (2.0 - abs(float(y))) / 16.0; gl_FragColor = vec4(c * 0.85 + texture2D(big, vUv).rgb, 1.0); }", { t: { value: null }, big: { value: null }, px: { value: new THREE.Vector2() } });
  readonly last = pass(/* glsl */ `uniform sampler2D a, b; uniform float time, flash, dim; uniform vec3 tint;
    vec3 film(vec3 x) { const mat3 m = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), n = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); x = m * x; x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081); return clamp(n * x, 0.0, 1.0); }
    void main() { vec2 e = vUv - 0.5; float r = dot(e, e); vec3 c = texture2D(a, vUv).rgb; c.r = mix(c.r, texture2D(a, vUv + e * r * 0.004).r, 0.8); c.b = mix(c.b, texture2D(a, vUv - e * r * 0.004).b, 0.8); c += texture2D(b, vUv).rgb * 0.085; c = c * (1.0 - r * 0.75) + tint * flash; c = film(c * 1.15 * (1.0 - dim)); c = pow(max(c, 0.0), vec3(1.0 / 2.2)); c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.016; gl_FragColor = vec4(c, 1.0); }`, { a: { value: null }, b: { value: null }, time: { value: 0 }, flash: { value: 0 }, dim: { value: 0 }, tint: { value: new THREE.Color(0xffffff) } });
  constructor(samples: number) { this.main = target(samples, true); }
  size(w: number, h: number) { this.main.setSize(w, h); this.down.forEach((d, i) => d.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); this.up.forEach((d, i) => d.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  private run(r: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); this.quad.render(r); }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, time: number) {
    r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); const s = this.shrink.uniforms, w = this.widen.uniforms; let from = this.main;
    this.down.forEach((d, i) => { s["t"]!.value = from.texture; (s["px"]!.value as THREE.Vector2).set(1 / from.width, 1 / from.height); s["first"]!.value = i ? 0 : 1; this.run(r, this.shrink, d); from = d; });
    for (let i = 3; i >= 0; i--) { const t = i === 3 ? this.down[4]! : this.up[i + 1]!; w["t"]!.value = t.texture; w["big"]!.value = this.down[i]!.texture; (w["px"]!.value as THREE.Vector2).set(1 / t.width, 1 / t.height); this.run(r, this.widen, this.up[i]!); }
    const l = this.last.uniforms; l["a"]!.value = this.main.texture; l["b"]!.value = this.up[0]!.texture; l["time"]!.value = time; this.run(r, this.last, null);
  }
  free() { for (const t of [this.main, ...this.down, ...this.up]) t.dispose(); }
}

/** What the floor (y = 0) mirrors. Its small copies are the blur of a rough floor. */
export class Mirror {
  readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); readonly matrix = { value: new THREE.Matrix4() }; readonly map = { value: this.target.texture }; readonly power = { value: 1 }; private eye = new THREE.PerspectiveCamera();
  size(w: number, h: number) { this.target.setSize(Math.max(4, w | 0), Math.max(4, h | 0)); }
  /** Everything on layer 3 is the floor itself and does not mirror. */
  update(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const e = this.eye, p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), look = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
    e.position.set(p.x, -p.y, p.z); e.up.set(up.x, -up.y, up.z); e.lookAt(p.x + look.x, -p.y - look.y, p.z + look.z); e.far = camera.far; e.updateMatrixWorld(); e.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    // the near plane becomes the floor, so nothing below it shows
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0).applyMatrix4(e.matrixWorldInverse), c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), m = e.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(c.x) + m[8]!) / m[0]!, (Math.sign(c.y) + m[9]!) / m[5]!, -1, (1 + m[10]!) / m[14]!); c.multiplyScalar(2 / c.dot(q)); m[2] = c.x; m[6] = c.y; m[10] = c.z + 1 - 0.003; m[14] = c.w;
    e.layers.set(0); const shadows = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.target); r.clear(); r.render(scene, e); r.shadowMap.autoUpdate = shadows;
  }
  /** Makes a floor material wet. */
  wet(m: THREE.MeshStandardMaterial, dry: number) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uMir: this.map, uMirAt: this.matrix, uMirOn: this.power }); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uMirAt; varying vec4 vMir; varying vec3 vOn;").replace("#include <project_vertex>", "#include <project_vertex>\n vOn = (modelMatrix * vec4(transformed, 1.0)).xyz; vMir = uMirAt * vec4(vOn, 1.0);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
        uniform sampler2D uMir; uniform float uMirOn; varying vec4 vMir; varying vec3 vOn; float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0)), f.x), f.y); }`)
        .replace("#include <opaque_fragment>", /* glsl */ `{ float pud = vn(vOn.xz * 0.42) * 0.6 + vn(vOn.xz * 1.3 + 7.0) * 0.28 + vn(vOn.xz * 5.0) * 0.12, water = smoothstep(0.5, 0.62, pud), nv = max(dot(normalize(vViewPosition), normal), 0.0), f = 0.09 + 0.91 * pow(1.0 - nv, 3.2);
          vec2 uv = vMir.xy / vMir.w + (vec2(vn(vOn.xz * 9.0), vn(vOn.xz * 9.0 + 31.0)) - 0.5) * mix(0.022, 0.004, water); vec3 r = textureLod(uMir, uv, mix(3.6, 0.6, water)).rgb; outgoingLight = outgoingLight * mix(1.0, 0.55, water) + min(r, vec3(6.0)) * f * mix(${(1 - dry).toFixed(2)}, 1.0, water) * uMirOn; }
        #include <opaque_fragment>`);
    };
    return m;
  }
}
