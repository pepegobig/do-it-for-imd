import "./style.css"; import { report } from "./arcade.ts"; import { Sound } from "./audio.ts"; import { LEVELS } from "./levels.ts"; import { BUILD, metres } from "./ships.ts"; import { type GameEvent, MAX_ANGLE, Sim } from "./sim.ts"; import { NIGHTS } from "./sky.ts"; import { QUALITY, type Quality, World } from "./world.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, canvas = $<HTMLCanvasElement>("sea"), box = $("screen"), touch = matchMedia("(pointer: coarse)").matches, n = (v: number) => v.toLocaleString("en-US");
const store = { get: (k: string) => { try { return localStorage.getItem(`storm-watch-${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`storm-watch-${k}`, v); } catch { /* private window */ } } };
type Screen = "load" | "menu" | "play" | "pause" | "end" | "credits";
let screen: Screen = "load", level = Math.min(LEVELS.length - 1, Math.max(0, Number(store.get("night")) || 0)), sim: Sim | null = null, counted = false, aim: number | null = null, pointer: { x: number; y: number } | null = null, held = new Set<string>(), pad = 0, padWas = 0, hinted = 0, over = 0, slow = 0, slowFor = 0;
const sound = new Sound(); let world: World; const dt = 1 / 60;
const go = (s: Screen) => { screen = s; document.body.dataset.screen = s; $("hud").inert = s !== "play"; };

// Notices and small numbers over the sea
let noticeUntil = 0; const notice = (text: string, small = "", seconds = 2.6, bad = false) => { const e = $("notice"); e.textContent = text; if (small) { const s = document.createElement("small"); s.textContent = small; e.append(s); } e.toggleAttribute("data-on", true); e.toggleAttribute("data-bad", bad); noticeUntil = performance.now() + seconds * 1000; };
function point(text: string, a: number, r: number, up: number, gold = false) { const p = world.screen(a, r, up); if (!p.seen) return; const e = document.createElement("span"); e.textContent = text; if (gold) e.className = "gold"; e.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`; e.addEventListener("animationend", () => e.remove()); $("points").append(e); }

const WORDS = ["", "one", "two", "three", "four", "five", "six"], NAMES = { sloop: "a sloop", cutter: "a cutter", galleon: "a galleon", phantom: "a phantom", captain: "the captain" };
function heard(e: GameEvent) {
  if (!sim) return;
  switch (e.type) {
    case "wave": notice(e.n === e.of ? "The last wave" : `Wave ${WORDS[e.n]} of ${WORDS[e.of]}`, e.n === 1 ? (hinted ? LEVELS[level].note : touch ? "Drag to turn the light. Hold it on a ship until it burns." : "Point to turn the light. Hold it on a ship until it burns.") : "", e.n === 1 ? 5 : 2.6); hinted = 1; break;
    case "spawn": if (e.kind === "captain") { notice("The captain", "It dives when the light hurts, and comes up somewhere else.", 4.2, true); sound.moan(0, 0.3); world.jolt(0.35); if (world.night.storm) world.strike(0, 900); } else if (Math.random() < 0.35) sound.moan(Math.random() - 0.5); break;
    case "sink": { const s = e.ship, b = BUILD[s.kind], big = b.scale * (s.kind === "captain" ? 1.5 : 1); point(`+${n(e.points)}`, s.a, s.r, b.high * b.scale * 0.8); world.splash(s.a, s.r, 0.8 * big); world.souls(s.a, s.r, b.tint, big); sound.sink(world.pan(s.a), Math.min(1.5, big)); world.jolt(0.1 * big); if (s.kind === "captain") { slow = 0.25; slowFor = 0.7; notice("The captain is down", "", 3); } break; }
    case "dive": world.splash(e.ship.a, e.ship.r, 2); sound.dive(world.pan(e.ship.a)); notice("It dives", "Watch the sea.", 2.4, true); { const now = sim; setTimeout(() => { if (now === sim && screen === "play") { world.splash(e.ship.a, e.ship.r, 2.4); sound.dive(world.pan(e.ship.a)); world.jolt(0.4); } }, 2250); } break;
    case "crash": world.crash(e.ship.a); sound.crash(world.pan(e.ship.a)); if (e.lamps > 0) notice("On the rocks", `${NAMES[e.ship.kind][0].toUpperCase()}${NAMES[e.ship.kind].slice(1)} got through. ${e.lamps} ${e.lamps === 1 ? "lamp" : "lamps"} left.`, 2.6, true); break;
    case "coin": world.took(e.coin.id); sound.coin(sim.coinsGot); point("+25", e.coin.a, e.coin.r, 8, true); report("coin"); break;
    case "boat": notice("A fishing boat", "Light its way to the green harbour lamps.", 3.6); sound.bell(1); break;
    case "boatGone": notice("The boat is lost", "", 2.2, true); break;
    case "task": report("task"); if (e.kind !== "level") { notice(e.kind === "boat" ? "The boat is home" : "Not one got through", "+200", 2.6); sound.bell(e.kind === "boat" ? 3 : 2); } break;
    case "horn": world.blow(); sound.horn(); break;
    case "hornReady": point("Horn ready", sim.beam, 0.1, 6, true); break;
    case "won": sound.won(); over = 2.6; done(); break;
    case "lost": sound.lost(); over = 2.6; done(); break;
  }
}
/** Tells the arcade once that this round is over. */
function done() { if (!counted) return; counted = false; report("end"); }
const fade = async (work: () => void) => { const v = $("veil"); v.toggleAttribute("data-black", true); v.removeAttribute("data-gone"); await new Promise((r) => setTimeout(r, 300)); work(); await new Promise((r) => setTimeout(r, 90)); v.toggleAttribute("data-gone", true); };
const weather = () => { const w = NIGHTS[LEVELS[level].night]; world.setNight(w); sound.weather({ sea: Math.min(1, w.sea / 1.7), wind: Math.min(1, w.wind / 19), rain: w.rain }); };

function start() {
  sound.start(); sound.click(); done(); world.clear(); sim = null; sim = new Sim(LEVELS[level], (e) => heard(e)); aim = null; over = 0; counted = true; report("start"); lamps(); go("play"); world.at = 1; store.set("night", String(level)); canvas.focus();
  // the first wave was announced while `sim` was not there yet
  heard({ type: "wave", n: 1, of: sim.level.waves.length });
}
function menu() { done(); sim = null; world.clear(); world.at = 0; $("notice").removeAttribute("data-on"); draw("menu"); }
function pause() { if (screen !== "play" || over) return; draw("pause"); sound.sleep(true); }
function resume() { sound.sleep(false); box.replaceChildren(); go("play"); }

const button = (text: string, act: () => void, cls = "go") => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = text; b.addEventListener("click", act); return b; };
const el = (tag: string, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElement => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const best = (i: number) => Number(store.get(`best-${LEVELS[i].id}`)) || 0;
function draw(s: "menu" | "pause" | "end" | "credits") {
  const kids: Node[] = []; if (s !== "pause") $("notice").removeAttribute("data-on");
  if (s === "menu") {
    const list = el("ul", { className: "nights" }); LEVELS.forEach((l, i) => { const input = el("input", { type: "radio", name: "night", value: String(i), checked: i === level }); input.addEventListener("change", () => { level = i; sound.click(); void fade(weather); }); input.addEventListener("keydown", (e) => { if (e.key === "Enter") start(); }); list.append(el("li", {}, el("label", {}, input, el("b", {}, l.name), el("em", {}, best(i) ? n(best(i)) : ""), el("span", {}, l.note)))); });
    kids.push(el("div", { className: "menu" }, el("h1", {}, "Ghost Ships", el("small", {}, "Storm Watch")), el("p", {}, "The dead sail for the rocks tonight. Keep the light on them until they burn."), list, el("div", { className: "acts" }, button("Light the lamp", start), button("Credits", () => draw("credits"), "quiet")), el("p", { className: "keys" }, touch ? "Drag to turn the light. The horn blows every ship back." : "Mouse or arrow keys turn the light. Space sounds the horn. P pauses, M mutes.")));
  } else if (s === "pause") kids.push(el("div", { className: "card" }, el("h2", {}, "Paused"), picture(), el("div", { className: "acts" }, button("Back to the light", resume), button("Start again", () => { sound.sleep(false); start(); box.replaceChildren(); }, "quiet"), button("Choose a night", () => { sound.sleep(false); menu(); }, "quiet"))));
  else if (s === "end" && sim) {
    const won = sim.phase === "won", old = best(level), record = sim.score > old; if (record) store.set(`best-${LEVELS[level].id}`, String(sim.score)); const row = (a: string, b: string) => el("div", {}, el("dt", {}, a), el("dd", {}, b)), last = level === LEVELS.length - 1;
    kids.push(el("div", { className: "card" }, el("h2", {}, won ? "The harbour sleeps" : "The light went out"), el("p", {}, won ? (last ? "The storm is over, and the captain is down there for good." : `${LEVELS[level].name} is over. The next night is waiting.`) : `They reached the rocks in wave ${sim.wave} of ${sim.level.waves.length}.`), el("dl", {}, row("Score", n(sim.score)), row("Ships burned", n(sim.sunk)), row("Coins", n(sim.coinsGot)), row("Tasks", n(sim.tasksDone))), el("p", {}, record && old ? `A new best. It was ${n(old)}.` : record ? "Your first score for this night." : old ? `Your best is ${n(old)}.` : "Tip: turn to the ship that is closest, not to the brightest one."),
      el("div", { className: "acts" }, won && !last ? button("Next night", () => { level++; void fade(() => { weather(); start(); box.replaceChildren(); }); }) : button(won ? "Play it again" : "Try again", () => { start(); box.replaceChildren(); }), button("Choose a night", menu, "quiet"))));
  } else if (s === "credits") kids.push(el("div", { className: "card" }, el("h2", {}, "Credits"), el("div", { className: "fine" }, el("p", {}, "Made for Do It For IMD with GameBuilder and Claude. The rules come from Ghost Ships, a game that the IMD swarm built (MIT license)."), el("p", {}, "Ships, cliffs, rocks, pier, sea marks and surfaces: Poly Haven, public domain (CC0)."), el("p", {}, "Three.js, with a starter from the threejs-game-skills project (MIT). Fonts: IM Fell Double Pica by Igino Marini and Barlow by Jeremy Tribby (OFL)."), el("p", {}, "The sea, the sky, the lighthouse and all sound are made by the game while you play.")), button("Back", () => draw("menu"))));
  box.replaceChildren(...kids); go(s); (box.querySelector<HTMLElement>("input:checked") ?? box.querySelector<HTMLElement>(".go"))?.focus({ preventScroll: true });
}
/** The choice of picture quality, in the pause. */
function picture() { const seg = el("div", { className: "seg", ariaLabel: "Picture quality" }); seg.setAttribute("role", "group"); const show = () => seg.replaceChildren(...(["auto", "low", "medium", "high"] as const).map((q) => { const b = button(q === "auto" ? "Auto picture" : q[0].toUpperCase() + q.slice(1), () => { store.set("quality", q); auto = q === "auto"; if (q !== "auto") world.setQuality(QUALITY[q]); world.draw(0); show(); }, ""); b.setAttribute("aria-pressed", String((store.get("quality") ?? "auto") === q)); return b; })); show(); return seg; }

// The display over the game
let shown = ""; function lamps() { if (!sim) return; const e = $("lamps"); e.replaceChildren(...Array.from({ length: sim.level.lamps }, (_, i) => { const l = document.createElement("i"); l.toggleAttribute("data-out", i >= sim!.lamps); return l; })); e.setAttribute("aria-label", `${sim.lamps} of ${sim.level.lamps} lamps burn`); }
const strip = $<HTMLCanvasElement>("bearing").getContext("2d")!;
function bearing(s: Sim, t: number) {
  const c = strip, W = 1040, H = 104, x = (a: number) => W / 2 + (a / (MAX_ANGLE + 6)) * (W / 2), y = 56; c.clearRect(0, 0, W, H); const w = (s.level.beam.width / 2 / (MAX_ANGLE + 6)) * (W / 2), g = c.createLinearGradient(x(s.beam) - w, 0, x(s.beam) + w, 0); g.addColorStop(0, "rgba(255,190,100,0)"); g.addColorStop(0.5, "rgba(255,190,100,.75)"); g.addColorStop(1, "rgba(255,190,100,0)"); c.fillStyle = g; c.fillRect(x(s.beam) - w, 14, w * 2, 58);
  c.strokeStyle = "rgba(239,228,204,.55)"; c.lineWidth = 2; c.beginPath(); for (let a = -80; a <= 80; a += 10) { const l = a % 40 ? 7 : 14; c.moveTo(x(a), y + 16); c.lineTo(x(a), y + 16 + l); } c.moveTo(x(-80), y + 16); c.lineTo(x(80), y + 16); c.stroke();
  for (const q of s.coins) if (q.age > 0) { c.fillStyle = "#ffcf6b"; c.beginPath(); c.arc(x(q.a), y - 2, 5.5, 0, 7); c.fill(); }
  for (const b of s.boats) if (b.state === "sea") { c.strokeStyle = "#7dffb0"; c.lineWidth = 4; c.beginPath(); c.arc(x(b.a), y - 4, 10, 0, 7); c.stroke(); }
  for (const h of s.ships) { if (h.state !== "sail") continue; const near = 1 - h.r, size = 9 + near * 13, bad = h.r < 0.28; c.globalAlpha = h.kind === "phantom" && h.lit < 0.1 && !bad ? 0.35 : 1; c.fillStyle = bad ? (Math.sin(t * 14) > 0 ? "#ff5a3c" : "#ffb3a1") : h.kind === "captain" ? "#ff7a55" : `#${BUILD[h.kind].tint.toString(16).padStart(6, "0")}`; const q = x(h.a); c.beginPath(); c.moveTo(q - size * 0.72, y - size * 0.75); c.lineTo(q + size * 0.72, y - size * 0.75); c.lineTo(q, y + size * 0.62); c.fill(); c.globalAlpha = 1; }
}
function hud(t: number) {
  if (!sim) return; bearing(sim, t); const key = `${sim.score}|${sim.combo}|${sim.coinsGot}|${sim.tasksDone}|${sim.lamps}|${sim.hornCharge}|${sim.wave}|${sim.shipsLeft}`; if (key === shown) return; const was = shown.split("|"); shown = key;
  $("score").textContent = n(sim.score); $("combo").textContent = sim.combo > 1 ? `×${(1 + (sim.combo - 1) * 0.5).toFixed(1).replace(".0", "")}` : ""; $("coins").textContent = String(sim.coinsGot); $("tasks").textContent = String(sim.tasksDone); $("wave").textContent = `Wave ${sim.wave} of ${sim.level.waves.length}, ${sim.shipsLeft} to go`; if (was[4] !== String(sim.lamps)) lamps();
  const h = $("horn"), full = sim.hornCharge >= sim.level.horn; h.toggleAttribute("data-ready", full); h.setAttribute("aria-label", full ? "Sound the horn" : `Horn, ${sim.level.horn - sim.hornCharge} more ships`); $("charge").style.strokeDasharray = `${(sim.hornCharge / sim.level.horn) * 100} 100`;
}

// Input
const horn = () => { if (screen === "play") sim?.horn(); }, mute = () => { sound.mute(!sound.quiet); store.set("quiet", sound.quiet ? "1" : ""); icons(); };
const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; function icons() { $("mute").innerHTML = svg(sound.quiet ? "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5" : "M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"); $("mute").setAttribute("aria-pressed", String(!sound.quiet)); $("pause").innerHTML = svg("M8.5 5.5v13M15.5 5.5v13"); }
canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) pointer = { x: e.clientX, y: e.clientY }; }); canvas.addEventListener("pointerdown", (e) => { pointer = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); }); for (const t of ["pointerup", "pointercancel"] as const) canvas.addEventListener(t, (e) => { if (e.pointerType !== "mouse") { pointer = null; aim = sim ? sim.beam : null; } });
addEventListener("keydown", (e) => {
  if (e.repeat && e.key === " ") return e.preventDefault(); const k = e.key.toLowerCase(); if (screen === "play") { if (["arrowleft", "arrowright", "a", "d"].includes(k)) { held.add(k); pointer = null; aim = null; e.preventDefault(); } else if (k === " " || k === "h") { horn(); e.preventDefault(); } else if (k === "p" || k === "escape") pause(); else if (k === "r") start(); } else if (screen === "pause" && (k === "p" || k === "escape")) resume(); else if (screen === "credits" && k === "escape") draw("menu"); if (k === "m") mute();
}); addEventListener("keyup", (e) => held.delete(e.key.toLowerCase())); addEventListener("blur", () => { held.clear(); pause(); }); document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); else if (screen !== "pause") sound.sleep(false); });
$("horn").addEventListener("click", horn); $("pause").addEventListener("click", pause); $("mute").addEventListener("click", mute); addEventListener("resize", () => world?.resize()); addEventListener("pagehide", done); canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); pause(); $("loading").textContent = "The graphics card stopped. Please reload the page."; $("veil").removeAttribute("data-gone"); done(); }); document.addEventListener("contextmenu", (e) => e.preventDefault());
function gamepad() {
  const p = [...(navigator.getGamepads?.() ?? [])].find((q) => q?.connected); pad = 0; if (!p) return; const x = p.axes[0] ?? 0, press = p.buttons.reduce((m, b, i) => m | (b.pressed ? 1 << i : 0), 0), fresh = press & ~padWas; padWas = press; if (screen === "play") { pad = Math.abs(x) > 0.18 ? x : p.buttons[14]?.pressed ? -1 : p.buttons[15]?.pressed ? 1 : 0; if (pad) { pointer = null; aim = null; } if (fresh & 0b11) horn(); if (fresh & (1 << 9)) pause(); return; }
  if (screen === "pause" && fresh & (1 << 9)) return resume(); const step = fresh & (1 << 13) || fresh & (1 << 15) ? 1 : fresh & (1 << 12) || fresh & (1 << 14) ? -1 : 0; if (step) { const all = [...box.querySelectorAll<HTMLElement>("input, button, a")], at = all.indexOf(document.activeElement as HTMLElement), next = all[(at + step + all.length) % all.length]; next?.focus(); if (next instanceof HTMLInputElement) next.click(); } if (fresh & 1) { const a = document.activeElement; if (a instanceof HTMLInputElement) start(); else (a as HTMLElement | null)?.click(); }
}

