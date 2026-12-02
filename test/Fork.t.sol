// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TapeEarnEscrow} from "../src/TapeEarnEscrow.sol";

interface IERC20Full {
    function approve(address s, uint256 a) external returns (bool);
    function balanceOf(address a) external view returns (uint256);
}

/// Runs against X Layer mainnet state: real TapeOut processor 1.2.474 and real USDT0.
/// forge test --match-path test/Fork.t.sol --fork-url https://rpc.xlayer.tech -vv
contract ForkTest is Test {
    address constant PROCESSOR = 0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f;
    uint256 constant CIRCUIT_ID = 1;
    bytes32 constant NETLIST_HASH = 0x7bbb2becbd6d9c5cca90ee57bf2be4459fbac7e1d72407fbebd149c0e6e9a338;
    address constant USDT0 = 0x779Ded0c9e1022225f8E0630b35a9b54bE713736;

    TapeEarnEscrow escrow;
    address sponsor = makeAddr("sponsor");
    address feeTo = makeAddr("feeTo");
    address j1 = makeAddr("j1");
    address j2 = makeAddr("j2");
    address j3 = makeAddr("j3");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    function setUp() public {
        if (block.chainid != 196) { vm.skip(true); return; }
        escrow = new TapeEarnEscrow(PROCESSOR, CIRCUIT_ID, NETLIST_HASH, USDT0, 250, feeTo);
        deal(USDT0, sponsor, 100e6);
        vm.prank(sponsor);
        IERC20Full(USDT0).approve(address(escrow), type(uint256).max);
    }

    function _create(bool fallbackIsShare) internal returns (uint256 id, uint64 subDl, uint64 judgeDl) {
        uint256[] memory prizes = new uint256[](3);
        prizes[0] = 50e6; prizes[1] = 30e6; prizes[2] = 20e6;
        address[] memory js = new address[](3);
        js[0] = j1; js[1] = j2; js[2] = j3;
        subDl = uint64(block.timestamp + 1 days);
        judgeDl = uint64(block.timestamp + 3 days);
        vm.prank(sponsor);
        id = escrow.createBounty(TapeEarnEscrow.BountyParams({
            prizes: prizes, judges: js, quorum: 2,
            submissionDeadline: subDl, judgingDeadline: judgeDl,
            fallbackIsShare: fallbackIsShare, unfilledToWinners: false, metadataURI: "fork"
        }));
    }

    function _r(uint256 a, uint256 b, uint256 c) internal pure returns (uint256[] memory r) {
        r = new uint256[](3); r[0] = a; r[1] = b; r[2] = c;
    }

    function test_fork_realCircuitPaysWinners() public {
        (uint256 id, uint64 subDl,) = _create(false);
        assertEq(IERC20Full(USDT0).balanceOf(address(escrow)), 100e6);

        vm.prank(alice); escrow.submit(id, keccak256("a"), "ipfs://a");
        vm.prank(bob);   escrow.submit(id, keccak256("b"), "ipfs://b");
        vm.prank(carol); escrow.submit(id, keccak256("c"), "ipfs://c");
        vm.warp(subDl + 1);
        vm.prank(j1); escrow.vote(id, _r(1, 0, 2));
        vm.prank(j2); escrow.vote(id, _r(1, 2, 0));
        vm.prank(j3); escrow.vote(id, _r(0, 1, 2));

        (uint8 inputs, uint8 outputs) = escrow.circuitDecision(id);
        emit log_named_uint("circuit inputs", inputs);
        emit log_named_uint("circuit outputs", outputs);
        assertEq(outputs, 1); // PAY_WINNERS from the real on-chain circuit

        escrow.settle(id);
        assertEq(uint8(escrow.getBounty(id).outcome), uint8(TapeEarnEscrow.Outcome.PaidWinners));

        vm.prank(bob);   escrow.claim();
        vm.prank(alice); escrow.claim();
        vm.prank(carol); escrow.claim();
        vm.prank(feeTo); escrow.claim();
        assertEq(IERC20Full(USDT0).balanceOf(bob), 48.75e6);
        assertEq(IERC20Full(USDT0).balanceOf(alice), 29.25e6);
        assertEq(IERC20Full(USDT0).balanceOf(carol), 19.5e6);
        assertEq(IERC20Full(USDT0).balanceOf(feeTo), 2.5e6);
        assertEq(IERC20Full(USDT0).balanceOf(address(escrow)), 0);
    }

    function test_fork_realCircuitRefundsOnExpiry() public {
        (uint256 id,, uint64 judgeDl) = _create(false);
        vm.warp(judgeDl + 1);
        (, uint8 outputs) = escrow.circuitDecision(id);
        assertEq(outputs, 2); // REFUND
        escrow.settle(id);
        vm.prank(sponsor); escrow.claim();
        assertEq(IERC20Full(USDT0).balanceOf(sponsor), 100e6);
    }

    function test_fork_realCircuitBlocksEarlySettle() public {
        (uint256 id,,) = _create(false);
        vm.expectRevert();
        escrow.settle(id);
    }
}
