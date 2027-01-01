# Fidget workshop

A fidget is a 3D object in the fidget park of Do It For IMD (https://do-it-for-imd.swarmderby.workers.dev). It stands on the grass like the gong or the slot
machine there. A visitor walks up to it and presses one button. The press is a real swap on Ethereum, and the fidget moves, glows and makes sounds until
Ethereum confirms the swap. Nobody wins or loses. It is only fun to press, again and again.

You describe the fidget in `widget.json`. The park draws it from this description, so there is no code to write, and no other file changes how it looks.

| File | What it is |
|---|---|
| `widget.json` | **The fidget. This is the file that you write.** |
| `examples/` | Three finished fidgets: `frog-in-the-box.json` and `volcano.json` are small, and `claw-machine.json` shows how far it can go. Read them first, and do not copy them |
| `check.mjs` | `node check.mjs` says `ok`, or what is wrong. The park uses the same rules |
| `index.html`, `viewer.js`, `display.woff2` | Shows `widget.json` with the code of the park. Keep them as they are |

`python3 -m http.server` in this folder, then open http://localhost:8000. Drag to look at it from all sides. There is no build step.

To see a moment without waiting, add `?still=2.5`: a picture 2.5 seconds after the press. `?still=-1` is before it. `&view=side`, `&view=back` and `&view=top`
turn the camera, `&clean=1` hides the green frame and the visitor, and `?file=examples/volcano.json` shows another file. `document.body.dataset.ready` is `"1"`
when the picture is there. The button takes five seconds here. In the park it takes as long as Ethereum needs, from 5 to 60 seconds: with `&busy=30` the page
waits half a minute too, so `?still=12&busy=30` shows the middle of a long wait.

## The place

Metres. `y` is up, the grass is `y = 0`, and the player stands in front, at `+z`. The fidget may use 2.6 m in `x`, 2.2 m in `z` and 3.4 m in height when it
stands still, and it can move a little outside of that. A visitor is 1.36 m tall, so most fidgets look right between 1.2 and 2.8 m. It is night in the park,
with warm lamps in front: use strong, light colours and something that glows. The back gets little light, so give it a lamp or a sign of its own when it matters.

## widget.json

```json
{ "format": 1, "name": "Frog in the Box", "button": "Turn the crank", "parts": [], "moves": [], "sparks": [], "sounds": [] }
```

`name` has at most 40 characters. `button` has at most 24, and says what the player does: "Ring the bell", "Feed the cat".

### parts

Up to 150, and 65,000 triangles together. `node check.mjs` counts them: a `soft` shape is about 6,000, a `ring` 1,100, a `ball` 900, a `pill` 700, a round `box` 300, and the others are
light. `copies` count each time. Every part has a `shape`. All of them can have:

| Key | Meaning | Without it |
|---|---|---|
| `at` | where its middle is: `[x, y, z]` | `[0, 0, 0]` |
| `turn` | degrees around x, y and z. It turns around z first, then y, then x | `[0, 0, 0]` |
| `scale` | one number, or `[x, y, z]` | 1 |
| `color` | `"#ff8a5c"` | grey |
| `look` | `matte`, `plastic`, `metal`, `glass` (clear: with a dark colour one sees best what is behind it), `glow` (a light), `toon` (like a drawing, with an ink line: good for figures) | `plastic` |
| `glow` | light that it gives, 0 to 4 | 0 |
| `pattern` | `{ "kind": "stripes" or "dots" or "checks", "color": "#ffffff", "size": 0.2 }` | none |
| `id` | a name, needed when it moves or when other parts are in it | none |
| `in` | the `id` of the part that it belongs to. It moves with that part, and its `at` counts from there. This can be any part with an `id`, not only a `group`: a head can hold its eyes | none |
| `copies` | `{ "count": 8, "turn": [0, 45, 0], "at": [0, 0, 0] }`: the same part again, each time turned and moved by this much around the middle | none |

| `shape` | Its own keys |
|---|---|
| `group` | nothing to see. It holds other parts, and it is the hinge when it moves: a lid turns around the `at` of its group |
| `box` | `size` [wide, high, deep], `round` (the edges, in metres) |
| `ball` | `size` radius, or [x, y, z] for an egg |
| `can` | `size` [radius at the top, radius at the bottom, height]. One radius can be 0 for a point |
| `ring` | `size` [radius, thickness], `arc` in degrees. It stands upright and looks to you |
| `pill` | `size` [radius, length of the straight part]. It stands upright |
| `turned` | `points` [[radius, y], ...] from the bottom to the top, turned around y like on a potter's wheel: vases, bells, mushrooms |
| `plate` | `points` [[x, y], ...], an outline that gets thick: stars, hearts, gears, arrows. `size` [thickness], `round`, and `holes` [[[x, y], ...]] |
| `pipe` | `points` [[x, y, z], ...], a smooth tube through them. `size` radius, `closed` |
| `soft` | balls and rods that melt together: animals, faces, clouds, hands. `balls` [[x, y, z, radius], ...], `rods` [[x, y, z, x, y, z, radius, radius], ...], `cuts` (balls that are taken away), `blend` 0.02 to 0.2. At most 8 in one fidget, with 120 balls and rods together |
| `sign` | `text` (at most 40 characters), `size` [wide, high], `color` (the board), `ink` (the letters). It looks to `+z` |

### moves

A press has four times, and each move belongs to one of them (`when`):

| `when` | Plays |
|---|---|
| `idle` | always, again and again, also while the others play. Keep it small: breathing, blinking |
| `press` | once, at the press. **What it ends with stays until `done` begins**, so a lid that opens stays open |
| `busy` | again and again until Ethereum confirms. This is the long part, 5 to 60 seconds. Make it a pleasure to watch |
| `done` | once, at the end. It begins with its first key, so start it where `press` ended, and it ends at rest |

```json
{ "part": "lid", "when": "press", "seconds": 0.5, "delay": 0.9, "ease": "back", "keys": [{ "t": 0 }, { "t": 1, "turn": [-118, 0, 0] }] }
```

`t` goes from 0 to 1 over the `seconds`. A key can have `at` (metres), `turn` (degrees), `scale` (times) and `glow`. They are added to how the part stands at rest, and a
key that says nothing means at rest. `ease` works between each two keys: `smooth`, `linear`, `bounce`, `back` (goes a little too far and comes back), `snap`. A key can have
an `ease` of its own, for the way to the next key. `delay` counts once, at the start, and not in each round.

- Several moves of one part add up. So one move can lift it, and another one can shake it at the same time.
- The moves of `busy` together must end where they began, or there is a jump in each round. Ethereum can answer at any moment: then the busy pose melts away in a third of a second, and `done` begins.
- A part cannot change what it is `in`. When a claw grabs something, give both the same keys from that moment on.
- `"scale": 0.01` hides a part, and `glow` lights the part and everything in it that has no moves of its own.

 For a wheel, use `"spin": [0, 0, 360]` (degrees in a second) in place of `keys`. Up to 80 moves and 32 parts that move. To move many parts, put
them into one group. A fidget needs at least one move for `press` and one for `busy`.

### sparks

Up to 8 clouds of small lights: confetti, steam, lava, bubbles, coins.

```json
{ "when": "press", "at": [0, 1.3, 0], "count": 60, "colors": ["#ff6fa8", "#ffe27a"], "size": 0.05, "speed": 1.3, "up": 3.6, "spread": 0.8, "gravity": 6, "seconds": 1.6, "delay": 0.9 }
```

`press` and `done` throw them once, `idle` and `busy` are a stream, and `every` turns the stream of `busy` into bursts: `"delay": 2, "every": 4.5`. `in` binds the cloud to a part. Smoke and bubbles rise
with a `gravity` below 0. They fly about 2 × `speed` × `spread` × `seconds` metres to the sides, and `up` × `seconds` high before `gravity` pulls them down.

### sounds

Up to 24, made in the browser. None when nobody presses.

```json
{ "when": "busy", "wave": "sine", "from": 320, "to": 470, "seconds": 0.18, "every": 0.55, "volume": 0.2 }
```

`wave`: `sine`, `triangle`, `square`, `sawtooth` or `noise`. `from` and `to` are hertz: with two numbers the tone slides. `every` repeats a `busy` sound. A few notes with a growing
`delay` are a tune.

## What makes a good fidget

- One clear idea that a visitor understands from ten metres away, and one surprise when it is pressed.
- A strong outline, 25 to 120 parts, three or four main colours, and a mix of looks: some metal, some glow, one soft figure.
- No part floats in the air without a reason, and no two surfaces lie in the same plane, because they flicker.
- The press answers at once. The busy part has a rhythm and does not get boring after 30 seconds. The end is satisfying: a thump, a sigh, a small bow.
- It looks good from the side too, because people walk past it.

MIT, see `LICENSE`.
