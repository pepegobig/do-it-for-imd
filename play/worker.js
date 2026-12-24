// The games host. The open-source games are plain static files (public/, _headers).
// /live/<id>/ passes on the live page of a builder's game, because IMD's hosting refuses frames. The page is not stored and
// not changed. Pages that take payments (PAY) get one addition: the wallet of the arcade around them (site/shared/bridge-client.ts),
// which lets a page use only its own contracts. The owner decided on 2026-12-24 to show these games with credit and to remove one when its builder asks.
// Games that visitors order are on a host of their own (made.js), so that they cannot reach the pages here.
import { BRIDGE } from "../site/shared/bridge-client.ts";
import { badPath, FRAMES, SITE, text } from "./shared.js";

const LIVE = {
  "apex-run": "https://apex-run-chase-the-next-corner.sites.imd.fun",
  "among-squeeks": "https://among-squeeks.imd.site",
  "squeek-penalty": "https://squeek-penalty-tiny-paws-big-pre.imd.site",
  "frog-blast": "https://frog-blast-garden-bomb-arena.imd.site",
  "seed-slash": "https://seed-slash-a-little-forest-frenz.imd.site",
  "tongue-rush": "https://tongue-rush-snap-bugs-from-a-moo.sites.imd.fun",
  changeme: "https://changeme.imd.site",
  swarmvent: "https://swarmvent.imd.site",
  "christmas-tree": "https://christmastree.imd.site",
};
const PAY = new Set(["changeme", "swarmvent", "christmas-tree"]);
async function live(request, url, id, path) {
  const range = request.headers.get("range");
  const r = await fetch(LIVE[id] + path + url.search, { method: request.method, headers: range ? { range } : {}, redirect: "manual", cf: { cacheTtl: 300, cacheEverything: true } });
  if (r.status !== 200 && r.status !== 206) return text("This game does not answer right now.", r.status >= 500 ? 502 : 404);
  const headers = new Headers({ "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "public, max-age=300" });
  for (const h of ["content-type", "content-range", "accept-ranges", "etag"]) if (r.headers.has(h)) headers.set(h, r.headers.get(h));
  const rules = (r.headers.get("content-security-policy") ?? "").split(";").map((d) => d.trim()).filter((d) => d && !/^frame-ancestors\b/i.test(d));
  headers.set("content-security-policy", [...rules, FRAMES].join("; "));
  const page = new Response(r.body, { status: r.status, headers });
  if (!PAY.has(id) || !(headers.get("content-type") ?? "").includes("text/html")) return page;
  return new HTMLRewriter().on("head", { element: (e) => e.prepend(BRIDGE, { html: true }) }).transform(page);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), l = /^\/live\/([a-z-]+)(\/.*)?$/.exec(url.pathname);
    if (l && Object.hasOwn(LIVE, l[1])) {
      if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed", 405);
      if (badPath(l[2] ?? "")) return text("Not found", 404);
      if (request.headers.get("sec-fetch-dest") === "document") return Response.redirect(`${SITE}/play/${l[1]}`, 302); // these pages belong in the arcade
      return l[2] ? live(request, url, l[1], l[2]) : Response.redirect(`${url.origin}${url.pathname}/`, 302);
    }
    return env.ASSETS.fetch(request);
  },
};
