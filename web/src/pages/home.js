import { CONFIG, loadStats, fmtAmt, short, addrUrl } from "../chain.js";
import { $, countTo } from "../ui.js";
import { mountStage, mountSim } from "../viz.js";
import { reader } from "../chain.js";

const TEMPLATES = [
  ["Winner takes all", [100]],
  ["Top 3", [50, 30, 20]],
  ["Top 10", [25, 18, 13, 10, 8, 7, 6, 5, 4, 4]],
  ["Equal split", [20, 20, 20, 20, 20]],
];

export function renderHome(view) {
  view.innerHTML = `
  <section class="hero grid-bg">
    <div class="wrap">
      <div class="hero-copy">
        <span class="eyebrow reveal"><span class="tag">LIVE</span>X Layer mainnet · circuit ${CONFIG.circuitAddress}</span>
        <h1 class="h-xl reveal d1"><span class="shine">Bounties with rules</span><br><span class="shine">you can read first.</span></h1>
        <p class="lede reveal d2">TapeEarn locks the prize in escrow and hands the payout decision to a public TapeOut circuit. Contributors see exactly who gets paid and why before they start. Sponsors get a contest they can prove was fair.</p>
        <div class="cta-row reveal d3">
          <a class="btn lg arrow" href="#/bounties">Browse bounties</a>
          <a class="btn lg ghost" href="#/create">Launch a bounty</a>
        </div>
        <div class="hero-meta reveal d4"><span>No admin keys</span><span>Rules locked at funding</span><span>Paid in ${CONFIG.tokenSymbol}</span></div>
      </div>

      <div class="stage reveal d2" id="stage">
        <div class="stage-glow"></div>
        <div class="stage-frame"><div class="stage-in">
          <div class="stage-bar">
            <span class="lights"><i></i><i></i><i></i></span>
            <span>tapeearn / release-rules</span>
            <span class="sp"></span>
            <span class="chip">${CONFIG.circuitAddress}</span>
            <span class="mode" data-mode></span>
            <span class="chip">19 NAND</span>
          </div>
          <div class="stage-body">
            <div class="viz"></div>
            <div class="side-readout">
              <div><div class="readout-k">Scenario</div><div class="readout-v" data-scen>…</div><div class="scenario-dots" data-dots style="margin-top:10px"></div></div>
              <div><div class="readout-k">Input byte · bit 0 first</div><div class="byte" data-byte></div></div>
              <div><div class="readout-k">Circuit verdict</div><div class="verdict" data-verdict style="margin-top:8px"></div></div>
              <div><div class="readout-k">Live check</div><div class="readout-v" data-live style="font-size:12px;color:var(--fg-2)">…</div></div>
            </div>
          </div>
        </div></div>
      </div>
    </div>
  </section>

  <section class="strip">
    <div class="wrap">
      <div class="cell"><div class="label">Network</div><div class="v">X Layer · ${CONFIG.chainId}</div></div>
      <div class="cell"><div class="label">Processor</div><div class="v"><a href="${addrUrl(CONFIG.processor)}" target="_blank" rel="noopener">${short(CONFIG.processor)}</a></div></div>
      <div class="cell"><div class="label">Circuit gates</div><div class="v"><span id="st-gates">19</span> NAND</div></div>
      <div class="cell"><div class="label">Bounties</div><div class="v" id="st-b"><span class="skel">000</span></div></div>
      <div class="cell"><div class="label">In escrow · ${CONFIG.tokenSymbol}</div><div class="v" id="st-e"><span class="skel">0000.00</span></div></div>
      <div class="cell"><div class="label">Members</div><div class="v" id="st-m"><span class="skel">000</span></div></div>
    </div>
  </section>

  <section class="sec tight" style="padding-bottom:0">
    <div class="wrap">
      <div class="stream-head"><div class="label"><span class="pulse" style="width:5px;height:5px;margin-right:8px"></span>X Layer, live</div><div class="muted" style="font-size:13px">Every entry, vote and payout lands in a block like these.</div></div>
      <div class="blocks" id="blocks"><div class="blk"><div class="h skel">#00,000,000</div><div class="m"><span class="skel">00:00:00</span><span class="skel">00 tx</span></div><div class="bar"><i style="width:0"></i></div></div></div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>01</b> The problem</div><div><h2 class="h-l">Bounties run on trust<br><span class="muted">that nobody can check.</span></h2></div></div>
      <div class="two">
        <div class="lit reveal">
          <div class="label">If you contribute</div>
          <h3 class="h-m" style="margin-top:10px">You do the work first and hope the rules hold.</h3>
          <ul class="list-x">
            <li>You cannot see how winners are picked until it is over.</li>
            <li>Payment dates slip, and there is no one to ask.</li>
            <li>Rules can change after submissions close.</li>
            <li>Prizes sit in a wallet you have no claim on.</li>
          </ul>
        </div>
        <div class="lit reveal d1">
          <div class="label">If you sponsor</div>
          <h3 class="h-m" style="margin-top:10px">You run a fair contest and still cannot prove it.</h3>
          <ul class="list-x">
            <li>Every payout invites "was it rigged?" in the replies.</li>
            <li>Good contributors skip contests with unclear terms.</li>
            <li>Paying ten winners by hand is slow and error prone.</li>
            <li>There is no public record of how you ran past bounties.</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>02</b> The product</div><div><h2 class="h-l">Every step is enforced.<br><span class="muted">Nothing is taken on trust.</span></h2></div></div>
      <div class="bento">
        <div class="tile w4 lit reveal">
          <div class="art">
            <span class="lockbadge"><span class="pulse" style="width:5px;height:5px"></span>escrow ${short(CONFIG.escrow)}</span>
            <div class="lockbar">
              <div class="row"><span>1st slot</span><span class="track"><i></i></span><span style="text-align:right">50%</span></div>
              <div class="row"><span>2nd slot</span><span class="track"><i style="width:60%"></i></span><span style="text-align:right">30%</span></div>
              <div class="row"><span>3rd slot</span><span class="track"><i style="width:40%"></i></span><span style="text-align:right">20%</span></div>
            </div>
          </div>
          <div class="txt"><h3 class="h-s">Funded and frozen in one transaction</h3><p>The full prize moves into escrow the moment the bounty is created. From that block on, prizes, judges, quorum and deadlines are read-only.</p></div>
        </div>
        <div class="tile w2 lit reveal d1">
          <div class="art"><div class="feeviz"><div class="big shine">2.5%</div><div class="label" style="margin-top:10px">only on payouts</div></div></div>
          <div class="txt"><h3 class="h-s">One fee, when people get paid</h3><p>Refunds are free. Listing and entering cost only gas.</p></div>
        </div>
        <div class="tile w2 lit reveal">
          <div class="art"><div class="rankviz" id="rank">
            <div class="r"><span>entry a</span><span class="bar"><i></i></span><span></span></div>
            <div class="r"><span>entry b</span><span class="bar"><i></i></span><span></span></div>
            <div class="r"><span>entry c</span><span class="bar"><i></i></span><span></span></div>
            <div class="r"><span>entry d</span><span class="bar"><i></i></span><span></span></div>
          </div></div>
          <div class="txt"><h3 class="h-s">Judges rank, points decide</h3><p>Each judge ranks once from their own wallet. Ranks become points. Ties go to the earliest entry.</p></div>
        </div>
        <div class="tile w2 lit reveal d1">
          <div class="art"><div class="dl"><div class="axis"></div><div class="cut"></div>
            <span class="tx" style="animation-delay:0s"></span><span class="tx" style="animation-delay:-2s"></span><span class="tx late" style="animation-delay:-4s"></span>
            <span class="lbl" style="left:0">accepted</span><span class="lbl" style="right:0">rejected</span></div></div>
          <div class="txt"><h3 class="h-s">Timestamped on chain</h3><p>Every entry carries its block time. The contract rejects anything after the deadline.</p></div>
        </div>
        <div class="tile w2 lit reveal d2">
          <div class="art"><div class="claimviz"><div class="box">escrow<b>credited</b></div><div class="pipe"></div><div class="box">your wallet<b>claimed</b></div></div></div>
          <div class="txt"><h3 class="h-s">Pull payments</h3><p>Winners are credited, then claim. One frozen address can never block everyone else.</p></div>
        </div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>03</b> How a bounty runs</div><div><h2 class="h-l">Five steps. The last one<br><span class="muted">needs nobody's permission.</span></h2></div></div>
      <div class="steps">
        <div class="step reveal"><div class="n">01</div><h3 class="h-s">Design the terms</h3><p>Prize slots and split, judges, quorum, deadlines, and what happens if judges never vote.</p></div>
        <div class="step reveal d1"><div class="n">02</div><h3 class="h-s">Fund and lock</h3><p>The full prize in ${CONFIG.tokenSymbol} enters escrow in the same transaction. Settings freeze.</p></div>
        <div class="step reveal d2"><div class="n">03</div><h3 class="h-s">Contributors enter</h3><p>One entry per wallet, stamped with its block time. Late entries are rejected.</p></div>
        <div class="step reveal d3"><div class="n">04</div><h3 class="h-s">Judges rank</h3><p>Each judge ranks their top entries once. Humans judge quality, the system enforces the process.</p></div>
        <div class="step reveal d4"><div class="n">05</div><h3 class="h-s">Anyone settles</h3><p>The escrow asks circuit ${CONFIG.circuitAddress} which path is allowed, then credits the winners.</p></div>
      </div>
    </div>
  </section>

  <section class="sec invert">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>04</b> The circuit</div><div><h2 class="h-l">The rules are 19 NAND gates.<br><span class="muted">Anyone can read them.</span></h2><p class="lede" style="margin-top:18px">The escrow computes eight facts about a bounty, packs them into one byte and asks the circuit for a verdict. It also pins a hash of the netlist, so if the circuit ever changed, settlement would stop.</p></div></div>
      <div class="split3">
        <div class="reveal">
          <div class="label">Inputs, bit 0 first</div>
          <table class="pinout light" style="margin-top:10px">
            <tr><td>i0</td><td>funded</td></tr><tr><td>i1</td><td>deadlinePassed</td></tr><tr><td>i2</td><td>quorumMet</td></tr><tr><td>i3</td><td>splitValid</td></tr>
            <tr><td>i4</td><td>notSettled</td></tr><tr><td>i5</td><td>expired</td></tr><tr><td>i6</td><td>fallbackIsShare</td></tr><tr><td>i7</td><td>hasVotedEntries</td></tr>
          </table>
        </div>
        <div class="reveal d1">
          <div class="label">Outputs</div>
          <table class="pinout light" style="margin-top:10px">
            <tr><td>o0</td><td>PAY_WINNERS</td></tr><tr><td>o1</td><td>REFUND</td></tr><tr><td>o2</td><td>SHARE_AMONG_VOTED</td></tr>
          </table>
          <p class="muted" style="font-size:13.5px;margin:20px 0 0">At most one output is ever high. All 256 input combinations were verified against the live circuit on mainnet.</p>
        </div>
        <div class="reveal d2">
          <div class="label">Check it yourself</div>
          <pre class="block" style="margin-top:10px"><span class="c"># ask the live circuit, input 0x9f</span>
cast call ${CONFIG.processor} \\
  "eval(uint256,bytes)(bytes)" 1 0x9f \\
  --rpc-url https://rpc.xlayer.tech
<span class="c"># 0x01  PAY_WINNERS</span></pre>
          <a class="btn sm arrow" href="#/circuit" style="margin-top:4px">Open circuit explorer</a>
        </div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>05</b> Try it</div><div><h2 class="h-l">Move a bounty through time.<br><span class="muted">Watch what the circuit allows.</span></h2><p class="lede" style="margin-top:16px">Three judges, quorum of two. These controls set the same eight facts the escrow computes on chain. Each state is also sent to the live circuit.</p></div></div>
      <div class="sim reveal" id="sim">
        <div class="sim-ctl">
          <div><div class="label" style="margin-bottom:10px">Phase · <span data-phlabel style="color:var(--fg)"></span></div>
            <div class="seg"><button data-ph="0">Open</button><button data-ph="1">Judging</button><button data-ph="2">Expired</button></div></div>
          <div><div class="label" style="margin-bottom:12px">Judges who voted</div>
            <input class="range" type="range" min="0" max="3" step="1" data-votes>
            <div class="ticksrow"><span data-vt="0">0</span><span data-vt="1">1</span><span data-vt="2">2 · quorum</span><span data-vt="3">3 · all</span></div></div>
          <div style="display:grid;gap:14px">
            <div class="sw"><span>If quorum fails, share among voted entries</span><span class="toggle" data-share role="switch"></span></div>
            <div class="sw"><span>Bounty already settled</span><span class="toggle" data-settled role="switch"></span></div>
          </div>
          <div><div class="label">Input byte · bit 0 first</div><div class="byte" data-sbyte></div></div>
        </div>
        <div class="sim-out">
          <div class="viz"></div>
          <div class="sim-read">
            <div><div class="label">Why</div><p class="why" data-why></p></div>
            <div><div class="label">Verdict</div><div class="verdict" data-sverdict style="margin-top:8px"></div><div class="mono" data-slive style="font-size:11.5px;color:var(--muted);margin-top:10px"></div></div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>06</b> Prize design</div><div><h2 class="h-l">Reward one person,<br><span class="muted">or ten.</span></h2><p class="lede" style="margin-top:16px">Pick a template or set your own percentages. Up to ten paid slots per bounty.</p></div></div>
      <div class="templates">
        ${TEMPLATES.map(([name, p], i) => `
          <div class="tpl lit reveal d${i}">
            <div class="h-s">${name}</div>
            <div class="bars">${p.map((x, k) => `<span style="height:${(x / Math.max(...p)) * 100}%;transition-delay:${k * 0.05}s"></span>`).join("")}</div>
            <div class="pcts">${p.map((x) => x + "%").join(" · ")}</div>
          </div>`).join("")}
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>07</b> Locked at funding</div><div><h2 class="h-l">Freedom to design.<br><span class="muted">No power to change.</span></h2></div></div>
      <div class="cando">
        <div class="panel lit reveal"><div class="panel-h"><span class="label">Before funding, the sponsor chooses</span></div><div class="panel-b">
          <ul class="list-x check" style="margin:0">
            <li>How many winners, up to 10, and the split</li>
            <li>Which wallets judge, and how many must vote</li>
            <li>Submission deadline and judging deadline</li>
            <li>Expiry fallback: refund, or share among voted entries</li>
            <li>Unfilled slots: refund, or split among actual winners</li>
          </ul></div></div>
        <div class="panel lit reveal d1"><div class="panel-h"><span class="label">After funding, nobody can</span></div><div class="panel-b">
          <ul class="list-x" style="margin:0">
            <li>Edit prizes, judges, quorum or deadlines</li>
            <li>Withdraw the escrow before the rules allow it</li>
            <li>Add a late entry or change an existing one</li>
            <li>Vote twice, or vote without being a named judge</li>
            <li>Pay anyone the circuit has not approved</li>
          </ul></div></div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>08</b> Side by side</div><div><h2 class="h-l">Same contest.<br><span class="muted">Different guarantees.</span></h2></div></div>
      <div class="compare reveal">
        <div class="crow"><div>Question</div><div>Typical bounty</div><div>TapeEarn</div></div>
        <div class="crow"><div>Can I read the payout rules before I start?</div><div><span class="ic n">×</span>Usually a post or a doc</div><div><span class="ic y">✓</span>Public circuit and on-chain terms</div></div>
        <div class="crow"><div>Can the sponsor change terms after launch?</div><div><span class="ic n">×</span>Yes, at any time</div><div><span class="ic y">✓</span>No, locked at funding</div></div>
        <div class="crow"><div>Is the prize actually there?</div><div><span class="ic n">×</span>In the sponsor's wallet</div><div><span class="ic y">✓</span>In escrow from block one</div></div>
        <div class="crow"><div>Can I prove I submitted on time?</div><div><span class="ic n">×</span>Screenshots</div><div><span class="ic y">✓</span>Block timestamp on chain</div></div>
        <div class="crow"><div>Who decides when money moves?</div><div><span class="ic n">×</span>The sponsor</div><div><span class="ic y">✓</span>Circuit ${CONFIG.circuitAddress}</div></div>
        <div class="crow"><div>What if judges disappear?</div><div><span class="ic n">×</span>Nobody knows</div><div><span class="ic y">✓</span>Fallback chosen up front</div></div>
      </div>
    </div>
  </section>

  <section class="sec">
    <div class="wrap">
      <div class="sec-head reveal"><div class="sec-num"><b>09</b> Questions</div><div><h2 class="h-l">Asked before you ask.</h2></div></div>
      <div class="faq reveal">
        <details><summary>Do I need an account?</summary><p>No. Your wallet is your account. Sign in with OKX Wallet, MetaMask or any browser wallet on X Layer, then create a public profile as a sponsor, an earner, or both.</p></details>
        <details><summary>Can a sponsor cancel or edit a bounty?</summary><p>No. Once it is funded, prizes, judges, quorum and deadlines are fixed. The only ways funds can leave are the paths the circuit allows.</p></details>
        <details><summary>How are winners chosen?</summary><p>Named judges rank their top entries from their own wallets, once each. Ranks become points, the highest totals win the prize slots in order, and ties go to the earliest submission.</p></details>
        <details><summary>What happens if the judges never vote?</summary><p>When judging ends without quorum, the bounty follows the fallback the sponsor picked at creation: refund the sponsor, or share the pool by points among entries that received votes.</p></details>
        <details><summary>Who pays the fee?</summary><p>${CONFIG.feeBps / 100}% is taken from payouts at settlement. Refunds carry no fee. Listing and entering cost only X Layer gas, a fraction of a cent.</p></details>
        <details><summary>Can I check the circuit myself?</summary><p>Yes. Open the circuit explorer to read the netlist from chain and run all 256 inputs against the live eval function, or call it from a terminal with cast.</p></details>
      </div>
    </div>
  </section>

  <section class="sec tight">
    <div class="wrap">
      <div class="cta-band reveal">
        <h2 class="h-l"><span class="shine">Run a contest you can prove was fair.</span></h2>
        <p class="muted" style="margin:0 auto 28px;max-width:50ch">Every rule is on chain before the first entry arrives. Sign in with your wallet to start.</p>
        <div class="cta-row"><a class="btn lg arrow" href="#/create">Launch a bounty</a><a class="btn lg ghost" href="#/docs">Read the docs</a></div>
      </div>
    </div>
  </section>`;

  const stop = mountStage($("#stage"));
  const stopSim = mountSim($("#sim"));

  // live block stream
  const seen = new Set();
  let lastN = 0, maxTx = 1;
  const pushBlock = async (n) => {
    if (seen.has(n)) return;
    seen.add(n);
    try {
      const b = await reader.getBlock(n);
      if (!b) return;
      const el = $("#blocks");
      if (!el) return;
      el.querySelector(".skel")?.closest(".blk")?.remove();
      const tx = b.transactions.length;
      maxTx = Math.max(maxTx, tx);
      const t = new Date(b.timestamp * 1000).toLocaleTimeString("en-GB");
      const div = document.createElement("div");
      div.className = "blk";
      div.innerHTML = `<div class="h">#${n.toLocaleString("en-US")}</div><div class="m"><span>${t}</span><span>${tx} tx</span></div><div class="bar"><i style="width:${Math.max(4, (tx / maxTx) * 100)}%"></i></div>`;
      el.prepend(div);
      while (el.children.length > 9) el.lastElementChild.remove();
    } catch {}
  };
  const onBlock = async (e) => {
    const n = e.detail;
    if (!lastN) { for (let i = 5; i >= 1; i--) await pushBlock(n - i); }
    else for (let i = lastN + 1; i < n && n - i < 4; i++) await pushBlock(i);
    lastN = n;
    pushBlock(n);
  };
  window.addEventListener("te:block", onBlock);
  if (window.__teBlock) onBlock({ detail: window.__teBlock });

  // ranking tile: points shuffle as if votes arrive
  const rows = [...document.querySelectorAll("#rank .r")];
  const seqs = [[3, 2, 1, 0], [5, 3, 3, 1], [8, 6, 3, 1], [6, 8, 3, 1]];
  let r = 0;
  const tickRank = () => {
    const pts = seqs[r % seqs.length];
    const max = Math.max(...pts, 1);
    const topI = pts.indexOf(max);
    rows.forEach((row, i) => {
      row.querySelector("i").style.setProperty("--w", `${(pts[i] / max) * 100}%`);
      row.lastElementChild.textContent = `${pts[i]} pt`;
      row.classList.toggle("top", i === topI);
    });
    r++;
  };
  tickRank();
  const rankTimer = setInterval(tickRank, 2200);

  loadStats().then((s) => {
    countTo($("#st-b"), s.bounties, 0);
    countTo($("#st-e"), Number(fmtAmt(s.escrowed).replace(/,/g, "")), 2);
    if (s.members == null) $("#st-m").textContent = "soon"; else countTo($("#st-m"), s.members, 0);
  }).catch(() => {
    ["#st-b", "#st-e", "#st-m"].forEach((id) => { const el = $(id); if (el) el.innerHTML = `<span class="faint">offline</span>`; });
  });

  return () => { stop(); stopSim(); clearInterval(rankTimer); window.removeEventListener("te:block", onBlock); };
}
