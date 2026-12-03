import { CONFIG, addrUrl } from "../chain.js";
import { $, $$ } from "../ui.js";

const TOC = [
  ["Start here", [["overview", "Overview"], ["accounts", "Wallet sign-in"], ["roles", "Roles and profiles"]]],
  ["Sponsors", [["create", "Launching a bounty"], ["prizes", "Prize design"], ["judges", "Judges and quorum"], ["deadlines", "Deadlines"], ["fallbacks", "Edge cases"]]],
  ["Earners", [["submit", "Submitting an entry"], ["claim", "Getting paid"]]],
  ["Judges", [["ranking", "Ranking and points"]]],
  ["Protocol", [["settlement", "How settlement works"], ["circuit", "The circuit"], ["deweb", "On-chain site"], ["fees", "Fees"], ["contracts", "Contracts"], ["limits", "Limits"], ["security", "Security model"]]],
  ["Help", [["faq", "FAQ"]]],
];

const a = (addr) => `<a class="addr" href="${addrUrl(addr)}" target="_blank" rel="noopener">${addr}</a>`;

export function renderDocs(view, section) {
  view.innerHTML = `
    <section class="ph">
      <div class="wrap">
        <div>
          <div class="crumbs"><a href="#/">TapeEarn</a> / Docs</div>
          <h1 class="h-l">Documentation</h1>
          <p class="muted" style="margin:8px 0 0;max-width:62ch">How TapeEarn works for sponsors, earners and judges, and exactly what the contracts and the circuit enforce.</p>
        </div>
      </div>
    </section>
    <div class="wrap docs">
      <nav class="toc">${TOC.map(([g, items]) => `<div class="g">${g}</div>${items.map(([id, t]) => `<a href="#/docs/${id}" data-id="${id}">${t}</a>`).join("")}`).join("")}</nav>
      <article class="prose" id="doc">

<h2 id="overview" style="margin-top:0;border-top:0;padding-top:0">Overview</h2>
<p>TapeEarn is a bounty and campaign platform on X Layer. A sponsor locks a prize in stablecoin, names judges, and designs how the prize is split. The rules that decide whether money can move are a public TapeOut circuit, so anyone can read them before they start, and nobody can change them after the bounty is funded.</p>
<p>There are three moving parts:</p>
<ul>
  <li><b>The escrow contract</b> holds the funds, records entries and votes, counts points and credits winners.</li>
  <li><b>Circuit ${CONFIG.circuitAddress}</b> answers one question: given the current state of a bounty, which payout path is allowed, if any.</li>
  <li><b>The profiles contract</b> stores the public profile each wallet writes for itself.</li>
</ul>
<div class="callout"><span class="label">The short version</span>The contract does the arithmetic. The circuit says yes or no. Humans judge quality. The system only enforces the process.</div>

<h2 id="accounts">Wallet sign-in</h2>
<p>Your wallet is your account. There is no email, password or server-side login. When you sign in, the site asks your wallet for your address and switches it to X Layer (chain ${CONFIG.chainId}). Everything you do, funding, entering, voting, claiming, is a transaction from that address.</p>
<p>Supported wallets are any browser wallet that speaks the standard Ethereum provider interface, including OKX Wallet, MetaMask and Rabby. You need a small amount of OKB on X Layer for gas. Sponsors also need ${CONFIG.tokenSymbol} for the prize pool.</p>

<h2 id="roles">Roles and profiles</h2>
<p>When you first sign in you can create a profile and pick a role: <b>Sponsor</b>, <b>Earner</b>, or <b>Both</b>. The role is a public badge. It does not restrict what your wallet can do on chain.</p>
<table class="tbl">
  <tr><th>Field</th><th>Limit</th><th>Notes</th></tr>
  <tr><td>Display name</td><td>48 bytes</td><td>Required.</td></tr>
  <tr><td>Bio</td><td>600 bytes</td><td>Plain text.</td></tr>
  <tr><td>Image</td><td>16,000 bytes</td><td>Uploaded from your device, cropped square, converted to black and white and compressed in your browser, then stored on chain with your profile. Leave it empty for a mark generated from your address.</td></tr>
  <tr><td>Links</td><td>600 bytes</td><td>One URL per line.</td></tr>
</table>
<p>Profiles live in the profiles contract on X Layer. Only the wallet that owns a profile can write to it. Saving costs a small amount of gas.</p>

<h2 id="create">Launching a bounty</h2>
<p>Open <a href="#/create">Launch</a> and fill in five sections: the brief, the prize pool and split, judges and quorum, deadlines, and edge cases. The review panel checks the same conditions the contract checks, so a bounty that passes review will not revert for a rules reason.</p>
<p>Funding takes up to two transactions:</p>
<ol>
  <li><b>Approve.</b> Lets the escrow pull exactly the prize pool from your wallet. Skipped if an approval already covers it.</li>
  <li><b>Fund and lock.</b> Creates the bounty and moves the full pool into the escrow in the same transaction. From this block on, the settings cannot be edited.</li>
</ol>
<p>The brief, title and links are stored on chain with the bounty, so the terms people read are the terms that were locked.</p>

<h2 id="prizes">Prize design</h2>
<p>A bounty has between 1 and 10 paid slots. Each slot has a fixed amount. Templates give you a starting point:</p>
<table class="tbl">
  <tr><th>Template</th><th>Split</th></tr>
  <tr><td>Winner takes all</td><td>100%</td></tr>
  <tr><td>Top 3</td><td>50 / 30 / 20</td></tr>
  <tr><td>Top 10</td><td>25 / 18 / 13 / 10 / 8 / 7 / 6 / 5 / 4 / 4</td></tr>
  <tr><td>Equal split</td><td>1 to 10 equal slots</td></tr>
  <tr><td>Custom</td><td>Any percentages that add up to 100</td></tr>
</table>
<p>Percentages are converted to exact token amounts before funding. Any rounding remainder goes to first place, so the slots always add up to the pool. The circuit's <code>splitValid</code> input checks that again at settlement.</p>

<h2 id="judges">Judges and quorum</h2>
<p>A sponsor names up to 15 judge wallets and a quorum, the number of judges who must vote. Judges vote from their own wallets, once each. The sponsor and judges cannot submit entries to the same bounty. A sponsor can name themselves as a judge, and that choice is visible to everyone.</p>
<p>Quorum is treated as <b>final</b> only when every judge has voted, or when judging time is over and at least the quorum voted. This stops a payout from firing the moment the minimum is reached while other judges are still reviewing.</p>

<h2 id="deadlines">Deadlines</h2>
<ul>
  <li><b>Submissions close</b>: entries after this block time are rejected by the contract.</li>
  <li><b>Judging ends</b>: votes are accepted only between the two deadlines. After this, the bounty is considered expired.</li>
</ul>
<p>Deadlines are entered in your local time and stored as Unix time. The bounty page shows them in each visitor's own time zone.</p>

<h2 id="fallbacks">Edge cases</h2>
<p>Two choices are made at creation and locked with everything else.</p>
<h3>If judging ends without quorum</h3>
<ul>
  <li><b>Refund</b>: the full pool returns to the sponsor.</li>
  <li><b>Share among voted entries</b>: the pool is split by points among entries that received any votes. If no entry received a vote, it refunds instead.</li>
</ul>
<h3>If there are fewer winners than slots</h3>
<p>Only entries with at least one point can win. If fewer entries scored than there are slots:</p>
<ul>
  <li><b>Refund unused slots</b>: those prizes return to the sponsor.</li>
  <li><b>Split among winners</b>: those prizes are divided equally among the actual winners.</li>
</ul>

<h2 id="submit">Submitting an entry</h2>
<p>Open a bounty while it is accepting entries, add a link to your work and an optional note, and submit. One entry per wallet. Entries cannot be edited, so check the link first.</p>
<p>Each entry stores the submitter address, the block time, the link and note, and a content hash. The block time is the on-chain proof that you submitted before the deadline, and it is also the tie-break.</p>

<h2 id="claim">Getting paid</h2>
<p>When a bounty settles, the escrow credits each winner's balance. Winners then press <b>Claim</b> to move their balance to their wallet. Balances add up across bounties, so one claim collects everything.</p>
<p>Payouts use this claim step on purpose. ${CONFIG.tokenSymbol} can freeze addresses, and if one frozen winner blocked a direct transfer, nobody else would get paid. With claims, each winner's payout is independent.</p>

<h2 id="ranking">Ranking and points</h2>
<p>Each judge submits an ordered list of up to as many entries as there are prize slots. With <i>S</i> slots, the first entry on a judge's list gets <i>S</i> points, the second gets <i>S</i> minus 1, and so on.</p>
<pre class="block"><span class="c"># 3 slots, 3 judges</span>
judge A: bob, alice, carol   -> bob 3, alice 2, carol 1
judge B: bob, carol, alice   -> bob 3, carol 2, alice 1
judge C: alice, bob, dave    -> alice 3, bob 2, dave 1
totals:  bob 8, alice 6, carol 3, dave 1
winners: 1st bob, 2nd alice, 3rd carol</pre>
<p>Points are visible on the bounty page as votes arrive. Ties go to the earliest submission. If two entries share the same block time, the lower entry number wins.</p>

<h2 id="settlement">How settlement works</h2>
<p>Anyone can call settle on a bounty. Settlement runs these steps in one transaction:</p>
<ol>
  <li>The escrow checks that the circuit's netlist still hashes to the pinned value <code>${CONFIG.netlistHash.slice(0, 18)}…</code>. If not, it stops.</li>
  <li>It computes eight facts about the bounty and packs them into one byte, bit 0 first.</li>
  <li>It calls <code>eval(${CONFIG.circuitId}, inputs)</code> on the TapeOut processor and reads the three output bits.</li>
  <li>It follows the single path that is high: pay winners, refund, or share among voted entries. If no output is high, the call reverts with <code>RulesNotMet</code> and nothing moves.</li>
</ol>
<p>Every bounty page shows those eight bits and the circuit's live answer, so you can see what settlement would do before anyone presses the button.</p>

<h2 id="circuit">The circuit</h2>
<p>Circuit ${CONFIG.circuitAddress} is circuit 1 on the TapeEarn processor, X Layer zone 2, processor 474. It has 8 inputs, 3 outputs and 19 NAND gates.</p>
<table class="tbl">
  <tr><th>Output</th><th>Rule</th></tr>
  <tr><td><code>PAY_WINNERS</code></td><td>funded AND deadlinePassed AND quorumMet AND splitValid AND notSettled</td></tr>
  <tr><td><code>REFUND</code></td><td>funded AND notSettled AND expired AND NOT quorumMet AND (NOT fallbackIsShare OR NOT hasVotedEntries)</td></tr>
  <tr><td><code>SHARE_AMONG_VOTED</code></td><td>funded AND notSettled AND expired AND NOT quorumMet AND fallbackIsShare AND hasVotedEntries</td></tr>
</table>
<p>The outputs are mutually exclusive. Every one of the 256 possible inputs was checked against the live circuit on mainnet, and you can run the same check yourself on the <a href="#/circuit">circuit page</a> or from a terminal:</p>
<pre class="block">cast call ${CONFIG.processor} \\
  "eval(uint256,bytes)(bytes)" ${CONFIG.circuitId} 0x9f \\
  --rpc-url https://rpc.xlayer.tech
<span class="c"># 0x9f = funded, deadline passed, quorum met, split valid,</span>
<span class="c">#        not settled, has voted entries  -> 0x01 PAY_WINNERS</span></pre>

<h2 id="deweb">On-chain site</h2>
<p>TapeEarn is also stored on X Layer itself through TapeOut DeWEB, inside the container of circuit ${CONFIG.circuitAddress}. TapeKit reads it from the chain, checks every byte against the SHA-256 recorded on chain, and only then shows it. No server can change or take down that copy.</p>
<table class="tbl">
  <tr><th>Item</th><th>Value</th></tr>
  <tr><td>Open it</td><td><a href="${CONFIG.dewebUrl}" target="_blank" rel="noopener">${CONFIG.dewebUrl}</a></td></tr>
  <tr><td>On-chain name</td><td class="mono">${CONFIG.dewebName}</td></tr>
  <tr><td>Container (ERC-6551 account of circuit #${CONFIG.circuitId})</td><td>${a(CONFIG.container)}</td></tr>
  <tr><td>SiteRegistry</td><td>${a(CONFIG.siteRegistry)}</td></tr>
</table>
<p>If the regular website ever looks different from the on-chain copy, trust the on-chain copy. Only the holder of circuit #${CONFIG.circuitId} can publish to it.</p>

<h2 id="fees">Fees</h2>
<table class="tbl">
  <tr><th>Event</th><th>Fee</th></tr>
  <tr><td>Creating or entering a bounty</td><td>None, only X Layer gas</td></tr>
  <tr><td>Payout to a winner, or a share among voted entries</td><td>${CONFIG.feeBps / 100}% of that payout</td></tr>
  <tr><td>Refund to the sponsor, including unused slots</td><td>None</td></tr>
</table>
<p>The fee rate is set in the escrow constructor and cannot be changed. The contract caps it at 5%.</p>

<h2 id="contracts">Contracts</h2>
<table class="tbl">
  <tr><th>Contract</th><th>Address on X Layer</th></tr>
  <tr><td>TapeEarn escrow</td><td>${a(CONFIG.escrow)}</td></tr>
  <tr><td>TapeEarn processor (circuits)</td><td>${a(CONFIG.processor)}</td></tr>
  <tr><td>Circuit</td><td class="mono">#${CONFIG.circuitId} · ${CONFIG.circuitAddress}</td></tr>
  ${CONFIG.profiles ? `<tr><td>TapeEarn profiles</td><td>${a(CONFIG.profiles)}</td></tr>` : ""}
  <tr><td>Payout token (${CONFIG.tokenSymbol})</td><td>${a(CONFIG.token)}</td></tr>
  <tr><td>Site container (DeWEB)</td><td>${a(CONFIG.container)}</td></tr>
  <tr><td>TapeOut factory</td><td>${a(CONFIG.factory)}</td></tr>
</table>

<h2 id="limits">Limits</h2>
<table class="tbl">
  <tr><th>Item</th><th>Limit</th><th>Why</th></tr>
  <tr><td>Prize slots</td><td>10</td><td>Keeps ranking and payout gas bounded.</td></tr>
  <tr><td>Judges</td><td>15</td><td>Bounded vote counting.</td></tr>
  <tr><td>Entries per bounty</td><td>100</td><td>Bounded ranking at settlement.</td></tr>
  <tr><td>Entries per wallet</td><td>1</td><td>One person, one entry, per wallet.</td></tr>
  <tr><td>Votes per judge</td><td>1</td><td>No changing a ranking after the fact.</td></tr>
</table>

<h2 id="security">Security model</h2>
<ul>
  <li><b>No admin keys.</b> The escrow has no owner, no pause and no upgrade path. Its settings are constructor values.</li>
  <li><b>Pinned rules.</b> The escrow stores the netlist hash of circuit ${CONFIG.circuitAddress} and refuses to settle if the circuit ever reports a different netlist.</li>
  <li><b>Atomic funding.</b> A bounty exists only if its full pool arrived in the same transaction.</li>
  <li><b>Pull payments.</b> Balances are credited, then claimed by each wallet, so one failing transfer cannot block anyone else.</li>
  <li><b>What it does not do.</b> It does not judge quality, verify identities or stop a sponsor from naming friendly judges. Those choices are public, so contributors can decide before they enter.</li>
</ul>

<h2 id="faq">FAQ</h2>
<h3>Can a sponsor cancel a bounty?</h3>
<p>No. Once funded, the only ways out are the paths the circuit allows. If judges never vote, the expiry fallback applies.</p>
<h3>Can I see how judges voted?</h3>
<p>Yes. Votes are on chain. Points per entry update on the bounty page as each judge votes.</p>
<h3>What if nobody enters?</h3>
<p>Judges cannot vote on zero entries, so judging expires and the bounty refunds the sponsor in full.</p>
<h3>Who pays gas for settlement?</h3>
<p>Whoever presses settle. It is usually a winner or the sponsor, and it costs a fraction of a cent on X Layer.</p>
<h3>Which token can I use?</h3>
<p>${CONFIG.tokenSymbol} on X Layer, the address listed under Contracts.</p>
      </article>
    </div>`;

  const ids = TOC.flatMap(([, items]) => items.map(([id]) => id));
  const links = $$(".toc a");
  const mark = (id) => links.forEach((l) => l.classList.toggle("on", l.dataset.id === id));

  links.forEach((l) => l.addEventListener("click", (e) => {
    e.preventDefault();
    history.replaceState(null, "", `#/docs/${l.dataset.id}`);
    document.getElementById(l.dataset.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    mark(l.dataset.id);
  }));

  const onScroll = () => {
    let cur = ids[0];
    for (const id of ids) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < 140) cur = id; }
    mark(cur);
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  if (section && document.getElementById(section)) {
    requestAnimationFrame(() => { const el = document.getElementById(section); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 86); mark(section); });
  } else { window.scrollTo(0, 0); mark(ids[0]); }

  return () => window.removeEventListener("scroll", onScroll);
}
