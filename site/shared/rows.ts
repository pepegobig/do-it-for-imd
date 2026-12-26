// How the home page sorts the games (the owner, 2026-12-25): new games, most played, play to earn, and then the rest.
import type { Game } from "./catalog.ts";

export const ROW = 12; // games in one row
export interface Rows { fresh: Game[]; top: Game[]; earn: Game[]; rest: Game[] }
/** A game may be in two rows, because it can be new and much played. `rest` holds every game that is in no row. */
export function rowsOf(games: Game[], plays: Record<string, number>): Rows {
  const by = <T>(of: (g: Game) => T | undefined, order: (a: T, b: T) => number) =>
    games.flatMap((game) => { const v = of(game); return v ? [{ game, v }] : []; }).sort((a, b) => order(a.v, b.v)).slice(0, ROW).map((x) => x.game);
  const fresh = by((g) => g.added, (a, b) => (a < b ? 1 : a > b ? -1 : 0)), top = by((g) => (plays[g.id] ? { n: plays[g.id]!, added: g.added ?? "" } : undefined), (a, b) => b.n - a.n || (a.added < b.added ? 1 : a.added > b.added ? -1 : 0)); // with the same number, the newer game is first
  const earn = games.filter((g) => g.earn), shown = new Set([...fresh, ...top, ...earn]);
  return { fresh, top, earn, rest: games.filter((g) => !shown.has(g)) };
}
/** "Today", "Yesterday", "5 days ago", "3 weeks ago". Days start at 00:00 UTC. */
export function age(added: string, now: number): string {
  const days = Math.floor(now / 86_400_000) - Date.parse(`${added}T00:00:00Z`) / 86_400_000;
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 14 ? `${days} days ago` : days < 63 ? `${Math.floor(days / 7)} weeks ago` : `${Math.floor(days / 30)} months ago`;
}
