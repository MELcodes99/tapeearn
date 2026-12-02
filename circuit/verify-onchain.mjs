// Verifies TapeEarn circuit on X Layer mainnet: netlist match + all 256 inputs via live eval().
import { readFileSync } from "fs";

const RPC = process.env.RPC || "https://rpc.xlayer.tech";
const PROCESSOR = "0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f";
const CIRCUIT_ID = 1n;
const spec = JSON.parse(readFileSync("circuit/netlist.json", "utf8"));

const pad = (n) => BigInt(n).toString(16).padStart(64, "0");

async function ethCall(data, attempt = 0) {
  try {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: PROCESSOR, data }, "latest"] }),
    });
    const j = await res.json();
    if (j.error) throw new Error(JSON.stringify(j.error));
    return j.result;
  } catch (e) {
    if (attempt < 4) { await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); return ethCall(data, attempt + 1); }
    throw e;
  }
}

function decodeBytes(hex) {
  const h = hex.slice(2);
  const offset = Number(BigInt("0x" + h.slice(0, 64))) * 2;
  const len = Number(BigInt("0x" + h.slice(offset, offset + 64)));
  return h.slice(offset + 64, offset + 64 + len * 2);
}

// 1. Netlist stored on-chain must equal our build
const onchainNetlist = "0x" + decodeBytes(await ethCall("0x3fc4be56" + pad(CIRCUIT_ID)));
if (onchainNetlist.toLowerCase() !== spec.netlist.toLowerCase()) {
  console.error("NETLIST MISMATCH\n on-chain:", onchainNetlist, "\n local:   ", spec.netlist);
  process.exit(1);
}
console.log(`Netlist matches (${(onchainNetlist.length - 2) / 2} bytes, ${spec.gates} gates)`);

// 2. Every input through live eval()
async function evalOne(x) {
  const data = "0x934d06ea" + pad(CIRCUIT_ID) + pad(0x40) + pad(1) + x.toString(16).padStart(2, "0").padEnd(64, "0");
  const out = decodeBytes(await ethCall(data));
  return out.length ? parseInt(out.slice(0, 2), 16) : 0;
}

let failures = 0;
const BATCH = 16;
for (let i = 0; i < spec.vectors.length; i += BATCH) {
  const chunk = spec.vectors.slice(i, i + BATCH);
  const results = await Promise.all(chunk.map((v) => evalOne(v.input)));
  chunk.forEach((v, k) => {
    if (results[k] !== v.output) {
      failures++;
      console.error(`FAIL input 0x${v.input.toString(16).padStart(2, "0")}: chain ${results[k]}, expected ${v.output}`);
    }
  });
}

if (failures) { console.error(`${failures} of 256 inputs failed`); process.exit(1); }
console.log("All 256 inputs match on X Layer mainnet");
console.log(`Processor ${PROCESSOR}, circuit #${CIRCUIT_ID}`);
