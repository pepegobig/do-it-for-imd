// What GET /api/state answers. The page and the Worker share these types.
export type OwnGame = "feed-squeek" | "swarm-derby" | "pepes-armed";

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
  door: { number: number; collecting: boolean; words: number; raised: string; goal: string; closesAt: number } | null;
  tree: { open: boolean; wishes: number; pool: string; closesAt: number };
}

/** This week's leaderboard. `me` is the asking player's row, also when it is not in the first 50. */
export interface BoardRow { rank: number; name: string; plays: number; games: number; minutes: number; me: boolean }
export interface Board { players: BoardRow[]; me: BoardRow | null; name: string | null; games: { game: string; plays: number; minutes: number }[]; people: number; endsAt: number }

/** A finished game that a visitor ordered on this site. */
export interface Made { job: string; kind: "game" | "remix" | "hook"; name: string; added: string; source: string | null; site: string | null; cover: boolean }

export interface State {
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
  clicks: { today: number }; // clicks on the homepage button since 00:00 UTC
  freeSwaps: { left: number; buy: boolean; sell: boolean }; // free swaps on the pink sign today, and which way the pot can pay for one
  freeLeft: number; // free orders that the shared wallet still pays for today
  asOf: number; // unix ms of the last successful refresh
}
