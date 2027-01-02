# Ragdoll: Crash Yard

A 3D game for the browser. You are the new engineer at a crash test center. The dummies stand, walk, stumble, fall and get up by their own muscles, and it is your job to make them fly.

- Five test days with twenty timed tasks each: a hall at noon, in the evening and at night, and a mock town in the evening and at dusk.
- Eight tools: grab beam, sledgehammer, pistol, shotgun, sticky charges, air cannon, rockets, and a tablet that makes new dummies.
- Machines: a rotor, spring pads, a crash sled, gas tanks that blow up, crates that break, barrels and tyres that roll.
- Free play with every place, light and mood. The dummies are calm, brawl with each other or turn on you.
- A gore bar: Off shows white foam only and is the start value. Low and Full add red paint. Nothing in this game is a person.
- Mouse and keys, or touch. It needs WebGL 2 and WebAssembly. It lowers the picture by itself on slow devices.

## Build

Node.js 24.

```sh
npm install
npm test         # the rules and the physics, without a picture
npm run build    # writes ../games/crash-yard
```

The finished game is a folder of plain files: `../games/crash-yard`. It loads nothing from other hosts.

## Where things are

| File | What it holds |
| --- | --- |
| `src/dummy.ts` | A dummy: fifteen bodies, muscles, balance, steps, falls, getting up, moods, damage |
| `src/phys.ts` | A thin layer over the Jolt physics engine |
| `src/yard.ts` | The yard: player, tools, machines, explosions, things that break. It knows no pictures and no sounds |
| `src/tasks.ts`, `src/levels.json` | The test days, the twenty tasks and the score |
| `src/places.ts` | The hall and the town as plain data. Drawing, physics and the light baker all read it |
| `src/stage.ts` | The picture: baked light, sun, soft shadows, light shafts, glow |
| `src/dolls.ts`, `src/view.ts`, `src/fx.ts`, `src/paint.ts` | The dummies, the machines and tools, smoke and paint, signs |
| `src/main.ts` | Screens, settings and the loop |
| `tools/` | Makes the files in `../games/crash-yard/assets` |

`#test` at the end of the address stops the clock and gives the tests a handle on `window`.

## The files in assets

| Tool | What it makes |
| --- | --- |
| `tools/fetch.py` | Gets the originals: `model 1k <names>`, `tex 1k <names>`, `hdri 1k <names>`, into `ph/` |
| `tools/assets.mjs ph` | The models |
| `tools/surfaces.mjs ph` | The surfaces, and `src/means.json` |
| `tools/sky.mjs ph` | The two skies |
| `tools/dummy.mjs` | The dummy, sculpted from shapes in code. It uses `../site/tools/shapes.mjs` |
| `tools/bake.mjs ph` | The light of each place: a small path tracer. Run it after every change to `src/places.ts` or `src/skins.ts` |
| `tools/mirror.mjs <Chrome>` | What shiny things reflect, taken from the built game in a browser. Run it after a new bake, then build again |
| `tools/levels.mjs` | Copies the four levels of the first game |

The start must stay gentle. `Stage.warm` draws every kind of thing once, one after the other, because a first picture that needs all shaders at once freezes the browser. Keep these rules:

- No glass with `transmission` in a model: three.js then draws the whole scene twice in every frame (`src/models.ts` replaces it).
- No new kind of material after `warm`, and no change of the edge smoothing while the game runs.

Browsers keep the files in `assets/` for a week, so a changed file needs a new name once the game is public.

All models, surfaces and skies are from [Poly Haven](https://polyhaven.com), public domain (CC0). The names are in `tools/assets.mjs`, `src/skins.ts` and `tools/sky.mjs`.

## License

MIT. The rules, four of the five levels and the controls come from the [Ragdoll game](https://github.com/identity-md-launches/launch-4041-do-imd-game-order) ("Flopyard", MIT, Flopyard contributors), which the IMD swarm built. [Jolt Physics](https://github.com/jrouwe/JoltPhysics.js) and Three.js are MIT. The font Barlow Condensed is under the SIL Open Font License.
