// A crash test dummy: fifteen bodies, fourteen joints and a small mind. Nothing is played back. Muscles pull the joints towards a pose that is
// worked out anew in every step: the feet stand on fixed spots and step to where the body goes, the knees and hips follow, and the arms help.
// The rules (health of each part, moods, who is to blame) come from the first Ragdoll game of the swarm (MIT, "Flopyard contributors").
import { LAYER, type Body, type Joint, type World } from "./phys.ts";
import { clamp, cross, frame, inv, lerp, mul, norm, pick, rand, smooth, turn, turnX, turnY, turnZ, wrap, type Q4, type V3 } from "./math.ts";

export type State = "idle" | "wander" | "panic" | "fight" | "stumble" | "rise" | "ragdoll" | "dead";
export type Mode = "passive" | "brawl" | "hostile";
export type Tool = "grab" | "hammer" | "pistol" | "shotgun" | "charge" | "air" | "rocket" | "spawn";
/** What hurt a dummy. player is true when the person playing set it in motion. */
export interface Cause { by: Tool | "machine" | "pad" | "sled" | "tank" | "dummy" | "fall"; player: boolean; throwId?: number; dist?: number }
export interface Flight { rise: number; drop: number; dist: number; flips: number; landed: boolean }
/** What a dummy needs from the yard around it. */
export interface Yard {
  world: World; dummies: Dummy[]; mode: Mode; time: number; playerBody: Body; playerUp: boolean;
  hurtPlayer(amount: number, dx: number, dz: number): void; sound(name: string, x: number, y: number, z: number, volume?: number): void;
  spray(x: number, y: number, z: number, dx: number, dy: number, dz: number, amount: number): void;
  popped(d: Dummy, part: number, cause: Cause): void; downed(d: Dummy, cause: Cause): void; flight(d: Dummy, f: Flight): void;
}
interface Part { name: string; parent: number; mass: number; half: V3; at: V3; pivot: V3; hp: number; vital: number; muscle: number }
export const CHEST = 0, HIPS = 1, HEAD = 2, ARM = [3, 6], LEG = [9, 12];
const side = (s: number): Part[] => {
  const arm = s < 0 ? 3 : 6, leg = s < 0 ? 9 : 12;
  return [
    { name: "upper arm", parent: CHEST, mass: 2.3, half: [0.05, 0.155, 0.05], at: [0.222 * s, 1.29, 0], pivot: [0.205 * s, 1.43, 0], hp: 30, vital: 0.45, muscle: 42 },
    { name: "forearm", parent: arm, mass: 1.6, half: [0.042, 0.14, 0.042], at: [0.226 * s, 1.015, 0], pivot: [0.226 * s, 1.14, 0], hp: 24, vital: 0.4, muscle: 26 },
    { name: "hand", parent: arm + 1, mass: 0.7, half: [0.028, 0.085, 0.045], at: [0.226 * s, 0.795, 0.004], pivot: [0.226 * s, 0.875, 0], hp: 16, vital: 0.25, muscle: 7 },
    { name: "thigh", parent: HIPS, mass: 7.6, half: [0.074, 0.22, 0.074], at: [0.095 * s, 0.71, 0], pivot: [0.095 * s, 0.92, 0], hp: 40, vital: 0.5, muscle: 190 },
    { name: "shin", parent: leg, mass: 3.6, half: [0.052, 0.215, 0.056], at: [0.095 * s, 0.29, 0], pivot: [0.095 * s, 0.5, 0], hp: 30, vital: 0.4, muscle: 150 },
    { name: "foot", parent: leg + 1, mass: 1.4, half: [0.046, 0.038, 0.132], at: [0.095 * s, 0.04, 0.055], pivot: [0.095 * s, 0.08, 0], hp: 20, vital: 0.25, muscle: 46 },
  ];
};
const L = side(-1), R = side(1);
export const PARTS: Part[] = [
  { name: "chest", parent: -1, mass: 18, half: [0.17, 0.185, 0.115], at: [0, 1.29, 0], pivot: [0, 0, 0], hp: 95, vital: 1, muscle: 0 },
  { name: "hips", parent: CHEST, mass: 12, half: [0.165, 0.1, 0.11], at: [0, 0.965, 0], pivot: [0, 1.09, 0], hp: 80, vital: 0.9, muscle: 190 },
  { name: "head", parent: CHEST, mass: 4.6, half: [0.083, 0.12, 0.1], at: [0, 1.655, 0.012], pivot: [0, 1.5, 0], hp: 38, vital: 1.5, muscle: 30 },
  ...L.slice(0, 3), ...R.slice(0, 3), ...L.slice(3), ...R.slice(3),
];
export const MASS = PARTS.reduce((n, p) => n + p.mass, 0);
/** Height of the middle of the hips when a dummy stands, and the length of thigh and shin. */
const STAND = 0.95, UPPER = 0.42, LOWER = 0.42, ANKLE = 0.08;
/** Parts that pass through each other: neighbours, and limbs that hang beside the body. */
export const APART: [number, number][] = [...PARTS.flatMap((p, i): [number, number][] => (p.parent < 0 ? [] : [[p.parent, i]])), ...[3, 6].flatMap((a): [number, number][] => [[HIPS, a], [HEAD, a]]), [HIPS, 10], [HIPS, 13], [9, 12], [9, 11], [12, 14]];
const MID_HIP = norm([0, -Math.cos(0.75), Math.sin(0.75)]), DOWN: V3 = [0, -1, 0];
const spot = (yaw: number, x: number, y: number, z: number, v: V3): V3 => { const s = Math.sin(yaw), c = Math.cos(yaw); return [x + v[0] * c + v[2] * s, y + v[1], z - v[0] * s + v[2] * c]; };
const along = (yaw: number, v: V3): V3 => spot(yaw, 0, 0, 0, v);

