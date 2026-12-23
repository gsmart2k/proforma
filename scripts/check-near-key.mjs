// Asks NEAR Intents for prices only (dry quotes). Nothing is signed or sent.
// The key is read from .env and never printed.
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const API = process.env.NEAR_API ?? "https://1click.chaindefuser.com";
const USDT = "nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near";
const USDC = "nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near";
const TEN_DOLLARS = "10" + "0".repeat(18); // both tokens have 18 decimals on BNB Chain
const PRIVATE = "CONFIDENTIAL_INTENTS";

const line = readFileSync(new URL("../.env", import.meta.url), "utf8")
  .split("\n").find((row) => row.startsWith("NEAR_INTENTS_KEY="));
const key = line?.slice("NEAR_INTENTS_KEY=".length).trim();
if (!key) {
  console.log("No key saved yet.");
  process.exit(1);
}

const wallet = () => "0x" + randomBytes(20).toString("hex");
const payer = wallet();
const supplier = wallet();

async function quote(changes) {
  const body = {
    dry: true,
    swapType: "EXACT_INPUT",
    slippageTolerance: 100,
    originAsset: USDC,
    depositType: "ORIGIN_CHAIN",
    destinationAsset: USDT,
    amount: TEN_DOLLARS,
    recipient: supplier,
    recipientType: "DESTINATION_CHAIN",
    refundTo: payer,
    refundType: "ORIGIN_CHAIN",
    deadline: new Date(Date.now() + 3_600_000).toISOString(),
    ...changes,
  };
  const response = await fetch(`${API}/v0/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const answer = await response.json().catch(() => ({}));
  if (answer.quote) return { ok: true, text: `works: $10 in, $${answer.quote.amountOutFormatted} out` };
  const why = [].concat(answer.message ?? "no reason given").join("; ").replaceAll(key, "[key]");
  return { ok: false, text: `refused (${response.status}): ${why}` };
}

const checks = [
  ["Ordinary swap", {}],
  ["Private swap, basic", { confidentiality: "basic" }],
  ["Private swap, advanced", { confidentiality: "advanced" }],
  ["Top up a private balance", { originAsset: USDT, recipient: payer, recipientType: PRIVATE }],
  ["Pay from private to private", {
    originAsset: USDT, depositType: PRIVATE, refundType: PRIVATE, recipientType: PRIVATE }],
  ["Cash out from private", { originAsset: USDT, depositType: PRIVATE, refundType: PRIVATE }],
];

console.log(`NEAR Intents key check, ${new Date().toISOString()}\n`);
const passed = [];
for (const [name, changes] of checks) {
  const result = await quote(changes).catch((error) => ({ ok: false, text: `no answer: ${error.message}` }));
  passed.push(result.ok);
  console.log(`${result.ok ? "YES" : "NO "}  ${name}\n     ${result.text}`);
}

const [ordinary, ...rest] = passed;
console.log("\n" + (
  !ordinary ? "RESULT: the ordinary swap failed too, so the key or the connection needs a look."
  : rest.every(Boolean) ? "RESULT: private payments are ON."
  : rest.some(Boolean) ? "RESULT: some private features work and some don't."
  : "RESULT: the ordinary swap works, but private payments are not switched on yet."));
