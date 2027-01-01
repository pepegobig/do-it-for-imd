// Talks to the arcade (Do It For IMD), or plays a practice round with computer players when there is no arcade. Keep this file as it is.
//   subscribe(fn)   fn(state) now and after every change. README.md explains the state
//   move(side)      "left" or "right". It does nothing while state.ready is false
//   swap()          opens the arcade's swap window. Only while state.arcade is true
import { COOLDOWN_MS, fresh, move as step, playState, roundFor, run } from "./engine.js";

const set = window.SETTINGS, asked = new URLSearchParams(set.choose ? location.search : ""); // only the working page listens to the address. A finished game is one game
export const settings = { ...set, kind: asked.get("kind") ?? set.kind, size: Number(asked.get("size") ?? set.size) };
const listeners = new Set(), arcade = window.GameSwap;
let state = null;
const say = (s) => { state = s; for (const f of listeners) f(s); };
export const subscribe = (f) => { listeners.add(f); if (state) f(state); };
export const swap = () => arcade?.open();
export let move = (side) => { if (state?.ready) arcade.move(side); };

if (arcade) arcade.watch((s) => { if (s.phase) say(s); });
else {
  // Practice: the same rules, with four computer players who mostly do the useful thing.
  const rule = { kind: settings.kind, size: settings.size, win: 1 }, score = { left: 0, right: 0, all: 0, last: 0, none: 0 }, bots = ["Moss", "Pip", "Juno", "Bolt"].map((who, i) => ({ who, i, next: 0 }));
  let round = fresh(rule, 1, Date.now()), feed = [], you = null, holder = null, seen = new Set(), counted = 0;
  const go = (who, side, now) => {
    const r = roundFor(rule, round, now);
    if (!r) return false;
    if (r.no !== round.no || r.start === null) seen = new Set();
    round = step(rule, r, side, now, !seen.has(who)); seen.add(who); holder = who;
    feed = [{ who, side, at: now }, ...feed].slice(0, 8);
    return true;
  };
  const tick = () => {
    const now = Date.now();
    round = run(rule, round, now);
    if (round.start !== null && !round.end) for (const b of bots) if (now > b.next) {
      const s = playState(rule, { round, feed, score, holder, now }, null, now), good = { tug: b.i % 2 ? "right" : "left", boss: s.aim, fires: s.left <= s.right ? "left" : "right", boat: s.right > s.left ? "left" : "right", last: "left", toy: b.i % 2 ? "right" : "left", teams: b.i % 2 ? "right" : "left", goal: s.left <= s.right ? "left" : "right" }[rule.kind];
      b.next = now + 2600 + Math.random() * 2600;
      if (rule.kind === "last" && Math.random() < 0.55) continue;
      go(b.who, Math.random() < 0.72 ? good : good === "left" ? "right" : "left", now);
    }
    if (round.end && counted !== round.no) { counted = round.no; score[round.end.won]++; }
    if (you) you.holds = holder === "You";
    say({ ...playState(rule, { round, feed, score, holder, now }, you, now), pot: null, arcade: false });
  };
  move = (side) => {
    const now = Date.now();
    if (you && now - you.at < COOLDOWN_MS || !go("You", side, now)) return;
    you = { ...(you?.no === round.no ? you : { no: round.no, left: 0, right: 0 }), at: now, holds: true }; you[side]++;
    tick();
  };
  setInterval(tick, 200); tick();
}
