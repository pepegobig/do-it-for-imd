// The stands of the fidget park (the owner, 2026-12-31): each finished fidget game gets one by itself, with its picture, its name and a big button.
// One more stand is empty and shows visitors where their own fidget game would be.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { neon } from "./neon.ts";
import { around, inward, R } from "./room.ts";
import { canvas, DISPLAY, fit, HAND, type Paint, round, TEXT } from "./signs.ts";
import type { Tile } from "./wall.ts";

/** Places along the wall behind the gate, in the order in which they are used: degrees on the round wall. SPOTS in ../../shared/rows.ts says how many there are. */
const PLACES = [-143.5, -151, -136, -128.5, -158.5, -121], AT = 16.6, COLORS = [0xff6fa8, 0x37c8ff, 0xffb640, 0x8be04e, 0xb58cff, 0xff7a4d];
const BODY = (() => { // seen from the side: a foot, a desk that leans to the player, a screen that leans back, and a roof
  const s = new THREE.Shape(); ([[-0.42, 0], [0.38, 0], [0.38, 0.82], [0.5, 0.92], [0.46, 1.0], [0.16, 1.08], [0.02, 1.86], [0.34, 1.94], [0.34, 2.24], [-0.42, 2.24]] as const).forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  return new THREE.ExtrudeGeometry(s, { depth: 1.16, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0, -0.58).rotateY(-Math.PI / 2);
})();
export interface Booth { root: THREE.Group; tile: Tile | null; hit: THREE.Object3D[]; stand: THREE.Vector3; block: [number, number, number] }
function booth(i: number, tile: Tile | null): Booth {
  const root = new THREE.Group(), deg = PLACES[i]!, color = COLORS[i % COLORS.length]!; root.position.copy(around(deg, AT)); root.rotation.y = inward(deg);
  const body = new THREE.Mesh(BODY, new THREE.MeshStandardMaterial({ color: tile ? color : 0x5a6068, roughness: 0.45, metalness: 0.15 })); body.castShadow = true; root.add(body);
  const lit = (p: Paint, w: number, h: number, power: number) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: p.map, emissiveMap: p.map, emissive: 0xffffff, emissiveIntensity: power, roughness: 0.4 }));
  const top = canvas(512, 128), name = tile?.name ?? "Your fidget game"; top.draw((c, w, h) => { c.fillStyle = "#15171c"; c.fillRect(0, 0, w, h); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = tile ? "#fff" : "#ffcf6b"; fit(c, name, DISPLAY, 56, w - 36); c.fillText(name, w / 2, h / 2 + 3); }); const head = lit(top, 1.08, 0.27, 1); head.position.set(0, 2.09, 0.368); root.add(head);
  const view = canvas(512, 368), paint = (img: HTMLImageElement | null) => view.draw((c, w, h) => {
    if (img) { const s = Math.max(w / img.naturalWidth, h / img.naturalHeight); c.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s); return; }
    c.fillStyle = tile ? `#${color.toString(16).padStart(6, "0")}` : "#1c1430"; c.fillRect(0, 0, w, h); c.textAlign = "center"; c.fillStyle = tile ? "#101417" : "#ff9cc8"; const big = tile ? tile.name : "here"; fit(c, big, DISPLAY, tile ? 60 : 110, w - 60); c.fillText(big, w / 2, h / 2 + (tile ? 20 : 10));
    if (!tile) { c.fillStyle = "#fff"; c.font = `38px ${HAND}`; c.fillText("Commission it,", w / 2, h / 2 + 80); c.fillText("and it stands here", w / 2, h / 2 + 128); c.strokeStyle = "#ff9cc8"; c.lineWidth = 7; c.setLineDash([24, 16]); round(c, 20, 20, w - 40, h - 40, 26); c.stroke(); }
  }); paint(null);
  if (tile?.art) { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => paint(img); img.src = tile.art; }
  const screen = lit(view, 1.02, 0.735, 0.85); screen.position.set(0, 1.475, 0.15); screen.rotation.x = -0.177; root.add(screen);
  const knob = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.15, 0.17, 0.05, 28).toNonIndexed(), new THREE.SphereGeometry(0.125, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.02, 0).toNonIndexed()]), new THREE.MeshStandardMaterial({ color: 0xe8101f, emissive: 0xe8101f, emissiveIntensity: tile ? 0.6 : 0.15, roughness: 0.25 })); knob.position.set(0, 1.075, 0.32); knob.rotation.x = 0.26; root.add(knob);
  if (tile) { const small = canvas(512, 96); small.draw((c, w, h) => { c.fillStyle = "#15171c"; c.fillRect(0, 0, w, h); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#ffb9dc"; c.font = `600 40px ${TEXT}`; c.fillText(`v4hook swap game, ${tile.note}`, w / 2, h / 2 + 2); }); const foot = lit(small, 1.0, 0.19, 0.7); foot.position.set(0, 0.62, 0.412); root.add(foot); }
  const touch = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 1.1).translate(0, 1.2, 0), new THREE.MeshBasicMaterial({ visible: false })); root.add(touch);
  return { root, tile, hit: [touch], stand: around(deg, AT - 1.95), block: [root.position.x, root.position.z, 0.68] };
}
/** The sign on the wall above them. */
export function madeByYou() { const n = neon("made by you!", 0.5, 0xff6fa8, 4); n.root.position.copy(around(-141, R - 0.4, 3.5)); n.root.rotation.y = inward(-141); return n.root; }
/** One stand for each game, and an empty one while there is room. */
export const booths = (tiles: Tile[]): Booth[] => PLACES.flatMap((_, i) => (i < tiles.length ? [booth(i, tiles[i]!)] : i === tiles.length ? [booth(i, null)] : []));
