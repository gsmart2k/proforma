// A receipt that can be shared with lines blacked out.
//
// Every line is hashed with its own random salt. The server signs the list of
// hashes, so a reader can check the lines they are shown and learn nothing about
// the rest. The server only ever receives hashes for the lines the payer wrote.
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { base64urlnopad as b64, hex } from "@scure/base";

/** Lines the server confirms against the payment itself. */
export const CHECKED = ["amount", "paidOn", "supplierWallet", "payerWallet"];
/** Lines the payer wrote. The seal shows they haven't changed, not that they're true. */
export const WRITTEN = ["supplier", "goods", "invoice", "formM"];
export const LINES = [...CHECKED, ...WRITTEN];

const bytes = (text) => new TextEncoder().encode(text);
const same = (value) => JSON.stringify(value);

export const newSalt = () => b64.encode(crypto.getRandomValues(new Uint8Array(16)));
export const hashLine = (name, salt, value) => b64.encode(sha256(bytes(same([name, salt, value]))));

const receiptText = (body) =>
  bytes(same(["proforma-receipt-1", body.mode, body.issued, LINES.map((name) => body.hashes[name])]));
const sealText = (seal) => bytes(same(["proforma-seal-1", seal.digest, seal.expires]));

export function digestCopy(copy) {
  const shown = LINES.filter((name) => copy.shown[name]).map((name) => [name, ...copy.shown[name]]);
  const card = copy.card ? [copy.card.message, copy.card.signature] : null;
  return b64.encode(sha256(bytes(same([copy.kind, copy.receipt.sig, shown, card]))));
}

export const publicKeyOf = (secret) => hex.encode(ed25519.getPublicKey(secret));
export const signReceipt = (body, secret) => ({ body, sig: b64.encode(ed25519.sign(receiptText(body), secret)) });
export function signSeal(digest, expires, secret) {
  const seal = { digest, expires };
  return { ...seal, sig: b64.encode(ed25519.sign(sealText(seal), secret)) };
}

/** Make a copy that shows only the chosen lines. */
export function makeCopy(kind, receipt, lines, names, card) {
  const shown = {};
  for (const name of LINES) if (names.includes(name) && lines[name]?.[1]) shown[name] = lines[name];
  return { kind, receipt, shown, ...(card ? { card } : {}) };
}

/** Returns "ok", "expired" or "changed". */
export function checkCopy({ copy, seal }, publicKey, now = Date.now()) {
  try {
    const key = hex.decode(publicKey);
    const { body, sig } = copy.receipt;
    if (!["real", "practice"].includes(body.mode)) return "changed";
    if (!ed25519.verify(b64.decode(sig), receiptText(body), key)) return "changed";
    for (const [name, line] of Object.entries(copy.shown)) {
      if (!LINES.includes(name) || hashLine(name, line[0], line[1]) !== body.hashes[name]) return "changed";
    }
    if (seal.digest !== digestCopy(copy)) return "changed";
    if (!ed25519.verify(b64.decode(seal.sig), sealText(seal), key)) return "changed";
    return seal.expires && seal.expires < now ? "expired" : "ok";
  } catch {
    return "changed";
  }
}

export const packLink = (value) => b64.encode(bytes(same(value)));
export function unpackLink(text) {
  try {
    return JSON.parse(new TextDecoder().decode(b64.decode(text.replace(/^#/, ""))));
  } catch {
    return null;
  }
}
