import { CONFIG, session, loadProfile, loadAllBounties, loadBounty, escrowR, escrowW, profilesW, sendTx, refreshProfile, bust, fmtAmt, checksum, addrUrl, short } from "../chain.js";
import { esc, $, avatar, roleNames, safeUrl, imgSrc, compressAvatar, fmtDate, walletPicker, notifier, toastError, emptyBlock, toast } from "../ui.js";

const ROLES = [
  [1, "Sponsor", "Fund bounties, name judges, and design the payout."],
  [2, "Earner", "Enter bounties and get paid when you win."],
  [3, "Both", "Run bounties and enter other people's."],
];

export async function renderProfile(view, param) {
  const own = !param;
  const onS = () => renderProfile(view, param);
  const done = () => window.removeEventListener("te:session", onS);
  window.addEventListener("te:session", onS, { once: true });

  if (own && !session.address) {
    view.innerHTML = `<div class="onboard wrap">${emptyBlock("Sign in to see your profile", "Your wallet is your account. Connect it to create a public profile as a sponsor, an earner, or both.", `<button class="btn" id="si">Sign in with wallet</button>`)}</div>`;
    $("#si").addEventListener("click", () => walletPicker());
    return done;
  }

  const address = own ? session.address : checksum(param);
  if (!address) { view.innerHTML = `<div class="wrap" style="padding-top:80px;padding-bottom:80px"><h1 class="h-l">Not a valid address</h1></div>`; return done; }
  const isMe = session.address && session.address.toLowerCase() === address.toLowerCase();

  view.innerHTML = `<div class="wrap" style="padding-top:70px;padding-bottom:70px"><span class="label"><span class="spin"></span> Loading profile</span></div>`;
  let profile = null;
  try { profile = await loadProfile(address); } catch {}

  if (isMe && !profile && CONFIG.profiles) { drawEditor(view, null, true); return done; }

  // activity
  let all = [];
  try { all = await loadAllBounties(); } catch {}
  const me = address.toLowerCase();
  const sponsored = all.filter((b) => b.sponsor.toLowerCase() === me);
  const entered = all.filter((b) => b.entrants.some((x) => x.toLowerCase() === me));
  const funded = sponsored.reduce((a, b) => a + b.amount, 0n);
  let wins = 0;
  await Promise.all(entered.filter((b) => b.outcome === 1).map(async (b) => {
    try { const d = await loadBounty(b.id); d.winners.forEach((w) => { if (d.entries[w]?.submitter.toLowerCase() === me) wins++; }); } catch {}
  }));
  let claim = 0n;
  try { claim = await escrowR.claimable(address); } catch {}

  const links = (profile?.links || "").split(/\s+/).map(safeUrl).filter(Boolean);
  const roles = profile ? roleNames(profile.role) : [];
  const row = (b) => `<a class="brow" href="#/bounty/${b.id}" style="grid-template-columns:64px 1fr 150px 120px"><span class="id">#${String(b.id).padStart(3, "0")}</span><div style="min-width:0"><div class="t">${esc(b.meta.title || "Untitled bounty")}</div><div class="s">${esc(b.meta.summary || "")}</div></div><div><div class="k">Pool</div><div class="v">${fmtAmt(b.amount)}</div></div><div style="text-align:right"><span class="badge ${b.phase === "open" ? "solid" : "dim"}">${b.phase}</span></div></a>`;

  view.innerHTML = `
    <section class="ph">
      <div class="wrap" style="display:block">
        <div class="crumbs"><a href="#/">TapeEarn</a> / ${isMe ? "Your profile" : "Profile"}</div>
        <div class="pf-head">
          ${avatar(address, profile)}
          <div style="min-width:0">
            <h1 class="h-l">${profile?.name ? esc(profile.name) : `<span class="mono">${short(address)}</span>`}</h1>
            <div style="display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap">
              <div class="roles">${roles.map((r) => `<span class="badge">${r}</span>`).join("") || `<span class="badge dim">No profile</span>`}</div>
              <a class="mono muted" style="font-size:12px" href="${addrUrl(address)}" target="_blank" rel="noopener">${address} ↗</a>
            </div>
            ${profile?.createdAt ? `<div class="mono faint" style="font-size:11.5px;margin-top:8px">Joined ${fmtDate(profile.createdAt)}${profile.updatedAt !== profile.createdAt ? ` · updated ${fmtDate(profile.updatedAt)}` : ""}</div>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${isMe && CONFIG.profiles ? `<button class="btn ghost" id="edit">Edit profile</button>` : ""}<button class="btn ghost" id="copy">Copy link</button></div>
        </div>
      </div>
    </section>
    <div class="wrap" style="padding-top:8px;padding-bottom:90px">
      <div class="stats4">
        <div><div class="label">Bounties sponsored</div><div class="v">${sponsored.length}</div></div>
        <div><div class="label">Total funded</div><div class="v">${fmtAmt(funded, 0)}</div></div>
        <div><div class="label">Entries · wins</div><div class="v">${entered.length} · ${wins}</div></div>
        <div><div class="label">Claimable</div><div class="v">${fmtAmt(claim)}</div></div>
      </div>
      ${isMe && claim > 0n ? `<div class="panel ticks" style="margin-bottom:34px"><div class="panel-b" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap"><div><b>${fmtAmt(claim)} ${CONFIG.tokenSymbol} is waiting for you</b><div class="muted" style="font-size:13.5px">Credited by settled bounties. Claim it to this wallet.</div></div><button class="btn" id="claimP">Claim to my wallet</button></div></div>` : ""}
      <div style="display:grid;grid-template-columns:1fr 320px;gap:36px" class="pf-grid">
        <div style="display:grid;gap:40px;min-width:0">
          <div>
            <div class="label" style="border-bottom:1px solid var(--ink);padding-bottom:10px">Sponsored</div>
            ${sponsored.length ? `<div>${sponsored.map(row).join("")}</div>` : `<p class="muted" style="padding:18px 0">No bounties sponsored yet.${isMe ? ` <a class="link" href="#/create">Launch one</a>.` : ""}</p>`}
          </div>
          <div>
            <div class="label" style="border-bottom:1px solid var(--ink);padding-bottom:10px">Entered</div>
            ${entered.length ? `<div>${entered.map(row).join("")}</div>` : `<p class="muted" style="padding:18px 0">No entries yet.${isMe ? ` <a class="link" href="#/bounties">Find a bounty</a>.` : ""}</p>`}
          </div>
        </div>
        <aside style="display:grid;gap:16px;align-content:start">
          <div class="panel"><div class="panel-h"><span class="label">About</span></div><div class="panel-b"><p style="margin:0;white-space:pre-wrap;font-size:14.5px">${profile?.bio ? esc(profile.bio) : `<span class="muted">${isMe ? "Add a short bio so sponsors and judges know who you are." : "No bio yet."}</span>`}</p></div></div>
          ${links.length ? `<div class="panel"><div class="panel-h"><span class="label">Links</span></div><div class="panel-b"><ul class="links-list">${links.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, ""))}</a></li>`).join("")}</ul></div></div>` : ""}
          <div class="panel"><div class="panel-h"><span class="label">Where this lives</span></div><div class="panel-b" style="font-size:13.5px" class="muted">This profile is stored in the TapeEarn profiles contract on X Layer. Only this wallet can change it.</div></div>
        </aside>
      </div>
    </div>`;

  $("#edit")?.addEventListener("click", () => drawEditor(view, profile, false));
  $("#claimP")?.addEventListener("click", async (ev) => {
    ev.target.disabled = true;
    try {
      const c = await escrowW();
      await sendTx("Claim", () => c.claim(), notifier("claim"));
      renderProfile(view, param);
    } catch (e) { ev.target.disabled = false; toastError("Claim", e, "claim"); }
  });
  $("#copy")?.addEventListener("click", () => {
    const url = `${location.origin}${location.pathname}#/u/${address}`;
    navigator.clipboard?.writeText(url).then(() => toast({ label: "Copied", text: url, light: true })).catch(() => {});
  });
  return done;
}

