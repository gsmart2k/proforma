// Tries the real signing steps with a brand new, empty wallet. Nothing is submitted and no money can move.
// Writes signing-check.txt. The key is never printed.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { askContract, nearEngine } from "../server/near.mjs";
import { ASSETS } from "../shared/assets.mjs";
import { problemWithPayment, signInMessage, signed } from "../shared/intents.mjs";

const file = (name) => fileURLToPath(new URL("../" + name, import.meta.url));
const lines = [`Signing check, ${new Date().toISOString()}`, ""];
const say = (text) => { lines.push(text); console.log(text); };
let failed = 0;
async function step(name, work) {
  try {
    const note = await work();
    say(`YES  ${name}${note ? `\n     ${note}` : ""}`);
  } catch (error) {
    failed += 1;
    say(`NO   ${name}\n     ${error.message}`);
  }
}

try {
  process.loadEnvFile(file(".env"));
} catch { /* handled below */ }
const key = process.env.NEAR_INTENTS_KEY;
if (!key) {
  say("No key saved yet. Run check-near-key first.");
  process.exit(1);
}

const near = nearEngine({ key, api: process.env.NEAR_API });
const payer = privateKeyToAccount(generatePrivateKey());
const supplier = privateKeyToAccount(generatePrivateKey()).address.toLowerCase();
const me = payer.address.toLowerCase();
const amount = "1" + "0".repeat(18);
let quote, session;

await step("Open a private payment", async () => {
  quote = await near.quote({ kind: "pay", coin: "USDT", amount, from: me, to: supplier });
  return `in ${quote.amountIn}, out ${quote.amountOut}, address ${quote.depositAddress}`;
});
if (quote) await step("Get the message to sign, and check it", async () => {
  const { payload } = await near.intent({ depositAddress: quote.depositAddress, signer: me });
  say("     message: " + payload);
  const problem = problemWithPayment(payload, { signer: me, depositAddress: quote.depositAddress, assetId: ASSETS.USDT.id, amount });
  if (problem) throw new Error("our safety check refused it: " + problem);
});
if (quote) await step("Read the payment's status", async () => {
  const { state, kind, coin, from, to } = await near.status(quote.depositAddress);
  return `${state}, ${kind}, ${coin}, wallets match: ${from === me && to === supplier}`;
});
await step("Sign in with a wallet", async () => {
  const salt = await near.salt();
  const payload = signInMessage(me, salt);
  const signedData = signed(payload, await payer.signMessage({ message: payload }));
  try {
    session = await near.signIn({ signedData });
  } catch (error) {
    const reason = await askContract("simulate_intents", { signed: [signedData] })
      .then((answer) => "the contract accepts it: " + JSON.stringify(answer).slice(0, 300), (problem) => problem.message);
    throw new Error(`${error.message}\n     salt ${salt}. Asked the contract why: ${reason}`);
  }
  if (!session.accessToken) throw new Error("no session came back");
  return `salt ${salt}`;
});
if (session?.accessToken) {
  await step("Read a private balance", async () => JSON.stringify(await near.balances(session.accessToken)));
  await step("Stay signed in", async () => {
    const { accessToken } = await near.refresh(session);
    if (!accessToken) throw new Error("no session came back");
  });
}
say(`\nRESULT: ${failed ? `${failed} step${failed > 1 ? "s" : ""} need a look.` : "every signing step works. Ready for a real $1 payment."}`);
writeFileSync(file("signing-check.txt"), lines.join("\n") + "\n");
