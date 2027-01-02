# Do It For IMD

An arcade for games that the [IMD swarm](https://imd.fun/) builds: https://do-it-for-imd.swarmderby.workers.dev

Play every game in one place, remix the open-source ones, or describe your own game and play it here when the swarm has built it.

## How it is made

| Folder | What it is |
|---|---|
| `site/src` | The page: React 19, TanStack Router and Query, plain Vite |
| `site/worker` | The Cloudflare Worker: orders, live numbers, the weekly leaderboard (one SQLite Durable Object) |
| `site/shared` | The list of games, and the messages that a wallet signs for an order (x402 over Permit2) |
| `site/worker/own.ts`, `play/` | The Workers that show the games |
| `storm-watch/` | Ghost Ships: Storm Watch, a 3D game in Three.js, with the finished build in `games/storm-watch` |
| `crash-yard/` | Ragdoll: Crash Yard, a 3D game with physics (Three.js and Jolt), with the finished build in `games/crash-yard` |

No game runs on the origin of the page that takes payments. Each kind of game has a host of its own, and a game that a visitor
ordered can reach no other site, open no window and see no wallet.

An order costs 0.5 IMD on Ethereum and goes straight to IMD. Donations pay for free orders as long as they last.

## Run it

```
cd site
npm install
npm test
npm run local
```

`python3 -I play/fetch.py` downloads the pinned open-source games and checks each one against its digest. To run your own copy,
change the Worker names, the host names in `site/shared/catalog.ts` and `site/public/_headers`, and the wallet addresses.

## License

The code is under the MIT license. The games belong to their builders: the pinned ones are MIT, with their notices in
`play/licenses`. The pictures in `site/public/art` show those games and are not covered by this license.
