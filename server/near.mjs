// Real payments, through NEAR Intents. This is the only file that touches the key.
import { ASSETS } from "../shared/assets.mjs";
import { Problem } from "./problem.mjs";

const RPCS = ["https://rpc.fastnear.com", "https://free.rpc.fastnear.com", "https://rpc.mainnet.near.org"];
const PRIVATE = "CONFIDENTIAL_INTENTS";
const ROUTES = {
  topup: { depositType: "ORIGIN_CHAIN", refundType: "ORIGIN_CHAIN", recipientType: PRIVATE },
  pay: { depositType: PRIVATE, refundType: PRIVATE, recipientType: PRIVATE },
  cashout: { depositType: PRIVATE, refundType: PRIVATE, recipientType: "DESTINATION_CHAIN" },
};

/** Reads from the public NEAR Intents contract. Free, and changes nothing. */
export async function askContract(method, args = {}) {
  let last;
  for (const rpc of RPCS) {
    try {
      const response = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "query",
          params: {
            request_type: "call_function", finality: "final", account_id: "intents.near", method_name: method,
            args_base64: Buffer.from(JSON.stringify(args)).toString("base64"),
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const { result, error } = await response.json();
      if (result?.result) return JSON.parse(Buffer.from(result.result).toString());
      last = result?.error ?? error?.cause?.info?.error_message ?? error?.data ?? error?.message;
      if (result?.error) break; // the contract itself said no, so another server won't differ
    } catch (error) {
      last = error.message;
    }
  }
  throw new Problem(502, `NEAR didn't answer: ${String(typeof last === "string" ? last : JSON.stringify(last)).slice(0, 300)}`);
}

export function nearEngine({ key, api = "https://1click.chaindefuser.com" }) {
  let saltNow = null;
  async function salt() {
    if (!saltNow || saltNow.until < Date.now()) {
      const value = String(await askContract("current_salt"));
      if (!/^[0-9a-f]{8}$/.test(value)) throw new Problem(502, "NEAR sent a sign-in code we can't read.");
      saltNow = { value, until: Date.now() + 5 * 60_000 };
    }
    return saltNow.value;
  }

  async function call(method, path, { body, token } = {}) {
    let response;
    try {
      response = await fetch(api + path, {
        method,
        headers: {
          "X-API-Key": key,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Problem(502, "The payment network didn't answer. Check the payment before trying again.");
    }
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    const reason = [].concat(answer.message ?? "").join("; ").replaceAll(key, "[key]").slice(0, 200);
    if (response.status === 401 && token) throw new Problem(401, "Please sign in again.");
    // 422 is a clear no: nothing left. 502 means we can't be sure, so the app keeps watching the payment.
    throw new Problem(response.status < 500 ? 422 : 502, reason ? `The payment network said no: ${reason}` : "The payment network said no.");
  }

  return {
    async quote({ kind, coin, amount, from, to }) {
      const answer = await call("POST", "/v0/quote", {
        body: {
          dry: false,
          swapType: "EXACT_INPUT",
          slippageTolerance: 10,
          originAsset: ASSETS[coin].id,
          destinationAsset: ASSETS[coin].id,
          amount,
          recipient: to,
          refundTo: from,
          ...ROUTES[kind],
          deadline: new Date(Date.now() + 60 * 60_000).toISOString(),
        },
      });
      const quote = answer.quote;
      if (!quote?.depositAddress) throw new Problem(502, "The payment network didn't give an address to pay.");
      return {
        depositAddress: quote.depositAddress,
        amountIn: quote.amountIn,
        amountOut: quote.amountOut,
        seconds: quote.timeEstimate ?? null,
        deadline: quote.deadline ?? null,
      };
    },

    async intent({ depositAddress, signer }) {
      const { intent } = await call("POST", "/v0/generate-intent", {
        body: { type: "swap_transfer", standard: "erc191", signerId: signer, depositAddress },
      });
      if (typeof intent?.payload !== "string") throw new Problem(502, "The payment network sent a message we can't read.");
      return { payload: intent.payload };
    },

    async submit({ signedData }) {
      await call("POST", "/v0/submit-intent", { body: { type: "swap_transfer", signedData } });
      return { sent: true };
    },

    async deposited({ depositAddress, txHash }) {
      await call("POST", "/v0/deposit/submit", { body: { depositAddress, txHash } });
      return { sent: true };
    },

    async status(depositAddress) {
      const answer = await call("GET", `/v0/status?depositAddress=${encodeURIComponent(depositAddress)}`);
      const request = answer.quoteResponse?.quoteRequest ?? {};
      return {
        state: answer.status,
        updatedAt: answer.updatedAt,
        kind: Object.keys(ROUTES).find((kind) =>
          ["depositType", "recipientType"].every((side) => ROUTES[kind][side] === request[side])) ?? null,
        coin: Object.keys(ASSETS).find((coin) => ASSETS[coin].id === request.destinationAsset) ?? null,
        from: request.refundTo?.toLowerCase() ?? null,
        to: request.recipient?.toLowerCase() ?? null,
        amountOut: answer.swapDetails?.amountOut ?? null,
      };
    },

    salt,
    signIn: ({ signedData }) => call("POST", "/v0/auth/authenticate", { body: { signedData } }).then(tokens),
    refresh: ({ refreshToken }) => call("POST", "/v0/auth/refresh", { body: { refreshToken } }).then(tokens),

    async balances(token) {
      const ids = Object.values(ASSETS).map((asset) => asset.id).join(",");
      const { balances = [] } = await call("GET", `/v0/account/balances?tokenIds=${encodeURIComponent(ids)}`, { token });
      return Object.fromEntries(Object.entries(ASSETS).map(([coin, { id }]) =>
        [coin, balances.find((entry) => entry.tokenId === id)?.available ?? "0"]));
    },
  };
}

const tokens = ({ accessToken, refreshToken, expiresIn }) => ({ accessToken, refreshToken, expiresIn });
