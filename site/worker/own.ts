// Shows the owner's games under /g/<game>/. Pepes Armed With AI is a page of ours (../../games), served from here. The others are live
// pages that this code passes on, because their own hosts refuse frames. It runs as two Workers, away from the page that takes
// payments: wrangler.own.jsonc for Feed Squeek and Pepes, and wrangler.derby.jsonc for Swarm Derby alone, because that game keeps the
// key of a player's quick-swing wallet in the browser. GAMES names what a Worker shows.
// A game that uses a wallet gets the arcade's wallet (shared/bridge-client.ts), so the player connects once for all games.
import { BRIDGE } from "../shared/bridge-client.ts";
import { WALLET_RULES } from "../shared/wallet-rules.ts";
import { framePolicy, upstreamUrl } from "./lib.ts";

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
/** Games in ../../games. They need nothing but their own files. */
const HERE = ["pepes-armed", "storm-watch", "crash-yard", "fidget"]; // fidget: the workshop where every fidget of a visitor starts. /make shows its example
const ALONE = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; font-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'";
/** The workshop reads a description of its own. */
const WORKSHOP = ALONE.replace("connect-src 'none'", "connect-src 'self'");
/** A 3D game also loads its own models, and unpacks them with WebAssembly. */
const MODELS = ALONE.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'wasm-unsafe-eval'").replace("img-src 'self' data:", "img-src 'self' data: blob:").replace("connect-src 'none'", "connect-src 'self' blob:");

/** A process of its own. Without it a game shares one with the page around it, because both hosts belong to one site, and a busy game freezes the page. */
const OWN: [string, string] = ["origin-agent-cluster", "?1"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url), game = url.pathname.split("/")[2] ?? "";
    if (!env.GAMES.split(" ").includes(game)) return text("Not found", 404);
    if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed", 405);
    if (/^\/g\/[a-z-]+$/.test(url.pathname)) return Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 302);
    if (request.headers.get("sec-fetch-dest") === "document") return Response.redirect(`https://do-it-for-imd.swarmderby.workers.dev/play/${game}`, 302); // a direct visit goes to the arcade
    if (HERE.includes(game) && env.ASSETS) {
      const r = await env.ASSETS.fetch(new Request(url.origin + url.pathname.slice(2), { method: request.method }));
      if (r.status !== 200) return text("Not found", 404);
      const headers = new Headers(r.headers);
      headers.set("content-security-policy", framePolicy(game === "storm-watch" || game === "crash-yard" ? MODELS : game === "fidget" ? WORKSHOP : ALONE)); headers.set("x-content-type-options", "nosniff"); headers.set("referrer-policy", "no-referrer");
      headers.set(...OWN);
      headers.set("cache-control", `public, max-age=${url.pathname.includes("/assets/") ? 604800 : 120}`); // models and pictures keep their names, so a changed one needs a new name
      return new Response(r.body, { status: 200, headers });
    }
    const target = upstreamUrl(url.pathname, url.search);
    if (!target) return text("Not found", 404);
    const range = request.headers.get("range");
    // Only the range is passed on: no cookies and no visitor headers reach the game's host.
    const r = await fetch(target, { method: request.method, headers: range ? { range } : {}, redirect: "manual", cf: { cacheTtl: 120, cacheEverything: true } })
      .catch((e) => { console.log(JSON.stringify({ event: "game_failed", target, error: String(e) })); return null; });
    if (!r || r.status >= 500) return text("This game's host does not answer right now. Please try again in a minute.", 502);
    if (r.status >= 300 && r.status < 400) return text("Not found", 404);
    const headers = new Headers();
    for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
      const v = r.headers.get(h);
      if (v) headers.set(h, v);
    }
    headers.set("content-security-policy", framePolicy(r.headers.get("content-security-policy")));
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "no-referrer");
    headers.set(...OWN);
    headers.set("cache-control", "public, max-age=120");
    const page = WALLET_RULES[game] && request.method === "GET" && r.status === 200 && (headers.get("content-type") ?? "").includes("text/html");
    if (page) headers.delete("content-length");
    const response = new Response(r.body, { status: r.status, headers });
    return page ? new HTMLRewriter().on("head", { element: (e) => { e.prepend(BRIDGE, { html: true }); } }).transform(response) : response;
  },
} satisfies ExportedHandler<{ GAMES: string; ASSETS?: Fetcher }>;
