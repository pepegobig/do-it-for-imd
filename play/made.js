// The host of the games that visitors order on Do It For IMD: /made/<job>/, or /made/w-<release>/ for a hook game.
// Nobody has reviewed these games. This origin has nothing else on it, and the policy below allows no other host and no pop-ups.
// The arcade's own policy (frame-src in ../site/public/_headers) keeps a game from filling its frame with another site, and a
// direct visit goes to the arcade. A hook game may only read the Sepolia test network, without a wallet.
// Only orders that were sent from the arcade are shown: its Worker knows them (service binding ARCADE).
import { badPath, FRAMES, NO_WALLET, text } from "./shared.js";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, LABEL = /^[a-z0-9-]{1,63}$/;
const MADE = /^Do It For IMD (?:game|remix) order\n/, HOOK = "Do It For IMD hook game order";
const SEPOLIA = "https://ethereum-sepolia-rpc.publicnode.com";
const policy = (hook) => `sandbox allow-scripts allow-same-origin allow-forms allow-modals allow-pointer-lock; default-src 'self'; ` +
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; ` +
  `media-src 'self' data: blob:; connect-src 'self'${hook ? " " + SEPOLIA : ""}; frame-src 'none'; worker-src 'self' blob:; object-src 'none'; ` +
  `base-uri 'self'; form-action 'none'; ${FRAMES}`;
const read = async (path) => { const r = await fetch(`https://api.imd.fun${path}`, { cf: { cacheTtl: 60, cacheEverything: true } }); return r.ok ? r.json() : null; };

/** The hosted name of a finished order that was made on Do It For IMD, or null. */
async function label(id, hook) {
  if (hook) {
    const w = await read(`/workflows/${id}`), name = (w?.site?.ensName ?? "").split(".")[0];
    return w?.status === "completed" && `${w.objective ?? ""}\n${w.brief ?? ""}`.includes(HOOK) && LABEL.test(name) ? name : null;
  }
  const j = await read(`/jobs/${id}`);
  return j && MADE.test(j.objective ?? "") && j.state === "completed" && ["pinned", "named"].includes(j.site?.status) && LABEL.test(j.site.label ?? "") ? j.site.label : null;
}

const SITE = "https://do-it-for-imd.swarmderby.workers.dev";
const seen = new Map(); // order -> when the arcade said that it knows it
async function known(env, id) {
  if (Date.now() - (seen.get(id) ?? 0) < 600_000) return true;
  const r = await env.ARCADE.fetch(`${SITE}/api/known/${id}`), yes = r.ok && (await r.json()).known === true;
  if (yes) { if (seen.size > 500) seen.clear(); seen.set(id, Date.now()); }
  return yes;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), m = /^\/made\/(w-)?([^/]+)(\/.*)?$/.exec(url.pathname);
    if (!m || !UUID.test(m[2]) || badPath(m[3] ?? "")) return text("Not found", 404);
    if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed", 405);
    if (!m[3]) return Response.redirect(`${url.origin}${url.pathname}/`, 302);
    const id = `${m[1] ?? ""}${m[2]}`;
    if (request.headers.get("sec-fetch-dest") === "document") return Response.redirect(`${SITE}/made/${id}`, 302);
    if (!(await known(env, id))) return text("This game was not ordered on Do It For IMD.", 404);
    const hook = !!m[1], site = await label(m[2], hook);
    if (!site) return text("This game is not ready yet.", 404);
    const r = await fetch(`https://${site}.imd.site${m[3]}`, { method: request.method, redirect: "manual", cf: { cacheTtl: 300, cacheEverything: true } });
    if (r.status !== 200) return text("Not found", 404);
    const type = r.headers.get("content-type") ?? "application/octet-stream";
    const page = new Response(r.body, { headers: {
      "content-type": type, "content-security-policy": policy(hook), "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "public, max-age=300",
    } });
    return hook && type.includes("text/html") ? new HTMLRewriter().on("head", { element: (e) => e.prepend(NO_WALLET, { html: true }) }).transform(page) : page;
  },
};
