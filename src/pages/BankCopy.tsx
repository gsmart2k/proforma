import { useState } from "react";
import { useParams } from "react-router-dom";
import { day } from "../lib/format";
import { NAMES, ORDER, linesOf, shareCopy, show } from "../lib/lines";
import { useApp } from "../lib/store";
import type { LineName } from "../lib/types";
import { Action, Hidden, Screen, Sheet, ShareLink } from "../ui";

const WIDTHS = ["74%", "66%", "48%", "84%", "40%", "54%", "62%", "58%"];

export function BankCopy() {
  const { id = "" } = useParams();
  const payment = useApp().saved.payments.find((one) => one.id === id);
  const [picked, setPicked] = useState<LineName[]>(["supplier", "amount", "paidOn", "goods", "invoice", "formM"]);
  const [link, setLink] = useState("");
  if (!payment?.receipt) return <Screen title="Bank's copy" back="/desk"><p className="lead">You can make a bank's copy once the payment has finished.</p></Screen>;
  const lines = linesOf(payment);
  const names = ORDER.filter((name) => lines[name][1]);
  const count = names.filter((name) => picked.includes(name)).length;
  return (
    <Screen title="Bank's copy" back={`/payment/${id}`}>
      <p className="lead">Paid on {day(payment.at)}. Tick what your bank should see. The rest stays blacked out.</p>
      <Sheet color="pink">
        {names.map((name, index) => {
          const on = picked.includes(name);
          return (
            <label key={name} className="tick">
              <span><span className="label">{NAMES[name]}</span>{on ? <span className="typed">{show(name, lines[name][1])}</span> : <Hidden width={WIDTHS[index]} />}</span>
              <input type="checkbox" checked={on} onChange={() => { setLink(""); setPicked(on ? picked.filter((one) => one !== name) : [...picked, name]); }} />
            </label>
          );
        })}
      </Sheet>
      {link ? <ShareLink link={link} message="Proof of payment" />
        : <Action disabled={!count} onAct={async () => setLink(await shareCopy(payment, "bank", picked))}>Share {count} {count === 1 ? "detail" : "details"}</Action>}
      <p className="small">The link stops checking out after 7 days. Your bank may keep its own copy of what you showed.</p>
    </Screen>
  );
}
