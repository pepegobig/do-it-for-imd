// Puts the levels that players added into a game of a visitor, on its way to the browser. The arcade's Worker keeps them
// (../site/worker/levels.ts). When anything here does not fit, the game goes out as its builder made it.

/** levels/index.json with the added levels at the end. It is a list, or an object with the list in `levels`. */
export function addToList(text, levels) {
  let json;
  try { json = JSON.parse(text); } catch { return text; }
  const list = Array.isArray(json) ? json : json?.levels;
  if (!Array.isArray(list)) return text;
  const known = new Set(list.map((e) => (typeof e === "string" ? e : e?.id)));
  for (const l of levels) if (l.ext === "json" && !known.has(l.id)) list.push(l.entry);
  return JSON.stringify(json);
}

/** The page with one script tag for each added level, after the tags of the game's own levels. */
export function addToPage(html, levels) {
  const tags = levels.filter((l) => l.ext === "js" && !html.includes(`levels/${l.id}.js`)).map((l) => `\n<script src="./levels/${l.id}.js"></script>`).join("");
  return tags ? html.replace(/^[\s\S]*<script\b[^>]*\bsrc="(?:\.\/)?levels\/[a-z0-9-]+\.js"[^>]*><\/script>/i, (before) => before + tags) : html;
}
