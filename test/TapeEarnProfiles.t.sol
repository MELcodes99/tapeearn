// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TapeEarnProfiles} from "../src/TapeEarnProfiles.sol";

contract TapeEarnProfilesTest is Test {
    TapeEarnProfiles profiles;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        profiles = new TapeEarnProfiles();
    }

    function test_createAndUpdate() public {
        vm.prank(alice);
        profiles.setProfile("Alice", "Designer", "", "https://x.com/alice", 2);
        TapeEarnProfiles.Profile memory p = profiles.getProfile(alice);
        assertEq(p.name, "Alice");
        assertEq(p.role, 2);
        assertTrue(p.createdAt > 0);
        assertEq(profiles.memberCount(), 1);

        vm.warp(block.timestamp + 100);
        vm.prank(alice);
        profiles.setProfile("Alice Studio", "Design and motion", "", "", 3);
        p = profiles.getProfile(alice);
        assertEq(p.name, "Alice Studio");
        assertEq(p.role, 3);
        assertGt(p.updatedAt, p.createdAt);
        assertEq(profiles.memberCount(), 1);
    }

    function test_onlyOwnProfile() public {
        vm.prank(alice);
        profiles.setProfile("Alice", "", "", "", 2);
        vm.prank(bob);
        profiles.setProfile("Bob", "", "", "", 1);
        assertEq(profiles.getProfile(alice).name, "Alice");
        assertEq(profiles.getProfile(bob).name, "Bob");
        address[] memory m = profiles.members(0, 10);
        assertEq(m.length, 2);
    }

    function test_onChainImageAvatar() public {
        bytes memory img = new bytes(12_000);
        for (uint256 i; i < img.length; ++i) img[i] = "A";
        string memory avatar = string.concat("data:image/webp;base64,", string(img));
        vm.prank(alice);
        profiles.setProfile("Alice", "", avatar, "", 2);
        assertEq(bytes(profiles.getProfile(alice).avatar).length, bytes(avatar).length);

        bytes memory huge = new bytes(16_001);
        vm.prank(bob);
        vm.expectRevert(TapeEarnProfiles.TooLong.selector);
        profiles.setProfile("Bob", "", string(huge), "", 1);
    }

    function test_validation() public {
        vm.startPrank(alice);
        vm.expectRevert(TapeEarnProfiles.BadRole.selector);
        profiles.setProfile("A", "", "", "", 0);
        vm.expectRevert(TapeEarnProfiles.BadRole.selector);
        profiles.setProfile("A", "", "", "", 4);
        vm.expectRevert(TapeEarnProfiles.EmptyName.selector);
        profiles.setProfile("", "", "", "", 1);
        vm.expectRevert(TapeEarnProfiles.TooLong.selector);
        profiles.setProfile("0123456789012345678901234567890123456789012345678", "", "", "", 1);
        vm.stopPrank();
        assertFalse(profiles.hasProfile(alice));
    }
}
