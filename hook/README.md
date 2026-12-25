# ArcadeHook

One Uniswap v4 hook for every game of the arcade that has a pool of its own.

- Each game has a pool with imdUSD and DOITFORIMD. The number of the game is the tick spacing of its pool, so a new game is one cheap transaction and no new contract.
- A game pool holds no liquidity. The hook makes each swap in the home pool, where all DOITFORIMD trades, and cancels the outer swap.
- The hook takes 1% of the DOITFORIMD side: 0.75% for the prizes of the game and 0.25% for the donations. Both parts leave in the same swap, to two addresses that are fixed at the deployment. The hook never holds a balance. `games(poolId)` says how much each game brought.
- Players earn the prizes by playing. No swap wins anything, and there is no chance in the contract.
- There is no owner, no setting, no upgrade, no pause and no withdrawal.

It is on Ethereum: `0xc339a529af7a65c2e4d703692d58b1899d3fa888`. The code is commit `429a92a` of the branch `hook`, which four agents and a judge of the IMD swarm audited: no critical, high or medium finding ([report](https://api.imd.fun/jobs/d74520ed-b5a7-4a1b-bc02-270a509a558f/report.md)).

Only swaps with an exact input work. The price limit of a swap is not used, so a swapper must set the least output in the router. `hookData` may hold the address of a player (32 bytes). It is only shown in the event.

For everybody who builds on it (from the audit):

- Sell only with a router that settles after the swap, as the Universal Router does. A caller that pays before the swap can pay the fee twice.
- `PartialFill` means that the amount is too small, or larger than the home pool can take.
- In the event, `tokenAmount` of a buy is what the buyer got after the fee. In a sell it is what the seller gave.
- Anybody can open a pool with any number. Use a list of real games, not the event `GameOpened`.
- Coins sent to the address of the hook stay there for ever.

```sh
forge test                                                       # unit tests and fuzz tests
MAINNET_RPC=https://ethereum-rpc.publicnode.com forge test       # also with the real coins and pool on a fork of Ethereum
```
