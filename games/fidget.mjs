// Makes the two files of games/fidget that come from the arcade's own code: viewer.js (the park's drawing code in a page) and check.mjs (the checker).
// node games/fidget.mjs         writes them
// node games/fidget.mjs check   fails when they are old (deploy.sh runs this)
import fs from "node:fs"; import path from "node:path"; import { stripTypeScriptTypes } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), site = path.join(here, "../site"), to = path.join(here, "fidget"), { build } = await import(pathToFileURL(path.join(site, "node_modules/vite/dist/node/index.js")).href);
process.chdir(site); // the build looks for its settings in the folder where it starts
const made = await build({ root: site, configFile: false, logLevel: "error", publicDir: false, build: { write: false, minify: true, target: "es2022", lib: { entry: path.join(site, "src/fidget-viewer.ts"), formats: ["es"], fileName: "viewer" } } }), viewer = "// Made from the code of Do It For IMD (MIT) and Three.js (MIT, threejs.org). Do not change this file: the park draws with the same code.\n" + [made].flat()[0].output[0].code;
const check = "// Checks widget.json with the rules of the park. Do not change this file: the park uses the same rules.\n//   node check.mjs [file]\n" + stripTypeScriptTypes(fs.readFileSync(path.join(site, "shared/fidget.ts"), "utf8"), { mode: "transform" }).trimEnd() + `
if (import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1] ?? "").href) {
  const fs = await import("node:fs"), file = process.argv[2] ?? "widget.json", text = fs.readFileSync(file, "utf8"); let raw = null; try { raw = JSON.parse(text); } catch (e) { console.log("not ok\\n- " + e.message); process.exit(1); }
  const { fidget, problems } = check(raw); if (text.length > MOST.bytes) problems.push(\`file: \${text.length} characters, and \${MOST.bytes} is the most\`);
  if (problems.length || !fidget) { console.log("not ok\\n" + problems.map((p) => "- " + p).join("\\n")); process.exit(1); } const { lo, hi } = bounds(fidget), r = (v) => Math.round(v * 100) / 100;
  console.log(\`ok  \${fidget.name}: \${fidget.parts.length} parts, \${fidget.moves.length} moves, about \${fidget.parts.reduce((n, p) => n + heavy(p), 0)} triangles, \${r(hi[0] - lo[0])} m wide, \${r(hi[1])} m tall, \${r(hi[2] - lo[2])} m deep\`);
}
`;
for (const [name, text] of [["viewer.js", viewer], ["check.mjs", check]]) { const f = path.join(to, name); if (process.argv[2] === "check") { if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== text) { console.error(`games/fidget/${name} is old: run node games/fidget.mjs`); process.exit(1); } } else fs.writeFileSync(f, text); }
