import { useState } from "react";
import { Link } from "react-router-dom";
import { parseUnits } from "viem";
import { isRound, money, toUnits } from "../lib/format";
import { useApp } from "../lib/store";
import type { Coin, State } from "../lib/types";
import { Action, Connect, Field, Screen, Sheet } from "../ui";

function Done({ title, state, coin, amount, children }: { title: string; state: State | null; coin: Coin; amount: string; children: string }) {
  const ok = state === "SUCCESS";
  return (
    <Screen title={ok ? title : state ? "It didn't go through" : "Still on its way"} back="/desk">
      <p className="huge">{money(amount)} <small>{coin}</small></p>
      <p className="lead">{ok ? children : state ? "The money goes back to where it came from." : "This is taking longer than usual. Check your balance in a few minutes, and don't send it again yet."}</p>
      <Link className="button" to="/desk">Back to your desk</Link>
    </Screen>
  );
}
const Coins = ({ coin, set }: { coin: Coin; set: (coin: Coin) => void }) => (
  <fieldset className="coins"><legend className="label">Coin</legend>
    {(["USDT", "USDC"] as Coin[]).map((one) => <label key={one}><input type="radio" name="coin" checked={coin === one} onChange={() => set(one)} />{one}</label>)}
  </fieldset>
);

export function TopUp() {
  const { wallet, mode, info, topUp } = useApp();
  const [coin, setCoin] = useState<Coin>("USDT");
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<State | "CHECK_WALLET" | null>(null);
  const [end, setEnd] = useState<{ state: State | null } | null>(null);
  if (!wallet) return <Screen title="Top up" back="/desk"><Connect why="First, connect the wallet your money is in." /></Screen>;
  const units = toUnits(typed);
  const choices = mode === "real" ? [1, 2, 5].filter((one) => one <= (info?.maxReal ?? 0)) : [1000, 5000, 10000];
  if (end && units) return <Done title="Topped up" state={end.state} coin={coin} amount={units}>It's in your private balance now. Leave it a while before you pay someone, if you can.</Done>;
  return (
    <Screen title="Top up" back="/desk">
      <p className="lead">Move money from your {mode === "practice" ? "practice " : ""}wallet into your private balance. Payments come out of there.</p>
      <Sheet>
        <Field label={`Amount in ${coin}`} inputMode="decimal" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <div className="chips">{choices.map((one) => (
          <button key={one} type="button" aria-pressed={units === String(parseUnits(String(one), 18))} onClick={() => setTyped(one.toLocaleString("en"))}>{one.toLocaleString("en")}</button>
        ))}</div>
        <Coins coin={coin} set={setCoin} />
      </Sheet>
      {units && !isRound(units) ? (
        <div className="warn"><h2>A round amount hides better</h2><p>Anyone can see a top-up. If it matches an invoice, they can guess what it was for.</p></div>
      ) : <div className="warn"><h2>This step is public</h2><p>Anyone can see that you topped up, and how much. They can't see what you do with it after. Top up early, in round amounts.</p></div>}
      <Action disabled={!units} busy={state === "CHECK_WALLET" && mode === "real" ? "Check your wallet" : "Topping up..."} onAct={async () => setEnd({ state: await topUp(coin, units!, setState) })}>
        Top up{units ? ` ${money(units)} ${coin}` : ""}
      </Action>
    </Screen>
  );
}

export function CashOut() {
  const { wallet, mode, balances, saved, cashOut, readBalances } = useApp();
  const [coin, setCoin] = useState<Coin>("USDT");
  const [typed, setTyped] = useState("");
  const [end, setEnd] = useState<{ state: State | null } | null>(null);
  if (!wallet) return <Screen title="Cash out" back="/desk"><Connect why="Connect the wallet that was paid." /></Screen>;
  const units = toUnits(typed);
  if (end && units) return <Done title="Cashed out" state={end.state} coin={coin} amount={units}>It's back in your own wallet.</Done>;
  const got = saved.received.filter((one) => one.wallet === wallet.address && one.mode === mode);
  const same = units && got.some((one) => one.amount.endsWith(coin) && toUnits(one.amount.split(" ")[0]) === units);
  const today = got.some((one) => one.paidOn === new Date().toISOString().slice(0, 10));
  const short = units && balances && BigInt(balances[coin]) < BigInt(units);
  return (
    <Screen title="Cash out" back="/desk">
      <p className="lead">Move money from your private balance to your own wallet. Anyone can see this step.</p>
      <Sheet>
        <Field label={`Amount in ${coin}`} inputMode="decimal" value={typed} onChange={(event) => setTyped(event.target.value)}
          note={balances ? `You have ${money(balances[coin])} ${coin}` : undefined} error={short ? `You only have ${money(balances![coin])} ${coin}` : ""} />
        <Coins coin={coin} set={setCoin} />
      </Sheet>
      {!balances && <Action plain busy="Check your wallet" onAct={() => readBalances(true)}>Show my balance</Action>}
      {(same || today) && units && !short && (
        <div className="warn"><h2>Cashing out now could give it away</h2><p>
          {same ? `You were just paid exactly ${money(units)}, so taking out the same amount makes the payment easy to guess.` : "You were paid today, so cashing out today makes the payment easier to guess."} Wait a few days, or take out a different amount.
        </p></div>
      )}
      <div className="bottom">
        {(same || today) && units && <Link className="button" to="/desk">Keep it private</Link>}
        <Action plain={!!((same || today) && units)} disabled={!units || !!short} busy={mode === "real" ? "Check your wallet" : "Cashing out..."}
          onAct={async () => setEnd({ state: await cashOut(coin, units!, () => {}) })}>{(same || today) && units ? "Cash out anyway" : "Cash out"}</Action>
      </div>
    </Screen>
  );
}
