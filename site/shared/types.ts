// What GET /api/state answers. The page and the Worker share these types.
import type { Rule } from "./earn.ts";
import type { HookRule, Swaps } from "./hook.ts";
import type { PlayRule } from "./hookplay.ts";
import type { King, Kings } from "./kings.ts";
import type { RallyView } from "./rally.ts";
/** Whole DOITFORIMD that a play to earn game gave to players, and that it may give in its life. pool: its number in the hook, when that pool is open. */
export interface Pot { given: number; budget: number; pool?: number; swaps?: Swaps; king?: King }

export type OwnGame = "feed-squeek" | "swarm-derby"; // shown from hosts of their own. Pepes Armed With AI is in ../../games

/** One thing the swarm built into a game. */
export interface Built {
  game: OwnGame;
  id: string;
  name: string;
  kind: "level" | "ballpark";
  added: string; // YYYY-MM-DD
  detail: string;
  credit: string | null; // the X handle a ballpark's winner asked for
  seats: string[]; // the IMD seats that built it, when the job is known
  minutes: number | null;
  job: string | null;
}

/** IMD amounts are decimal strings in whole IMD. */
export interface Derby {
  pot: string;
  slamVault: string;
  leader: string | null;
  leaderFeet: number;
  burned: string;
  spent: string;
  turns: number;
  auction: { opensFor: string; topBid: string; minNextBid: string; endsAt: number };
}

/** The Christmas projects of other builders. Amounts are decimal strings: IMD for the door, ETH for the tree. */
export interface Season {
  door: { number: number; collecting: boolean; ready: boolean; words: number; raised: string; goal: string; closesAt: number } | null;
  tree: { open: boolean; wishes: number; pool: string; closesAt: number };
}

/** `earners`: who earned the most in play to earn games since the start, in whole DOITFORIMD. Only short addresses and chosen usernames leave the Worker.
 *  The rest is this week's leaderboard. `me` is the asking player's row, also when it is not in the first 50. */
export interface BoardRow { rank: number; name: string; plays: number; games: number; minutes: number; me: boolean }
export interface Board { players: BoardRow[]; me: BoardRow | null; name: string | null; games: { game: string; plays: number; minutes: number }[]; people: number; endsAt: number; earners: { wallet: string; name?: string; tokens: number; rounds: number }[] }

/** A finished game that a visitor ordered on this site. earn: it is play to earn, and it gave away this many DOITFORIMD so far.
 *  levels: its levels are files, so players can order more of them (../worker/levels.ts). added levels: `more`. */
export interface Made { levels?: LevelFile | null; more?: number; earn?: Rule & Partial<Pot>; job: string; hook?: HookRule; play?: PlayRule; kind: "game" | "remix"; name: string; of?: string; added: string; source: string | null; cover: boolean }

/** json: a file that levels/index.json lists. js: a script with a tag in the page. */
export type LevelFile = "json" | "js";

/** The end of a play to earn round, in whole DOITFORIMD. due: what waits for the next payment. limit: what cut the
 *  round short, if anything did. paid: null when an earlier payment took it along. week: what this wallet has in this game in seven days (kings.ts).
 *  crown: this round made it the king. */
export interface Earned { week: number | null; crown: boolean; earned: number; due: number; limit: "day" | "game" | null; sent: { hash: string; sure: boolean; paid: number | null } | null }

/** What the arcade counted since its start, for the scoreboard on /how. free: orders that the donations paid. earned is in DOITFORIMD. week: players of this week. */
export interface Stats { hours: number; week: number; orders: number; free: number; earned: number; rounds: number; earners: number }

export interface State {
  stats: Stats | null;
  here: number;
  playing: Record<string, number>; // game id -> people
  plays: Record<string, number>; // finished rounds, or stays of 40 seconds in a game that does not tell its rounds (../worker/board.ts)
  derby: Derby | null;
  season: Season | null;
  built: Built[];
  ordersRunning: number;
  pool: { total: string; imdusd: string; eth: string; token: string | null } | null; // for players: IMD (with the players' wallet), and imdUSD, ETH and DOITFORIMD from donations and swaps
  tokensPerImdusd: string | null; // whole DOITFORIMD for one imdUSD
  made: Made[]; // games that visitors ordered here, newest first. They join the arcade by themselves
  pots: Record<string, Pot>; // each play to earn game, by id
  kings: Pick<Kings, "top" | "news">; // the king of each game is in its pot
  rally: RallyView; // ping-pong on the pink sign
  clicks: { total: number }; // all swaps on the pink sign that ever went through
  asOf: number; // unix ms of the last successful refresh
}
