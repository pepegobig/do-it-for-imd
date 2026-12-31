// The free props (Poly Haven, CC0) and surfaces of the front page, as small files. node tools/world.mjs <folder with the downloads>
// ../storm-watch/tools/fetch.py gets the downloads. It needs @gltf-transform/core, which is in ../storm-watch.
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url"; import sharp from "sharp"; import { MeshoptSimplifier } from "meshoptimizer"; import { pack } from "./pack.mjs";
const from = process.argv[2], out = "public/world", need = (n) => import(pathToFileURL(createRequire(path.resolve("../storm-watch/package.json")).resolve(n)).href); await MeshoptSimplifier.ready;
const { NodeIO } = await need("@gltf-transform/core"), { ALL_EXTENSIONS } = await need("@gltf-transform/extensions"), io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
// name: [triangles for each material, size of the colour, size of the normals]
const PROPS = { street_lamp_01: [3200, 512, 256], painted_wooden_bench: [630, 512, 256], planter_box_02: [2600, 512, 0], boombox: [2600, 512, 256], metal_trash_can: [320, 512, 0], football: [900, 256, 0], garden_gnome: [2600, 512, 0] };
for (const [name, [most, colour, bumps]] of Object.entries(PROPS)) {
  const doc = await io.read(`${from}/${name}/${name}.gltf`), root = doc.getRoot(), parts = [], used = new Set();
  for (const node of root.listNodes()) { const mesh = node.getMesh(); if (!mesh) continue; const m = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) { const mat = root.listMaterials().indexOf(p.getMaterial()), P = p.getAttribute("POSITION").getArray(), N = p.getAttribute("NORMAL").getArray(), T = p.getAttribute("TEXCOORD_0").getArray(), pos = [], nor = [];
      for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]], [a, b, c] = [N[i], N[i + 1], N[i + 2]]; pos.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); const q = [m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c], l = Math.hypot(...q) || 1; nor.push(...q.map((v) => v / l)); }
      const idx = new Uint32Array(p.getIndices()?.getArray() ?? Array.from({ length: P.length / 3 }, (_, i) => i)), F = new Float32Array(pos), [few] = MeshoptSimplifier.simplify(idx, F, 3, Math.min(idx.length, most * 3), 0.02, []), at = new Map(), o = { name: `${mat}-${parts.length}`, pos: [], nor: [], uv: [], idx: [] };
      for (const i of few) { if (!at.has(i)) { at.set(i, o.pos.length / 3); o.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); o.nor.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); o.uv.push(T[i * 2], T[i * 2 + 1]); } o.idx.push(at.get(i)); } parts.push(o); used.add(mat); } }
  const bin = pack(parts); fs.writeFileSync(`${out}/${name}.bin`, bin); let kb = bin.length;
  for (const i of used) { const mat = root.listMaterials()[i]; for (const [tex, size, end] of [[mat.getBaseColorTexture(), colour, "diff"], [mat.getNormalTexture(), bumps, "nor"]]) if (tex && size) { const f = `${out}/${name}-${i}-${end}.webp`; await sharp(Buffer.from(tex.getImage())).resize(size).webp({ quality: 78, effort: 6 }).toFile(f); kb += fs.statSync(f).size; } }
  console.log(name, parts.length, "parts", parts.reduce((n, p) => n + p.idx.length / 3, 0), "triangles", Math.round(kb / 1024), "KB");
}
for (const [id, name, size] of [["dark_brick_wall", "brick", 1024], ["concrete_floor_worn_001", "floor", 1024], ["asphalt_02", "road", 512], ["dark_wood", "wood", 512], ["leafy_grass", "grass", 1024], ["concrete_wall_008", "wall", 512]])
  for (const map of ["brick", "road", "grass"].includes(name) ? ["diff", "nor"] : ["diff"]) { const f = `${out}/${name}-${map}.webp`; await sharp(`${from}/${id}/${map}.jpg`).resize(map === "nor" ? 512 : size).webp({ quality: map === "nor" ? 78 : 74, effort: 6 }).toFile(f); console.log(path.basename(f), Math.round(fs.statSync(f).size / 1024), "KB"); }
