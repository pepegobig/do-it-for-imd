// Turns the CC0 models and textures of Poly Haven into the small files of the game: fewer triangles, a second, coarser version of each
// ship for the distance (nodes "far-…"), WebP textures and meshopt compression.
// node tools/assets.mjs <folder with the downloads> [name...]   (tools/fetch.py gets the downloads)
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core"; import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, flatten, join, meshopt, prune, simplifyPrimitive, weld, weldPrimitive } from "@gltf-transform/functions"; import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
const [from, ...only] = process.argv.slice(2), out = path.resolve("../games/storm-watch/assets"); fs.mkdirSync(out, { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

// name: [triangles near, triangles far, size of the colour, the normal and the arm texture (0: none)] for each part
const SHIP = { hull: [15000, 3200, 1024, 1024, 512], rigging: [24000, 11000, 512, 0, 0], sails: [4200, 1300, 1024, 512, 0], aft: [12000, 2200, 1024, 512, 512], details: [7000, 900, 512, 0, 0], deck: [3500, 700, 512, 512, 0], interior: null };
const MODELS = {
  dutch_ship_medium: SHIP, dutch_ship_large_01: SHIP, dutch_ship_large_02: SHIP, ship_pinnace: { ...SHIP, hull: [9000, 2200, 1024, 512, 512], rigging: [34000, 14000, 512, 0, 0] },
  coastal_cliff_02: { "": [24000, 0, 1024, 1024, 0] }, namaqualand_cliff_02: { "": [5200, 0, 1024, 1024, 0] },
  lateral_sea_marker: { "": [5000, 0, 512, 512, 0] }, modular_wooden_pier: { poles: [5000, 0, 512, 512, 0], planks: [7000, 0, 512, 512, 0] },
};
const count = (p) => (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
async function shrink(tex, size, quality) {
  if (!tex) return; const img = sharp(Buffer.from(tex.getImage())); const meta = await img.metadata();
  tex.setImage(new Uint8Array(await img.resize(Math.min(size, meta.width)).webp({ quality, alphaQuality: 90, effort: 6 }).toBuffer())).setMimeType("image/webp").setURI("");
}
for (const [name, parts] of Object.entries(MODELS)) {
  if (only.length && !only.includes(name)) continue;
  const doc = await io.read(`${from}/${name}/${name}.gltf`), root = doc.getRoot(); doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(dedup(), flatten(), join({ keepNamed: false }), weld());
  const done = new Set(), log = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial(), key = Object.keys(parts).find((k) => k === "" || mat.getName().endsWith("_" + k)), rule = parts[key];
      if (!rule) { prim.dispose(); continue; }
      for (const s of prim.listSemantics()) if (!["POSITION", "NORMAL", "TEXCOORD_0"].includes(s)) prim.setAttribute(s, null);
      const [near, far, colour, normal, arm] = rule, had = count(prim), all = root.listNodes().flatMap((n) => n.getMesh()?.listPrimitives() ?? []).filter((p) => p.getMaterial() === mat).reduce((n, p) => n + count(p), 0);
      if (!done.has(mat)) {
        done.add(mat); mat.setName(key || "rock");
        if (!normal) mat.setNormalTexture(null); if (!arm) { mat.setOcclusionTexture(null).setMetallicRoughnessTexture(null).setMetallicFactor(0).setRoughnessFactor(0.85); }
        await shrink(mat.getBaseColorTexture(), colour, 80); await shrink(mat.getNormalTexture(), normal, 86); await shrink(mat.getMetallicRoughnessTexture(), arm, 78);
        const o = mat.getOcclusionTexture(); if (o && o !== mat.getMetallicRoughnessTexture()) mat.setOcclusionTexture(mat.getMetallicRoughnessTexture());
      }
      const lod = far ? prim.clone() : null;
      node.setName("near-" + (key || "rock"));
      simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: Math.min(1, near / all), error: key === "rigging" ? 0.004 : 0.01, lockBorder: false });
      if (lod) { lod.setAttribute("NORMAL", null); weldPrimitive(lod); simplifyPrimitive(lod, { simplifier: MeshoptSimplifier, ratio: Math.min(1, far / all), error: key === "rigging" ? 0.02 : 0.12 }); // the game works out its normals
        root.listScenes()[0].addChild(doc.createNode("far-" + key).setMesh(doc.createMesh().addPrimitive(lod)).setMatrix(node.getMatrix())); }
      log.push(`${key || "rock"} ${had} -> ${count(prim)}${lod ? " / " + count(lod) : ""}`);
    }
  }
  await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: "high" }));
  const glb = await io.writeBinary(doc); fs.writeFileSync(`${out}/${name}.glb`, glb); console.log(name, Math.round(glb.length / 1024), "KB |", log.join(", "));
}
