import { INPUT_NAMES, OUTPUT_NAMES, CONFIG, evalCircuit } from "./chain.js";

// The netlist taped out as circuit 1.2.474. The circuit page reads it from chain; this copy draws the schematic instantly.
export const NETLIST = "0x000000020000060000000a00000a0000000b0000030000000c00000c000000040000050000000e00000e0000000d00000f0000000b0000070000001100001100000004000004000000120000130000001400001400000008000009000000160000160000001500001600000015000017000000100000100000001800001800000019000019";

export const SCENARIOS = [
  { x: 0x9f, label: "All judges voted, rules hold" },
  { x: 0x9b, label: "Judging in progress" },
  { x: 0x3b, label: "Expired without quorum, refund chosen" },
  { x: 0xfb, label: "Expired without quorum, share chosen" },
  { x: 0x8f, label: "Already settled" },
];

export function decode(hex) {
  const h = hex.replace(/^0x/, "");
  const g = [];
  for (let o = 0; o + 14 <= h.length; o += 14) g.push([parseInt(h.slice(o + 2, o + 8), 16), parseInt(h.slice(o + 8, o + 14), 16)]);
  return g;
}

export function simulate(gates, x, nIn = 8) {
  const w = [];
  for (let i = 0; i < nIn; i++) w[2 + i] = (x >> i) & 1;
  gates.forEach(([a, b], i) => { w[2 + nIn + i] = 1 - (w[a] & w[b]); });
  const n = 2 + nIn + gates.length;
  let out = 0;
  for (let j = 0; j < 3; j++) out |= w[n - 3 + j] << j;
  return { w, out };
}

const OUT_TEXT = ["PAY_WINNERS", "REFUND", "SHARE_AMONG_VOTED"];

