import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { generatePrivateKey } from "viem/accounts";
import { ASSETS } from "../../shared/assets.mjs";
import { problemWithPayment, signInMessage, signed } from "../../shared/intents.mjs";
import { CHECKED, LINES, WRITTEN, hashLine, newSalt } from "../../shared/receipt.mjs";
import { api, type Info, type Session } from "./api";
import type { Coin, LineName, Mode, Move, Payment, Received, State, Supplier } from "./types";
import { findWallets, openWallet, practiceWallet, type FoundWallet, type Wallet } from "./wallet";

type Who = "importer" | "supplier";
type Saved = {
  mode: Mode | null; walletId?: string; business: string;
  practice?: { importer: string; supplier: string }; who: Who;
  suppliers: Supplier[]; payments: Payment[]; moves: Move[]; received: Received[];
};
const EMPTY: Saved = { mode: null, business: "", who: "importer", suppliers: [], payments: [], moves: [], received: [] };
const PLACE = "proforma-1";
const DONE: State[] = ["SUCCESS", "REFUNDED", "FAILED"];

function load(): Saved {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(PLACE) ?? "{}") };
  } catch {
    return EMPTY;
  }
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function useStore() {
  const [saved, setSaved] = useState(load);
  const [info, setInfo] = useState<Info | null>(null);
  const [realWallet, setRealWallet] = useState<Wallet | null>(null);
  const [balances, setBalances] = useState<Record<Coin, string> | null>(null);
  const [ready, setReady] = useState(false);
  const sessions = useRef(new Map<string, Session & { until: number }>());
  const latest = useRef(saved);

  // Saved straight away, not after a render: a payment must be on record before it is sent.
  const change = useCallback((edit: (now: Saved) => Partial<Saved>) => {
    latest.current = { ...latest.current, ...edit(latest.current) };
    localStorage.setItem(PLACE, JSON.stringify(latest.current));
    setSaved(latest.current);
  }, []);

  useEffect(() => { api.info().then(setInfo).catch(() => {}); }, []);
  useEffect(() => {
    const { mode, walletId } = latest.current;
    if (mode !== "real" || !walletId) return setReady(true);
    findWallets()
      .then((all) => all.find((one) => one.id === walletId))
      .then((one) => (one ? openWallet(one, true) : null))
      .then(setRealWallet)
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    const provider = realWallet?.provider;
    const changed = () => { setRealWallet(null); setBalances(null); };
    provider?.on?.("accountsChanged", changed);
    return () => provider?.removeListener?.("accountsChanged", changed);
  }, [realWallet]);

  const { mode, practice, who } = saved;
  const wallet = useMemo(
    () => (mode === "practice" && practice ? practiceWallet(practice[who]) : mode === "real" ? realWallet : null),
    [mode, practice, who, realWallet],
  );
  useEffect(() => setBalances(null), [wallet?.address, mode]);

  const session = useCallback(async (askWallet: boolean) => {
    if (!wallet || !mode) return null;
    const key = `${mode} ${wallet.address}`;
    const had = sessions.current.get(key);
    if (had && had.until > Date.now() + 30_000) return had;
    const keep = (fresh: Session) => {
      const next = { ...fresh, until: Date.now() + fresh.expiresIn * 1000 };
      sessions.current.set(key, next);
      return next;
    };
    if (had) {
      try {
        const fresh = await api.refresh({ mode, refreshToken: had.refreshToken });
        return keep({ ...had, ...fresh });
      } catch {
        sessions.current.delete(key);
      }
    }
    if (!askWallet && mode === "real") return null;
    const payload = signInMessage(wallet.address, (await api.salt({ mode })).salt);
    return keep(await api.signIn({ mode, signedData: signed(payload, await wallet.sign(payload)) }));
  }, [wallet, mode]);

  const readBalances = useCallback(async (askWallet = false) => {
    if (!mode) return;
    for (const again of [false, true]) {
      const now = await session(askWallet);
      if (!now) return;
      try {
        return setBalances(await api.balances({ mode, accessToken: now.accessToken }));
      } catch (error: any) {
        if (again || error.status !== 401) throw error;
        sessions.current.delete(`${mode} ${wallet!.address}`); // practice sessions end when the server restarts
      }
    }
  }, [mode, session, wallet]);
  useEffect(() => { if (wallet) readBalances().catch(() => {}); }, [wallet, readBalances]);

  /** Ask for a payment, check it is exactly what we asked for, and sign it. */
  const prepare = useCallback(async (kind: "pay" | "cashout", coin: Coin, amount: string, to: string) => {
    if (!wallet || !mode) throw new Error("Connect a wallet first.");
    const quote = await api.quote({ mode, kind, coin, amount, from: wallet.address, to });
    const lost = BigInt(amount) - BigInt(quote.amountOut);
    if (quote.amountIn !== amount || lost > BigInt(amount) / 50n) throw new Error("The price came back wrong, so we stopped. Nothing was sent.");
    if (kind === "pay" && lost > 0n) throw new Error("Your supplier would get less than the full amount, so we stopped. Nothing was sent.");
    const { payload } = await api.intent({ mode, depositAddress: quote.depositAddress, signer: wallet.address });
    const problem = problemWithPayment(payload, {
      signer: wallet.address, depositAddress: quote.depositAddress, assetId: ASSETS[coin].id, amount,
    });
    if (problem) throw new Error(`We stopped this payment because ${problem}. Nothing was sent.`);
    const signature = await wallet.sign(payload);
    return { id: quote.depositAddress, signedData: signed(payload, signature) };
  }, [wallet, mode]);

  const setPayment = useCallback((id: string, next: Partial<Payment>) =>
    change((now) => ({ payments: now.payments.map((one) => (one.id === id ? { ...one, ...next } : one)) })), [change]);
  const setMove = useCallback((id: string, next: Partial<Move>) =>
    change((now) => ({ moves: now.moves.map((one) => (one.id === id ? { ...one, ...next } : one)) })), [change]);

  /** Wait for the network, for up to about three minutes. */
  const follow = useCallback(async (of: Mode, id: string, tell: (state: State) => void) => {
    for (let turn = 0; turn < 60; turn += 1) {
      try {
        const { state } = await api.status({ mode: of, depositAddress: id });
        tell(state);
        if (DONE.includes(state)) return state;
      } catch (error: any) {
        if (error.status === 404) return null;
      }
      await wait(turn < 10 ? 1000 : 4000);
    }
    return null;
  }, []);

  const getReceipt = useCallback(async (id: string) => {
    const payment = latest.current.payments.find((one) => one.id === id);
    if (!payment || payment.receipt) return;
    const { salts } = payment;
    const written: Record<string, string> = {
      supplier: payment.supplier.name, goods: payment.goods, invoice: payment.invoice, formM: payment.formM,
    };
    const pick = (names: string[], value: (name: LineName) => string) =>
      Object.fromEntries(names.map((name) => [name, value(name as LineName)]));
    const { receipt, checked } = await api.receipt({
      mode: payment.mode, depositAddress: id,
      salts: pick(CHECKED, (name) => salts[name]),
      written: pick(WRITTEN, (name) => hashLine(name, salts[name], written[name])),
    });
    setPayment(id, { receipt, checked });
  }, [setPayment]);

  const followPayment = useCallback(async (id: string) => {
    const payment = latest.current.payments.find((one) => one.id === id);
    if (!payment) return;
    const state = payment.state === "SUCCESS" ? "SUCCESS" : await follow(payment.mode, id, (now) => setPayment(id, { state: now }));
    if (state === "SUCCESS") await getReceipt(id);
    readBalances().catch(() => {});
  }, [follow, setPayment, getReceipt, readBalances]);

  return {
    saved, change, info, ready, mode, wallet, balances, readBalances, followPayment,
    startPractice() {
      change((now) => ({
        mode: "practice", who: "importer", business: now.business || "Bisi Gadgets",
        practice: now.practice ?? { importer: generatePrivateKey(), supplier: generatePrivateKey() },
      }));
    },
    async startReal(found: FoundWallet) {
      setRealWallet(await openWallet(found));
      change(() => ({ mode: "real", walletId: found.id }));
    },
    leave() { change(() => ({ mode: null, walletId: undefined })); setRealWallet(null); },

    async pay(to: Supplier, coin: Coin, amount: string, details: { goods: string; invoice: string; formM: string }) {
      const { id, signedData } = await prepare("pay", coin, amount, to.wallet);
      const owner = wallet!.address;
      const salts = Object.fromEntries(LINES.map((name: string) => [name, newSalt()])) as Payment["salts"];
      change((now) => ({
        payments: [{
          id, no: now.payments.length + 1, mode: mode!, owner, at: Date.now(), state: "PENDING_DEPOSIT",
          coin, amount, supplier: to, ...details, salts,
        }, ...now.payments],
      }));
      try {
        await api.submit({ mode: mode!, signedData });
      } catch (error: any) {
        // A clear "no" means it never left. Anything else might have gone through, so keep the record.
        if (error.status < 500) {
          change((now) => ({ payments: now.payments.filter((one) => one.id !== id) }));
          throw error;
        }
      }
      return id;
    },
    async topUp(coin: Coin, amount: string, tell: (state: State | "CHECK_WALLET") => void) {
      if (!wallet || !mode) throw new Error("Connect a wallet first.");
      const me = wallet.address;
      const { depositAddress: id, amountIn } = await api.quote({ mode, kind: "topup", coin, amount, from: me, to: me });
      if (amountIn !== amount) throw new Error("The amount came back wrong, so we stopped. Nothing was sent.");
      tell("CHECK_WALLET");
      const txHash = await wallet.send?.(coin, id, amount);
      change((now) => ({ moves: [{ id, kind: "topup", mode, owner: me, at: Date.now(), state: "PENDING_DEPOSIT", coin, amount }, ...now.moves] }));
      const told = api.deposited({ mode, depositAddress: id, txHash });
      if (mode === "practice") await told; else await told.catch(() => {}); // the network also spots deposits by itself
      const state = await follow(mode, id, (now) => { setMove(id, { state: now }); tell(now); });
      await readBalances().catch(() => {});
      return state;
    },
    async cashOut(coin: Coin, amount: string, tell: (state: State) => void) {
      const { id, signedData } = await prepare("cashout", coin, amount, wallet!.address);
      change((now) => ({ moves: [{ id, kind: "cashout", mode: mode!, owner: wallet!.address, at: Date.now(), state: "PENDING_DEPOSIT", coin, amount }, ...now.moves] }));
      try {
        await api.submit({ mode: mode!, signedData });
      } catch (error: any) {
        if (error.status < 500) {
          change((now) => ({ moves: now.moves.filter((one) => one.id !== id) }));
          throw error;
        }
      }
      const state = await follow(mode!, id, (now) => { setMove(id, { state: now }); tell(now); });
      await readBalances().catch(() => {});
      return state;
    },
  };
}

type Store = ReturnType<typeof useStore>;
const Context = createContext<Store | null>(null);
export const StoreProvider = ({ children }: { children: ReactNode }) => <Context.Provider value={useStore()}>{children}</Context.Provider>;
export const useApp = () => useContext(Context)!;
