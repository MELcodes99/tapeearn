import { CONFIG, loadAllBounties, loadProfiles, fmtAmt, withRetry } from "../chain.js";
import { esc, $, $$, rel, emptyBlock, displayName, avatar } from "../ui.js";

const PHASE_LABEL = { open: "Open", judging: "Judging", expired: "Awaiting settlement", settled: "Settled" };
const FILTERS = [["all", "All"], ["open", "Open"], ["judging", "Judging"], ["expired", "To settle"], ["settled", "Settled"]];

export async function renderBounties(view) {
  let filter = "all";
  view.innerHTML = `
    <section class="ph grid-bg">
      <div class="wrap">
        <div>
          <div class="crumbs"><a href="#/">TapeEarn</a> / Bounties</div>
          <h1 class="h-l">Bounties</h1>
          <p class="muted" style="margin:8px 0 0;max-width:60ch">Every listing below is read straight from the escrow contract on X Layer. Prizes are already locked. Open one to read its rules before you start.</p>
        </div>
        <a class="btn arrow" href="#/create">Launch a bounty</a>
      </div>
    </section>
    <section class="wrap" style="padding-top:28px;padding-bottom:90px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:20px">
        <div class="tabs" id="tabs">${FILTERS.map(([k, t]) => `<button data-f="${k}" class="${k === filter ? "on" : ""}">${t}<span class="ct" data-ct="${k}"></span></button>`).join("")}</div>
        <span class="label" id="src">Reading escrow…</span>
      </div>
      <div id="list"><div class="blist">${Array.from({ length: 3 }, () => `<div class="brow"><span class="skel">#00</span><div><div class="t skel">Loading bounty title</div><div class="s skel">loading</div></div><span class="skel">000.00</span><span class="skel">00</span><span class="skel">open</span></div>`).join("")}</div></div>
    </section>`;

  let all = [];
  let profiles = {};
  try {
    all = await withRetry(() => loadAllBounties(true));
    profiles = await loadProfiles(all.map((b) => b.sponsor));
    $("#src").textContent = `${all.length} on chain · escrow ${CONFIG.escrow.slice(0, 8)}…`;
  } catch (e) {
    $("#list").innerHTML = `<div class="err">Could not reach X Layer right now. The public RPC may be busy. <button class="btn ghost sm" id="retry" type="button" style="margin-left:8px">Try again</button></div>`;
    $("#retry")?.addEventListener("click", () => renderBounties(view));
    $("#src").textContent = "Offline";
    return;
  }

  const counts = { all: all.length };
  all.forEach((b) => { counts[b.phase] = (counts[b.phase] || 0) + 1; });
  $$("[data-ct]").forEach((el) => { el.textContent = counts[el.dataset.ct] || 0; });

  const draw = () => {
    const rows = all.filter((b) => filter === "all" || b.phase === filter);
    if (!all.length) {
      $("#list").innerHTML = emptyBlock("No bounties yet", "The escrow is live and empty. The first sponsor to fund a bounty will appear here, with every rule visible before anyone submits.", `<a class="btn arrow" href="#/create">Launch the first bounty</a>`);
      return;
    }
    if (!rows.length) {
      $("#list").innerHTML = emptyBlock("Nothing in this view", "No bounties match this filter right now.", "");
      return;
    }
    $("#list").innerHTML = `<div class="blist">${rows.map((b) => {
      const pf = profiles[b.sponsor.toLowerCase()];
      const when = b.phase === "open" ? `Closes ${rel(b.submissionDeadline)}` : b.phase === "judging" ? `Judging ends ${rel(b.judgingDeadline)}` : b.phase === "expired" ? `Ended ${rel(b.judgingDeadline)}` : "Settled";
      return `
      <a class="brow" href="#/bounty/${b.id}">
        <span class="id">#${String(b.id).padStart(3, "0")}</span>
        <div style="min-width:0">
          <div class="t">${esc(b.meta.title || "Untitled bounty")}</div>
          <div class="s">${esc(b.meta.summary || "")}</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12.5px" class="muted">${avatar(b.sponsor, pf, "")}<span>${displayName(b.sponsor, pf)}</span><span>·</span><span class="mono">${when}</span></div>
        </div>
        <div><div class="k">Prize pool</div><div class="v">${fmtAmt(b.amount)} ${CONFIG.tokenSymbol}</div></div>
        <div class="hide-md"><div class="k">Slots · entries</div><div class="v">${b.slots} · ${b.entryCount}</div></div>
        <div style="text-align:right"><span class="badge ${b.phase === "open" ? "solid" : b.phase === "settled" ? "dim" : ""}">${PHASE_LABEL[b.phase]}</span></div>
      </a>`;
    }).join("")}</div>`;
    $$(".brow .av").forEach((a) => { a.style.width = "20px"; a.style.height = "20px"; });
  };

  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    $$("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
    draw();
  });
  draw();
}
