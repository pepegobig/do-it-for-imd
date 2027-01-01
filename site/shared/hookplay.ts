// The games that are only a v4 hook (the owner, 2026-12-25). Each one has two moves: left is a buy and right is a sell in the game's own pool. Everybody plays
// the same round together. Moves are free, because the donations make the swaps (../worker/play.ts), and a swap with own coins is one move too.
// The rules run here, second by second and without dice, so the Worker, the page and the game itself all count the same.
// ../../games/hook-games has a copy of this file as engine.js, for the swarm (../../games/build.mjs writes it).
export type PlayKind = "tug" | "boss" | "fires" | "boat" | "last" | "toy" | "teams" | "goal";
export type Side = "left" | "right";
/** left and right: that team won. all: everybody won together. last: the one who moved last. none: the round is lost. */
export type Won = Side | "all" | "last" | "none";
export interface PlayRule { kind: PlayKind; size: 0 | 1 | 2; win: number }
export const SIZES = ["quick", "normal", "long"] as const;
export const PLAYS: Record<PlayKind, { name: string; what: string; sizes: [number, number, number]; most: [number, number, number]; own?: true }> = { // most: seconds, then the round ends
  tug: { name: "Tug of war", what: "Two teams pull a rope. The flag must cross your line, or be on your side when time runs out.", sizes: [10, 15, 20], most: [60, 120, 240] }, // steps to a side
  boss: { name: "Boss fight", what: "Everybody fights one boss together. Hit the side that is open, before it heals.", sizes: [15, 40, 80], most: [120, 240, 480] }, // hearts
  fires: { name: "Two fires", what: "Keep two fires burning until sunrise. If one goes out, the round is lost for all.", sizes: [45, 90, 180], most: [45, 90, 180] }, // seconds
  boat: { name: "Wobbly boat", what: "Waves push the boat to one side. Balance it together until you reach the harbour.", sizes: [45, 90, 180], most: [45, 90, 180] }, // seconds
  last: { name: "Last one standing", what: "Every move takes the crown and starts the clock again. Who has it when time runs out wins.", sizes: [10, 15, 20], most: [60, 120, 240] }, // seconds on the clock
  // the open ones, for a game that the visitor describes (the owner, 2026-12-31). The arcade only counts the moves of each side
  toy: { name: "Fidget toy", what: "Every move does something fun. Nobody wins and nobody loses.", sizes: [0, 0, 0], most: [0, 0, 0], own: true }, // it has no end
  teams: { name: "Two teams", what: "Two teams play against each other. The side with more moves when time runs out wins.", sizes: [0, 0, 0], most: [60, 120, 240], own: true },
  goal: { name: "One goal", what: "Everybody works together. Both bars must be full before time runs out.", sizes: [12, 30, 60], most: [120, 240, 480], own: true }, // moves on each side
};
/** Only a toy pays nothing, because nobody wins. */
export const pays = (kind: PlayKind) => kind !== "toy";
export const WIN = { most: 500, usual: 50 }; // whole DOITFORIMD for each winner
export const COOLDOWN_MS = 2000; // between two moves of one player
export const PAUSE_MS = 6000; // after a round
export const LEAST_MOVES = 3; // free moves that a winner made in the round

export const isPlay = (v: unknown): v is PlayRule => {
  const r = (v ?? {}) as Partial<PlayRule>;
  return typeof r.kind === "string" && Object.hasOwn(PLAYS, r.kind) && [0, 1, 2].includes(r.size as number) && Number.isInteger(r.win) && (pays(r.kind as PlayKind) ? r.win! >= 1 && r.win! <= WIN.most : r.win === 0);
};
/** The line in the order that the arcade reads again when the game is finished, as ruleLine in earn.ts. */
export const playLine = (r: PlayRule) => `Hook game: ${PLAYS[r.kind].name.toLowerCase()}, ${SIZES[r.size]} rounds, ${r.win} per win`;
export function playIn(objective: string | undefined): PlayRule | null {
  const m = /^Hook game: ([a-z ]+), (quick|normal|long) rounds, (\d{1,3}) per win$/m.exec(objective ?? "");
  const kind = m && (Object.keys(PLAYS) as PlayKind[]).find((k) => PLAYS[k].name.toLowerCase() === m[1]);
  const rule = kind ? { kind, size: (SIZES as readonly string[]).indexOf(m![2]!), win: Number(m![3]) } : null;
  return isPlay(rule) ? rule : null;
}

