// The rules of play, with no drawing, sound or page in it. Angles are degrees from straight ahead
// (negative is left). Distance runs from 1 at the horizon to 0 at the rocks.
// They come from the first Ghost Ships, which the IMD swarm made (MIT, github.com/identity-md-launches/launch-3884-do-imd-game-order),
// with fewer and heavier ships.
import { SHIP_KINDS, countShips, type Level, type ShipKind } from "./levels.ts";

export const MAX_ANGLE = 80;
export const HARBOUR_ANGLE = 63;
export const BOAT_LIGHT_SECONDS = 8;
export const BOAT_PATIENCE = 34;
export const COIN_LIFE = 11;
const BOAT_START = 0.5;
const COIN_HOLD = 0.3;
const COMBO_SECONDS = 5;
const CROSSING_SECONDS = 21;
/** Ghosts mend in the dark: seconds of light undone per second, after a short grace. */
const MEND = 0.45;
const MEND_GRACE = 0.6;

/** hp is seconds of light needed to sink; size scales the ship on screen and its lit width. */
export const SHIPS: Record<ShipKind, { hp: number; speed: number; size: number; points: number; weave: number }> = {
  sloop: { hp: 2.6, speed: 1, size: 1, points: 50, weave: 0 },
  cutter: { hp: 1.65, speed: 1.6, size: 0.85, points: 80, weave: 6 },
  galleon: { hp: 6.2, speed: 0.66, size: 1.35, points: 140, weave: 0 },
  phantom: { hp: 2.95, speed: 0.95, size: 1.02, points: 110, weave: 3 },
  captain: { hp: 14, speed: 0.56, size: 1.6, points: 500, weave: 4 },
};

export interface Ship {
  id: number; kind: ShipKind; lane: number; a: number; r: number; hp: number; maxHp: number; speed: number;
  phase: number; lit: number; dark: number; state: "sail" | "dive" | "sink" | "crash"; t: number; push: number; stun: number; dives: number; nextLane: number;
}
export interface Coin { id: number; a: number; r: number; age: number; held: number; phase: number }
export interface Boat { id: number; a0: number; a: number; r: number; left: number; lit: number; state: "sea" | "home" | "gone"; t: number }
export type TaskKind = "wave" | "boat" | "level";
export type GameEvent =
  | { type: "wave"; n: number; of: number }
  | { type: "spawn"; kind: ShipKind }
  | { type: "sink"; ship: Ship; points: number; combo: number }
  | { type: "dive"; ship: Ship }
  | { type: "crash"; ship: Ship; lamps: number }
  | { type: "coins" }
  | { type: "coin"; coin: Coin }
  | { type: "boat"; boat: Boat }
  | { type: "boatGone"; boat: Boat }
  | { type: "task"; kind: TaskKind; n: number; a: number; r: number }
  | { type: "horn" }
  | { type: "hornReady" }
  | { type: "won" }
  | { type: "lost" };
export interface Input { aim: number | null; turn: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Small seeded generator, so a level sends the same ships every time. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The light is weaker far out: half at the horizon, all of it from the middle of the sea on. */
export const lampReach = (r: number) => Math.min(1.1, 1.3 - 0.85 * r);

/** How far off the beam's centre line a ship still counts as lit, besides the beam itself. */
export const litMargin = (kind: ShipKind, r: number) => (3 + 9 * (1 - r) ** 2) * SHIPS[kind].size;

export class Sim {
  beam = 0;
  velocity = 0;
  score = 0;
  combo = 0;
  coinsGot = 0;
  tasksDone = 0;
  sunk = 0;
  lamps: number;
  wave = 0;
  time = 0;
  hornCharge: number;
  phase: "intro" | "run" | "clear" | "won" | "lost" = "intro";
  phaseTime = 0;
  ships: Ship[] = [];
  coins: Coin[] = [];
  boats: Boat[] = [];
  readonly level: Level;
  private readonly emit: (e: GameEvent) => void;
  private rand: () => number;
  private queue: { kind: ShipKind; lane: number; coins: number; boat: boolean }[] = [];
  private spawnIn = 0;
  private comboLeft = 0;
  private waveHits = 0;
  private sent = 0;
  private nextId = 1;

