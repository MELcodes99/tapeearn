// Publishes web/dist/index.html to TapeOut DeWEB on X Layer, in the container of circuit 1.2.474,
// and binds the name 1.2.474.tape so it opens at https://1-2-474.tapekit.org
//
// Signs every transaction with your Foundry keystore through `cast`, so no private key is read here.
//   node scripts/deweb-publish.mjs            dry run: shows what it would do
//   node scripts/deweb-publish.mjs --send     publishes (asks for your keystore password once)
//
// Safe to re-run: it reads what is already on chain and only sends what is missing.

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createHash } from "crypto";
import { execFileSync } from "child_process";
import readline from "readline";

const RPC = process.env.RPC || "https://rpc.xlayer.tech";
const ACCOUNT = process.env.ACCOUNT || "tapeearn-deployer";
const PROCESSOR = "0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f";
const CIRCUIT_ID = 1;
const NAME = "1.2.474.tape";
const OPENER = "0x536adD8F30f03b69f6fbF29d425A816A0dC50106";
const REGISTRY = "0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6";
const BINDING = "0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9";
const FILE = "web/dist/index.html";
const PATH = "index.html";
const TYPE = "text/html; charset=utf-8";
const CHUNK = 24000;
const MONTHS = 120; // the maximum; the X Layer name fee is currently 0
const SEND = process.argv.includes("--send");

const cast = (args, env) => execFileSync("cast", args, { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 }).trim();
const call = (to, sig, ...a) => cast(["call", to, sig, ...a.map(String), "--rpc-url", RPC]).split(" [")[0].split("\n")[0].trim();
const first = (s) => s.split(/\s+/)[0];

const data = readFileSync(FILE);
const sha = "0x" + createHash("sha256").update(data).digest("hex");
const chunks = [];
for (let o = 0; o < data.length; o += CHUNK) chunks.push(data.subarray(o, o + CHUNK));
const hex = (b) => "0x" + Buffer.from(b).toString("hex");

console.log(`File       ${FILE}  ${data.length} bytes  ${chunks.length} chunks`);
console.log(`SHA-256    ${sha}`);

const container = call(OPENER, "accountOf(address,uint256)(address)", PROCESSOR, CIRCUIT_ID);
const opened = call(OPENER, "isOpened(address,uint256)(bool)", PROCESSOR, CIRCUIT_ID) === "true"
  || call(REGISTRY, "isOpenedContainer(address)(bool)", container) === "true";
const fee = BigInt(first(call(OPENER, "FEE()(uint256)")));
const monthly = BigInt(first(call(BINDING, "monthlyFee()(uint256)")));
const owner = call(PROCESSOR, "ownerOf(uint256)(address)", CIRCUIT_ID);
const askHidden = (q) => new Promise((res) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); };
  rl.question(q, (a) => { rl.close(); process.stdout.write("\n"); res(a); });
});
// Foundry reads ETH_PASSWORD as a path to a file holding the password, so keep it in a private temp file.
const pwDir = mkdtempSync(join(tmpdir(), "tapeearn-"));
const pwFile = join(pwDir, "pw");
writeFileSync(pwFile, (await askHidden("Keystore password: ")).replace(/\r?\n$/, ""), { mode: 0o600 });
const cleanup = () => { try { rmSync(pwDir, { recursive: true, force: true }); } catch {} };
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });
const pw = pwFile;
let me;
try { me = cast(["wallet", "address", "--account", ACCOUNT], { ETH_PASSWORD: pw }); }
catch { console.error("Could not unlock the keystore. Check the password and try again."); process.exit(1); }
console.log(`Container  ${container}  ${opened ? "opened" : "NOT opened"}`);
console.log(`Circuit #${CIRCUIT_ID} holder ${owner}  ${owner.toLowerCase() === me.toLowerCase() ? "(this keystore)" : "(NOT this keystore)"}`);
console.log(`Open fee   ${Number(fee) / 1e18} OKB   name fee ${Number(monthly) / 1e18} OKB per 30 days`);

if (owner.toLowerCase() !== me.toLowerCase()) { console.error("The keystore does not hold circuit #1, so it cannot publish."); process.exit(1); }

let info = ["0", "", "0x0", "0", "0"];
try { info = cast(["call", REGISTRY, "fileInfo(address,string)(uint32,string,bytes32,uint40,uint256)", container, PATH, "--rpc-url", RPC]).split("\n").map((l) => l.split(" [")[0].trim().replace(/^"|"$/g, "")); } catch {}
const onSha = info[2], onChunks = Number(info[4] || 0);
let start = 0;
if (onChunks > 0 && onSha.toLowerCase() === sha.toLowerCase()) start = onChunks;
console.log(`On chain   ${onChunks ? `${onChunks} chunks, ${onSha.toLowerCase() === sha.toLowerCase() ? "same file" : "different file (will replace)"}` : "no file yet"}`);

const live = opened && call(BINDING, "isLive(string,address)(bool)", NAME, container) === "true";
const plan = [];
if (!opened) plan.push(`open container (pays ${Number(fee) / 1e18} OKB)`);
if (start < chunks.length) plan.push(start === 0 ? `putFile + ${chunks.length - 1} appendChunk` : `appendChunk ${start}..${chunks.length - 1}`);
plan.push("setFallback index.html");
if (!live) plan.push(`bind ${NAME} for ${MONTHS} months (${Number(monthly * BigInt(MONTHS)) / 1e18} OKB)`);
console.log(`\nPlan:\n  - ${plan.join("\n  - ")}`);
if (!SEND) { console.log("\nDry run only. Re-run with --send to publish."); process.exit(0); }

const send = (label, to, sig, args, value) => {
  process.stdout.write(`${label} ... `);
  const a = ["send", to, sig, ...args.map(String), "--account", ACCOUNT, "--rpc-url", RPC, "--json"];
  if (value) a.push("--value", String(value));
  const out = JSON.parse(cast(a, { ETH_PASSWORD: pw }));
  if (out.status !== "0x1") { console.log("FAILED"); console.error(out); process.exit(1); }
  console.log(out.transactionHash);
  return out;
};

if (!opened) send("open container", OPENER, "open(address,uint256)", [PROCESSOR, CIRCUIT_ID], fee);
for (let i = start; i < chunks.length; i++) {
  if (i === 0) send(`putFile chunk 0/${chunks.length - 1}`, REGISTRY, "putFile(address,string,string,bytes32,bytes)", [container, PATH, TYPE, sha, hex(chunks[0])]);
  else send(`appendChunk ${i}/${chunks.length - 1}`, REGISTRY, "appendChunk(address,string,uint256,bytes)", [container, PATH, i, hex(chunks[i])]);
}
send("setFallback", REGISTRY, "setFallback(address,string)", [container, PATH]);
if (!live) send(`bind ${NAME}`, BINDING, "bind(string,address,uint256)", [NAME, container, MONTHS], monthly * BigInt(MONTHS));

// verify
const fi = cast(["call", REGISTRY, "fileInfo(address,string)(uint32,string,bytes32,uint40,uint256)", container, PATH, "--rpc-url", RPC]).split("\n").map((l) => l.split(" [")[0].trim().replace(/^"|"$/g, ""));
const ok = Number(fi[0]) === data.length && fi[2].toLowerCase() === sha.toLowerCase() && Number(fi[4]) === chunks.length;
console.log(`\nVerify     size ${fi[0]}  chunks ${fi[4]}  sha ${ok ? "match" : "MISMATCH"}`);
console.log(`Live name  ${call(BINDING, "isLive(string,address)(bool)", NAME, container)}`);
console.log(`\nOpen it:   https://1-2-474.tapekit.org/`);
