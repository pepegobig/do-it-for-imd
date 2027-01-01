// The arcade's Worker. /api/ping counts who is here and what they play, /api/state gives the live numbers, /api/order takes
// orders. Everything else is the static page. No game runs on this origin: see own.ts and ../../play.
import { DurableObject } from "cloudflare:workers";
import type { Board, Built, Derby, Earned, Made, Season, State, Stats } from "../shared/types.ts";
import { addTime, goodName, isPlayer, playTime, readBoard, recount, setName, setUp } from "./board.ts";
import { type JobFacts, jobFacts, ordersRunning, readBallparks, readLevels } from "./built.ts";
import { addTurns, COUNTED, readDerby, type Totals } from "./chain.ts";
import { A_DAY, firstPaid, type Free, heldOf, missing, MOST_GWEI, type Pool, readPool, readRobinhoodGifts, shown, type Spend, spendOf, tooFast } from "./pool.ts";
import { allNames, nameOfWallet, nameWallet, setUpNames, signedBy, walletName } from "./names.ts";
import { look, type Mover, owed, play, pulled, setUpPlay, type Winner } from "./play.ts";
import { readSeason } from "./season.ts";
import { addText, claimFees, freeAdd, freeSwap, grantOrders, type Meter, ORDERS_LOW, openPool, outcome, type Pending, playerAddress, sendPrize, type Sent, swapOf } from "./purse.ts";
import { readBooked, readToken, type TokenNumbers } from "./token.ts";
import { CATALOG, EARLY, EARLY_FREE, findGame, GAME_IDS, HIDDEN, ownHost } from "../shared/catalog.ts";
import { BUDGET, DAY_MOST, LEAST_SENT, OWN_RULES, type Rule, SENT_MOST, shortAddress, worth } from "../shared/earn.ts";
import { type Live, type PlayRule, type Round, type Side, until } from "../shared/hookplay.ts";
import { back, type Ball, clock as rallyClock, FRESH, fuller, hit, isHeavy, land, LOST_MS, type Rally, type RallyView, wakeAt } from "../shared/rally.ts";
import type { Fidget, Standing } from "../shared/fidget.ts";
import { isToy, pressed, released, rested, seen, seenAll, STILL, type Toys, turned, type Turns } from "../shared/toys.ts";
import { earnedIn, type Kings, kingsOf, type PaidRound, REIGN_MS } from "../shared/kings.ts";
import { gamePool } from "../shared/token.ts";
import { idOf } from "../shared/uniswap.ts";
import { IN_PARK } from "../shared/rows.ts";
import { PRICE } from "../shared/x402.ts";
import { freeOrder } from "./free.ts";
import { dayOf, imd, network } from "./lib.ts";
import { type Level, LevelError, MOST_LEVELS, readLevel } from "./levels.ts";
import { type Grow, jobView, levelJob, levelsIn, madeFidget, madeGame, openOrder, OrderError, orderStatus, own, payOrder } from "./orders.ts";

interface Env { ARCADE: DurableObjectNamespace<Arcade>; ASSETS: Fetcher; FREE_WALLET: string; FREE_KEY?: string }

const FREE_PLAYERS = "free players"; // the name of the swaps that the donations make for many moves
/** A visitor without an address, by the first signs of the day's hash. */
const nameOf = (visitor: string) => `player ${visitor.slice(0, 3)}${visitor.split("-")[1] ?? ""}`;
const HERE_MS = 100_000; // a visitor who has not pinged for this long is gone (the page pings every 45 s)
const REFRESH_MS = 90_000;
const COUNT_MS = 10 * 60_000; // how often new Swarm Derby turns are counted
const PLAY_AGAIN_MS = 30 * 60_000; // one player counts as one play of a game in this time
const COUNTS_AFTER_MS = 40_000; // a play counts for the leaderboard after this time
const RALLY = "rally"; // the name of the ping-pong game for its sockets
const LINE = 8; // free swaps and wishes that may wait for each other. Ethereum takes them one by one, about 15 seconds each
const TABS_PER_VISITOR = 16; // people behind one address count as one visitor, so leave room for a household
const MAX_VISITORS = 20_000;
const HOUR = 3_600_000;
/** What one visitor may do, and in what time. IMD takes 30 quotes a minute from the whole site, so nobody may use them all. Each reported
 *  swap is read from Ethereum. The other two keep the leaderboard clean. What the donations pay for has its own protection: A_DAY and tooFast in pool.ts. */
const LIMITS = { quote: [10, 60_000], swap: [20, 60_000], watch: [40, 60_000], round: [40, 60_000], name: [10, HOUR], look: [60, 60_000], player: [12, HOUR] } as const;
const ROUND_LASTS = 6 * HOUR; // a round that nobody ends is forgotten after this time
const AT_ONCE = 6; // orders that one refresh asks IMD about
const DELIVERY_MS = 6 * HOUR; // a finished level whose repository is not there after this time has none

type Tab = { game: string | null; at: number; since: number; counted: number; rounds: number; credit: number };
interface Snapshot { derby: Derby | null; season?: Season | null; pool?: Pool | null; gifts?: string; token?: TokenNumbers | null; booked?: Awaited<ReturnType<typeof readBooked>>; built: Built[]; ordersRunning: number; stats?: Stats; asOf: number }
export interface Refusal { problem: string; status: number; coin?: string } // status 402: the donations have too little of this coin
const zero = () => Object.fromEntries(GAME_IDS.map((g) => [g, 0])) as Record<string, number>;
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

export class Arcade extends DurableObject<Env> {
  private refreshing: Promise<void> | null = null;
  private triedAt = 0;