function drawEditor(view, profile, first) {
  const f = { name: profile?.name || "", bio: profile?.bio || "", avatar: profile?.avatar || "", links: profile?.links || "", role: profile?.role || 0 };
  view.innerHTML = `
    <div class="onboard wrap">
      <div class="crumbs"><a href="#/">TapeEarn</a> / ${first ? "Create profile" : "Edit profile"}</div>
      <h1 class="h-l">${first ? "Set up your profile" : "Edit your profile"}</h1>
      <p class="muted" style="margin:10px 0 30px;max-width:60ch">${first ? "Choose how you will use TapeEarn. You can change this later. Your profile is public and saved on X Layer, so it costs a small amount of OKB gas." : "Changes are saved on X Layer and cost a small amount of OKB gas."}</p>
      <div class="form">
        <div class="fs">
          <div class="fs-h"><div class="n">01</div><div class="t"><b>Role</b><small>Shown as a badge on your profile.</small></div></div>
          <div class="fs-b"><div class="choices">${ROLES.map(([v, t, d]) => `<label class="choice"><input type="radio" name="role" value="${v}" ${f.role === v ? "checked" : ""}><span><b>${t}</b><small>${d}</small></span></label>`).join("")}</div></div>
        </div>
        <div class="fs">
          <div class="fs-h"><div class="n">02</div><div class="t"><b>Public details</b><small>What sponsors, judges and other earners see.</small></div></div>
          <div class="fs-b">
            <div class="upload" id="drop">
              <div id="pv">${avatar(session.address, f)}</div>
              <div style="display:grid;gap:8px;min-width:0">
                <span class="label">Profile image <em class="faint" style="text-transform:none;letter-spacing:0;font-style:normal">optional</em></span>
                <p class="hint" style="margin:0">Drop an image here or upload one. It is cropped square, turned black and white and stored on X Layer with your profile, a few KB in size.</p>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <label class="btn ghost sm" style="cursor:pointer">Upload image<input type="file" id="f-file" accept="image/png,image/jpeg,image/webp" hidden></label>
                  <button class="btn ghost sm" id="f-clear" type="button" ${f.avatar ? "" : "disabled"}>Remove</button>
                  <span class="mono faint" id="f-size" style="font-size:11px;align-self:center">${f.avatar && f.avatar.startsWith("data:") ? `${(f.avatar.length / 1024).toFixed(1)} KB on chain` : ""}</span>
                </div>
              </div>
            </div>
            <label class="field"><span>Display name <em id="c-name">${f.name.length} / 48</em></span><input class="input" id="f-name" maxlength="48" value="${esc(f.name)}" placeholder="Your name or studio"></label>
            <label class="field"><span>Bio <em id="c-bio">${f.bio.length} / 600</em></span><textarea class="textarea" id="f-bio" maxlength="600" placeholder="What you build, write or design. What kind of bounties you run or enter.">${esc(f.bio)}</textarea></label>
            <label class="field"><span>Links <em>one per line, portfolio, X, GitHub</em></span><textarea class="textarea mono" id="f-links" style="min-height:80px" maxlength="600" placeholder="https://">${esc(f.links)}</textarea></label>
          </div>
        </div>
        <div id="f-err"></div>
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
          ${first ? `<a class="btn ghost" href="#/bounties">Skip for now</a>` : `<a class="btn ghost" href="#/profile" id="cancel">Cancel</a>`}
          <button class="btn lg" id="save">${first ? "Create profile" : "Save changes"}</button>
        </div>
      </div>
    </div>`;
  const paintPv = () => {
    $("#pv").innerHTML = avatar(session.address, { avatar: f.avatar });
    $("#pv .av").style.cssText = "width:96px;height:96px;border-radius:22px";
    $("#f-clear").disabled = !f.avatar;
    $("#f-size").textContent = f.avatar && f.avatar.startsWith("data:") ? `${(f.avatar.length / 1024).toFixed(1)} KB on chain` : "";
  };
  paintPv();
  const take = async (file) => {
    $("#f-size").textContent = "processing…";
    try { f.avatar = await compressAvatar(file); $("#f-err").innerHTML = ""; }
    catch (e) { $("#f-err").innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    paintPv();
  };
  $("#f-file").addEventListener("change", (e) => { const file = e.target.files?.[0]; if (file) take(file); e.target.value = ""; });
  $("#f-clear").addEventListener("click", () => { f.avatar = ""; paintPv(); });
  const drop = $("#drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { const file = e.dataTransfer?.files?.[0]; if (file) take(file); });
  $("#f-name").addEventListener("input", (e) => { $("#c-name").textContent = `${e.target.value.length} / 48`; });
  $("#f-bio").addEventListener("input", (e) => { $("#c-bio").textContent = `${e.target.value.length} / 600`; });
  $("#cancel")?.addEventListener("click", (e) => { e.preventDefault(); renderProfile(view, null); });
  $("#save").addEventListener("click", async (ev) => {
    const role = Number(document.querySelector('input[name="role"]:checked')?.value || 0);
    const name = $("#f-name").value.trim();
    const bio = $("#f-bio").value.trim();
    const av = f.avatar || "";
    const links = $("#f-links").value.split(/\s+/).map(safeUrl).filter(Boolean).join("\n");
    const errs = [];
    if (!role) errs.push("Pick a role.");
    if (!name) errs.push("Add a display name.");
    if (av && !imgSrc(av)) errs.push("That image could not be read. Upload it again.");
    if (av.length > 16000) errs.push("The image is too large. Upload a smaller one.");
    if (new TextEncoder().encode(name).length > 48) errs.push("The name is too long.");
    if (new TextEncoder().encode(bio).length > 600) errs.push("The bio is too long.");
    if (errs.length) { $("#f-err").innerHTML = errs.map((e) => `<div class="err">${esc(e)}</div>`).join(""); return; }
    $("#f-err").innerHTML = "";
    ev.target.disabled = true;
    try {
      const c = await profilesW();
      await sendTx(first ? "Create profile" : "Save profile", () => c.setProfile(name, bio, av, links, role), notifier("profile"));
      bust(`pf:${session.address.toLowerCase()}`);
      await refreshProfile();
      location.hash = "#/profile";
      renderProfile(view, null);
    } catch (e) { ev.target.disabled = false; toastError("Profile", e, "profile"); }
  });
}
