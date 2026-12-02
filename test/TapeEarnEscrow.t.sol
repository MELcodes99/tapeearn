// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TapeEarnEscrow} from "../src/TapeEarnEscrow.sol";

contract MockToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}

/// Executes a TapeOut NAND netlist gate by gate: inputs from wire 2, 7-byte NAND records, outputs are the last wires.
contract MockCircuits {
    bytes internal _netlist;
    uint32 public nIn;
    uint32 public nOut;
    constructor(bytes memory n, uint32 i, uint32 o) { _netlist = n; nIn = i; nOut = o; }
    function netlist(uint256) external view returns (bytes memory) { return _netlist; }
    function setNetlist(bytes memory n) external { _netlist = n; }
    function eval(uint256, bytes calldata inputs) external view returns (bytes memory out) {
        bytes memory nl = _netlist;
        uint256 gates = nl.length / 7;
        uint256 total = 2 + nIn + gates;
        uint8[] memory w = new uint8[](total);
        w[1] = 1;
        for (uint256 i; i < nIn; ++i) w[2 + i] = (uint8(inputs[i / 8]) >> (i % 8)) & 1;
        for (uint256 g; g < gates; ++g) {
            uint256 o = g * 7;
            require(uint8(nl[o]) == 0, "only NAND");
            uint256 a = (uint256(uint8(nl[o + 1])) << 16) | (uint256(uint8(nl[o + 2])) << 8) | uint256(uint8(nl[o + 3]));
            uint256 b = (uint256(uint8(nl[o + 4])) << 16) | (uint256(uint8(nl[o + 5])) << 8) | uint256(uint8(nl[o + 6]));
            w[2 + nIn + g] = (w[a] & w[b]) == 1 ? 0 : 1;
        }
        out = new bytes((nOut + 7) / 8);
        for (uint256 j; j < nOut; ++j) {
            if (w[total - nOut + j] == 1) out[j / 8] = bytes1(uint8(out[j / 8]) | uint8(1 << (j % 8)));
        }
    }
}

