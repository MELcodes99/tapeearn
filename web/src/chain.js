import { JsonRpcProvider, FallbackProvider, BrowserProvider, Contract, Interface, formatUnits, parseUnits, keccak256, toUtf8Bytes, getAddress } from "ethers";

export const CONFIG = {
  chainId: 196,
  chainHex: "0xc4",
  chainName: "X Layer",
  rpcs: ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"],
  explorer: "https://www.oklink.com/xlayer",
  processor: "0xDd3F87Ef37e0CA4f04431eB70D8Ecb9227f4e82f",
  circuitId: 1,
  circuitAddress: "1.2.474",
  netlistHash: "0x7bbb2becbd6d9c5cca90ee57bf2be4459fbac7e1d72407fbebd149c0e6e9a338",
  factory: "0x1f09daefa827f02cbb40967cc91b259763760761",
  escrow: "0x9334D4ae1eF85cA558395e9332cC78201cA29c2b",
  profiles: "0x46598F87C93fA1630C824DeEd55eC7E67D08a3A8",
  token: "0x779Ded0c9e1022225f8E0630b35a9b54bE713736",
  tokenSymbol: "USDT0",
  tokenDecimals: 6,
  feeBps: 250,
  dewebName: "1.2.474.tape",
  dewebUrl: "https://1-2-474.tapekit.org/",
  container: "0x407703376462aE6F4B929B52406757325B69918e",
  siteRegistry: "0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6",
};
export const ON_CHAIN_COPY = /(^|\.)tapekit\.org$/i.test(location.hostname) || location.protocol === "tape:";

export const INPUT_NAMES = ["funded", "deadlinePassed", "quorumMet", "splitValid", "notSettled", "expired", "fallbackIsShare", "hasVotedEntries"];
export const OUTPUT_NAMES = ["PAY_WINNERS", "REFUND", "SHARE_AMONG_VOTED"];
export const OUTCOMES = ["Open", "Paid to winners", "Refunded", "Shared among voted"];

const ESCROW_ABI = [
  "function bountyCount() view returns (uint256)",
  "function getBounty(uint256) view returns (tuple(address sponsor,uint256 amount,uint64 submissionDeadline,uint64 judgingDeadline,uint16 quorum,uint16 votesCast,bool fallbackIsShare,bool unfilledToWinners,uint8 outcome,string metadataURI))",
  "function getPrizes(uint256) view returns (uint256[])",
  "function getJudges(uint256) view returns (address[])",
  "function getEntries(uint256) view returns (tuple(address submitter,uint64 submittedAt,uint256 points,bytes32 contentHash,string contentURI)[])",
  "function getWinners(uint256) view returns (uint256[])",
  "function circuitDecision(uint256) view returns (uint8 inputs, uint8 outputs)",
  "function claimable(address) view returns (uint256)",
  "function hasVoted(uint256,address) view returns (bool)",
  "function isJudge(uint256,address) view returns (bool)",
  "function hasSubmitted(uint256,address) view returns (bool)",
  "function createBounty(tuple(uint256[] prizes,address[] judges,uint16 quorum,uint64 submissionDeadline,uint64 judgingDeadline,bool fallbackIsShare,bool unfilledToWinners,string metadataURI) p) returns (uint256)",
  "function submit(uint256 id, bytes32 contentHash, string contentURI) returns (uint256)",
  "function vote(uint256 id, uint256[] ranking)",
  "function settle(uint256 id)",
  "function claim()",
  "event BountyCreated(uint256 indexed id, address indexed sponsor, uint256 amount, uint256 winners, uint256 judges, uint16 quorum, uint64 submissionDeadline, uint64 judgingDeadline, bool fallbackIsShare, bool unfilledToWinners, string metadataURI)",
  "error BadConfig()", "error BadPrizes()", "error BadJudges()", "error BadDeadlines()", "error UnknownBounty()",
  "error SubmissionsClosed()", "error NotEligible()", "error AlreadySubmitted()", "error TooManyEntries()",
  "error NotJudge()", "error AlreadyVoted()", "error NotJudgingPhase()", "error AlreadySettled()", "error BadRanking()",
  "error CircuitChanged()", "error RulesNotMet(uint8 inputs, uint8 outputs)", "error NothingToClaim()", "error TransferFailed()",
];
const PROCESSOR_ABI = [
  "function netlist(uint256) view returns (bytes)",
  "function eval(uint256, bytes) view returns (bytes)",
];
const TOKEN_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
];
const PROFILES_ABI = [
  "function getProfile(address) view returns (tuple(string name,string bio,string avatar,string links,uint8 role,uint64 createdAt,uint64 updatedAt))",
  "function hasProfile(address) view returns (bool)",
  "function memberCount() view returns (uint256)",
  "function setProfile(string name, string bio, string avatar, string links, uint8 role)",
  "error BadRole()", "error TooLong()", "error EmptyName()",
];

