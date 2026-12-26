// New levels for the games of visitors. The levels of many of these games are files, and LEVELS.md in their repository describes the
// format. The swarm writes one more file, this Worker keeps it, and the host of the games (../../play/made.js) puts it into the
// running game. Nobody builds the game again, so a level never changes the game itself.
import type { LevelFile } from "../shared/types.ts";

export const MOST_LEVELS = 20; // added levels in one game
const MOST_CHARS = 60_000; // the largest level of today has 15,000
const LINK = /https?:|www\.|<\/?script/i;
const REPO = /^https:\/\/github\.com\/(identity-md-launches\/[\w.-]+?)(?:\.git)?\/?$/;
const LEVEL_TAG = /<script\b[^>]*\bsrc="(?:\.\/)?levels\/[a-z0-9-]+\.js"/i;

/** id: the file's name. entry: what levels/index.json says about it, null for a script. */
export interface Level { id: string; ext: LevelFile; entry: unknown; text: string }
/** The finished job has no level that the arcade can use. Asking again does not help. */
export class LevelError extends Error {}

const load = (url: string) => fetch(url, { signal: AbortSignal.timeout(20_000) });
/** The levels in levels/index.json: a list, or an object with the list in `levels`. */
export const listed = (json: unknown): unknown[] | null => { const all = Array.isArray(json) ? json : (json as { levels?: unknown } | null)?.levels; return Array.isArray(all) ? all : null; };
export const idIn = (entry: unknown) => (typeof entry === "string" ? entry : (entry as { id?: unknown } | null)?.id);

/** What kind of level files a finished game has. Null when it has none, or when its repository does not say how to write and check one. */
export async function levelFiles(label: string, page: string, repo: string | null): Promise<LevelFile | null> {
  const path = REPO.exec(repo ?? "")?.[1];
  if (!path) return null;
  for (const file of ["LEVELS.md", "tools/validate-level.mjs"]) {
    const r = await load(`https://raw.githubusercontent.com/${path}/HEAD/${file}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  }
  if (LEVEL_TAG.test(page)) return "js";
  const r = await load(`https://${label}.imd.site/levels/index.json`), list = r.ok ? listed(await r.json().catch(() => null)) : null;
  return list?.length && list.every((e) => typeof idIn(e) === "string") ? "json" : null;
}

/** Checks a level that the swarm wrote. The format itself is checked by the game's own tool in the job, and by the game when it loads a level. */
export function checkLevel(id: string, ext: LevelFile, text: string, index: unknown): Level {
  if (text.length > MOST_CHARS) throw new LevelError("the level is too large");
  if (LINK.test(text)) throw new LevelError("the level has a link");
  if (ext === "js") {
    if (!text.includes(`"${id}"`) && !text.includes(`'${id}'`)) throw new LevelError("the script does not name its level");
    return { id, ext, entry: null, text };
  }
  let level: unknown;
  try { level = JSON.parse(text); } catch { throw new LevelError("the level is not JSON"); }
  if (idIn(level) !== id) throw new LevelError("the level has another id");
  const entry = listed(index)?.find((e) => idIn(e) === id);
  if (entry === undefined) throw new LevelError("levels/index.json does not list the level");
  if (JSON.stringify(entry).length > 2000 || LINK.test(JSON.stringify(entry))) throw new LevelError("the entry in levels/index.json is not usable");
  return { id, ext, entry, text };
}

/** Reads a finished level from the repository that IMD delivered. */
export async function readLevel(file: { id: string; ext: LevelFile }, repo: string, commit: string): Promise<Level> {
  const path = REPO.exec(repo)?.[1];
  if (!path || !/^[0-9a-f]{40}$/.test(commit)) throw new LevelError("the delivery is not a repository of IMD");
  const get = async (name: string) => {
    const r = await load(`https://raw.githubusercontent.com/${path}/${commit}/levels/${name}`);
    if (r.status === 404) throw new LevelError(`${name} is not in the delivery`);
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    return r.text();
  };
  const text = await get(`${file.id}.${file.ext}`);
  let index: unknown = null;
  if (file.ext === "json") try { index = JSON.parse(await get("index.json")); } catch (e) { if (e instanceof SyntaxError) throw new LevelError("levels/index.json is not JSON"); throw e; }
  return checkLevel(file.id, file.ext, text, index);
}
