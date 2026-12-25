// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {PoolManager} from "v4-core/src/PoolManager.sol";
import {PoolModifyLiquidityTest} from "v4-core/src/test/PoolModifyLiquidityTest.sol";
import {ModifyLiquidityParams} from "v4-core/src/types/PoolOperation.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import "./Base.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {
        _mint(msg.sender, 1e33);
    }
}

contract ArcadeHookTest is Base {
    using StateLibrary for IPoolManager;

    PoolModifyLiquidityTest internal lp;
    PoolKey internal game;

    event GameSwap(PoolId indexed poolId, address indexed player, bool buy, uint256 moneyAmount, uint256 tokenAmount, uint256 prize, uint256 donation);

    function setUp() public {
        manager = new PoolManager(address(this));
        router = new PoolSwapTest(manager);
        lp = new PoolModifyLiquidityTest(manager);
        IERC20 a = new Coin();
        IERC20 b = new Coin();
        (money, token) = address(a) < address(b) ? (a, b) : (b, a);
        home = PoolKey(Currency.wrap(address(money)), Currency.wrap(address(token)), 12_500, 60, IHooks(address(0)));
        manager.initialize(home, ONE * 100); // 10,000 tokens for one money
        for (uint256 i; i < 2; i++) (i == 0 ? money : token).approve(address(lp), type(uint256).max);
        lp.modifyLiquidity(home, ModifyLiquidityParams(-887220, 887220, 1e24, 0), "");
        hook = deployHook(home);
        game = hook.poolOf(1);
        manager.initialize(game, ONE);
        money.transfer(player, 1e30);
        token.transfer(player, 1e30);
        vm.startPrank(player);
        money.approve(address(router), type(uint256).max);
        token.approve(address(router), type(uint256).max);
        vm.stopPrank();
    }

    function test_onlyTheFourPermissionsThatItUses() public view {
        assertEq(uint160(address(hook)) & 0x3fff, FLAGS);
    }

    function testFuzz_buy(uint256 input) public {
        input = bound(input, 1e6, 1e22);
        uint256 state = vm.snapshotState();
        vm.prank(player);
        uint256 direct = uint128(swap(home, true, -int256(input), "").amount1());
        vm.revertToState(state);

        (uint256 moneyBefore, uint256 tokenBefore) = (money.balanceOf(player), token.balanceOf(player));
        vm.prank(player);
        swap(game, true, -int256(input), abi.encode(player));
        uint256 prize = direct * 75 / 10_000;
        uint256 donation = direct * 25 / 10_000;
        assertEq(moneyBefore - money.balanceOf(player), input, "pays exactly the input");
        assertEq(token.balanceOf(player) - tokenBefore, direct - prize - donation, "gets the home price less 1%");
        assertEq(token.balanceOf(prizes), prize);
        assertEq(token.balanceOf(donations), donation);
        assertHookIsEmpty();
        (uint128 p, uint128 d, uint64 n) = hook.games(game.toId());
        assertEq(p, prize);
        assertEq(d, donation);
        assertEq(n, 1);
    }

    function testFuzz_sell(uint256 input) public {
        input = bound(input, 1e9, 1e25);
        uint256 prize = input * 75 / 10_000;
        uint256 donation = input * 25 / 10_000;
        uint256 state = vm.snapshotState();
        vm.prank(player);
        uint256 direct = uint128(swap(home, false, -int256(input - prize - donation), "").amount0());
        vm.revertToState(state);

        (uint256 moneyBefore, uint256 tokenBefore) = (money.balanceOf(player), token.balanceOf(player));
        vm.prank(player);
        swap(game, false, -int256(input), "");
        assertEq(tokenBefore - token.balanceOf(player), input, "pays exactly the input");
        assertEq(money.balanceOf(player) - moneyBefore, direct, "gets what the rest brings at home");
        assertEq(token.balanceOf(prizes), prize);
        assertEq(token.balanceOf(donations), donation);
        assertHookIsEmpty();
    }

    function testFuzz_manySwapsAddUp(uint96[12] calldata amounts, uint16 directions) public {
        uint256 total;
        uint256 paid;
        for (uint256 i; i < amounts.length; i++) {
            bool buy = (directions >> i) & 1 == 0;
            uint256 input = bound(amounts[i], 1e9, 1e21);
            uint256 before = token.balanceOf(prizes) + token.balanceOf(donations);
            vm.prank(player);
            swap(game, buy, -int256(input), "");
            paid = token.balanceOf(prizes) + token.balanceOf(donations) - before;
            total += paid;
        }
        (uint128 p, uint128 d, uint64 n) = hook.games(game.toId());
        assertEq(uint256(p) + d, total);
        assertEq(p, token.balanceOf(prizes));
        assertEq(d, token.balanceOf(donations));
        assertEq(n, amounts.length);
        assertHookIsEmpty();
        assertEq(manager.getLiquidity(game.toId()), 0);
        (uint160 price,,,) = manager.getSlot0(game.toId());
        assertEq(price, ONE, "the game pool never moves");
    }

    function test_gamesAreKeptApart() public {
        PoolKey memory second = hook.poolOf(2);
        manager.initialize(second, ONE);
        vm.startPrank(player);
        swap(game, true, -1e18, "");
        swap(second, true, -2e18, "");
        swap(second, false, -1e20, "");
        vm.stopPrank();
        (uint128 p1,, uint64 n1) = hook.games(game.toId());
        (uint128 p2,, uint64 n2) = hook.games(second.toId());
        assertEq(n1, 1);
        assertEq(n2, 2);
        assertEq(uint256(p1) + p2, token.balanceOf(prizes));
        assertGt(p2, p1);
    }

    function test_theEventNamesThePlayerOfTheHookData() public {
        for (uint256 i; i < 3; i++) {
            bytes memory data = i == 0 ? abi.encode(player) : i == 1 ? bytes("") : abi.encodePacked(player);
            vm.expectEmit(true, true, false, false, address(hook));
            emit GameSwap(game.toId(), i == 0 ? player : address(0), true, 0, 0, 0, 0);
            vm.prank(player);
            swap(game, true, -1e18, data);
        }
    }

    function test_refusesAnExactOutput() public {
        vm.prank(player);
        vm.expectRevert();
        swap(game, true, 1e18, "");
        vm.prank(player);
        vm.expectRevert();
        swap(game, false, 1e18, "");
    }

    function test_refusesOtherPools() public {
        PoolKey memory bad = hook.poolOf(3);
        bad.fee = 3000;
        vm.expectRevert();
        manager.initialize(bad, ONE);
        bad = hook.poolOf(3);
        bad.currency0 = Currency.wrap(address(0));
        vm.expectRevert();
        manager.initialize(bad, ONE);
        IERC20 other = new Coin();
        bad = hook.poolOf(3);
        if (address(other) > address(money)) bad.currency1 = Currency.wrap(address(other));
        else bad.currency0 = Currency.wrap(address(other));
        vm.expectRevert();
        manager.initialize(bad, ONE);
    }

    function test_refusesLiquidity() public {
        vm.expectRevert();
        lp.modifyLiquidity(game, ModifyLiquidityParams(-10, 10, 1e18, 0), "");
    }

    function test_onlyTheManagerMayCallIt() public {
        SwapParams memory params = SwapParams(true, -1e18, TickMath.MIN_SQRT_PRICE + 1);
        vm.expectRevert(ArcadeHook.OnlyPoolManager.selector);
        hook.beforeSwap(player, game, params, "");
        vm.expectRevert(ArcadeHook.OnlyPoolManager.selector);
        hook.beforeInitialize(player, game, ONE);
        vm.expectRevert(ArcadeHook.OnlyPoolManager.selector);
        hook.beforeAddLiquidity(player, game, ModifyLiquidityParams(-10, 10, 1, 0), "");
    }

    function test_aSwapThatTheHomePoolCannotTakeChangesNothing() public {
        uint256 before = money.balanceOf(player);
        vm.prank(player);
        vm.expectRevert();
        swap(game, true, -int256(uint256(type(uint128).max)), "");
        assertEq(money.balanceOf(player), before);
        assertEq(token.balanceOf(prizes), 0);
    }

    /// A swap so small that a part of the fee is rounded away still never takes a coin from anybody else.
    function test_theSmallestSwapsNeverPayOutMoreThanTheyBring() public {
        money.approve(address(router), type(uint256).max);
        token.approve(address(router), type(uint256).max);
        uint256 worked;
        for (uint256 input = 1; input < 400; input += 13) {
            for (uint256 way; way < 2; way++) {
                uint256 all = token.balanceOf(address(this)) + token.balanceOf(prizes) + token.balanceOf(donations) + token.balanceOf(address(manager));
                try this.swapAsPlayer(way == 0, way == 0 ? input : input * 10_000) {
                    worked++;
                } catch {}
                assertEq(token.balanceOf(address(this)) + token.balanceOf(prizes) + token.balanceOf(donations) + token.balanceOf(address(manager)), all);
                assertHookIsEmpty();
            }
        }
        assertGt(worked, 40, "most of these swaps must work, or the test proves nothing");
    }

    function swapAsPlayer(bool buy, uint256 input) external {
        swap(game, buy, -int256(input), "");
    }

    function test_theConstructorRefusesZeroAddresses() public {
        vm.expectRevert(ArcadeHook.WrongAddress.selector);
        new ArcadeHook(manager, home, address(0), donations);
        vm.expectRevert(ArcadeHook.WrongAddress.selector);
        new ArcadeHook(manager, home, prizes, address(0));
        vm.expectRevert(ArcadeHook.WrongAddress.selector);
        new ArcadeHook(IPoolManager(address(0)), home, prizes, donations);
        vm.expectRevert(); // a random address does not carry the right permissions
        new ArcadeHook(manager, home, prizes, donations);
    }
}
