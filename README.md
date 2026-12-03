# TapeEarn

**Bounties and campaigns where the payout rules live in a public TapeOut circuit on X Layer.** Contributors can read exactly who gets paid and why before they start. Sponsors design the prize freely, then lose the power to change it the moment it is funded.

Built for the OKX X Layer **TapeOut Accelerate** hackathon.

**Live app:** https://tapeearn.onrender.com

**On-chain copy (DeWEB / TapeKit):** https://1-2-474.tapekit.org (`tape://1.2.474.tape`), stored on X Layer in circuit #1's container and verified byte for byte by TapeKit.

## Submission values

| Item | Value |
| --- | --- |
| Processor contract (Circuits) | `0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f` |
| Circuit ID | `1` (full address `1.2.474`: circuit 1, X Layer zone 2, processor #474) |
| Chain | X Layer mainnet, chain ID 196 |

## Deployed contracts (X Layer mainnet)

| Contract | Address |
| --- | --- |
| TapeEarn processor, circuits (ERC-721) | `0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f` |
| TapeEarn processor, transistors (ERC-1155) | `0xAA17b4aDaFD48aE50107853ff3f17805DFD2B83F` |
| TapeEarnEscrow | `0x9334D4ae1eF85cA558395e9332cC78201cA29c2b` |
| TapeEarnProfiles | `0x46598F87C93fA1630C824DeEd55eC7E67D08a3A8` |
| Payout token, USDT0 | `0x779Ded0c9e1022225f8E0630b35a9b54bE713736` |
| Site container (DeWEB, circuit #1's ERC-6551 account) | `0x407703376462aE6F4B929B52406757325B69918e` |
| DeWEB SiteRegistry | `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` |
| TapeOut factory | `0x1f09daefa827f02cbb40967cc91b259763760761` |

Key transactions:

- Processor created: `0x5eb48c9787e735824935e5a3b39118ae41850e9acdd74d71f08c18b3bb6d5884`
- Circuit #1 taped out: `0xb1276b5b383fad3ad66e1764e8cef956db274c5c495918499de8f26a0bbd8c11`
- Escrow deployed: `0xdf39c77143decec8985a65b36eefe3085fa1581816baf617740a7b266c005246`
- Profiles deployed: `0x9e44e427595b4d0f9169ed415acbade075cf78508abece7e5028224fe1d3e832`

## The problem

Bounty contributors usually cannot see how winners are chosen, when payment happens, or whether the sponsor can change the rules afterwards. Sponsors have the opposite problem: no simple way to prove they ran a fair contest.

## How it works

1. **Design.** The sponsor sets 1 to 10 prize slots and the split, names up to 15 judge wallets and a quorum, sets a submission deadline and a judging deadline, and picks two fallbacks: what happens if judges never reach quorum (refund, or share among voted entries) and what happens to unused slots (refund, or split among winners).
2. **Fund and lock.** The full prize in USDT0 is pulled into the escrow in the same transaction that creates the bounty. Every setting is stored on chain and is read-only from that block on.
3. **Submit.** One entry per wallet. Each entry stores its block timestamp, which is the on-chain proof of submitting on time, and the tie-break. Late entries are rejected.
4. **Judge.** Each judge ranks up to one entry per prize slot, once, from their own wallet. With S slots, rank 1 earns S points, rank 2 earns S minus 1, and so on.
5. **Settle.** Anyone can call `settle`. The escrow computes eight facts about the bounty, asks circuit 1.2.474 which path is allowed, and follows it. Winners then `claim` their balance.

Humans judge quality. The system only enforces the process.

## How TapeOut is used

| TapeOut piece | Use in TapeEarn |
| --- | --- |
| Own processor via the TapeOut factory | "TapeEarn" (TEARN), 100,000 transistor supply, created through the factory. |
| Circuit #1 on X Layer | The release rules: 8 inputs, 3 outputs, 19 NAND gates. Evaluated with `eval()` inside every settlement. |
| Netlist pinning | The escrow stores `keccak256(netlist)` = `0x7bbb2bec…e6e9a338` and refuses to settle if the circuit ever reports a different netlist. |
| DeWEB | The whole frontend (one self-contained 624 KB file, 26 chunks) is stored in circuit #1's container through SiteRegistry, published with `scripts/deweb-publish.mjs`. |
| TapeKit | Serves the on-chain copy at `1-2-474.tapekit.org` under the name `1.2.474.tape`, checking every byte against its on-chain SHA-256. The hosted app links to it so anyone can verify the site is genuine. |

### Circuit 1.2.474

Inputs, bit 0 first: `funded`, `deadlinePassed`, `quorumMet`, `splitValid`, `notSettled`, `expired`, `fallbackIsShare`, `hasVotedEntries`.

| Output | Rule |
| --- | --- |
| `PAY_WINNERS` | funded AND deadlinePassed AND quorumMet AND splitValid AND notSettled |
| `REFUND` | funded AND notSettled AND expired AND NOT quorumMet AND (NOT fallbackIsShare OR NOT hasVotedEntries) |
| `SHARE_AMONG_VOTED` | funded AND notSettled AND expired AND NOT quorumMet AND fallbackIsShare AND hasVotedEntries |

The outputs are mutually exclusive. Any other state produces no output and the escrow reverts with `RulesNotMet`.

`quorumMet` is computed as final quorum: votes reached the quorum, and either every judge voted or judging time is over. This prevents a payout from firing the moment the minimum is reached while other judges are still reviewing.

The contract does the arithmetic (points, ranking, splits, fees). The circuit does the yes or no release decision. Because the circuit only sees booleans, the 10-slot cap exists to bound gas in ranking and payout loops, not because of circuit width.

## Verify it yourself

```bash
# all 256 inputs against the live circuit, plus a byte-for-byte netlist check
node circuit/verify-onchain.mjs

# one input from a terminal: 0x9f = ready to pay
cast call 0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f "eval(uint256,bytes)(bytes)" 1 0x9f --rpc-url https://rpc.xlayer.tech
```

The website's circuit page does the same checks in the browser against the live `eval()`.

## Repository layout

```
scripts/   deweb-publish.mjs (publish web/dist to DeWEB and bind 1.2.474.tape; resumable, signs with your Foundry keystore)
circuit/   build.mjs (NAND netlist builder and truth-table check), verify-onchain.mjs, netlist.json
src/       TapeEarnEscrow.sol, TapeEarnProfiles.sol
test/      unit tests (mock processor that executes the real netlist), fork tests against mainnet
web/       frontend: Vite, ethers v6, single-file build for DeWEB
```

## Run locally

```bash
# contracts
forge install foundry-rs/forge-std --no-git
forge test
forge test --match-path test/Fork.t.sol --fork-url https://rpc.xlayer.tech -vv

# circuit
node circuit/build.mjs

# website
cd web && npm install && npm run dev      # dev server
npm run build                             # single file in web/dist/index.html
```

## Users, reach and revenue

- **Sponsors:** Web3 projects and DAOs running content, development or design bounties.
- **Contributors:** freelancers, creators and developers.
- **Reach:** the Web3 bounty communities we already work in, direct outreach to projects we have worked with, X and Discord.
- **Revenue:** 2.5% of payouts, fixed in the escrow at deployment (capped at 5% in code). Refunds carry no fee.
- **Why sponsors pay:** a contest they can prove was fair attracts better submissions, and flexible prize design lets them reward more people.
- **Why they stay:** reusable templates and a public, on-chain payout history.
- **Why contributors join:** rules they can read in advance and automatic, independent payouts.

## Security notes

- No owner, pause or upgrade path in the escrow. Settings are constructor values.
- Funding is atomic: a bounty exists only if its full pool arrived in the same transaction.
- Pull payments: one frozen USDT0 address cannot block other winners.
- Not in scope: judging quality, identity checks, or stopping a sponsor from naming friendly judges. Those choices are public, so contributors can decide before entering.

## License

MIT
