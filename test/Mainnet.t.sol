// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import "./Base.sol";

interface IQuoter {
    struct Params {
        PoolKey poolKey;
        bool zeroForOne;
        uint128 exactAmount;
        bytes hookData;
    }

    function quoteExactInputSingle(Params calldata params) external returns (uint256 amountOut, uint256 gasEstimate);
}

/// Runs on a fork of Ethereum with the real imdUSD, DOITFORIMD, pool, manager and quoter. Without MAINNET_RPC it is skipped.
contract MainnetTest is Base {
    using StateLibrary for IPoolManager;

    IQuoter private constant QUOTER = IQuoter(0x99bd42B2B22e531f283b7F8a86dFf631EB16A9D1);
    PoolKey private game;

    function setUp() public {
        string memory rpc = vm.envOr("MAINNET_RPC", string(""));
        vm.skip(bytes(rpc).length == 0);
        vm.createSelectFork(rpc);
        manager = IPoolManager(0x000000000004444c5dc75cB358380D2e3dE08A90);
        money = IERC20(0x61aAF8a992A3143e2B0C9cB0030b9fE702854a25);
        token = IERC20(0xEC227a0B2846f0B4944827F1F86d27eAbF7B5176);
        prizes = 0xd35Fed78f295Ae87fBf705C1b405C6c14aa31676;
        donations = 0xc3F59E5dD9e8D8a74631c0ea68E38fD49FF1b04b;
        home = PoolKey(
            Currency.wrap(address(money)), Currency.wrap(address(token)), 12_500, 60, IHooks(0x784FF9a3ac5d88A30bfff6F7f2a270161FBE6000)
        );
        router = new PoolSwapTest(manager);
        hook = deployHook(home);
        game = hook.poolOf(1);
        manager.initialize(game, ONE);
        deal(address(money), player, 1000 ether);
        vm.startPrank(player);
        money.approve(address(router), type(uint256).max);
        token.approve(address(router), type(uint256).max);
        vm.stopPrank();
    }

    function test_theHomePoolIsTheRealOne() public view {
        assertEq(PoolId.unwrap(home.toId()), 0x76783f5a550426fc1b3455299a415eb2c0b6b559b81f24c9817f0ca60bcbc39b);
        assertGt(manager.getLiquidity(home.toId()), 0);
    }

    function test_buyAndSellWithTheRealCoins() public {
        (uint256 p0, uint256 d0) = (token.balanceOf(prizes), token.balanceOf(donations));
        (uint256 quoted,) = QUOTER.quoteExactInputSingle(IQuoter.Params(game, true, 5 ether, ""));
        (uint256 direct,) = QUOTER.quoteExactInputSingle(IQuoter.Params(home, true, 5 ether, ""));
        vm.prank(player);
        swap(game, true, -5 ether, abi.encode(player));
        uint256 got = token.balanceOf(player);
        assertEq(got, quoted, "the quoter knows the hook");
        assertEq(token.balanceOf(prizes) - p0, direct * 75 / 10_000);
        assertEq(token.balanceOf(donations) - d0, direct * 25 / 10_000);
        assertEq(got, direct - direct * 75 / 10_000 - direct * 25 / 10_000);

        uint256 before = money.balanceOf(player);
        vm.prank(player);
        swap(game, false, -int256(got), abi.encode(player));
        assertEq(token.balanceOf(player), 0);
        uint256 back = money.balanceOf(player) - before;
        assertGt(back, 4.7 ether, "a round trip costs the fees of both pools and nothing else");
        assertLt(back, 4.8 ether);
        assertHookIsEmpty();
        emit log_named_decimal_uint("DOITFORIMD for 5 imdUSD", got, 18);
        emit log_named_decimal_uint("imdUSD back", back, 18);
    }

    function test_aNewGameNeedsOnlyOneCheapTransaction() public {
        uint256 gas = gasleft();
        manager.initialize(hook.poolOf(2), ONE);
        assertLt(gas - gasleft(), 100_000);
    }
}
