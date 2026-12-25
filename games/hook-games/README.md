# Hook games

One plain page with the five games of Do It For IMD that are only a Uniswap v4 hook. A new game starts from this page and gets a world of its own.

Everybody plays the same round together. There are two moves, left and right. In the arcade a left move stands for a buy and a right move for a sell in the
game's own pool. The arcade makes the swaps, counts the moves, runs the rules and sends the state. The page only draws the state and sends the player's moves.

| kind | Game | left | right |
|---|---|---|---|
| `tug` | Tug of war: two teams pull a rope | pulls the flag to the left | pulls it to the right |
| `boss` | Boss fight: all against one boss | hits the left side | hits the right side |
| `fires` | Two fires: keep both burning until sunrise | feeds the left fire | feeds the right fire |
| `boat` | Wobbly boat: balance it until the harbour | leans to the left | leans to the right |
| `last` | Last one standing: have the crown when time runs out | takes the crown | takes the crown |

## Files

- `index.html`: the settings (`kind`, `size`), the buttons, the words and the sounds. `?kind=boat&size=1` shows another game while you work.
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
| `left`, `right` | 0 to 1. `tug`: how far the flag is on each side, 1 is over the line. `boss`: hearts left, both the same. `fires`: how big each fire is. `boat`: how far it leans to each side, 1 tips it over |
| `aim` | `boss`: the side that is open now. `boat`: the side that the wave comes from. Otherwise null |
| `seconds` | until the round ends by itself, or null |
| `holder` | `last`: the name of the one who has the crown |
| `won` | after a round: `left` or `right` (that team), `all`, `last`, or `none` when it is lost or a draw |
| `youWon`, `yourSide`, `yourMoves` | this player's part in the round |
| `score` | how many rounds ended with each `won` |
| `feed` | the last eight moves, newest first: `who`, `side`, and `real` when it was a swap with own coins |
| `pot` | tokens that the arcade can still give to winners, or null |
| `arcade` | false in practice |

MIT, see `LICENSE`.
