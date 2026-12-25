// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {SafeCast} from "v4-core/src/libraries/SafeCast.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {BalanceDelta} from "v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, toBeforeSwapDelta} from "v4-core/src/types/BeforeSwapDelta.sol";

/// @title One hook for every game of Do It For IMD
/// @notice Each game has a pool of its own with imdUSD and DOITFORIMD, and its number is the pool's tick spacing. A game pool holds no
/// liquidity. The hook makes each swap in the home pool, where all DOITFORIMD trades, and takes 1% of the DOITFORIMD side: 0.75% for the
/// prizes of the game, 0.25% for the donations that let other people play for free. Players earn the prizes by playing. No swap wins anything.
/// @dev The hook never holds a balance: both parts leave in the same swap. It has no owner, no setting, no upgrade and no way to pause.
contract ArcadeHook {
    using SafeCast for uint256;

    uint256 public constant PRIZE_BPS = 75;
    uint256 public constant DONATION_BPS = 25;
    uint256 private constant BPS = 10_000;

    IPoolManager public immutable poolManager;
    /// @notice currency0 of the home pool and of every game pool.
    Currency public immutable money;
    /// @notice currency1 of the home pool and of every game pool. The fee is always taken in this coin.
    Currency public immutable token;
    uint24 public immutable homeFee;
    int24 public immutable homeTickSpacing;
    IHooks public immutable homeHooks;
    /// @notice Pays the players of all games. `games` says how much belongs to which game.
    address public immutable prizes;
    address public immutable donations;

    struct Game {
        uint128 prizes; // DOITFORIMD that its swaps brought for its players
        uint128 donations;
        uint64 swaps;
    }

    mapping(PoolId => Game) public games;

    error OnlyPoolManager();
    error WrongAddress();
    error WrongPool();
    error NoLiquidity();
    error ExactInputOnly();
    error PartialFill();

    event GameOpened(PoolId indexed poolId, int24 indexed game);
    /// @param player The address that the swapper named in hookData, or zero. It has no rights, so nobody checks it.
    event GameSwap(
        PoolId indexed poolId, address indexed player, bool buy, uint256 moneyAmount, uint256 tokenAmount, uint256 prize, uint256 donation
    );

    constructor(IPoolManager manager, PoolKey memory home, address prizes_, address donations_) {
        if (
            address(manager) == address(0) || prizes_ == address(0) || donations_ == address(0) || home.currency0.isAddressZero()
                || !(home.currency0 < home.currency1) || address(home.hooks) == address(this)
        ) revert WrongAddress();
        poolManager = manager;
        money = home.currency0;
        token = home.currency1;
        homeFee = home.fee;
        homeTickSpacing = home.tickSpacing;
        homeHooks = home.hooks;
        prizes = prizes_;
        donations = donations_;
        Hooks.validateHookPermissions(IHooks(address(this)), getHookPermissions());
    }

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        _;
    }

    function getHookPermissions() public pure returns (Hooks.Permissions memory permissions) {
        permissions.beforeInitialize = true;
        permissions.beforeAddLiquidity = true;
        permissions.beforeSwap = true;
        permissions.beforeSwapReturnDelta = true;
    }

    /// @notice The pool in which every swap is made.
    function homePool() public view returns (PoolKey memory) {
        return PoolKey(money, token, homeFee, homeTickSpacing, homeHooks);
    }

    /// @notice The pool of a game. Anybody may open it: its price means nothing, and its fees go to the same two addresses.
    function poolOf(int24 game) public view returns (PoolKey memory) {
        return PoolKey(money, token, 0, game, IHooks(address(this)));
    }

    function beforeInitialize(address, PoolKey calldata key, uint160) external onlyPoolManager returns (bytes4) {
        if (!(key.currency0 == money) || !(key.currency1 == token) || key.fee != 0) revert WrongPool();
        emit GameOpened(key.toId(), key.tickSpacing);
        return IHooks.beforeInitialize.selector;
    }

    /// @notice Coins in a game pool would never trade, so nobody can put any there.
    function beforeAddLiquidity(address, PoolKey calldata, ModifyLiquidityParams calldata, bytes calldata)
        external
        view
        onlyPoolManager
        returns (bytes4)
    {
        revert NoLiquidity();
    }

    /// @notice Makes the whole swap in the home pool. Only swaps with an exact input work. The price limit of the swap is not used, because it
    /// speaks of the game pool: the router's least output protects the swapper.
    /// @dev The manager calls this only for pools that beforeInitialize let through. The returned delta cancels the outer swap, so the game
    /// pool itself never moves, and the hook's own deltas add up to zero.
    function beforeSwap(address, PoolKey calldata key, SwapParams calldata params, bytes calldata hookData)
        external
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        if (params.amountSpecified >= 0 || params.amountSpecified < -int256(type(int128).max)) revert ExactInputOnly();
        uint256 input = uint256(-params.amountSpecified);
        bool buy = params.zeroForOne;
        uint256 output;
        uint256 prize;
        uint256 donation;
        if (buy) {
            output = _swapAtHome(true, input);
            (prize, donation) = _parts(output);
            output -= prize + donation;
        } else {
            (prize, donation) = _parts(input);
            output = _swapAtHome(false, input - prize - donation);
        }

        PoolId id = key.toId();
        Game storage game = games[id];
        game.prizes += prize.toUint128();
        game.donations += donation.toUint128();
        game.swaps++;
        emit GameSwap(
            id,
            hookData.length == 32 ? address(uint160(uint256(bytes32(hookData)))) : address(0),
            buy,
            buy ? input : output,
            buy ? output : input,
            prize,
            donation
        );

        if (prize != 0) poolManager.take(token, prizes, prize);
        if (donation != 0) poolManager.take(token, donations, donation);
        return (IHooks.beforeSwap.selector, toBeforeSwapDelta(input.toInt128(), -output.toInt128()), 0);
    }

    function _parts(uint256 amount) private pure returns (uint256 prize, uint256 donation) {
        prize = amount * PRIZE_BPS / BPS;
        donation = amount * DONATION_BPS / BPS;
    }

    /// @dev Swaps exactly `input` in the home pool and returns what comes out. It fails when the pool cannot take all of it.
    function _swapAtHome(bool buy, uint256 input) private returns (uint256 output) {
        BalanceDelta delta = poolManager.swap(
            homePool(),
            SwapParams(buy, -int256(input), buy ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1),
            ""
        );
        (int128 paid, int128 got) = buy ? (delta.amount0(), delta.amount1()) : (delta.amount1(), delta.amount0());
        if (int256(paid) != -int256(input) || got <= 0) revert PartialFill();
        output = uint256(uint128(got));
    }
}
