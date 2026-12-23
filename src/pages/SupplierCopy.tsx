import { useEffect } from "react";
import { Link } from "react-router-dom";
import { NAMES, show } from "../lib/lines";
import { useApp } from "../lib/store";
import type { LineName } from "../lib/types";
import { useSharedCopy } from "../lib/useLink";
import { Row, Screen, Sheet } from "../ui";

export function SupplierCopy() {
  const { verdict, sealed } = useSharedCopy("supplier");
  const { wallet, change, saved, mode } = useApp();
  const shown = sealed?.copy.shown;
  const of = sealed?.copy.receipt.body.mode;
  const wasPaid = shown?.supplierWallet?.[1];
  useEffect(() => {
    if (verdict !== "ok" || !shown?.amount || !wasPaid || !of) return;
    const entry = { mode: of, wallet: wasPaid, amount: shown.amount[1], paidOn: shown.paidOn?.[1] ?? "" };
    change((now) => (now.received.some((one) => JSON.stringify(one) === JSON.stringify(entry)) ? {} : { received: [entry, ...now.received] }));
  }, [verdict, sealed]);

  if (verdict === "checking") return <Screen title="Supplier's copy"><p className="lead">Checking...</p></Screen>;
  if (verdict !== "ok" || !shown?.amount) return <Screen title="Don't rely on this copy"><p className="lead">Something in it was changed, or part of the link is missing. Ask your buyer to send it again.</p></Screen>;
  const mine = wallet?.address === wasPaid && mode === of;
  return (
    <Screen title={`You were paid ${show("amount", shown.amount[1])}`}>
      {of === "practice" && <p className="lead">This is practice money. Nothing real moved.</p>}
      <Sheet color="yellow">
        <div className="head"><strong>Supplier's copy</strong></div>
        {(["supplier", "amount", "goods", "invoice", "paidOn", "supplierWallet"] as LineName[]).map((name) =>
          shown[name] && <Row key={name} label={name === "supplierWallet" ? "Your wallet" : NAMES[name]}>{show(name, shown[name]![1])}</Row>)}
      </Sheet>
      <p className="lead">The money is in your private balance. You can keep it there, pay someone else from it, or cash out to your own wallet.</p>
      {mine ? <Link className="button" to="/desk">See my balance</Link>
        : of === "practice" && saved.practice ? <button className="button" onClick={() => change(() => ({ mode: "practice", who: "supplier" }))}>Be the supplier</button>
        : <Link className="button" to="/desk">Connect that wallet</Link>}
    </Screen>
  );
}
