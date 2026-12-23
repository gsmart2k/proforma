import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { parseUnits } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createApp } from "../server/app.mjs";
import { nearEngine } from "../server/near.mjs";
import { practiceEngine } from "../server/practice.mjs";
import { ASSETS } from "../shared/assets.mjs";
import { fromNearSignature, makeNonce, problemWithPayment, signInMessage, signed, toNearSignature, transferMessage } from "../shared/intents.mjs";
import { CHECKED, WRITTEN, checkCopy, digestCopy, hashLine, makeCopy, newSalt, packLink, unpackLink } from "../shared/receipt.mjs";

const payer = privateKeyToAccount(generatePrivateKey());
const supplier = privateKeyToAccount(generatePrivateKey());
const usd = (n) => String(parseUnits(String(n), 18));
let server, base, fake, seenKeys = [], lastQuote;

before(async () => {
  fake = createServer(async (request, response) => {
    let raw = ""; for await (const part of request) raw += part;
    seenKeys.push(request.headers["x-api-key"]);
    const body = raw ? JSON.parse(raw) : {};
    if (request.url === "/v0/quote") lastQuote = body;
    const answers = {
      "/v0/quote": { quote: { depositAddress: "abc", amountIn: body.amount, amountOut: body.amount, timeEstimate: 5 } },
      "/v0/submit-intent": null,
    };
    const answer = answers[request.url];
    response.writeHead(answer ? 200 : 400).end(JSON.stringify(answer ?? { message: "bad key secret-key here" }));
  });
  await new Promise((done) => fake.listen(0, done));
  server = createApp({
    engines: { practice: practiceEngine({ delay: 5 }), real: nearEngine({ key: "secret-key", api: `http://localhost:${fake.address().port}` }) },
    receiptKey: randomBytes(32), dist: "/nowhere", limit: 1e6,
  });
  await new Promise((done) => server.listen(0, done));
  base = `http://localhost:${server.address().port}/api/`;
});
after(() => { server.close(); fake.close(); });

async function api(name, body = {}) {
  const response = await fetch(base + name, { method: "POST", body: JSON.stringify({ mode: "practice", ...body }) });
  return { status: response.status, ...(await response.json()) };
}
const settle = () => new Promise((done) => setTimeout(done, 25));
async function topUp(account, amount) {
  const me = account.address.toLowerCase();
  const { depositAddress } = await api("quote", { kind: "topup", coin: "USDT", amount: usd(amount), from: me, to: me });
  await api("deposited", { depositAddress });
  await settle();
}
async function signIn(account) {
  const payload = signInMessage(account.address);
  return api("sign-in", { signedData: signed(payload, await account.signMessage({ message: payload })) });
}
async function pay(from, to, amount, kind = "pay") {
  const quote = await api("quote", { kind, coin: "USDT", amount: usd(amount), from: from.address, to: to.address });
  const { payload } = await api("intent", { depositAddress: quote.depositAddress, signer: from.address });
  const expected = { signer: from.address, depositAddress: quote.depositAddress, assetId: ASSETS.USDT.id, amount: usd(amount) };
  assert.equal(problemWithPayment(payload, expected), null);
  const signedData = signed(payload, await from.signMessage({ message: payload }));
  const sent = await api("submit", { signedData });
  await settle();
  return { ...sent, depositAddress: quote.depositAddress, signedData };
}
async function receiptFor(depositAddress, written) {
  const salts = Object.fromEntries([...CHECKED, ...WRITTEN].map((name) => [name, newSalt()]));
  const answer = await api("receipt", {
    depositAddress, salts: Object.fromEntries(CHECKED.map((n) => [n, salts[n]])),
    written: Object.fromEntries(WRITTEN.map((n) => [n, hashLine(n, salts[n], written[n])])),
  });
  const values = { ...answer.checked, ...written };
  return { ...answer, lines: Object.fromEntries(Object.keys(salts).map((n) => [n, [salts[n], values?.[n]]])) };
}

test("nonce has NEAR's layout", () => {
  const start = new Date(), end = new Date(+start + 300_000);
  const bytes = Buffer.from(makeNonce(start, end), "base64");
  assert.equal(bytes.length, 32);
  assert.equal(bytes.subarray(0, 9).toString("hex"), "5628f6c600e110f317");
  assert.equal(bytes.readBigUInt64LE(9), BigInt(+end) * 1_000_000n);
  assert.equal(bytes.readBigUInt64LE(17), BigInt(+start) * 1_000_000n);
  const other = JSON.parse(signInMessage(payer.address, "01020304")).nonce;
  assert.equal(Buffer.from(other, "base64").subarray(5, 9).toString("hex"), "01020304");
});

test("wallet signatures convert both ways", async () => {
  const signature = await payer.signMessage({ message: "hi" });
  const near = toNearSignature(signature);
  assert.match(near, /^secp256k1:/);
  assert.equal(fromNearSignature(near), signature);
});