// ── the rules ──
/** start: null while the round waits for its first move. t: the clock ran until here. a and b: what the kind counts. p: players in this round. */
export interface Round { no: number; start: number | null; t: number; a: number; b: number; p: number; last: number; end: { won: Won; at: number } | null }
const FULL = 10, TILT = 6, OPEN_S = 8, WAVE_S = 10;
export const fresh = (rule: PlayRule, no: number, now: number): Round => {
  const size = PLAYS[rule.kind].sizes[rule.size], start = { tug: [0, 0], boss: [size, 0], fires: [6, 6], boat: [0, 0], last: [0, size], toy: [0, 0], teams: [0, 0], goal: [0, 0] }[rule.kind];
  return { no, start: null, t: now, a: start[0]!, b: start[1]!, p: 0, last: 0, end: null };
};
/** Which side is open, or where the wave comes from. Everybody can work it out, so nobody has an advantage. */
const sideOf = (no: number, i: number): Side => (((no * 7919 + i * 104_729) >>> 3) % 7 < 3 ? "left" : "right");
const step = (r: Round, seconds: number) => sideOf(r.no, Math.floor((r.t - r.start!) / 1000 / seconds));

/** Lets the clock run until `now`. */
export function run(rule: PlayRule, was: Round, now: number): Round {
  const r = { ...was }, size = PLAYS[rule.kind].sizes[rule.size], most = PLAYS[rule.kind].most[rule.size];
  while (r.start !== null && !r.end && r.t + 1000 <= now) {
    r.t += 1000;
    const s = Math.round((r.t - r.start) / 1000), quiet = r.t - r.last > 30_000;
    if (rule.kind === "tug") { if (s % 4 === 0) r.a -= Math.sign(r.a); if (r.a === 0 && quiet) return fresh(rule, r.no, now); }
    if (rule.kind === "boss") { if (s % 6 === 0) r.a = Math.min(size, r.a + 1); if (r.a === size && quiet) return fresh(rule, r.no, now); }
    if (rule.kind === "fires") { r.a -= 0.2; r.b -= 0.2; if (r.a < 0.001 || r.b < 0.001) r.end = { won: "none", at: r.t }; }
    if (rule.kind === "boat") { if (s % 3 === 0) r.a += step(r, WAVE_S) === "left" ? 1 : -1; if (Math.abs(r.a) >= TILT) r.end = { won: "none", at: r.t }; } // a wave from the left tips it to the right
    if (rule.kind === "last" && r.t - r.last >= r.b * 1000) r.end = { won: "last", at: r.t };
    if (rule.kind === "toy") { if (quiet) return fresh(rule, r.no + 1, now); continue; }
    if (!r.end && s >= most) r.end = { won: { tug: r.a < 0 ? "left" : r.a > 0 ? "right" : "none", boss: "none", fires: "all", boat: "all", last: "last", toy: "none", teams: r.a > r.b ? "left" : r.b > r.a ? "right" : "none", goal: "none" }[rule.kind] as Won, at: r.t };
  }
  return r;
}
/** The round that a move would go into at this moment, or null in the pause between two rounds. */
export function roundFor(rule: PlayRule, was: Round, now: number): Round | null {
  const r = run(rule, was, now);
  return !r.end ? r : now - r.end.at >= PAUSE_MS ? fresh(rule, r.no + 1, now) : null;
}
/** One move in the round that roundFor() gave. `first`: this player's first one in the round. With more players each move does a little less. */
export function move(rule: PlayRule, was: Round, side: Side, now: number, first: boolean): Round {
  const r = { ...was, p: was.p + (first ? 1 : 0), last: now }, size = PLAYS[rule.kind].sizes[rule.size];
  if (r.start === null) { r.start = now; r.t = now; }
  const left = side === "left", power = 1 / Math.sqrt(Math.max(1, r.p));
  if (rule.kind === "tug") { r.a += left ? -1 : 1; if (Math.abs(r.a) >= size) r.end = { won: side, at: now }; }
  if (rule.kind === "boss") { r.a = Math.min(size, r.a + (side === step(r, OPEN_S) ? -power : power / 2)); if (r.a < 0.001) { r.a = 0; r.end = { won: "all", at: now }; } }
  if (rule.kind === "fires") { if (left) r.a = Math.min(FULL, r.a + power); else r.b = Math.min(FULL, r.b + power); }
  if (rule.kind === "boat") { r.a += left ? -power : power; if (Math.abs(r.a) >= TILT) r.end = { won: "none", at: now }; }
  if (rule.kind === "toy" || rule.kind === "teams") { if (left) r.a++; else r.b++; }
  if (rule.kind === "goal") { if (left) r.a = Math.min(size, r.a + power); else r.b = Math.min(size, r.b + power); if (r.a > size - 0.001 && r.b > size - 0.001) r.end = { won: "all", at: now }; }
  if (rule.kind === "last" && !first) r.b = Math.max(4, r.b - 0.25); // the clock gets shorter
  return r;
}
/** When the round ends or stops by itself if nobody moves any more, or null when it waits or is over. */
export function until(rule: PlayRule, r: Round): number | null {
  if (r.start === null || r.end) return null;
  for (let x = r, t = r.t + 1000; ; t += 1000) { x = run(rule, x, t); if (x.end || x.start === null) return t; }
}

