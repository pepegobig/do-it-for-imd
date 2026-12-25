// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {BalanceDelta} from "v4-core/src/types/BalanceDelta.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {ArcadeHook} from "../src/ArcadeHook.sol";

/// Helpers for the unit tests and the fork test.
abstract contract Base is Test {
    uint160 internal constant FLAGS = 0x2888; // beforeInitialize, beforeAddLiquidity, beforeSwap, beforeSwapReturnsDelta
    uint160 internal constant ONE = 79228162514264337593543950336;

    IPoolManager internal manager;
    PoolSwapTest internal router;
    ArcadeHook internal hook;
    PoolKey internal home;
    IERC20 internal money;
    IERC20 internal token;
    address internal prizes = makeAddr("prizes");
    address internal donations = makeAddr("donations");
    address internal player = makeAddr("player");

    /// Finds a salt as the deployment does it, so the constructor's address check runs in every test.
    function deployHook(PoolKey memory pool) internal returns (ArcadeHook) {
        bytes32 code = keccak256(abi.encodePacked(type(ArcadeHook).creationCode, abi.encode(manager, pool, prizes, donations)));
        for (uint256 salt;; salt++) {
            address at = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, code)))));
            if (uint160(at) & 0x3fff == FLAGS && at.code.length == 0) return new ArcadeHook{salt: bytes32(salt)}(manager, pool, prizes, donations);
        }
    }

    function swap(PoolKey memory pool, bool buy, int256 amount, bytes memory data) internal returns (BalanceDelta) {
        return router.swap(
            pool,
            SwapParams(buy, amount, buy ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            data
        );
    }

    /// The hook must never keep anything, as coins or as claims.
    function assertHookIsEmpty() internal view {
        assertEq(money.balanceOf(address(hook)), 0, "money in the hook");
        assertEq(token.balanceOf(address(hook)), 0, "tokens in the hook");
        assertEq(manager.balanceOf(address(hook), Currency.wrap(address(money)).toId()), 0, "money claims in the hook");
        assertEq(manager.balanceOf(address(hook), Currency.wrap(address(token)).toId()), 0, "token claims in the hook");
    }
}