/** Where a limb came off: a stump on one body, from which filling runs for a while. */
export interface Stump { body: Body; at: V3; dir: V3; part: number; size: number; flow: number }
interface Foot { x: number; y: number; z: number; yaw: number; /** -1: it stands. */ t: number; for: number; fx: number; fy: number; fz: number; tx: number; ty: number; tz: number; lift: number }
let throws = 1, groups = 10;
export const nextThrow = (): number => throws++;

export class Dummy {
  parts: Body[] = []; joints: (Joint | null)[] = []; stumps: Stump[] = []; seen = new Set<string>();
  hp = PARTS.map((p) => p.hp); bruise = PARTS.map(() => 0); stain = PARTS.map(() => 0); attached = PARTS.map(() => true);
  life = 100; state: State = "idle"; coat = Math.floor(rand(6)); no = Math.floor(rand(1, 100)); yaw: number; support = 1; timer = rand(0.5, 2.5); held = false; born = 0;
  /** Seconds in which what happens to this dummy still counts as the player's doing. */
  credit = 0; lastCause: Cause = { by: "fall", player: false }; deadFor = 0;
  feet: Foot[] = [];
  private yard: Yard; private goal: number; private speed = 0; private foe: Dummy | "player" | null = null; private attack: { type: "punch" | "shove" | "trip"; t: number; side: number; done: boolean } | null = null;
  private cool = rand(0.3, 1.2); private sore = PARTS.map(() => 0); private seed = rand(0, 9); private next = 0; private rise = 0; private look: V3 | null = null; private brace = 0; private lean: V3 = [0, 0, 0]; private stuck = 0; private gaze = 0;
  private air = { on: false, x: 0, y: 0, z: 0, top: 0, time: 0, turned: 0 };

  constructor(yard: Yard, x: number, y: number, z: number, yaw = rand(-3, 3)) {
    this.yard = yard; this.yaw = this.goal = yaw; const w = yard.world, group = groups++, q = turnY(yaw);
    PARTS.forEach((p, i) => {
      const [hx, hy, hz] = p.half, at = spot(yaw, x, y + 0.01, z, p.at), end = i === 5 || i === 8 || i === 11 || i === 14;
      const form = i === HEAD ? { pill: [0.035, 0.088] as [number, number] } : i === CHEST ? { box: [hx, hy, hz] as V3, round: 0.08 } : i === HIPS ? { box: [hx, hy, hz] as V3, round: 0.07 } : end ? { box: [hx, hy, hz] as V3, round: 0.02 } : { pill: [hy - hx, hx] as [number, number] };
      const b = w.add({ kind: "part", form, x: at[0], y: at[1], z: at[2], q, mass: p.mass, layer: LAYER.part, friction: 0.7, drag: 0.05, spin: 0.35, bounce: 0.05, fast: i < 3, group, sub: i }); b.owner = this; b.part = i; this.parts.push(b);
      if (p.parent < 0) { this.joints.push(null); return; }
      const a = this.parts[p.parent]!, pin = spot(yaw, x, y + 0.01, z, p.pivot), ax = along(yaw, [1, 0, 0]), fw = along(yaw, [0, 0, 1]), s = Math.sign(p.at[0]) || 1;
      let j: Joint;
      if (i === 10 || i === 13) j = w.hinge(a, b, pin, ax, fw, -0.02, 2.5, 2); else if (i === 4 || i === 7) j = w.hinge(a, b, pin, ax, fw, -2.5, 0.02, 1);
      else {
        const mid: V3 = i === HEAD ? [0, 1, 0] : i === 3 || i === 6 ? norm([0.75 * s, -0.5, 0.5]) : i === 9 || i === 12 ? norm([0.12 * s, MID_HIP[1], MID_HIP[2]]) : DOWN, now: V3 = i === HEAD ? [0, 1, 0] : DOWN;
        // wide bends about the side axis, deep about the axis that points ahead.
        const [wide, deep, tw] = i === HEAD ? [0.7, 0.5, 1.1] : i === HIPS ? [0.75, 0.42, 0.55] : i === 3 || i === 6 ? [1.75, 1.75, 1.1] : i === 9 || i === 12 ? [1.25, 0.55, 0.5] : i === 5 || i === 8 ? [0.9, 0.5, 0.5] : [0.65, 0.3, 0.3];
        j = w.swing({ a, b, at: pin, mid: along(yaw, mid), now: along(yaw, now), side: ax, wide, deep, twist: [-tw, tw], friction: i === HIPS ? 5 : i >= 9 ? 2.5 : 1.2 });
      }
      this.joints.push(j);
    });
    for (let s = 0; s < 2; s++) { const p = spot(yaw, x, y, z, [s ? 0.1 : -0.1, 0, 0]); this.feet.push({ x: p[0], y: p[1], z: p[2], yaw, t: -1, for: 0.3, fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, lift: 0 }); }
  }
  get chest(): Body { return this.parts[CHEST]!; }
  get hips(): Body { return this.parts[HIPS]!; }
  get upright(): boolean { return this.state !== "ragdoll" && this.state !== "dead"; }
  get alive(): boolean { return this.state !== "dead"; }
  private tilt(b = this.chest): number { return Math.acos(clamp(1 - 2 * (b.qx * b.qx + b.qz * b.qz), -1, 1)); }
  wake(): void { for (const b of this.parts) if (!b.awake) b.wake(); }
  blame(cause: Cause): void { if (cause.player || this.credit <= 0) this.lastCause = cause; if (cause.player) this.credit = 5; }
  /** Picked up. Being lifted is not a knock-down, so it is not reported as one. */
  lift(by: Tool | "sled" = "grab"): void { this.held = true; this.credit = 5; this.lastCause = { by, player: true }; if (this.state !== "dead") { this.state = "ragdoll"; this.support = 0; this.attack = null; this.timer = 1.2; } this.wake(); }
  /** Go limp for a while. */
  drop(seconds: number, cause: Cause): void { if (this.state === "dead") return; this.blame(cause); const was = this.upright; if (was) this.brace = 1; this.state = "ragdoll"; this.support = 0; this.attack = null; this.timer = was ? seconds : Math.max(this.timer, seconds); this.wake(); if (was) this.yard.downed(this, this.lastCause); }
  die(cause: Cause): void { if (this.state === "dead") return; this.blame(cause); const was = this.upright; this.state = "dead"; this.support = 0; this.life = 0; this.deadFor = 0; this.wake(); if (was) this.yard.downed(this, this.lastCause); }

