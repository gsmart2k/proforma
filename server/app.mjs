// The API. It passes requests to a payment engine and seals receipts.
// It has no database and never logs a request.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { formatUnits, isAddress } from "viem";
import { ASSETS, DECIMALS } from "../shared/assets.mjs";
import { CHECKED, LINES, WRITTEN, hashLine, publicKeyOf, signReceipt, signSeal } from "../shared/receipt.mjs";
import { Problem } from "./problem.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".ico": "image/x-icon",
};
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const WEEK = 7 * 24 * 3_600_000;
const HASH = /^[\w-]{43}$/;
const SALT = /^[\w-]{22}$/;

const need = (ok, message) => { if (!ok) throw new Problem(400, message); };
const wallet = (value) => {
  need(typeof value === "string" && isAddress(value, { strict: false }), "That isn't a BNB Chain wallet address.");
  return value.toLowerCase();
};
const text = (value, max = 200) => {
  need(typeof value === "string" && value.length > 0 && value.length <= max, "Something is missing from that request.");
  return value;
};
const signedData = (value) => ({
  standard: "erc191", payload: text(value?.payload, 4000), signature: text(value?.signature, 200),
});

export function createApp({ engines, receiptKey, maxReal = 5, dist, limit = 240 }) {
  const publicKey = publicKeyOf(receiptKey);
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();

  const engine = (mode) => {
    need(mode === "real" || mode === "practice", "Pick real or practice.");
    if (!engines[mode]) throw new Problem(503, "Real payments aren't switched on here.");
    return engines[mode];
  };

  const routes = {
    info: async () => ({ real: Boolean(engines.real), maxReal, publicKey }),

    async quote(body) {
      need(["topup", "pay", "cashout"].includes(body.kind), "Unknown kind of payment.");
      need(Object.hasOwn(ASSETS, body.coin), "Pick USDT or USDC.");
      need(/^[1-9]\d{0,29}$/.test(body.amount ?? ""), "Enter an amount.");
      const from = wallet(body.from);
      const to = wallet(body.to);
      need(body.kind !== "pay" || from !== to, "You can't pay yourself.");
      need(body.kind === "pay" || from === to, "Money can only move to your own wallet here.");
      if (body.mode === "real") {
        need(BigInt(body.amount) <= BigInt(maxReal) * 10n ** BigInt(DECIMALS), `While we're testing, real payments stop at ${maxReal} ${body.coin}.`);
      }
      return engine(body.mode).quote({ kind: body.kind, coin: body.coin, amount: body.amount, from, to });
    },
    intent: (body) => engine(body.mode).intent({ depositAddress: text(body.depositAddress), signer: wallet(body.signer) }),
    submit: (body) => engine(body.mode).submit({ signedData: signedData(body.signedData) }),
    deposited: (body) => engine(body.mode).deposited({
      depositAddress: text(body.depositAddress), txHash: body.mode === "real" ? text(body.txHash) : undefined,
    }),
    async status(body) {
      const { state } = await engine(body.mode).status(text(body.depositAddress));
      return { state };
    },
    salt: async (body) => ({ salt: await engine(body.mode).salt() }),
    "sign-in": (body) => engine(body.mode).signIn({ signedData: signedData(body.signedData) }),
    refresh: (body) => engine(body.mode).refresh({ refreshToken: text(body.refreshToken, 8000) }),
    balances: (body) => engine(body.mode).balances(text(body.accessToken, 8000)),

    /** Confirms the payment, then signs hashes. The invoice lines arrive already hashed. */
    async receipt(body) {
      const payment = await engine(body.mode).status(text(body.depositAddress));
      if (payment.state !== "SUCCESS") throw new Problem(409, "That payment hasn't finished yet.");
      if (payment.kind !== "pay" || !payment.amountOut || !payment.coin) throw new Problem(409, "Only supplier payments get a receipt.");
      for (const name of WRITTEN) need(HASH.test(body.written?.[name] ?? ""), "Something is missing from that receipt.");
      for (const name of CHECKED) need(SALT.test(body.salts?.[name] ?? ""), "Something is missing from that receipt.");
      const checked = {
        amount: `${formatUnits(BigInt(payment.amountOut), DECIMALS)} ${payment.coin}`,
        paidOn: payment.updatedAt.slice(0, 10),
        supplierWallet: payment.to,
        payerWallet: payment.from,
      };
      const hashes = Object.fromEntries(LINES.map((name) =>
        [name, checked[name] ? hashLine(name, body.salts[name], checked[name]) : body.written[name]]));
      const issued = new Date().toISOString().slice(0, 10);
      return { checked, receipt: signReceipt({ mode: body.mode, issued, hashes }, receiptKey) };
    },
    async seal(body) {
      need(HASH.test(body.digest ?? ""), "Something is missing from that copy.");
      return signSeal(body.digest, body.forever ? null : Date.now() + WEEK, receiptKey);
    },
  };

  function readBody(request) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const parts = [];
      request.on("data", (part) => {
        size += part.length;
        if (size > 32_000) reject(new Problem(413, "That's too big."));
        else parts.push(part);
      });
      request.on("error", reject);
      request.on("end", () => {
        try {
          const body = JSON.parse(Buffer.concat(parts).toString() || "{}");
          resolve(body && typeof body === "object" ? body : {});
        } catch {
          reject(new Problem(400, "We couldn't read that."));
        }
      });
    });
  }

  async function sendFile(path, response) {
    const wanted = normalize(join(dist, path));
    const inside = wanted.startsWith(dist) && extname(wanted) in TYPES;
    const file = inside && (await readFile(wanted).catch(() => null));
    if (file) {
      const forever = path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
      response.writeHead(200, { ...HEADERS, "Content-Type": TYPES[extname(wanted)], "Cache-Control": forever });
      return response.end(file);
    }
    if (extname(path)) return response.writeHead(404, HEADERS).end();
    const page = await readFile(join(dist, "index.html"));
    response.writeHead(200, { ...HEADERS, "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
    response.end(page);
  }

  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const json = (status, value) => {
      response.writeHead(status, { ...HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(value));
    };
    try {
      if (!pathname.startsWith("/api/")) return await sendFile(decodeURIComponent(pathname), response);
      const name = pathname.slice(5);
      if (!Object.hasOwn(routes, name) || request.method !== "POST") throw new Problem(404, "Not found.");
      const caller = String(request.headers["x-forwarded-for"] ?? request.socket.remoteAddress).split(",")[0];
      const count = (hits.get(caller) ?? 0) + 1;
      hits.set(caller, count);
      if (count > limit) throw new Problem(429, "Too many tries. Wait a minute.");
      json(200, await routes[name](await readBody(request)));
    } catch (error) {
      if (error instanceof Problem) return json(error.status, { error: error.message });
      console.error("Unexpected error:", error.name); // the name only, so no payment details reach the log
      json(500, { error: "Something went wrong on our side." });
    }
  });
}