  // Who is here is stored too: Cloudflare drops this object's memory after some seconds without a request.
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    setUp(ctx.storage.sql); setUpPlay(ctx.storage.sql); setUpNames(ctx.storage.sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    for (const table of [
      "plays (game TEXT PRIMARY KEY, n INTEGER NOT NULL)",
      "tabs (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL, game TEXT, since INTEGER NOT NULL, counted INTEGER NOT NULL, rounds INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0)", // rounds: finished since `since`. credit: plays that were counted for them
      "recent (id TEXT PRIMARY KEY, at INTEGER NOT NULL)", "quotes (visitor TEXT NOT NULL, at INTEGER NOT NULL)",
      "orders (id TEXT PRIMARY KEY, token TEXT NOT NULL, at INTEGER NOT NULL, slot INTEGER, job TEXT, done INTEGER NOT NULL DEFAULT 0)", // paid here, or perhaps paid. slot: not null for a free order
      "spent (id TEXT PRIMARY KEY, at INTEGER NOT NULL, visitor TEXT NOT NULL, what TEXT NOT NULL, gwei REAL NOT NULL DEFAULT 0)", // what the donations paid for in a day: "order <ticket>" or "press <id>"
      "offers (id TEXT PRIMARY KEY, token TEXT NOT NULL, at INTEGER NOT NULL)", // quotes made here that a visitor may still pay
      "tickets (id TEXT PRIMARY KEY, job TEXT NOT NULL, token TEXT NOT NULL, at INTEGER NOT NULL)", // a browser's name for its free order. job: empty until it is sent
      "asked (id TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL, hash TEXT, nonce INTEGER, answer TEXT, raw TEXT)", // a browser's name for each press of a free button, and how it ended
      "made (job TEXT PRIMARY KEY, at INTEGER NOT NULL, game TEXT NOT NULL)", // finished visitor games, as JSON of Made
      "fidgets (job TEXT PRIMARY KEY, at INTEGER NOT NULL, text TEXT NOT NULL)", // finished fidgets that visitors ordered, as JSON of Fidget. text: empty when the description breaks the rules
      "levels (job TEXT PRIMARY KEY, game TEXT NOT NULL, at INTEGER NOT NULL, id TEXT NOT NULL, level TEXT NOT NULL)", // levels that players added to those games, as JSON of Level. job: the order of the level
      // Rounds in play to earn games, with the game's rule. payout: null while the round runs, '' when its tokens wait, and then the id of their payment in "asked".
      // The pools of visitors' games in the arcade's hook (../../hook). n: the game's number there. The owner's games have theirs in the catalog.
      "pools (job TEXT PRIMARY KEY, n INTEGER NOT NULL UNIQUE, open INTEGER NOT NULL DEFAULT 0)",
      "swappers (hash TEXT PRIMARY KEY, n INTEGER NOT NULL, who TEXT NOT NULL, buy INTEGER NOT NULL, at INTEGER NOT NULL)", // swaps in those pools that were made on this site. who: a short address
      "rounds (id TEXT PRIMARY KEY, job TEXT NOT NULL, visitor TEXT NOT NULL, address TEXT NOT NULL, at INTEGER NOT NULL, coin INTEGER NOT NULL, task INTEGER NOT NULL, amount INTEGER NOT NULL DEFAULT 0, payout TEXT, over INTEGER)", // at: its start. over: its end
      "given (job TEXT PRIMARY KEY, tokens INTEGER NOT NULL)", // what each play to earn game gave away, in whole DOITFORIMD
      "swaps (hash TEXT PRIMARY KEY, day INTEGER NOT NULL)", // swaps on the pink sign that went through
    ]) ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS ${table}`);
    ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS rounds_of ON rounds (job, at)");
    ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS rounds_due ON rounds (payout, address)");
    for (const [table, column, type] of [["asked", "raw", "TEXT"], ["tabs", "rounds", "INTEGER NOT NULL DEFAULT 0"], ["tabs", "credit", "INTEGER NOT NULL DEFAULT 0"], ["spent", "gwei", "REAL NOT NULL DEFAULT 0"], ["rounds", "over", "INTEGER"]]) // tables from before 2026-12-29
      if (!ctx.storage.sql.exec("SELECT 1 FROM pragma_table_info(?) WHERE name = ?", table, column).toArray().length) ctx.storage.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    if (!ctx.storage.kv.get("recounted")) { recount(ctx.storage.sql, Date.now()); ctx.storage.sql.exec("DROP TABLE IF EXISTS played"); ctx.storage.kv.put("recounted", Date.now()); }
  }

  private madeGames(): Made[] {
    const more = new Map<string, number>();
    for (const l of this.ctx.storage.sql.exec<{ job: string; game: string }>("SELECT job, game FROM levels")) if (!HIDDEN.includes(l.job)) more.set(l.game, (more.get(l.game) ?? 0) + 1);
    return this.ctx.storage.sql.exec<{ game: string }>("SELECT game FROM made ORDER BY at DESC LIMIT 200").toArray().map((r) => JSON.parse(r.game) as Made).filter((g) => !HIDDEN.includes(g.job)).map((g) => (g.levels ? { ...g, more: more.get(g.job) ?? 0 } : g));
  }
  /** The levels that players added to a game, oldest first. The host of the games puts them in. */
  levelsOf(game: string): Level[] {
    return this.ctx.storage.sql.exec<{ job: string; level: string }>("SELECT job, level FROM levels WHERE game = ? ORDER BY at, id LIMIT ?", game, MOST_LEVELS).toArray().filter((l) => !HIDDEN.includes(l.job)).map((l) => JSON.parse(l.level) as Level);
  }
  /** What a level order needs to know about its game, or why the game takes no level. */
  mayGrow(job: string): Grow | { problem: string } {
    const g = this.madeGames().find((m) => m.job === job);
    if (!g?.levels || !g.source) return { problem: "This game does not take new levels." };
    if ((g.more ?? 0) >= MOST_LEVELS) return { problem: `Players added ${MOST_LEVELS} levels to this game, and it has no room for more. You can remix it.` };
    return { job, name: g.name, levels: g.levels, earn: !!g.earn, source: g.source };
  }
  /** How far a finished level order is: in the game, on its way, or not usable. */
  levelState(job: string): "in" | "waiting" | "refused" {
    const sql = this.ctx.storage.sql;
    return sql.exec("SELECT 1 FROM levels WHERE job = ?", job).toArray().length ? "in" : sql.exec("SELECT 1 FROM orders WHERE job = ? AND done = 1", job).toArray().length ? "refused" : "waiting";
  }
  /** Takes the level out of the repository that IMD delivered. True when nothing more has to be done for this order. */
  private async addLevel(order: string, now: number): Promise<boolean> {
    const sql = this.ctx.storage.sql;
    try {
      const j = await levelJob(order), first = j ? 0 : (this.ctx.storage.kv.get<number>(`level:${order}`) ?? now);
      if (!j) {
        if (now - first > DELIVERY_MS) throw new LevelError("IMD delivered no repository");
        this.ctx.storage.kv.put(`level:${order}`, first);
        return false;
      }
      const level = await readLevel(j, j.repo, j.commit);
      sql.exec("INSERT INTO levels VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", order, j.of, now, level.id, JSON.stringify(level));
      log("level_added", { job: order, game: j.of, level: level.id });
    } catch (e) {
      if (!(e instanceof LevelError)) throw e;
      log("level_refused", { job: order, error: e.message });
    }
    this.ctx.storage.kv.delete(`level:${order}`);
    return true;
  }
  /** Finds out once for each game if its levels are files. */
  private async lookForLevels() {
    const sql = this.ctx.storage.sql, open = sql.exec<{ job: string; game: string }>("SELECT job, game FROM made ORDER BY at DESC").toArray().filter((r) => (JSON.parse(r.game) as Made).levels === undefined).slice(0, 3);
    await Promise.all(open.map(async ({ job, game }) => {
      const levels = await levelsIn(job);
      sql.exec("UPDATE made SET game = ? WHERE job = ?", JSON.stringify({ ...(JSON.parse(game) as Made), levels } satisfies Made), job);
      log("levels_looked", { job, levels });
    }).map((p) => p.catch((e) => log("levels_failed", { error: String(e) }))));
  }
  private isGame(id: string): boolean { return GAME_IDS.includes(id) || this.ctx.storage.sql.exec("SELECT 1 FROM made WHERE job = ?", id).toArray().length > 0; }

  /** True when this has not happened in the last 30 minutes. It is noted when it is true. */
  private first(what: string, now: number): boolean {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM recent WHERE at < ?", now - PLAY_AGAIN_MS);
    return sql.exec("INSERT INTO recent VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING id", what, now).toArray().length > 0;
  }

  /** A page says who is here. `active`: the player's window has the focus. A page that is only open does not count as played. `ended`: rounds that the player finished
   *  since the last ping. Each one is a play, and a stay of 40 seconds without one is a play too. Friends behind one internet address all count. */
  ping(visitor: string, tab: string, game: string | null, active: boolean, player: string | null, bye: boolean, ended = 0): State {
    const now = Date.now(), sql = this.ctx.storage.sql, id = `${visitor} ${tab} ${player ?? ""}`;
    if (game && !this.isGame(game)) game = null;
    sql.exec("DELETE FROM tabs WHERE at < ?", now - HERE_MS);
    const was = sql.exec<Tab>("SELECT game, at, since, counted, rounds, credit FROM tabs WHERE id = ?", id).toArray()[0];
    const { mine, all } = sql.exec<{ mine: number; all: number }>('SELECT COALESCE(SUM(visitor = ?), 0) mine, COUNT(*) "all" FROM tabs', visitor).one();
    if (was || (mine < TABS_PER_VISITOR && all < MAX_VISITORS)) {
      const same = was?.game === game;
      let counted = same ? was!.counted : 0;
      // The time since the last ping belongs to the game of that ping, also when the player has just left it. Nothing is written
      // before the play counts, and then the time from its start.
      let { rounds, credit } = was ?? { rounds: 0, credit: 0 };
      if (was?.game && player) {
        const stay = active && !was.counted && now - was.since >= COUNTS_AFTER_MS, over = Math.min(ended, 1 + Math.floor((now - was.at) / 10_000)); // no round is over in less than ten seconds
        if (stay && same) counted = 1;
        if ((stay || over > 0 || (active && was.counted)) && (isPlayer(sql, now, player) || this.may("player", visitor))) {
          rounds += over;
          const plays = Math.max(rounds, credit, stay && this.first(`${player} ${was.game}`, now) ? 1 : 0) - credit;
          credit += plays;
          addTime(sql, now, player, was.game, !active || !(stay || was.counted) ? 0 : Math.min(now - (stay ? was.since : was.at), stay ? 200_000 : 60_000) / 1000, plays);
          if (plays) sql.exec("INSERT INTO plays VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET n = n + excluded.n", was.game, plays);
        }
      }
      if (bye) sql.exec("DELETE FROM tabs WHERE id = ?", id);
      else sql.exec("INSERT OR REPLACE INTO tabs (id, visitor, at, game, since, counted, rounds, credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id, visitor, now, game, same ? was!.since : now, counted, same ? rounds : 0, same ? credit : 0);
    }
    return this.view();
  }

  board(player: string | null): Board {
    const earners = this.ctx.storage.sql.exec<{ address: string; tokens: number; rounds: number }>("SELECT address, SUM(amount) tokens, COUNT(*) rounds FROM rounds WHERE amount > 0 GROUP BY address ORDER BY tokens DESC, rounds LIMIT 50").toArray();
    const names = allNames(this.ctx.storage.sql);
    return { ...readBoard(this.ctx.storage.sql, Date.now(), player), earners: earners.map(({ address, tokens, rounds }) => ({ wallet: shortAddress(address), ...(names.has(address) ? { name: names.get(address)! } : {}), tokens, rounds })) };
  }
  // ── the usernames of wallets (names.ts) ──
  private earnedBefore = (address: string) => this.ctx.storage.sql.exec("SELECT 1 FROM rounds WHERE address = ? AND amount > 0 LIMIT 1", address).toArray().length > 0;
  walletNamed(address: string, player: string | null) { return nameOfWallet(this.ctx.storage.sql, address, player, this.earnedBefore(address)); }
  nameWallet(address: string, name: string, player: string, signed: boolean) {
    const sql = this.ctx.storage.sql, done = nameWallet(sql, address, name, player, this.earnedBefore(address), signed, Date.now());
    if (typeof done !== "string") {
      this.paid = null; // the kings show it at once
      if (name && !sql.exec("SELECT 1 FROM players WHERE id = ?", player).toArray().length) setName(sql, player, name); // the same name on this week's board, unless the player has another one there
      log("wallet_named", { signed, name: !!name });
    }
    return done;
  }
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
  /** What free orders will still take out of the players' wallet: IMD has the signed payment, but its job has not started. */
  private unpaid = () => PRICE * BigInt(this.ctx.storage.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE slot IS NOT NULL AND job IS NULL").one().n);
  /** The first of these that the donations can pay for right now, or why they cannot. It counts as spent until unspend(id). It reads the
   *  wallets again, because a donation may be new. */
  private async choose(options: Free[], id: string, visitor: string): Promise<{ what: Free } | Refusal> {
    let pool = this.snapshot()?.pool ?? null;
    try { pool = await readPool(this.env.FREE_WALLET); } catch (e) { log("source_failed", { source: "pool", error: String(e).slice(0, 500) }); }
    const snap = this.snapshot();
    if (!pool || !snap) return { problem: "Ethereum does not answer right now. Please try again in a minute.", status: 503 };
    this.ctx.storage.kv.put<Snapshot>("snapshot", { ...snap, pool });
    const per = snap.token?.per ?? null, held = heldOf(pool, snap.token?.held ?? null, this.unpaid()), first = firstPaid(options, held, per);
    if ("what" in first) return this.protect(spendOf(first.what), held, id, visitor) ?? first;
    log("donations_low", { what: options.join(" or "), ...first });
    return first.soon ? { problem: `The pot is waiting for more ${shown(first.coin)}. It is refilled once an hour, so please try again a little later.`, status: 503 }
      : { problem: `The donated ${shown(first.coin)} is used up.`, status: 402, coin: shown(first.coin) };
  }
  /** Stops a script that would empty the donations. Nothing happens between the count and the note, so many requests at once are counted right. */
  private protect(what: Spend, held: ReturnType<typeof heldOf>, id: string, visitor: string): Refusal | null {
    const sql = this.ctx.storage.sql, now = Date.now();
    sql.exec("DELETE FROM spent WHERE at < ?", now - 25 * HOUR); // a visitor's hash changes every day
    if (sql.exec<{ n: number }>("SELECT COUNT(*) n FROM spent WHERE visitor = ? AND what = ?", visitor, what).one().n >= A_DAY[what]) {
      log("visitor_stopped", { what, visitor });
      return { problem: "You played a lot for free today, thank you! Come back tomorrow, or go on with your own wallet.", status: 429 };
    }
    const took = sql.exec<{ what: Spend; n: number; gwei: number }>("SELECT what, COUNT(*) n, SUM(gwei) gwei FROM spent WHERE at > ? GROUP BY what", now - HOUR).toArray();
    const hour = { counts: Object.fromEntries(took.map((r) => [r.what, r.n])), gwei: took.reduce((sum, r) => sum + r.gwei, 0) };
    if (tooFast(what, held, hour)) {
      log("brake", { what, ...hour.counts, gwei: hour.gwei });
      return { problem: "Very many people play for free right now. Please try again in a few minutes.", status: 429 };
    }
    sql.exec("INSERT OR REPLACE INTO spent (id, at, visitor, what, gwei) VALUES (?, ?, ?, ?, ?)", id, now, visitor, what, MOST_GWEI[what]);
    return null;
  }
  private unspend(id: string) { this.ctx.storage.sql.exec("DELETE FROM spent WHERE id = ?", id); }
  private paying = new Set<string>(); // visitors
  private running = new Set<string>(); // presses
  /** Something on Ethereum that the donations pay for. One visitor has one at a time, so that a double click never pays twice. The same
   *  id again is a browser that lost our answer: it gets the first one. */
  private async pay<T extends { hash: string; sure: boolean; paid: string }>(visitor: string, id: string, options: Free[], work: (key: string, what: Free, sent: Sent, meter: Meter) => Promise<T>): Promise<T | { hash: string; sure: boolean } | Refusal> {
    const spent = `press ${id}`;
    const key = this.env.FREE_KEY, sql = this.ctx.storage.sql, what = options.join(" or ");
    if (!key) return { problem: "Free ones are closed right now.", status: 422 };
    if (this.paying.has(visitor) || this.running.has(id)) return { problem: "Your last one is still on its way. One moment please.", status: 429 };
    if (this.paying.size >= LINE) return { problem: "Many people press right now. Please try again in a minute.", status: 429 };
    this.paying.add(visitor); this.running.add(id);
    const meter: Meter = { wei: 0n, sure: true };
    let left = false; // true when a signed transaction may be out there
    let noted = false; // until then, an error is about an earlier press, and its notes must stay
    try {
      sql.exec("DELETE FROM asked WHERE at < ? AND answer IS NOT NULL", Date.now() - 72 * HOUR);
      for (const was of sql.exec<{ id: string; hash: string | null; nonce: number; answer: string | null; raw: string | null }>("SELECT id, hash, nonce, answer, raw FROM asked WHERE id = ? OR (visitor = ? AND answer IS NULL)", id, visitor).toArray()) {
        if (was.answer) return JSON.parse(was.answer);
        const end = await this.ended(key, was);
        if (end === "open") return { problem: "Your last one is still on its way. Ethereum is slow right now.", status: 429 };
        if (end !== "failed" && was.id === id) return end;
      }
      sql.exec("INSERT INTO asked (id, visitor, at) VALUES (?, ?, ?)", id, visitor, Date.now());
      noted = true;
      return await this.inLine(async () => {
        const chosen = await this.choose(options, spent, visitor);
        if ("problem" in chosen) { this.forget(id); return chosen; }
        const done = await work(key, chosen.what, (tx) => { left = true; sql.exec("UPDATE asked SET hash = ?, nonce = ?, raw = ? WHERE id = ?", tx.hash, tx.nonce, tx.raw, id); }, meter);
        if (done.sure) sql.exec("UPDATE asked SET answer = ? WHERE id = ?", JSON.stringify(done), id);
        if (done.sure && meter.sure) sql.exec("UPDATE spent SET gwei = ? WHERE id = ?", Number(meter.wei) / 1e9 + (chosen.what === "wish" ? 1_000_000 : 0), spent); // the real cost instead of the most
        if (done.sure && spendOf(chosen.what) === "swap") this.noteSwap(done.hash, dayOf(Date.now()));
        log("free_done", { what: chosen.what, ...done });
        this.ctx.waitUntil(this.refresh());
        return done;
      });
    } catch (e) {
      const known = e instanceof OrderError;
      // An OrderError means that nothing was sent, or that Ethereum refused it. Anything else after a transaction left keeps its notes, and
      // the next press asks for its end first. Fees that were paid stay in the hourly brake, also for a refused transaction.
      if (noted && (known || !left)) this.forget(id);
      if (noted && (known || !left)) { if (meter.wei > 0n || !meter.sure) sql.exec("UPDATE spent SET gwei = ? WHERE id = ?", meter.sure ? Number(meter.wei) / 1e9 : 600_000, spent); else this.unspend(spent); }
      log("free_failed", { what, problem: known ? e.problem : "unknown", detail: String(known ? e.detail : e).slice(0, 500) });
      return { problem: known ? e.problem : "That did not work. Please try again.", status: known ? e.status : 503 };
    } finally { this.paying.delete(visitor); this.running.delete(id); }
  }
  /** Forgets a press that sent nothing, and gives its tokens back to the players who earned them. */
  private forget(id: string) {
    this.ctx.storage.sql.exec("DELETE FROM asked WHERE id = ? AND answer IS NULL", id);
    this.ctx.storage.sql.exec("UPDATE rounds SET payout = '' WHERE payout = ?", id);
  }
  /** Asks Ethereum how an earlier press ended, and notes it. */
  private async ended(key: string, was: { id: string; hash: string | null; nonce: number; raw: string | null }): Promise<"open" | "failed" | { hash: string; sure: boolean }> {
    const end = was.hash ? await outcome(key, { hash: was.hash, nonce: was.nonce, raw: was.raw }) : "failed"; // without a hash nothing was sent
    if (end === "failed") { this.forget(was.id); this.unspend(`press ${was.id}`); }
    if (end !== "done") return end;
    const answer = { hash: was.hash!, sure: true };
    this.ctx.waitUntil(this.countSwap(was.hash!));
    this.ctx.storage.sql.exec("UPDATE asked SET answer = ? WHERE id = ?", JSON.stringify(answer), was.id);
    return answer;
  }

  // ── play to earn (the limits are in shared/earn.ts) ──
  private given = (job: string) => this.ctx.storage.sql.exec<{ tokens: number }>("SELECT tokens FROM given WHERE job = ?", job).toArray()[0]?.tokens ?? 0;
  /** What a game may give away in its life: the same start for every game, and what its own swaps brought (../../hook). */
  private budget = (job: string) => BUDGET + (this.snapshot()?.booked?.[this.numberOf(job)?.n ?? 0]?.prizes ?? 0);

  // ── games with a pool in the hook ──
  /** A game's number in the hook, and if its pool is open. */
  private numberOf(id: string): { n: number; open: boolean } | null {
    const own = findGame(id)?.pool, row = own ? null : this.ctx.storage.sql.exec<{ n: number; open: number }>("SELECT n, open FROM pools WHERE job = ?", id).toArray()[0];
    return own ? { n: own, open: true } : row ? { n: row.n, open: !!row.open } : null;
  }
  private numbers = () => [...CATALOG.flatMap((g) => g.pool ?? []), ...this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM pools WHERE open = 1 ORDER BY n").toArray().map((r) => r.n)];
  /** Gives a game with swaps the next free number. The number stays with the game. */
  private number(job: string) {
    const first = Math.max(...CATALOG.map((g) => g.pool ?? 0)) + 1;
    this.ctx.storage.sql.exec("INSERT INTO pools (job, n) VALUES (?, MAX(?, (SELECT COALESCE(MAX(n), 0) + 1 FROM pools))) ON CONFLICT DO NOTHING", job, first);
  }
  /** Opens the pools of new games, while the swarm still builds them. It costs about 60,000 gas each. */
  private async openPools(key: string) {
    for (const { job, n } of this.ctx.storage.sql.exec<{ job: string; n: number }>("SELECT job, n FROM pools WHERE open = 0 ORDER BY n LIMIT 5").toArray()) {
      const out = await this.alone("pool", key, (sent) => openPool(key, n, sent), (o) => o !== "sent");
      if (out === "open") this.ctx.storage.sql.exec("UPDATE pools SET open = 1 WHERE job = ?", job);
      log("pool", { job, n, status: out ?? "waits" });
      if (out !== "open") break;
    }
  }
  /** A swap in a game's pool. who: a short name. */
  private noteGame(hash: string, n: number, who: string, buy: boolean, at: number) { this.ctx.storage.sql.exec("INSERT INTO swappers VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", hash.toLowerCase(), n, who, buy ? 1 : 0, at); }

  // ── games that are only a v4 hook: play.ts has their table ──
  private store = () => ({ sql: this.ctx.storage.sql, kv: this.ctx.storage.kv });
  private playOf = (job: string): PlayRule | null => { const row = this.ctx.storage.sql.exec<{ game: string }>("SELECT game FROM made WHERE job = ?", job).toArray()[0]; return (row && (JSON.parse(row.game) as Made).play) ?? null; };
  private plays = () => this.madeGames().flatMap((g) => (g.play ? [{ job: g.job, rule: g.play }] : []));
  /** Lets the clock of a game run until now, and ends its round when it is over. */
  private clock(job: string, rule: PlayRule, now: number): Live {
    const { live, winners, changed } = look(this.store(), job, rule, now);
    if (changed) { this.award(job, rule, winners); this.tell(job, live); }
    return live;
  }
  private tell(job: string, live: Live | RallyView) {
    const text = JSON.stringify(live);
    for (const socket of this.ctx.getWebSockets(job)) try { socket.send(text); } catch { /* it has just closed */ }
  }
  /** Wakes this object when a round ends by itself. */
  private async plan(rule: PlayRule, round: Round) {
    await this.wake(until(rule, round));
  }
  private async wake(at: number | null) {
    const set = await this.ctx.storage.getAlarm();
    if (at !== null && (set === null || set > at || set < Date.now())) await this.ctx.storage.setAlarm(at);
  }
  async alarm() {
    await this.settle().catch((e) => log("rally_failed", { error: String(e).slice(0, 300) }));
    for (const { job, rule } of this.plays()) await this.plan(rule, this.clock(job, rule, Date.now()).round);
  }
  /** Notes the prizes of a round. They wait like the tokens of a play to earn game, and payLate() sends them. */
  private award(job: string, rule: PlayRule, winners: Winner[]) {
    const sql = this.ctx.storage.sql;
    for (const { visitor: seat, address } of winners) {
      const visitor = seat.split("-")[0]!;
      const amount = Math.min(rule.win, this.budget(job) - this.given(job), DAY_MOST - this.today(job, visitor, address));
      if (amount <= 0) continue;
      sql.exec("INSERT INTO rounds (id, job, visitor, address, at, over, coin, task, amount, payout) VALUES (?1, ?2, ?3, ?4, ?5, ?5, 0, ?6, ?7, '')", crypto.randomUUID().replaceAll("-", ""), job, visitor, address, Date.now(), rule.win, amount);
      this.paid = null;
      sql.exec("INSERT INTO given VALUES (?, ?) ON CONFLICT(job) DO UPDATE SET tokens = tokens + excluded.tokens", job, amount);
    }
    if (winners.length) log("won", { job, winners: winners.length });
  }
  private async step(job: string, rule: PlayRule, who: Mover, side: Side): Promise<{ live: Live; no: number } | Refusal> {
    const now = Date.now();
    this.clock(job, rule, now);
    const out = play(this.store(), job, rule, who, side, now);
    if ("problem" in out) return out;
    this.award(job, rule, out.winners); this.tell(job, out.live);
    await this.plan(rule, out.live.round);
    this.ctx.waitUntil(this.owe(job, rule));
    return { live: out.live, no: out.no };
  }
  /** One free move. It counts at once, and the donations make the swap for it later (owe). */
  async move(visitor: string, player: string | null, job: string, side: Side, address: string | null): Promise<{ live: Live; no: number } | Refusal> {
    // Up to four people behind one internet address play side by side. For the daily limit of the prizes they stay one visitor (award).
    const rule = this.playOf(job), seat = `${visitor}-${parseInt(player?.[0] ?? "0", 16) % 4}`;
    return rule ? this.step(job, rule, { visitor: seat, who: address ? shortAddress(address) : nameOf(seat), address, real: false }, side) : { problem: "This game has no moves.", status: 404 };
  }
  /** The donations make one real swap in the game's pool for all free moves since the last one, at most every three minutes. The game never waits for it. */
  private async owe(job: string, rule: PlayRule) {
    const key = this.env.FREE_KEY, pool = this.numberOf(job), due = owed(this.store(), job, rule, Date.now());
    if (!key || !pool?.open || !due) return;
    pulled(this.store(), job, rule, Date.now(), null); // one try at a time
    const id = `moves ${job} ${Date.now()}`, moves = due.left + due.right, usd = (10n ** 17n) * BigInt(Math.min(10, moves)); // 0.1 imdUSD for each move, up to 1
    try {
      const done = await this.alone("moves", key, async (sent) => {
        const chosen = await this.choose(due.right > due.left ? ["sell", "buy"] : ["buy", "sell"], id, `game ${job}`);
        return "problem" in chosen ? chosen : freeSwap(key, chosen.what === "sell", sent, undefined, pool.n, usd).catch((e) => { this.unspend(id); throw e; });
      }, (o) => "problem" in o || o.sure);
      if (!done || "problem" in done) return;
      pulled(this.store(), job, rule, Date.now(), due);
      if (done.sure) { this.noteSwap(done.hash, dayOf(Date.now())); this.noteGame(done.hash, pool.n, FREE_PLAYERS, !done.back, Date.now()); }
      log("moves_swapped", { job, moves, hash: done.hash, sure: done.sure });
    } catch (e) { log("moves_failed", { job, error: String(e instanceof OrderError ? e.detail ?? e.problem : e).slice(0, 400) }); }
  }
  /** A page that watches a hook game or the rally on the home page. It only listens: moves come through the API. */
  override fetch(request: Request): Response {
    const job = new URL(request.url).pathname.split("/")[3] ?? "", rule = job === RALLY ? null : this.playOf(job);
    if ((!rule && job !== RALLY) || request.headers.get("upgrade") !== "websocket" || this.ctx.getWebSockets().length >= MAX_VISITORS) return new Response("Not found", { status: 404 });
    const { 0: page, 1: here } = new WebSocketPair();
    this.ctx.acceptWebSocket(here, [job]);
    here.send(JSON.stringify(rule ? this.clock(job, rule, Date.now()) : this.rally()));
    return new Response(null, { status: 101, webSocket: page });
  }
  override webSocketMessage() { /* a page has nothing to say */ }
  override webSocketClose(socket: WebSocket) { try { socket.close(); } catch { /* closed already */ } }

  // ── the kings of the games (../shared/kings.ts) ──
  private paid: { rounds: PaidRound[]; kings: Kings; at: number } | null = null; // read again after each round, or after half a minute
  private reign(): { rounds: PaidRound[]; kings: Kings } {
    const now = Date.now();
    if (this.paid && now - this.paid.at < 30_000) return this.paid;
    const rounds = this.ctx.storage.sql.exec<{ job: string; address: string; amount: number; at: number }>("SELECT job, address, amount, COALESCE(over, at) at FROM rounds WHERE amount > 0 AND at > ? ORDER BY at DESC LIMIT 20000", now - REIGN_MS - ROUND_LASTS).toArray();
    this.paid = { rounds, kings: kingsOf(rounds, now, allNames(this.ctx.storage.sql)), at: now };
    return this.paid;
  }
  private week = (job: string, address: string) => earnedIn(this.reign().rounds, job, address, Date.now());

  /** What each play to earn game gave, what it may give, its king and its swaps. */
  private pots(made: Made[]): State["pots"] {
    const sql = this.ctx.storage.sql, waiting = sql.exec<{ job: string }>("SELECT job FROM pools ORDER BY n DESC LIMIT 20").toArray().map((r) => r.job); // also a game that finished a moment ago
    return Object.fromEntries([...new Set([...Object.keys(OWN_RULES), ...made.filter((g) => g.earn || g.play).map((g) => g.job), ...waiting])].map((id) => {
      const p = this.numberOf(id), king = this.reign().kings.games[id], pot = { given: this.given(id), budget: this.budget(id), ...(king ? { king } : {}) };
      if (!p?.open) return [id, pot];
      const last = sql.exec<{ who: string; buy: number; at: number }>("SELECT who, buy, at FROM swappers WHERE n = ? ORDER BY at DESC LIMIT 12", p.n).toArray().map((s) => ({ ...s, buy: !!s.buy }));
      const here = sql.exec<{ c: number }>("SELECT COUNT(*) c FROM swappers WHERE n = ?", p.n).one().c; // newer than what the last refresh read on Ethereum
      return [id, { ...pot, pool: p.n, swaps: { n: Math.max(here, this.snapshot()?.booked?.[p.n]?.swaps ?? 0), last } }];
    }));
  }
  /** What a player earned today in this game. One address counts together from everywhere, and so does one visitor with many addresses. */
  private today = (job: string, visitor: string, address: string) => this.ctx.storage.sql.exec<{ n: number }>("SELECT COALESCE(SUM(amount), 0) n FROM rounds WHERE job = ? AND at >= ? AND (visitor = ? OR address = ?)", job, dayOf(Date.now()) * 86_400_000, visitor, address).one().n;
  /** Tokens that wait for their payment. */
  private due = (address: string) => this.ctx.storage.sql.exec<{ n: number }>("SELECT COALESCE(SUM(amount), 0) n FROM rounds WHERE payout = '' AND address = ?", address).one().n;
  /** The rule of a finished play to earn game that the arcade lists. */
  ruleOf(job: string): Rule | null {
    if (Object.hasOwn(OWN_RULES, job)) return OWN_RULES[job]!;
    const made = this.ctx.storage.sql.exec<{ game: string }>("SELECT game FROM made WHERE job = ?", job).toArray()[0];
    return made ? (JSON.parse(made.game) as Made).earn ?? null : null;
  }
  /** Starts a round. Nobody starts one that cannot pay. */
  openRound(visitor: string, job: string, address: string, rule: Rule): { round: string; due: number; week: number | null } | Refusal {
    const sql = this.ctx.storage.sql, now = Date.now(), snap = this.snapshot();
    if (this.given(job) >= this.budget(job)) return { problem: `This game gave away all of its ${this.budget(job).toLocaleString("en-US")} $DOITFORIMD. You can still play it for fun.`, status: 409 };
    if (this.today(job, visitor, address) >= DAY_MOST) return { problem: `You earned ${DAY_MOST.toLocaleString("en-US")} $DOITFORIMD in this game today, and that is the most for one day. You can still play it for fun.`, status: 409 };
    const no = snap?.pool && missing("prize", heldOf(snap.pool, snap.token?.held ?? null, this.unpaid()), snap.token?.per ?? null);
    if (no && !no.soon) return { problem: `The pot needs more ${shown(no.coin)} before this game can pay again. You can still play it for fun.`, status: 409 };
    // The newest running round stays, because its end may still be on the way when the next one starts.
    sql.exec("DELETE FROM rounds WHERE amount = 0 AND (at < ?1 OR (payout IS NULL AND job = ?2 AND visitor = ?3 AND address = ?4 AND id NOT IN (SELECT id FROM rounds WHERE payout IS NULL AND job = ?2 AND visitor = ?3 AND address = ?4 ORDER BY at DESC LIMIT 1)))", now - ROUND_LASTS, job, visitor, address);
    const round = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    sql.exec("INSERT INTO rounds (id, job, visitor, address, at, coin, task) VALUES (?, ?, ?, ?, ?, ?, ?)", round, job, visitor, address, now, rule.coin, rule.task);
    return { round, due: this.due(address), week: this.week(job, address) };
  }
  /** Ends a round and pays what waits for this player. The same round again gets the same answer, so a lost answer costs nothing. */
  async closeRound(visitor: string, round: string, coins: number, tasks: number): Promise<Earned | Refusal> {
    const sql = this.ctx.storage.sql, now = Date.now();
    const r = sql.exec<{ job: string; visitor: string; address: string; at: number; coin: number; task: number; amount: number; payout: string | null; over: number | null }>("SELECT * FROM rounds WHERE id = ?", round).toArray()[0];
    if (!r) return { problem: "This round is too old, so it does not count any more. Play another one.", status: 404 };
    let limit: Earned["limit"] = null;
    if (r.payout === null) {
      const full = worth(r, coins, tasks, (now - r.at) / 1000), left = this.budget(r.job) - this.given(r.job), today = DAY_MOST - this.today(r.job, r.visitor, r.address);
      r.amount = Math.max(0, Math.min(full, left, today)); r.payout = "";
      if (full > r.amount || Math.min(left, today) === r.amount) limit = left <= today ? "game" : "day";
      r.over = now; this.paid = null;
      sql.exec("UPDATE rounds SET amount = ?, payout = '', over = ? WHERE id = ?", r.amount, now, round);
      sql.exec("INSERT INTO given VALUES (?, ?) ON CONFLICT(job) DO UPDATE SET tokens = tokens + excluded.tokens", r.job, r.amount);
      log("round", { job: r.job, coins, tasks, seconds: Math.round((now - r.at) / 1000), earned: r.amount });
    }
    // The same round again gets the same answer: it took the crown when the last change of a head has its time.
    const { news } = this.reign().kings, race = { week: this.week(r.job, r.address), crown: news?.game === r.job && news.at === r.over && news.who === shortAddress(r.address) };
    if (r.payout && r.payout !== round) { // an earlier or later payment took these tokens along
      const by = sql.exec<{ hash: string | null; answer: string | null }>("SELECT hash, answer FROM asked WHERE id = ?", r.payout).toArray()[0];
      return { ...race, earned: r.amount, due: this.due(r.address), limit, sent: by?.hash ? { hash: by.hash, sure: !!by.answer, paid: null } : null };
    }
    const out = r.payout === round || this.due(r.address) >= LEAST_SENT ? await this.payPlayer(visitor, r.address, round) : null;
    if (out && "problem" in out) log("prize_waits", { address: r.address, problem: out.problem });
    return { ...race, earned: r.amount, due: this.due(r.address), limit, sent: out && !("problem" in out) ? { hash: out.hash, sure: out.sure, paid: "paid" in out ? Number(out.paid) : null } : null };
  }
  /** Sends a player the tokens that wait. When it cannot, they wait on, and tick() tries again. */
  private payPlayer(visitor: string, address: string, id: string) {
    return this.pay(visitor, id, ["prize"], (key, _, sent, meter) => {
      const sql = this.ctx.storage.sql;
      let tokens = 0; // counted and marked in one go, so no token is in two payments
      for (const r of sql.exec<{ id: string; amount: number }>("SELECT id, amount FROM rounds WHERE payout = '' AND address = ? AND amount > 0 ORDER BY at LIMIT 500", address).toArray()) {
        if (tokens + r.amount > SENT_MOST) break;
        tokens += r.amount;
        sql.exec("UPDATE rounds SET payout = ? WHERE id = ?", id, r.id);
      }
      if (tokens < LEAST_SENT) throw new OrderError("These tokens are on their way already.");
      return sendPrize(key, address, tokens, sent, meter);
    });
  }
  /** Finds out how open payments ended, and sends what still waits, also when the player has left. */
  private async payLate(key: string) {
    const sql = this.ctx.storage.sql, now = Date.now();
    for (const was of sql.exec<{ id: string; hash: string | null; nonce: number; raw: string | null }>("SELECT id, hash, nonce, raw FROM asked WHERE answer IS NULL AND at < ? AND id IN (SELECT payout FROM rounds)", now - 180_000).toArray())
      if (!this.running.has(was.id)) await this.ended(key, was).catch((e) => log("prize_unclear", { id: was.id, error: String(e).slice(0, 300) }));
    for (const { address } of sql.exec<{ address: string }>("SELECT address FROM rounds WHERE payout = '' GROUP BY address HAVING SUM(amount) >= ? ORDER BY MIN(at) LIMIT 5", LEAST_SENT).toArray()) {
      const out = await this.payPlayer(`late ${address}`, address, crypto.randomUUID().replaceAll("-", ""));
      if ("problem" in out) { log("prize_waits", { address, problem: out.problem }); if (out.status !== 422) break; } // the pot or Ethereum, so the others wait too
    }
  }
  /** Swaps once for a visitor without a wallet. What it brings stays in the pot. When the pot is out of one coin, it swaps the other way,
   *  so the coins go round and the button works until both are used up. */
  async swapForFree(visitor: string, id: string, back: boolean, game: string) {
    const pool = this.numberOf(game); // the game's own pool, so 0.75% of it goes to the players of that game
    if (!pool?.open) return { problem: "The pool of this game opens in a few minutes. Please try again then.", status: 409 };
    const done = await this.pay(visitor, id, back ? ["sell", "buy"] : ["buy", "sell"], (key, what, sent, meter) => freeSwap(key, what === "sell", sent, meter, pool.n));
    if ("back" in done && done.sure) this.noteGame(done.hash, pool.n, nameOf(visitor), !done.back, Date.now());
    return done;
  }

  // ── ping-pong on the pink sign (../shared/rally.ts) ──
  /** What the pot has of the two coins, together with the donations that still wait. */
  private sides(): [usd: bigint, token: bigint, per: string | null] {
    const { pool, token } = this.snapshot() ?? {};
    return [BigInt(pool?.imdusd ?? 0) + BigInt(pool?.pot?.imdusd ?? 0), BigInt(token?.held ?? 0) + BigInt(pool?.pot?.token ?? 0), token?.per ?? null];
  }
  private rally(): RallyView {
    const now = Date.now(), was = this.ctx.storage.kv.get<Rally>(RALLY) ?? FRESH, r = rallyClock(was, fuller(...this.sides()), now);
    return r === was ? { ...r, now, toys: this.toys(), fidgets: this.turns() } : this.serve(r);
  }
  /** Keeps the rally, tells every page that watches, and plans when to look again. */
  private serve(r: Rally): RallyView {
    const view = { ...r, now: Date.now(), toys: this.toys(), fidgets: this.turns() };
    this.ctx.storage.kv.put(RALLY, r); this.tell(RALLY, view);
    this.ctx.waitUntil(this.wake(wakeAt(r)));
    return view;
  }
  /** One free hit. The donations swap the coin on the ball's side, and what comes back stays in the pot. The ball lands when Ethereum confirms it. */
  async hitForFree(visitor: string, id: string) {
    const sql = this.ctx.storage.sql, kv = this.ctx.storage.kv, r = this.rally();
    // A browser that lost our answer sends the same press again. It gets the first answer, and it is no second hit.
    const again = sql.exec("SELECT 1 FROM asked WHERE id = ?", id).toArray().length > 0;
    if (r.ball && !again) return { problem: `${r.ball.who} was faster. wait until the ball lands.`, status: 409 };
    if (!again) { kv.put("hit", id); this.serve(hit(r, { from: r.side, at: Date.now(), who: nameOf(visitor) })); }
    const mine = () => kv.get<string>("hit") === id;
    const done = await this.pay(visitor, id, r.side === "left" ? ["buy", "sell"] : ["sell", "buy"], (key, what, sent, meter) => {
      const from = what === "buy" ? "left" : "right", now = kv.get<Rally>(RALLY), [usd, token, per] = this.sides(), pot = this.snapshot()?.pool?.pot;
      if (mine() && now?.ball && now.ball.from !== from) this.serve(hit(now, { ...now.ball, from })); // the pot is out of the ball's coin, so pepe takes it to the other side
      const twice = isHeavy(from, usd, token, per) && BigInt((from === "left" ? pot?.imdusd : pot?.token) ?? 0) * 10n > 21n * 10n ** 18n * (from === "left" ? 1n : BigInt(per ?? 0));
      return freeSwap(key, what === "sell", sent, meter, null, (twice ? 2n : 1n) * 10n ** 18n);
    });
    // While a transaction may still go through, its note is open, and settle() finds its end.
    const open = sql.exec("SELECT 1 FROM asked WHERE id = ? AND answer IS NULL AND hash IS NOT NULL", id).toArray().length > 0;
    if (mine() && !open && !(again && "problem" in done)) this.finish("problem" in done ? "back" : "land");
    return done;
  }
  // ── the door and the toys of the front page (../shared/toys.ts) ──
  private toys(): Toys { return seen(this.ctx.storage.kv.get<Toys>("toys") ?? STILL, Date.now()); }
  private showToys(t: Toys) { this.ctx.storage.kv.put("toys", t); this.tell(RALLY, this.rally()); }
  private turns(): Turns { return seenAll(this.ctx.storage.kv.get<Turns>("turns") ?? {}, Date.now()); }
  private showTurns(t: Turns) { this.ctx.storage.kv.put("turns", t); this.tell(RALLY, this.rally()); }
  // ── the fidgets that visitors ordered (../shared/fidget.ts) ──
  /** The newest ones, which stand in the park. */
  standing(): Standing[] { return this.ctx.storage.sql.exec<{ job: string; at: number; text: string }>("SELECT job, at, text FROM fidgets WHERE text != '' ORDER BY at DESC LIMIT 40").toArray().filter((r) => !HIDDEN.includes(r.job)).slice(0, IN_PARK).map((r) => ({ job: r.job, added: new Date(r.at).toISOString().slice(0, 10), fidget: JSON.parse(r.text) as Fidget })); }
  /** "in" the park, "refused" when its description breaks the rules, or null while nobody has looked at it. */
  standsAs(job: string): "in" | "refused" | null { const r = this.ctx.storage.sql.exec<{ text: string }>("SELECT text FROM fidgets WHERE job = ?", job).toArray()[0]; return r ? (r.text && !HIDDEN.includes(job) ? "in" : "refused") : null; }
  /** One free turn. It swaps the coin of which the pot has more, so the two sides stay even. */
  async toyForFree(visitor: string, id: string, toy: string) { // a toy of ours, or the order of a fidget
    const again = this.ctx.storage.sql.exec("SELECT 1 FROM asked WHERE id = ?", id).toArray().length > 0, who = nameOf(visitor), ours = isToy(toy), busy = ours ? this.toys()[toy].on : this.turns()[toy]?.on; // the same press again gets the first answer, and it is no second turn
    if (busy && !again) return { problem: `${busy.who} was faster. wait until ethereum confirms.`, status: 409 };
    if (!again) { if (ours) this.showToys(turned(this.toys(), toy, who, Date.now())); else this.showTurns(pressed(this.turns(), toy, who, Date.now())); }
    const done = await this.pay(visitor, id, fuller(...this.sides()) === "right" ? ["sell", "buy"] : ["buy", "sell"], (key, what, sent, meter) => freeSwap(key, what === "sell", sent, meter));
    const sure = !("problem" in done) && done.sure; if (!again) { if (ours) this.showToys(rested(this.toys(), toy, who, Date.now(), sure)); else this.showTurns(released(this.turns(), toy, who, Date.now(), sure)); }
    return done;
  }
  private finish(how: "land" | "back") {
    const kv = this.ctx.storage.kv, r = kv.get<Rally>(RALLY) ?? FRESH;
    kv.delete("hit");
    const { n, side } = this.serve((how === "land" ? land : back)(r, Date.now()));
    log("rally", { how, n, side, seconds: r.ball ? Math.round((Date.now() - r.ball.at) / 1000) : null });
  }
  /** Finds the end of a hit that nobody waits for, for example after a deploy, and lets pepe drop a ball that nobody hit back. */
  private async settle() {
    const kv = this.ctx.storage.kv, r = this.rally(), id = kv.get<string>("hit"), key = this.env.FREE_KEY;
    if (!r.ball || Date.now() - r.ball.at < LOST_MS - 1000) return this.wake(wakeAt(r));
    if (id && key && !this.running.has(id)) {
      const was = this.ctx.storage.sql.exec<{ id: string; hash: string | null; nonce: number; raw: string | null; answer: string | null }>("SELECT id, hash, nonce, raw, answer FROM asked WHERE id = ?", id).toArray()[0];
      const end = !was ? "failed" : was.answer ? "done" : await this.ended(key, was);
      if (kv.get<string>("hit") === id && end !== "open") return void this.finish(end === "failed" ? "back" : "land");
    } else if (!id || !key) return void this.finish("back");
    await this.wake(Date.now() + 30_000);
  }
  /** A swap with own coins hits the ball too, when it comes from the ball's side. It is a golden ball, and it lands at once, because Ethereum has confirmed it. */
  private smash({ at, who, from }: { at: number; who: string; from: Side | null }) {
    const r = this.rally(), now = Date.now();
    if (!from || r.ball || r.side !== from || now - at > 10 * 60_000 || who.toLowerCase() === this.env.FREE_WALLET.toLowerCase()) return;
    const ball: Ball = { from, at: now, who: shortAddress(who), real: true };
    this.serve(land(hit(r, ball), now));
  }
  /** Hangs one wish for a visitor without a wallet. */
  addForFree(visitor: string, id: string, kind: "wish" | "change", text: string) { return this.pay(visitor, id, [kind], (key, _, sent, meter) => freeAdd(key, kind, text, sent, meter)); }
  /** Why the donations cannot pay for an order right now, or null when they can. */
  async cannotPay(ticket: string, visitor: string): Promise<Refusal | null> {
    const no = await this.choose(["order"], `order ${ticket}`, visitor);
    if ("problem" in no) return no;
    if (BigInt(this.snapshot()?.pool?.allowed ?? 0) >= this.unpaid() + ORDERS_LOW) return null;
    try { await this.inLine(() => grantOrders(this.env.FREE_KEY!)); return null; } catch (e) {
      log("grant_failed", { error: String(e instanceof OrderError ? e.detail ?? e.problem : e).slice(0, 500) });
      return { problem: "Ethereum does not answer right now. Please try again in a minute.", status: 503 };
    }
  }
  /** Sends one thing that nobody waits for. While the end of the last one in this slot is not known, nothing new leaves, and the answer is null.
   *  `known` says if the end is known when `work` returns. */
  private alone<T>(slot: string, key: string, work: (sent: Sent) => Promise<T>, known: (out: T) => boolean): Promise<T | null> {
    const kv = this.ctx.storage.kv;
    return this.inLine(async () => {
      const was = kv.get<Pending>(slot), end = was && (await outcome(key, { ...was, raw: was.raw ?? null }));
      if (end === "open") return null;
      if (end) { kv.delete(slot); log(`${slot}_${end}`, { hash: was!.hash }); if (end === "done" && slot === "moves") this.ctx.waitUntil(this.countSwap(was!.hash)); }
      const out = await work((tx) => kv.put(slot, tx)).catch((e) => { kv.delete(slot); throw e; }); // nothing was sent
      if (known(out)) kv.delete(slot);
      return out;
    });
  }
  /** Runs every ten minutes, also when nobody is here: follows the orders, collects the 1% of the trades, opens the pools of new games, and sends
   *  earned tokens that wait. */
  async tick() {
    await this.refresh();
    const key = this.env.FREE_KEY, kv = this.ctx.storage.kv;
    if (!key) return;
    try {
      const got = await this.alone("claim", key, (sent) => claimFees(key, this.snapshot()?.token?.per ?? null, sent), (g) => g?.status !== "sent");
      if (got) log(`fees_${got.status}`, got);
    } catch (e) { log("claim_failed", { error: String(e).slice(0, 500) }); }
    for (const { job, rule } of this.plays()) { this.clock(job, rule, Date.now()); await this.owe(job, rule); }
    await this.openPools(key).catch((e) => log("pool_failed", { error: String(e instanceof OrderError ? e.detail ?? e.problem : e).slice(0, 500) }));
    await this.payLate(key).catch((e) => log("prizes_failed", { error: String(e).slice(0, 500) }));
  }

  private total: number | null = null; // counted once while this object is awake, because every ping asks for it
  private clicks(): State["clicks"] { return { total: (this.total ??= this.ctx.storage.sql.exec<{ n: number }>("SELECT COUNT(*) n FROM swaps").one().n) }; }
  private noteSwap(hash: string, day: number): boolean {
    const added = this.ctx.storage.sql.exec("INSERT INTO swaps VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING hash", hash.toLowerCase(), day).toArray().length;
    if (this.total !== null) this.total += added;
    return added > 0;
  }
  /** Counts a transaction once, and only when Ethereum says that it is a swap in our pool that went through. */
  async countSwap(hash: string, visitor = ""): Promise<State["clicks"]> {
    const swap = await swapOf(hash).catch((e) => { log("count_failed", { hash, error: String(e).slice(0, 300) }); return null; });
    if (swap && this.noteSwap(hash, dayOf(swap.at)) && !swap.game) this.smash(swap);
    const n = swap?.game && this.numbers().find((x) => idOf(gamePool(x)!).toLowerCase() === swap.game!.pool);
    if (n && !this.ctx.storage.sql.exec("SELECT 1 FROM swappers WHERE hash = ?", hash.toLowerCase()).toArray().length) {
      const free = swap!.who.toLowerCase() === this.env.FREE_WALLET.toLowerCase(), who = free ? FREE_PLAYERS : shortAddress(swap!.who), { buy } = swap!.game!;
      this.noteGame(hash, n, who, buy, swap!.at);
      const game = this.plays().find((g) => this.numberOf(g.job)?.n === n); // a swap with own coins is one move in a hook game
      if (game && !free) await this.step(game.job, game.rule, { visitor: visitor || swap!.who, who, address: null, real: true }, buy ? "left" : "right");
    }
    return this.clicks();
  }

  // ── orders ──
  /** Notes a quote that a visitor may pay from their own wallet. */
  offer(id: string, token: string) {
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM offers WHERE at < ?", Date.now() - 3_600_000);
    sql.exec("INSERT INTO offers VALUES (?, ?, ?) ON CONFLICT DO NOTHING", id, token, Date.now());
  }
  /** Turns the visitor's quote into a sent order. False for any other order: one from elsewhere, a free one, or one that was sent already. */
  send(id: string, token: string): boolean {
    if (!this.ctx.storage.sql.exec("DELETE FROM offers WHERE id = ? AND token = ? RETURNING id", id, token).toArray().length) return false;
    this.track(id, token, false);
    return true;
  }

  /** The free order that this browser already sent, when the answer got lost on the way. */
  recall(ticket: string): { id: string; token: string } | null {
    const t = this.ctx.storage.sql.exec<{ job: string; token: string }>("SELECT job, token FROM tickets WHERE id = ?", ticket).toArray()[0];
    return t?.job ? { id: t.job, token: t.token } : null;
  }
  /** Takes a ticket for one order. The same ticket again gets the order that was sent, or "busy" while the first request still runs. */
  claim(ticket: string): { id: string; token: string } | "busy" | "yours" {
    const sql = this.ctx.storage.sql, now = Date.now(), sent = this.recall(ticket);
    if (sent) return sent;
    sql.exec("DELETE FROM tickets WHERE at < ? OR (job = '' AND at < ?)", now - 3 * 86_400_000, now - 300_000); // a request that died gives its ticket back
    return sql.exec("INSERT INTO tickets VALUES (?, '', '', ?) ON CONFLICT DO NOTHING RETURNING id", ticket, now).toArray().length ? "yours" : "busy";
  }
  remember(ticket: string, id: string, token: string): boolean {
    return this.ctx.storage.sql.exec("UPDATE tickets SET job = ?, token = ? WHERE id = ? AND job = '' RETURNING id", id, token, ticket).toArray().length > 0;
  }
  drop(ticket: string) { if (this.ctx.storage.sql.exec("DELETE FROM tickets WHERE id = ? AND job = '' RETURNING id", ticket).toArray().length) this.unspend(`order ${ticket}`); }
  /** Notes the IMD job of an order that was sent from here. */
  admit(id: string, token: string, job: string) { this.ctx.storage.sql.exec("UPDATE orders SET job = ? WHERE id = ? AND token = ? AND job IS NULL", job, id, token); }
  /** Only orders that were sent from this site have a page here. Anybody can write our words into an order of their own. */
  knows(job: string): boolean {
    return EARLY.includes(job) || this.ctx.storage.sql.exec("SELECT 1 FROM orders WHERE job = ? UNION SELECT 1 FROM made WHERE job = ?", job, job).toArray().length > 0;
  }

  track(id: string, token: string, free: boolean) {
    this.ctx.storage.sql.exec("INSERT INTO orders (id, token, at, slot) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING", id, token, Date.now(), free ? 1 : null);
    log("order_sent", { order: id, free });
  }
  untrack(id: string, token: string) {
    this.ctx.storage.sql.exec("DELETE FROM orders WHERE id = ? AND token = ? AND job IS NULL", id, token);
    for (const t of this.ctx.storage.sql.exec<{ id: string }>("DELETE FROM tickets WHERE job = ? RETURNING id", id).toArray()) this.unspend(`order ${t.id}`);
  }

  /** Follows every order that was sent to IMD: an order that was not paid is forgotten, and a finished game joins the arcade. */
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
        if (j.hook || j.play) this.number(o.job);
        if (j.playable && j.kind === "fidget") {
          const { fidget, problems } = await madeFidget(o.job);
          sql.exec("INSERT INTO fidgets VALUES (?, ?, ?) ON CONFLICT DO NOTHING", o.job, now, fidget ? JSON.stringify(fidget) : "");
          log(fidget ? "fidget_added" : "fidget_refused", { job: o.job, name: fidget?.name ?? null, problems: problems.slice(0, 5) });
        } else if (j.playable && (j.kind === "game" || j.kind === "remix")) {
          const game = await madeGame(o.job, j.kind);
          sql.exec("INSERT INTO made VALUES (?, ?, ?) ON CONFLICT DO NOTHING", o.job, now, JSON.stringify(game));
          log("game_added", { job: o.job, name: game.name });
        }
        const built = j.kind === "level" && j.state === "completed" && (!j.of || (await this.addLevel(o.job, now)));
        if (j.playable || built || ["blocked", "cancelled"].includes(j.state)) sql.exec("UPDATE orders SET done = 1 WHERE id = ?", o.id);
      }),
    ].map((p) => p.catch((e) => log("follow_failed", { error: String(e) }))));
  }

  /** Counts one action of a visitor, and says if it is still within its limit. */
  may(what: keyof typeof LIMITS, visitor: string): boolean {
    const now = Date.now(), sql = this.ctx.storage.sql, key = `${what} ${visitor}`;
    sql.exec("DELETE FROM quotes WHERE at < ?", now - HOUR);
    if (sql.exec<{ n: number }>("SELECT COUNT(*) n FROM quotes WHERE visitor = ? AND at >= ?", key, now - LIMITS[what][1]).one().n >= LIMITS[what][0]) return false;
    sql.exec("INSERT INTO quotes VALUES (?, ?)", key, now);
    return true;
  }

  async state(): Promise<State> {
    if (!this.snapshot()) await this.refresh();
    return this.view();
  }

  private snapshot = () => this.ctx.storage.kv.get<Snapshot>("snapshot");

  private view(): State {
    const now = Date.now(), snap = this.snapshot(), made = this.madeGames();
    if (now - Math.max(snap?.asOf ?? 0, this.triedAt) > REFRESH_MS) this.ctx.waitUntil(this.refresh());
    const playing = zero(), plays = zero(), here = new Set<string>();
    for (const t of this.ctx.storage.sql.exec<{ visitor: string; game: string | null }>("SELECT visitor, game FROM tabs WHERE at >= ?", now - HERE_MS)) {
      here.add(t.visitor);
      if (t.game) playing[t.game] = (playing[t.game] ?? 0) + 1;
    }
    for (const r of this.ctx.storage.sql.exec<{ game: string; n: number }>("SELECT game, n FROM plays")) plays[r.game] = r.n;
    return { stats: snap?.stats ?? null, here: here.size, playing, plays, derby: snap?.derby ?? null, season: snap?.season ?? null, built: snap?.built ?? [], made,
      tokensPerImdusd: snap?.token?.per ?? null, pots: this.pots(made),
      pool: snap?.pool?.eth ? { total: imd(BigInt(snap.pool.ready) + BigInt(snap.pool.donated) + BigInt(snap.gifts ?? "0")), imdusd: imd(BigInt(snap.pool.imdusd) + BigInt(snap.pool.pot?.imdusd ?? 0)), eth: imd(BigInt(snap.pool.eth) + BigInt(snap.pool.pot?.eth ?? 0)), token: snap.token?.held ? imd(BigInt(snap.token.held) + BigInt(snap.pool.pot?.token ?? 0)) : null } : null, ordersRunning: snap?.ordersRunning ?? 0, kings: { top: this.reign().kings.top, news: this.reign().kings.news }, rally: this.rally(), clicks: this.clicks(), asOf: snap?.asOf ?? 0 };
  }

  /** Counted at each refresh and not at each ping, because it reads whole tables. */
  private stats(now: number): Stats {
    const sql = this.ctx.storage.sql, n = (query: string) => sql.exec<{ n: number }>(query).one().n;
    return {
      ...playTime(sql, now), orders: EARLY.length + n("SELECT COUNT(*) n FROM orders WHERE job IS NOT NULL"), free: EARLY_FREE + n("SELECT COUNT(*) n FROM orders WHERE job IS NOT NULL AND slot IS NOT NULL"),
      earned: n("SELECT COALESCE(SUM(tokens), 0) n FROM given"), rounds: n("SELECT COUNT(*) n FROM rounds WHERE amount > 0"), earners: n("SELECT COUNT(DISTINCT address) n FROM rounds WHERE amount > 0"),
    };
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
    const [derby, season, pool, gifts, token, booked, levels, parks, orders] = await Promise.all([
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
      keep("hook", () => readBooked(this.numbers()), old?.booked ?? {}),
      keep("levels", readLevels, (old?.built ?? []).filter((b) => b.kind === "level")),
      keep("ballparks", () => readBallparks((old?.built ?? []).filter((b) => b.kind === "ballpark")), (old?.built ?? []).filter((b) => b.kind === "ballpark")),
      keep("orders", ordersRunning, old?.ordersRunning ?? 0),
      this.followOrders(now),
      this.lookForLevels(),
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
    kv.put<Snapshot>("snapshot", { derby, season, pool, gifts, token, booked, built, ordersRunning: orders, stats: this.stats(now), asOf: Date.now() });
    log("refreshed", { built: built.length, orders, derby: derby !== null, season: season !== null, pool: pool !== null, ms: Date.now() - now });
  }
}

const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);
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
    return answer(await arcade.ping(await visitorOf(request), body.tab, typeof body.game === "string" && /^[a-z0-9-]{1,40}$/.test(body.game) ? body.game : null, body.active !== false, await playerOf(body.player), body.bye === true, Number.isInteger(body.ended) ? Math.max(0, body.ended as number) : 0));
  }
  if (path === "/api/board" && request.method === "POST") {
    const body = await read(request, 1000), player = await playerOf(body?.player);
    if (body?.name === undefined || !player) return answer(await arcade.board(player));
    const name = goodName(body.name);
    if (!name) return answer({ problem: "Use 2 to 20 letters, numbers or spaces, and keep it friendly." }, 422);
    return (await arcade.may("name", await visitorOf(request))) ? answer(await arcade.rename(player, name)) : answer({ problem: "That is a lot of new names. Please try again later." }, 429);
  }
  if (path === "/api/name" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "Usernames work only on this site." }, 403);
    const body = await read(request, 1000), address = playerAddress(body?.address), player = await playerOf(body?.player), visitor = await visitorOf(request);
    if (!body || !address || !player) return answer({ problem: "This is not an Ethereum address that can receive tokens. Copy it from your wallet again." }, 422);
    if (!(await arcade.may(body.name === undefined ? "look" : "name", visitor))) return answer({ problem: "That is a lot of names. Please try again later." }, 429);
    if (body.name === undefined) return answer(await arcade.walletNamed(address, player));
    const name = body.name === "" ? "" : walletName(body.name);
    if (name === null) return answer({ problem: "A username has 2 to 20 letters, numbers or spaces, and it is friendly." }, 422);
    const signed = body.signature !== undefined;
    if (signed && !(await signedBy(address, name, body.at, body.signature, Date.now()))) return answer({ problem: "This signature is not from that wallet, or it is too old. Please try again." }, 422);
    const done = await arcade.nameWallet(address, name, player, signed);
    if (done === "taken") return answer({ problem: "Somebody has this username already. Choose another one." }, 409);
    if (done === "sign") return answer({ problem: "This wallet has played here before, so its owner must sign for the username.", sign: true }, 401);
    return answer(done);
  }
  if (path === "/api/click" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ error: "same_origin_only" }, 403);
    const hash = (await read(request, 200))?.hash;
    if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) return answer({ error: "bad_request" }, 400);
    return (await arcade.may("swap", await visitorOf(request))) ? answer(await arcade.countSwap(hash, await visitorOf(request))) : answer({ error: "slow_down" }, 429);
  }
  if (path === "/api/swap/free" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "free swaps work only on this site." }, 403);
    const body = await read(request, 200), visitor = await visitorOf(request);
    if (!isId(body?.id)) return answer({ problem: "this page is old. please refresh it and try again." }, 400);
    const { id, game, back, toy } = body as { id: string; game?: unknown; back?: unknown; toy?: unknown };
    if (toy !== undefined && !isToy(toy) && !(typeof toy === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(toy) && (await arcade.standsAs(toy)) === "in")) return answer({ problem: "this page is old. please refresh it and try again." }, 400);
    if (game && !(typeof game === "string" && /^[a-z0-9-]{1,40}$/.test(game))) return answer({ problem: "This game has no pool." }, 400);
    const done = toy ? await arcade.toyForFree(visitor, id, toy as string) : game ? await arcade.swapForFree(visitor, id, back === true, game as string) : await arcade.hitForFree(visitor, id); // without a game or a toy, it is a hit of the ball
    return "problem" in done ? answer({ problem: done.problem, coin: done.coin }, done.status) : answer(done);
  }
  if (path === "/api/fidgets") return answer({ fidgets: await arcade.standing() });
  const watch = /^\/api\/live\/([0-9a-f-]{36}|rally)$/.exec(path);
  if (watch && request.headers.get("upgrade") === "websocket") {
    if (request.headers.get("origin") !== new URL(request.url).origin) return answer({ error: "same_origin_only" }, 403);
    return (await arcade.may("watch", await visitorOf(request))) ? arcade.fetch(request) : answer({ error: "slow_down" }, 429);
  }
  if (path === "/api/move" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "Moves count only on this site." }, 403);
    const body = await read(request, 300);
    if (typeof body?.game !== "string" || (body.side !== "left" && body.side !== "right")) return answer({ problem: "This is not a move." }, 400);
    if (body.address && !playerAddress(body.address)) return answer({ problem: "This is not an Ethereum address that can receive tokens. Copy it from your wallet again." }, 422);
    const done = await arcade.move(await visitorOf(request), await playerOf(body.player), body.game, body.side, playerAddress(body.address));
    return answer(done, "problem" in done ? done.status : 200);
  }
  if (path === "/api/add/free" && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "This works only on this site." }, 403);
    const body = await read(request, 2000), kind = (["wish", "change"] as const).find((k) => k === body?.kind), visitor = await visitorOf(request);
    if (!kind) return answer({ problem: "Choose what to add first." }, 400);
    if (!isId(body?.id)) return answer({ problem: "This page is old. Please refresh it and try again." }, 400);
    const text = addText(kind, body?.text);
    if (!text) return answer({ problem: "Type 3 to 140 friendly characters, without links." }, 422);
    const done = await arcade.addForFree(visitor, body.id, kind, text);
    return "problem" in done ? answer({ problem: done.problem, coin: done.coin }, done.status) : answer(done);
  }
  if (path.startsWith("/api/earn/") && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "Rounds count only on this site." }, 403);
    const body = await read(request, 500), visitor = await visitorOf(request);
    if (!body || !(await arcade.may("round", visitor))) return answer({ problem: body ? "That is a lot of rounds. Please wait a minute." : "This round is not complete." }, body ? 429 : 400);
    if (path === "/api/earn/end") {
      if (!isId(body.round) || typeof body.coins !== "number" || typeof body.tasks !== "number") return answer({ problem: "This round is not complete." }, 400);
      const done = await arcade.closeRound(visitor, body.round, body.coins, body.tasks);
      return answer(done, "problem" in done ? done.status : 200);
    }
    if (path === "/api/earn/start") {
      const address = playerAddress(body.address), id = typeof body.job === "string" ? body.job : "";
      if (!address) return answer({ problem: "This is not an Ethereum address that can receive tokens. Copy it from your wallet again: 0x and 40 characters." }, 422);
      if (HIDDEN.includes(id) || !(Object.hasOwn(OWN_RULES, id) || (await arcade.knows(id)))) return answer({ problem: "This game was not made here." }, 404);
      const rule = (await arcade.ruleOf(id)) ?? (await jobView(id).then((j) => (j.playable ? j.earn : null))); // a game that finished a minute ago is not in the list yet
      if (!rule) return answer({ problem: "This game does not pay tokens." }, 404);
      const open = await arcade.openRound(visitor, id, address, rule);
      return answer(open, "problem" in open ? open.status : 200);
    }
  }
  const job = /^\/api\/job\/([^/]+)$/.exec(path);
  if (job && request.method === "GET") {
    if (!(await arcade.knows(job[1]!))) return answer({ problem: "This order was not made here." }, 404);
    const view = await jobView(job[1]!);
    if (view.kind === "fidget" && view.playable) return answer({ ...view, stands: (await arcade.standsAs(job[1]!)) ?? "waiting" });
    return answer(view.of && view.state === "completed" ? { ...view, level: await arcade.levelState(job[1]!) } : view);
  }
  const known = /^\/api\/known\/([^/]+)$/.exec(path); // asked by the host of visitor games (../../play/made.js)
  if (known && request.method === "GET") return answer({ known: await arcade.knows(known[1]!) });
  const levels = /^\/api\/levels\/([0-9a-f-]{36})$/.exec(path); // asked by the same host
  if (levels && request.method === "GET") return answer(await arcade.levelsOf(levels[1]!));
  if (path.startsWith("/api/order") && request.method === "POST") {
    if (!["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return answer({ problem: "Orders work only on this site." }, 403);
    const body = await read(request, 12_000);
    if (!body) return answer({ problem: "This order is too long or not complete." }, 400);
    if (path === "/api/order" || path === "/api/order/free") {
      const visitor = await visitorOf(request);
      if (!(await arcade.may("quote", visitor))) return answer({ problem: "IMD takes only a few orders a minute. Please try again in a minute." }, 429);
      const game = body.kind === "level" && typeof body.of === "string" ? await arcade.mayGrow(body.of) : null;
      if (game && "problem" in game) return answer(game, 422);
      body.game = game; // what the visitor sent under this name is gone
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
        return answer({ problem: e.problem, ...(e.status === 402 ? { coin: e.detail } : {}) }, e.status);
      }
      log("request_failed", { path: url.pathname, error: String(e) });
      return answer({ error: "server_error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
