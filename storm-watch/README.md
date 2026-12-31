# Ghost Ships: Storm Watch

A 3D game for the browser. You keep a lighthouse. Hold the light on the ghost ships until they burn, or they reach the rocks.

- Five nights: a calm dusk, moonlight, fog, a blood moon and a storm.
- Turn the light with the mouse, a finger, the arrow keys or a gamepad. Space sounds the horn.
- It needs WebGL 2. It lowers the picture by itself on slow devices, and the pause has a choice.

## Build

Node.js 24.

```sh
npm install
npm test         # plays all five nights without a picture
npm run build    # writes ../games/storm-watch
```

The finished game is a folder of plain files: `../games/storm-watch`. It loads nothing from other hosts.

## Where things are

| File | What it holds |
| --- | --- |
| `src/levels.ts`, `src/sim.ts` | The nights and the rules, without any picture |
| `src/world.ts` | Shows the rules: camera, ships, coins, boats |
| `src/ocean.ts` | The sea: long swells and a wave spectrum on the graphics card |
| `src/sky.ts` | The sky, the moon and the weather of each night |
| `src/shared.ts` | The one light model: lamp, moon, lightning and air |
| `src/ships.ts`, `src/coast.ts` | Ghost ships, lighthouse, cliffs, harbour, coins, boats |
| `src/effects.ts`, `src/post.ts` | Fire, spray, rain, lightning, light shafts, glow |
| `src/audio.ts` | All sound, made in the browser |
| `tools/` | Turns the original models into small files |

`#test` at the end of the address stops the clock and gives the tests a handle (`window.watch`).

## Models and pictures

All from [Poly Haven](https://polyhaven.com), public domain (CC0): `ship_pinnace`, `dutch_ship_large_01`, `dutch_ship_large_02`, `dutch_ship_medium`, `coastal_cliff_02`, `namaqualand_cliff_02`, `modular_wooden_pier`, `lateral_sea_marker`, and the surfaces `white_rough_plaster`, `rusty_metal_02`, `green_metal_rust` and `cliff_side`.

`python3 tools/fetch.py model 1k <names>` and `tex 1k <names>` get the originals into `ph/`. Then `node tools/assets.mjs ph` and `node tools/surfaces.mjs ph` make the files of the game.

## License

MIT. The rules come from [Ghost Ships](https://github.com/identity-md-launches/launch-3884-do-imd-game-order), which the IMD swarm built (MIT). Three.js is MIT. The fonts IM Fell Double Pica SC and Barlow Semi Condensed are under the SIL Open Font License.