  constructor(level: Level, emit: (e: GameEvent) => void) {
    this.level = level;
    this.emit = emit;
    this.rand = seeded(level.seed);
    this.lamps = level.lamps;
    this.hornCharge = level.horn;
    this.beginWave(1);
  }

  get over() { return this.phase === "won" || this.phase === "lost"; }
  get shipsLeft() { return this.queue.length + this.ships.filter((s) => s.state === "sail" || s.state === "dive").length; }

  private beginWave(n: number) {
    this.wave = n;
    this.waveHits = 0;
    this.sent = 0;
    this.phase = "intro";
    this.phaseTime = 0;
    const wave = this.level.waves[n - 1];
    const kinds: ShipKind[] = [];
    for (const kind of SHIP_KINDS) if (kind !== "captain") for (let i = 0; i < (wave.ships[kind] ?? 0); i++) kinds.push(kind);
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    if (wave.ships.captain) kinds.splice(Math.ceil(kinds.length / 2), 0, "captain");
    const total = countShips(wave);
    // Coins come in groups of up to five, spread over the wave's ships.
    const groups: number[] = [];
    for (let left = wave.coins; left > 0; left -= groups[groups.length - 1]) groups.push(left === 6 ? 3 : Math.min(5, left));
    let last = 999;
    this.queue = kinds.map((kind, i) => {
      let lane = 0;
      // Neighbours in time come from clearly different directions.
      const apart = Math.min(24, wave.spread * 0.55);
      for (let tries = 0; tries < 12; tries++) { lane = (this.rand() * 2 - 1) * wave.spread; if (Math.abs(lane - last) >= apart) break; }
      last = lane;
      let coins = 0;
      groups.forEach((size, g) => { if (Math.floor(((g + 0.35) * total) / groups.length) === i) coins += size; });
      return { kind, lane, coins, boat: wave.boats > 0 && i === Math.floor(total * 0.3) };
    });
    this.spawnIn = 0;
    this.emit({ type: "wave", n, of: this.level.waves.length });
  }

  /** Sounds the horn: every ghost ship is blown back. Returns false while it is still charging. */
  horn() {
    if (this.over || this.hornCharge < this.level.horn) return false;
    this.hornCharge = 0;
    for (const s of this.ships) if (s.state === "sail") { s.push = 0.26; s.stun = 1.6; }
    this.emit({ type: "horn" });
    return true;
  }

  step(dt: number, input: Input) {
    this.time += dt;
    this.phaseTime += dt;
    this.turnBeam(dt, input);
    if (this.phase === "intro" && this.phaseTime > 2) { this.phase = "run"; this.phaseTime = 0; }
    if (this.phase === "run") this.spawn(dt);
    if (this.comboLeft > 0 && (this.comboLeft -= dt) <= 0) this.combo = 0;
    const live = !this.over;
    for (const s of this.ships) this.moveShip(s, dt, live);
    for (const c of this.coins) this.moveCoin(c, dt, live);
    for (const b of this.boats) this.moveBoat(b, dt, live);
    this.ships = this.ships.filter((s) => !((s.state === "sink" || s.state === "crash") && s.t > (s.state === "sink" ? 5.5 : 3)));
    this.coins = this.coins.filter((c) => c.held < COIN_HOLD && c.age < COIN_LIFE);
    this.boats = this.boats.filter((b) => b.state === "sea" || b.t < 2.5);
    if (this.phase === "run" && !this.shipsLeft) this.finishWave();
    if (this.phase === "clear" && this.phaseTime > 1.5) {
      if (this.wave < this.level.waves.length) this.beginWave(this.wave + 1);
      else if (!this.boats.some((b) => b.state === "sea")) this.win();
    }
  }