  /** Hurt one part. Hard hits bruise it, then take it off. */
  hurt(part: number, amount: number, cause: Cause, ix = 0, iy = 0, iz = 0): void {
    const b = this.parts[part]!, spec = PARTS[part]!; this.blame(cause); this.wake(); this.hp[part]! -= amount; this.bruise[part] = clamp(this.bruise[part]! + (amount / spec.hp) * 0.8, 0, 1);
    if (this.attached[part]) this.life -= amount * spec.vital;
    if (amount > 7) { const n = Math.hypot(ix, iy, iz) || 1; this.stain[part] = clamp(this.stain[part]! + amount / 60, 0, 1); this.yard.spray(b.px, b.py, b.pz, ix / n, iy / n + 0.3, iz / n, amount); }
    if (this.hp[part]! <= 0 && part > HIPS && this.joints[part] && !this.joints[part]!.broken) this.detach(part, cause, ix, iy, iz);
    if (this.hp[CHEST]! <= 0 || this.hp[HIPS]! <= 0 || this.life <= 0) this.die(cause);
    else if (this.upright && amount > 4) { if (amount > 22 || part >= 9 || (part === HEAD && amount > 12) || (this.state === "stumble" && amount > 10)) this.drop(rand(1.2, 2.4), cause); else this.stagger(); }
  }
  stagger(hard = 0.5): void { if (!this.upright || this.state === "rise") return; this.state = "stumble"; this.timer = rand(0.5, 1); this.support = Math.min(this.support, 1 - hard); this.attack = null; }

  detach(part: number, cause: Cause, ix = 0, iy = 0, iz = 0): void {
    const j = this.joints[part]; if (!j || j.broken) return; j.cut();
    const chain = PARTS.map((_, i) => i).filter((i) => { let k = i; while (k > 0) { if (k === part) return true; k = PARTS[k]!.parent; } return false; }), old = j.a.group, group = groups++;
    for (const i of chain) if (this.parts[i]!.group === old) this.parts[i]!.regroup(group, i);
    const live = this.attached[part]!; for (const i of chain) this.attached[i] = false;
    const s = Math.sign(PARTS[part]!.at[0]), size = [0, 0, 0.055, 0.052, 0.04, 0.03][part < 3 ? part : ((part - 3) % 3) + 3]! * (part >= 9 ? 1.35 : 1);
    this.stumps.push({ body: j.a, at: j.ra as V3, dir: part === HEAD ? [0, 1, 0] : part === 3 || part === 6 ? [s, 0, 0] : [0, -1, 0], part, size, flow: 3.2 }, { body: j.b, at: j.rb as V3, dir: [0, part === HEAD ? -1 : 1, 0], part, size, flow: 1.4 });
    j.b.push(ix * 0.35 + rand(-2, 2), iy * 0.35 + rand(1, 5), iz * 0.35 + rand(-2, 2)); this.stain[part] = 1; const up = PARTS[part]!.parent; this.stain[up] = Math.max(this.stain[up]!, 0.7); this.yard.popped(this, part, cause); if (!live) return;
    if (part === HEAD) this.die(cause); else if (part >= 9) this.drop(3, cause); else this.life -= 8;
  }
  /** One of the parts hit something, with this closing speed. */
  impact(part: number, speed: number, other: Body, heavy: number, nx: number, ny: number, nz: number): void {
    if (this.sore[part]! > 0 || this.held) return; const machine = other.kind === "machine" || (other.kind === "sled" && other.speed() > 3), limit = machine ? 2.6 : 6.4; if (speed < limit) return; this.sore[part] = 0.25;
    // Hands and feet always land first, so ordinary falls are gentle on them.
    const tip = !machine && PARTS[part]!.vital < 0.3 ? 0.3 : 1, amount = Math.min(machine ? 30 : 24, (speed - limit) * (machine ? 5 : 3.6) * heavy * tip);
    const cause: Cause = this.credit > 0 && !machine ? { ...this.lastCause, player: true } : { by: machine ? (other.kind === "sled" ? "sled" : "machine") : other.kind === "part" ? "dummy" : "fall", player: this.credit > 0 }, b = this.parts[part]!;
    this.yard.sound(amount > 10 ? "crunch" : "thud", b.px, b.py, b.pz, clamp(speed / 14, 0.2, 1)); if (this.upright && speed > limit + 1.5) this.drop(rand(1, 2), cause); this.hurt(part, amount, cause, nx * amount, ny * amount, nz * amount);
  }
  /** A loud thing happened nearby. */
  scare(x: number, z: number): void { if (!this.upright || this.state === "fight" || this.state === "rise" || (this.yard.mode === "hostile" && Math.random() < 0.75)) return; this.state = "panic"; this.timer = rand(2.5, 4.5); this.wake(); this.goal = Math.atan2(this.chest.px - x, this.chest.pz - z) + rand(-0.5, 0.5); }

