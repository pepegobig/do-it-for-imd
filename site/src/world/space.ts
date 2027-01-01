// The space behind the front page. It knows no wallet and no address: it shows what it gets, and tells the page (../world.tsx) what the visitor does.
import * as THREE from "three";
import type { RallyView } from "../../shared/rally.ts";
import type { Standing } from "../../shared/fidget.ts";
import type { Toys, Turns } from "../../shared/toys.ts";
import { Gadget } from "./fidget.ts";
import { Lens, Mirror } from "./lens.ts";
import { meshes, type Parts } from "./mesh.ts";
import { at, gate, Gong, Spinner, Table } from "./park.ts";
import { Pepe, TALL } from "./pepe.ts";
import { around, DOOR, Entrance, Hall, inward, keep, MID, placeOf, prop, R, rowsFor } from "./room.ts";
import { board, bulbs, canvas, DISPLAY, fit, HAND, type Paint, Plate, round, TEXT } from "./signs.ts";
import { Slot } from "./slot.ts";
import { Sound } from "./sound.ts";
import { Surf, VIEW } from "./surf.ts";
import { Cabin, EYE, LOOK, SEAT } from "./cabin.ts";
import { BAY, Van } from "./van.ts";
import { type Tile, Wall } from "./wall.ts";

/** The places that are always there, and f:<order> for a fidget that a visitor ordered. */
type Fixed = "door" | "table" | "sign" | "gong" | "wave" | "slot" | "van" | "pot" | "game" | "hook" | "kings" | "games";
export type Spot = Fixed | `f:${string}`;
export interface Told {
  /** Somebody pressed something. */
  act: (what: Spot) => void; pick: (tile: Tile | null) => void;
  /** What the pointer is on, in words, and where it is on the screen. */
  hover: (text: string | null, x: number, y: number) => void;
  /** The toy or sign that he stands next to. */
  near: (what: Spot | null) => void; phase: (p: "door" | "walk" | "in") => void; /** He sits in the van, or he is out again. */ seated: (on: boolean) => void; slow: () => void;
}
export interface Numbers { pool: { name: string; have: string }[]; kings: { place: number; who: string; tokens: string }[]; news: string | null }
interface Place { id: Spot; label: string; hit: THREE.Object3D[]; stand: THREE.Vector3; face: THREE.Vector3; reach: number }
const D = Math.PI / 180, ease = (dt: number, k: number) => 1 - Math.exp(-dt * k), smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }, turnTo = (from: number, to: number) => { const d = to - from; return d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI; };
const LABEL: Record<Fixed, string> = { door: "Turn the knob", table: "Hit the ball, it's free", sign: "Spin the sign, it's free", gong: "Hit the gong, it's free", wave: "Send Adam surfing, it's free", slot: "Pull the lever, it's free", van: "Climb into the van", pot: "What the pot holds, and how to donate", game: "Commission a game", hook: "Commission fidget game", kings: "The leaderboard", games: "The wall of games" };

