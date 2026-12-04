import { CONFIG, INPUT_NAMES, OUTPUT_NAMES, OUTCOMES, session, loadBounty, loadProfiles, escrowR, escrowW, sendTx, fmtAmt, short, addrUrl, hashText, bust, withRetry } from "../chain.js";
import { esc, $, $$, rel, fmtDate, avatar, displayName, safeUrl, notifier, toastError, walletPicker } from "../ui.js";

const PLACE = (i) => ["1st", "2nd", "3rd"][i] || `${i + 1}th`;
const PHASE_LABEL = { open: "Open for entries", judging: "Judging", expired: "Awaiting settlement", settled: "Settled" };

function verdict(b) {
  if (b.outcome !== 0) return { title: OUTCOMES[b.outcome], text: "This bounty is settled. Credited wallets can claim at any time." };
  if (b.outputs & 1) return { title: "PAY_WINNERS allowed", text: "Quorum is final and every rule holds. Anyone can settle now and winners get credited." };
  if (b.outputs & 2) return { title: "REFUND allowed", text: "Judging expired without quorum. Settling returns the full escrow to the sponsor." };
  if (b.outputs & 4) return { title: "SHARE_AMONG_VOTED allowed", text: "Judging expired without quorum. Settling shares the escrow among entries that received votes, by points." };
  if (b.phase === "open") return { title: "No output yet", text: "Submissions are still open. The circuit will not allow any payout until the deadline passes." };
  return { title: "No output yet", text: `Waiting for judges. Quorum becomes final when all ${b.judges.length} judges have voted or when judging ends ${rel(b.judgingDeadline)}.` };
}

