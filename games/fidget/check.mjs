// Checks widget.json with the rules of the park. Do not change this file: the park uses the same rules.
//   node check.mjs [file]
const SHAPES = [
    "group",
    "box",
    "ball",
    "can",
    "ring",
    "pill",
    "turned",
    "plate",
    "pipe",
    "soft",
    "sign"
];
const LOOKS = [
    "matte",
    "plastic",
    "metal",
    "glass",
    "glow",
    "toon"
], WHENS = [
    "idle",
    "press",
    "busy",
    "done"
], EASES = [
    "smooth",
    "linear",
    "bounce",
    "back",
    "snap"
], WAVES = [
    "sine",
    "triangle",
    "square",
    "sawtooth",
    "noise"
];
export const ROOM = {
    wide: 2.6,
    deep: 2.2,
    tall: 3.4
};
export const MOST = {
    bytes: 120_000,
    parts: 150,
    moving: 32,
    moves: 80,
    sparks: 8,
    sounds: 24,
    soft: 8,
    lumps: 120,
    triangles: 65_000
};
const LINK = /https?:|www\.|[<>@]|[a-z0-9-]\.(com|xyz|fun|io|eth|site|gg|app|org|net)\b/i;
export const heavy = (p)=>(p.copies?.count ?? 1) * ({
        group: 0,
        box: p.round ? 300 : 12,
        ball: 900,
        can: 160,
        ring: 1100,
        pill: 700,
        turned: p.points.length * 72,
        plate: 80 + p.points.length * 16 + p.holes.length * 120,
        pipe: p.points.length * 60,
        soft: 6000,
        sign: 2
    })[p.shape];
