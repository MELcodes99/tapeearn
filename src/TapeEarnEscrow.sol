// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

interface ITapeOutCircuits {
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);
    function netlist(uint256 id) external view returns (bytes memory);
}

/// @title TapeEarn escrow
/// @notice Bounty escrow whose release rules are a public TapeOut circuit on X Layer.
///         Circuit inputs (bit 0 first): funded, deadlinePassed, quorumMet, splitValid,
///         notSettled, expired, fallbackIsShare, hasVotedEntries.
///         Outputs (bit 0 first): PAY_WINNERS, REFUND, SHARE_AMONG_VOTED.
contract TapeEarnEscrow {
    uint8 internal constant OUT_PAY = 1;
    uint8 internal constant OUT_REFUND = 2;
    uint8 internal constant OUT_SHARE = 4;

    uint256 public constant MAX_WINNERS = 10;
    uint256 public constant MAX_JUDGES = 15;
    uint256 public constant MAX_ENTRIES = 100;
    uint256 public constant MAX_FEE_BPS = 500;

    ITapeOutCircuits public immutable processor;
    uint256 public immutable circuitId;
    bytes32 public immutable netlistHash;
    IERC20 public immutable token;
    uint256 public immutable feeBps;
    address public immutable feeRecipient;

    enum Outcome { None, PaidWinners, Refunded, SharedAmongVoted }

    struct BountyParams {
        uint256[] prizes;          // amount per prize slot, slot 0 = 1st place
        address[] judges;
        uint16 quorum;             // N of M judges
        uint64 submissionDeadline;
        uint64 judgingDeadline;    // expiry
        bool fallbackIsShare;      // on expiry without quorum: share among voted entries (true) or refund (false)
        bool unfilledToWinners;    // unused slots: split among winners (true) or refund (false)
        string metadataURI;
    }

    struct Bounty {
        address sponsor;
        uint256 amount;
        uint64 submissionDeadline;
        uint64 judgingDeadline;
        uint16 quorum;
        uint16 votesCast;
        bool fallbackIsShare;
        bool unfilledToWinners;
        Outcome outcome;
        string metadataURI;
    }

    struct Entry {
        address submitter;
        uint64 submittedAt;
        uint256 points;
        bytes32 contentHash;
        string contentURI;
    }

    Bounty[] internal _bounties;
    mapping(uint256 => uint256[]) internal _prizes;
    mapping(uint256 => address[]) internal _judges;
    mapping(uint256 => Entry[]) internal _entries;
    mapping(uint256 => uint256[]) internal _winners;
    mapping(uint256 => mapping(address => bool)) public isJudge;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(address => bool)) public hasSubmitted;
    mapping(address => uint256) public claimable;

    event BountyCreated(uint256 indexed id, address indexed sponsor, uint256 amount, uint256 winners, uint256 judges, uint16 quorum, uint64 submissionDeadline, uint64 judgingDeadline, bool fallbackIsShare, bool unfilledToWinners, string metadataURI);
    event Submitted(uint256 indexed id, uint256 indexed entryId, address indexed submitter, bytes32 contentHash, string contentURI, uint256 timestamp);
    event Voted(uint256 indexed id, address indexed judge, uint256[] ranking);
    event Settled(uint256 indexed id, Outcome outcome, uint8 circuitInputs, uint8 circuitOutputs);
    event Credited(uint256 indexed id, address indexed to, uint256 net, uint256 fee);
    event Claimed(address indexed to, uint256 amount);

    error BadConfig();
    error BadPrizes();
    error BadJudges();
    error BadDeadlines();
    error UnknownBounty();
    error SubmissionsClosed();
    error NotEligible();
    error AlreadySubmitted();
    error TooManyEntries();
    error NotJudge();
    error AlreadyVoted();
    error NotJudgingPhase();
    error AlreadySettled();
    error BadRanking();
    error CircuitChanged();
    error RulesNotMet(uint8 inputs, uint8 outputs);
    error NothingToClaim();
    error TransferFailed();

    constructor(address processor_, uint256 circuitId_, bytes32 netlistHash_, address token_, uint256 feeBps_, address feeRecipient_) {
        if (processor_ == address(0) || token_ == address(0) || feeRecipient_ == address(0) || feeBps_ > MAX_FEE_BPS) revert BadConfig();
        if (keccak256(ITapeOutCircuits(processor_).netlist(circuitId_)) != netlistHash_) revert CircuitChanged();
        processor = ITapeOutCircuits(processor_);
        circuitId = circuitId_;
        netlistHash = netlistHash_;
        token = IERC20(token_);
        feeBps = feeBps_;
        feeRecipient = feeRecipient_;
    }

    // ---------------------------------------------------------------- create

    function createBounty(BountyParams calldata p) external returns (uint256 id) {
        uint256 w = p.prizes.length;
        if (w == 0 || w > MAX_WINNERS) revert BadPrizes();
        uint256 total;
        for (uint256 i; i < w; ++i) {
            if (p.prizes[i] == 0) revert BadPrizes();
            total += p.prizes[i];
        }
        uint256 m = p.judges.length;
        if (m == 0 || m > MAX_JUDGES || p.quorum == 0 || p.quorum > m) revert BadJudges();
        if (p.submissionDeadline <= block.timestamp || p.judgingDeadline <= p.submissionDeadline) revert BadDeadlines();

        id = _bounties.length;
        for (uint256 i; i < m; ++i) {
            address j = p.judges[i];
            if (j == address(0) || isJudge[id][j]) revert BadJudges();
            isJudge[id][j] = true;
        }
        _bounties.push(Bounty({
            sponsor: msg.sender,
            amount: total,
            submissionDeadline: p.submissionDeadline,
            judgingDeadline: p.judgingDeadline,
            quorum: p.quorum,
            votesCast: 0,
            fallbackIsShare: p.fallbackIsShare,
            unfilledToWinners: p.unfilledToWinners,
            outcome: Outcome.None,
            metadataURI: p.metadataURI
        }));
        _prizes[id] = p.prizes;
        _judges[id] = p.judges;

        _pull(msg.sender, total);
        emit BountyCreated(id, msg.sender, total, w, m, p.quorum, p.submissionDeadline, p.judgingDeadline, p.fallbackIsShare, p.unfilledToWinners, p.metadataURI);
    }

    // ---------------------------------------------------------------- submit

    function submit(uint256 id, bytes32 contentHash, string calldata contentURI) external returns (uint256 entryId) {
        Bounty storage b = _bounty(id);
        if (block.timestamp > b.submissionDeadline) revert SubmissionsClosed();
        if (msg.sender == b.sponsor || isJudge[id][msg.sender]) revert NotEligible();
        if (hasSubmitted[id][msg.sender]) revert AlreadySubmitted();
        Entry[] storage es = _entries[id];
        if (es.length >= MAX_ENTRIES) revert TooManyEntries();

        hasSubmitted[id][msg.sender] = true;
        entryId = es.length;
        es.push(Entry({ submitter: msg.sender, submittedAt: uint64(block.timestamp), points: 0, contentHash: contentHash, contentURI: contentURI }));
        emit Submitted(id, entryId, msg.sender, contentHash, contentURI, block.timestamp);
    }

    // ---------------------------------------------------------------- vote

    /// @param ranking entry ids, best first; at most one per prize slot. Rank r earns (slots - r) points.
    function vote(uint256 id, uint256[] calldata ranking) external {
        Bounty storage b = _bounty(id);
        if (!isJudge[id][msg.sender]) revert NotJudge();
        if (hasVoted[id][msg.sender]) revert AlreadyVoted();
        if (b.outcome != Outcome.None) revert AlreadySettled();
        if (block.timestamp <= b.submissionDeadline || block.timestamp > b.judgingDeadline) revert NotJudgingPhase();

        uint256 w = _prizes[id].length;
        uint256 n = ranking.length;
        Entry[] storage es = _entries[id];
        if (n == 0 || n > w) revert BadRanking();
        for (uint256 r; r < n; ++r) {
            uint256 e = ranking[r];
            if (e >= es.length) revert BadRanking();
            for (uint256 k; k < r; ++k) if (ranking[k] == e) revert BadRanking();
            es[e].points += w - r;
        }
        hasVoted[id][msg.sender] = true;
        b.votesCast += 1;
        emit Voted(id, msg.sender, ranking);
    }

    // ---------------------------------------------------------------- settle

    /// @notice The 8 facts fed to the circuit, bit-packed LSB first.
    function circuitInputs(uint256 id) public view returns (uint8 bits) {
        Bounty storage b = _bounty(id);
        bool expired = block.timestamp > b.judgingDeadline;
        // Quorum is final only when every judge voted, or judging time is over.
        bool quorumMet = b.votesCast >= b.quorum && (b.votesCast == _judges[id].length || expired);

        uint256[] storage pz = _prizes[id];
        uint256 sum;
        for (uint256 i; i < pz.length; ++i) sum += pz[i];

        bits = 1 // funded: escrow is pulled atomically at creation
            | (block.timestamp > b.submissionDeadline ? 2 : 0)
            | (quorumMet ? 4 : 0)
            | (sum == b.amount ? 8 : 0)
            | (b.outcome == Outcome.None ? 16 : 0)
            | (expired ? 32 : 0)
            | (b.fallbackIsShare ? 64 : 0)
            | (_hasVotedEntries(id) ? 128 : 0);
    }

    /// @notice What the circuit would allow right now.
    function circuitDecision(uint256 id) external view returns (uint8 inputs, uint8 outputs) {
        inputs = circuitInputs(id);
        outputs = _eval(inputs);
    }

    function settle(uint256 id) external {
        Bounty storage b = _bounty(id);
        if (keccak256(processor.netlist(circuitId)) != netlistHash) revert CircuitChanged();
        uint8 inputs = circuitInputs(id);
        uint8 out = _eval(inputs);

        if (out == OUT_PAY) {
            b.outcome = Outcome.PaidWinners;
            _payWinners(id, b);
        } else if (out == OUT_REFUND) {
            b.outcome = Outcome.Refunded;
            claimable[b.sponsor] += b.amount;
        } else if (out == OUT_SHARE) {
            b.outcome = Outcome.SharedAmongVoted;
            _shareAmongVoted(id, b);
        } else {
            revert RulesNotMet(inputs, out);
        }
        emit Settled(id, b.outcome, inputs, out);
    }

    function claim() external {
        uint256 amt = claimable[msg.sender];
        if (amt == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        _push(msg.sender, amt);
        emit Claimed(msg.sender, amt);
    }

    // ---------------------------------------------------------------- views

    function bountyCount() external view returns (uint256) { return _bounties.length; }
    function getBounty(uint256 id) external view returns (Bounty memory) { return _bounty(id); }
    function getPrizes(uint256 id) external view returns (uint256[] memory) { return _prizes[id]; }
    function getJudges(uint256 id) external view returns (address[] memory) { return _judges[id]; }
    function getEntries(uint256 id) external view returns (Entry[] memory) { return _entries[id]; }
    function getWinners(uint256 id) external view returns (uint256[] memory) { return _winners[id]; }

    // ---------------------------------------------------------------- internals

    function _bounty(uint256 id) internal view returns (Bounty storage) {
        if (id >= _bounties.length) revert UnknownBounty();
        return _bounties[id];
    }

    function _eval(uint8 inputs) internal view returns (uint8) {
        bytes memory out = processor.eval(circuitId, abi.encodePacked(inputs));
        return out.length == 0 ? 0 : uint8(out[0]);
    }

    function _hasVotedEntries(uint256 id) internal view returns (bool) {
        Entry[] storage es = _entries[id];
        for (uint256 e; e < es.length; ++e) if (es[e].points > 0) return true;
        return false;
    }

    /// @dev Most points wins; ties go to the earliest submission, then the lower entry id.
    function _rank(uint256 id, uint256 slots) internal view returns (uint256[] memory picked, uint256 k) {
        Entry[] storage es = _entries[id];
        uint256 n = es.length;
        bool[] memory taken = new bool[](n);
        picked = new uint256[](slots);
        for (; k < slots; ++k) {
            uint256 best = type(uint256).max;
            for (uint256 e; e < n; ++e) {
                if (taken[e] || es[e].points == 0) continue;
                if (best == type(uint256).max) { best = e; continue; }
                Entry storage a = es[e];
                Entry storage c = es[best];
                if (a.points > c.points || (a.points == c.points && a.submittedAt < c.submittedAt)) best = e;
            }
            if (best == type(uint256).max) break;
            taken[best] = true;
            picked[k] = best;
        }
    }

    function _payWinners(uint256 id, Bounty storage b) internal {
        uint256[] storage pz = _prizes[id];
        (uint256[] memory picked, uint256 k) = _rank(id, pz.length);

        uint256 unfilled;
        for (uint256 s = k; s < pz.length; ++s) unfilled += pz[s];
        uint256 bonusEach;
        uint256 bonusDust;
        if (unfilled > 0) {
            if (b.unfilledToWinners && k > 0) {
                bonusEach = unfilled / k;
                bonusDust = unfilled - bonusEach * k;
            } else {
                claimable[b.sponsor] += unfilled;
            }
        }

        Entry[] storage es = _entries[id];
        for (uint256 s; s < k; ++s) {
            _winners[id].push(picked[s]);
            _credit(id, es[picked[s]].submitter, pz[s] + bonusEach + (s == 0 ? bonusDust : 0));
        }
    }

    /// @dev Expiry fallback: split by points among entries that received votes; rounding dust returns to sponsor.
    function _shareAmongVoted(uint256 id, Bounty storage b) internal {
        Entry[] storage es = _entries[id];
        uint256 totalPoints;
        for (uint256 e; e < es.length; ++e) totalPoints += es[e].points;
        uint256 distributed;
        for (uint256 e; e < es.length; ++e) {
            if (es[e].points == 0) continue;
            uint256 share = (b.amount * es[e].points) / totalPoints;
            distributed += share;
            _credit(id, es[e].submitter, share);
        }
        if (b.amount > distributed) claimable[b.sponsor] += b.amount - distributed;
    }

    function _credit(uint256 id, address to, uint256 gross) internal {
        uint256 fee = (gross * feeBps) / 10_000;
        claimable[to] += gross - fee;
        if (fee > 0) claimable[feeRecipient] += fee;
        emit Credited(id, to, gross - fee, fee);
    }

    function _pull(address from, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(abi.encodeCall(IERC20.transferFrom, (from, address(this), amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _push(address to, uint256 amount) internal {
        (bool ok, bytes memory data) = address(token).call(abi.encodeCall(IERC20.transfer, (to, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}
