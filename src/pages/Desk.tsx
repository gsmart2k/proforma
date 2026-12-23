import { Link } from "react-router-dom";
import { money, day, number } from "../lib/format";
import { useApp } from "../lib/store";
import type { Coin, State } from "../lib/types";
import { Action, Connect, Screen, Sheet } from "../ui";

export const stateText = (state: State) =>
  state === "SUCCESS" ? "Paid" : state === "REFUNDED" ? "Sent back to you" : state === "FAILED" ? "Didn't go through" : "On its way";

export function Desk() {
  const { wallet, balances, readBalances, saved, mode } = useApp();
  if (!wallet) return <Screen title="Your desk"><Connect why="Connect to pay a supplier privately, or to see a payment you received." /></Screen>;
  const payments = saved.payments.filter((one) => one.owner === wallet.address && one.mode === mode);
  const suppliers = saved.suppliers.filter((one) => one.mode === mode && one.wallet !== wallet.address);
  const coins = (["USDT", "USDC"] as Coin[]).filter((coin) => coin === "USDT" || BigInt(balances?.[coin] ?? 0) > 0n);
  return (
    <Screen title="Your desk" wide>
      <div className="columns">
        <div className="stack">
          <Sheet>
            <span className="label">Private balance</span>
            {balances ? coins.map((coin) => <p key={coin} className="big">{money(balances[coin])} <small>{coin}</small></p>)
              : <Action plain busy="Check your wallet" onAct={() => readBalances(true)}>Show my balance</Action>}
            <p className="small">Only you can see this. {balances ? "" : "Your wallet will ask you to sign once. It moves no money."}</p>
            <div className="pair"><Link className="button plain" to="/top-up">Top up</Link><Link className="button plain" to="/cash-out">Cash out</Link></div>
          </Sheet>
          <Link className="button" to="/pay">Pay a supplier</Link>
          <Sheet color="yellow">
            <h2>Your suppliers</h2>
            {suppliers.length ? <ul className="list">{suppliers.map((one) => (
              <li key={one.wallet}><Link to={`/pay?to=${one.wallet}`}><strong>{one.name}</strong><span>{one.city}</span></Link></li>
            ))}</ul> : <p>None yet. Your supplier confirms their own wallet, so the address can't be swapped on the way.</p>}
            <Link className="button plain" to="/supplier">Add a supplier</Link>
          </Sheet>
        </div>
        <Sheet>
          <h2>Payments</h2>
          {payments.length ? <ul className="list">{payments.map((one) => (
            <li key={one.id}><Link to={`/payment/${one.id}`}>
              <span><strong>{one.supplier.name}</strong><span>{number(one.no)}, {day(one.at)}</span></span>
              <span className="end"><span className="typed">{money(one.amount)}</span><span>{stateText(one.state)}</span></span>
            </Link></li>
          ))}</ul> : <p>Your payments will be listed here. They're kept on this device only, so clearing your browser removes them.</p>}
        </Sheet>
      </div>
      <Link to="/who-sees-what" className="foot">Who can see what</Link>
    </Screen>
  );
}
