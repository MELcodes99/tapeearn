import { CONFIG, session, tokenR, escrowW, tokenW, sendTx, fmtAmt, toUnits, checksum, iface, bust } from "../chain.js";
import { esc, $, $$, walletPicker, notifier, toastError, safeUrl, fmtDate, enhancePickers } from "../ui.js";

const TEMPLATES = {
  wta: { name: "Winner takes all", note: "One slot, 100%", pcts: [100] },
  top3: { name: "Top 3", note: "50 / 30 / 20", pcts: [50, 30, 20] },
  top10: { name: "Top 10", note: "25 down to 4", pcts: [25, 18, 13, 10, 8, 7, 6, 5, 4, 4] },
  equal: { name: "Equal split", note: "Pick 1 to 10 slots", pcts: null },
  custom: { name: "Custom", note: "Your own percentages", pcts: null },
};
const PLACE = (i) => ["1st", "2nd", "3rd"][i] || `${i + 1}th`;
const pad = (n) => String(n).padStart(2, "0");
const toLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function renderCreate(view) {
  const now = new Date();
  const sub = new Date(now.getTime() + 7 * 864e5); sub.setMinutes(0, 0, 0);
  const jud = new Date(sub.getTime() + 3 * 864e5);
  const s = {
    title: "", summary: "", details: "", category: "Content", links: "", contact: "",
    total: "", tpl: "top3", equalN: 3, custom: [60, 40],
    judges: "", quorum: 1,
    sub: toLocal(sub), jud: toLocal(jud),
    fallbackIsShare: false, unfilledToWinners: false,
    busy: false, step: 0,
  };

  const pcts = () => {
    if (s.tpl === "equal") {
      const n = Math.max(1, Math.min(10, Number(s.equalN) || 1));
      const base = Math.floor(10000 / n);
      return Array.from({ length: n }, (_, i) => (i === 0 ? base + (10000 - base * n) : base) / 100);
    }
    if (s.tpl === "custom") return s.custom.map((x) => Number(x) || 0);
    return TEMPLATES[s.tpl].pcts;
  };

  const judgeList = () => s.judges.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

  const compute = () => {
    const P = pcts();
    let total = 0n; let totalErr = null;
    try { total = toUnits(s.total); } catch { totalErr = "Enter a valid amount."; }
    const bps = P.map((p) => Math.round(p * 100));
    const sumBps = bps.reduce((a, x) => a + x, 0);
    const amounts = bps.map((x) => (total * BigInt(x)) / 10000n);
    if (sumBps === 10000 && amounts.length) {
      const dust = total - amounts.reduce((a, x) => a + x, 0n);
      amounts[0] += dust;
    }
    const raw = judgeList();
    const judges = raw.map(checksum);
    const subTs = Math.floor(new Date(s.sub).getTime() / 1000);
    const judTs = Math.floor(new Date(s.jud).getTime() / 1000);
    const errs = [];
    if (!s.title.trim()) errs.push("Add a title.");
    if (totalErr) errs.push(totalErr);
    else if (total <= 0n) errs.push("Set a prize pool above zero.");
    if (P.length < 1 || P.length > 10) errs.push("Use between 1 and 10 prize slots.");
    if (sumBps !== 10000) errs.push(`Percentages add up to ${sumBps / 100}%, not 100%.`);
    if (amounts.some((a) => a <= 0n) && total > 0n) errs.push("Every slot needs an amount above zero.");
    if (!raw.length) errs.push("Name at least one judge wallet.");
    if (judges.some((x) => !x)) errs.push("One of the judge addresses is not valid.");
    if (new Set(judges.filter(Boolean).map((x) => x.toLowerCase())).size !== judges.filter(Boolean).length) errs.push("A judge is listed twice.");
    if (s.quorum < 1 || s.quorum > raw.length) errs.push("Quorum must be between 1 and the number of judges.");
    if (!(subTs > Date.now() / 1000 + 300)) errs.push("Set the submission deadline at least 5 minutes from now.");
    if (!(judTs > subTs)) errs.push("Judging must end after submissions close.");
    const meta = JSON.stringify({ v: 1, title: s.title.trim(), summary: s.summary.trim(), details: s.details.trim(), category: s.category, links: s.links.split(/\s+/).map(safeUrl).filter(Boolean), contact: s.contact.trim() });
    if (meta.length > 6000) errs.push("The brief is too long. Keep it under about 5,500 characters.");
    return { P, total, amounts, judges, subTs, judTs, errs, meta };
  };

  view.innerHTML = `
    <section class="ph">
      <div class="wrap">
        <div>
          <div class="crumbs"><a href="#/">TapeEarn</a> / Launch</div>
          <h1 class="h-l">Launch a bounty</h1>
          <p class="muted" style="margin:8px 0 0;max-width:62ch">Design the terms, then fund them. Everything on this page becomes permanent once the escrow transaction confirms. Read it twice.</p>
        </div>
      </div>
    </section>
    <div class="wrap layout side-340">
      <div class="form">
        <div class="fs">
          <div class="fs-h"><div class="n">01</div><div class="t"><b>The brief</b><small>What you want made, and how judges will look at it.</small></div></div>
          <div class="fs-b">
            <label class="field"><span>Title <em data-c="title">0 / 90</em></span><input class="input" data-k="title" maxlength="90" placeholder="Explainer video for our staking launch"></label>
            <label class="field"><span>One-line summary <em data-c="summary">0 / 160</em></span><input class="input" data-k="summary" maxlength="160" placeholder="60 to 90 seconds, posted on X, covering how staking works"></label>
            <div class="row2">
              <div class="field"><span>Category</span><select class="select" data-k="category">${["Content", "Development", "Design", "Research", "Community", "Other"].map((c) => `<option>${c}</option>`).join("")}</select></div>
              <label class="field"><span>Contact for questions <em>optional</em></span><input class="input" data-k="contact" placeholder="@handle or Discord"></label>
            </div>
            <label class="field"><span>Full brief and judging criteria</span><textarea class="textarea" data-k="details" style="min-height:180px" placeholder="Deliverables, format, what judges will reward, anything that disqualifies an entry."></textarea></label>
            <label class="field"><span>Reference links <em>one per line</em></span><textarea class="textarea mono" data-k="links" style="min-height:70px" placeholder="https://"></textarea></label>
          </div>
        </div>

        <div class="fs">
          <div class="fs-h"><div class="n">02</div><div class="t"><b>Prize pool and split</b><small>Paid in ${CONFIG.tokenSymbol} on X Layer. Up to 10 slots.</small></div></div>
          <div class="fs-b">
            <div class="row2">
              <label class="field"><span>Total prize pool <em>${CONFIG.tokenSymbol}</em></span><input class="input mono" data-k="total" inputmode="decimal" placeholder="500.00"></label>
              <div class="field"><span>Your balance</span><div class="input mono" id="bal" style="background:var(--soft)">Sign in to see</div></div>
            </div>
            <div class="choices cols" id="tpls">${Object.entries(TEMPLATES).map(([k, t]) => `<label class="choice"><input type="radio" name="tpl" value="${k}" ${k === s.tpl ? "checked" : ""}><span><b>${t.name}</b><small>${t.note}</small></span></label>`).join("")}</div>
            <div id="tpl-extra"></div>
            <div class="slot-grid" id="slots"></div>
          </div>
        </div>

        <div class="fs">
          <div class="fs-h"><div class="n">03</div><div class="t"><b>Judges and quorum</b><small>Judges rank entries from their own wallets. They cannot submit.</small></div></div>
          <div class="fs-b">
            <label class="field"><span>Judge wallets <em>one per line, up to 15</em></span><textarea class="textarea mono" data-k="judges" style="min-height:100px" placeholder="0x..."></textarea></label>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" id="add-me" type="button">Add my wallet as a judge</button></div>
            <div class="field" style="max-width:260px"><span>Quorum <em>judges who must vote</em></span><select class="select" data-k="quorum" id="quorum"></select></div>
            <p class="hint" style="margin:0">Payout unlocks when every judge has voted, or when judging ends with at least the quorum. If fewer than the quorum vote, the fallback below applies.</p>
          </div>
        </div>

        <div class="fs">
          <div class="fs-h"><div class="n">04</div><div class="t"><b>Deadlines</b><small>Shown in your local time. Stored on chain as Unix time.</small></div></div>
          <div class="fs-b">
            <div class="row2">
              <div class="field"><span>Submissions close</span><input class="input mono" type="datetime-local" data-k="sub" value="${s.sub}"></div>
              <div class="field"><span>Judging ends</span><input class="input mono" type="datetime-local" data-k="jud" value="${s.jud}"></div>
            </div>
          </div>
        </div>

        <div class="fs">
          <div class="fs-h"><div class="n">05</div><div class="t"><b>Edge cases</b><small>Decide now what happens when things do not go to plan.</small></div></div>
          <div class="fs-b">
            <div class="field"><span>If judging ends without quorum</span>
              <div class="choices">
                <label class="choice"><input type="radio" name="fb" value="0" checked><span><b>Refund me</b><small>The full escrow returns to the sponsor wallet. No fee.</small></span></label>
                <label class="choice"><input type="radio" name="fb" value="1"><span><b>Share among voted entries</b><small>Split by points among entries that got any votes. If none did, it refunds.</small></span></label>
              </div>
            </div>
            <div class="field"><span>If there are fewer winners than slots</span>
              <div class="choices">
                <label class="choice"><input type="radio" name="uf" value="0" checked><span><b>Refund unused slots</b><small>Prizes for empty slots return to the sponsor.</small></span></label>
                <label class="choice"><input type="radio" name="uf" value="1"><span><b>Split among winners</b><small>Unused prizes are divided equally among actual winners.</small></span></label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <aside class="summary">
        <div class="panel ticks">
          <div class="panel-h"><span class="label">Review</span><span class="label">locks at funding</span></div>
          <div class="panel-b" id="sum"></div>
        </div>
      </aside>
    </div>`;

  // ------------------------------------------------------------ rendering bits

  const drawSlots = () => {
    const extra = $("#tpl-extra");
    if (s.tpl === "equal") {
      extra.innerHTML = `<div class="field" style="max-width:200px"><span>Number of slots</span><select class="select" id="eqn">${Array.from({ length: 10 }, (_, i) => `<option ${i + 1 === Number(s.equalN) ? "selected" : ""}>${i + 1}</option>`).join("")}</select></div>`;
      $("#eqn").addEventListener("change", (e) => { s.equalN = Number(e.target.value); drawSlots(); drawSummary(); });
      enhancePickers(extra);
    } else if (s.tpl === "custom") {
      extra.innerHTML = `<div style="display:flex;gap:8px"><button class="btn ghost sm" id="slot-add" type="button" ${s.custom.length >= 10 ? "disabled" : ""}>Add slot</button><button class="btn ghost sm" id="slot-rm" type="button" ${s.custom.length <= 1 ? "disabled" : ""}>Remove last</button></div>`;
      $("#slot-add").addEventListener("click", () => { s.custom.push(0); drawSlots(); drawSummary(); });
      $("#slot-rm").addEventListener("click", () => { s.custom.pop(); drawSlots(); drawSummary(); });
    } else extra.innerHTML = "";

    const { P, amounts } = compute();
    const max = Math.max(...P, 1);
    $("#slots").innerHTML = P.map((p, i) => `
      <div class="slot">
        <span class="p">${PLACE(i)}</span>
        <span class="track"><span class="fill" style="width:${(p / max) * 100}%"></span></span>
        ${s.tpl === "custom" ? `<input class="input" data-pct="${i}" value="${p}" inputmode="decimal" aria-label="Percent for ${PLACE(i)}">` : `<span class="amt">${p}%</span>`}
        <span class="amt">${fmtAmt(amounts[i] || 0n)}</span>
      </div>`).join("");
    $$("[data-pct]").forEach((inp) => inp.addEventListener("input", () => { s.custom[Number(inp.dataset.pct)] = inp.value; drawSummary(); updateAmounts(); }));
  };

  const updateAmounts = () => {
    const { amounts } = compute();
    $$("#slots .slot").forEach((row, i) => { const cells = row.querySelectorAll(".amt"); cells[cells.length - 1].textContent = fmtAmt(amounts[i] || 0n); });
  };

  const drawQuorum = () => {
    const n = Math.max(1, judgeList().length);
    if (s.quorum > n) s.quorum = n;
    $("#quorum").innerHTML = Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${i + 1 === s.quorum ? "selected" : ""}>${i + 1} of ${judgeList().length || 1}</option>`).join("");
  };

  const drawSummary = () => {
    const c = compute();
    const fee = (c.total * BigInt(CONFIG.feeBps)) / 10000n;
    const signed = !!session.address;
    const steps = [["Approve " + CONFIG.tokenSymbol, 1], ["Fund and lock bounty", 2]];
    $("#sum").innerHTML = `
      <div class="line"><span>Prize pool</span><span>${fmtAmt(c.total)} ${CONFIG.tokenSymbol}</span></div>
      <div class="line"><span>Paid slots</span><span>${c.P.length}</span></div>
      <div class="line"><span>Judges · quorum</span><span>${judgeList().length} · ${s.quorum}</span></div>
      <div class="line"><span>Entries close</span><span>${isNaN(c.subTs) ? "-" : fmtDate(c.subTs)}</span></div>
      <div class="line"><span>Judging ends</span><span>${isNaN(c.judTs) ? "-" : fmtDate(c.judTs)}</span></div>
      <div class="line"><span>No quorum</span><span>${s.fallbackIsShare ? "share" : "refund"}</span></div>
      <div class="line"><span>Unfilled slots</span><span>${s.unfilledToWinners ? "to winners" : "refund"}</span></div>
      <div class="line"><span>Max platform fee</span><span>${fmtAmt(fee)}</span></div>
      ${c.errs.length ? `<div style="display:grid;gap:6px;margin-top:14px">${c.errs.slice(0, 4).map((e) => `<div class="err">${esc(e)}</div>`).join("")}</div>` : `<p class="hint" style="margin:14px 0 0">All checks pass. The circuit's splitValid input will read 1.</p>`}
      <div class="txsteps">${steps.map(([t, n]) => `<div class="txstep ${s.step >= n ? "done" : s.step === n - 1 && s.busy ? "active" : ""}"><span class="box">${s.step >= n ? "✓" : n}</span><span>${t}</span></div>`).join("")}</div>
      <button class="btn lg" id="go" style="width:100%;margin-top:16px" ${s.busy || (signed && c.errs.length) ? "disabled" : ""}>${signed ? (s.busy ? '<span class="spin"></span> Working' : "Fund and lock") : "Sign in to fund"}</button>
      <p class="hint" style="margin:10px 0 0">Funding moves the full pool into escrow ${CONFIG.escrow.slice(0, 8)}… in one transaction.</p>`;
    $("#go").addEventListener("click", submit);
  };

  const drawBalance = async () => {
    const el = $("#bal");
    if (!el) return;
    if (!session.address) { el.textContent = "Sign in to see"; return; }
    try { el.textContent = `${fmtAmt(await tokenR.balanceOf(session.address))} ${CONFIG.tokenSymbol}`; } catch { el.textContent = "Unavailable"; }
  };

  // ------------------------------------------------------------ submit

  async function submit() {
    if (!session.address) { await walletPicker(); return; }
    const c = compute();
    if (c.errs.length) return;
    s.busy = true; drawSummary();
    try {
      const bal = await tokenR.balanceOf(session.address);
      if (bal < c.total) throw new Error(`Your wallet holds ${fmtAmt(bal)} ${CONFIG.tokenSymbol}. You need ${fmtAmt(c.total)}.`);
      const allowance = await tokenR.allowance(session.address, CONFIG.escrow);
      if (allowance < c.total) {
        const t = await tokenW();
        await sendTx(`Approve ${CONFIG.tokenSymbol}`, () => t.approve(CONFIG.escrow, c.total), notifier("approve"));
      }
      s.step = 1; drawSummary();
      const e = await escrowW();
      const rc = await sendTx("Fund bounty", () => e.createBounty({
        prizes: c.amounts, judges: c.judges, quorum: s.quorum,
        submissionDeadline: c.subTs, judgingDeadline: c.judTs,
        fallbackIsShare: s.fallbackIsShare, unfilledToWinners: s.unfilledToWinners, metadataURI: c.meta,
      }), notifier("fund"));
      s.step = 2; s.busy = false;
      let id = null;
      for (const log of rc.logs) { try { const p = iface.parseLog(log); if (p?.name === "BountyCreated") id = Number(p.args.id); } catch {} }
      bust("all"); bust("stats");
      location.hash = id != null ? `#/bounty/${id}` : "#/bounties";
    } catch (err) {
      s.busy = false; drawSummary();
      toastError("Fund bounty", err, "fund");
    }
  }

  // ------------------------------------------------------------ bindings

  $$("[data-k]").forEach((el) => {
    const k = el.dataset.k;
    if (k !== "sub" && k !== "jud") el.value = s[k];
    const onEdit = () => {
      s[k] = k === "quorum" ? Number(el.value) : el.value;
      const ct = document.querySelector(`[data-c="${k}"]`);
      if (ct) ct.textContent = `${el.value.length} / ${el.maxLength}`;
      if (k === "total") updateAmounts();
      if (k === "judges") drawQuorum();
      drawSummary();
    };
    // some mobile browsers only fire "change" for selects and date pickers
    el.addEventListener("input", onEdit);
    el.addEventListener("change", onEdit);
  });
  $("#tpls").addEventListener("change", (e) => { if (e.target.name === "tpl") { s.tpl = e.target.value; drawSlots(); drawSummary(); } });
  $$('input[name="fb"]').forEach((r) => r.addEventListener("change", () => { s.fallbackIsShare = r.value === "1"; drawSummary(); }));
  $$('input[name="uf"]').forEach((r) => r.addEventListener("change", () => { s.unfilledToWinners = r.value === "1"; drawSummary(); }));
  $("#add-me").addEventListener("click", async () => {
    if (!session.address) { await walletPicker(); if (!session.address) return; }
    if (!judgeList().some((j) => j.toLowerCase() === session.address.toLowerCase())) {
      s.judges = [...judgeList(), session.address].join("\n");
      $('[data-k="judges"]').value = s.judges;
      drawQuorum(); drawSummary();
    }
  });

  drawSlots(); drawQuorum(); drawSummary(); drawBalance();
  enhancePickers(view);
  const onS = () => { drawSummary(); drawBalance(); };
  window.addEventListener("te:session", onS);
  return () => window.removeEventListener("te:session", onS);
}