const UNDER = -40; // the inside of the van is a room of its own, far below the floor
const BODY = 0.34; // how wide he is, from his middle
export class Space {
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(40, 1, 0.16, 140); private lens: Lens; private mirror = new Mirror(); private told: Told; private calm: boolean; readonly sound = new Sound(); private el: HTMLCanvasElement;
  private parts: Parts = {}; private pepe!: Pepe; private entrance!: Entrance; private hall: Hall | null = null; private wall: Wall | null = null; private table: Table | null = null; private spinner: Spinner | null = null; private gong: Gong | null = null; private surf: Surf | null = null; private slot: Slot | null = null; private van: Van | null = null; private stands: { job: string; gadget: Gadget; plate: Plate; at: THREE.Vector3 }[] = []; private rows = 1; private cabin: Cabin | null = null; /** The way into the van and out again, in seconds. */ private ride: { t: number; into: boolean } | null = null; private seated = false; private glance = { yaw: 0, pitch: 0 }; private potSign: Paint = canvas(1024, 768); private kingSign: Paint = canvas(1024, 600); private runs: ((t: number) => void)[] = []; private places: Place[] = []; private blocks: [number, number, number][] = [];
  private spot: THREE.SpotLight; private sun: THREE.HemisphereLight; private t = 0; private last = 0; private frame = 0; private raf = 0; private dead = false; private low: boolean;
  private mode: "door" | "walk" | "in" = "door"; private walked = 0; private at = new THREE.Vector3(-0.34, 0, 3.4); private heading = 0; private target: THREE.Vector3 | null = null; private then: (() => void) | null = null; private face: number | null = null; private keys = new Set<string>(); private yaw = 0; private pitch = 0.14; private wantYaw: number | null = null; private far = 4.7; private drag: { x: number; y: number; id: number; moved: number } | null = null; private mouse = new THREE.Vector2(0, 0); private seen = false; private pointer = { x: 0, y: 0, on: false }; private over: Place | Tile | null = null; private look: { deg: number; y: number; big: boolean; k: number } | null = null; private pos = new THREE.Vector3(); private aim = new THREE.Vector3(); private near: Spot | null = null; private lookBack = 5; private foot = 0; private hello = 0;
  private scale = 1; private spent = 0; private frames = 0; private quality = 2; private hallReady: Promise<void> | null = null; private lights: { l: THREE.PointLight; power: number }[] = []; private numbers: Numbers | null = null; private flash = 0;
  constructor(el: HTMLCanvasElement, told: Told, calm: boolean) {
    this.el = el; this.told = told; this.calm = calm; const small = Math.min(screen.width, screen.height) < 700 || matchMedia("(pointer: coarse)").matches; this.low = small || (navigator.hardwareConcurrency || 4) < 4;
    this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: "high-performance", depth: false, stencil: false }); this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.autoClear = false; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.lens = new Lens(this.low ? 2 : 4); this.scene.background = new THREE.Color(0x020206); this.camera.layers.enable(3); this.camera.layers.enable(4);
    this.sun = new THREE.HemisphereLight(0x8f9cff, 0x2a1c30, 0.42); this.spot = new THREE.SpotLight(0xffe9d2, 60, 26, 0.52, 0.75, 1.7); this.spot.castShadow = true; this.spot.shadow.mapSize.set(this.low ? 512 : 1024, this.low ? 512 : 1024); this.spot.shadow.camera.near = 1; this.spot.shadow.camera.far = 16; this.spot.shadow.bias = -0.0006; this.spot.shadow.radius = 5; this.scene.add(this.sun, this.spot, this.spot.target);
    // what metal reflects: a dark room with a few coloured lights
    const env = new THREE.Scene(); env.background = new THREE.Color(0x0a0a12); for (const [c, x, y, z, w, h] of [[0xff4a9c, 0, 3, -5, 6, 1], [0xffc98a, -5, 4, 1, 1, 5], [0xbfd8ff, 5, 2, 0, 1, 6], [0xffffff, 0, 6, 2, 5, 1]] as const) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(5) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); } const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(env, 0.03).texture; this.scene.environmentIntensity = 0.32; pm.dispose();
    this.resize(); this.listen();
  }
  async start(inside: boolean, gold: boolean) {
    const [parts, entrance] = await Promise.all([meshes("/world/pepe.bin"), Entrance.make(this.mirror)]); if (this.dead) return; this.parts = parts; this.entrance = entrance; this.scene.add(entrance.root); entrance.golden(gold); this.pepe = new Pepe(parts); this.scene.add(this.pepe.root);
    void prop("metal_trash_can").then((can) => { can.position.set(-3.7, 0, 0.75); can.rotation.y = 0.4; this.scene.add(can); this.outside.push(can); can.visible = this.mode === "door"; }).catch(() => {});
    this.places.push({ id: "door", label: LABEL.door, hit: entrance.hit, stand: new THREE.Vector3(0.1, 0, 1.2), face: new THREE.Vector3(0, 0, 0), reach: 9 }); this.last = performance.now(); if (inside) this.land(); if (location.hash !== "#test") this.raf = requestAnimationFrame(this.tick); // the tests move the clock themselves
  }
  private outside: THREE.Object3D[] = [];
  get ready() { return !!this.hall; }
  /** Builds the hall and everything in it, while the visitor still looks at the door. */
  furnish(rows: { top: Tile[]; fresh: Tile[]; all: Tile[] }, fidgets: Promise<Standing[]>) {
    return (this.hallReady ??= (async () => {
      while (!this.entrance && !this.dead) await new Promise((ok) => setTimeout(ok, 40)); // the two at the table are made of the same parts as he is
      await document.fonts.load(`40px ${DISPLAY}`).catch(() => {}); await Promise.all([document.fonts.load(`40px ${HAND}`), document.fonts.load(`600 40px ${TEXT}`)]).catch(() => {});
      const park = await fidgets; this.rows = rowsFor(park.length); const [hall, adam] = await Promise.all([Hall.make(this.mirror, !this.low, this.rows), meshes("/world/adam.bin")]); if (this.dead) return; const add = <T extends THREE.Object3D>(o: T) => { hall.root.add(o); return o; }, place = (id: Spot, hit: THREE.Object3D[], stand: THREE.Vector3, face: THREE.Vector3, reach = 2.8, label = LABEL[id as Fixed]) => this.places.push({ id, label, hit, stand, face, reach });
      const front = (o: THREE.Object3D, z: number, x = 0) => new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), o.rotation.y).add(o.position);
      this.wall = new Wall(this.renderer, rows, this.low); add(this.wall.root); place("games", [], around(58, 8.6), around(58, R), 0);
      const g = gate(); at(g.root, -7.2, -11.6, 0.34); g.root.scale.setScalar(0.88); add(g.root); const pink = new THREE.PointLight(0x7dff6b, 40, 13, 1.8); pink.position.set(-6.4, 3.4, -9.2); add(pink);
      this.table = new Table(this.parts); at(this.table.root, -9.7, -16.4, 0.36); add(this.table.root); this.table.pock = (h) => this.sound.pock(h); place("table", this.table.hit, front(this.table.root, 2.2), this.table.root.position, 3.4);
      this.spinner = new Spinner(); at(this.spinner.root, -4.7, -16.2, 0.2); add(this.spinner.root); this.spinner.tick = () => { if (this.at.distanceTo(this.spinner!.root.position) < 9) this.sound.tick(); }; place("sign", this.spinner.hit, front(this.spinner.root, 1.75), this.spinner.root.position);
      this.gong = new Gong(); at(this.gong.root, -8.3, -31.2, 0.3); add(this.gong.root); this.gong.ring = () => { this.sound.gong(); this.flash = 0.35; this.pepe.jump(); }; place("gong", this.gong.hit, front(this.gong.root, 1.8), this.gong.root.position);
      const sea = around(VIEW.deg, R * Math.cos(VIEW.half * D)); this.surf = new Surf(adam, !this.low); at(this.surf.root, sea.x, sea.z, inward(VIEW.deg)); add(this.surf.root); this.surf.splash = () => this.sound.splash(); const aside = innerWidth < innerHeight ? -0.9 : -2.4; place("wave", this.surf.hit, front(this.surf.root, 5.4, aside), front(this.surf.root, 0, aside), 8.4); /* he stands a little to the left, so that he does not hide the surfer */
      this.slot = new Slot(); at(this.slot.root, -13.4, -30.2, 0.62); add(this.slot.root); const by = () => this.at.distanceTo(this.slot!.root.position) < 11; this.slot.on = { pull: () => { if (by()) this.sound.lever(); }, tick: () => { if (by()) this.sound.reel(); }, stop: (i) => { if (by()) this.sound.stop(i); }, rugged: (mine) => { const falls = mine && this.at.distanceTo(front(this.slot!.root, 2.25)) < 1.5; if (by()) this.sound.rugged(falls); if (falls) this.pepe.fall(); } }; place("slot", this.slot.hit, front(this.slot.root, 2.25), this.slot.root.position, 3.6); this.runs.push((t) => this.slot!.lights(t));
      const bay = around(BAY.deg, R * Math.cos(BAY.half * D)); this.van = new Van(hall.brick); at(this.van.root, bay.x, bay.z, inward(BAY.deg)); add(this.van.root); place("van", this.van.hit, front(this.van.root, 1.75, innerWidth < innerHeight ? -0.5 : -1), front(this.van.root, -1, innerWidth < innerHeight ? -0.5 : -1), 4.4); /* he stands beside the door, so that one sees into it */ this.runs.push((t) => this.van!.lights(t)); this.cabin = new Cabin(!this.low); this.cabin.root.position.y = UNDER; this.cabin.root.visible = false; this.scene.add(this.cabin.root);
      const pot = board(2.7, 2.02, 1.3, this.potSign, { lit: 0.62, back: 0x8d979c }); at(pot.root, 3.5, -11.6, -0.16); add(pot.root); place("pot", [pot.face], front(pot.root, 2.6), pot.root.position, 3.4);
      const marquee = (id: "game" | "hook", lines: [string, string], x: number, z: number, turn: number, color: number, ink: string, bg: string, hands: string) => {
        const p = canvas(1024, 600), b = board(3.3, 1.93, 1.15, p, { lit: 0.85, back: 0x26282e, edge: 0.12 }); p.draw((c, w, h) => { c.fillStyle = bg; round(c, 0, 0, w, h, 34); c.fill(); c.strokeStyle = ink; c.lineWidth = 8; round(c, 30, 30, w - 60, h - 60, 22); c.stroke(); c.fillStyle = ink; c.textAlign = "center"; fit(c, lines[0], DISPLAY, 92, w - 150); c.fillText(lines[0], w / 2, 205); fit(c, lines[1], DISPLAY, 150, w - 150); c.fillText(lines[1], w / 2, 360); fit(c, hands, HAND, 50, w - 150); c.fillText(hands, w / 2, 480); });
        const l = bulbs(3.44, 2.07, 1.15 + 1.93 / 2, color); b.root.add(l.mesh); this.runs.push(l.run); at(b.root, x, z, turn); add(b.root); const aside = id === "hook" ? -0.95 : 0; place(id, [b.face], front(b.root, 2.4, aside), front(b.root, 0, aside)); return b; }; // a mast of the light strings would stand in front of the pink sign
      marquee("game", ["Commission", "a game"], 7.6, -13.4, -0.5, 0xffd27a, "#1a1206", "#ffb64d", "play to earn, built by the swarm"); marquee("hook", ["Commission", "fidget game"], -4.3, -24, 0.14, 0xff9cc8, "#1d0714", "#ff6fa8", "v4hook swap game");
      const kings = board(4.6, 2.7, 1.1, this.kingSign, { lit: 0.8, back: 0x2a2d33 }); kings.root.position.copy(around(-3, 15.6)); kings.root.rotation.y = inward(-3); add(kings.root); place("kings", [kings.face], front(kings.root, 2.8), kings.root.position, 3.4);
      this.blocks = [[-9.7, -16.4, 1.75], [-4.7, -16.2, 0.65], [-8.3, -31.2, 1.35], [-13.4, -30.2, 1.5], [3.5, -11.6, 0.8], [7.6, -13.4, 0.95], [-4.3, -24, 0.95], [kings.root.position.x, kings.root.position.z, 1.4], [-3.2, -9.5, 0.3], [-3.2, -18.5, 0.3], [-3.2, -27.5, 0.3]];
      for (const [i, s] of park.entries()) { // one that cannot be drawn is left out, and the others still stand
        try { const g = new Gadget(s.fidget, !this.low), { deg, r } = placeOf(i), plate = new Plate(0.62), q = around(deg, r); g.root.position.copy(q); g.root.rotation.y = inward(deg); g.root.traverse((o) => o.layers.set(4)); plate.root.position.set(1.22, 0, 1.28); plate.root.rotation.y = -0.32; g.root.add(plate.root); add(g.root); g.hear = (n) => { if (this.at.distanceTo(q) < 8) this.sound.note(n); }; this.stands.push({ job: s.job, gadget: g, plate, at: q }); place(`f:${s.job}`, [g.touch], front(g.root, 2.2, -1.15), front(g.root, 0, -1.15), 3, `${s.fidget.button}, it's free`); /* he stops a step to the left, so that he does not hide it */ this.blocks.push([q.x, q.z, 1.15]); await new Promise((ok) => setTimeout(ok, 0)); } catch (e) { console.warn("a fidget was left out", s.job, e); }
      }
      // light: the wall shines into the room, and the park has warm lamps
      for (const [deg, r] of [[45, 13], [98, 13]] as const) { const l = new THREE.PointLight(0xbcd2ff, 95, 24, 1.7); l.position.copy(around(deg, r, 4.6)); add(l); } for (const [x, z, p] of [[-10.6, -12.4, 130], [-9, -24, 110]] as const) { const l = new THREE.PointLight(0xffd6a4, p, 21, 1.65); l.position.set(x, 5, z); add(l); }
      const furniture = async () => { const [lamp, bench, box, radio, ball, gnome] = await Promise.all([prop("street_lamp_01", !this.low), prop("painted_wooden_bench"), prop("planter_box_02"), prop("boombox"), prop("football"), prop("garden_gnome")]); if (this.dead) return; const put = (o: THREE.Object3D, x: number, z: number, turn = 0, s = 1, y = 0.05) => { const q = o.clone(); q.position.set(x, y, z); q.rotation.y = turn; q.scale.setScalar(s); add(q); return q; };
        for (const [x, z, a] of [[-17.7, -14.9, 1.2], [-10.9, -32.9, 0.2], [-6.3, -27.4, 0.4]] as const) { put(lamp, x, z, a, 0.98); const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.8, 1.8) })); b.position.set(x, 3.55, z); b.visible = false; add(b); this.blocks.push([x, z, 0.35]); }
        put(bench, -14.9, -16.9, -2.5, 1.15); put(box, -3.9, -7.4, 0.2, 1.1);  put(radio, -15.3, -16.6, 0.7, 0.85, 0.55); put(ball, -6.4, -17.4, 0.5, 1); put(gnome, -4.2, -26.6, 0.9, 1.5); this.blocks.push([-14.9, -16.9, 0.8]); };
      await Promise.race([furniture().catch(() => {}), new Promise((ok) => setTimeout(ok, 6000))]); if (this.dead) return;
      // The lamps belong to the whole scene from now on, but they are dark until he walks in. So their number never changes, and no shader has to be made again.
      hall.root.updateMatrixWorld(true); const lamps: THREE.PointLight[] = []; hall.root.traverse((o) => { if (o instanceof THREE.PointLight) lamps.push(o); }); for (const l of lamps) { this.lights.push({ l, power: l.intensity }); l.intensity = 0; this.scene.attach(l); }
      hall.root.visible = false; this.scene.add(hall.root); this.potSign.draw(() => {}); if (this.numbers) this.count(this.numbers, true);
      // everything the graphics card needs is made ready while the visitor still looks at the door
      const maps = new Set<THREE.Texture>(); hall.root.traverse((o) => { const m = (o as THREE.Mesh).material; for (const q of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(q)) if (v instanceof THREE.Texture && !v.isRenderTargetTexture) maps.add(v); });
      await Promise.race([this.renderer.compileAsync(this.scene, this.camera).catch(() => {}), new Promise((ok) => setTimeout(ok, 9000))]); for (const v of maps) { if (this.dead) return; this.renderer.initTexture(v); await new Promise((ok) => setTimeout(ok, 8)); } this.hall = hall;
    })());
  }
  /** New numbers for the signs. */
  count(n: Numbers, now = false) {
    this.numbers = n; if (!this.hall && !now) return;
    this.potSign.draw((c, w, h) => { c.fillStyle = "#e9eef0"; round(c, 0, 0, w, h, 60); c.fill(); c.fillStyle = "#06613c"; round(c, 12, 12, w - 24, h - 24, 50); c.fill(); c.strokeStyle = "#e9eef0"; c.lineWidth = 7; round(c, 28, 28, w - 56, h - 56, 38); c.stroke(); c.fillStyle = "#fff"; c.textAlign = "left"; c.font = `68px ${DISPLAY}`; c.fillText("In the pot now", 70, 130); c.fillStyle = "#ffcf3f"; round(c, 72, 156, w - 144, 6, 3); c.fill();
      n.pool.forEach((p, i) => { const y = 252 + i * 98; c.fillStyle = "#fff"; c.textAlign = "left"; c.font = `600 60px ${TEXT}`; c.fillText(p.name, 72, y); c.textAlign = "right"; c.font = `70px ${DISPLAY}`; c.fillText(p.have, w - 72, y + 4); }); c.fillStyle = "#ffcf3f"; round(c, 56, h - 140, w - 112, 88, 24); c.fill(); c.fillStyle = "#14200f"; c.textAlign = "center"; fit(c, "No time to play? Donate >", DISPLAY, 50, w - 160); c.fillText("No time to play? Donate >", w / 2, h - 78); });
    this.kingSign.draw((c, w, h) => { c.fillStyle = "#101318"; round(c, 0, 0, w, h, 36); c.fill(); c.strokeStyle = "#ffb64d"; c.lineWidth = 8; round(c, 16, 16, w - 32, h - 32, 26); c.stroke(); c.fillStyle = "#ffb64d"; c.beginPath(); [[0, 60], [-8, 6], [26, 28], [48, -8], [70, 28], [104, 6], [96, 60]].forEach(([a, b], i) => (i ? c.lineTo(72 + a!, 62 + b!) : c.moveTo(72 + a!, 62 + b!))); c.fill(); c.fillStyle = "#fff"; c.textAlign = "left"; c.font = `66px ${DISPLAY}`; c.fillText("Kings this week", 206, 122);
      if (!n.kings.length) { c.font = `600 44px ${TEXT}`; c.fillStyle = "#aeb9bf"; c.fillText("All crowns are free. Take one.", 70, 280); } n.kings.slice(0, 3).forEach((k, i) => { const y = 232 + i * 92; c.textAlign = "left"; c.fillStyle = "#ff8a5e"; c.font = `56px ${DISPLAY}`; c.fillText(String(k.place), 70, y); c.fillStyle = "#fff"; c.font = `600 52px ${TEXT}`; c.fillText(k.who, 136, y); c.textAlign = "right"; c.font = `54px ${DISPLAY}`; c.fillText(k.tokens, w - 70, y); }); if (n.news) { c.textAlign = "left"; c.fillStyle = "#8dffb5"; fit(c, n.news, TEXT, 38, w - 140); c.fillText(n.news, 70, h - 56); } });
  }
  set rally(v: { r: RallyView; ahead: number } | null) { if (this.table) this.table.rally = v; this.waiting.rally = v; }
  set toys(t: Toys | null) { if (this.spinner) this.spinner.toys = t; if (this.gong) this.gong.toys = t; if (this.surf) this.surf.toys = t; if (this.slot) this.slot.toys = t; this.waiting.toys = t; }
  private waiting: { rally: { r: RallyView; ahead: number } | null; toys: Toys | null; turns: Turns } = { rally: null, toys: null, turns: {} };
  /** Who presses the fidgets of visitors, and how often. */
  set fidgets(t: Turns) { this.waiting.turns = t; for (const s of this.stands) { const v = t[s.job], on = !!v?.on; s.gadget.busy = on; s.plate.say(s.gadget.fidget.name, on ? `${v!.on!.who} presses it` : v?.n ? `${v.n.toLocaleString("en-US")} ${v.n === 1 ? "press" : "presses"}${v.last ? `, last: ${v.last.who}` : ""}` : "Nobody has pressed it yet", on ? "#ff9cc2" : "#ffcf6b"); } }
  /** What stands on the button of a fidget, and what it is called. */
  about(id: Spot) { const f = this.stands.find((s) => `f:${s.job}` === id)?.gadget.fidget; return f ? { name: f.name, button: f.button } : null; }
  get canHit() { return !!this.table?.free; }

  // What the page asks for
  say(seconds: number) { this.pepe.talking = seconds; this.sound.talk(); }
  golden(on: boolean) { this.entrance?.golden(on); }
  /** The knob turns, the door opens, and he walks in. */
  async enter() {
    if (this.mode !== "door") return; this.mode = "walk"; this.told.phase("walk"); this.walked = 0; this.sound.start(); this.sound.knob(); this.entrance.turn = 0.001; this.pepe.reach = 1; this.pepe.gaze.yaw = 0;
    while (!this.hall && !this.dead) await new Promise((ok) => setTimeout(ok, 80)); if (this.dead) return; this.hall!.root.visible = true; this.walked = 0.0001; this.sound.door(this.entrance.gold); this.sound.inside();
  }
  /** Straight into the hall, for somebody who comes back from a game. */
  private land() { this.mode = "in"; this.at.set(0.2, 0, -5.4); this.entrance.before = false; for (const o of this.outside) o.visible = false; this.yaw = 0; this.told.phase("in"); void (async () => { while (!this.hall && !this.dead) await new Promise((ok) => setTimeout(ok, 80)); if (this.hall) this.hall.root.visible = true; })(); }
  /** Moves the toy at once. The swap comes after it. */
  play(what: "table" | "sign" | "gong" | "wave" | "slot" | `f:${string}`) { this.stands.find((s) => `f:${s.job}` === what)?.gadget.press(); if (what === "table") this.table?.swing(); if (what === "sign") { this.spinner?.push(); this.sound.whoosh(); } if (what === "gong") this.gong?.hitIt(); if (what === "wave") { this.surf?.send(); this.pepe.cheer = 0.8; this.pepe.jump(); this.sound.whoosh(); } if (what === "slot") this.slot?.pull(); this.pepe.swing(); }
  cheer() { this.pepe.cheer = 1; this.pepe.jump(); this.sound.good(); }
  /** Walks to a place and looks at it. */
  visit(id: Spot, act = false) { const p = this.places.find((q) => q.id === id); if (!p || this.mode !== "in") return; this.leave(); this.told.pick(null); const go = p.face.clone().sub(p.stand), yaw = Math.atan2(-go.x, -go.z); this.walk(p.stand.clone(), () => { this.face = yaw; if (act) this.told.act(id); }); this.wantYaw = yaw; if (id === "games") { this.pitch = -0.17; this.far = Math.max(this.far, 6.2); } else if (id === "wave") { this.pitch = -0.13; this.far = 4.6; } else if (id?.startsWith("f:")) { this.pitch = 0.07; this.far = 4.3; } else if (id === "van") { this.pitch = -0.17; this.far = 5.5; } else if (id === "slot") { this.pitch = -0.02; this.far = Math.max(this.far, 5.2); } else if (this.pitch < 0) this.pitch = 0.14; }
  /** Into the van: the door slides, he climbs in, and in the dark the place changes. */
  climb(into: boolean) { if (this.ride || this.seated === into || this.mode !== "in" || !this.van) return; this.ride = { t: 0, into }; this.leave(); this.told.pick(null); this.target = this.then = null; this.keys.clear(); this.glance = { yaw: 0, pitch: 0 }; this.van.open = 1; this.sound.knob(); }
  private riding(dt: number) {
    const r = this.ride!, was = r.t; r.t += dt; const at = (s: number) => was < s && r.t >= s, v = this.van!, dark = this.lens.last.uniforms["dim"]!, [swap, end] = r.into ? [1.5, 2.1] : [0.4, 1.1];
    if (r.into && r.t < swap) { const door = new THREE.Vector3(0.2, 0, -0.35).applyMatrix4(v.root.matrixWorld).setY(0); if (r.t > 0.45) { const d = door.sub(this.at), far = d.length(); if (far > 0.05) { this.at.addScaledVector(d, Math.min(1, (dt * 1.9) / far)); this.heading += turnTo(this.heading, Math.atan2(-d.x, -d.z)) * ease(dt, 10); this.pepe.speed = 1.9; } } if (at(0.95)) this.pepe.jump(); }
    dark.value = r.t < swap ? Math.max(0, Math.min(1, (r.t - swap + 0.38) / 0.34)) : Math.max(0, 1 - (r.t - swap) / (end - swap));
    if (at(swap)) { this.seated = r.into; this.cabin!.root.visible = r.into; this.hall!.root.visible = this.entrance.root.visible = !r.into; this.pepe.sit = r.into ? 1 : 0; this.pepe.speed = 0; this.frame = 0; this.near = null; this.told.near(null); this.told.seated(r.into); this.sound.indoors(r.into); if (r.into) this.sound.slide(false); else { const p = this.places.find((q) => q.id === "van")!, go = p.face.clone().sub(p.stand); this.at.copy(p.stand); this.yaw = Math.atan2(-go.x, -go.z); this.heading = this.yaw + Math.PI; this.face = null; this.pitch = -0.17; this.far = 5.5; } } // he comes out and looks into the room
    if (r.t >= end) { this.ride = null; dark.value = 0; }
  }
  leave() { this.look = null; if (this.wall) this.wall.hover = null; }
  show(tile: Tile) { const p = this.wall?.place(tile); if (!p) return; this.look = { ...p, k: 0 }; this.wall!.hover = tile; this.sound.soft(); this.walk(around(p.deg, R - 7.5), () => { this.face = -p.deg * D; }); }
  private walk(to: THREE.Vector3, then: (() => void) | null = null) { this.target = this.free(to.setY(0)); this.then = then; this.face = null; this.closest = 1e9; this.stuck = 0; }
  /** The nearest place where he can stand. A goal inside a table or a post would let him walk on the spot. */
  private free(p: THREE.Vector3) { const away = (x: number, z: number, least: number) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); if (d < least) { const k = d > 0.01 ? least / d : 0; p.set(k ? x + dx * k : x, 0, k ? z + dz * k : z + least); } }; for (let i = 0; i < 3; i++) for (const [x, z, r] of this.blocks) away(x, z, r + BODY + 0.05); keep(p, 1.75, this.rows); if (Math.hypot(p.x - MID.x, p.z - MID.z) < R) p.z = Math.min(-1.55, p.z); return p; }
  private closest = 1e9; private stuck = 0;

  // Input
  private off: (() => void)[] = [];
  private listen() {
    const on = <K extends keyof WindowEventMap>(where: Window | HTMLElement, type: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { where.addEventListener(type, f as EventListener, o); this.off.push(() => where.removeEventListener(type, f as EventListener, o)); };
    on(this.el, "pointerdown", (e) => { this.sound.start(); this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: 0 }; this.pointer = { x: e.clientX, y: e.clientY, on: e.pointerType === "mouse" }; this.el.setPointerCapture(e.pointerId); this.el.focus({ preventScroll: true }); });
    on(this.el, "pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, on: e.pointerType === "mouse" }; this.mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); this.seen = false; const d = this.drag; if (!d || d.id !== e.pointerId) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY; if (d.moved > 7 && this.seated) { this.glance.yaw = Math.max(-1.25, Math.min(1.25, this.glance.yaw + dx * 0.004)); this.glance.pitch = Math.max(-0.5, Math.min(0.55, this.glance.pitch + dy * 0.003)); return; } if (d.moved > 7 && this.mode === "in") { const k = e.pointerType === "mouse" ? 0.0042 : 0.0062; this.yaw += dx * k; this.pitch = Math.max(-0.95, Math.min(0.85, this.pitch + dy * k * 0.8)); this.wantYaw = null; if (this.look && d.moved > 40) { this.leave(); this.told.pick(null); } } });
    on(this.el, "pointerup", (e) => { const d = this.drag; this.drag = null; if (d && d.moved <= 7) this.tap(e.clientX, e.clientY); }); on(this.el, "pointercancel", () => { this.drag = null; }); on(this.el, "wheel", (e) => { e.preventDefault(); this.far = Math.max(2.6, Math.min(8.5, this.far + e.deltaY * 0.004)); }, { passive: false }); on(this.el, "pointerleave", () => { this.pointer.on = false; });
    on(window, "keydown", (e) => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return; const k = e.key.toLowerCase(); if (this.seated || this.ride) { if (this.seated && ["escape", "e", "s", "arrowdown"].includes(k) && !e.repeat) { e.preventDefault(); this.climb(false); } return; } const free = e.target === this.el || e.target === document.body; if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k) && this.mode === "in") { this.keys.add(k); if (k !== "shift") { this.target = this.then = this.face = null; if (this.look) { this.leave(); this.told.pick(null); } } if (k.startsWith("arrow")) e.preventDefault(); } else if (free && !e.repeat && (k === "e" || k === "enter" || k === " ")) { if (this.mode === "door") { e.preventDefault(); this.sound.start(); this.told.act("door"); } else if (this.near) { e.preventDefault(); this.told.act(this.near); } } else if (k === "escape") { this.leave(); this.told.pick(null); } });
    on(window, "keyup", (e) => this.keys.delete(e.key.toLowerCase())); on(window, "blur", () => this.keys.clear()); on(window, "resize", () => this.resize()); const hide = () => { this.sound.sleep(document.hidden); this.last = performance.now(); }; document.addEventListener("visibilitychange", hide); this.off.push(() => document.removeEventListener("visibilitychange", hide));
  }
  private ray = new THREE.Raycaster();
  private under(x: number, y: number): Place | Tile | THREE.Vector3 | null {
    if (this.seated || this.ride) return null; this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera); this.ray.layers.enableAll(); let best: { d: number; what: Place | Tile } | null = null;
    for (const p of this.places) { if ((p.id === "door") !== (this.mode === "door") || !p.hit.length) continue; const h = this.ray.intersectObjects(p.hit, false)[0]; if (h && (!best || h.distance < best.d)) best = { d: h.distance, what: p }; }
    if (this.mode === "in" && this.wall) for (const m of this.wall.hit) { const h = this.ray.intersectObject(m, false)[0], t = h && this.wall.tile(h); if (t && (!best || h!.distance < best.d)) best = { d: h!.distance, what: t }; }
    if (best) return best.what; if (this.mode !== "in") return null; const p = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) && keep(p.clone(), 1, this.rows).distanceTo(p) < 0.01 ? p : null;
  }
  private tap(x: number, y: number) {
    const w = this.under(x, y); if (!w) return void (this.look && (this.leave(), this.told.pick(null)));
    if (w instanceof THREE.Vector3) { this.leave(); this.told.pick(null); this.wantYaw = null; return this.walk(w); } if ("name" in w) { this.show(w); return this.told.pick(w); }
    if (w.id === "door") return this.told.act("door"); if (this.at.distanceTo(w.stand) < 1.7) { const go = w.face.clone().sub(this.at); this.face = Math.atan2(-go.x, -go.z); return this.told.act(w.id); } this.visit(w.id, true);
  }

  // The clock
  private resize() { const w = Math.max(1, this.el.clientWidth || innerWidth), h = Math.max(1, this.el.clientHeight || innerHeight), ratio = Math.min(devicePixelRatio || 1, this.low ? 1.35 : 1.75) * this.scale; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.lens.size(s.x, s.y); const k = this.quality > 1 ? 0.5 : 0.3; this.mirror.size(s.x * k, s.y * k); this.camera.aspect = w / h; }
  private tick = (now: number) => {
    if (this.dead) return; this.raf = requestAnimationFrame(this.tick); if (document.hidden) return; const real = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.step(real); this.draw(); this.adapt(real);
  };
  /** One moment of the room. */
  step(dt: number) {
    this.t += dt; const t = this.t, c = this.camera, tall = c.aspect < 0.8, p = this.pepe, e = this.entrance; this.frame++;
    if (this.mode === "door") {
      // after a moment he turns only his head and speaks
      this.hello += dt; const back = this.hello > 1.1 && (this.hello < 6.5 || Math.sin(this.hello * 0.55) > -0.2); p.gaze.yaw = back ? -2.3 : this.hello < 1.1 ? 0 : -0.25; p.gaze.pitch = back ? 0.1 : -0.06; if (this.hello - dt <= 1.5 && this.hello > 1.5) this.say(1.7);
      const m = this.calm ? new THREE.Vector2() : this.mouse; this.pos.lerp(new THREE.Vector3(m.x * 0.5, 1.78 + m.y * 0.16, tall ? 8.4 : 8.7), ease(dt, 3)); this.aim.lerp(new THREE.Vector3(m.x * 0.12, tall ? 1.5 : 1.42, 0), ease(dt, 3)); if (this.frame < 3) { this.pos.set(0, 1.78, tall ? 8.4 : 8.7); this.aim.set(0, tall ? 1.5 : 1.42, 0); } c.fov = tall ? 62 : 40; e.sign.root.scale.setScalar(tall ? 0.8 : 1);
    } else if (this.mode === "walk") {
      e.turn += dt * 2.4; if (this.walked > 0) { this.walked += dt; const w = this.walked; e.open = Math.min(1, Math.max(0, (w - 0.3) / 1.35)); p.reach = Math.max(0, 1 - w * 1.4); this.flash = Math.max(this.flash, 0.05 * Math.sin(Math.min(1, w / 1.2) * Math.PI)); if (w > 0.85) { const to = this.at.z > 0.6 ? new THREE.Vector3(0.1, 0, 0.4) : new THREE.Vector3(0.1, 0, -5.6); this.go(dt, to, 3.1); } if (this.at.z < -5.2) { this.mode = "in"; this.told.phase("in"); this.yaw = 0; this.sound.shut(); } }
    } else if (this.ride) this.riding(dt); else if (!this.seated) this.roam(dt);
    if (this.mode === "in" && e.open > 0) { e.open = Math.max(0, e.open - dt * 1.4); if (e.open === 0) { e.before = false; for (const o of this.outside) o.visible = false; } }
    p.root.position.set(this.at.x, p.root.position.y, this.at.z); p.root.rotation.y = this.heading; p.update(dt); p.root.position.x = this.at.x; p.root.position.z = this.at.z; if (p.speed > 0.4 && (this.foot += dt * p.speed) > 1.05) { this.foot = 0; this.sound.step(); }
    if (this.seated) { // in the van: he looks at the screen, and now and then back at you
      this.lookBack -= dt; if (this.lookBack < -1.6) this.lookBack = 9 + Math.random() * 9; p.root.position.set(SEAT.x, UNDER + SEAT.y, SEAT.z); p.root.rotation.y = 0; p.gaze.yaw = this.lookBack < 0 ? 2.3 : -this.mouse.x * 0.25; p.gaze.pitch = this.lookBack < 0 ? 0.25 : 0.08;
      const g = this.glance, y = LOOK.y - EYE.y, z = LOOK.z - EYE.z, pitch = Math.atan2(y, -z) - g.pitch; this.pos.set(EYE.x, EYE.y + UNDER, EYE.z); this.aim.set(EYE.x - Math.sin(g.yaw) * Math.cos(pitch) * 3, EYE.y + UNDER + Math.sin(pitch) * 3, EYE.z - Math.cos(g.yaw) * Math.cos(pitch) * 3); c.fov = tall ? 74 : 50; this.cabin!.update(t, this.calm);
    } else if (this.mode !== "door") { // the camera follows behind him
      const d = this.far * (tall ? 1.28 : 1), eye = new THREE.Vector3(this.at.x + Math.sin(this.yaw) * Math.cos(this.pitch) * d, 1.35 + Math.sin(this.pitch) * d, this.at.z + Math.cos(this.yaw) * Math.cos(this.pitch) * d), to = new THREE.Vector3(this.at.x - Math.sin(this.yaw) * 2.4, 1.42 - this.pitch * 0.9, this.at.z - Math.cos(this.yaw) * 2.4); eye.y = Math.max(0.5, eye.y); if (this.mode === "in") keep(eye, 1.6, this.rows); if (this.pitch < 0) to.y = eye.y + 0.07 + Math.tan(Math.min(1.2, -this.pitch * 1.1)) * Math.hypot(to.x - eye.x, to.z - eye.z); /* the camera stays over the floor and looks up, as far as the top of the wall of games */ let fov = tall ? 70 : 56;
      if (this.look) { this.look.k = Math.min(1, this.look.k + dt * 1.6); const l = this.look, k = smooth(l.k), dist = (l.big ? 6.1 : 4.4) * (tall ? 1.5 : 1), w = around(l.deg, R - 0.85, l.y), q = around(l.deg, R - 0.85 - dist, l.y + 0.1); eye.lerp(q, k); to.lerp(w.setY(l.y - (l.big ? 0.95 : 0.7)), k); fov += (46 - fov) * k; }
      const k = this.mode === "walk" ? ease(dt, 1.15 + this.walked * 0.5) : ease(dt, this.look ? 4 : 8); this.pos.lerp(eye, k); this.aim.lerp(to, k); if (this.frame < 3) { this.pos.copy(eye); this.aim.copy(to); } c.fov += (fov - c.fov) * ease(dt, 2.2);
      if (this.pos.z > -0.3 && this.mode === "walk") this.pos.x *= 0.96;
    }
    c.position.copy(this.pos); c.lookAt(this.aim); c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.spot.position.set(this.at.x + 0.9, 6.2, this.at.z + 2.6); this.spot.target.position.set(this.at.x, 0.4, this.at.z - 0.4); this.spot.target.updateMatrixWorld(); this.spot.intensity = this.mode === "door" ? 62 : 74; if (this.seated) { this.spot.position.set(0.1, UNDER + 1.5, -1.7); this.spot.target.position.set(SEAT.x, UNDER + 0.7, SEAT.z); this.spot.target.updateMatrixWorld(); this.spot.intensity = 24; } this.sun.intensity += ((this.mode === "door" ? 0.3 : 0.62) - this.sun.intensity) * ease(dt, 2);
    e.update(dt, this.calm, this.mode === "door" && (this.over as Place | null)?.id === "door"); if (this.hall?.root.visible) { this.hall.update(t, this.calm); this.wall?.update(dt, t); this.table?.update(dt, t, this.calm, this.at); this.spinner?.update(dt, t, this.calm); this.gong?.update(dt, t, this.calm); this.surf?.update(dt, t, this.calm); this.slot?.update(dt, t, this.calm); if (this.van) { const open = this.ride || this.at.distanceTo(this.van.root.position) < 5.2 ? 1 : 0; if (open !== this.van.open) { this.van.open = open; if (this.mode === "in") this.sound.slide(!!open); } this.van.update(dt, t, this.calm); } if (this.frame % 6 === 0 && this.surf) this.sound.waves(this.surf.roar * Math.max(0, 1 - this.at.distanceTo(this.surf.root.position) / 17) ** 1.5); if (this.frame % 4 === 0) for (const r of this.runs) r(this.calm ? 0 : t); if (this.waiting.rally && this.table) this.table.rally = this.waiting.rally; if (this.waiting.toys) { if (this.spinner) this.spinner.toys = this.waiting.toys; if (this.gong) this.gong.toys = this.waiting.toys; if (this.surf) this.surf.toys = this.waiting.toys; if (this.slot) this.slot.toys = this.waiting.toys; } if (this.frame % 30 === 0) this.fidgets = this.waiting.turns; for (const s of this.stands) if (s.gadget.now !== "idle" || this.at.distanceTo(s.at) < 24) s.gadget.update(dt, this.calm); }
    if (this.mode !== "door" && this.hall) for (const q of this.lights) q.l.intensity += (q.power - q.l.intensity) * ease(dt, 1.6);
    this.flash = Math.max(0, this.flash - dt * 0.7); const l = this.lens.last.uniforms; l["flash"]!.value = this.flash * (this.calm ? 0.2 : 0.5); (l["tint"]!.value as THREE.Color).set(this.mode === "walk" ? (e.gold ? 0xffc65a : 0xb8c4ff) : 0xffb45a);
    if (this.frame % 3 === 0) this.point();
  }
  private roam(dt: number) {
    if (this.pepe.lies) { this.pepe.speed = 0; return; } // nobody walks on his back
    const k = this.keys, x = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0), z = (k.has("s") || k.has("arrowdown") ? 1 : 0) - (k.has("w") || k.has("arrowup") ? 1 : 0); this.pepe.speed = 0;
    if (x || z) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), n = Math.hypot(x, z), to = this.at.clone().add(new THREE.Vector3((x * c + z * s) / n, 0, (z * c - x * s) / n)); this.go(dt, to, k.has("shift") ? 5.6 : 3.7); if (!this.drag) this.yaw -= x * dt * 0.95; }
    else if (this.target) { const far = this.at.distanceTo(this.target); if (far < this.closest - 0.04) { this.closest = far; this.stuck = 0; } else this.stuck += dt; if (far < 0.14 || this.stuck > 0.7 || !this.go(dt, this.target, far > 5 ? 5.4 : 3.7)) { this.target = null; const f = this.then; this.then = null; f?.(); } else if (this.wantYaw === null && !this.drag && !this.look) this.yaw += turnTo(this.yaw, this.heading) * ease(dt, 0.9); }
    if (this.face !== null && !this.target) { const d = turnTo(this.heading, this.face); this.heading += d * ease(dt, 8); if (Math.abs(d) < 0.02) this.face = null; } if (this.wantYaw !== null) { const d = turnTo(this.yaw, this.wantYaw); this.yaw += d * ease(dt, 2.6); if (Math.abs(d) < 0.01) this.wantYaw = null; }
    // he looks at what the pointer is on, and now and then back at you
    const p = this.pepe; this.lookBack -= dt; if (this.lookBack < -1.9) this.lookBack = 7 + Math.random() * 8; let to: THREE.Vector3 | null = null; if (this.lookBack < 0 && !this.look) to = this.pos; else if (this.look) to = around(this.look.deg, R, this.look.y); else if (this.over && "face" in this.over) to = this.over.face.clone().setY(1.6); else if (this.pointer.on) to = this.aim.clone().add(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(this.mouse.x * 4)).setY(1.2 + this.mouse.y * 1.6);
    if (to) { const a = Math.atan2(-(to.x - this.at.x), -(to.z - this.at.z)); p.gaze.yaw = turnTo(this.heading, a); p.gaze.pitch = Math.atan2(to.y - TALL * 0.85, Math.hypot(to.x - this.at.x, to.z - this.at.z)); } else { p.gaze.yaw = 0; p.gaze.pitch = 0; }
    let best: Spot | null = null, most = 1e9; for (const q of this.places) { if (q.id === "door" || !q.reach) continue; const d = this.at.distanceTo(q.face); if (d < q.reach && d < most) { most = d; best = q.id; } } if (best !== this.near) { this.near = best; this.told.near(best); }
  }
  /** One step towards a point. False when something is in the way. */
  private go(dt: number, to: THREE.Vector3, speed: number): boolean {
    const d = to.clone().sub(this.at).setY(0), far = d.length(); if (far < 0.02) return false; const was = this.at.clone(); this.at.addScaledVector(d, Math.min(1, (speed * dt) / far)); if (this.mode === "in") { for (const [x, z, r] of this.blocks) { const q = Math.hypot(this.at.x - x, this.at.z - z), m = r + BODY; if (q < m && q > 0.001) { this.at.x = x + ((this.at.x - x) / q) * m; this.at.z = z + ((this.at.z - z) / q) * m; const side = new THREE.Vector3(-(this.at.z - z), 0, this.at.x - x).normalize(); if (side.dot(d) < 0) side.negate(); this.at.addScaledVector(side, speed * dt * 0.8); } } keep(this.at, 1.7, this.rows); if (Math.hypot(this.at.x - MID.x, this.at.z - MID.z) < R) this.at.z = Math.min(-1.5, this.at.z); }
    this.heading += turnTo(this.heading, Math.atan2(-d.x, -d.z)) * ease(dt, 10); this.pepe.speed = speed; return this.at.distanceTo(was) > speed * dt * 0.12;
  }
  private point() {
    if (!this.pointer.on || this.drag || this.seen) return; this.seen = this.mode === "door"; const w = this.under(this.pointer.x, this.pointer.y), over = w && !(w instanceof THREE.Vector3) ? w : null; this.el.style.cursor = over ? "pointer" : this.mode === "in" ? "grab" : "default";
    if (over !== this.over) { this.over = over; if (this.wall && !this.look) this.wall.hover = over && "name" in over ? over : null; } this.told.hover(over ? ("name" in over ? over.name : over.label) : null, this.pointer.x, this.pointer.y);
  }
  /** Where his mouth is on the screen, for the speech bubble. */
  mouth() { const v = this.pepe.headAt(new THREE.Vector3()).project(this.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }
  knob() { const v = DOOR.knob.clone().project(this.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }
  /** The very first picture has no mirror, because the shadows are not there yet. */
  draw() { if (!this.seated && this.spot.shadow.map && this.quality > 0 && (this.quality > 1 || this.frame % 2 === 0)) this.mirror.update(this.renderer, this.scene, this.camera); this.mirror.power.value = this.quality > 0 ? 1 : 0; this.lens.render(this.renderer, this.scene, this.camera, this.calm ? 0 : this.t); }
  /** Fewer pixels, then a simpler mirror, until the room moves smoothly on this device. */
  private adapt(dt: number) {
    if (this.t < 2.5) return; this.spent += dt; if (++this.frames < 40) return; const ms = (this.spent / this.frames) * 1000; this.spent = this.frames = 0; if (ms > 27) { if (this.scale > 0.76) this.scale -= ms > 45 ? 0.24 : 0.12; else if (this.quality > 0) this.quality--; else if (this.scale > 0.5) this.scale -= 0.12; else if (ms > 85) this.told.slow(); else return; this.resize(); } else if (ms < 15 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.08); this.resize(); }
  }
  stop() { this.dead = true; cancelAnimationFrame(this.raf); for (const f of this.off) f(); this.sound.sleep(true); this.wall?.free(); this.lens.free(); this.mirror.target.dispose(); this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); for (const q of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) { for (const v of Object.values(q)) if (v instanceof THREE.Texture) v.dispose(); q.dispose(); } }); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
