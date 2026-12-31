// The plain surfaces (plaster, rust, copper, rock) as small WebP files. node tools/surfaces.mjs <folder with the downloads>
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp";
const from = process.argv[2], out = path.resolve("../games/storm-watch/assets");
for (const [id, name, size] of [["white_rough_plaster", "plaster", 1024], ["rusty_metal_02", "iron", 512], ["green_metal_rust", "copper", 512], ["cliff_side", "ground", 1024]])
  for (const map of ["diff", "nor"]) { const f = `${out}/${name}-${map}.webp`; await sharp(`${from}/${id}/${map}.jpg`).resize(size).webp({ quality: map === "nor" ? 84 : 78, effort: 6 }).toFile(f); console.log(path.basename(f), Math.round(fs.statSync(f).size / 1024), "KB"); }
