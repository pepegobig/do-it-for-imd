// The arcade's Worker. /api/ping counts who is here and what they play, /api/state gives the live numbers, /api/order takes
// orders. Everything else is the static page. No game runs on this origin: see own.ts and ../../play.
import { DurableObject } from "cloudflare:workers";
import type { Board, Built, Derby, Made, Season, State } from "../shared/types.ts";
import { addTime, goodName, isPlayer, readBoard, setName, setUp } from "./board.ts";
import { type JobFacts, jobFacts, ordersRunning, readBallparks, readLevels } from "./built.ts";
import { addTurns, COUNTED, readDerby, type Totals } from "./chain.ts";
import { type Pool, readPool, readRobinhoodGifts } from "./pool.ts";
import { readSeason } from "./season.ts";
import { claimFees, type FreeSwap, freeSwap } from "./purse.ts";
import { readToken, type TokenNumbers } from "./token.ts";
import { EARLY, GAME_IDS, HIDDEN, ownHost } from "../shared/catalog.ts";
import { freeOrder } from "./free.ts";
import { dayOf, imd, network } from "./lib.ts";
import { jobView, madeGame, openOrder, OrderError, orderStatus, own, payOrder } from "./orders.ts";

interface Env { ARCADE: DurableObjectNamespace<Arcade>; ASSETS: Fetcher; FREE_WALLET: string; FREE_KEY?: string }

const HERE_MS = 100_000; // a visitor who has not pinged for this long is gone (the page pings every 45 s)
const REFRESH_MS = 90_000;
const COUNT_MS = 10 * 60_000; // how often new Swarm Derby turns are counted
const PLAY_AGAIN_MS = 30 * 60_000; // one visitor counts as one play of a game in this time
const COUNTS_AFTER_MS = 40_000; // a play counts for the leaderboard after this time
const FREE_A_DAY = 3; // free orders for all visitors together, each 0.5 IMD. One visitor gets one a day.
const FREE_SWAPS_A_DAY = 20; // free swaps for all visitors together. One visitor gets one a day. Each costs the pot a network fee and 1.25%
const CLICKS_A_DAY = 5000; // clicks on the homepage button that count for one visitor
const TABS_PER_VISITOR = 16; // people behind one address count as one visitor, so leave room for a household
const MAX_VISITORS = 20_000;
const PER_HOUR = { quote: 12, name: 10, player: 12, swap: 8 }; // what one visitor may do in an hour; IMD counts every quote against this Worker
const AT_ONCE = 6; // orders that one refresh asks IMD about

type Tab = { game: string | null; at: number; since: number; counted: number };
interface Snapshot { derby: Derby | null; season?: Season | null; pool?: Pool | null; gifts?: string; token?: TokenNumbers | null; built: Built[]; ordersRunning: number; asOf: number }
const zero = () => Object.fromEntries(GAME_IDS.map((g) => [g, 0])) as Record<string, number>;
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

export class Arcade extends DurableObject<Env> {
  private refreshing: Promise<void> | null = null;
  private triedAt = 0;