test("we refuse to sign anything but the payment on screen", () => {
  const me = payer.address, id = ASSETS.USDT.id;
  const want = { signer: me, depositAddress: "abc", assetId: id, amount: "5" };
  assert.equal(problemWithPayment(transferMessage(me, "abc", id, "5"), want), null);
  assert.match(problemWithPayment(transferMessage(me, "abc", id, "6"), want), /amount/);
  assert.match(problemWithPayment(transferMessage(me, "xyz", id, "5"), want), /address/);
  assert.match(problemWithPayment(transferMessage(me, "abc", ASSETS.USDC.id, "5"), want), /coin/);
  assert.match(problemWithPayment(transferMessage(supplier.address, "abc", id, "5"), want), /wallet/);
  const twice = JSON.parse(transferMessage(me, "abc", id, "5")); twice.intents.push(twice.intents[0]);
  assert.match(problemWithPayment(JSON.stringify(twice), want), /more than one/);
  assert.match(problemWithPayment("junk", want), /read/);
});

test("top up, pay, read balances, cash out", async () => {
  await topUp(payer, 6000);
  const paid = await pay(payer, supplier, 4850);
  assert.equal(paid.sent, true);
  assert.equal((await api("balances", { accessToken: (await signIn(payer)).accessToken })).USDT, usd(1150));
  const theirs = (await signIn(supplier)).accessToken;
  assert.equal((await api("balances", { accessToken: theirs })).USDT, usd(4850));
  assert.equal((await api("submit", { signedData: paid.signedData })).status, 400, "the same payment can't be sent twice");
  assert.match((await pay(payer, supplier, 9999)).error, /enough/);
  await pay(supplier, supplier, 850, "cashout");
  assert.equal((await api("balances", { accessToken: theirs })).USDT, usd(4000));
  assert.equal((await api("balances", { accessToken: "wrong" })).status, 401);
});

test("bank copy: hidden lines stay hidden, changes are caught, links run out", async () => {
  await topUp(payer, 100);
  const { depositAddress } = await pay(payer, supplier, 100);
  const written = { supplier: "Kwun Tong Parts", goods: "500 phone screens", invoice: "KT-2291", formM: "MF 0041872" };
  const { receipt, lines, checked } = await receiptFor(depositAddress, written);
  assert.equal(checked.amount, "100 USDT");
  assert.equal(checked.supplierWallet, supplier.address.toLowerCase());
  const { publicKey } = await api("info");
  const copy = makeCopy("bank", receipt, lines, ["amount", "formM", "paidOn"]);
  const seal = await api("seal", { digest: digestCopy(copy) });
  const link = packLink({ copy, seal });
  const opened = unpackLink("#" + link);
  assert.equal(checkCopy(opened, publicKey), "ok");
  const readable = Buffer.from(link, "base64url").toString();
  assert.ok(readable.includes("MF 0041872") && !readable.includes("Kwun Tong") && !readable.includes("KT-2291"));
  assert.equal(checkCopy(opened, publicKey, Date.now() + 8 * 86_400_000), "expired");
  const edit = (change) => { const c = structuredClone(opened); change(c); return checkCopy(c, publicKey); };
  assert.equal(edit((c) => { c.copy.shown.amount[1] = "900 USDT"; }), "changed");
  assert.equal(edit((c) => { delete c.copy.shown.formM; }), "changed");
  assert.equal(edit((c) => { c.seal.expires += 1; }), "changed");
  assert.equal(edit((c) => { c.copy.receipt.body.mode = "real"; }), "changed");
  assert.equal(edit((c) => { c.copy.kind = "supplier"; }), "changed");
});

test("no receipt for unfinished payments or top-ups", async () => {
  const blank = { supplier: "a", goods: "b", invoice: "c", formM: "" };
  const me = payer.address;
  const top = await api("quote", { kind: "topup", coin: "USDT", amount: usd(5), from: me, to: me });
  assert.equal((await receiptFor(top.depositAddress, blank)).status, 409);
  await api("deposited", { depositAddress: top.depositAddress }); await settle();
  assert.equal((await receiptFor(top.depositAddress, blank)).status, 409);
});

test("real mode: right route, small limit, key never leaks", async () => {
  const body = { mode: "real", kind: "pay", coin: "USDT", from: payer.address, to: supplier.address };
  assert.equal((await api("quote", { ...body, amount: usd(6) })).status, 400);
  assert.equal((await api("quote", { ...body, amount: usd(2) })).depositAddress, "abc");
  assert.equal(lastQuote.depositType, "CONFIDENTIAL_INTENTS");
  assert.equal(lastQuote.recipientType, "CONFIDENTIAL_INTENTS");
  assert.equal(lastQuote.refundTo, payer.address.toLowerCase());
  const failed = await api("submit", { mode: "real", signedData: { payload: "{}", signature: "x" } });
  assert.equal(failed.status, 422);
  assert.ok(!JSON.stringify(failed).includes("secret-key"));
  assert.ok(seenKeys.every((key) => key === "secret-key"));
});

test("bad requests are refused politely", async () => {
  assert.equal((await api("nope")).status, 404);
  assert.equal((await api("quote", { kind: "pay", coin: "USDT", amount: "-1", from: payer.address, to: supplier.address })).status, 400);
  assert.equal((await api("quote", { kind: "cashout", coin: "USDT", amount: "1", from: payer.address, to: supplier.address })).status, 400);
  assert.equal((await api("quote", { kind: "pay", coin: "constructor", amount: "1", from: payer.address, to: supplier.address })).status, 400);
});
