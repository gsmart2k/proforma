// The messages a BNB Chain wallet signs for NEAR Intents (ERC-191), and the
// checks we run on a payment message before anyone is asked to sign it.
import { base58, base64, hex } from "@scure/base";

const NONCE_PREFIX = [0x56, 0x28, 0xf6, 0xc6, 0x00];
/** The private side's salt. Practice mode uses it too. The public contract's changes, so the server looks it up. */
export const PRIVATE_SALT = "e110f317";
const MINUTES = 60_000;

/** A 32-byte nonce: prefix, version, salt, deadline, then start time and random bytes. */
export function makeNonce(start, deadline, salt = PRIVATE_SALT) {
  const bytes = new Uint8Array(32);
  const view = new DataView(bytes.buffer);
  bytes.set(NONCE_PREFIX, 0);
  bytes.set(hex.decode(salt), 5);
  view.setBigUint64(9, BigInt(deadline.getTime()) * 1_000_000n, true);
  view.setBigUint64(17, BigInt(start.getTime()) * 1_000_000n, true);
  crypto.getRandomValues(bytes.subarray(25));
  return base64.encode(bytes);
}

function message(signer, intents, salt, now = new Date()) {
  const deadline = new Date(now.getTime() + 5 * MINUTES);
  return JSON.stringify({
    signer_id: signer.toLowerCase(),
    verifying_contract: "intents.near",
    deadline: deadline.toISOString(),
    nonce: makeNonce(now, deadline, salt),
    intents,
  });
}

/** Signed once to prove who you are, so you can read your own private balance. Moves nothing. */
export const signInMessage = (signer, salt) => message(signer, [], salt);

/** Used by practice mode, in the same shape NEAR sends back. */
export const transferMessage = (signer, to, assetId, amount) =>
  message(signer, [{ intent: "transfer", receiver_id: to, tokens: { [assetId]: amount } }]);

/** Wallets return r + s + v as hex. NEAR wants base58, with v as 0 or 1. */
export function toNearSignature(signature) {
  const bytes = hex.decode(signature.replace(/^0x/, ""));
  if (bytes.length !== 65) throw new Error("This kind of wallet signature isn't supported yet.");
  if (bytes[64] >= 27) bytes[64] -= 27;
  return "secp256k1:" + base58.encode(bytes);
}

export function fromNearSignature(signature) {
  const bytes = base58.decode(signature.replace(/^secp256k1:/, ""));
  if (bytes.length !== 65) throw new Error("Bad signature");
  bytes[64] += 27;
  return "0x" + hex.encode(bytes);
}

export const signed = (payload, signature) => ({
  standard: "erc191",
  payload,
  signature: toNearSignature(signature),
});

/**
 * Refuse to sign anything except the exact payment on screen: one transfer,
 * one coin, the right amount, from this wallet, to this payment's address.
 * Returns null when it is safe, or the reason when it is not.
 */
export function problemWithPayment(payload, { signer, depositAddress, assetId, amount }) {
  let data;
  try {
    data = JSON.parse(payload);
  } catch {
    return "the message can't be read";
  }
  if (data?.signer_id !== signer.toLowerCase()) return "it names a different wallet";
  if (!["intents.near", "intents.far"].includes(data.verifying_contract)) return "it is for a different service";
  if (!(Date.parse(data.deadline) > Date.now())) return "it has already expired";
  if (!Array.isArray(data.intents) || data.intents.length !== 1) return "it asks for more than one thing";
  const [step] = data.intents;
  if (step.intent !== "transfer") return "it isn't a simple payment";
  if (step.receiver_id !== depositAddress) return "it pays a different address";
  const coins = Object.entries(step.tokens ?? {});
  if (coins.length !== 1) return "it moves more than one coin";
  const [[coin, sum]] = coins;
  // Private balances may carry an "imt:<treasury>:" prefix in front of the usual id.
  if (coin !== assetId && !(coin.startsWith("imt:") && coin.endsWith(":" + assetId))) return "it moves a different coin";
  if (String(sum) !== String(amount)) return "the amount is different";
  return null;
}
