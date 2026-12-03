import { keccak256, toUtf8Bytes } from "ethers";
import { CONFIG, txUrl, short, injected, connect, explainError } from "./chain.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const safeUrl = (u) => {
  try { const x = new URL(String(u).trim()); return x.protocol === "https:" || x.protocol === "http:" || x.protocol === "ipfs:" ? x.href : null; } catch { return null; }
};

// The TapeEarn mark: lowercase t with a double crossbar.
export const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor"><path d="M26 6h10v38c0 5 2.5 7.5 7.5 7.5H50V60c-2.6.9-6 1.3-9 1.3C31.5 61.3 26 56 26 46.5z"/><rect x="13" y="18" width="38" height="7"/><rect x="13" y="29" width="38" height="7"/></svg>`;
export const brandMark = () => `<span class="mark">${LOGO}</span>`;

/** Symmetric 5x5 black and white identicon from the address. */
export function identicon(address = "") {
  const h = keccak256(toUtf8Bytes((address || "0x").toLowerCase())).slice(2);
  let cells = "";
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      const on = parseInt(h[y * 3 + x], 16) % 2 === 0;
      if (!on) continue;
      cells += `<rect x="${x * 10 + 7}" y="${y * 10 + 7}" width="10" height="10"/>`;
      if (x < 2) cells += `<rect x="${(4 - x) * 10 + 7}" y="${y * 10 + 7}" width="10" height="10"/>`;
    }
  }
  return `<svg viewBox="0 0 64 64" fill="#0b0b0b"><rect width="64" height="64" fill="#fff"/>${cells}</svg>`;
}

const DATA_IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const imgSrc = (v) => (!v ? null : DATA_IMG.test(v) ? v : safeUrl(v));

export function avatar(address, profile, cls = "") {
  const url = profile?.avatar ? imgSrc(profile.avatar) : null;
  const inner = url ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createRange().createContextualFragment(this.dataset.f))" data-f="${esc(identicon(address))}">` : identicon(address);
  return `<span class="av ${cls}">${inner}</span>`;
}

export const displayName = (address, profile) => (profile?.name ? esc(profile.name) : `<span class="mono">${short(address)}</span>`);
export const roleNames = (r) => ({ 1: ["Sponsor"], 2: ["Earner"], 3: ["Sponsor", "Earner"] }[r] || []);

// ------------------------------------------------------------ time

export function fmtDate(ts) {
  const d = new Date(ts * 1000);
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function rel(ts, now = Date.now() / 1000) {
  let s = Math.round(ts - now);
  const past = s < 0;
  s = Math.abs(s);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  const txt = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
  return past ? `${txt} ago` : `in ${txt}`;
}

// ------------------------------------------------------------ toasts

const box = () => $(".toasts") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "toasts" }));
const live = new Map();

export function toast({ kind = "info", label = "", text = "", hash, key, light } = {}) {
  const k = key || label || Math.random().toString(36);
  let el = live.get(k);
  if (!el) {
    el = document.createElement("div");
    box().appendChild(el);
    live.set(k, el);
  }
  el.className = `toast ${light ? "light" : ""}`;
  el.innerHTML = `<span class="label">${kind === "pending" ? '<span class="spin"></span> ' : ""}${esc(label)}</span><span>${esc(text)}</span>${hash ? `<a href="${txUrl(hash)}" target="_blank" rel="noopener">${short(hash)} on OKLink</a>` : ""}`;
  if (kind !== "pending") {
    setTimeout(() => { el.remove(); live.delete(k); }, kind === "error" ? 9000 : 6000);
  }
  return el;
}
export const notifier = (key) => (o) => toast({ ...o, key });
export const toastError = (label, e, key) => toast({ kind: "error", label, text: explainError(e), key, light: true });

// ------------------------------------------------------------ modal

export function modal(html, onMount) {
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal ticks">${html}</div>`;
  const close = () => { bg.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => e.key === "Escape" && close();
  bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-close]")) close(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(bg);
  onMount?.(bg, close);
  return close;
}

export function walletPicker() {
  return new Promise((resolve) => {
    const ws = injected();
    const opts = ws.length
      ? ws.map((w) => `<button class="wallet-opt" data-w="${w.id}"><span><b>${esc(w.name)}</b><small>Detected in this browser</small></span><span class="arrow"></span></button>`).join("")
      : `<div class="err">No wallet detected. Install OKX Wallet or MetaMask, then reload this page.</div>`;
    modal(`
      <div class="panel-h"><span class="label">Sign in with your wallet</span><button class="icon-btn" data-close>×</button></div>
      <div class="panel-b">
        <p class="muted" style="margin:0">Your wallet is your account. Bounties, entries, votes and payouts all belong to the address you connect. TapeEarn never sees your keys.</p>
        ${opts}
        <p class="hint" style="margin:0">Network: ${CONFIG.chainName} (chain ${CONFIG.chainId}). You will be asked to switch if needed.</p>
      </div>`, (root, close) => {
      root.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", async () => {
        b.disabled = true;
        try { await connect(b.dataset.w); close(); resolve(true); }
        catch (e) { b.disabled = false; toastError("Wallet", e); }
      }));
      root.addEventListener("click", (e) => { if (e.target === root || e.target.closest("[data-close]")) resolve(false); });
    });
  });
}

export const emptyBlock = (title, body, cta = "") => `
  <div class="empty ticks">
    <div class="glyph">${LOGO}</div>
    <h3 class="h-m">${title}</h3>
    <p>${body}</p>
    ${cta}
  </div>`;

// ------------------------------------------------------------ motion helpers