const ERR_TEXT = {
  BadPrizes: "Prize slots must be between 1 and 10, each above zero.",
  BadJudges: "Check the judges: no duplicates, and quorum between 1 and the number of judges.",
  BadDeadlines: "The submission deadline must be in the future and before the judging deadline.",
  SubmissionsClosed: "Submissions for this bounty are closed.",
  NotEligible: "The sponsor and judges cannot submit to their own bounty.",
  AlreadySubmitted: "This wallet already has an entry in this bounty.",
  TooManyEntries: "This bounty has reached the maximum of 100 entries.",
  NotJudge: "Only the named judges can vote.",
  AlreadyVoted: "This judge has already voted.",
  NotJudgingPhase: "Voting is only open between the submission deadline and the judging deadline.",
  AlreadySettled: "This bounty is already settled.",
  BadRanking: "Rank each entry at most once, up to one entry per prize slot.",
  CircuitChanged: "The circuit no longer matches the pinned netlist. Settlement is blocked.",
  RulesNotMet: "The circuit does not allow any payout path yet.",
  NothingToClaim: "There is nothing to claim for this wallet.",
  TransferFailed: "The token transfer failed. Check your USDT0 balance and allowance.",
  BadRole: "Pick a role.",
  TooLong: "One of the fields is too long.",
  EmptyName: "Add a display name.",
};

const providers = CONFIG.rpcs.map((u) => new JsonRpcProvider(u, CONFIG.chainId, { staticNetwork: true, batchMaxCount: 1 }));
export const reader = new FallbackProvider(providers.map((p, i) => ({ provider: p, priority: i + 1, stallTimeout: 2500 })), CONFIG.chainId, { quorum: 1 });

export const escrowR = new Contract(CONFIG.escrow, ESCROW_ABI, reader);
export const processorR = new Contract(CONFIG.processor, PROCESSOR_ABI, reader);
export const tokenR = new Contract(CONFIG.token, TOKEN_ABI, reader);
export const profilesR = CONFIG.profiles ? new Contract(CONFIG.profiles, PROFILES_ABI, reader) : null;

export const iface = new Interface([...ESCROW_ABI, ...PROFILES_ABI]);

// ------------------------------------------------------------ formatting

export const fmtAmt = (v, dp = 2) => {
  const n = Number(formatUnits(v ?? 0n, CONFIG.tokenDecimals));
  return n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
};
export const toUnits = (s) => parseUnits(String(s || "0"), CONFIG.tokenDecimals);
export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const addrUrl = (a) => `${CONFIG.explorer}/address/${a}`;
export const txUrl = (h) => `${CONFIG.explorer}/tx/${h}`;
export const hashText = (s) => keccak256(toUtf8Bytes(s));
export const checksum = (a) => { try { return getAddress(a); } catch { return null; } };

export function parseMeta(s) {
  try { const m = JSON.parse(s); if (m && typeof m === "object") return m; } catch {}
  return { title: s || "Untitled bounty" };
}
export function parseEntry(s) {
  try { const m = JSON.parse(s); if (m && typeof m === "object") return m; } catch {}
  return { url: s };
}

export function explainError(e) {
  const data = e?.data || e?.info?.error?.data || e?.error?.data || e?.revert?.data;
  if (e?.revert?.name) return ERR_TEXT[e.revert.name] || e.revert.name;
  if (typeof data === "string" && data.startsWith("0x")) {
    try { const p = iface.parseError(data); if (p) return ERR_TEXT[p.name] || p.name; } catch {}
  }
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001) return "Request rejected in your wallet.";
  return e?.shortMessage || e?.reason || e?.message || "Something went wrong.";
}

// ------------------------------------------------------------ wallet session

const listeners = new Set();
export const session = { address: null, signer: null, provider: null, profile: null };
export const onSession = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => { try { fn(session); } catch (e) { console.error(e); } });

