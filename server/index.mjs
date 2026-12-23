import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.mjs";
import { nearEngine } from "./near.mjs";
import { practiceEngine } from "./practice.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = root + ".env";
if (existsSync(env)) process.loadEnvFile(env);

// The receipt key signs receipts. Losing it makes old receipts uncheckable, so it is saved.
let receiptKey = process.env.RECEIPT_KEY;
if (!receiptKey) {
  if (process.env.NODE_ENV === "production") throw new Error("Set RECEIPT_KEY to a long random value.");
  receiptKey = randomBytes(32).toString("hex");
  appendFileSync(env, `\nRECEIPT_KEY=${receiptKey}\n`);
  chmodSync(env, 0o600);
}
if (receiptKey.length < 32) throw new Error("RECEIPT_KEY must be at least 32 characters.");

const key = process.env.NEAR_INTENTS_KEY;
const port = Number(process.env.PORT ?? 4180);
createApp({
  engines: { practice: practiceEngine(), ...(key ? { real: nearEngine({ key }) } : {}) },
  receiptKey: createHash("sha256").update(receiptKey).digest(),
  maxReal: Number(process.env.MAX_REAL ?? 5),
  dist: root + "dist",
}).listen(port, () => {
  console.log(`Proforma is running at http://localhost:${port}`);
  console.log(key ? "Real payments: on, small amounts only" : "Real payments: off. Practice only.");
});