// The clock: the rules always move in steps of a sixtieth of a second, whatever the screen does
let last = 0, owed = 0, auto = true, spent = 0, frames = 0, settle = 0; const ladder: Quality["name"][] = ["low", "medium", "high"];
function step() {
  if (screen === "play" && sim) { if (pointer) aim = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, world.aim(pointer.x, pointer.y))); const turn = (held.has("arrowright") || held.has("d") ? 1 : 0) - (held.has("arrowleft") || held.has("a") ? 1 : 0) || pad; sim.step(dt, { aim, turn }); if (over > 0 && (over -= dt) <= 0) { over = 0; draw("end"); } }
  world.update(dt, sim);
}
function tick(now: number) {
  requestAnimationFrame(tick); const real = Math.min(0.1, (now - last) / 1000); last = now; gamepad(); if (screen === "pause") return; if (slowFor > 0) slowFor -= real; owed += real * (slowFor > 0 ? slow : 1); let steps = 0; while (owed >= dt && steps++ < 6) { step(); owed -= dt; } if (steps > 6) owed = 0;
  world.draw(real); hud(now / 1000); if (noticeUntil && now > noticeUntil) { noticeUntil = 0; $("notice").removeAttribute("data-on"); } const live = sim?.ships.filter((s) => s.state === "sail") ?? []; sound.live(real, live.reduce((m, s) => m + s.lit, 0), sim && !sim.over ? Math.max(0, ...live.map((s) => 1 - s.r / 0.55)) : 0, screen === "play");
  if (auto && !document.hidden) adapt(real);
}
/** Finds the best picture that this device draws smoothly: first fewer pixels, then the simpler quality. */
function adapt(real: number) {
  if ((settle += real) < 1.2) return; spent += real; if (++frames < 45) return; const ms = (spent / frames) * 1000; spent = frames = 0; const i = ladder.indexOf(world.quality.name); if (ms > 24) { if (world.pixels > 0.72) world.tune(world.pixels - (ms > 38 ? 0.24 : 0.12)); else if (i > 0) { world.setQuality(QUALITY[ladder[i - 1]]); settle = 0; } else if (world.pixels > 0.5) world.tune(world.pixels - 0.1); } else if (ms < 14.5 && world.pixels < 1) world.tune(Math.min(1, world.pixels + 0.07));
}