export function mountCircuitViz(root) {
  const gates = decode(NETLIST);
  const nIn = 8, first = 2 + nIn, nG = gates.length;
  const W = 820, H = 430;

  // depth per wire
  const depth = {};
  for (let i = 0; i < nIn; i++) depth[2 + i] = 0;
  gates.forEach(([a, b], i) => { depth[first + i] = Math.max(depth[a], depth[b]) + 1; });
  const maxD = Math.max(...gates.map((_, i) => depth[first + i]));

  // positions
  const pos = {};
  const inX = 70, outX = W - 78, gx0 = 200, gx1 = W - 210;
  for (let i = 0; i < nIn; i++) pos[2 + i] = { x: inX, y: 34 + i * ((H - 68) / (nIn - 1)) };
  const cols = {};
  gates.forEach((_, i) => { const w = first + i; (cols[depth[w]] ||= []).push(w); });
  for (let d = 1; d <= maxD; d++) {
    const ws = cols[d] || [];
    ws.sort((p, q) => {
      const yp = (pos[gates[p - first][0]].y + pos[gates[p - first][1]].y) / 2;
      const yq = (pos[gates[q - first][0]].y + pos[gates[q - first][1]].y) / 2;
      return yp - yq;
    });
    const x = gx0 + ((d - 1) / Math.max(1, maxD - 1)) * (gx1 - gx0);
    const step = (H - 60) / Math.max(ws.length, 1);
    ws.forEach((w, k) => {
      const [a, b] = gates[w - first];
      const ideal = (pos[a].y + pos[b].y) / 2;
      const even = 30 + step * (k + 0.5);
      pos[w] = { x, y: ws.length > 3 ? even : ideal * 0.5 + even * 0.5 };
    });
  }
  const outWires = [first + nG - 3, first + nG - 2, first + nG - 1];
  const outPos = outWires.map((w, j) => ({ x: outX, y: H / 2 + (j - 1) * 92 }));

  const curve = (x1, y1, x2, y2) => { const dx = Math.max(30, (x2 - x1) * 0.5); return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`; };
  const edges = [];
  gates.forEach(([a, b], i) => {
    const w = first + i, t = pos[w];
    [a, b].forEach((s, k) => {
      const src = pos[s];
      const sx = s < first ? src.x + 56 : src.x + 15;
      edges.push({ s, d: curve(sx, src.y, t.x - 15, t.y + (k ? 4 : -4)) });
    });
  });
  outWires.forEach((w, j) => edges.push({ s: w, d: curve(pos[w].x + 15, pos[w].y, outPos[j].x - 66, outPos[j].y) }));

  root.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-label="Animated schematic of circuit ${CONFIG.circuitAddress}">
    <defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="rgba(255,255,255,.06)"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="url(#dots)"/>
    <g class="edges">${edges.map((e, i) => `<path class="wire" data-s="${e.s}" d="${e.d}"/>`).join("")}</g>
    <g class="flows">${edges.map((e, i) => `<path class="flow" data-s="${e.s}" d="${e.d}" style="animation-delay:${-(i % 7) * 0.23}s"/>`).join("")}</g>
    <g>${INPUT_NAMES.map((n, i) => `<g class="node" data-w="${2 + i}"><rect x="${inX - 56}" y="${pos[2 + i].y - 11}" width="112" height="22" rx="6"/><text x="${inX}" y="${pos[2 + i].y + 3.5}" text-anchor="middle">${n}</text></g>`).join("")}</g>
    <g>${gates.map((_, i) => { const w = first + i, p = pos[w]; return `<g class="gate" data-w="${w}"><rect x="${p.x - 15}" y="${p.y - 9}" width="30" height="18" rx="5"/><text x="${p.x}" y="${p.y + 2.6}" text-anchor="middle">NAND</text></g>`; }).join("")}</g>
    <g>${outPos.map((p, j) => `<g class="node out" data-o="${j}"><rect x="${p.x - 66}" y="${p.y - 12}" width="132" height="24" rx="7"/><text x="${p.x}" y="${p.y + 3.5}" text-anchor="middle">${OUT_TEXT[j]}</text></g>`).join("")}</g>
  </svg>`;

  const wiresBySrc = {};
  root.querySelectorAll("[data-s]").forEach((el) => { (wiresBySrc[el.dataset.s] ||= []).push(el); });
  const nodes = [...root.querySelectorAll(".node[data-w]")];
  const gEls = [...root.querySelectorAll(".gate")];
  const oEls = [...root.querySelectorAll(".node.out")];

  const paint = (x) => {
    const { w, out } = simulate(gates, x);
    Object.entries(wiresBySrc).forEach(([s, els]) => els.forEach((el) => el.classList.toggle("on", w[Number(s)] === 1)));
    nodes.forEach((el) => el.classList.toggle("on", w[Number(el.dataset.w)] === 1));
    gEls.forEach((el) => el.classList.toggle("on", w[Number(el.dataset.w)] === 1));
    oEls.forEach((el, j) => el.classList.toggle("on", ((out >> j) & 1) === 1));
    return out;
  };
  return { paint, gates };
}

/** Hero stage: cycles real scenarios through the schematic, lets visitors flip inputs, and confirms every state against the live circuit. */
export function mountStage(stage) {
  const viz = mountCircuitViz(stage.querySelector(".viz"));
  const byteEl = stage.querySelector("[data-byte]");
  const verdictEl = stage.querySelector("[data-verdict]");
  const scenEl = stage.querySelector("[data-scen]");
  const liveEl = stage.querySelector("[data-live]");
  const dotsEl = stage.querySelector("[data-dots]");
  const modeEl = stage.querySelector("[data-mode]");
  dotsEl.innerHTML = SCENARIOS.map(() => "<i></i>").join("");
  let k = 0, x = SCENARIOS[0].x, timer = null, resume = null, alive = true, seq = 0;

  const render = async (label) => {
    const out = viz.paint(x);
    byteEl.innerHTML = INPUT_NAMES.map((n, i) => `<i class="${(x >> i) & 1 ? "on" : ""}" title="${n}">${(x >> i) & 1}</i>`).join("");
    scenEl.textContent = label;
    const name = out & 1 ? "PAY_WINNERS" : out & 2 ? "REFUND" : out & 4 ? "SHARE_AMONG_VOTED" : "NO OUTPUT";
    verdictEl.innerHTML = `<b>${name}</b><small>${out ? "Escrow may follow this path." : "Escrow refuses to move funds."}</small>`;
    const my = ++seq;
    liveEl.innerHTML = `<span class="spin"></span> eval(${CONFIG.circuitId}, 0x${x.toString(16).padStart(2, "0")})`;
    try {
      const chain = await evalCircuit(x);
      if (!alive || my !== seq) return;
      liveEl.textContent = `0x${chain.toString(16).padStart(2, "0")} from X Layer ${chain === out ? "\u2713 match" : "\u2717 mismatch"}`;
    } catch { if (alive && my === seq) liveEl.textContent = "network unavailable"; }
  };
  const auto = () => {
    const s = SCENARIOS[k % SCENARIOS.length];
    x = s.x;
    [...dotsEl.children].forEach((d, i) => d.classList.toggle("on", i === k % SCENARIOS.length));
    modeEl.innerHTML = `<span class="pulse" style="width:5px;height:5px"></span>Auto · click any input to take over`;
    render(s.label);
  };
  const start = () => { clearInterval(timer); timer = setInterval(() => { k++; auto(); }, 3600); };
  auto(); start();

  stage.querySelector(".viz").addEventListener("click", (e) => {
    const n = e.target.closest(".node[data-w]");
    if (!n) return;
    const bit = Number(n.dataset.w) - 2;
    x ^= 1 << bit;
    clearInterval(timer); clearTimeout(resume);
    [...dotsEl.children].forEach((d) => d.classList.remove("on"));
    modeEl.innerHTML = `<b>Manual</b> · resumes in 10s`;
    render(`You flipped ${INPUT_NAMES[bit]}`);
    resume = setTimeout(() => { k++; auto(); start(); }, 10000);
  });

  // subtle tilt
  const frame = stage.querySelector(".stage-frame");
  const onMove = (e) => {
    const r = stage.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
    frame.style.transform = `rotateX(${(-py * 3).toFixed(2)}deg) rotateY(${(px * 4).toFixed(2)}deg)`;
  };
  const onLeave = () => { frame.style.transform = ""; };
  if (matchMedia("(pointer: fine)").matches) { stage.addEventListener("pointermove", onMove); stage.addEventListener("pointerleave", onLeave); }

  return () => { alive = false; clearInterval(timer); clearTimeout(resume); };
}

/** Lifecycle simulator: the same eight facts the escrow computes, from controls a visitor can move. */
export function mountSim(root) {
  const viz = mountCircuitViz(root.querySelector(".viz"));
  const st = { phase: 1, votes: 1, judges: 3, quorum: 2, share: false, settled: false };
  const PH = ["Accepting entries", "Judging window", "Judging expired"];
  let alive = true, seq = 0;

  const inputs = () => {
    const expired = st.phase === 2;
    const quorumMet = st.votes >= st.quorum && (st.votes === st.judges || expired);
    const bits = [1, st.phase >= 1 ? 1 : 0, quorumMet ? 1 : 0, 1, st.settled ? 0 : 1, expired ? 1 : 0, st.share ? 1 : 0, st.votes > 0 ? 1 : 0];
    return bits.reduce((a, b, i) => a | (b << i), 0);
  };
  const why = (x, out) => {
    if (st.settled) return "Already settled. notSettled is 0, so every output stays low and nothing can be paid twice.";
    if (out & 1) return st.votes === st.judges ? "Every judge voted and quorum is met. Anyone can settle now and the winners are credited by points." : "Judging ended with quorum met. Payout is allowed with the votes that were cast.";
    if (out & 2) return st.votes === 0 ? "Judging ended with no votes. The sponsor gets the full pool back, with no fee." : "Judging ended short of quorum and the sponsor chose refund. The pool returns to the sponsor.";
    if (out & 4) return "Judging ended short of quorum and the sponsor chose share. Entries that received votes split the pool by points.";
    if (st.phase === 0) return "Submissions are still open. deadlinePassed is 0, so the circuit holds every path closed.";
    return `Quorum is not final yet: ${st.votes} of ${st.judges} judges voted, quorum ${st.quorum}. Waiting for the rest or for the deadline.`;
  };

  const draw = async () => {
    root.querySelectorAll("[data-ph]").forEach((b) => b.classList.toggle("on", Number(b.dataset.ph) === st.phase));
    root.querySelector("[data-votes]").value = st.votes;
    root.querySelectorAll("[data-vt]").forEach((t) => t.classList.toggle("on", Number(t.dataset.vt) === st.votes));
    root.querySelector("[data-share]").classList.toggle("on", st.share);
    root.querySelector("[data-settled]").classList.toggle("on", st.settled);
    root.querySelector("[data-phlabel]").textContent = PH[st.phase];
    const x = inputs();
    const out = viz.paint(x);
    root.querySelector("[data-sbyte]").innerHTML = INPUT_NAMES.map((n, i) => `<i class="${(x >> i) & 1 ? "on" : ""}" title="${n}">${(x >> i) & 1}</i>`).join("");
    const name = out & 1 ? "PAY_WINNERS" : out & 2 ? "REFUND" : out & 4 ? "SHARE_AMONG_VOTED" : "NO OUTPUT";
    root.querySelector("[data-sverdict]").innerHTML = `<b>${name}</b><small>0x${x.toString(16).padStart(2, "0")} in, 0x${out.toString(16).padStart(2, "0")} out</small>`;
    root.querySelector("[data-why]").textContent = why(x, out);
    const live = root.querySelector("[data-slive]");
    const my = ++seq;
    live.innerHTML = `<span class="spin"></span> asking circuit ${CONFIG.circuitAddress}`;
    try {
      const c = await evalCircuit(x);
      if (!alive || my !== seq) return;
      live.textContent = `Live circuit answered 0x${c.toString(16).padStart(2, "0")} ${c === out ? "\u2713" : "\u2717"}`;
    } catch { if (alive && my === seq) live.textContent = "Live check unavailable"; }
  };

  root.querySelectorAll("[data-ph]").forEach((b) => b.addEventListener("click", () => { st.phase = Number(b.dataset.ph); draw(); }));
  root.querySelector("[data-votes]").addEventListener("input", (e) => { st.votes = Number(e.target.value); draw(); });
  root.querySelector("[data-share]").addEventListener("click", () => { st.share = !st.share; draw(); });
  root.querySelector("[data-settled]").addEventListener("click", () => { st.settled = !st.settled; draw(); });
  draw();
  return () => { alive = false; };
}