// ── what the page and the game hear ──
export interface Feed { who: string; side: Side; real?: true; at: number }
/** What the Worker sends to everybody who watches a game. now: its clock. */
export interface Live { round: Round; feed: Feed[]; score: Record<Won, number>; holder: string | null; now: number }
/** This browser's own part in the round `no`. */
export interface You { no: number; left: number; right: number; at: number; holds: boolean }
export interface PlayState {
  kind: PlayKind; phase: "waiting" | "running" | "over"; round: number; players: number; ready: boolean; left: number; right: number; aim: Side | null; seconds: number | null; // until the round ends by itself
  /** toy and teams: the moves of each side in this round. */
  moves: { left: number; right: number } | null;
  holder: string | null; won: Won | null; youWon: boolean; yourSide: Side | null; yourMoves: number; score: Record<Won, number>; /** at: when, in milliseconds. A game knows a new move by it, also when the same player does the same again. */
  feed: { who: string; side: Side; real: boolean; at: number }[];
}
/** One picture of the round. left and right go from 0 to 1. What they mean depends on the kind (the README of ../../games/hook-games). */
export function playState(rule: PlayRule, live: Live, you: You | null, now: number): PlayState {
  let r = run(rule, live.round, now);
  if (r.end && now - r.end.at >= PAUSE_MS) r = fresh(rule, r.no + 1, now);
  const size = PLAYS[rule.kind].sizes[rule.size], most = PLAYS[rule.kind].most[rule.size], mine = you?.no === r.no ? you : null, share = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
  const s = r.start === null ? 0 : (r.t - r.start) / 1000, side = mine && mine.left + mine.right > 0 ? (mine.left >= mine.right ? "left" : "right") : null, running = r.start !== null && !r.end;
  const [left, right] = {
    tug: [share(0.5 - r.a / size / 2), share(0.5 + r.a / size / 2)], boss: [share(r.a / size), share(r.a / size)], fires: [share(r.a / FULL), share(r.b / FULL)],
    boat: [share(-r.a / TILT), share(r.a / TILT)], last: [0, 0], goal: [share(r.a / size), share(r.b / size)],
    toy: [share(r.a / (r.a + r.b || 1)), share(r.b / (r.a + r.b || 1))], teams: [share(r.a / (r.a + r.b || 1)), share(r.b / (r.a + r.b || 1))],
  }[rule.kind] as [number, number];
  const won = r.end?.won ?? null;
  return {
    kind: rule.kind, phase: r.end ? "over" : running ? "running" : "waiting", round: r.no, players: r.p, ready: !r.end && now - (you?.at ?? 0) >= COOLDOWN_MS, left, right,
    aim: !running ? null : rule.kind === "boss" ? step(r, OPEN_S) : rule.kind === "boat" ? step(r, WAVE_S) : null,
    seconds: !running || rule.kind === "toy" ? null : Math.max(0, Math.ceil(rule.kind === "last" ? Math.min(r.b - (now - r.last) / 1000, most - s) : most - s)),
    moves: rule.kind === "toy" || rule.kind === "teams" ? { left: r.a, right: r.b } : null,
    holder: rule.kind === "last" && r.no === live.round.no && r.start !== null ? live.holder : null, won,
    youWon: !!mine && (won === "all" ? mine.left + mine.right >= LEAST_MOVES : won === "last" ? mine.holds && r.p > 1 : won === "left" || won === "right" ? won === side && mine[won] >= LEAST_MOVES : false),
    yourSide: side, yourMoves: mine ? mine.left + mine.right : 0, score: live.score, feed: live.feed.map((f) => ({ who: f.who, side: f.side, real: !!f.real, at: f.at })),
  };
}
