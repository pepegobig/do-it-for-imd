// The table of the games that are only a v4 hook (../shared/hookplay.ts): who moved, how the round stands, who won, and which swaps the
// donations still owe. index.ts owns the storage, tells the players, pays them and makes the swaps.
import { fresh, LEAST_MOVES, type Live, move, type PlayRule, type Round, roundFor, run, type Side, type Won } from "../shared/hookplay.ts";

type Sql = { exec<T extends Record<string, string | number | null>>(query: string, ...args: (string | number | null)[]): { toArray(): T[] } };
interface Store { sql: Sql; kv: { get<T>(key: string): T | undefined; put<T>(key: string, value: T): void } }
/** pull: free moves since the last swap that the donations made for this game. */
interface Table { round: Round; feed: Live["feed"]; score: Record<Won, number>; holder: { visitor: string; who: string } | null; pull: { left: number; right: number; at: number } }
export interface Winner { visitor: string; address: string }
/** real: a swap with the player's own coins. It moves the game like any other move, but it never earns. */
export interface Mover { visitor: string; who: string; address: string | null; real: boolean }

const DAY = 86_400_000, WAIT_MS = 1700; // a little less than COOLDOWN_MS, because messages take different times
export const MOVES_A_DAY = 3000; // of one visitor in one game
export const setUpPlay = (sql: Sql) => sql.exec("CREATE TABLE IF NOT EXISTS movers (game TEXT NOT NULL, no INTEGER NOT NULL, visitor TEXT NOT NULL, address TEXT, l INTEGER NOT NULL DEFAULT 0, r INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (game, no, visitor))"); // l and r: free moves

const load = ({ kv }: Store, job: string, rule: PlayRule, now: number): Table =>
  kv.get<Table>(`play:${job}`) ?? { round: fresh(rule, 1, now), feed: [], score: { left: 0, right: 0, all: 0, last: 0, none: 0 }, holder: null, pull: { left: 0, right: 0, at: 0 } };
const liveOf = (t: Table, now: number): Live => ({ round: t.round, feed: t.feed, score: t.score, holder: t.holder?.who ?? null, now });

/** Who gets the prize of a round that has just ended: free players who gave an address and really took part. */
function winnersOf({ sql }: Store, job: string, { round: { no, end, p }, holder }: Table): Winner[] {
  const rows = sql.exec<{ visitor: string; address: string; l: number; r: number }>("SELECT visitor, address, l, r FROM movers WHERE game = ? AND no = ? AND address IS NOT NULL", job, no).toArray(), won = end!.won;
  const fits = (m: (typeof rows)[number]) => won === "all" ? m.l + m.r >= LEAST_MOVES : won === "left" ? m.l >= LEAST_MOVES && m.l > m.r : won === "right" ? m.r >= LEAST_MOVES && m.r > m.l
    : won === "last" && p > 1 && m.visitor === holder?.visitor && m.l + m.r > 0; // alone there is nobody to beat
  return rows.filter(fits).map(({ visitor, address }) => ({ visitor, address }));
}
/** Lets the clock run. A round that ended since the last look is counted once, and its winners come back once. */
export function look(store: Store, job: string, rule: PlayRule, now: number): { live: Live; winners: Winner[]; changed: boolean } {
  const t = load(store, job, rule, now), was = t.round;
  t.round = run(rule, was, now);
  const over = !!t.round.end && !was.end, changed = over || (was.start !== null && t.round.start === null);
  if (over) t.score[t.round.end!.won]++;
  if (changed) store.kv.put(`play:${job}`, t);
  return { live: liveOf(t, now), winners: over ? winnersOf(store, job, t) : [], changed };
}
/** One move. The clock ran until now (look), so an ended round is counted already. */
export function play(store: Store, job: string, rule: PlayRule, who: Mover, side: Side, now: number): { live: Live; no: number; winners: Winner[] } | { problem: string; status: number } {
  const { sql, kv } = store, t = load(store, job, rule, now), round = roundFor(rule, t.round, now);
  if (!round) return { problem: "The next round starts in a moment.", status: 409 };
  const mine = sql.exec<{ at: number | null; n: number | null }>("SELECT MAX(at) at, SUM(l + r) n FROM movers WHERE game = ? AND visitor = ? AND at > ?", job, who.visitor, now - DAY).toArray()[0];
  if (!who.real && now - (mine?.at ?? 0) < WAIT_MS) return { problem: "One move at a time.", status: 429 };
  if (!who.real && (mine?.n ?? 0) >= MOVES_A_DAY) return { problem: "That was a lot of moves for one day, thank you! Come back tomorrow.", status: 429 };
  const first = !sql.exec("SELECT 1 FROM movers WHERE game = ? AND no = ? AND visitor = ?", job, round.no, who.visitor).toArray().length;
  if (first && round.p === 0) sql.exec("DELETE FROM movers WHERE game = ? AND at < ?", job, now - DAY);
  const [l, r] = who.real ? [0, 0] : side === "left" ? [1, 0] : [0, 1];
  sql.exec("INSERT INTO movers (game, no, visitor, address, l, r, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET address = COALESCE(excluded.address, address), l = l + excluded.l, r = r + excluded.r, at = excluded.at", job, round.no, who.visitor, who.address, l, r, now);
  t.round = move(rule, round, side, now, first);
  t.holder = { visitor: who.visitor, who: who.who };
  t.feed = [{ who: who.who, side, ...(who.real ? { real: true as const } : {}), at: now }, ...t.feed].slice(0, 8);
  if (!who.real) t.pull[side]++;
  if (t.round.end) t.score[t.round.end.won]++;
  kv.put(`play:${job}`, t);
  return { live: liveOf(t, now), no: round.no, winners: t.round.end ? winnersOf(store, job, t) : [] };
}
const GAP_MS = 3 * 60_000; // between two swaps of the donations in one game
/** The one swap that the donations owe for all free moves since the last one: to the side that moved more. Null while there is none, or it is too early. */
export function owed(store: Store, job: string, rule: PlayRule, now: number): { left: number; right: number } | null {
  const { left, right, at } = load(store, job, rule, now).pull;
  return left + right > 0 && now - at >= GAP_MS ? { left, right } : null;
}
/** Notes that the donations tried now. `took`: the moves that their swap stands for. */
export function pulled(store: Store, job: string, rule: PlayRule, now: number, took: { left: number; right: number } | null) {
  const t = load(store, job, rule, now);
  store.kv.put(`play:${job}`, { ...t, pull: { left: t.pull.left - (took?.left ?? 0), right: t.pull.right - (took?.right ?? 0), at: now } });
}