contract TapeEarnEscrowTest is Test {
    bytes constant NETLIST = hex"000000020000060000000a00000a0000000b0000030000000c00000c000000040000050000000e00000e0000000d00000f0000000b0000070000001100001100000004000004000000120000130000001400001400000008000009000000160000160000001500001600000015000017000000100000100000001800001800000019000019";

    MockToken token;
    MockCircuits circuits;
    TapeEarnEscrow escrow;

    address sponsor = makeAddr("sponsor");
    address feeTo = makeAddr("feeTo");
    address j1 = makeAddr("j1");
    address j2 = makeAddr("j2");
    address j3 = makeAddr("j3");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address dave = makeAddr("dave");

    uint64 subDl;
    uint64 judgeDl;

    function setUp() public {
        vm.warp(1_000_000);
        token = new MockToken();
        circuits = new MockCircuits(NETLIST, 8, 3);
        escrow = new TapeEarnEscrow(address(circuits), 1, keccak256(NETLIST), address(token), 250, feeTo);
        token.mint(sponsor, 1_000_000e6);
        vm.prank(sponsor);
        token.approve(address(escrow), type(uint256).max);
        subDl = uint64(block.timestamp + 1 days);
        judgeDl = uint64(block.timestamp + 3 days);
    }

    // ------------------------------------------------------------ helpers

    function _judges() internal view returns (address[] memory js) {
        js = new address[](3);
        js[0] = j1; js[1] = j2; js[2] = j3;
    }

    function _top3() internal pure returns (uint256[] memory p) {
        p = new uint256[](3);
        p[0] = 50e6; p[1] = 30e6; p[2] = 20e6;
    }

    function _one(uint256 a) internal pure returns (uint256[] memory r) { r = new uint256[](1); r[0] = a; }
    function _two(uint256 a, uint256 b) internal pure returns (uint256[] memory r) { r = new uint256[](2); r[0] = a; r[1] = b; }
    function _three(uint256 a, uint256 b, uint256 c) internal pure returns (uint256[] memory r) { r = new uint256[](3); r[0] = a; r[1] = b; r[2] = c; }

    function _create(uint256[] memory prizes, uint16 quorum, bool share, bool unfilledToWinners) internal returns (uint256 id) {
        TapeEarnEscrow.BountyParams memory p = TapeEarnEscrow.BountyParams({
            prizes: prizes, judges: _judges(), quorum: quorum,
            submissionDeadline: subDl, judgingDeadline: judgeDl,
            fallbackIsShare: share, unfilledToWinners: unfilledToWinners, metadataURI: "ipfs://bounty"
        });
        vm.prank(sponsor);
        id = escrow.createBounty(p);
    }

    function _submit(uint256 id, address who) internal returns (uint256 e) {
        vm.prank(who);
        e = escrow.submit(id, keccak256(abi.encode(who)), "ipfs://entry");
    }

    function _vote(uint256 id, address judge, uint256[] memory ranking) internal {
        vm.prank(judge);
        escrow.vote(id, ranking);
    }

    function _outcome(uint256 id) internal view returns (uint8) { return uint8(escrow.getBounty(id).outcome); }

    function _ref(uint8 x) internal pure returns (uint8) {
        uint8 f = x & 1; uint8 d = (x >> 1) & 1; uint8 q = (x >> 2) & 1; uint8 s = (x >> 3) & 1;
        uint8 u = (x >> 4) & 1; uint8 e = (x >> 5) & 1; uint8 h = (x >> 6) & 1; uint8 v = (x >> 7) & 1;
        uint8 pay = f & u & d & q & s;
        uint8 fb = f & u & e & (1 - q);
        uint8 refund = fb & (1 - (h & v));
        uint8 share = fb & h & v;
        return pay | (refund << 1) | (share << 2);
    }

    // ------------------------------------------------------------ circuit

    function test_mockRunsRealNetlistOnAllInputs() public view {
        for (uint256 x; x < 256; ++x) {
            bytes memory out = circuits.eval(1, abi.encodePacked(uint8(x)));
            assertEq(uint8(out[0]), _ref(uint8(x)));
        }
    }

    // ------------------------------------------------------------ happy path

    function test_top3_paysByPoints_withFee() public {
        uint256 id = _create(_top3(), 2, false, false);
        _submit(id, alice); _submit(id, bob); _submit(id, carol); _submit(id, dave);
        vm.warp(subDl + 1);
        _vote(id, j1, _three(1, 0, 2)); // bob 3, alice 2, carol 1
        _vote(id, j2, _three(1, 2, 0)); // bob 3, carol 2, alice 1
        _vote(id, j3, _three(0, 1, 3)); // alice 3, bob 2, dave 1
        // totals: bob 8, alice 6, carol 3, dave 1
        escrow.settle(id);

        assertEq(_outcome(id), uint8(TapeEarnEscrow.Outcome.PaidWinners));
        assertEq(escrow.claimable(bob), 48.75e6);
        assertEq(escrow.claimable(alice), 29.25e6);
        assertEq(escrow.claimable(carol), 19.5e6);
        assertEq(escrow.claimable(dave), 0);
        assertEq(escrow.claimable(feeTo), 2.5e6);
        assertEq(escrow.claimable(sponsor), 0);

        uint256[] memory w = escrow.getWinners(id);
        assertEq(w[0], 1); assertEq(w[1], 0); assertEq(w[2], 2);

        vm.prank(bob);
        escrow.claim();
        assertEq(token.balanceOf(bob), 48.75e6);
    }

    function test_quorumWaitsForAllJudgesOrExpiry() public {
        uint256 id = _create(_top3(), 2, false, false);
        _submit(id, alice); _submit(id, bob);
        vm.warp(subDl + 1);
        _vote(id, j1, _two(0, 1));
        _vote(id, j2, _two(0, 1));
        // 2 of 3 voted, not expired: quorum not final -> no output
        uint8 inputs = 1 | 2 | 8 | 16 | 128;
        vm.expectRevert(abi.encodeWithSelector(TapeEarnEscrow.RulesNotMet.selector, inputs, uint8(0)));
        escrow.settle(id);

        vm.warp(judgeDl + 1);
        escrow.settle(id);
        assertEq(_outcome(id), uint8(TapeEarnEscrow.Outcome.PaidWinners));
    }

    // ------------------------------------------------------------ deadlines and roles

    function test_lateSubmissionRejected() public {
        uint256 id = _create(_top3(), 2, false, false);
        vm.warp(subDl + 1);
        vm.prank(alice);
        vm.expectRevert(TapeEarnEscrow.SubmissionsClosed.selector);
        escrow.submit(id, bytes32(0), "late");
    }

    function test_sponsorAndJudgesCannotSubmit() public {
        uint256 id = _create(_top3(), 2, false, false);
        vm.prank(sponsor);
        vm.expectRevert(TapeEarnEscrow.NotEligible.selector);
        escrow.submit(id, bytes32(0), "x");
        vm.prank(j1);
        vm.expectRevert(TapeEarnEscrow.NotEligible.selector);
        escrow.submit(id, bytes32(0), "x");
    }

    function test_votingRules() public {
        uint256 id = _create(_top3(), 2, false, false);
        _submit(id, alice); _submit(id, bob);

        vm.prank(j1);
        vm.expectRevert(TapeEarnEscrow.NotJudgingPhase.selector);
        escrow.vote(id, _one(0));

        vm.warp(subDl + 1);
        vm.prank(alice);
        vm.expectRevert(TapeEarnEscrow.NotJudge.selector);
        escrow.vote(id, _one(0));

        vm.prank(j1);
        vm.expectRevert(TapeEarnEscrow.BadRanking.selector);
        escrow.vote(id, _two(0, 0));

        vm.prank(j1);
        vm.expectRevert(TapeEarnEscrow.BadRanking.selector);
        escrow.vote(id, _one(9));

        _vote(id, j1, _one(0));
        vm.prank(j1);
        vm.expectRevert(TapeEarnEscrow.AlreadyVoted.selector);
        escrow.vote(id, _one(1));
    }

    // ------------------------------------------------------------ expiry fallback

    function test_expiry_refundsSponsor() public {
        uint256 id = _create(_top3(), 2, false, false);
        _submit(id, alice);
        vm.warp(judgeDl + 1);
        escrow.settle(id);
        assertEq(_outcome(id), uint8(TapeEarnEscrow.Outcome.Refunded));
        assertEq(escrow.claimable(sponsor), 100e6);
        assertEq(escrow.claimable(feeTo), 0);
    }

    function test_expiry_sharesAmongVotedByPoints() public {
        uint256 id = _create(_top3(), 3, true, false);
        _submit(id, alice); _submit(id, bob); _submit(id, carol);
        vm.warp(subDl + 1);
        _vote(id, j1, _two(0, 1)); // alice 3, bob 2: only 1 of 3 required
        vm.warp(judgeDl + 1);
        escrow.settle(id);
        assertEq(_outcome(id), uint8(TapeEarnEscrow.Outcome.SharedAmongVoted));
        assertEq(escrow.claimable(alice), 58.5e6); // 60 gross
        assertEq(escrow.claimable(bob), 39e6);     // 40 gross
        assertEq(escrow.claimable(carol), 0);
        assertEq(escrow.claimable(feeTo), 2.5e6);
    }

    function test_expiry_shareFallbackWithNoVotesRefunds() public {
        uint256 id = _create(_top3(), 2, true, false);
        _submit(id, alice);
        vm.warp(judgeDl + 1);
        escrow.settle(id);
        assertEq(_outcome(id), uint8(TapeEarnEscrow.Outcome.Refunded));
        assertEq(escrow.claimable(sponsor), 100e6);
    }

    // ------------------------------------------------------------ unfilled slots

    function test_unfilledSlots_goToWinners() public {
        uint256 id = _create(_top3(), 1, false, true);
        _submit(id, alice);
        vm.warp(subDl + 1);
        _vote(id, j1, _one(0)); _vote(id, j2, _one(0)); _vote(id, j3, _one(0));
        escrow.settle(id);
        assertEq(escrow.claimable(alice), 97.5e6);
        assertEq(escrow.claimable(sponsor), 0);
    }

    function test_unfilledSlots_returnToSponsor() public {
        uint256 id = _create(_top3(), 1, false, false);
        _submit(id, alice);
        vm.warp(subDl + 1);
        _vote(id, j1, _one(0)); _vote(id, j2, _one(0)); _vote(id, j3, _one(0));
        escrow.settle(id);
        assertEq(escrow.claimable(alice), 48.75e6);
        assertEq(escrow.claimable(sponsor), 50e6);
    }

    // ------------------------------------------------------------ tie-break

    function test_tieGoesToEarliestSubmission() public {
        uint256 id = _create(_one(100e6), 2, false, false);
        _submit(id, alice);            // earlier
        vm.warp(block.timestamp + 10);
        _submit(id, bob);
        vm.warp(subDl + 1);
        _vote(id, j1, _one(1));        // bob 1
        _vote(id, j2, _one(0));        // alice 1
        vm.warp(judgeDl + 1);
        escrow.settle(id);
        assertEq(escrow.claimable(alice), 97.5e6);
        assertEq(escrow.claimable(bob), 0);
    }

    // ------------------------------------------------------------ safety

    function test_cannotSettleTwice() public {
        uint256 id = _create(_top3(), 2, false, false);
        vm.warp(judgeDl + 1);
        escrow.settle(id);
        vm.expectRevert();
        escrow.settle(id);
    }

    function test_changedCircuitBlocksSettlement() public {
        uint256 id = _create(_top3(), 2, false, false);
        circuits.setNetlist(hex"00000002000003");
        vm.warp(judgeDl + 1);
        vm.expectRevert(TapeEarnEscrow.CircuitChanged.selector);
        escrow.settle(id);
    }

    function test_constructorRejectsWrongNetlistHash() public {
        vm.expectRevert(TapeEarnEscrow.CircuitChanged.selector);
        new TapeEarnEscrow(address(circuits), 1, bytes32(uint256(1)), address(token), 250, feeTo);
    }

    function test_createValidation() public {
        TapeEarnEscrow.BountyParams memory p = TapeEarnEscrow.BountyParams({
            prizes: _top3(), judges: _judges(), quorum: 4,
            submissionDeadline: subDl, judgingDeadline: judgeDl,
            fallbackIsShare: false, unfilledToWinners: false, metadataURI: ""
        });
        vm.startPrank(sponsor);
        vm.expectRevert(TapeEarnEscrow.BadJudges.selector);
        escrow.createBounty(p);

        p.quorum = 2;
        p.judgingDeadline = subDl;
        vm.expectRevert(TapeEarnEscrow.BadDeadlines.selector);
        escrow.createBounty(p);

        p.judgingDeadline = judgeDl;
        p.prizes = new uint256[](11);
        vm.expectRevert(TapeEarnEscrow.BadPrizes.selector);
        escrow.createBounty(p);
        vm.stopPrank();
    }

    function test_settingsLockedAndEscrowHeld() public {
        uint256 id = _create(_top3(), 2, false, false);
        assertEq(token.balanceOf(address(escrow)), 100e6);
        TapeEarnEscrow.Bounty memory b = escrow.getBounty(id);
        assertEq(b.amount, 100e6);
        assertEq(b.quorum, 2);
        assertEq(escrow.getPrizes(id).length, 3);
    }
}
