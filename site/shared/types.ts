// What GET /api/state answers. The page and the Worker share these types.
import type { Rule } from "./earn.ts";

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

/** `earners`: who earned the most in play to earn games since the start, in whole DOITFORIMD. Only short addresses leave the Worker.
 *  The rest is this week's leaderboard. `me` is the asking player's row, also when it is not in the first 50. */
export interface BoardRow { rank: number; name: string; plays: number; games: number; minutes: number; me: boolean }
export interface Board { players: BoardRow[]; me: BoardRow | null; name: string | null; games: { game: string; plays: number; minutes: number }[]; people: number; endsAt: number; earners: { wallet: string; tokens: number; rounds: number }[] }

/** A finished game that a visitor ordered on this site. earn: it is play to earn, and it gave away this many DOITFORIMD so far. */
export interface Made { earn?: Rule & { given?: number; budget?: number }; job: string; kind: "game" | "remix" | "hook"; name: string; of?: string; added: string; source: string | null; site: string | null; cover: boolean }

/** The end of a play to earn round, in whole DOITFORIMD. due: what waits for the next payment. limit: what cut the
 *  round short, if anything did. paid: null when an earlier payment took it along. */
export interface Earned { earned: number; due: number; limit: "day" | "game" | null; sent: { hash: string; sure: boolean; paid: number | null } | null }

/** What the arcade counted since its start, for the scoreboard on /how. free: orders that the donations paid. earned is in DOITFORIMD. week: players of this week. */
export interface Stats { hours: number; week: number; orders: number; free: number; earned: number; rounds: number; earners: number }

export interface State {
  stats: Stats | null;
  here: number;
  playing: Record<string, number>; // game id -> people
  plays: Record<string, number>;
  derby: Derby | null;
  season: Season | null;
  built: Built[];
  ordersRunning: number;
  pool: { total: string; imdusd: string; eth: string; token: string | null } | null; // for players: IMD (with the players' wallet), and imdUSD, ETH and DOITFORIMD from donations and swaps
  tokensPerImdusd: string | null; // whole DOITFORIMD for one imdUSD
  made: Made[]; // games that visitors ordered here, newest first. They join the arcade by themselves
  pots: Record<string, { given: number; budget: number }>; // the owner's own play to earn games: whole DOITFORIMD that went to players, and that the game may give in its life
  clicks: { total: number }; // all swaps with the two buttons of the pink sign that ever went through
  asOf: number; // unix ms of the last successful refresh
}