export function countTo(el, target, dp = 0, ms = 1100) {
  if (!el) return;
  const t0 = performance.now();
  const fmt = (v) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(target * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let io = null;
export function enhance(root = document) {
  if (!io) {
    io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  }
  root.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
}

document.addEventListener("pointermove", (e) => {
  const el = e.target.closest?.(".lit");
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${e.clientX - r.left}px`);
  el.style.setProperty("--my", `${e.clientY - r.top}px`);
}, { passive: true });

/** Square-crops, shrinks and greyscales an image file into a small data URL that fits on chain. */
export async function compressAvatar(file, maxBytes = 15500) {
  if (!file || !/^image\//.test(file.type)) throw new Error("Choose an image file (PNG, JPG or WebP).");
  if (file.size > 15 * 1024 * 1024) throw new Error("That image is over 15 MB. Pick a smaller one.");
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const sx = (bmp.width - side) / 2, sy = (bmp.height - side) / 2;
  for (const size of [160, 128, 96, 72]) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    ctx.filter = "grayscale(1) contrast(1.06)";
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, sx, sy, side, side, 0, 0, size, size);
    for (const q of [0.82, 0.7, 0.58, 0.46, 0.36]) {
      let out = c.toDataURL("image/webp", q);
      if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", q);
      if (out.length <= maxBytes) return out;
    }
  }
  throw new Error("Could not make that image small enough. Try a simpler picture.");
}

// ------------------------------------------------------------ pickers
// Native <select> and date pickers do not open in some in-app wallet browsers,
// so every select and datetime field gets a button that opens our own option sheet.
// The native element stays as the source of truth and still fires change/input.

function optionSheet(title, options, current, onPick) {
  const list = options.map((o) => `<button type="button" class="pk-opt${o.value === current ? " on" : ""}" data-v="${esc(o.value)}"><span>${esc(o.label)}</span>${o.value === current ? "<b>✓</b>" : ""}</button>`).join("");
  modal(`
    <div class="panel-h"><span class="label">${esc(title)}</span><button class="icon-btn" data-close type="button">×</button></div>
    <div class="pk-list">${list}</div>`, (root, close) => {
    root.querySelector(".modal").classList.add("pk-modal");
    const on = root.querySelector(".pk-opt.on"); if (on) on.scrollIntoView({ block: "center" });
    root.querySelectorAll(".pk-opt").forEach((b) => b.addEventListener("click", () => { close(); onPick(b.dataset.v); }));
  });
}
const fire = (el) => { el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
const fieldTitle = (el) => (el.closest(".field")?.querySelector("span")?.firstChild?.textContent || "Choose").trim();

function upgradeSelect(sel) {
  if (sel._pk) { sel._pk(); return; }
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "select pk-btn";
  sel.classList.add("pk-native"); sel.tabIndex = -1; sel.after(btn);
  const refresh = () => { const o = sel.options[sel.selectedIndex]; btn.textContent = o ? o.text : "Choose"; btn.disabled = sel.options.length === 0 || sel.disabled; };
  btn.addEventListener("click", () => {
    const opts = [...sel.options].map((o) => ({ value: o.value, label: o.text }));
    optionSheet(fieldTitle(sel), opts, sel.value, (v) => { sel.value = v; refresh(); fire(sel); });
  });
  sel.addEventListener("change", refresh);
  new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true });
  sel._pk = refresh; refresh();
}

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function upgradeDateTime(inp) {
  if (inp._pk) { inp._pk(); return; }
  const row = document.createElement("div"); row.className = "pk-dt";
  row.innerHTML = `<button type="button" class="select pk-btn" data-p="d"></button><button type="button" class="select pk-btn mono" data-p="t"></button>`;
  inp.classList.add("pk-native"); inp.tabIndex = -1; inp.after(row);
  const [bd, bt] = row.querySelectorAll("button");
  const parts = () => { const [d, t] = (inp.value || "").split("T"); return [d || ymd(new Date()), (t || "12:00").slice(0, 5)]; };
  const refresh = () => {
    const [d, t] = parts(); const dt = new Date(`${d}T${t}`);
    bd.textContent = isNaN(dt) ? d : dt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    bt.textContent = t;
  };
  const set = (d, t) => { inp.value = `${d}T${t}`; refresh(); fire(inp); };
  bd.addEventListener("click", () => {
    const [cur, t] = parts(); const opts = []; const base = new Date(); base.setHours(12, 0, 0, 0);
    for (let i = 0; i < 180; i++) { const x = new Date(base); x.setDate(base.getDate() + i); opts.push({ value: ymd(x), label: (i === 0 ? "Today · " : i === 1 ? "Tomorrow · " : "") + x.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) }); }
    if (!opts.some((o) => o.value === cur)) opts.unshift({ value: cur, label: cur });
    optionSheet(fieldTitle(inp) + " · date", opts, cur, (v) => set(v, t));
  });
  bt.addEventListener("click", () => {
    const [d, cur] = parts(); const opts = [];
    for (let m = 0; m < 24 * 60; m += 30) { const v = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; opts.push({ value: v, label: v }); }
    if (!opts.some((o) => o.value === cur)) opts.unshift({ value: cur, label: cur });
    optionSheet(fieldTitle(inp) + " · time", opts, cur, (v) => set(d, v));
  });
  inp.addEventListener("change", refresh);
  inp._pk = refresh; refresh();
}

export function enhancePickers(root = document) {
  root.querySelectorAll("select.select").forEach(upgradeSelect);
  root.querySelectorAll('input[type="datetime-local"]').forEach(upgradeDateTime);
}
