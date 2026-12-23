// Practice payments. Same steps and the same wallet signatures as the real thing,
// but the balances live in memory and no money exists.
import { randomBytes } from "node:crypto";
import { verifyMessage } from "viem";
import { ASSETS } from "../shared/assets.mjs";
import { PRIVATE_SALT, fromNearSignature, transferMessage } from "../shared/intents.mjs";
import { Problem } from "./problem.mjs";

const HOUR = 3_600_000;

export function practiceEngine({ delay = 1500 } = {}) {
  const balances = new Map(); // "wallet coin" -> bigint
  const payments = new Map(); // deposit address -> payment
  const sessions = new Map(); // token -> { wallet, until }
  const usedNonces = new Map(); // nonce -> until

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, value] of sessions) if (value.until < now) sessions.delete(key);
    for (const [key, until] of usedNonces) if (until < now) usedNonces.delete(key);
    for (const [key, value] of payments) if (value.made + 24 * HOUR < now) payments.delete(key);
  }, HOUR);
  sweep.unref();

  const balance = (wallet, coin) => balances.get(`${wallet} ${coin}`) ?? 0n;
  const add = (wallet, coin, amount) => balances.set(`${wallet} ${coin}`, balance(wallet, coin) + amount);

  function find(depositAddress) {
    const payment = payments.get(depositAddress);
    if (!payment) throw new Problem(404, "We can't find that practice payment. Practice money resets when the app restarts.");
    return payment;
  }

  async function openSigned(signedData) {
    let data;
    try {
      data = JSON.parse(signedData.payload);
      const ok = await verifyMessage({
        address: data.signer_id, message: signedData.payload, signature: fromNearSignature(signedData.signature),
      });
      if (!ok) throw new Error();
    } catch {
      throw new Problem(400, "That signature doesn't match the wallet.");
    }
    if (!(Date.parse(data.deadline) > Date.now())) throw new Problem(400, "That took too long. Please try again.");
    if (usedNonces.has(data.nonce)) throw new Problem(400, "That was already sent.");
    usedNonces.set(data.nonce, Date.now() + HOUR);
    return data;
  }

  function finish(payment) {
    payment.state = "PROCESSING";
    setTimeout(() => {
      if (payment.kind !== "cashout") add(payment.to, payment.coin, BigInt(payment.amount));
      payment.state = "SUCCESS";
      payment.updatedAt = new Date().toISOString();
    }, delay);
  }

  const newSession = (wallet) => {
    const token = randomBytes(24).toString("base64url");
    sessions.set(token, { wallet, until: Date.now() + HOUR * 24 });
    return { accessToken: token, refreshToken: token, expiresIn: 86_400 };
  };

  return {
    async quote({ kind, coin, amount, from, to }) {
      if (payments.size > 20_000) throw new Problem(503, "Practice mode is busy. Try again later.");
      const depositAddress = randomBytes(32).toString("hex");
      payments.set(depositAddress, {
        kind, coin, amount, from, to, state: "PENDING_DEPOSIT", made: Date.now(), updatedAt: new Date().toISOString(),
      });
      return { depositAddress, amountIn: amount, amountOut: amount, seconds: 2, deadline: null };
    },
    async intent({ depositAddress, signer }) {
      const payment = find(depositAddress);
      if (payment.from !== signer) throw new Problem(400, "That payment belongs to a different wallet.");
      return { payload: transferMessage(signer, depositAddress, ASSETS[payment.coin].id, payment.amount) };
    },
    async submit({ signedData }) {
      const data = await openSigned(signedData);
      const step = data.intents?.[0];
      const payment = find(step?.receiver_id);
      if (payment.kind === "topup" || payment.from !== data.signer_id) throw new Problem(400, "That payment belongs to a different wallet.");
      if (payment.state !== "PENDING_DEPOSIT") throw new Problem(400, "That was already sent.");
      if (step.tokens?.[ASSETS[payment.coin].id] !== payment.amount) throw new Problem(400, "The amount doesn't match.");
      if (balance(payment.from, payment.coin) < BigInt(payment.amount)) throw new Problem(400, "There isn't enough in your private balance.");
      add(payment.from, payment.coin, -BigInt(payment.amount));
      finish(payment);
      return { sent: true };
    },
    async deposited({ depositAddress }) {
      const payment = find(depositAddress);
      if (payment.kind !== "topup" || payment.state !== "PENDING_DEPOSIT") throw new Problem(400, "That was already sent.");
      finish(payment);
      return { sent: true };
    },
    async status(depositAddress) {
      const { state, updatedAt, kind, coin, from, to, amount } = find(depositAddress);
      return { state, updatedAt, kind, coin, from, to, amountOut: state === "SUCCESS" ? amount : null };
    },
    salt: async () => PRIVATE_SALT,
    async signIn({ signedData }) {
      const data = await openSigned(signedData);
      if (data.intents?.length !== 0) throw new Problem(400, "That isn't a sign-in message.");
      return newSession(data.signer_id);
    },
    async refresh({ refreshToken }) {
      const session = sessions.get(refreshToken);
      if (!session) throw new Problem(401, "Please sign in again.");
      return newSession(session.wallet);
    },
    async balances(token) {
      const session = sessions.get(token);
      if (!session || session.until < Date.now()) throw new Problem(401, "Please sign in again.");
      return Object.fromEntries(Object.keys(ASSETS).map((coin) => [coin, String(balance(session.wallet, coin))]));
    },
  };
}
