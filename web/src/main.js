import "./style.css";
import { CONFIG, ON_CHAIN_COPY, session, onSession, restore, disconnect, escrowR, reader, fmtAmt, short, addrUrl } from "./chain.js";
import { esc, $, brandMark, avatar, walletPicker, modal, enhance } from "./ui.js";
import { renderHome } from "./pages/home.js";
import { renderBounties } from "./pages/bounties.js";
import { renderBounty } from "./pages/bounty.js";
import { renderCreate } from "./pages/create.js";
import { renderProfile } from "./pages/profile.js";
import { renderCircuit } from "./pages/circuit.js";
import { renderDocs } from "./pages/docs.js";

const NAV = [
  ["#/bounties", "Bounties"],
  ["#/create", "Launch"],
  ["#/circuit", "Circuit"],
  ["#/docs", "Docs"],
];

const app = document.getElementById("app");
app.innerHTML = `
  <header class="top">
    <div class="wrap">
      <a href="#/" class="brand">${brandMark()}TapeEarn</a>
      <nav class="nav" id="nav">${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join("")}</nav>
      ${ON_CHAIN_COPY ? `<span class="netpill onchain" title="This page was read from X Layer and every byte checked by TapeKit">◆ Served from X Layer</span>` : ""}
      <span class="netpill" title="Latest X Layer block"><span class="pulse"></span>X Layer <b id="blk">connecting</b></span>
      <div id="acct"></div>
      <button class="btn ghost sm menu-btn" id="menu" aria-label="Menu">Menu</button>
    </div>
  </header>
  <main id="view"></main>
  <footer class="foot">
    <div class="wrap">
      <div class="cols">
        <div>
          <a href="#/" class="brand">${brandMark()}TapeEarn</a>
          <p style="font-size:13.5px;max-width:34ch;margin:16px 0 0;color:#a9a9a5">Bounties and campaigns whose payout rules are a public circuit on X Layer. Read the rules, then do the work.</p>
        </div>
        <div>
          <h4>Product</h4>
          <a href="#/bounties">Browse bounties</a>
          <a href="#/create">Launch a bounty</a>
          <a href="#/profile">Your profile</a>
          <a href="#/circuit">Circuit explorer</a>
        </div>
        <div>
          <h4>Read</h4>
          <a href="#/docs">Documentation</a>
          <a href="#/docs/settlement">How settlement works</a>
          <a href="#/docs/fees">Fees</a>
          <a href="#/docs/contracts">Contracts</a>
        </div>
        <div>
          <h4>On chain</h4>
          <a href="${addrUrl(CONFIG.escrow)}" target="_blank" rel="noopener">Escrow <span class="addr">${short(CONFIG.escrow)}</span></a>
          <a href="${addrUrl(CONFIG.processor)}" target="_blank" rel="noopener">Processor <span class="addr">${short(CONFIG.processor)}</span></a>
          <a href="#/circuit">Circuit ${CONFIG.circuitAddress}</a>
          <a href="${CONFIG.dewebUrl}" target="_blank" rel="noopener">On-chain copy <span class="addr">${CONFIG.dewebName}</span></a>
          ${CONFIG.profiles ? `<a href="${addrUrl(CONFIG.profiles)}" target="_blank" rel="noopener">Profiles <span class="addr">${short(CONFIG.profiles)}</span></a>` : ""}
        </div>
      </div>
      <div class="base">
        <span>Built on TapeOut · X Layer mainnet · chain ${CONFIG.chainId}</span>
        <span>${ON_CHAIN_COPY ? "You are viewing the copy stored on X Layer, verified byte for byte by TapeKit." : `Also served from X Layer: <a href="${CONFIG.dewebUrl}" style="display:inline;color:inherit;text-decoration:underline;text-underline-offset:3px">${CONFIG.dewebName}</a>`}</span>
      </div>
      <div class="wordmark" aria-hidden="true">TapeEarn</div>
    </div>
  </footer>`;

const bar = document.body.appendChild(Object.assign(document.createElement("div"), { className: "progress-top" }));
window.addEventListener("scroll", () => { const h = document.documentElement.scrollHeight - innerHeight; bar.style.width = h > 0 ? `${(scrollY / h) * 100}%` : "0"; }, { passive: true });