export function injected() {
  const out = [];
  if (window.okxwallet) out.push({ id: "okx", name: "OKX Wallet", eth: window.okxwallet });
  if (window.ethereum && window.ethereum !== window.okxwallet) {
    const e = window.ethereum;
    out.push({ id: "injected", name: e.isMetaMask ? "MetaMask" : e.isRabby ? "Rabby" : "Browser wallet", eth: e });
  }
  return out;
}

async function ensureChain(eth) {
  const current = await eth.request({ method: "eth_chainId" });
  if (current?.toLowerCase() === CONFIG.chainHex) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CONFIG.chainHex }] });
  } catch (err) {
    if (err?.code === 4902 || /unrecognized|not added/i.test(err?.message || "")) {
      await eth.request({ method: "wallet_addEthereumChain", params: [{
        chainId: CONFIG.chainHex, chainName: CONFIG.chainName,
        nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
        rpcUrls: [CONFIG.rpcs[0]], blockExplorerUrls: [CONFIG.explorer],
      }] });
    } else throw err;
  }
}

let activeEth = null;
async function attach(eth, address) {
  activeEth = eth;
  session.provider = new BrowserProvider(eth, "any");
  session.address = checksum(address);
  session.signer = await session.provider.getSigner(session.address);
  session.profile = await loadProfile(session.address).catch(() => null);
  try { localStorage.setItem("te.wallet", eth === window.okxwallet ? "okx" : "injected"); } catch {}
  emit();
}

export async function connect(walletId) {
  const w = injected().find((x) => x.id === walletId) || injected()[0];
  if (!w) throw new Error("No wallet found. Install OKX Wallet or MetaMask, then reload this page.");
  const [address] = await w.eth.request({ method: "eth_requestAccounts" });
  await ensureChain(w.eth);
  if (!w.eth.__te) {
    w.eth.__te = true;
    w.eth.on?.("accountsChanged", (accs) => { if (activeEth !== w.eth) return; accs?.[0] ? attach(w.eth, accs[0]) : disconnect(); });
    w.eth.on?.("chainChanged", () => { if (activeEth === w.eth && session.address) attach(w.eth, session.address); });
  }
  await attach(w.eth, address);
  return session;
}

export function disconnect() {
  Object.assign(session, { address: null, signer: null, provider: null, profile: null });
  activeEth = null;
  try { localStorage.removeItem("te.wallet"); } catch {}
  emit();
}

export async function restore() {
  let id = null;
  try { id = localStorage.getItem("te.wallet"); } catch {}
  if (!id) return;
  const w = injected().find((x) => x.id === id);
  if (!w) return;
  try {
    const accs = await w.eth.request({ method: "eth_accounts" });
    if (accs?.[0]) {
      if (!w.eth.__te) {
        w.eth.__te = true;
        w.eth.on?.("accountsChanged", (a) => { if (activeEth !== w.eth) return; a?.[0] ? attach(w.eth, a[0]) : disconnect(); });
      }
      await attach(w.eth, accs[0]);
    }
  } catch {}
}

export async function refreshProfile() {
  if (!session.address) return;
  session.profile = await loadProfile(session.address).catch(() => null);
  emit();
}

async function writer(addr, abi) {
  if (!session.signer) throw new Error("Connect a wallet first.");
  await ensureChain(activeEth);
  return new Contract(addr, abi, session.signer);
}
export const escrowW = () => writer(CONFIG.escrow, ESCROW_ABI);
export const tokenW = () => writer(CONFIG.token, TOKEN_ABI);
export const profilesW = () => { if (!CONFIG.profiles) throw new Error("Profiles contract is not configured yet."); return writer(CONFIG.profiles, PROFILES_ABI); };

// ------------------------------------------------------------ reads with a small cache

const cache = new Map();
function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fn().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
}
export const bust = (prefix = "") => { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); };

export async function loadProfile(address) {
  if (!profilesR || !address) return null;
  return cached(`pf:${address.toLowerCase()}`, 30_000, async () => {
    const p = await profilesR.getProfile(address);
    if (!p.createdAt) return null;
    return { name: p.name, bio: p.bio, avatar: p.avatar, links: p.links, role: Number(p.role), createdAt: Number(p.createdAt), updatedAt: Number(p.updatedAt) };
  });
}