const mul = (a, b)=>{
    const o = [];
    for(let r = 0; r < 3; r++)for(let c = 0; c < 4; c++)o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0));
    return o;
};
const pose = (at, turn, k = [
    1,
    1,
    1
])=>{
    const [x, y, z] = turn.map((v)=>v * Math.PI / 180), [a, b, c, d, e, f] = [
        Math.cos(x),
        Math.sin(x),
        Math.cos(y),
        Math.sin(y),
        Math.cos(z),
        Math.sin(z)
    ];
    return [
        c * e * k[0],
        -c * f * k[1],
        d * k[2],
        at[0],
        (a * f + b * e * d) * k[0],
        (a * e - b * f * d) * k[1],
        -b * c * k[2],
        at[1],
        (b * f - a * e * d) * k[0],
        (b * e + a * f * d) * k[1],
        a * c * k[2],
        at[2]
    ];
};
function corners(p) {
    const s = p.size, box = (x, y, z)=>[
            [
                -x,
                -y,
                -z
            ],
            [
                x,
                y,
                z
            ]
        ];
    let [lo, hi] = [
        [
            0,
            0,
            0
        ],
        [
            0,
            0,
            0
        ]
    ];
    const over = (pts, r)=>{
        lo = [
            9e9,
            9e9,
            9e9
        ];
        hi = [
            -9e9,
            -9e9,
            -9e9
        ];
        for (const q of pts)for(let i = 0; i < 3; i++){
            lo[i] = Math.min(lo[i], (q[i] ?? 0) - r(q));
            hi[i] = Math.max(hi[i], (q[i] ?? 0) + r(q));
        }
    };
    if (p.shape === "box") [lo, hi] = box(s[0] / 2, s[1] / 2, s[2] / 2);
    if (p.shape === "ball") [lo, hi] = box(s[0], s[1], s[2]);
    if (p.shape === "can") [lo, hi] = box(Math.max(s[0], s[1]), s[2] / 2, Math.max(s[0], s[1]));
    if (p.shape === "ring") [lo, hi] = box(s[0] + s[1], s[0] + s[1], s[1]);
    if (p.shape === "pill") [lo, hi] = box(s[0], s[1] / 2 + s[0], s[0]);
    if (p.shape === "sign") [lo, hi] = box(s[0] / 2, s[1] / 2, 0.01);
    if (p.shape === "turned") {
        const r = Math.max(...p.points.map((q)=>q[0])), y = p.points.map((q)=>q[1]);
        [lo, hi] = [
            [
                -r,
                Math.min(...y),
                -r
            ],
            [
                r,
                Math.max(...y),
                r
            ]
        ];
    }
    if (p.shape === "plate") {
        over(p.points, ()=>0);
        lo[2] = -s[0] / 2;
        hi[2] = s[0] / 2;
    }
    if (p.shape === "pipe") over(p.points, ()=>s[0]);
    if (p.shape === "soft") over([
        ...p.balls,
        ...p.rods.flatMap((q)=>[
                [
                    q[0],
                    q[1],
                    q[2],
                    q[6]
                ],
                [
                    q[3],
                    q[4],
                    q[5],
                    q[7]
                ]
            ])
    ], (q)=>q[3]);
    return [
        0,
        1,
        2,
        3,
        4,
        5,
        6,
        7
    ].map((i)=>[
            i & 1 ? hi[0] : lo[0],
            i & 2 ? hi[1] : lo[1],
            i & 4 ? hi[2] : lo[2]
        ]);
}
export function bounds(f) {
    const lo = [
        9e9,
        9e9,
        9e9
    ], hi = [
        -9e9,
        -9e9,
        -9e9
    ], where = new Map(), by = new Map(f.parts.flatMap((p)=>p.id ? [
            [
                p.id,
                p
            ]
        ] : []));
    const placed = (p)=>{
        const was = p.id && where.get(p.id);
        if (was) return was;
        const own = pose(p.at, p.turn, p.scale), up = p.in ? by.get(p.in) : undefined, m = up ? mul(placed(up), own) : own;
        if (p.id) where.set(p.id, m);
        return m;
    };
    for (const p of f.parts){
        if (p.shape === "group") continue;
        const up = p.in ? by.get(p.in) : undefined, base = up ? placed(up) : pose([
            0,
            0,
            0
        ], [
            0,
            0,
            0
        ]), own = pose(p.at, p.turn, p.scale);
        let step = pose([
            0,
            0,
            0
        ], [
            0,
            0,
            0
        ]);
        for(let i = 0; i < (p.copies?.count ?? 1); i++){
            const m = mul(base, mul(step, own));
            for (const c of corners(p))for(let k = 0; k < 3; k++){
                const v = m[k * 4] * c[0] + m[k * 4 + 1] * c[1] + m[k * 4 + 2] * c[2] + m[k * 4 + 3];
                lo[k] = Math.min(lo[k], v);
                hi[k] = Math.max(hi[k], v);
            }
            if (p.copies) step = mul(pose(p.copies.at, p.copies.turn), step);
        }
    }
    return {
        lo,
        hi
    };
}
export function check(raw) {
    const bad = [], say = (where, what)=>{
        if (bad.length < 25) bad.push(`${where}: ${what}`);
    };
    const obj = (v)=>typeof v === "object" && v !== null && !Array.isArray(v);
    const num = (o, k, where, lo, hi, usual)=>{
        const v = o[k];
        if (v === undefined && usual !== undefined) return usual;
        if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) {
            say(where, `"${k}" must be a number from ${lo} to ${hi}`);
            return usual ?? lo;
        }
        return v;
    };
    const list = (v, where, k, long, lo, hi)=>{
        const [a, b] = typeof long === "number" ? [
            long,
            long
        ] : long;
        if (!Array.isArray(v) || v.length < a || v.length > b || v.some((n)=>typeof n !== "number" || !Number.isFinite(n) || n < lo || n > hi)) {
            say(where, `"${k}" must be ${a === b ? a : `${a} to ${b}`} numbers from ${lo} to ${hi}`);
            return Array(a).fill(Math.max(lo, Math.min(hi, 0)));
        }
        return v;
    };
    const three = (o, k, where, most, usual)=>o[k] === undefined ? [
            ...usual
        ] : list(o[k], where, k, 3, -most, most);
    const sizes = (o, k, where)=>{
        const v = o[k];
        if (v === undefined) return [
            1,
            1,
            1
        ];
        if (typeof v === "number") {
            const n = num(o, k, where, 0.01, 10, 1);
            return [
                n,
                n,
                n
            ];
        }
        return list(v, where, k, 3, 0.01, 10);
    };
    const one = (o, k, where, all, usual)=>{
        const v = o[k];
        if (v === undefined && usual !== undefined) return usual;
        if (!all.includes(v)) {
            say(where, `"${k}" must be one of ${all.join(", ")}`);
            return usual ?? all[0];
        }
        return v;
    };
    const color = (v, where, k, usual = "#cccccc")=>{
        if (v === undefined) return usual;
        if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) {
            say(where, `"${k}" must be a colour like "#ff8a5c"`);
            return usual;
        }
        return v;
    };
    const words = (o, k, where, most, usual)=>{
        const v = o[k];
        if (v === undefined && usual !== undefined) return usual;
        if (typeof v !== "string" || !v.trim() || v.length > most || /[\u0000-\u001f\u007f]/.test(v) || LINK.test(v)) {
            say(where, `"${k}" must be 1 to ${most} characters of plain text without links`);
            return usual ?? "?";
        }
        return v.trim();
    };
    const only = (o, where, keys)=>{
        const all = keys.split(" ");
        for (const k of Object.keys(o))if (!all.includes(k)) say(where, `"${k.slice(0, 30)}" is not in the format`);
    };
    const many = (v, where, most)=>{
        if (v === undefined) return [];
        if (!Array.isArray(v) || v.length > most) {
            say(where, `must be a list with at most ${most} entries`);
            return [];
        }
        return v.flatMap((x, i)=>obj(x) ? [
                x
            ] : (say(`${where}[${i}]`, "must be an object"), []));
    };
    const rows = (v, where, k, least, most, long, lo = -5, hi = 5)=>{
        if (!Array.isArray(v) || v.length < least || v.length > most) {
            say(where, `"${k}" must be a list of ${least} to ${most} points`);
            return [];
        }
        return v.map((q, i)=>list(q, where, `${k}[${i}]`, long, lo, hi));
    };
    if (!obj(raw)) return {
        fidget: null,
        problems: [
            "the file must hold one JSON object"
        ]
    };
    only(raw, "file", "format name button parts moves sparks sounds");
    if (raw["format"] !== 1) say("file", '"format" must be 1');
    const parts = many(raw["parts"], "parts", MOST.parts).map((o, i)=>{
        const shape = one(o, "shape", `parts[${i}]`, SHAPES), id = o["id"] === undefined ? undefined : typeof o["id"] === "string" && /^[a-z][a-z0-9_-]{0,30}$/i.test(o["id"]) ? o["id"] : (say(`parts[${i}]`, '"id" must be a short name such as "lid"'), undefined), w = `parts[${i}] (${id ?? shape})`, own = {
            group: "",
            box: "size round",
            ball: "size",
            can: "size",
            ring: "size arc",
            pill: "size",
            turned: "points",
            plate: "points holes size round",
            pipe: "points size closed",
            soft: "balls rods cuts blend",
            sign: "text size ink"
        };
        only(o, w, `id in shape at turn scale ${shape === "group" ? "" : `color look glow pattern copies ${own[shape]}`}`);
        const long = {
            group: 0,
            box: 3,
            ball: 3,
            can: 3,
            ring: 2,
            pill: 2,
            turned: 0,
            plate: 1,
            pipe: 1,
            soft: 0,
            sign: 2
        }, s = o["size"], size = !long[shape] ? [] : typeof s === "number" ? shape === "ball" ? [
            s,
            s,
            s
        ] : long[shape] === 1 ? [
            s
        ] : list(s, w, "size", long[shape], 0, 4) : list(s, w, "size", long[shape], 0, 4);
        if (size.some((v, k)=>!(v >= 0.003 && v <= 4) && !(shape === "can" && k < 2 && v === 0 && size[1 - k] > 0))) say(w, 'each "size" must be from 0.003 to 4. Only one end of a "can" may be 0, for a point');
        const pat = o["pattern"], rep = o["copies"];
        if (pat !== undefined && !obj(pat)) say(w, '"pattern" must be an object');
        if (rep !== undefined && !obj(rep)) say(w, '"copies" must be an object');
        if (obj(pat)) only(pat, w, "kind color size");
        if (obj(rep)) only(rep, w, "count at turn");
        const p = {
            ...id ? {
                id
            } : {},
            ...typeof o["in"] === "string" ? {
                in: o["in"]
            } : {},
            shape,
            at: three(o, "at", w, 5, [
                0,
                0,
                0
            ]),
            turn: three(o, "turn", w, 720, [
                0,
                0,
                0
            ]),
            scale: sizes(o, "scale", w),
            color: color(o["color"], w, "color"),
            look: one(o, "look", w, LOOKS, "plastic"),
            glow: num(o, "glow", w, 0, 4, 0),
            size,
            round: num(o, "round", w, 0, 0.5, 0),
            arc: num(o, "arc", w, 5, 360, 360),
            points: shape === "turned" ? rows(o["points"], w, "points", 2, 40, 2) : shape === "plate" ? rows(o["points"], w, "points", 3, 64, 2) : shape === "pipe" ? rows(o["points"], w, "points", 2, 40, 3) : [],
            holes: shape === "plate" && o["holes"] !== undefined ? Array.isArray(o["holes"]) && o["holes"].length <= 6 ? o["holes"].map((h, k)=>rows(h, w, `holes[${k}]`, 3, 40, 2)) : (say(w, '"holes" must be a list with at most 6 shapes'), []) : [],
            balls: shape === "soft" && o["balls"] !== undefined ? rows(o["balls"], w, "balls", 0, 40, 4) : [],
            rods: shape === "soft" && o["rods"] !== undefined ? rows(o["rods"], w, "rods", 0, 30, 8) : [],
            cuts: shape === "soft" && o["cuts"] !== undefined ? rows(o["cuts"], w, "cuts", 0, 10, 4) : [],
            blend: num(o, "blend", w, 0.001, 0.4, 0.05),
            closed: o["closed"] === true,
            text: shape === "sign" ? words(o, "text", w, 40) : "",
            ink: color(o["ink"], w, "ink", "#ffffff"),
            pattern: obj(pat) ? {
                kind: one(pat, "kind", w, [
                    "stripes",
                    "dots",
                    "checks"
                ]),
                color: color(pat["color"], w, "pattern.color", "#ffffff"),
                size: num(pat, "size", w, 0.02, 2, 0.2)
            } : null,
            copies: obj(rep) ? {
                count: Math.round(num(rep, "count", w, 2, 60)),
                at: three(rep, "at", w, 3, [
                    0,
                    0,
                    0
                ]),
                turn: three(rep, "turn", w, 360, [
                    0,
                    0,
                    0
                ])
            } : null
        };
        if (shape === "soft") {
            if (!p.balls.length && !p.rods.length) say(w, 'needs "balls" or "rods"');
            if ([
                ...p.balls,
                ...p.cuts
            ].some((q)=>q[3] < 0.01) || p.rods.some((q)=>q[6] < 0.005 || q[7] < 0.005)) say(w, "a radius is too small");
        }
        if (shape === "turned" && p.points.some((q)=>q[0] < 0)) say(w, "the first number of a point is the radius and cannot be negative");
        return p;
    });
    const ids = new Map();
    parts.forEach((p, i)=>{
        if (!p.id) return;
        if (ids.has(p.id)) say(`parts[${i}]`, `the id "${p.id}" is used twice`);
        ids.set(p.id, p);
    });
    parts.forEach((p, i)=>{
        if (p.in && !ids.has(p.in)) say(`parts[${i}]`, `"in" names "${p.in.slice(0, 30)}", and no part has this id`);
        for(let q = p, n = 0; q?.in; q = ids.get(q.in))if (++n > 12) {
            say(`parts[${i}]`, "parts are nested too deep, or in a circle");
            p.in = undefined;
            break;
        }
        if (p.in && ids.get(p.in)?.copies) say(`parts[${i}]`, `"${p.in}" has copies, so nothing can be in it`);
    });
    if (!parts.some((p)=>p.shape !== "group")) say("parts", "there is nothing to see");
    if (parts.filter((p)=>p.shape === "soft").length > MOST.soft) say("parts", `at most ${MOST.soft} soft shapes`);
    if (parts.reduce((n, p)=>n + p.balls.length + p.rods.length + p.cuts.length, 0) > MOST.lumps) say("parts", `at most ${MOST.lumps} balls and rods in all soft shapes together`);
    const weight = parts.reduce((n, p)=>n + heavy(p), 0);
    if (weight > MOST.triangles) say("parts", `too heavy: about ${weight} triangles, and ${MOST.triangles} is the most`);
    const delayed = (o, w)=>({
            delay: num(o, "delay", w, 0, 20, 0)
        }), again = (o, w)=>({
            every: num(o, "every", w, 0.15, 20, 1)
        });
    const moves = many(raw["moves"], "moves", MOST.moves).map((o, i)=>{
        const w = `moves[${i}]`, part = typeof o["part"] === "string" ? o["part"] : "";
        only(o, w, "part when seconds delay ease keys spin");
        if (!ids.has(part)) say(w, `"part" must be the id of a part, and "${part.slice(0, 30)}" is not one`);
        if (ids.get(part)?.copies) say(w, `"${part}" has copies. Put it into a group and move the group`);
        const spin = o["spin"] === undefined ? null : three(o, "spin", w, 3000, [
            0,
            0,
            0
        ]);
        const keys = o["keys"] === undefined ? [] : many(o["keys"], `${w}.keys`, 24).map((k, j)=>{
            const x = `${w}.keys[${j}]`;
            only(k, x, "t at turn scale glow ease");
            return {
                ...k["ease"] === undefined ? {} : {
                    ease: one(k, "ease", x, EASES)
                },
                t: num(k, "t", x, 0, 1),
                at: three(k, "at", x, 4, [
                    0,
                    0,
                    0
                ]),
                turn: three(k, "turn", x, 3600, [
                    0,
                    0,
                    0
                ]),
                scale: sizes(k, "scale", x),
                glow: num(k, "glow", x, -4, 4, 0)
            };
        });
        if (!spin && keys.length < 2) say(w, 'needs "spin", or at least two "keys"');
        if (spin && keys.length) say(w, 'has "spin" and "keys". Use two moves');
        if (keys.some((k, j)=>j && k.t <= keys[j - 1].t)) say(w, 'the "t" of the keys must grow');
        return {
            part,
            when: one(o, "when", w, WHENS),
            seconds: num(o, "seconds", w, 0.05, 30, 1),
            ...delayed(o, w),
            ease: one(o, "ease", w, EASES, "smooth"),
            keys,
            spin
        };
    });
    if (new Set(moves.map((m)=>m.part)).size > MOST.moving) say("moves", `at most ${MOST.moving} parts can move. Put parts into groups`);
    const told = Array.isArray(raw["moves"]) && raw["moves"].length > MOST.moves;
    if (!told && !moves.some((m)=>m.when === "press")) say("moves", 'nothing happens on a press: add a move with "when": "press"');
    if (!told && !moves.some((m)=>m.when === "busy")) say("moves", 'nothing moves while Ethereum confirms: add a move with "when": "busy"');
    const sparks = many(raw["sparks"], "sparks", MOST.sparks).map((o, i)=>{
        const w = `sparks[${i}]`;
        only(o, w, "when in at count colors size speed up spread gravity seconds delay every");
        if (o["in"] !== undefined && !ids.has(o["in"])) say(w, '"in" must be the id of a part');
        const c = o["colors"];
        if (!Array.isArray(c) || !c.length || c.length > 8) say(w, '"colors" must be a list of 1 to 8 colours');
        return {
            when: one(o, "when", w, WHENS),
            ...typeof o["in"] === "string" ? {
                in: o["in"]
            } : {},
            at: three(o, "at", w, 5, [
                0,
                0,
                0
            ]),
            count: Math.round(num(o, "count", w, 1, 120, 30)),
            colors: (Array.isArray(c) ? c.slice(0, 8) : []).map((v, k)=>color(v, w, `colors[${k}]`)),
            size: num(o, "size", w, 0.005, 0.3, 0.04),
            speed: num(o, "speed", w, 0, 8, 1),
            up: num(o, "up", w, -6, 8, 2),
            spread: num(o, "spread", w, 0, 1, 0.5),
            gravity: num(o, "gravity", w, -6, 12, 4),
            seconds: num(o, "seconds", w, 0.1, 6, 1.2),
            ...delayed(o, w),
            every: o["every"] === undefined ? 0 : num(o, "every", w, 0.15, 30)
        };
    });
    const sounds = many(raw["sounds"], "sounds", MOST.sounds).map((o, i)=>{
        const w = `sounds[${i}]`;
        only(o, w, "when wave from to seconds volume delay every");
        if (o["when"] === "idle") say(w, 'a fidget is silent while nobody uses it, so "when" cannot be idle');
        const from = num(o, "from", w, 30, 9000, 440);
        return {
            when: one(o, "when", w, WHENS),
            wave: one(o, "wave", w, WAVES),
            from,
            to: num(o, "to", w, 30, 9000, from),
            seconds: num(o, "seconds", w, 0.02, 4, 0.2),
            volume: num(o, "volume", w, 0.01, 1, 0.3),
            ...delayed(o, w),
            ...again(o, w)
        };
    });
    const fidget = {
        format: 1,
        name: words(raw, "name", "file", 40),
        button: words(raw, "button", "file", 24, "Press it"),
        parts,
        moves,
        sparks,
        sounds
    };
    if (!bad.length) {
        const { lo, hi } = bounds(fidget), r = (v)=>Math.round(v * 100) / 100;
        if (lo[1] < -0.08) say("size", `it goes ${r(-lo[1])} m into the ground. The floor is y = 0`);
        if (lo[1] > 0.12) say("size", `it hangs ${r(lo[1])} m over the ground. Its lowest point must be at y = 0`);
        if (hi[1] > ROOM.tall) say("size", `it is ${r(hi[1])} m tall, and ${ROOM.tall} m is the most`);
        if (hi[1] < 0.6) say("size", "it is lower than 0.6 m, so nobody would see it");
        if (lo[0] < -ROOM.wide / 2 || hi[0] > ROOM.wide / 2) say("size", `it reaches from x ${r(lo[0])} to ${r(hi[0])}, and its place goes from ${-ROOM.wide / 2} to ${ROOM.wide / 2}`);
        if (lo[2] < -ROOM.deep / 2 || hi[2] > ROOM.deep / 2) say("size", `it reaches from z ${r(lo[2])} to ${r(hi[2])}, and its place goes from ${-ROOM.deep / 2} to ${ROOM.deep / 2}`);
    }
    return {
        fidget: bad.length ? null : fidget,
        problems: bad
    };
}
if (import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1] ?? "").href) {
  const fs = await import("node:fs"), file = process.argv[2] ?? "widget.json", text = fs.readFileSync(file, "utf8"); let raw = null; try { raw = JSON.parse(text); } catch (e) { console.log("not ok\n- " + e.message); process.exit(1); }
  const { fidget, problems } = check(raw); if (text.length > MOST.bytes) problems.push(`file: ${text.length} characters, and ${MOST.bytes} is the most`);
  if (problems.length || !fidget) { console.log("not ok\n" + problems.map((p) => "- " + p).join("\n")); process.exit(1); } const { lo, hi } = bounds(fidget), r = (v) => Math.round(v * 100) / 100;
  console.log(`ok  ${fidget.name}: ${fidget.parts.length} parts, ${fidget.moves.length} moves, about ${fidget.parts.reduce((n, p) => n + heavy(p), 0)} triangles, ${r(hi[0] - lo[0])} m wide, ${r(hi[1])} m tall, ${r(hi[2] - lo[2])} m deep`);
}