  // Who is here is stored too: Cloudflare drops this object's memory after some seconds without a request.
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    setUp(ctx.storage.sql);
    for (const table of [
      "free (slot INTEGER PRIMARY KEY AUTOINCREMENT, day INTEGER NOT NULL, visitor TEXT NOT NULL, job TEXT)", "plays (game TEXT PRIMARY KEY, n INTEGER NOT NULL)",
      "tabs (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL, game TEXT, since INTEGER NOT NULL, counted INTEGER NOT NULL)",
      "recent (id TEXT PRIMARY KEY, at INTEGER NOT NULL)", "quotes (visitor TEXT NOT NULL, at INTEGER NOT NULL)",
      "orders (id TEXT PRIMARY KEY, token TEXT NOT NULL, at INTEGER NOT NULL, slot INTEGER, job TEXT, done INTEGER NOT NULL DEFAULT 0)", // paid here, or perhaps paid
      "free_swaps (slot INTEGER PRIMARY KEY AUTOINCREMENT, day INTEGER NOT NULL, visitor TEXT NOT NULL, hash TEXT)",
      "offers (id TEXT PRIMARY KEY, token TEXT NOT NULL, at INTEGER NOT NULL)", // quotes made here that a visitor may still pay
      "tickets (id TEXT PRIMARY KEY, job TEXT NOT NULL, token TEXT NOT NULL, at INTEGER NOT NULL)", // a browser's name for its free order
      "made (job TEXT PRIMARY KEY, at INTEGER NOT NULL, game TEXT NOT NULL)", // finished visitor games, as JSON of Made
      "clicks (day INTEGER, visitor TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, visitor))",
    ]) ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS ${table}`);
  }

  private madeGames(): Made[] {
    return this.ctx.storage.sql.exec<{ game: string }>("SELECT game FROM made ORDER BY at DESC LIMIT 200").toArray().map((r) => JSON.parse(r.game) as Made).filter((g) => !HIDDEN.includes(g.job));
  }
  private isGame(id: string): boolean { return GAME_IDS.includes(id) || this.ctx.storage.sql.exec("SELECT 1 FROM made WHERE job = ?", id).toArray().length > 0; }

  /** True when this has not happened in the last 30 minutes. It is noted when it is true. */
  private first(what: string, now: number): boolean {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM recent WHERE at < ?", now - PLAY_AGAIN_MS);
    return sql.exec("INSERT INTO recent VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING id", what, now).toArray().length > 0;
  }

  ping(visitor: string, tab: string, game: string | null, started: boolean, player: string | null, bye: boolean): State {
    const now = Date.now(), sql = this.ctx.storage.sql, id = `${visitor} ${tab} ${player ?? ""}`;
    if (game && !this.isGame(game)) game = null;
    sql.exec("DELETE FROM tabs WHERE at < ?", now - HERE_MS);
    const was = sql.exec<Tab>("SELECT game, at, since, counted FROM tabs WHERE id = ?", id).toArray()[0];
    const { mine, all } = sql.exec<{ mine: number; all: number }>('SELECT COALESCE(SUM(visitor = ?), 0) mine, COUNT(*) "all" FROM tabs', visitor).one();
    if (was || (mine < TABS_PER_VISITOR && all < MAX_VISITORS)) {
      const same = was?.game === game;
      let counted = same ? was!.counted : 0;
      // The time since the last ping belongs to the game of that ping, also when the player has just left it. Nothing is written
      // before the play counts, and then the time from its start.
      if (was?.game && player) {
        const play = !was.counted && now - was.since >= COUNTS_AFTER_MS;
        if (play && same) counted = 1;
        if ((play || was.counted) && (isPlayer(sql, now, player) || this.may("player", visitor)))
          addTime(sql, now, player, was.game, Math.min(now - (play ? was.since : was.at), play ? 200_000 : 60_000) / 1000, play && this.first(`${player} ${was.game}`, now));
      }
      if (bye) sql.exec("DELETE FROM tabs WHERE id = ?", id);
      else sql.exec("INSERT OR REPLACE INTO tabs VALUES (?, ?, ?, ?, ?, ?)", id, visitor, now, game, same ? was!.since : now, counted);
    }
    if (game && started && this.first(`${visitor} ${game}`, now)) sql.exec("INSERT INTO plays VALUES (?, 1) ON CONFLICT(game) DO UPDATE SET n = n + 1", game);
    return this.view();
  }

  board(player: string | null): Board { return readBoard(this.ctx.storage.sql, Date.now(), player); }
  rename(player: string, name: string): Board {
    setName(this.ctx.storage.sql, player, name);
    return this.board(player);
  }

  // ── the players' wallet on Ethereum ──
  private line: Promise<unknown> = Promise.resolve();
  /** One transaction after the other, so that two never use the same number. */
  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const next = this.line.then(work, work);
    this.line = next.catch(() => {});
    return next;
  }
  private freeSwaps(): State["freeSwaps"] {
    const used = this.ctx.storage.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM free_swaps WHERE day = ?", dayOf(Date.now())).one().n, snap = this.snapshot(), pot = snap?.pool?.pot, per = BigInt(snap?.token?.per ?? 0);
    const left = pot && BigInt(pot.eth) > 100_000_000_000_000n ? Math.max(0, FREE_SWAPS_A_DAY - used) : 0; // 0.0001 ETH for the network fee
    return { left, buy: left > 0 && BigInt(pot!.imdusd) >= 10n ** 18n, sell: left > 0 && per > 0n && BigInt(pot!.token) >= per * 10n ** 18n };
  }
  /** Swaps once for a visitor without a wallet, with donated money. What it brings stays in the pot. */
  async swapForFree(visitor: string, back: boolean): Promise<FreeSwap | { problem: string; status: number }> {
    const day = dayOf(Date.now()), sql = this.ctx.storage.sql;
    if (!this.env.FREE_KEY) return { problem: "free swaps are closed right now.", status: 422 };
    if (sql.exec("SELECT 1 FROM free_swaps WHERE day = ? AND visitor = ?", day, visitor).toArray().length) return { problem: "you had your free swap today. come back tomorrow, or use your own wallet.", status: 422 };
    if (this.freeSwaps().left < 1) return { problem: "today's free swaps are gone. come back tomorrow, or donate.", status: 422 };
    const { slot } = sql.exec<{ slot: number }>("INSERT INTO free_swaps (day, visitor) VALUES (?, ?) RETURNING slot", day, visitor).one();
    try {
      const done = await this.inLine(() => freeSwap(this.env.FREE_KEY!, back, (hash) => sql.exec("UPDATE free_swaps SET hash = ? WHERE slot = ?", hash, slot)));
      log("free_swap", { ...done });
      this.ctx.waitUntil(this.refresh());
      return done;
    } catch (e) {
      // Nothing was swapped, so the visitor may try again. A swap that Ethereum refused cost a fee, so it still counts for the day.
      sql.exec("DELETE FROM free_swaps WHERE slot = ? AND (hash IS NULL OR ?)", slot, e instanceof OrderError && e.status === 503 ? 1 : 0);
      sql.exec("UPDATE free_swaps SET visitor = '' WHERE slot = ?", slot);
      const known = e instanceof OrderError;
      log("free_swap_failed", { problem: known ? e.problem : "unknown", detail: String(known ? e.detail : e).slice(0, 500) });
      return { problem: known ? e.problem : "that did not work. please try again.", status: known ? e.status : 503 };
    }
  }
  /** Runs every ten minutes, also when nobody is here: follows the orders, and collects the 1% of the trades. */
  async tick() {
    await this.refresh();
    if (!this.env.FREE_KEY) return;
    try { const got = await this.inLine(() => claimFees(this.env.FREE_KEY!, this.snapshot()?.token?.per ?? null)); if (got) log("fees_claimed", got); } catch (e) { log("claim_failed", { error: String(e).slice(0, 500) }); }
  }

  private clicks(): State["clicks"] {
    return { today: this.ctx.storage.sql.exec<{ n: number }>("SELECT COALESCE(SUM(n), 0) n FROM clicks WHERE day = ?", dayOf(Date.now())).one().n };
  }
  click(visitor: string, n: number): State["clicks"] {
    const day = dayOf(Date.now()), sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM clicks WHERE day < ?", day - 30);
    sql.exec("INSERT INTO clicks VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = MIN(n + excluded.n, ?)", day, visitor, n, CLICKS_A_DAY);
    return this.clicks();
  }

  // ── the free order of the day ──
  private freeLeft(): number {
    const used = this.ctx.storage.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM free WHERE day = ?", dayOf(Date.now())).one().n;
    return Math.max(0, Math.min(FREE_A_DAY - used, this.snapshot()?.pool?.orders ?? 0));
  }
  reserve(visitor: string): { problem: string } | { slot: number } {
    const day = dayOf(Date.now()), sql = this.ctx.storage.sql;
    if (sql.exec("SELECT 1 FROM free WHERE day = ? AND visitor = ?", day, visitor).toArray().length) return { problem: "You already used your free order today. Come back tomorrow, or pay with your own wallet." };
    if (this.freeLeft() < 1) return { problem: "Today's free orders are gone. Come back tomorrow, or pay with your own wallet." };
    return { slot: sql.exec<{ slot: number }>("INSERT INTO free (day, visitor) VALUES (?, ?) RETURNING slot", day, visitor).one().slot };
  }
  release(slot: number) { this.ctx.storage.sql.exec("DELETE FROM free WHERE slot = ?", slot); }
  /** Notes a quote that a visitor may pay from their own wallet. */
  offer(id: string, token: string) {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM offers WHERE at < ?", Date.now() - 3_600_000);
    sql.exec("INSERT INTO offers VALUES (?, ?, ?) ON CONFLICT DO NOTHING", id, token, Date.now());
  }
  /** Turns the visitor's quote into a sent order. False for any other order: one from elsewhere, a free one, or one that was sent already. */
  send(id: string, token: string): boolean {
    if (!this.ctx.storage.sql.exec("DELETE FROM offers WHERE id = ? AND token = ? RETURNING id", id, token).toArray().length) return false;
    this.track(id, token, null);
    return true;
  }

  /** The free order that this browser already sent, when the answer got lost on the way. */
  recall(ticket: string): { id: string; token: string } | null {
    const t = this.ctx.storage.sql.exec<{ job: string; token: string }>("SELECT job, token FROM tickets WHERE id = ?", ticket).toArray()[0];
    return t ? { id: t.job, token: t.token } : null;
  }
  remember(ticket: string, id: string, token: string) {
    this.ctx.storage.sql.exec("DELETE FROM tickets WHERE at < ?", Date.now() - 3 * 86_400_000);
    this.ctx.storage.sql.exec("INSERT INTO tickets VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING", ticket, id, token, Date.now());
  }
  /** Notes the IMD job of an order that was sent from here. */
  admit(id: string, token: string, job: string) { this.ctx.storage.sql.exec("UPDATE orders SET job = ? WHERE id = ? AND token = ? AND job IS NULL", job, id, token); }
  /** Only orders that were sent from this site have a page here. Anybody can write our words into an order of their own. */
  knows(job: string): boolean {
    return EARLY.includes(job) || this.ctx.storage.sql.exec("SELECT 1 FROM orders WHERE job = ? UNION SELECT 1 FROM made WHERE job = ?", job, job).toArray().length > 0;
  }

  track(id: string, token: string, slot: number | null) {
    this.ctx.storage.sql.exec("INSERT INTO orders (id, token, at, slot) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING", id, token, Date.now(), slot);
    log("order_sent", { order: id, free: slot !== null });
  }
  untrack(id: string, token: string) {
    const o = this.ctx.storage.sql.exec<{ slot: number | null }>("DELETE FROM orders WHERE id = ? AND token = ? AND job IS NULL RETURNING slot", id, token).toArray()[0];
    if (o?.slot) this.release(o.slot);
    this.ctx.storage.sql.exec("DELETE FROM tickets WHERE job = ?", id);
  }

  /** Follows every order that was sent to IMD: a payment that failed gives the free order back, and a finished game joins the arcade. */
  private async followOrders(now: number) {
    const sql = this.ctx.storage.sql;
    const paid = sql.exec<{ id: string; token: string; at: number }>("SELECT id, token, at FROM orders WHERE job IS NULL AND at < ? ORDER BY RANDOM() LIMIT ?", now - 20_000, AT_ONCE).toArray();
    const building = sql.exec<{ id: string; job: string }>("SELECT id, job FROM orders WHERE job IS NOT NULL AND done = 0 ORDER BY RANDOM() LIMIT ?", AT_ONCE).toArray();
    await Promise.all([
      ...paid.map(async (o) => {
        const old = now - o.at > 2 * 86_400_000, s = await orderStatus({ id: o.id, token: o.token }).catch((e) => { if (old) return { status: "lost", job: null }; throw e; });
        if (s.job) this.admit(o.id, o.token, s.job);
        else if (["payment_failed", "expired", "refused"].includes(s.status) || old) { this.untrack(o.id, o.token); log("order_not_paid", { order: o.id, status: s.status }); }
      }),
      ...building.map(async (o) => {
        const j = await jobView(o.job);
        if (j.playable && j.kind !== "level") {
          const game = await madeGame(o.job, j.kind, j.site);
          sql.exec("INSERT INTO made VALUES (?, ?, ?) ON CONFLICT DO NOTHING", o.job, now, JSON.stringify(game));
          log("game_added", { job: o.job, name: game.name });
        }
        if (j.playable || ["blocked", "cancelled"].includes(j.state) || (j.kind === "level" && j.state === "completed")) sql.exec("UPDATE orders SET done = 1 WHERE id = ?", o.id);
      }),
    ].map((p) => p.catch((e) => log("follow_failed", { error: String(e) }))));
  }

  /** Counts one action of a visitor, and says if it is still within the hour's limit. */
  may(what: keyof typeof PER_HOUR, visitor: string): boolean {
    const now = Date.now(), sql = this.ctx.storage.sql, key = `${what} ${visitor}`;
    sql.exec("DELETE FROM quotes WHERE at < ?", now - 3_600_000);
    if (sql.exec<{ n: number }>("SELECT COUNT(*) n FROM quotes WHERE visitor = ?", key).one().n >= PER_HOUR[what]) return false;
    sql.exec("INSERT INTO quotes VALUES (?, ?)", key, now);
    return true;
  }

  async state(): Promise<State> {
    if (!this.snapshot()) await this.refresh();
    return this.view();
  }

  private snapshot = () => this.ctx.storage.kv.get<Snapshot>("snapshot");

  private view(): State {
    const now = Date.now(), snap = this.snapshot();
    if (now - Math.max(snap?.asOf ?? 0, this.triedAt) > REFRESH_MS) this.ctx.waitUntil(this.refresh());
    const playing = zero(), plays = zero(), here = new Set<string>();
    for (const t of this.ctx.storage.sql.exec<{ visitor: string; game: string | null }>("SELECT visitor, game FROM tabs WHERE at >= ?", now - HERE_MS)) {
      here.add(t.visitor);
      if (t.game) playing[t.game] = (playing[t.game] ?? 0) + 1;
    }
    for (const r of this.ctx.storage.sql.exec<{ game: string; n: number }>("SELECT game, n FROM plays")) plays[r.game] = r.n;
    return { here: here.size, playing, plays, derby: snap?.derby ?? null, season: snap?.season ?? null, built: snap?.built ?? [], made: this.madeGames(),
      tokensPerImdusd: snap?.token?.per ?? null,
      pool: snap?.pool?.eth ? { total: imd(BigInt(snap.pool.ready) + BigInt(snap.pool.donated) + BigInt(snap.gifts ?? "0")), imdusd: imd(BigInt(snap.pool.imdusd) + BigInt(snap.pool.pot?.imdusd ?? 0)), eth: imd(BigInt(snap.pool.eth) + BigInt(snap.pool.pot?.eth ?? 0)), token: snap.token?.held ? imd(BigInt(snap.token.held) + BigInt(snap.pool.pot?.token ?? 0)) : null } : null, ordersRunning: snap?.ordersRunning ?? 0, clicks: this.clicks(), freeSwaps: this.freeSwaps(), freeLeft: this.freeLeft(), asOf: snap?.asOf ?? 0 };
  }

  private refresh(): Promise<void> {
    this.triedAt = Date.now();
    return (this.refreshing ??= this.load().catch((e) => log("refresh_failed", { error: String(e) })).finally(() => { this.refreshing = null; }));
  }

  /** Each source keeps its last good value when it fails, so one slow service never empties the page. */
  private async load() {
    const now = Date.now(), old = this.snapshot(), kv = this.ctx.storage.kv;
    const keep = async <T>(name: string, get: () => Promise<T>, was: T): Promise<T> => {
      try { return await get(); } catch (e) { log("source_failed", { source: name, error: String(e) }); return was; }
    };
    const [derby, season, pool, gifts, token, levels, parks, orders] = await Promise.all([
      keep("derby", async () => {
        const known = kv.get<Totals>("totals") ?? COUNTED;
        const counted = now - (kv.get<number>("countedAt") ?? 0) > COUNT_MS ? await keep("turns", () => addTurns(known), known) : known;
        if (counted !== known) { kv.put("totals", counted); kv.put("countedAt", now); }
        return readDerby(now, counted);
      }, old?.derby ?? null),
      keep("season", () => readSeason(now), old?.season ?? null),
      keep("pool", () => readPool(this.env.FREE_WALLET), old?.pool ?? null),
      keep("gifts", readRobinhoodGifts, old?.gifts ?? "0"),
      keep("token", () => readToken(old?.token ?? null), old?.token ?? null),
      keep("levels", readLevels, (old?.built ?? []).filter((b) => b.kind === "level")),
      keep("ballparks", () => readBallparks((old?.built ?? []).filter((b) => b.kind === "ballpark")), (old?.built ?? []).filter((b) => b.kind === "ballpark")),
      keep("orders", ordersRunning, old?.ordersRunning ?? 0),
      this.followOrders(now),
    ]);
    for (const b of levels) {
      if (!b.job) continue;
      let facts = kv.get<JobFacts>(`job:${b.job}`);
      if (!facts) {
        facts = (await keep("job", () => jobFacts(b.job!), null)) ?? undefined;
        if (facts) kv.put(`job:${b.job}`, facts);
      }
      if (facts) Object.assign(b, facts);
    }
    const built = [...levels, ...parks].sort((a, b) => (a.added < b.added ? 1 : -1));
    kv.put<Snapshot>("snapshot", { derby, season, pool, gifts, token, built, ordersRunning: orders, asOf: Date.now() });
    log("refreshed", { built: built.length, orders, derby: derby !== null, season: season !== null, pool: pool !== null, ms: Date.now() - now });
  }
}

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });

/** A visitor is a daily hash of the address, so no address is kept. An IPv6 visitor is its /64 network. */
async function visitorOf(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${new Date().toISOString().slice(0, 10)} ${network(ip)}`));
  return [...new Uint8Array(d).slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only the hash of a player's random id is stored, so nobody can read an id from the database and play as somebody else. */
async function playerOf(id: unknown): Promise<string | null> {
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) return null;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`player ${id}`));
  return [...new Uint8Array(d).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function api(request: Request, env: Env, path: string): Promise<Response> {
  const arcade = env.ARCADE.get(env.ARCADE.idFromName("arcade"));
  if (path === "/api/state" && request.method === "GET") return answer(await arcade.state());
  if (path === "/api/ping" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ error: "same_origin_only" }, 403);
    const body = await read(request, 1000);
    if (!body || typeof body.tab !== "string" || !/^[0-9a-f]{32}$/.test(body.tab)) return answer({ error: "bad_request" }, 400);
    return answer(await arcade.ping(await visitorOf(request), body.tab, typeof body.game === "string" && /^[a-z0-9-]{1,40}$/.test(body.game) ? body.game : null, body.started === true, await playerOf(body.player), body.bye === true));
  }
  if (path === "/api/board" && request.method === "POST") {
    const body = await read(request, 1000), player = await playerOf(body?.player);
    if (body?.name === undefined || !player) return answer(await arcade.board(player));
    const name = goodName(body.name);
    if (!name) return answer({ problem: "Use 2 to 20 letters, numbers or spaces, and keep it friendly." }, 422);
    return (await arcade.may("name", await visitorOf(request))) ? answer(await arcade.rename(player, name)) : answer({ problem: "That is a lot of new names. Please try again later." }, 429);
  }
  if (path === "/api/click" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ error: "same_origin_only" }, 403);
    const n = (await read(request, 200))?.n;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) return answer({ error: "bad_request" }, 400);
    return answer(await arcade.click(await visitorOf(request), Math.min(n, 60)));
  }
  if (path === "/api/swap/free" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "free swaps work only on this site." }, 403);
    const body = await read(request, 200), visitor = await visitorOf(request);
    if (typeof body?.back !== "boolean") return answer({ problem: "choose what to swap first." }, 400);
    if (!(await arcade.may("swap", visitor))) return answer({ problem: "that is a lot of tries. please wait an hour." }, 429);
    const done = await arcade.swapForFree(visitor, body.back);
    return "problem" in done ? answer({ problem: done.problem }, done.status) : answer(done);
  }
  const job = /^\/api\/job\/([^/]+)$/.exec(path);
  if (job && request.method === "GET") return (await arcade.knows(job[1]!)) ? answer(await jobView(job[1]!)) : answer({ problem: "This order was not made here." }, 404);
  const known = /^\/api\/known\/([^/]+)$/.exec(path); // asked by the host of visitor games (../../play/made.js)
  if (known && request.method === "GET") return answer({ known: await arcade.knows(known[1]!) });
  if (path.startsWith("/api/order") && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "Orders work only on this site." }, 403);
    const body = await read(request, 12_000);
    if (!body) return answer({ problem: "This order is too long or not complete." }, 400);
    if (path === "/api/order" || path === "/api/order/free") {
      const visitor = await visitorOf(request);
      if (!(await arcade.may("quote", visitor))) return answer({ problem: "That is a lot of orders in one hour. Please try again later." }, 429);
      if (path === "/api/order/free") return answer(await freeOrder(body, env.FREE_KEY, visitor, arcade));
      const offer = await openOrder(body);
      await arcade.offer(offer.id, offer.token);
      return answer(offer);
    }
    if (path === "/api/order/pay") {
      const { id, token } = own(body);
      if (typeof body.payment !== "string" || typeof body.quoteSignature !== "string") return answer({ problem: "The signature is not complete. Please try again." }, 422);
      if (!(await arcade.send(id, token))) return answer({ problem: "This order was sent already, or it is too old. Please start again." }, 422);
      try { return answer(await payOrder(body)); } catch (e) { if (e instanceof OrderError) await arcade.untrack(id, token); throw e; }
    }
    if (path === "/api/order/recall") return answer({ order: typeof body.ticket === "string" && /^[0-9a-f]{32}$/.test(body.ticket) ? await arcade.recall(body.ticket) : null });
    if (path === "/api/order/status") {
      const s = await orderStatus(body), { id, token } = own(body);
      if (s.job) await arcade.admit(id, token, s.job);
      return answer(s);
    }
  }
  return answer({ error: "not_found" }, 404);
}
/** The JSON object in a request, or null. Reading stops at `max` bytes, so nobody can fill the Worker's memory. */
async function read(request: Request, max: number): Promise<Record<string, unknown> | null> {
  if (!request.body || Number(request.headers.get("content-length") ?? 0) > max) return null;
  const reader = request.body.getReader(), text = new TextDecoder();
  let raw = "", size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    raw += text.decode(part.value, { stream: true });
  }
  try { const v: unknown = JSON.parse(raw + text.decode()); return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { return null; }
}

export default {
  async scheduled(_event, env) { await env.ARCADE.get(env.ARCADE.idFromName("arcade")).tick(); },
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/g/")) return Response.redirect(ownHost(url.pathname.split("/")[2] ?? "") + url.pathname + url.search, 302); // the games' address before they got a host of their own
      if (url.pathname.startsWith("/api/")) return await api(request, env, url.pathname);
      return env.ASSETS.fetch(request);
    } catch (e) {
      if (e instanceof OrderError) {
        log("order_refused", { path: url.pathname, problem: e.problem, detail: JSON.stringify(e.detail)?.slice(0, 600) });
        return answer({ problem: e.problem }, e.status);
      }
      log("request_failed", { path: url.pathname, error: String(e) });
      return answer({ error: "server_error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
