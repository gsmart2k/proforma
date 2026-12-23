import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ago, money, toUnits } from "../lib/format";
import { useApp } from "../lib/store";
import type { Coin } from "../lib/types";
import { Action, Connect, Field, Row, Screen, Sheet } from "../ui";

export function Pay() {
  const { wallet, balances, saved, mode, info, pay, readBalances } = useApp();
  const [query] = useSearchParams();
  const go = useNavigate();
  const mine = saved.suppliers.filter((one) => one.mode === mode && one.wallet !== wallet?.address);
  const [to, setTo] = useState(query.get("to") ?? "");
  const [coin, setCoin] = useState<Coin>("USDT");
  const [form, setForm] = useState({ amount: "", goods: "", invoice: "", formM: "" });
  const [tried, setTried] = useState(false);
  const [checking, setChecking] = useState(false);
  const set = (name: keyof typeof form) => ({
    value: form[name], maxLength: 80, onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  });

  if (!wallet) return <Screen title="New payment" back="/desk"><Connect why="First, connect a wallet to pay from." /></Screen>;
  const supplier = mine.find((one) => one.wallet === to) ?? mine[0];
  if (!supplier) {
    return (
      <Screen title="New payment" back="/desk">
        <p className="lead">Who are you paying? Add your supplier first. It takes them about a minute.</p>
        <Link className="button" to="/supplier">Add a supplier</Link>
      </Screen>
    );
  }

  const units = toUnits(form.amount);
  const over = mode === "real" && units && BigInt(units) > BigInt(info?.maxReal ?? 0) * 10n ** 18n;
  const wrong = {
    amount: !units ? "Enter an amount, like 4,850" : over ? `While we're testing, payments stop at ${info?.maxReal}` : "",
    goods: form.goods.trim() ? "" : "Say what you're buying", invoice: form.invoice.trim() ? "" : "Enter the invoice number",
  };
  const held = balances ? BigInt(balances[coin]) : null;

  if (checking && units) {
    const short = held !== null && held < BigInt(units);
    const last = saved.moves.find((one) => one.kind === "topup" && one.owner === wallet.address && one.mode === mode && one.state !== "FAILED" && one.state !== "REFUNDED");
    const match = last && last.amount === units;
    const recent = last && Date.now() - last.at < 24 * 3_600_000;
    return (
      <Screen title="Who gets what" back="/desk">
        <div><p>To {supplier.name}</p><p className="huge">{money(units)} <small>{coin}</small></p></div>
        <div className="fan">
          <div className="white"><h2>Your copy</h2><p>Everything.</p></div>
          <div className="yellow"><h2>Supplier's copy</h2><p>Amount, goods and invoice. Not your Form&nbsp;M.</p></div>
          <div className="pink"><h2>Bank's copy</h2><p>Only made when you share it.</p></div>
          <div className="grey"><h2>A rival's view</h2><p>Nothing about this payment.</p></div>
        </div>
        {held !== null ? (
          <div className="rows"><Row label="Private balance">{money(held)}</Row>{!short && <Row label="Left after paying">{money(held - BigInt(units))}</Row>}</div>
        ) : <Action plain busy="Check your wallet" onAct={() => readBalances(true)}>Show my balance</Action>}
        {last && (match || recent ? (
          <div className="warn"><h2>This could be easier to guess</h2><p>
            {match ? "You topped up this exact amount" : "You topped up"} {ago(last.at)}. Someone watching could link that to a payment. Topping up earlier, in a round amount, hides it better.
          </p></div>
        ) : <p className="small">You last topped up {ago(last.at)}, for a different amount, so the two are hard to match.</p>)}
        <div className="bottom">
          {short ? <><p className="problem">You need {money(BigInt(units) - held!)} {coin} more in your private balance.</p><Link className="button" to="/top-up">Top up</Link></>
            : <Action busy={mode === "real" ? "Check your wallet" : "Paying..."} onAct={async () => {
              const id = await pay(supplier, coin, units, { goods: form.goods.trim(), invoice: form.invoice.trim(), formM: form.formM.trim() });
              go(`/payment/${id}`, { replace: true });
            }}>Sign and pay</Action>}
          <button className="button plain" onClick={() => setChecking(false)}>Change something</button>
        </div>
      </Screen>
    );
  }
  return (
    <Screen title="New payment" back="/desk">
      <form className="stack" noValidate onSubmit={(event) => {
        event.preventDefault(); setTried(true);
        if (!Object.values(wrong).some(Boolean)) { setChecking(true); window.scrollTo(0, 0); }
      }}>
        <Sheet>
          <div className="who">
            <div><span className="label">Supplier</span><span className="typed">{supplier.name}</span><span className="small">{supplier.city}. They confirmed this wallet.</span></div>
          </div>
          {mine.length > 1 && (
            <div className="field"><label className="label" htmlFor="to">Pay someone else</label>
              <select id="to" className="typed" value={supplier.wallet} onChange={(event) => setTo(event.target.value)}>
                {mine.map((one) => <option key={one.wallet} value={one.wallet}>{one.name}</option>)}
              </select></div>
          )}
          <Field label={`Amount in ${coin}`} inputMode="decimal" {...set("amount")} error={tried ? wrong.amount : ""} />
          <fieldset className="coins"><legend className="label">Pay with</legend>
            {(["USDT", "USDC"] as Coin[]).map((one) => (
              <label key={one}><input type="radio" name="coin" checked={coin === one} onChange={() => setCoin(one)} />{one}</label>
            ))}</fieldset>
          <Field label="What are you buying?" {...set("goods")} error={tried ? wrong.goods : ""} />
          <Field label="Invoice number" {...set("invoice")} error={tried ? wrong.invoice : ""} />
          <Field label="Form M number, if you have one" {...set("formM")} note="Your bank issues the Form M. Your supplier won't see it." />
        </Sheet>
        <button className="button">Check the copies</button>
      </form>
    </Screen>
  );
}
