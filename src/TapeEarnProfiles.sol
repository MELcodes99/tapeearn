// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TapeEarn profiles
/// @notice Each wallet writes its own public profile. Nobody else can change it.
contract TapeEarnProfiles {
    uint8 public constant ROLE_SPONSOR = 1;
    uint8 public constant ROLE_EARNER = 2;
    uint8 public constant ROLE_BOTH = 3;

    uint256 public constant MAX_NAME = 48;
    uint256 public constant MAX_BIO = 600;
    uint256 public constant MAX_AVATAR = 16_000; // fits a small on-chain image (data:image/webp;base64,...)
    uint256 public constant MAX_LINKS = 600;

    struct Profile {
        string name;
        string bio;
        string avatar; // data:image/... uploaded image or an https URL, empty for a generated mark
        string links;  // newline-separated URLs
        uint8 role;
        uint64 createdAt;
        uint64 updatedAt;
    }

    mapping(address => Profile) internal _profiles;
    address[] internal _members;

    event ProfileUpdated(address indexed user, uint8 role, string name);

    error BadRole();
    error TooLong();
    error EmptyName();

    function setProfile(string calldata name, string calldata bio, string calldata avatar, string calldata links, uint8 role) external {
        if (role < ROLE_SPONSOR || role > ROLE_BOTH) revert BadRole();
        if (bytes(name).length == 0) revert EmptyName();
        if (bytes(name).length > MAX_NAME || bytes(bio).length > MAX_BIO || bytes(avatar).length > MAX_AVATAR || bytes(links).length > MAX_LINKS) revert TooLong();

        Profile storage p = _profiles[msg.sender];
        if (p.createdAt == 0) {
            p.createdAt = uint64(block.timestamp);
            _members.push(msg.sender);
        }
        p.name = name;
        p.bio = bio;
        p.avatar = avatar;
        p.links = links;
        p.role = role;
        p.updatedAt = uint64(block.timestamp);
        emit ProfileUpdated(msg.sender, role, name);
    }

    function getProfile(address user) external view returns (Profile memory) {
        return _profiles[user];
    }

    function hasProfile(address user) external view returns (bool) {
        return _profiles[user].createdAt != 0;
    }

    function memberCount() external view returns (uint256) {
        return _members.length;
    }

    function members(uint256 start, uint256 count) external view returns (address[] memory out) {
        uint256 n = _members.length;
        if (start >= n) return new address[](0);
        uint256 end = start + count > n ? n : start + count;
        out = new address[](end - start);
        for (uint256 i = start; i < end; ++i) out[i - start] = _members[i];
    }
}
