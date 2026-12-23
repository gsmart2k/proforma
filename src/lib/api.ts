import type { Coin, Mode, Receipt, SealedCopy, State } from "./types";

async function call<T>(name: string, body: object = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/" + name, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("You seem to be offline. Check your connection.");
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(answer.error ?? "Something went wrong."), { status: response.status });
  return answer;
}

export type Info = { real: boolean; maxReal: number; publicKey: string };
export type Session = { accessToken: string; refreshToken: string; expiresIn: number };
export type Quote = { depositAddress: string; amountIn: string; amountOut: string };
type Signed = { payload: string; signature: string };

export const api = {
  info: () => call<Info>("info"),
  quote: (body: { mode: Mode; kind: "topup" | "pay" | "cashout"; coin: Coin; amount: string; from: string; to: string }) => call<Quote>("quote", body),
  intent: (body: { mode: Mode; depositAddress: string; signer: string }) => call<{ payload: string }>("intent", body),
  submit: (body: { mode: Mode; signedData: Signed }) => call("submit", body),
  deposited: (body: { mode: Mode; depositAddress: string; txHash?: string }) => call("deposited", body),
  status: (body: { mode: Mode; depositAddress: string }) => call<{ state: State }>("status", body),
  salt: (body: { mode: Mode }) => call<{ salt: string }>("salt", body),
  signIn: (body: { mode: Mode; signedData: Signed }) => call<Session>("sign-in", body),
  refresh: (body: { mode: Mode; refreshToken: string }) => call<Partial<Session>>("refresh", body),
  balances: (body: { mode: Mode; accessToken: string }) => call<Record<Coin, string>>("balances", body),
  receipt: (body: { mode: Mode; depositAddress: string; salts: object; written: object }) =>
    call<{ receipt: Receipt; checked: Record<string, string> }>("receipt", body),
  seal: (body: { digest: string; forever?: boolean }) => call<SealedCopy["seal"]>("seal", body),
};