async function boot() {
  try { world = new World(canvas); } catch { $("loading").textContent = "This game needs WebGL 2. Please try another browser, or play the first Ghost Ships."; return; }
  icons(); sound.quiet = store.get("quiet") === "1"; icons(); world.onThunder = (near, wait) => { setTimeout(() => sound.thunder(near), wait * 1000); };
  try { await world.load((p) => { $("progress").style.width = `${Math.round(p * 92)}%`; }); } catch (e) { console.error(e); $("loading").textContent = "The game could not load. Please reload the page."; return; }
  const saved = store.get("quality") as Quality["name"] | "auto" | null, asked = new URLSearchParams(location.search).get("quality") as Quality["name"] | null, first = asked && QUALITY[asked] ? asked : saved && saved !== "auto" && QUALITY[saved] ? saved : null; auto = !first; world.night = NIGHTS[LEVELS[level].night]; world.setQuality(QUALITY[first ?? (touch || Math.min(screen_.width, screen_.height) < 700 ? "low" : navigator.hardwareConcurrency > 4 ? "high" : "medium")]); weather(); await world.warm(); $("progress").style.width = "100%"; draw("menu"); for (let i = 0; i < 60; i++) world.update(dt, null);
  if (location.hash === "#test") Object.assign(window, { watch: { world, sound, get sim() { return sim; }, get screen() { return screen; }, start, step, metres, level: (i: number) => { level = i; weather(); }, hud: () => hud(performance.now() / 1000), aim: (a: number | null) => { aim = a; pointer = null; } } }); else requestAnimationFrame((t) => { last = t; tick(t); }); $("veil").toggleAttribute("data-gone", true);
}
const screen_ = window.screen; void boot();
