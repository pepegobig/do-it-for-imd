# Hook games

One plain page with the games of Do It For IMD that are only a Uniswap v4 hook. A new game starts from this page and gets a world of its own.
`toy`, `teams` and `goal` are open: they have only the simplest rules, and the player who orders the game describes everything else.

Everybody plays the same round together. There are two moves, left and right. In the arcade a left move stands for a buy and a right move for a sell in the
game's own pool. The arcade makes the swaps, counts the moves, runs the rules and sends the state. The page only draws the state and sends the player's moves.

| kind | Game | left | right |
|---|---|---|---|
| `tug` | Tug of war: two teams pull a rope | pulls the flag to the left | pulls it to the right |
| `boss` | Boss fight: all against one boss | hits the left side | hits the right side |
| `fires` | Two fires: keep both burning until sunrise | feeds the left fire | feeds the right fire |
| `boat` | Wobbly boat: balance it until the harbour | leans to the left | leans to the right |
| `last` | Last one standing: have the crown when time runs out | takes the crown | takes the crown |
| `toy` | Fidget toy: nobody wins or loses, and it has no end | a move | a move |
| `teams` | Two teams: the side with more moves wins when time runs out | a move for the left team | a move for the right team |
| `goal` | One goal: both bars must be full before time runs out | fills the left bar | fills the right bar |

## Files

- `index.html`: the settings (`kind`, `size`), the buttons, the words and the sounds. `?kind=boat&size=1` shows another game while you work, as long as the settings have `choose`. Delete `choose` in a finished game.
- `scenes.js`: the pictures. Replace them with the world of your game.
- `arcade.js`: talks to the arcade, or runs a practice round with computer players when there is no arcade. Keep it as it is.
- `engine.js`: the rules. Keep it as it is, because the arcade counts with the same rules.

`python3 -m http.server` in this folder, then open http://localhost:8000. There is no build step.

## The state

`subscribe(fn)` gives it, about four times a second and after every move.

| Field | Meaning |
|---|---|
| `phase` | `waiting` (the first move starts the round), `running`, or `over` for six seconds |
| `round`, `players` | the number of the round, and how many people moved in it |
| `ready` | the player may move now. There are two seconds between two moves |
| `left`, `right` | 0 to 1. `tug`: how far the flag is on each side, 1 is over the line. `boss`: hearts left, both the same. `fires`: how big each fire is. `boat`: how far it leans to each side, 1 tips it over. `toy` and `teams`: the share of the moves on each side. `goal`: how full each bar is |
| `moves` | `toy` and `teams`: the moves of each side in this round, `{ left, right }`. Otherwise null |
| `aim` | `boss`: the side that is open now. `boat`: the side that the wave comes from. Otherwise null |
| `seconds` | until the round ends by itself, or null. A `toy` has no clock: its round ends silently after half a minute without a move |
| `holder` | `last`: the name of the one who has the crown |
| `won` | after a round: `left` or `right` (that team), `all`, `last`, or `none` when it is lost or a draw. With `last` and only one player nobody wins, and everybody who watches must read that |
| `youWon`, `yourSide`, `yourMoves` | this player's part in the round |
| `score` | how many rounds ended with each `won` |
| `feed` | the last eight moves, newest first: `who`, `side`, `real` when it was a swap with own coins, and `at`, the time in milliseconds. A move is new when its `at` is greater than the last one you saw. One player can make eight equal moves |
| `pot` | tokens that the arcade can still give to winners, or null |
| `arcade` | false in practice |

MIT, see `LICENSE`.