  private strike(): void {
    const a = this.attack!, y = this.yard, foe = this.foe, c = this.chest; if (!foe) return; const t = foe === "player" ? y.playerBody : foe.chest, dx = t.px - c.px, dz = t.pz - c.pz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; if (d > 1.3 || Math.abs(t.py - c.py) > 1.1) return;
    y.sound(a.type === "punch" ? "punch" : "shove", t.px, t.py, t.pz, 0.7); if (foe === "player") { y.hurtPlayer(a.type === "punch" ? 9 : 6, ux, uz); return; }
    const cause: Cause = { by: "dummy", player: false };
    if (a.type === "punch") { const part = pick([HEAD, HEAD, CHEST, 3, 6]); foe.parts[part]!.push(ux * 24, 8, uz * 24); foe.chest.push(ux * 22, 0, uz * 22); foe.hurt(part, rand(4, 8), cause, ux * 8, 2, uz * 8); }
    else if (a.type === "shove") { foe.chest.push(ux * 95, 14, uz * 95); foe.hips.push(ux * 45, 0, uz * 45); foe.stagger(0.6); foe.blame(cause); }
    else { for (const i of LEG) if (foe.attached[i + 1]) foe.parts[i + 1]!.push(-ux * 24, 12, -uz * 24); foe.chest.push(ux * 50, 0, uz * 50); foe.drop(rand(1, 1.8), cause); }
    if (foe.state === "idle" || foe.state === "wander") { if (y.mode !== "passive" || Math.random() < 0.4) { foe.state = "fight"; foe.foe = this; foe.timer = 6; } else foe.scare(c.px, c.pz); }
  }

  private think(dt: number): void {
    const y = this.yard, c = this.chest; this.timer -= dt; this.cool -= dt; this.speed = 0; this.look = null;
    if (this.state === "rise") { this.rise += dt / 1.35; this.support = lerp(0.35, 1, smooth(this.rise * 1.6)); if (this.rise >= 1) { this.state = "idle"; this.support = 1; this.timer = rand(0.2, 1); this.goal = this.yaw; } return; }
    if (this.state === "stumble") { this.support = Math.min(1, this.support + dt * 0.85); if (this.timer <= 0 && this.support > 0.85 && this.tilt() < 0.5) { this.state = "idle"; this.timer = rand(0.2, 1); this.goal = this.yaw; } return; }
    if (this.state !== "panic" && this.state !== "fight") { // Pick a fight according to the mood of the yard.
      if (y.mode === "hostile" && y.playerUp && y.dummies.filter((o) => o.state === "fight" && o.foe === "player").length < 3) { this.state = "fight"; this.foe = "player"; this.timer = 9; }
      else if (y.mode === "brawl" && this.timer <= 0) { let best: Dummy | null = null, bd = 14; for (const o of y.dummies) if (o !== this && o.alive) { const d = Math.hypot(o.chest.px - c.px, o.chest.pz - c.pz) + (o.upright ? 0 : 6) + rand(3); if (d < bd && Math.abs(o.chest.py - c.py) < 2) { bd = d; best = o; } } if (best) { this.state = "fight"; this.foe = best; this.timer = rand(5, 9); } }
    }
    if (this.state === "fight") {
      const foe = this.foe, t = foe === "player" ? y.playerBody : foe?.chest, gone = !t || (foe === "player" ? !y.playerUp || y.mode === "passive" : !(foe as Dummy).upright); if (gone || this.timer <= 0) { this.state = "idle"; this.foe = null; this.timer = rand(0.3, 1.2); return; }
      const dx = t!.px - c.px, dz = t!.pz - c.pz, d = Math.hypot(dx, dz); this.goal = Math.atan2(dx, dz); this.look = [t!.px, t!.py + 0.5, t!.pz]; if (d > 0.98) this.speed = foe === "player" ? 3.6 : 2.3;
      if (this.attack) { this.attack.t += dt; if (this.attack.t > 0.24 && !this.attack.done) { this.attack.done = true; this.strike(); } if (this.attack.t > 0.5) { this.attack = null; this.cool = foe === "player" ? rand(0.25, 0.8) : rand(0.35, 1.1); } }
      else if (d < 1.22 && this.cool <= 0) { const r = Math.random(), arms = this.attached[5] || this.attached[8]; this.attack = { type: !arms || r > 0.85 ? "trip" : r > 0.62 ? "shove" : "punch", t: 0, side: this.attached[8] && (Math.random() < 0.5 || !this.attached[5]) ? 1 : 0, done: false }; }
    } else if (this.state === "panic") { this.speed = 3.7; if (this.timer <= 0) { this.state = "idle"; this.timer = rand(0.5, 1.5); } }
    else if (this.state === "wander") { this.speed = 1.25; if (this.timer <= 0) { this.state = "idle"; this.timer = rand(1, 3.5); } }
    else { const p = y.playerBody; if (y.playerUp && Math.hypot(p.px - c.px, p.pz - c.pz) < 6) this.look = [p.px, p.py + 0.6, p.pz]; if (this.timer <= 0) { this.state = "wander"; this.timer = rand(2, 5); this.goal = this.yaw + rand(-2, 2); } }
    if (this.speed > 0) { // Turn away from walls and drops.
      const ux = Math.sin(this.goal), uz = Math.cos(this.goal), reach = 0.55 + this.speed * 0.25, feet = this.hips.py - STAND, w = y.world, wall = w.cast(c.px, feet + 0.62, c.pz, ux, 0, uz, reach, LAYER.still) ?? w.cast(c.px, feet + 0.3, c.pz, ux, 0, uz, reach, LAYER.still), fl = w.floor(c.px + ux * reach, c.pz + uz * reach, feet + 0.6);
      if (wall || feet - fl > 1.1) { if (this.state === "panic" && !wall && Math.random() < 0.3) return; this.goal += (Math.sin(this.seed) > 0 ? 1 : -1) * dt * 7; this.speed *= this.state === "fight" ? 0.5 : 0.25; }
    }
  }