  private turnBeam(dt: number, input: Input) {
    const max = this.level.beam.turn;
    const want = input.turn !== 0 ? clamp(input.turn, -1, 1) * max * 0.75
      : input.aim !== null ? clamp((clamp(input.aim, -MAX_ANGLE, MAX_ANGLE) - this.beam) * 14, -max, max) : 0;
    const change = max * 11 * dt;
    this.velocity += clamp(want - this.velocity, -change, change);
    this.beam += this.velocity * dt;
    if (Math.abs(this.beam) > MAX_ANGLE) { this.beam = clamp(this.beam, -MAX_ANGLE, MAX_ANGLE); this.velocity = 0; }
  }

  private spawn(dt: number) {
    if (!this.queue.length) return;
    this.spawnIn -= dt;
    // An empty sea brings the next ship sooner.
    if (!this.ships.some((s) => s.state === "sail" || s.state === "dive")) this.spawnIn = Math.min(this.spawnIn, 1.2);
    if (this.spawnIn > 0) return;
    const wave = this.level.waves[this.wave - 1];
    const next = this.queue.shift()!;
    // Ships come in threes with a breath after each, "every" seconds apart on average.
    this.spawnIn = wave.every * [0.35, 0.45, 2.2][this.sent++ % 3];
    const spec = SHIPS[next.kind];
    this.ships.push({
      id: this.nextId++, kind: next.kind, lane: next.lane, a: next.lane, r: 1, hp: spec.hp, maxHp: spec.hp,
      speed: (spec.speed * wave.speed) / CROSSING_SECONDS, phase: this.rand() * 6.28, lit: 0, dark: 0, state: "sail", t: 0, push: 0, stun: 0, dives: 0, nextLane: 0,
    });
    this.emit({ type: "spawn", kind: next.kind });
    if (next.coins) this.spawnCoins(next.coins);
    if (next.boat) {
      const a0 = -Math.sign(next.lane || 1) * (10 + this.rand() * 35);
      const boat: Boat = { id: this.nextId++, a0, a: a0, r: BOAT_START, left: BOAT_PATIENCE, lit: 0, state: "sea", t: 0 };
      this.boats.push(boat);
      this.emit({ type: "boat", boat });
    }
  }

  private spawnCoins(n: number) {
    // Always clear of where the beam points now: coins are reached, never waited for.
    const half = this.level.beam.width / 2;
    const reach = 14 + n * 3;
    let centre = 0;
    for (let tries = 0; tries < 16; tries++) { centre = (this.rand() * 2 - 1) * 58; if (Math.abs(centre - this.beam) > half + reach + 6) break; }
    if (Math.abs(centre - this.beam) <= half + reach + 6) centre = this.beam > 0 ? this.beam - (half + reach + 8) : this.beam + (half + reach + 8);
    const tilt = this.rand() < 0.5 ? -1 : 1;
    const r0 = 0.35 + this.rand() * 0.3;
    for (let i = 0; i < n; i++) {
      const k = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      this.coins.push({ id: this.nextId++, a: clamp(centre + k * reach, -76, 76), r: clamp(r0 + k * tilt * 0.16, 0.15, 0.85), age: -i * 0.09, held: 0, phase: this.rand() * 6.28 });
    }
    this.emit({ type: "coins" });
  }

