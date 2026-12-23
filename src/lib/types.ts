export type Mode = "real" | "practice";
export type Coin = "USDT" | "USDC";
export type Line = [salt: string, value: string];
export type LineName = "amount" | "paidOn" | "supplierWallet" | "payerWallet" | "supplier" | "goods" | "invoice" | "formM";
export type Card = { message: string; signature: string };
export type Receipt = { body: { mode: Mode; issued: string; hashes: Record<string, string> }; sig: string };
export type Copy = { kind: "bank" | "supplier"; receipt: Receipt; shown: Partial<Record<LineName, Line>>; card?: Card };
export type SealedCopy = { copy: Copy; seal: { digest: string; expires: number | null; sig: string } };
export type State = "PENDING_DEPOSIT" | "KNOWN_DEPOSIT_TX" | "INCOMPLETE_DEPOSIT" | "PROCESSING" | "SUCCESS" | "REFUNDED" | "FAILED";

export type Supplier = { mode: Mode; name: string; city: string; wallet: string; card: Card };
export type Payment = {
  id: string; no: number; mode: Mode; owner: string; at: number; state: State;
  coin: Coin; amount: string; supplier: Supplier; goods: string; invoice: string; formM: string;
  salts: Record<LineName, string>; receipt?: Receipt; checked?: Partial<Record<LineName, string>>;
};
export type Move = { id: string; kind: "topup" | "cashout"; mode: Mode; owner: string; at: number; state: State; coin: Coin; amount: string };
export type Received = { mode: Mode; wallet: string; amount: string; paidOn: string };