  /** The feet: each stands on its spot until the body has moved on, then it steps to where the body will be. */
  private walk(dt: number, floor: number): void {
    const h = this.hips, w = this.yard.world, s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = Math.hypot(h.vx, h.vz), fast = this.state === "stumble" || this.state === "rise", dx = v > 0.05 ? h.vx / v : 0, dz = v > 0.05 ? h.vz / v : 0;
    const len = clamp(0.3 + v * 0.3, 0.3, 1.25), dur = clamp(v > 0.3 ? (0.78 * len) / v : 0.34, 0.2, fast ? 0.26 : 0.4), limp = this.limp();
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]!, o = this.feet[1 - i]!, out = (i ? 1 : -1) * (fast ? 0.15 : v > 2.5 ? 0.075 : 0.105), bx = h.px + c * out, bz = h.pz - s * out, ex = bx - f.x, ez = bz - f.z, behind = ex * dx + ez * dz, aside = Math.hypot(ex - dx * behind, ez - dz * behind), stray = v < 0.25 ? Math.hypot(ex, ez) : 0;
      if (f.t >= 0) {
        f.t += dt / f.for; const ahead = v * f.for * (1 - f.t) + len * 0.46 * clamp(v * 2, 0, 1); f.tx = bx + dx * ahead; f.tz = bz + dz * ahead; const k = smooth(f.t), g = clamp((h.py - 0.3), -50, 1e9);
        if (f.t < 0.9) { const y = w.floor(f.tx, f.tz, g, LAYER.solid); if (Number.isFinite(y) && Math.abs(y - floor) < 0.5) f.ty = y; }
        f.x = lerp(f.fx, f.tx, k); f.z = lerp(f.fz, f.tz, k); f.y = lerp(f.fy, f.ty, k) + Math.sin(Math.PI * clamp(f.t, 0, 1)) * f.lift * (limp === i + 1 ? 0.3 : 1); f.yaw = f.yaw + wrap(this.yaw + (i ? 0.1 : -0.1) - f.yaw) * Math.min(1, dt * 14); if (f.t >= 1) { f.t = -1; f.y = f.ty; this.next = 1 - i; if (v > 0.6) this.yard.sound("tap", f.x, f.y, f.z, clamp(v * 0.06, 0.05, 0.25)); }
        continue;
      }
      const far = Math.hypot(ex, ez), start = v > 0.35 && o.t < 0 && Math.hypot(f.x - o.x, f.z - o.z) < 0.3 && behind > 0.04, due = start || behind > len * 0.44 || aside > 0.17 || stray > (this.state === "fight" ? 0.1 : 0.16) || Math.abs(wrap(this.yaw - f.yaw)) > 0.75, free = o.t < 0 ? this.next === i || far > Math.hypot(h.px - c * out - o.x, h.pz + s * out - o.z) + 0.06 : o.t > (v > 2 ? 0.55 : 0.85);
      if (due && free) { f.t = 0; f.for = dur; f.fx = f.x; f.fy = f.y; f.fz = f.z; f.ty = f.y; f.lift = 0.05 + clamp(v * 0.045, 0, 0.16); }
      if (far > 1.3) { f.x = bx; f.z = bz; f.y = floor; }
    }
  }

  private pose(dt: number): void {
    const t = this.yard.time, limp = this.limp(); let power = this.support;
    if (this.state === "ragdoll") { // Falling: reach for the ground. Lying: almost no strength.
      const fall = this.brace > 0 && this.life > 0; this.brace = Math.max(0, this.brace - dt * (this.hips.vy > -0.4 && this.hips.py - this.floorAt < 0.45 ? 3.5 : 0.55)); power = this.held && this.alive ? 0.13 : this.life > 0 ? (fall ? 0.3 : 0.045) : 0;
    }
    if (this.state === "dead") power = 0;
    for (let i = 1; i < 15; i++) if (this.attached[i]) this.joints[i]!.power(PARTS[i]!.muscle * (i < 9 || !this.upright ? power : this.state === "rise" ? Math.min(1, power * 1.6) : power * (this.feet[i < 12 ? 0 : 1]!.t < 0 ? 0.36 : 0.6)) * (i >= 9 && limp === (i < 12 ? 1 : 2) ? 0.6 : 1)); else if (this.joints[i]) this.joints[i]!.power(0);
    if (power <= 0) return;
    const aim = (i: number, q: Q4): void => { if (this.attached[i]) this.joints[i]!.aim(q[0], q[1], q[2], q[3]); }, arm = (s: number, fore: number, out: number, bend: number, roll = 0): void => { const a = ARM[s]!, k = s ? 1 : -1; aim(a, mul(mul(turnX(-fore), turnZ(k * out)), turnY(-k * roll))); if (this.attached[a + 1]) this.joints[a + 1]!.bend(-bend); aim(a + 2, [0, 0, 0, 1]); };
    if (!this.upright) {
      const c = this.chest, f = turn([c.qx, c.qy, c.qz, c.qw], [0, 0, 1]), k = t * 6 + this.seed, go = Math.hypot(c.vx, c.vz), face = go > 0.6 ? (f[0] * c.vx + f[2] * c.vz) / go : f[1] < 0 ? 1 : -1;
      if (this.brace > 0 && !this.held) { const fw = face > -0.2; aim(HIPS, turnX(fw ? 0.25 : -0.35)); aim(HEAD, turnX(fw ? -0.35 : 0.5)); for (let s = 0; s < 2; s++) { if (fw) arm(s, 1.75 + Math.sin(k + s) * 0.15, 0.3, 0.45); else arm(s, -0.55, 0.75, 0.35); aim(LEG[s]!, turnX(fw ? -0.25 - s * 0.3 : -0.8)); if (this.attached[LEG[s]! + 1]) this.joints[LEG[s]! + 1]!.bend(fw ? 0.5 : 0.9); } return; }
      aim(HIPS, turnX(Math.sin(k * 0.7) * 0.2)); aim(HEAD, turnX(Math.sin(k * 0.6) * 0.3));
      for (let s = 0; s < 2; s++) { arm(s, 0.9 + Math.sin(k + s * 2) * 1.1, 0.6, 0.8 + Math.sin(k * 1.3 + s) * 0.6); aim(LEG[s]!, turnX(-0.45 + Math.sin(k + s * 3) * 0.6)); if (this.attached[LEG[s]! + 1]) this.joints[LEG[s]! + 1]!.bend(0.8 + Math.sin(k * 1.2 + s * 3) * 0.6); }
      return;
    }
    const h = this.hips, hq: Q4 = [h.qx, h.qy, h.qz, h.qw], v = Math.hypot(h.vx, h.vz), breathe = Math.sin(t * 2 + this.seed) * 0.02, rise = this.state === "rise" ? 1 - smooth(this.rise) : 0, away = inv(hq);
    for (let s = 0; s < 2; s++) { // Legs: from the real hip to the spot of the foot.
      const l = LEG[s]!, f = this.feet[s]!, k = s ? 1 : -1, top = h.toWorld(0.095 * k, -0.045, 0) as V3, swing = f.t >= 0 ? f.t : 0, kick = this.attack?.type === "trip" && s === 1 ? Math.sin(clamp((this.attack.t - 0.08) / 0.34, 0, 1) * Math.PI) : 0, heel = swing > 0 ? Math.sin(clamp(swing * 1.6, 0, 1) * Math.PI) * clamp(v * 0.35, 0.1, 0.8) - clamp(swing * 2 - 1.2, 0, 0.8) * clamp(v * 0.25, 0, 0.45) : 0;
      const fw: V3 = [Math.sin(f.yaw), 0, Math.cos(f.yaw)]; let dx = f.x + fw[0] * kick * 0.6 - top[0], dy = f.y + ANKLE + Math.max(0, heel) * 0.09 + kick * 0.42 - top[1], dz = f.z + fw[2] * kick * 0.6 - top[2], d = Math.hypot(dx, dy, dz) || 1; const want = clamp(d, 0.26, UPPER + LOWER - 0.006); dx /= d; dy /= d; dz /= d; d = want;
      const way: V3 = [dx, dy, dz], knee = Math.acos(clamp((UPPER ** 2 + LOWER ** 2 - d * d) / (2 * UPPER * LOWER), -1, 1)), lead = Math.acos(clamp((UPPER ** 2 + d * d - LOWER ** 2) / (2 * UPPER * d), -1, 1)), open: V3 = norm([fw[0] + Math.cos(this.yaw) * 0.12 * k, 0.02, fw[2] - Math.sin(this.yaw) * 0.12 * k]);
      const x = norm(cross(open, way)), up: V3 = [-way[0], -way[1], -way[2]], leg = frame(x, up, cross(x, up)), thigh = mul(leg, turnX(-lead)), bend = Math.PI - knee, shin = mul(thigh, turnX(bend)); aim(l, mul(away, thigh)); if (this.attached[l + 1]) this.joints[l + 1]!.bend(bend); aim(l + 2, mul(inv(shin), mul(turnY(f.yaw), turnX(heel))));
    }
    const fwd = this.lean[0]; aim(HIPS, mul(turnX(-clamp(this.speed * 0.012, 0, 0.05) - rise * 0.35 - fwd * 0.1), turnY(0)));
    // Eyes on whoever is near.
    let gy = 0, gx = 0; if (this.look) { const c = this.chest, to = this.look; gy = clamp(wrap(Math.atan2(to[0] - c.px, to[2] - c.pz) - this.yaw), -1, 1); gx = clamp(-Math.atan2(to[1] - c.py - 0.36, Math.hypot(to[0] - c.px, to[2] - c.pz)), -0.5, 0.5); }
    this.gaze += (gy - this.gaze) * Math.min(1, dt * 5); aim(HEAD, mul(turnY(this.gaze), turnX(gx * 0.8 + breathe - (v > 3 ? 0.1 : 0) - rise * 0.3)));
    for (let s = 0; s < 2; s++) {
      const o = this.feet[1 - s]!, k = s ? 1 : -1; let swing = ((o.x - h.px) * Math.sin(this.yaw) + (o.z - h.pz) * Math.cos(this.yaw)); swing = clamp(swing * (0.75 + v * 0.12), -0.8, 0.9);
      if (this.state === "panic") { arm(s, 2.5 + Math.sin(t * 12 + s * 2) * 0.35, 0.35, 0.45); continue; }
      if (this.state === "stumble") { const q = t * 9 + s * 2.6 + this.seed; arm(s, 0.35 + Math.sin(q) * 0.8 - this.lean[0] * 0.9, 1.05 + Math.cos(q) * 0.3 + this.lean[1] * k * 0.5, 0.55); continue; }
      if (rise > 0.02) { arm(s, lerp(0.25, 0.75, rise), lerp(0.14, 0.42, rise), lerp(0.3, 0.5, rise)); continue; }
      if (this.state === "fight") { const a = this.attack; let fore = 0.85 + Math.sin(t * 5 + s) * 0.06, bend = 2.05, out = 0.12; if (a && a.type !== "trip" && (a.type === "shove" || a.side === s)) { if (a.t < 0.14) { fore = 0.1; bend = 2.2; out = 0.3; } else if (a.t < 0.36) { fore = 1.55; bend = 0.05; out = -0.06; } } arm(s, fore, out, bend, 0.35); continue; }
      arm(s, swing + 0.06, 0.13 + clamp(v * 0.02, 0, 0.08), 0.22 + clamp(v * 0.28, 0, 1.25) + Math.max(0, swing) * 0.35, 0.15);
    }
  }
  /** 0 for sound legs, 1 or 2 for the side that is hurt. */
  limp(): number { for (let s = 0; s < 2; s++) { const l = LEG[s]!; for (let i = l; i < l + 3; i++) if (!this.attached[i] || this.hp[i]! < PARTS[i]!.hp * 0.55) return s + 1; } return 0; }

  private floorAt = 0;
  update(dt: number): void {
    const { chest, hips } = this, w = this.yard.world; this.born += dt; this.credit = Math.max(0, this.credit - dt); for (let i = 0; i < 15; i++) if (this.sore[i]! > 0) this.sore[i]! -= dt;
    for (const s of this.stumps) if (s.flow > 0) { s.flow -= dt; if (Math.random() < dt * 22 && s.body.alive) { const b = s.body, p = b.toWorld(...s.at), d = turn([b.qx, b.qy, b.qz, b.qw], s.dir); this.yard.spray(p[0]!, p[1]!, p[2]!, d[0], d[1] + 0.2, d[2], 2 + s.flow * 2); } }
    const upright = this.upright, solid = this.state !== "ragdoll" && this.state !== "dead", hit = w.floor(hips.px, hips.pz, hips.py - (upright && this.tilt() < 0.7 ? 0.35 : 0), solid ? LAYER.solid : LAYER.still), floor = this.floorAt = Number.isFinite(hit) ? hit : -50, high = hips.py - floor; this.track(floor, high, dt);
    if (this.state === "dead") { this.deadFor += dt; if (chest.awake) this.pose(dt); return; }
    if (this.state === "ragdoll") {
      this.timer -= dt; if (!this.attached[9] || !this.attached[12] || !this.attached[10] || !this.attached[13]) this.life -= dt * 6; if (this.life <= 0) { this.die(this.lastCause); return; }
      const can = this.attached[10] && this.attached[13];
      if (this.timer <= 0 && !this.held && can && high < 1.2 && chest.speed() < 1.3) { // Get up towards the head when face down, towards the feet when on the back.
        this.state = "rise"; this.rise = 0; this.support = 0.35; this.wake(); const f = turn([chest.qx, chest.qy, chest.qz, chest.qw], [0, 0, 1]), k = f[1] < 0.15 ? 1 : -1, ax = (chest.px - hips.px) * k, az = (chest.pz - hips.pz) * k; if (Math.hypot(ax, az) > 0.12) this.yaw = Math.atan2(ax, az); this.goal = this.yaw;
        for (let s = 0; s < 2; s++) { const p = spot(this.yaw, hips.px, floor, hips.pz, [s ? 0.14 : -0.14, 0, s ? 0.1 : -0.06]), e = this.feet[s]!; e.x = e.tx = p[0]; e.y = e.ty = floor; e.z = e.tz = p[2]; e.t = -1; e.yaw = this.yaw; }
      } else if (this.timer <= 0) this.timer = 0.3;
      for (const i of [11, 14]) this.parts[i]!.friction(0.7); this.pose(dt); return;
    }
    if (this.held) { this.drop(1, { by: "grab", player: true }); return; }
    this.think(dt); const tilt = this.tilt(), s = this.support, rising = this.state === "rise", prog = this.rise;
    if (!rising && ((tilt > 1.02 && s > 0.3) || tilt > 1.25 || (high > 1.75 && hips.vy < -3.5))) { this.drop(rand(0.9, 1.8), this.credit > 0 ? this.lastCause : { by: "fall", player: false }); return; }
    if (rising && prog > 0.75 && tilt > 1) { this.stuck++; this.state = "ragdoll"; this.support = 0; this.timer = rand(0.4, 1); return; }
    if (!chest.awake) this.wake(); for (const i of [11, 14]) this.parts[i]!.friction(0.35);
    const limp = this.limp(); this.yaw += clamp(wrap(this.goal - this.yaw), -dt * 5, dt * 5); this.walk(dt, floor);
    // Strings at the body: they carry what the legs cannot, with a limited force, so blows and weight still show.
    if (high < 1.3) {
      let reach = STAND; for (const f of this.feet) if (f.t < 0) { const d = Math.hypot(f.x - hips.px, f.z - hips.pz); reach = Math.min(reach, Math.sqrt(Math.max(0.1, 0.83 ** 2 - Math.max(0, d - 0.095) ** 2)) + ANKLE + 0.045 + f.y - floor); }
      const dip = limp && this.feet[limp - 1]!.t < 0 ? 0.07 : 0, stand = rising ? lerp(0.24, STAND, smooth((prog - 0.22) / 0.78)) : clamp(reach - dip, 0.62, STAND), want = clamp((floor + stand - hips.py) * 11, -2.4, rising ? 1.7 : 2.6), g = 9.81 * dt, strong = (rising ? 24 : 12 + 30 * s) * dt, lift = clamp(want - hips.vy + g, 0, strong + g * 0.4) * MASS * 0.72 * Math.min(1, 0.35 + s);
      hips.push(0, lift * 0.42, 0); chest.push(0, lift * 0.58, 0);
      const speed = this.speed * (limp ? 0.5 : 1), gx = Math.sin(this.yaw) * speed, gz = Math.cos(this.yaw) * speed, mx = (hips.vx * 12 + chest.vx * 18) / 30, mz = (hips.vz * 12 + chest.vz * 18) / 30, ex = gx - mx, ez = gz - mz, e = Math.hypot(ex, ez), max = (this.state === "stumble" ? 4.2 : this.state === "panic" || this.state === "fight" ? 8 : 4.5) * s * dt;
      // Moving much faster than meant to means that something shoved this dummy.
      if (e > 2.6 + speed * 0.6 && this.state !== "stumble" && this.state !== "panic" && !rising) this.stagger(0.45);
      const k = e > max ? max / e : 1; for (const b of [hips, chest]) b.push(ex * k * MASS * 0.5, 0, ez * k * MASS * 0.5);
      // Lean against the movement, to show the arms where to go.
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); this.lean[0] = clamp((mx * fx + mz * fz - speed) * 0.35, -1, 1); this.lean[1] = clamp((mx * fz - mz * fx) * 0.35, -1, 1);
      // Keep the body over the feet when it stands.
      if (this.state !== "stumble" && !rising && speed < 0.1 && this.feet[0]!.t < 0 && this.feet[1]!.t < 0) { const cx = (this.feet[0]!.x + this.feet[1]!.x) / 2 - hips.px, cz = (this.feet[0]!.z + this.feet[1]!.z) / 2 - hips.pz; hips.push(cx * 9 * MASS * dt * s, 0, cz * 9 * MASS * dt * s); }
    }
    const lean = rising ? lerp(0.15, 0.85, 1 - smooth((prog - 0.15) / 0.75)) * (prog < 0.2 ? prog * 5 : 1) : clamp(this.speed * 0.035, 0, 0.13) + (this.state === "fight" ? 0.1 : 0);
    for (const b of [chest, hips]) {
      const q: Q4 = [b.qx, b.qy, b.qz, b.qw], up = turn(q, [0, 1, 0]), f = turn(q, [0, 0, 1]), l = b === chest ? lean : lean * 0.45, ty = Math.cos(l), tx = Math.sin(this.yaw) * Math.sin(l), tz = Math.cos(this.yaw) * Math.sin(l);
      let ex = up[1] * tz - up[2] * ty, ey = up[2] * tx - up[0] * tz, ez = up[0] * ty - up[1] * tx; const turned = clamp(wrap(this.yaw - Math.atan2(f[0], f[2])), -1.2, 1.2) * clamp(up[1] * 1.4, 0, 1); if (up[0] * tx + up[1] * ty + up[2] * tz < 0) { const n = Math.hypot(ex, ey, ez) || 1; ex /= n; ey /= n; ez /= n; } ey += turned;
      const gain = 8 * (0.3 + s), grip = clamp(dt * (rising ? 20 : 34) * s * s, 0, 0.6), dx = (ex * gain - b.wx) * grip, dy = (ey * gain - b.wy) * grip, dz = (ez * gain - b.wz) * grip; b.addSpin(dx, dy, dz);
      // The upper body turns about the hips as one, or its weight would fold it at the waist.
      if (b === chest) for (const i of [CHEST, HEAD, 3, 6]) if (i === CHEST || this.attached[i]) { const o = this.parts[i]!, rx = o.px - hips.px, ry = o.py - hips.py, rz = o.pz - hips.pz; o.addVel((dy * rz - dz * ry) * 0.8, (dz * rx - dx * rz) * 0.5, (dx * ry - dy * rx) * 0.8); }
    }
    for (let i = 0; i < 2; i++) { const f = this.feet[i]!, k = LEG[i]! + 2, b = this.parts[k]!; if (f.t < 0 || !this.attached[k]) continue; const a = b.toWorld(0, 0.04, -0.055), vx = clamp((f.x - a[0]!) * 16, -7, 7), vy = clamp((f.y + ANKLE - a[1]!) * 14, -4, 4), vz = clamp((f.z - a[2]!) * 16, -7, 7), g = clamp(dt * 22 * s, 0, 0.5); b.addVel((vx - b.vx) * g, (vy - b.vy) * g, (vz - b.vz) * g); }
    this.pose(dt);
  }
  /** Start to measure a flight from here, for example when the player lets go. */
  release(): void { const h = this.hips; this.held = false; this.air = { on: true, x: h.px, y: h.py, z: h.pz, top: h.py, time: 0, turned: 0 }; }
  private track(floor: number, high: number, dt: number): void {
    const a = this.air, h = this.hips; if (this.held) { a.on = false; return; } const low = high < (this.upright ? 1.25 : 0.45);
    if (!a.on) { if (low || this.upright) { a.x = h.px; a.y = h.py; a.z = h.pz; if (!low && h.vy > 2) this.drop(1.2, this.lastCause); } if (!low && !this.upright) { a.on = true; a.top = h.py; a.time = 0; a.turned = 0; } return; }
    a.time += dt; a.top = Math.max(a.top, h.py); a.turned += Math.hypot(h.wx, h.wz) * dt; const landed = a.time > 0.12 && (low || !this.chest.awake || (a.time > 0.5 && h.speed() < 0.6));
    if (this.credit > 0) this.yard.flight(this, { rise: a.top - a.y, drop: landed ? a.top - Math.max(floor + 0.2, h.py) : 0, dist: Math.hypot(h.px - a.x, h.pz - a.z), flips: Math.floor(a.turned / 6.28), landed }); if (landed) a.on = false; else if (this.credit > 0) this.credit = Math.max(this.credit, 1.5);
  }
  stainAll(n: number): void { for (let i = 0; i < 15; i++) this.stain[i] = clamp(this.stain[i]! + rand(n), 0, 1); }
  remove(): void { for (const b of this.parts) this.yard.world.remove(b); }
}