export async function renderBounty(view, id) {
  let b, pf = {}, me = {}, ranking = [];

  const load = async (fresh = false) => {
    b = await withRetry(() => loadBounty(id, fresh));
    pf = await loadProfiles([b.sponsor, ...b.judges, ...b.entries.map((e) => e.submitter)]);
    me = {};
    if (session.address) {
      const a = session.address;
      const [claim, judge, voted, submitted] = await Promise.all([
        escrowR.claimable(a), escrowR.isJudge(id, a), escrowR.hasVoted(id, a), escrowR.hasSubmitted(id, a),
      ]);
      me = { claim, judge, voted, submitted, sponsor: a.toLowerCase() === b.sponsor.toLowerCase() };
    }
  };

  view.innerHTML = `<div class="wrap" style="padding-top:70px;padding-bottom:70px"><span class="label"><span class="spin"></span> Reading bounty #${id} from X Layer</span></div>`;
  try { await load(); }
  catch (e) {
    view.innerHTML = `<div class="wrap" style="padding-top:80px;padding-bottom:80px"><div class="crumbs"><a href="#/bounties">Bounties</a> / #${id}</div><h1 class="h-l">Bounty not found</h1><p class="muted">There is no bounty #${id} in the escrow, or the network is unreachable.</p><a class="btn ghost" href="#/bounties">Back to bounties</a></div>`;
    return;
  }

  const draw = () => {
    const m = b.meta || {};
    const total = b.amount;
    const sp = pf[b.sponsor.toLowerCase()];
    const now = Date.now() / 1000;
    const v = verdict(b);
    const winnersSet = new Set(b.winners);
    const sortedEntries = [...b.entries].sort((x, y) => (y.points - x.points) || (x.submittedAt - y.submittedAt) || (x.id - y.id));
    const links = Array.isArray(m.links) ? m.links.map(safeUrl).filter(Boolean) : [];

    const tl = [
      { k: "Submissions", t: b.submissionDeadline, on: b.phase === "open", done: now > b.submissionDeadline },
      { k: "Judging", t: b.judgingDeadline, on: b.phase === "judging", done: now > b.judgingDeadline || b.outcome !== 0 },
      { k: "Settlement", t: null, on: b.outcome === 0 && b.outputs !== 0, done: b.outcome !== 0 },
      { k: "Claims", t: null, on: b.outcome !== 0, done: false },
    ];

    view.innerHTML = `
    <section class="ph">
      <div class="wrap">
        <div style="min-width:0;max-width:760px">
          <div class="crumbs"><a href="#/bounties">Bounties</a> / #${String(id).padStart(3, "0")}${m.category ? ` / ${esc(m.category)}` : ""}</div>
          <h1 class="h-l">${esc(m.title || "Untitled bounty")}</h1>
          ${m.summary ? `<p class="lede" style="margin:12px 0 0">${esc(m.summary)}</p>` : ""}
          <div style="display:flex;align-items:center;gap:10px;margin-top:18px;flex-wrap:wrap">
            <span class="badge ${b.phase === "open" ? "solid" : ""}">${PHASE_LABEL[b.phase]}</span>
            <span class="muted" style="font-size:13.5px">Sponsored by</span>
            <a href="#/u/${b.sponsor}" style="display:flex;align-items:center;gap:8px">${avatar(b.sponsor, sp)}<b style="font-weight:500">${displayName(b.sponsor, sp)}</b></a>
          </div>
        </div>
        <div style="text-align:right">
          <div class="label">Prize pool</div>
          <div class="big" style="margin-top:6px">${fmtAmt(total)}</div>
          <div class="mono muted" style="font-size:12px;margin-top:4px">${CONFIG.tokenSymbol} locked in escrow</div>
        </div>
      </div>
    </section>

    <div class="wrap layout">
      <div style="display:grid;gap:36px;min-width:0">
        <div class="timeline">
          ${tl.map((x) => `<div class="tl ${x.on ? "now" : x.done ? "done" : ""}"><div class="label">${x.k}</div><div class="when">${x.t ? `${x.t > now ? "until" : "ended"} ${fmtDate(x.t)}` : x.k === "Settlement" ? (b.outcome ? "done" : x.on ? "allowed now" : "when the circuit allows") : (b.outcome ? "open" : "after settlement")}</div></div>`).join("")}
        </div>

        <div id="act"></div>

        <div>
          <div class="label" style="margin-bottom:12px">Brief</div>
          <div class="prose" style="white-space:pre-wrap">${esc(m.details || m.summary || "The sponsor did not add a description.")}</div>
          ${links.length ? `<div class="label" style="margin:22px 0 8px">References</div><ul class="links-list">${links.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></li>`).join("")}</ul>` : ""}
          ${m.contact ? `<p class="muted" style="font-size:13.5px;margin-top:16px">Questions: ${esc(m.contact)}</p>` : ""}
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--ink);padding-bottom:10px">
            <div class="label">Entries · ${b.entries.length}</div>
            <div class="label">${b.votesCast} of ${b.judges.length} judges voted</div>
          </div>
          ${b.entries.length ? sortedEntries.map((e) => {
            const p = pf[e.submitter.toLowerCase()];
            const url = safeUrl(e.content.url);
            const won = winnersSet.has(e.id);
            const place = won ? b.winners.indexOf(e.id) : -1;
            return `<div class="entry ${won ? "win" : ""}">
              <a href="#/u/${e.submitter}">${avatar(e.submitter, p)}</a>
              <div style="min-width:0">
                <div><a href="#/u/${e.submitter}"><b style="font-weight:600">${displayName(e.submitter, p)}</b></a> ${won ? `<span class="badge solid" style="margin-left:6px">${PLACE(place)} place</span>` : ""}</div>
                <div class="meta">Entry #${e.id} · submitted ${fmtDate(e.submittedAt)} · hash ${e.contentHash.slice(0, 10)}…</div>
                ${url ? `<div style="margin-top:6px;font-size:14px"><a class="link" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></div>` : ""}
                ${e.content.note ? `<div class="note">${esc(e.content.note)}</div>` : ""}
              </div>
              <div class="pts"><b>${e.points}</b><span class="label">points</span></div>
            </div>`;
          }).join("") : `<p class="muted" style="padding:22px 0">No entries yet. ${b.phase === "open" ? `Submissions close ${rel(b.submissionDeadline)}.` : ""}</p>`}
        </div>
      </div>

      <aside class="side">
        ${me.claim > 0n ? `<div class="panel ticks"><div class="panel-b"><div class="label">You can claim</div><div class="big" style="font-size:28px;margin:6px 0 12px">${fmtAmt(me.claim)} ${CONFIG.tokenSymbol}</div><button class="btn" id="claim" style="width:100%">Claim to my wallet</button><p class="hint" style="margin:10px 0 0">Your balance across all bounties on TapeEarn.</p></div></div>` : ""}

        <div class="panel">
          <div class="panel-h"><span class="label">Prizes</span><span class="label">${b.prizes.length} slot${b.prizes.length > 1 ? "s" : ""}</span></div>
          <div class="panel-b" style="padding-top:4px;padding-bottom:4px">
            <table class="prize-table">${b.prizes.map((p, i) => `<tr><td><span class="place">${PLACE(i)}</span>${Number(p * 10000n / (total || 1n)) / 100}%</td><td>${fmtAmt(p)}</td></tr>`).join("")}</table>
          </div>
        </div>

        <div class="panel dark">
          <div class="panel-h"><span class="label">Circuit ${CONFIG.circuitAddress} · live</span><span class="label">0x${b.inputs.toString(16).padStart(2, "0")} → 0x${b.outputs.toString(16).padStart(2, "0")}</span></div>
          <div class="panel-b">
            <div class="bits">${INPUT_NAMES.map((n, i) => `<div class="bit ${(b.inputs >> i) & 1 ? "on" : ""}"><div class="b">${(b.inputs >> i) & 1}</div><div class="n">${n.replace(/([A-Z])/g, " $1").toLowerCase()}</div></div>`).join("")}</div>
            <div class="outs">${OUTPUT_NAMES.map((n, i) => `<div class="bit ${(b.outputs >> i) & 1 ? "on" : ""}"><div class="b">${(b.outputs >> i) & 1}</div><div class="n">${n.toLowerCase().replace(/_/g, " ")}</div></div>`).join("")}</div>
            <div style="margin-top:16px"><b class="mono" style="font-size:13px">${esc(v.title)}</b><p style="margin:6px 0 0;font-size:13.5px;color:#bdbdb9">${esc(v.text)}</p></div>
            ${b.outcome === 0 && b.outputs ? `<button class="btn ghost" id="settle" style="width:100%;margin-top:14px">Settle bounty</button>` : ""}
          </div>
        </div>

        <div class="panel">
          <div class="panel-h"><span class="label">Locked rules</span><span class="label">immutable</span></div>
          <div class="panel-b">
            <dl class="kv" style="margin:0">
              <dt>Judges · quorum</dt><dd>${b.judges.length} · ${b.quorum} must vote</dd>
              <dt>Votes cast</dt><dd>${b.votesCast}</dd>
              <dt>Entries close</dt><dd>${fmtDate(b.submissionDeadline)}</dd>
              <dt>Judging ends</dt><dd>${fmtDate(b.judgingDeadline)}</dd>
              <dt>If judges never vote</dt><dd>${b.fallbackIsShare ? "share among voted" : "refund sponsor"}</dd>
              <dt>Unfilled slots</dt><dd>${b.unfilledToWinners ? "split among winners" : "refund sponsor"}</dd>
              <dt>Tie-break</dt><dd>earliest entry</dd>
              <dt>Platform fee</dt><dd>${CONFIG.feeBps / 100}% of payouts</dd>
            </dl>
          </div>
        </div>

        <div class="panel">
          <div class="panel-h"><span class="label">Judges</span><span class="label">${b.judges.length}</span></div>
          <div class="panel-b" style="display:grid;gap:10px">
            ${b.judges.map((j) => { const p = pf[j.toLowerCase()]; return `<a href="#/u/${j}" style="display:flex;align-items:center;gap:10px;font-size:14px">${avatar(j, p)}<span style="min-width:0"><span>${displayName(j, p)}</span>${p?.name ? `<span class="mono faint" style="display:block;font-size:11px">${short(j)}</span>` : ""}</span></a>`; }).join("")}
          </div>
        </div>

        <a class="mono muted" style="font-size:12px" href="${addrUrl(CONFIG.escrow)}" target="_blank" rel="noopener">Escrow ${short(CONFIG.escrow)} on OKLink ↗</a>
      </aside>
    </div>`;

    $$(".side .av").forEach((a) => { a.style.width = "28px"; a.style.height = "28px"; });
    drawAction();
    bind();
  };

  // ------------------------------------------------------------ action area

  const drawAction = () => {
    const act = $("#act");
    if (!act) return;
    const slots = b.prizes.length;

    if (b.phase === "open") {
      if (!session.address) {
        act.innerHTML = `<div class="panel ticks"><div class="panel-b" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap"><div><b>Submissions are open</b><div class="muted" style="font-size:13.5px">Sign in with your wallet to enter. Closes ${rel(b.submissionDeadline)}.</div></div><button class="btn" id="signin2">Sign in to submit</button></div></div>`;
        return;
      }
      if (me.sponsor || me.judge) { act.innerHTML = `<div class="panel"><div class="panel-b muted" style="font-size:14px">You are ${me.sponsor ? "the sponsor" : "a judge"} on this bounty, so you cannot submit an entry.</div></div>`; return; }
      if (me.submitted) { act.innerHTML = `<div class="panel ticks"><div class="panel-b"><b>Your entry is in.</b><div class="muted" style="font-size:13.5px">It is timestamped on chain. Judging starts ${rel(b.submissionDeadline)}.</div></div></div>`; return; }
      act.innerHTML = `
        <div class="fs ticks">
          <div class="fs-h"><div class="n">↳</div><div class="t"><b>Submit your entry</b><small>One entry per wallet. It cannot be edited after you submit, so check the link first.</small></div></div>
          <div class="fs-b">
            <label class="field"><span>Link to your work <em>required</em></span><input class="input mono" id="e-url" placeholder="https://"></label>
            <label class="field"><span>Note to judges <em id="e-ct">0 / 800</em></span><textarea class="textarea" id="e-note" maxlength="800" placeholder="What you made, and anything judges should know."></textarea></label>
            <div id="e-err"></div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="hint">The link and note are stored on chain with a content hash.</span><button class="btn" id="e-go">Submit entry</button></div>
          </div>
        </div>`;
      return;
    }

    if (b.phase === "judging" && me.judge && !me.voted) {
      const pick = ranking.map((eid) => b.entries[eid]);
      const pool = b.entries.filter((e) => !ranking.includes(e.id));
      act.innerHTML = `
        <div class="fs ticks">
          <div class="fs-h"><div class="n">◆</div><div class="t"><b>Cast your ranking</b><small>Rank up to ${slots} entr${slots > 1 ? "ies" : "y"}. 1st gets ${slots} points, then one fewer per place. You can vote once.</small></div></div>
          <div class="fs-b">
            <div class="rank-list">${pick.length ? pick.map((e, i) => { const p = pf[e.submitter.toLowerCase()]; return `<div class="rank-item"><span class="r">${PLACE(i)}</span><span>#${e.id} · ${displayName(e.submitter, p)} <span class="faint mono" style="font-size:11px">+${slots - i} pts</span></span><span class="ctl"><button class="icon-btn" data-up="${i}" ${i === 0 ? "disabled" : ""}>↑</button><button class="icon-btn" data-down="${i}" ${i === pick.length - 1 ? "disabled" : ""}>↓</button><button class="icon-btn" data-rm="${i}">×</button></span></div>`; }).join("") : `<div class="rank-item"><span></span><span class="muted">Add entries from the list below, best first.</span><span></span></div>`}</div>
            ${pool.length ? `<div class="label">Entries</div><div style="display:grid;gap:6px">${pool.map((e) => { const p = pf[e.submitter.toLowerCase()]; const u = safeUrl(e.content.url); return `<div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;border:1px solid var(--line);padding:8px 10px;font-size:13.5px"><span style="min-width:0">#${e.id} · ${displayName(e.submitter, p)} ${u ? `· <a class="link" href="${esc(u)}" target="_blank" rel="noopener">open</a>` : ""}</span><button class="btn ghost sm" data-add="${e.id}" ${ranking.length >= slots ? "disabled" : ""}>Add</button></div>`; }).join("")}</div>` : ""}
            <div id="v-err"></div>
            <div style="display:flex;justify-content:flex-end"><button class="btn" id="v-go" ${ranking.length ? "" : "disabled"}>Submit ranking</button></div>
          </div>
        </div>`;
      return;
    }

    if (b.phase === "judging" && me.judge && me.voted) { act.innerHTML = `<div class="panel ticks"><div class="panel-b"><b>Your ranking is recorded.</b><div class="muted" style="font-size:13.5px">${b.votesCast} of ${b.judges.length} judges have voted.</div></div></div>`; return; }
    act.innerHTML = "";
  };

  const bind = () => {
    $("#signin2")?.addEventListener("click", () => walletPicker());

    const note = $("#e-note");
    note?.addEventListener("input", () => { $("#e-ct").textContent = `${note.value.length} / 800`; });
    $("#e-go")?.addEventListener("click", async (ev) => {
      const url = safeUrl($("#e-url").value);
      if (!url) { $("#e-err").innerHTML = `<div class="err">Add a valid link starting with https://</div>`; return; }
      const content = JSON.stringify({ v: 1, url, note: note.value.trim() });
      ev.target.disabled = true;
      try {
        const c = await escrowW();
        await sendTx("Submit entry", () => c.submit(id, hashText(content), content), notifier("sub"));
        await load(true); bust("all"); draw();
      } catch (e) { ev.target.disabled = false; toastError("Submit entry", e, "sub"); }
    });

    $$("[data-add]").forEach((x) => x.addEventListener("click", () => { ranking.push(Number(x.dataset.add)); drawAction(); bind(); }));
    $$("[data-rm]").forEach((x) => x.addEventListener("click", () => { ranking.splice(Number(x.dataset.rm), 1); drawAction(); bind(); }));
    $$("[data-up]").forEach((x) => x.addEventListener("click", () => { const i = Number(x.dataset.up); [ranking[i - 1], ranking[i]] = [ranking[i], ranking[i - 1]]; drawAction(); bind(); }));
    $$("[data-down]").forEach((x) => x.addEventListener("click", () => { const i = Number(x.dataset.down); [ranking[i + 1], ranking[i]] = [ranking[i], ranking[i + 1]]; drawAction(); bind(); }));
    $("#v-go")?.addEventListener("click", async (ev) => {
      ev.target.disabled = true;
      try {
        const c = await escrowW();
        await sendTx("Submit ranking", () => c.vote(id, ranking), notifier("vote"));
        ranking = [];
        await load(true); draw();
      } catch (e) { ev.target.disabled = false; toastError("Submit ranking", e, "vote"); }
    });

    $("#settle")?.addEventListener("click", async (ev) => {
      if (!session.address) { await walletPicker(); if (!session.address) return; }
      ev.target.disabled = true;
      try {
        const c = await escrowW();
        await sendTx("Settle bounty", () => c.settle(id), notifier("settle"));
        await load(true); bust("all"); draw();
      } catch (e) { ev.target.disabled = false; toastError("Settle bounty", e, "settle"); }
    });

    $("#claim")?.addEventListener("click", async (ev) => {
      ev.target.disabled = true;
      try {
        const c = await escrowW();
        await sendTx("Claim", () => c.claim(), notifier("claim"));
        await load(true); draw();
      } catch (e) { ev.target.disabled = false; toastError("Claim", e, "claim"); }
    });
  };

  draw();

  const onS = async () => { try { await load(); draw(); } catch {} };
  window.addEventListener("te:session", onS);

  // Keep the page live: re-read at each deadline, and poll for new entries and votes.
  const busy = () => document.activeElement?.matches?.("input, textarea") || ranking.length > 0;
  const refresh = async () => {
    if (busy()) return;
    try {
      const before = JSON.stringify([b.phase, b.entries.length, b.votesCast, b.outcome, b.outputs]);
      await load(true);
      if (JSON.stringify([b.phase, b.entries.length, b.votesCast, b.outcome, b.outputs]) !== before) draw();
    } catch {}
  };
  const timers = [];
  const now = Date.now() / 1000;
  [b.submissionDeadline, b.judgingDeadline].forEach((t) => {
    const ms = (t - now + 2) * 1000;
    if (ms > 0 && ms < 2 ** 31 - 1) timers.push(setTimeout(refresh, ms));
  });
  const poll = setInterval(refresh, 20000);
  return () => { window.removeEventListener("te:session", onS); timers.forEach(clearTimeout); clearInterval(poll); };
}