$("#menu").addEventListener("click", () => $("#nav").classList.toggle("open"));

// ------------------------------------------------------------ account button

async function renderAcct() {
  const el = $("#acct");
  if (!session.address) {
    el.innerHTML = `<button class="btn sm" id="signin">Sign in</button>`;
    $("#signin").addEventListener("click", async () => {
      const ok = await walletPicker();
      if (ok && !session.profile && CONFIG.profiles) location.hash = "#/profile";
    });
    return;
  }
  const name = session.profile?.name ? esc(session.profile.name) : short(session.address);
  el.innerHTML = `<button class="acct" id="acctbtn">${avatar(session.address, session.profile)}<span>${name}</span></button>`;
  $("#acctbtn").addEventListener("click", () => accountMenu());
}

async function accountMenu() {
  let claim = 0n;
  try { claim = await escrowR.claimable(session.address); } catch {}
  modal(`
    <div class="panel-h"><span class="label">Account</span><button class="icon-btn" data-close>×</button></div>
    <div class="panel-b">
      <div style="display:flex;gap:12px;align-items:center">${avatar(session.address, session.profile)}<div><b>${session.profile?.name ? esc(session.profile.name) : "No profile yet"}</b><div class="mono muted" style="font-size:12px">${session.address}</div></div></div>
      <div class="kv"><dt>Claimable</dt><dd>${fmtAmt(claim)} ${CONFIG.tokenSymbol}</dd></div>
      <a class="btn ghost" href="#/profile" data-close>${session.profile ? "View and edit profile" : "Create your profile"}</a>
      <a class="btn ghost" href="#/u/${session.address}" data-close>Public profile page</a>
      <button class="btn ghost" id="dc">Disconnect</button>
    </div>`, (root, close) => {
    root.querySelector("#dc").addEventListener("click", () => { disconnect(); close(); });
  });
}

onSession(() => { renderAcct(); window.dispatchEvent(new Event("te:session")); });

// ------------------------------------------------------------ router

let cleanup = null;
let routing = 0;

async function route() {
  const ticket = ++routing;
  const hash = location.hash || "#/";
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const view = $("#view");
  if (typeof cleanup === "function") { try { cleanup(); } catch {} }
  cleanup = null;
  $("#nav").classList.remove("open");
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", hash.startsWith(a.getAttribute("href"))));

  const [p0, p1] = parts;
  let r;
  try {
    if (!p0) r = renderHome(view);
    else if (p0 === "bounties") r = renderBounties(view);
    else if (p0 === "bounty" && p1 != null) r = renderBounty(view, Number(p1));
    else if (p0 === "create") r = renderCreate(view);
    else if (p0 === "profile") r = renderProfile(view, null);
    else if (p0 === "u" && p1) r = renderProfile(view, p1);
    else if (p0 === "circuit") r = renderCircuit(view);
    else if (p0 === "docs") r = renderDocs(view, p1);
    else view.innerHTML = `<div class="wrap" style="padding-top:80px;padding-bottom:80px"><h1 class="h-l">Page not found</h1><p class="muted">Nothing lives at this address. <a class="link" href="#/">Go home</a>.</p></div>`;
    const res = await r;
    enhance(view);
    view.classList.remove("enter"); void view.offsetWidth; view.classList.add("enter");
    if (ticket === routing) cleanup = res;
    else if (typeof res === "function") res();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="wrap" style="padding-top:80px;padding-bottom:80px"><div class="err">This page failed to load: ${esc(e.message || e)}</div></div>`;
  }
  if (!(p0 === "docs" && p1)) window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);

// live block height in the header
async function tickBlock() {
  try {
    const n = await reader.getBlockNumber();
    const el = $("#blk"); if (el) el.textContent = "#" + n.toLocaleString("en-US");
    if (n !== window.__teBlock) { window.__teBlock = n; window.dispatchEvent(new CustomEvent("te:block", { detail: n })); }
  }
  catch { const el = $("#blk"); if (el) el.textContent = "offline"; }
}
tickBlock();
setInterval(tickBlock, 4000);
renderAcct();
route();
restore();
