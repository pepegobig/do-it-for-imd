// Small pictures of the games for the wall of the front page: public/art/*.webp -> public/world/t/*.webp. node tools/thumbs.mjs
// `node tools/thumbs.mjs check` fails when one is missing or old (deploy.sh runs this).
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto"; import sharp from "sharp";
const from = "public/art", to = "public/world/t", note = "tools/thumbs.json"; fs.mkdirSync(to, { recursive: true });
const was = fs.existsSync(note) ? JSON.parse(fs.readFileSync(note, "utf8")) : {}, now = {}, names = fs.readdirSync(from).filter((f) => f.endsWith(".webp")).sort();
let made = 0; for (const f of names) { const data = fs.readFileSync(`${from}/${f}`); now[f] = createHash("sha256").update(data).digest("hex").slice(0, 16); const out = path.join(to, f); if (now[f] === was[f] && fs.existsSync(out)) continue; if (process.argv[2] === "check") { console.error(`${out} is old: run node tools/thumbs.mjs`); process.exit(1); } await sharp(data).resize(408, 255, { fit: "cover" }).webp({ quality: 74, effort: 5 }).toFile(out); made++; }
for (const f of fs.readdirSync(to)) if (!now[f]) fs.rmSync(path.join(to, f)); if (process.argv[2] !== "check") { fs.writeFileSync(note, JSON.stringify(now, null, 1) + "\n"); console.log(names.length, "pictures,", made, "new"); }
