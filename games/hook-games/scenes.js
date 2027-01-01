// The plain pictures of the hook games. This is the part to replace: draw the world of your own game from the same state.
const ease = {}; // values that glide to the state
const glide = (name, to, speed = 0.09) => (ease[name] = ease[name] === undefined ? to : ease[name] + (to - ease[name]) * speed);
const INK = "#14202b", LEFT = "#ff8a5c", RIGHT = "#58c4dd";
let marks = [], shake = 0;
/** One move of somebody: a name that floats up on its side. */
export function event(f, i) { marks.push({ ...f, from: performance.now() / 1000 + i * 0.1, x: Math.random() }); marks = marks.slice(-24); shake = 1; }

const sky = (g, w, h, top, low) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, top); s.addColorStop(1, low); g.fillStyle = s; g.fillRect(0, 0, w, h); };
const mix = (a, b, k) => `rgb(${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)).join()})`;
const round = (g, x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
const ball = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
const text = (g, s, x, y, size, fill = "#fdf6e3", align = "center") => { g.font = `700 ${size}px "Trebuchet MS", sans-serif`; g.textAlign = align; g.fillStyle = fill; g.fillText(s, x, y); };
/** A small round friend with eyes. lean: -1 to 1. */
function friend(g, x, y, r, color, lean, t, i) {
  g.save(); g.translate(x, y + Math.abs(Math.sin(t * 5 + i)) * -r * 0.12); g.rotate(lean * 0.5);
  round(g, -r * 0.55, r * 0.45, r * 0.4, r * 0.75, r * 0.2, INK); round(g, r * 0.15, r * 0.45, r * 0.4, r * 0.75, r * 0.2, INK);
  ball(g, 0, 0, r, color); ball(g, r * 0.32 * Math.sign(lean || 1) - r * 0.25, -r * 0.2, r * 0.13, INK); ball(g, r * 0.32 * Math.sign(lean || 1) + r * 0.25, -r * 0.2, r * 0.13, INK);
  g.restore();
}
function floaters(g, w, h, y, leftX, rightX) {
  const now = performance.now() / 1000;
  marks = marks.filter((m) => (m.t = now - m.from) < 1.6);
  const size = Math.max(13, w * 0.014), taken = []; g.font = `700 ${size}px "Trebuchet MS", sans-serif`;
  for (const m of [...marks].reverse()) if (m.t > 0) { // the newest name has its place, and an older one goes higher when they would touch
    const name = m.who + (m.real ? " swapped" : ""), half = g.measureText(name).width / 2 + 5, x = Math.max(half, Math.min(w - half, (m.side === "left" ? leftX : rightX) + (m.x - 0.5) * w * 0.16)); let at = y - m.t * h * 0.1;
    for (let i = 0; i < 12; i++) { const hit = taken.find((q) => Math.abs(q.x - x) < q.half + half && Math.abs(q.at - at) < size * 1.15); if (!hit) break; at = hit.at - size * 1.16; } taken.push({ x, half, at });
    g.globalAlpha = Math.min(1, 1.6 - m.t); text(g, name, x, at, size, m.side === "left" ? "#ffd3bf" : "#cdf1fb"); g.globalAlpha = 1;
  }
}

const SCENES = {
  tug(g, w, h, t, s) {
    sky(g, w, h, "#20405c", "#7fb069"); const ground = h * 0.66, pull = glide("pull", s.right - s.left), x = w / 2 + pull * w * 0.27, u = Math.min(w / 16, h / 9), jump = shake * Math.sin(t * 60) * 3;
    ball(g, w * 0.82, h * 0.2, u * 0.8, "#fdf0c4"); g.fillStyle = "#4f8a4b"; g.fillRect(0, ground, w, h);
    g.setLineDash([8, 10]); g.lineWidth = 4; for (const [k, c] of [[-1, LEFT], [1, RIGHT]]) { g.strokeStyle = c; g.beginPath(); g.moveTo(w / 2 + k * w * 0.27, ground - u * 1.7); g.lineTo(w / 2 + k * w * 0.27, ground + u); g.stroke(); } g.setLineDash([]);
    g.strokeStyle = "#e7c58b"; g.lineWidth = u * 0.16; g.beginPath(); g.moveTo(x - w * 0.33, ground - u * 0.3); g.quadraticCurveTo(x, ground - u * 0.3 + jump, x + w * 0.33, ground - u * 0.3); g.stroke();
    for (let i = 0; i < 4; i++) { friend(g, x - w * 0.12 - i * u * 1.25, ground - u * 0.35, u * 0.52, LEFT, -0.55, t, i); friend(g, x + w * 0.12 + i * u * 1.25, ground - u * 0.35, u * 0.52, RIGHT, 0.55, t, i + 2); }
    g.fillStyle = "#fdf6e3"; g.fillRect(x - 2, ground - u * 1.5, 4, u * 1.3); g.beginPath(); g.moveTo(x, ground - u * 1.5); g.lineTo(x + u * 0.8, ground - u * 1.2); g.lineTo(x, ground - u * 0.9); g.fillStyle = "#ffd84d"; g.fill();
    floaters(g, w, h, ground - u * 1.6, w * 0.24, w * 0.76);
  },
  boss(g, w, h, t, s) {
    sky(g, w, h, "#2b1b3d", "#6b3f5b"); const r = Math.min(w, h) * 0.2, x = w / 2 + shake * Math.sin(t * 70) * 6, y = h * 0.47 + Math.sin(t * 1.6) * 5, hearts = glide("hearts", s.left);
    g.fillStyle = "#23162f"; g.fillRect(0, h * 0.72, w, h); round(g, w * 0.25, h * 0.2, w * 0.5, 18, 9, "#0006"); round(g, w * 0.25, h * 0.2, Math.max(18, w * 0.5 * hearts), 18, 9, "#ff5d73");
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(x + k * r * 0.45, y - r * 0.8); g.lineTo(x + k * r * 0.95, y - r * 1.45); g.lineTo(x + k * r * 0.95, y - r * 0.45); g.fillStyle = "#f3e2b8"; g.fill(); }
    ball(g, x, y, r, s.phase === "over" && s.won === "all" ? "#8b8fa3" : "#8fce6a"); round(g, x - r * 0.45, y + r * 0.28, r * 0.9, r * 0.24, r * 0.1, INK); for (let i = 0; i < 4; i++) { g.fillStyle = "#fff"; g.fillRect(x - r * 0.38 + i * r * 0.21, y + r * 0.28, r * 0.1, r * 0.12); }
    for (const k of [-1, 1]) { ball(g, x + k * r * 0.36, y - r * 0.18, r * 0.2, "#fff"); ball(g, x + k * r * 0.36 + Math.sin(t) * r * 0.05, y - r * 0.15, r * 0.09, INK); }
    for (const [side, k] of [["left", -1], ["right", 1]]) { const open = s.aim === side, X = x + k * r * 1.5; if (open) { g.globalAlpha = 0.5 + Math.sin(t * 7) * 0.3; ball(g, X, y, r * 0.42, "#ffe27a"); g.globalAlpha = 1; text(g, "HIT", X, y + r * 0.1, r * 0.26, INK); } else if (s.aim) { round(g, X - r * 0.28, y - r * 0.6, r * 0.56, r * 1.2, r * 0.25, "#9fb3c8"); round(g, X - r * 0.14, y - r * 0.4, r * 0.28, r * 0.8, r * 0.14, "#6f859c"); } }
    floaters(g, w, h, h * 0.68, w * 0.24, w * 0.76);
  },
  fires(g, w, h, t, s, most) {
    const day = s.phase === "over" && s.won === "all" ? 1 : s.seconds === null ? 0 : 1 - s.seconds / most, k = glide("day", day, 0.04); sky(g, w, h, mix([16, 22, 48], [255, 176, 112], k), mix([44, 48, 88], [255, 224, 160], k));
    const ground = h * 0.7, u = Math.min(w / 9, h / 6); ball(g, w / 2, ground - k * h * 0.4 + u * 0.4, u * 0.6, "#ffe9a0"); g.fillStyle = mix([20, 28, 40], [84, 120, 84], k); g.beginPath(); g.moveTo(0, ground); g.quadraticCurveTo(w / 2, ground - u * 0.5, w, ground); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    for (const [side, X] of [["left", w * 0.27], ["right", w * 0.73]]) {
      const v = glide(side, s[side]), H = u * (0.25 + v * 1.9); const glow = g.createRadialGradient(X, ground - H * 0.3, 0, X, ground - H * 0.3, H * 1.5); glow.addColorStop(0, `rgba(255,179,71,${0.25 + v * 0.35})`); glow.addColorStop(1, "rgba(255,179,71,0)"); g.fillStyle = glow; g.fillRect(X - H * 1.5, ground - H * 1.8, H * 3, H * 3);
      if (v > 0.02) for (const [c, z] of [["#ff6b3d", 1], ["#ffb347", 0.68], ["#fff0b3", 0.36]]) { const f = Math.sin(t * 9 + z * 5 + X) * u * 0.08; g.beginPath(); g.moveTo(X - u * 0.42 * z, ground); g.quadraticCurveTo(X - u * 0.5 * z, ground - H * 0.5 * z, X + f, ground - H * z); g.quadraticCurveTo(X + u * 0.5 * z, ground - H * 0.5 * z, X + u * 0.42 * z, ground); g.fillStyle = c; g.fill(); }
      g.strokeStyle = "#6b4630"; g.lineWidth = u * 0.17; g.lineCap = "round"; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(X - q * u * 0.5, ground + u * 0.16); g.lineTo(X + q * u * 0.5, ground - u * 0.02); g.stroke(); }
      for (let i = 0; i < 2; i++) friend(g, X + (i ? 1 : -1) * u * 0.95, ground - u * 0.1, u * 0.24, i ? RIGHT : LEFT, i ? -0.2 : 0.2, t, i);
      if (v < 0.3 && s.phase === "running") text(g, "Low!", X, ground - H - u * 0.25, u * 0.26, "#ffdf6b");
    }
    floaters(g, w, h, h * 0.55, w * 0.27, w * 0.73);
  },
  boat(g, w, h, t, s, most) {
    sky(g, w, h, "#79b8d8", "#e8f1df"); const sea = h * 0.6, u = Math.min(w / 10, h / 6.5), tilt = glide("tilt", s.right - s.left), done = s.seconds === null ? (s.phase === "over" && s.won === "all" ? 1 : 0) : 1 - s.seconds / most;
    const land = w * (1.25 - glide("done", done, 0.04) * 0.42); g.fillStyle = "#5f9b62"; g.beginPath(); g.ellipse(land, sea + u * 0.3, u * 2.6, u, 0, 0, 7); g.fill(); g.fillStyle = "#fff"; g.fillRect(land - u * 0.9, sea - u * 2, u * 0.5, u * 1.5); g.fillStyle = "#e4572e"; g.fillRect(land - u * 0.98, sea - u * 2.3, u * 0.66, u * 0.36);
    const wave = (y, c, k) => { g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, y + Math.sin(x / 70 + t * k) * u * 0.13); g.lineTo(w, h); g.fillStyle = c; g.fill(); };
    wave(sea, "#3f88ad", 1.4); g.save(); g.translate(w / 2, sea + Math.sin(t * 1.7) * 5); g.rotate(tilt * 0.75);
    g.fillStyle = "#7a4a2b"; g.fillRect(-4, -u * 2.2, 8, u * 2.2); g.beginPath(); g.moveTo(8, -u * 2.15); g.quadraticCurveTo(u * 1.25, -u * 1.3, 8, -u * 0.45); g.fillStyle = "#fdf6e3"; g.fill(); for (let i = 0; i < 4; i++) friend(g, (i - 1.5) * u * 0.62 - tilt * u * 0.7, -u * 0.28, u * 0.25, i % 2 ? RIGHT : LEFT, -tilt * 0.5, t, i);
    g.beginPath(); g.moveTo(-u * 1.7, -u * 0.12); g.lineTo(u * 1.7, -u * 0.12); g.quadraticCurveTo(u * 1.2, u * 0.75, 0, u * 0.75); g.quadraticCurveTo(-u * 1.2, u * 0.75, -u * 1.7, -u * 0.12); g.fillStyle = "#b5532f"; g.fill(); g.restore();
    wave(sea + u * 0.42, "#2f7196", -1.9); if (s.aim) { const k = s.aim === "left" ? 1 : -1, X = w / 2 - k * u * (3 - ((t * 1.2) % 1) * 0.8); g.beginPath(); g.moveTo(X + k * u * 0.6, sea - u * 0.2); g.lineTo(X - k * u * 0.2, sea - u * 0.75); g.lineTo(X - k * u * 0.2, sea + u * 0.35); g.fillStyle = "#ffffffd9"; g.fill(); text(g, "Wave", X, sea - u, u * 0.24, "#12405a"); }
    floaters(g, w, h, sea - u * 1.9, w * 0.3, w * 0.7);
  },
  last(g, w, h, t, s, most) {
    sky(g, w, h, "#3a2352", "#d9705b"); const u = Math.min(w / 9, h / 6.5), x = w / 2, y = h * 0.62, part = s.seconds === null ? 1 : Math.min(1, s.seconds / 10); g.fillStyle = "#4b2b45"; g.beginPath(); g.moveTo(0, h); g.lineTo(0, y + u * 1.1); g.quadraticCurveTo(x, y - u * 0.4, w, y + u * 1.1); g.lineTo(w, h); g.fill();
    g.lineWidth = u * 0.16; g.strokeStyle = "#0004"; g.beginPath(); g.arc(x, y - u * 1.25, u * 1.55, 0, 7); g.stroke(); g.strokeStyle = s.seconds !== null && s.seconds < 4 ? "#ff5d5d" : "#ffd84d"; g.beginPath(); g.arc(x, y - u * 1.25, u * 1.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * glide("clock", part, 0.2)); g.stroke();
    round(g, x - u * 0.75, y - u * 0.45, u * 1.5, u * 0.95, u * 0.12, "#8a5a86"); const hop = shake * u * 0.35;
    if (s.holder) { friend(g, x, y - u * 1.05 - hop, u * 0.55, s.holder === "You" ? "#ffd84d" : RIGHT, 0, t, 0); text(g, s.holder, x, y + u * 0.18, Math.max(15, u * 0.26)); }
    const cy = y - u * (s.holder ? 1.75 : 0.95) - hop; g.beginPath(); g.moveTo(x - u * 0.42, cy + u * 0.2); for (const [a, b] of [[-0.5, -0.32], [-0.22, -0.02], [0, -0.45], [0.22, -0.02], [0.5, -0.32], [0.42, 0.2]]) g.lineTo(x + a * u, cy + b * u); g.fillStyle = "#ffcf3f"; g.fill(); ball(g, x, cy - u * 0.45, u * 0.08, "#ff5d73");
    floaters(g, w, h, y - u * 0.4, w * 0.24, w * 0.76);
  },
  // the three open ones: only the rules, because the game itself is somebody's own idea
  toy(g, w, h, t, s) {
    sky(g, w, h, "#2b2350", "#c2577d"); const u = Math.min(w / 9, h / 6.5), x = w / 2, y = h * 0.42, now = performance.now() / 1000, n = s.moves.left + s.moves.right;
    for (const m of marks) { const a = now - m.from; if (a < 0 || a > 1.6) continue; for (let i = 0; i < 9; i++) { const d = (i / 9) * 6.283 + m.x * 6, r = u * (1.1 + a * 2.2); ball(g, x + Math.cos(d) * r * 1.35, y + Math.sin(d) * r + a * a * u * 0.8, u * 0.13 * (1.7 - a), i % 2 ? "#ffd84d" : m.side === "left" ? LEFT : RIGHT); } }
    g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.3) * 0.06 + shake * Math.sin(t * 34) * 0.12); g.scale(1 + shake * 0.16, 1 - shake * 0.14); friend(g, 0, 0, u * 1.05, "#ffd84d", Math.sin(t) * 0.2, t, 0); g.restore();
    text(g, n === 1 ? "1 move" : `${n} moves`, x, y + u * 1.9, Math.max(16, u * 0.36)); floaters(g, w, h, y - u * 1.3, w * 0.3, w * 0.7);
  },
  teams(g, w, h, t, s) {
    sky(g, w, h, "#1f3a5f", "#e0a458"); const u = Math.min(w / 9, h / 6.5), ground = h * 0.6; g.fillStyle = "#3b4a3a"; g.fillRect(0, ground, w, h);
    for (const [side, x, color] of [["left", w * 0.32, LEFT], ["right", w * 0.68, RIGHT]]) { const tall = glide(side, s.moves[side] ? s[side] : 0.04) * u * 2.2 + u * 0.12; round(g, x - u * 0.7, ground - tall, u * 1.4, tall, u * 0.12, "#0004"); round(g, x - u * 0.62, ground - tall, u * 1.24, tall, u * 0.1, color); friend(g, x, ground - tall - u * 0.52, u * 0.42, color, side === "left" ? 0.2 : -0.2, t, side === "left" ? 0 : 2); text(g, String(s.moves[side]), x, ground + u * 0.5, Math.max(18, u * 0.42)); }
    floaters(g, w, h, ground - u * 1.3, w * 0.32, w * 0.68);
  },
  goal(g, w, h, t, s) {
    sky(g, w, h, "#12323b", "#5fa38a"); const u = Math.min(w / 9, h / 6.5), y = h * 0.6;
    for (const [side, x, color] of [["left", w * 0.33, LEFT], ["right", w * 0.67, RIGHT]]) { const full = glide(side, s[side]), tall = u * 2.2; round(g, x - u * 0.8, y - tall, u * 1.6, tall, u * 0.22, "#fff2"); if (full > 0.01) round(g, x - u * 0.7, y - (tall - u * 0.1) * full, u * 1.4, (tall - u * 0.1) * full, u * 0.16, full > 0.995 ? "#ffd84d" : color); text(g, `${Math.round(full * 100)}%`, x, y + u * 0.5, Math.max(18, u * 0.4)); }
    floaters(g, w, h, y - u * 1.1, w * 0.33, w * 0.67);
  },
};
export function draw(g, w, h, t, s, kind, most) { SCENES[kind](g, w, h, t, s, most); shake *= 0.9; }
