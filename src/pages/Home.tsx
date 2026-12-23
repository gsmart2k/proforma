import { useState } from "react";
import { Link } from "react-router-dom";
import { Hidden, Logo, useTitle } from "../ui";

const LINES = [
  ["supplier", "Supplier", "Kwun Tong Parts", "82%"], ["amount", "Amount", "4,850.00 USDT", "70%"],
  ["goods", "Goods", "500 phone screens", "88%"], ["invoice", "Invoice", "KT-2291", "46%"],
  ["formM", "Form M", "MF 0041872", "60%"], ["date", "Paid on", "5 Jan 2027", "56%"],
];
const ALL = LINES.map(([id]) => id);
const VIEWS = [
  { name: "You", color: "white", title: "Your copy", sees: ALL, note: "You keep everything: the supplier, the price, the invoice and the Form M number." },
  { name: "Supplier", color: "yellow", title: "Supplier's copy", sees: ALL.filter((id) => id !== "formM"), note: "Your supplier sees their own payment. Not your other suppliers, and not your balance." },
  { name: "Bank", color: "pink", title: "Bank's copy", sees: ALL, note: "You choose what goes in it. The bank can check that nothing was changed." },
  { name: "Rival", color: "grey", title: "A rival's view", sees: [] as string[], note: "They can see that you topped up your balance at some point. Not who got paid, or how much." },
];

export function Home() {
  const [at, setAt] = useState(3);
  const view = VIEWS[at];
  useTitle("Proforma");
  return (
    <div className="home">
      <header><Logo /><Link to="/desk">Open the app</Link></header>
      <main>
        <div className="pitch">
          <h1>Pay your supplier. Keep them to yourself.</h1>
          <p>Your rivals can't see who you buy from or what you pay. Your bank can still see the proof it asks for.</p>
          <div className="go"><Link className="button" to="/pay">Pay a supplier</Link><Link to="/who-sees-what">Who can see what</Link></div>
        </div>
        <div className="viewer">
          <h2>One payment. Who's looking?</h2>
          <div className="tabs">
            {VIEWS.map((one, index) => (
              <button key={one.name} className={one.color} aria-pressed={index === at} onClick={() => setAt(index)}>{one.name}</button>
            ))}
          </div>
          <section className={`sheet ${view.color}`} aria-live="polite">
            <div className="head"><strong>{view.title}</strong>{at !== 3 && <span className="typed">No. 0147</span>}</div>
            <div className="grid">
              {LINES.map(([id, label, value, width]) => (
                <div key={id}><span className="label">{label}</span>{view.sees.includes(id) ? <span className="typed">{value}</span> : <Hidden width={width} />}</div>
              ))}
            </div>
            <p className="note">{view.note}</p>
          </section>
          <p className="small">An example. These names and numbers are made up.</p>
        </div>
      </main>
    </div>
  );
}
