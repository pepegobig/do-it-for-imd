// Shows the owner's games: /g/<game>/ passes on the live page of a game, because their own hosts refuse frames. This code runs as two
// Workers, away from the page that takes payments: wrangler.own.jsonc for Feed Squeek and Pepes, and wrangler.derby.jsonc for
// Swarm Derby alone, because that game keeps the key of a player's quick-swing wallet in the browser. GAMES names what a Worker shows.
// A game that uses a wallet gets the arcade's wallet (shared/bridge-client.ts), so the player connects once for all games.
import { BRIDGE } from "../shared/bridge-client.ts";
import { WALLET_RULES } from "../shared/wallet-rules.ts";
import { framePolicy, upstreamUrl } from "./lib.ts";

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url), game = url.pathname.split("/")[2] ?? "";
    if (!env.GAMES.split(" ").includes(game)) return text("Not found", 404);
    if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed", 405);
    if (/^\/g\/[a-z-]+$/.test(url.pathname)) return Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 302);
    if (request.headers.get("sec-fetch-dest") === "document") return Response.redirect(`https://do-it-for-imd.swarmderby.workers.dev/play/${game}`, 302); // a direct visit goes to the arcade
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
    headers.set("cache-control", "public, max-age=120");
    const page = WALLET_RULES[game] && request.method === "GET" && r.status === 200 && (headers.get("content-type") ?? "").includes("text/html");
    if (page) headers.delete("content-length");
    const response = new Response(r.body, { status: r.status, headers });
    return page ? new HTMLRewriter().on("head", { element: (e) => { e.prepend(BRIDGE, { html: true }); } }).transform(response) : response;
  },
} satisfies ExportedHandler<{ GAMES: string }>;
