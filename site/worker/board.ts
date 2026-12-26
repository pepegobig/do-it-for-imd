// The weekly leaderboard. A player is a random id that the browser made. Only its hash is stored, with a name.
// A play counts after the game has been open for 40 seconds, and each game counts once in 30 minutes.
import type { Board } from "../shared/types.ts";

const DAY = 86_400_000, MONDAY = 4 * DAY; // 1970-01-05 was a Monday
export const weekOf = (now: number) => Math.floor((now - MONDAY) / (7 * DAY));
export const weekEnd = (now: number) => (weekOf(now) + 1) * 7 * DAY + MONDAY;
const HOW = ["Quick", "Quiet", "Brave", "Sleepy", "Lucky", "Tiny", "Bold", "Sunny", "Sneaky", "Fuzzy", "Mighty", "Cosmic", "Salty", "Dizzy", "Jolly", "Rusty"];
const WHO = ["Otter", "Frog", "Hamster", "Fox", "Badger", "Moose", "Gecko", "Panda", "Heron", "Lynx", "Mole", "Newt", "Raven", "Squid", "Toad", "Yak"];
/** A friendly name for a player who has not chosen one. */
export const defaultName = (id: string) => `${HOW[parseInt(id.slice(0, 2), 16) % HOW.length]} ${WHO[parseInt(id.slice(2, 4), 16) % WHO.length]} ${parseInt(id.slice(4, 8), 16) % 100}`;
export const BAD = /n[i1]gg|f[a4]gg|k[i1]ke|r[a4]pe|h[i1]tler|n[a4]z[i1]|c[u*]nt|f[u*]ck|sh[i1]t|wh[o0]re|sl[u*]t|p[o0]rn|ped[o0]|admin|moderator|official|doitforimd/i;
export const goodName = (v: unknown) => {
  const name = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,19}$/.test(name) && !BAD.test(name.replace(/[ _.-]/g, "")) ? name : null;
};
/** The name of a visitor's game in the list of games. It comes from other people, so it is cut, cleaned and checked. */
export const listName = (v: unknown) => {
  const name = typeof v === "string" ? v.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/[^\p{L}\p{N} .,:!?&'+-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 36).trim() : "";
  return name.length > 1 && !BAD.test(name.replace(/[^A-Za-z0-9]/g, "")) ? name : "A new game";
};

export function setUp(sql: SqlStorage) {
  sql.exec("CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS weekly (week INTEGER, player TEXT, game TEXT, plays INTEGER NOT NULL, seconds INTEGER NOT NULL, PRIMARY KEY (week, player, game))");
  // The time in each game since the start, because old weeks leave the table above. It began on 2026-12-26 with the weeks that were there.
  sql.exec("CREATE TABLE IF NOT EXISTS played (game TEXT PRIMARY KEY, seconds INTEGER NOT NULL)");
  sql.exec("INSERT INTO played SELECT game, SUM(seconds) FROM weekly WHERE week > 0 AND NOT EXISTS (SELECT 1 FROM played) GROUP BY game");
}
/** True when this player is on this week's board already. */
export const isPlayer = (sql: SqlStorage, now: number, player: string) => sql.exec("SELECT 1 FROM weekly WHERE week = ? AND player = ? LIMIT 1", weekOf(now), player).toArray().length > 0;
export function addTime(sql: SqlStorage, now: number, player: string, game: string, seconds: number, play: boolean) {
  sql.exec("INSERT INTO weekly VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET plays = plays + excluded.plays, seconds = seconds + excluded.seconds", weekOf(now), player, game, play ? 1 : 0, Math.round(seconds));
  sql.exec("INSERT INTO played VALUES (?, ?) ON CONFLICT DO UPDATE SET seconds = seconds + excluded.seconds", game, Math.round(seconds));
}
/** Seconds that people played each game, ever. The home page sorts "Most played" by it. */
export const timeOf = (sql: SqlStorage): Record<string, number> => Object.fromEntries([...sql.exec<{ game: string; seconds: number }>("SELECT game, seconds FROM played WHERE seconds > 0")].map((x) => [x.game, x.seconds]));
const MAX_NAMES = 20_000;
/** Stores a player's name. When the table is full, names of players without a play in the last weeks make room. */
export function setName(sql: SqlStorage, player: string, name: string) {
  if (sql.exec<{ n: number }>("SELECT COUNT(*) n FROM players").one().n >= MAX_NAMES) sql.exec("DELETE FROM players WHERE id NOT IN (SELECT player FROM weekly WHERE plays > 0)");
  if (sql.exec<{ n: number }>("SELECT COUNT(*) n FROM players").one().n < 2 * MAX_NAMES) sql.exec("INSERT INTO players VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name", player, name);
}
/** Drops weeks that no board shows any more, and keeps their time in one row (week 0, no player), so that the hours of all time only grow. */
export function dropOld(sql: SqlStorage, week: number) {
  sql.exec("INSERT INTO weekly SELECT 0, '', '', SUM(plays), SUM(seconds) FROM weekly WHERE week > 0 AND week < ? HAVING COUNT(*) > 0 ON CONFLICT DO UPDATE SET plays = plays + excluded.plays, seconds = seconds + excluded.seconds", week);
  sql.exec("DELETE FROM weekly WHERE week > 0 AND week < ?", week);
}
/** The hours that were played ever, and the players of this week. */
export const playTime = (sql: SqlStorage, now: number) => ({
  hours: Math.round(sql.exec<{ s: number }>("SELECT COALESCE(SUM(seconds), 0) s FROM weekly").one().s / 3600),
  week: sql.exec<{ n: number }>("SELECT COUNT(DISTINCT player) n FROM weekly WHERE week = ? AND plays > 0", weekOf(now)).one().n,
});
export function readBoard(sql: SqlStorage, now: number, me: string | null): Omit<Board, "earners"> {
  const week = weekOf(now);
  dropOld(sql, week - 8);
  const rows = [...sql.exec<{ player: string; plays: number; games: number; seconds: number; name: string | null }>(
    "SELECT w.player, SUM(plays) plays, SUM(plays > 0) games, SUM(seconds) seconds, p.name FROM weekly w LEFT JOIN players p ON p.id = w.player WHERE week = ? GROUP BY w.player HAVING SUM(plays) > 0 ORDER BY plays DESC, games DESC, seconds DESC LIMIT 500", week)];
  const players = rows.map((r, i) => ({ rank: i + 1, name: r.name ?? defaultName(r.player), plays: r.plays, games: r.games, minutes: Math.round(r.seconds / 60), me: r.player === me }));
  const games = [...sql.exec<{ game: string; plays: number; minutes: number }>(
    "SELECT game, SUM(plays) plays, SUM(seconds) / 60 minutes FROM weekly WHERE week = ? GROUP BY game HAVING SUM(plays) > 0 ORDER BY SUM(seconds) DESC, plays DESC LIMIT 10", week)];
  const name = me ? [...sql.exec<{ name: string }>("SELECT name FROM players WHERE id = ?", me)][0]?.name ?? defaultName(me) : null;
  return { players: players.slice(0, 50), me: players.find((p) => p.me) ?? null, name, games, people: rows.length, endsAt: weekEnd(now) };
}
