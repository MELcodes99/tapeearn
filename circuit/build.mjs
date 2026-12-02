// TapeEarn release circuit: builds a TapeOut NAND netlist and verifies it on all inputs.
import { writeFileSync } from "fs";

const NUM_INPUTS = 8;
const NUM_OUTPUTS = 3;
const FIRST_INPUT_WIRE = 2; // TapeOut: inputs start at wire 2, each gate drives the next wire

const INPUT_NAMES = [
  "funded", "deadlinePassed", "quorumMet", "splitValid",
  "notSettled", "expired", "fallbackIsShare", "hasVotedEntries",
];
const OUTPUT_NAMES = ["PAY_WINNERS", "REFUND", "SHARE_AMONG_VOTED"];

const gates = [];
let next = FIRST_INPUT_WIRE + NUM_INPUTS;
const nand = (a, b) => { gates.push([a, b]); return next++; };
const not = (a) => nand(a, a);
const and = (a, b) => not(nand(a, b));

const [F, D, Q, S, U, E, H, V] = INPUT_NAMES.map((_, i) => FIRST_INPUT_WIRE + i);

const base = and(F, U);                       // funded AND notSettled
const payPre = nand(and(base, D), and(Q, S)); // NOT(base AND deadline AND quorum AND split)
const fb = and(and(base, E), not(Q));         // fallback path: expired without quorum
const nandHV = nand(H, V);
const andHV = not(nandHV);
const refundPre = nand(fb, nandHV);           // NOT(fb AND NOT(H AND V))
const sharePre = nand(fb, andHV);             // NOT(fb AND H AND V)

// Outputs must be the last NUM_OUTPUTS gates, lowest first
const outWires = [not(payPre), not(refundPre), not(sharePre)];
if (outWires[2] !== next - 1 || outWires[0] !== next - 3) throw new Error("outputs not last");

function simulate(x) {
  const w = [];
  for (let i = 0; i < NUM_INPUTS; i++) w[FIRST_INPUT_WIRE + i] = (x >> i) & 1;
  let wire = FIRST_INPUT_WIRE + NUM_INPUTS;
  for (const [a, b] of gates) w[wire++] = 1 - (w[a] & w[b]);
  let out = 0;
  for (let j = 0; j < NUM_OUTPUTS; j++) out |= w[wire - NUM_OUTPUTS + j] << j;
  return out;
}

function reference(x) {
  const [f, d, q, s, u, e, h, v] = INPUT_NAMES.map((_, i) => (x >> i) & 1);
  const pay = f & u & d & q & s;
  const fbk = f & u & e & (1 - q);
  const refund = fbk & (1 - (h & v));
  const share = fbk & h & v;
  return pay | (refund << 1) | (share << 2);
}

const vectors = [];
for (let x = 0; x < 1 << NUM_INPUTS; x++) {
  const got = simulate(x), want = reference(x);
  if (got !== want) throw new Error(`mismatch at input 0x${x.toString(16)}: got ${got}, want ${want}`);
  if ((got & (got - 1)) !== 0) throw new Error(`more than one output set at 0x${x.toString(16)}`);
  vectors.push({ input: x, output: got });
}

const hex = (n) => n.toString(16).padStart(6, "0");
const netlist = "0x" + gates.map(([a, b]) => "00" + hex(a) + hex(b)).join("");

writeFileSync("circuit/netlist.json", JSON.stringify({
  name: "TapeEarn Release Rules",
  inputs: NUM_INPUTS,
  outputs: NUM_OUTPUTS,
  inputNames: INPUT_NAMES,
  outputNames: OUTPUT_NAMES,
  gates: gates.length,
  netlist,
  vectors,
}, null, 2));

console.log(`OK: ${gates.length} NAND gates, all ${vectors.length} inputs match the reference`);
console.log("Inputs (bit 0 first):", INPUT_NAMES.join(", "));
console.log("Outputs (bit 0 first):", OUTPUT_NAMES.join(", "));
console.log("Netlist bytes:", (netlist.length - 2) / 2);
console.log("Netlist:", netlist);