  private moveShip(s: Ship, dt: number, live: boolean) {
    s.t += dt;
    if (s.state === "dive") {
      if (s.t > 1.9) s.a = s.lane = s.nextLane;
      if (s.t > 4) { s.state = "sail"; s.t = 0; }
      return;
    }
    if (s.state !== "sail") return;
    if (s.push > 0) { const d = Math.min(s.push, dt * 0.32); s.push -= d; s.r = Math.min(1, s.r + d); }
    if (s.stun > 0) s.stun -= dt;
    else s.r -= s.speed * dt;
    s.phase += dt;
    s.a = clamp(s.lane + Math.sin(s.phase * 1.3) * SHIPS[s.kind].weave * Math.min(1, s.r * 2), -MAX_ANGLE, MAX_ANGLE);
    const reach = this.level.beam.width / 2 + litMargin(s.kind, s.r);
    const off = Math.abs(this.beam - s.a);
    const lit = live && off <= reach;
    s.lit = clamp(s.lit + (lit ? dt * 7 : -dt * 5), 0, 1);
    if (!live) return;
    s.dark = lit ? 0 : s.dark + dt;
    if (s.dark > MEND_GRACE) s.hp = Math.min(s.maxHp, s.hp + MEND * dt);
    if (lit) {
      // The bright middle of the beam works harder than its edge.
      s.hp -= dt * (off <= reach * 0.45 ? 1.35 : 0.7) * lampReach(s.r);
      if (s.hp <= 0) return this.sink(s);
      if (s.kind === "captain" && s.dives < 2 && s.hp < s.maxHp * (s.dives ? 0.33 : 0.67)) {
        s.dives++;
        s.state = "dive";
        s.t = 0;
        s.nextLane = clamp(-Math.sign(s.a || 1) * (20 + this.rand() * 30), -60, 60);
        this.emit({ type: "dive", ship: s });
        return;
      }
    }
    if (s.r <= 0) {
      s.r = 0;
      s.state = "crash";
      s.t = 0;
      this.lamps--;
      this.waveHits++;
      this.combo = 0;
      this.emit({ type: "crash", ship: s, lamps: this.lamps });
      if (this.lamps <= 0) { this.phase = "lost"; this.phaseTime = 0; this.emit({ type: "lost" }); }
    }
  }

  private sink(s: Ship) {
    s.state = "sink";
    s.t = 0;
    s.hp = 0;
    this.sunk++;
    this.combo = Math.min(5, this.combo + 1);
    this.comboLeft = COMBO_SECONDS;
    // Sinking far out is worth more than a last-second save.
    const points = Math.round((SHIPS[s.kind].points * (0.6 + s.r * 0.8) * (1 + (this.combo - 1) * 0.5)) / 5) * 5;
    this.score += points;
    if (this.hornCharge < this.level.horn && ++this.hornCharge === this.level.horn) this.emit({ type: "hornReady" });
    this.emit({ type: "sink", ship: s, points, combo: this.combo });
  }

  private moveCoin(c: Coin, dt: number, live: boolean) {
    c.age += dt;
    if (!live || c.age < 0.3 || c.held >= COIN_HOLD) return;
    if (Math.abs(this.beam - c.a) <= this.level.beam.width / 2 + 1) c.held += dt;
    else c.held = Math.max(0, c.held - dt);
    if (c.held >= COIN_HOLD) { this.coinsGot++; this.score += 25; this.emit({ type: "coin", coin: c }); }
  }

  private moveBoat(b: Boat, dt: number, live: boolean) {
    b.t += dt;
    if (b.state !== "sea") return;
    const lit = live && Math.abs(this.beam - b.a) <= this.level.beam.width / 2 + 3;
    b.lit = clamp(b.lit + (lit ? dt * 7 : -dt * 5), 0, 1);
    if (!live) return;
    b.left -= dt;
    if (lit) b.r -= (dt * BOAT_START) / BOAT_LIGHT_SECONDS;
    const k = clamp(1 - b.r / BOAT_START, 0, 1);
    b.a = b.a0 + (HARBOUR_ANGLE - b.a0) * k * k * (3 - 2 * k);
    if (b.r <= 0) { b.r = 0; b.state = "home"; b.t = 0; this.task("boat", b.a, 0); }
    else if (b.left <= 0) { b.state = "gone"; b.t = 0; this.emit({ type: "boatGone", boat: b }); }
  }

  private task(kind: TaskKind, a: number, r: number) {
    this.tasksDone++;
    this.score += kind === "level" ? 500 : 200;
    this.emit({ type: "task", kind, n: this.tasksDone, a, r });
  }

  private finishWave() {
    this.phase = "clear";
    this.phaseTime = 0;
    if (!this.waveHits) this.task("wave", 0, 0.3);
  }

  private win() {
    this.score += this.lamps * 100;
    this.task("level", 0, 0.3);
    this.phase = "won";
    this.phaseTime = 0;
    this.emit({ type: "won" });
  }
}
