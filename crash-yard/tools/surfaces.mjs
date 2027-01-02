// Makes the surfaces of the game from the CC0 pictures of Poly Haven (tools/fetch.py tex 1k ...): colour, relief and roughness as WebP, and their averages.
// node --experimental-strip-types tools/surfaces.mjs <folder with the downloads>
import fs from "node:fs"; import path from "node:path"; import sharp from "sharp"; import { SKINS } from "../src/skins.ts";
const from = process.argv[2], out = path.resolve("../games/crash-yard/assets"); fs.mkdirSync(out, { recursive: true });
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), means = {}; let bytes = 0;
for (const [name, r] of Object.entries(SKINS)) {
  const { data, info } = await sharp(`${from}/${r.from}/diff.jpg`).resize(r.size, r.size).removeAlpha().raw().toBuffer({ resolveWithObject: true }), n = data.length / 3, m = [0, 0, 0]; for (let i = 0; i < data.length; i++) m[i % 3] += lin(data[i] / 255) / n;
  let mean = m; if (r.plain) { // Keep the light and dark of the picture and a third of its colour, at an average of 0.4.
    const o = [0, 0, 0]; for (let i = 0; i < data.length; i += 3) { const c = [0, 1, 2].map((k) => lin(data[i + k] / 255) / m[k]), l = (c[0] + c[1] + c[2]) / 3; for (let k = 0; k < 3; k++) { const v = Math.min(1, (l * 0.6 + c[k] * 0.4) * 0.4); o[k] += v / n; data[i + k] = Math.round(srgb(v) * 255); } } mean = o; }
  means[name] = mean.map((v) => +v.toFixed(4)); const raw = { raw: { width: info.width, height: info.height, channels: 3 } };
  const files = { c: await sharp(data, raw).webp({ quality: 76, effort: 6 }).toBuffer(), n: await sharp(`${from}/${r.from}/nor.jpg`).resize(r.size, r.size).webp({ quality: 91, effort: 6 }).toBuffer(), r: await sharp(`${from}/${r.from}/arm.jpg`).resize(512, 512).extractChannel(1).webp({ quality: 66, effort: 6 }).toBuffer() };
  for (const [k, b] of Object.entries(files)) { fs.writeFileSync(`${out}/${name}-${k}.webp`, b); bytes += b.length; } console.log(name, means[name].join(" "), Object.values(files).map((b) => Math.round(b.length / 1024)).join(" + "), "KB");
}
fs.writeFileSync("src/means.json", JSON.stringify(means) + "\n"); console.log(Math.round(bytes / 1024), "KB");