export async function loadProfiles(addresses) {
  const uniq = [...new Set(addresses.filter(Boolean).map((a) => a.toLowerCase()))];
  const out = {};
  await Promise.all(uniq.map(async (a) => { out[a] = await loadProfile(a).catch(() => null); }));
  return out;
}

export function phaseOf(b, now = Date.now() / 1000) {
  if (b.outcome !== 0) return "settled";
  if (now <= b.submissionDeadline) return "open";
  if (now <= b.judgingDeadline) return "judging";
  return "expired";
}

function shapeBounty(id, raw) {
  return {
    id,
    sponsor: raw.sponsor,
    amount: raw.amount,
    submissionDeadline: Number(raw.submissionDeadline),
    judgingDeadline: Number(raw.judgingDeadline),
    quorum: Number(raw.quorum),
    votesCast: Number(raw.votesCast),
    fallbackIsShare: raw.fallbackIsShare,
    unfilledToWinners: raw.unfilledToWinners,
    outcome: Number(raw.outcome),
    meta: parseMeta(raw.metadataURI),
  };
}

export async function loadBounty(id, fresh = false) {
  if (fresh) bust(`b:${id}`);
  return cached(`b:${id}`, 15_000, async () => {
    const [raw, prizes, judges, entries, winners, decision] = await Promise.all([
      escrowR.getBounty(id), escrowR.getPrizes(id), escrowR.getJudges(id), escrowR.getEntries(id), escrowR.getWinners(id), escrowR.circuitDecision(id),
    ]);
    const b = shapeBounty(id, raw);
    b.prizes = prizes.map((x) => x);
    b.judges = judges.map((x) => x);
    b.entries = entries.map((e, i) => ({ id: i, submitter: e.submitter, submittedAt: Number(e.submittedAt), points: Number(e.points), contentHash: e.contentHash, content: parseEntry(e.contentURI) }));
    b.winners = winners.map((x) => Number(x));
    b.inputs = Number(decision.inputs);
    b.outputs = Number(decision.outputs);
    b.phase = phaseOf(b);
    return b;
  });
}

// Public RPCs drop requests under load; retry a few times before giving up.
export async function withRetry(fn, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 600 * (i + 1))); }
  }
  throw err;
}

export async function loadAllBounties(fresh = false) {
  if (fresh) bust("all");
  return cached("all", 15_000, async () => {
    const n = Number(await escrowR.bountyCount());
    const ids = Array.from({ length: n }, (_, i) => n - 1 - i);
    const out = [];
    for (let i = 0; i < ids.length; i += 8) {
      const chunk = await Promise.all(ids.slice(i, i + 8).map(async (id) => {
        const [raw, prizes, entries] = await Promise.all([escrowR.getBounty(id), escrowR.getPrizes(id), escrowR.getEntries(id)]);
        const b = shapeBounty(id, raw);
        b.slots = prizes.length;
        b.entryCount = entries.length;
        b.entrants = entries.map((e) => e.submitter);
        b.phase = phaseOf(b);
        return b;
      }));
      out.push(...chunk);
    }
    return out;
  });
}

export async function loadStats() {
  return cached("stats", 20_000, async () => {
    const [count, escrowed, nl] = await Promise.all([
      escrowR.bountyCount(),
      tokenR.balanceOf(CONFIG.escrow),
      processorR.netlist(CONFIG.circuitId),
    ]);
    const members = profilesR ? await profilesR.memberCount().catch(() => null) : null;
    return { bounties: Number(count), escrowed, gates: (nl.length - 2) / 2 / 7, netlist: nl, members: members == null ? null : Number(members) };
  });
}

export async function evalCircuit(inputByte) {
  const hex = "0x" + inputByte.toString(16).padStart(2, "0");
  const out = await processorR.eval(CONFIG.circuitId, hex);
  return out && out.length > 2 ? parseInt(out.slice(2, 4), 16) : 0;
}

/** Sends a tx, reports progress, waits for 1 confirmation. */
export async function sendTx(label, fn, notify) {
  notify?.({ kind: "pending", label, text: "Confirm in your wallet" });
  const tx = await fn();
  notify?.({ kind: "pending", label, text: "Waiting for confirmation", hash: tx.hash });
  const rc = await tx.wait();
  if (rc.status !== 1) throw new Error("Transaction reverted.");
  notify?.({ kind: "done", label, text: "Confirmed", hash: tx.hash });
  return rc;
}
