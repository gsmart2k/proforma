import { WRITTEN } from "../../shared/receipt.mjs";
import { day } from "../lib/format";
import { NAMES, ORDER, show } from "../lib/lines";
import { useSharedCopy } from "../lib/useLink";
import { Hidden, Logo, Sheet, useTitle } from "../ui";

export function Check() {
  const { verdict, sealed, confirmed } = useSharedCopy("bank");
  useTitle("Bank's copy");
  const practice = sealed?.copy.receipt.body.mode === "practice";
  if (verdict === "checking") return <div className="page"><main className="screen"><Logo /><p className="lead">Checking...</p></main></div>;
  if (verdict !== "ok" || !sealed) {
    return (
      <div className="page"><main className="screen"><Logo />
        <h1 className="title">{verdict === "expired" ? "This link has run out" : "Don't rely on this copy"}</h1>
        <p className="lead">{verdict === "expired" ? "It worked for 7 days. Ask the payer for a new one." : "Something in it was changed, or part of the link is missing. Ask the payer to send it again."}</p>
      </main></div>
    );
  }
  const { shown, receipt } = sealed.copy;
  const group = (written: boolean) => ORDER.filter((name) => WRITTEN.includes(name) === written);
  const line = (name: (typeof ORDER)[number]) => (
    <div key={name} className="line"><span className="label">{NAMES[name]}</span>
      {shown[name] ? <span className="typed">{name.endsWith("Wallet") ? shown[name]![1] : show(name, shown[name]![1])}</span> : <Hidden width="58%" />}
      {name === "supplier" && confirmed && <span className="small">The supplier signed this name with the wallet that was paid.</span>}
    </div>
  );
  return (
    <div className="page">
      {practice && <div className="strip"><span>This is a practice payment. No real money moved.</span></div>}
      <main className="screen"><Logo />
        <h1 className="title">{practice ? "A practice payment, unchanged" : "We confirmed this payment"}</h1>
        <p className="lead">Nothing in this copy has been changed since the receipt was made on {day(receipt.body.issued)}. The payer chose to hide the blacked-out lines.</p>
        <Sheet color="pink">
          <div className="head"><strong>Checked against the payment</strong></div>{group(false).map(line)}
          <div className="head later"><strong>Written by the payer</strong></div>{group(true).map(line)}
        </Sheet>
        <p className="small">Proforma confirms the lines in the first group. It can't confirm that the goods, invoice or Form M are genuine, so check those against your own records. This link runs out on {day(sealed.seal.expires!)}.</p>
      </main>
    </div>
  );
}
