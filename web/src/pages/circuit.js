import { keccak256 } from "ethers";
import { CONFIG, INPUT_NAMES, OUTPUT_NAMES, processorR, evalCircuit, addrUrl } from "../chain.js";
import { esc, $, $$ } from "../ui.js";

const reference = (x) => {
  const b = (i) => (x >> i) & 1;
  const [f, d, q, s, u, e, h, v] = [0, 1, 2, 3, 4, 5, 6, 7].map(b);
  const pay = f & u & d & q & s;
  const fb = f & u & e & (1 - q);
  return pay | ((fb & (1 - (h & v))) << 1) | ((fb & h & v) << 2);
};

function decode(hex) {
  const h = hex.slice(2);
  const gates = [];
  for (let o = 0; o + 14 <= h.length; o += 14) {
    gates.push({ op: parseInt(h.slice(o, o + 2), 16), a: parseInt(h.slice(o + 2, o + 8), 16), b: parseInt(h.slice(o + 8, o + 14), 16) });
  }
  return gates;
}

export async function renderCircuit(view) {
  let x = 0b10011111; // a realistic "ready to pay" state
  view.innerHTML = `
    <section class="ph grid-bg">
      <div class="wrap">
        <div>
          <div class="crumbs"><a href="#/">TapeEarn</a> / Circuit</div>
          <h1 class="h-l">Circuit ${CONFIG.circuitAddress}</h1>
          <p class="muted" style="margin:8px 0 0;max-width:64ch">The release rules for every TapeEarn bounty. Everything on this page is read from the processor contract on X Layer and evaluated by the live <span class="mono">eval()</span> function, not simulated in your browser.</p>
        </div>
        <a class="btn ghost" href="${addrUrl(CONFIG.processor)}" target="_blank" rel="noopener">Processor on OKLink ↗</a>
      </div>
    </section>

    <section class="strip"><div class="wrap">
      <div class="cell"><div class="label">Processor</div><div class="v">TapeEarn · TEARN</div></div>
      <div class="cell"><div class="label">Address</div><div class="v">${CONFIG.processor.slice(0, 10)}…</div></div>
      <div class="cell"><div class="label">Circuit</div><div class="v">#${CONFIG.circuitId} · ${CONFIG.circuitAddress}</div></div>
      <div class="cell"><div class="label">Gates</div><div class="v" id="c-g"><span class="skel">00</span></div></div>
      <div class="cell"><div class="label">Netlist</div><div class="v" id="c-n"><span class="skel">000 bytes</span></div></div>
      <div class="cell"><div class="label">Pinned hash</div><div class="v" id="c-h"><span class="skel">checking</span></div></div>
    </div></section>

    <div class="wrap" style="display:grid;grid-template-columns:1.1fr .9fr;gap:36px;padding-top:44px;padding-bottom:90px" id="cgrid">
      <div style="display:grid;gap:30px;align-content:start;min-width:0">
        <div>
          <div class="label" style="margin-bottom:12px">Try an input · click bits to flip them</div>
          <div class="toggles" id="tg"></div>
          <div class="result" id="res"></div>
          <p class="hint" id="ask" style="margin:12px 0 0"></p>
        </div>
        <div class="panel ticks">
          <div class="panel-h"><span class="label">Full verification</span><span class="label" id="vf-s">not run</span></div>
          <div class="panel-b">
            <p style="margin:0 0 12px;font-size:14px">Sends all 256 possible inputs to the live circuit and compares each answer with the written rules. Takes a few seconds.</p>
            <button class="btn" id="vf">Run all 256 inputs</button>
            <div class="progress"><i id="vf-p"></i></div>
            <div id="vf-r" class="mono" style="font-size:12.5px;margin-top:10px"></div>
          </div>
        </div>
        <div>
          <div class="label" style="margin-bottom:10px">What the escrow sends</div>
          <table class="tbl">
            <tr><th>Bit</th><th>Input</th><th>Computed by the escrow as</th></tr>
            <tr><td class="mono">i0</td><td class="mono">funded</td><td>Always 1. The full pool is pulled at creation, or the bounty does not exist.</td></tr>
            <tr><td class="mono">i1</td><td class="mono">deadlinePassed</td><td>Block time is after the submission deadline.</td></tr>
            <tr><td class="mono">i2</td><td class="mono">quorumMet</td><td>Votes reached the quorum, and either every judge voted or judging time is over.</td></tr>
            <tr><td class="mono">i3</td><td class="mono">splitValid</td><td>The prize slots add up exactly to the escrowed amount.</td></tr>
            <tr><td class="mono">i4</td><td class="mono">notSettled</td><td>The bounty has not been settled before.</td></tr>
            <tr><td class="mono">i5</td><td class="mono">expired</td><td>Block time is after the judging deadline.</td></tr>
            <tr><td class="mono">i6</td><td class="mono">fallbackIsShare</td><td>The sponsor chose to share among voted entries if quorum fails.</td></tr>
            <tr><td class="mono">i7</td><td class="mono">hasVotedEntries</td><td>At least one entry has received points.</td></tr>
          </table>
        </div>
      </div>
      <div style="min-width:0">
        <div class="label" style="margin-bottom:12px;display:flex;justify-content:space-between"><span>Netlist from chain</span><span>wire = NAND(a, b)</span></div>
        <div class="gates" id="gl"><div class="gate"><span class="skel">w10</span><span class="skel">NAND</span><span class="skel">loading gates</span></div></div>
        <p class="hint" style="margin:12px 0 0">Wires 2 to 9 are the eight inputs. Each gate drives the next wire. The last three wires are the outputs, lowest first. Format: one op byte and two 3-byte wire numbers per gate.</p>
      </div>
    </div>`;

  const cg = $("#cgrid");
  if (window.innerWidth < 1020) cg.style.gridTemplateColumns = "1fr";

  let netlist = null, gates = [];
  const wireName = (w) => (w >= 2 && w < 10 ? INPUT_NAMES[w - 2] : `w${w}`);

  try {
    netlist = await processorR.netlist(CONFIG.circuitId);
    gates = decode(netlist);
    const hashOk = keccak256(netlist).toLowerCase() === CONFIG.netlistHash.toLowerCase();
    $("#c-g").textContent = `${gates.length} NAND`;
    $("#c-n").textContent = `${(netlist.length - 2) / 2} bytes`;
    $("#c-h").textContent = hashOk ? "match ✓" : "MISMATCH";
    const first = 10, outStart = first + gates.length - OUTPUT_NAMES.length;
    $("#gl").innerHTML = gates.map((g, i) => {
      const w = first + i;
      const isOut = w >= outStart;
      return `<div class="gate ${isOut ? "o" : ""}"><span class="w">w${w}</span><span>${g.op === 0 ? "NAND" : "op " + g.op}</span><span>${esc(wireName(g.a))}, ${esc(wireName(g.b))}${isOut ? `  → ${OUTPUT_NAMES[w - outStart]}` : ""}</span></div>`;
    }).join("");
  } catch (e) {
    $("#gl").innerHTML = `<div class="err" style="margin:10px">Could not read the netlist from X Layer. ${esc(e.shortMessage || e.message)}</div>`;
    ["#c-g", "#c-n", "#c-h"].forEach((s) => { $(s).textContent = "offline"; });
  }

  let seq = 0;
  const drawToggles = async () => {
    $("#tg").innerHTML = INPUT_NAMES.map((n, i) => `<button class="tog ${(x >> i) & 1 ? "on" : ""}" data-i="${i}"><span class="bv">${(x >> i) & 1}</span><span class="bn">i${i} ${n}</span></button>`).join("");
    $$("#tg .tog").forEach((b) => b.addEventListener("click", () => { x ^= 1 << Number(b.dataset.i); drawToggles(); }));
    const my = ++seq;
    $("#ask").innerHTML = `<span class="spin"></span> Asking the circuit: eval(${CONFIG.circuitId}, 0x${x.toString(16).padStart(2, "0")})`;
    let out;
    try { out = await evalCircuit(x); } catch (e) { if (my === seq) $("#ask").textContent = "Network unavailable. Showing nothing rather than a guess."; return; }
    if (my !== seq) return;
    $("#res").innerHTML = OUTPUT_NAMES.map((n, i) => `<div class="res ${(out >> i) & 1 ? "on" : ""}"><div class="rv">${(out >> i) & 1}</div><div class="rn">o${i} ${n}</div></div>`).join("");
    $("#ask").textContent = `Live answer for 0x${x.toString(16).padStart(2, "0")}: 0x${out.toString(16).padStart(2, "0")}${out === reference(x) ? ", matches the written rules." : ", does not match the written rules."}`;
  };
  drawToggles();

  $("#vf").addEventListener("click", async (ev) => {
    ev.target.disabled = true;
    let done = 0, bad = [];
    $("#vf-s").textContent = "running";
    for (let i = 0; i < 256; i += 16) {
      const batch = Array.from({ length: 16 }, (_, k) => i + k);
      try {
        const res = await Promise.all(batch.map((v) => evalCircuit(v)));
        res.forEach((o, k) => { if (o !== reference(batch[k])) bad.push(batch[k]); });
      } catch (e) {
        $("#vf-r").textContent = `Stopped at ${done}: network error.`;
        ev.target.disabled = false; $("#vf-s").textContent = "error"; return;
      }
      done += 16;
      $("#vf-p").style.width = `${(done / 256) * 100}%`;
      $("#vf-r").textContent = `${done} / 256 checked`;
    }
    $("#vf-s").textContent = bad.length ? "failed" : "passed";
    $("#vf-r").textContent = bad.length ? `${bad.length} mismatches: ${bad.slice(0, 8).map((b) => "0x" + b.toString(16)).join(", ")}` : "256 / 256 live answers match the written rules.";
    ev.target.disabled = false;
  });
}
