// The king of a game (the owner, 2026-12-29, an idea from the IMD Telegram): the wallet that earned the most $DOITFORIMD in it in the last seven days. Only
// play to earn games have one, because only they tell us who played and what a round was worth. A crown is for fun: do not attach a prize to it.
import { shortAddress } from "./earn.ts";

export const REIGN_MS = 7 * 86_400_000;
/** These wallets earn like all others, but they never wear a crown. */
export const SITS_OUT = ["0xd4d1…1018"];
export const sitsOut = (address: string) => SITS_OUT.includes(shortAddress(address));

export interface King { who: string; name?: string; tokens: number } // who: a short address. name: its username (names.ts)
/** games: the king of each game, by id. top: who earned the most in all games together. news: the last crown that somebody took. */
export interface Kings { games: Record<string, King>; top: King[]; news: { game: string; who: string; name?: string; at: number } | null }
/** What the page calls a wallet. */
export const called = (k: { who: string; name?: string }) => k.name ?? k.who;
export interface PaidRound { job: string; address: string; amount: number; at: number }

/** Goes through the rounds of the last seven days in their order, so it also knows when a crown changed its head. With the same number, the king stays. */
export function kingsOf(rounds: PaidRound[], now: number, names: ReadonlyMap<string, string> = new Map()): Kings {
  const wallet = (address: string) => { const name = names.get(address.toLowerCase()); return { who: shortAddress(address), ...(name ? { name } : {}) }; };
  const sums = new Map<string, Map<string, number>>(), head = new Map<string, string>(), all = new Map<string, number>();
  let news: Kings["news"] = null;
  for (const { job, address, amount, at } of [...rounds].sort((a, b) => a.at - b.at)) {
    if (amount <= 0 || at <= now - REIGN_MS || sitsOut(address)) continue;
    const game = sums.get(job) ?? new Map<string, number>(), mine = (game.get(address) ?? 0) + amount, king = head.get(job);
    sums.set(job, game.set(address, mine)); all.set(address, (all.get(address) ?? 0) + amount);
    if (king !== address && mine > (king ? game.get(king)! : 0)) { head.set(job, address); news = { game: job, ...wallet(address), at }; }
  }
  return {
    games: Object.fromEntries([...head].map(([job, address]) => [job, { ...wallet(address), tokens: sums.get(job)!.get(address)! }])),
    top: [...all].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([address, tokens]) => ({ ...wallet(address), tokens })), news,
  };
}
/** What this wallet earned in one game in the same time. Null for a wallet that never wears a crown. */
export const earnedIn = (rounds: PaidRound[], job: string, address: string, now: number): number | null =>
  sitsOut(address) ? null : rounds.reduce((sum, r) => sum + (r.job === job && r.address === address && r.at > now - REIGN_MS ? r.amount : 0), 0);

const n = (v: number) => v.toLocaleString("en-US");
/** One line for the bar over a game. mine: what the player has in the last seven days, with the round that runs. Null: the player is not in the race. */
export function race(king: King | undefined, me: string | null, mine: number | null, playing: boolean): string {
  if (king && me && king.who === me) return `You are the king with ${n(Math.max(king.tokens, mine ?? 0))}. Defend it!`;
  if (mine === null || !me) return king ? `King: ${called(king)} with ${n(king.tokens)}` : "The crown is free";
  if (!king) return playing && mine > 0 ? "Finish the round and the crown is yours" : "The crown is free. Take it!";
  const more = king.tokens - mine + 1;
  return more <= 0 ? "Enough for the crown. Finish the round!" : `King: ${n(king.tokens)}. You need ${n(more)} more.`;
}
/** "just now", "12 min ago", "3 h ago", "2 days ago" */
export function ago(at: number, now: number): string {
  const m = Math.max(0, Math.floor((now - at) / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : h < 48 ? `${h} h ago` : `${d} days ago`;
}
