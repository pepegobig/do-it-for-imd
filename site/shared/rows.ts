// How the home page sorts the games (the owner, 2026-12-26): most played, new games, and then all games.
import { FEATURED, type Game, inPark } from "./catalog.ts";

export const ROW = 12; // games in one row
export interface Rows { top: Game[]; fresh: Game[]; all: Game[] }
/** A game may be in both rows, because it can be new and much played. `all` holds every game once: the featured one, then the newest first, and the ones
 *  without a day at the end. */
export function rowsOf(games: Game[], plays: Record<string, number>): Rows {
  const by = <T>(of: (g: Game) => T | undefined, order: (a: T, b: T) => number) =>
    games.flatMap((game) => { const v = of(game); return v ? [{ game, v }] : []; }).sort((a, b) => order(a.v, b.v)).map((x) => x.game);
  const dated = by((g) => g.added, (a, b) => (a < b ? 1 : a > b ? -1 : 0)), top = by((g) => (plays[g.id] ? { n: plays[g.id]!, added: g.added ?? "" } : undefined), (a, b) => b.n - a.n || (a.added < b.added ? 1 : a.added > b.added ? -1 : 0)); // with the same number, the newer game is first
  return { top: top.slice(0, ROW), fresh: dated.slice(0, ROW), all: [...dated, ...games.filter((g) => !g.added)].sort((a, b) => Number(b.id === FEATURED) - Number(a.id === FEATURED)) };
}
/** Stands in the fidget park (../src/world/stand.ts). When more fidget games are finished, the park must grow: ../../README.md, "Next". Until then the older ones hang on the wall. */
export const SPOTS = 6;
export function placesOf(games: Game[]): { park: Game[]; wall: Game[] } {
  const park = games.filter(inPark).sort((a, b) => ((a.added ?? "") < (b.added ?? "") ? 1 : (a.added ?? "") > (b.added ?? "") ? -1 : 0)).slice(0, SPOTS);
  return { park, wall: games.filter((g) => !park.includes(g)) };
}
/** "Today", "Yesterday", "5 days ago", "3 weeks ago". Days start at 00:00 UTC. */
export function age(added: string, now: number): string {
  const days = Math.floor(now / 86_400_000) - Date.parse(`${added}T00:00:00Z`) / 86_400_000;
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 14 ? `${days} days ago` : days < 63 ? `${Math.floor(days / 7)} weeks ago` : `${Math.floor(days / 30)} months ago`;
}
