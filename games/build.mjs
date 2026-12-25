// Writes hook-games/engine.js from the rules in ../site/shared/hookplay.ts, so the swarm gets the same rules as the arcade.
// node games/build.mjs         writes it
// node games/build.mjs check   fails when it is old (deploy.sh runs this)
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const from = new URL("../site/shared/hookplay.ts", import.meta.url), to = new URL("hook-games/engine.js", import.meta.url);
const js = "// The rules of the hook games, made from the arcade's own code. Do not change this file: the arcade counts with the same rules.\n" +
  stripTypeScriptTypes(fs.readFileSync(from, "utf8"), { mode: "strip" }).split("\n").slice(6).map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").replace(/ {2,}(?=\S)/g, (m, i, all) => (all[i - 1] === "\n" ? m : " "));
if (process.argv[2] === "check") { if (!fs.existsSync(to) || fs.readFileSync(to, "utf8") !== js) { console.error("games/hook-games/engine.js is old: run node games/build.mjs"); process.exit(1); } } else fs.writeFileSync(to, js);
