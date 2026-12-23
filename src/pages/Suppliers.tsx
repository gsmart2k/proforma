import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { packLink, unpackLink } from "../../shared/receipt.mjs";
import { makeCard, readCard } from "../lib/card";
import { shortWallet } from "../lib/format";
import { useApp } from "../lib/store";
import type { Supplier } from "../lib/types";
import { practiceWallet } from "../lib/wallet";
import { Action, Connect, Field, Row, Screen, Sheet, ShareLink } from "../ui";

export function AddSupplier() {
  const { hash } = useLocation();
  const { mode, saved, change } = useApp();
  const go = useNavigate();
  const [card, setCard] = useState<Supplier | null | undefined>();
  const [business, setBusiness] = useState(saved.business);
  const [link, setLink] = useState("");
  useEffect(() => { if (hash) readCard((unpackLink(hash) ?? {}) as Supplier["card"]).then(setCard); }, [hash]);

  const keep = (one: Supplier) => {
    change((now) => ({ suppliers: [one, ...now.suppliers.filter((other) => other.wallet !== one.wallet || other.mode !== one.mode)] }));
    go(`/pay?to=${one.wallet}`, { replace: true });
  };
  if (hash && card === undefined) return <Screen title="Your supplier" back="/desk"><p className="lead">Checking...</p></Screen>;
  if (hash && !card) return <Screen title="Don't use this link" back="/desk"><p className="lead">The wallet and the signature don't match. Ask your supplier for a new link, and call them to check.</p></Screen>;
  if (card) {
    const known = saved.suppliers.find((one) => one.mode === card.mode && one.name === card.name && one.wallet !== card.wallet);
    return (
      <Screen title="Your supplier" back="/desk">
        <Sheet color="yellow"><Row label="Business">{card.name}</Row><Row label="Place">{card.city}</Row><Row label="Wallet">{shortWallet(card.wallet)}</Row></Sheet>
        {known && <div className="warn"><h2>This is a different wallet</h2><p>You already have {card.name} with the wallet {shortWallet(known.wallet)}. Call them before you save this one.</p></div>}
        <p className="lead">The owner of this wallet signed these details. We can't check that the business is who it says it is, so call your supplier and ask them to read out the last four characters of their wallet. They should say <strong>{card.wallet.slice(-4)}</strong>.</p>
        {mode && mode !== card.mode && <p className="problem">This supplier is set up for {card.mode === "real" ? "real" : "practice"} money.</p>}
        <button className="button" onClick={() => keep(card)}>They match. Save supplier</button>
      </Screen>
    );
  }
  return (
    <Screen title="Add a supplier" back="/desk">
      <p className="lead">Send your supplier a link. They sign with their own wallet and send one back.</p>
      {link ? <ShareLink link={link} message={`${business} wants to pay you. Confirm your wallet here:`} /> : (
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          change(() => ({ business: business.trim() }));
          setLink(`${location.origin}/join#${packLink({ from: business.trim() })}`);
        }}>
          <Sheet><Field label="Your business name" required maxLength={60} value={business} onChange={(event) => setBusiness(event.target.value)} /></Sheet>
          <button className="button">Make the link</button>
        </form>
      )}
      {mode === "practice" && saved.practice && (
        <Sheet color="yellow"><h2>Just trying it out?</h2><p>Use our made-up supplier in Hong Kong.</p>
          <Action plain onAct={async () => keep(await makeCard(practiceWallet(saved.practice!.supplier), "practice", "Kwun Tong Parts", "Hong Kong"))}>Use the practice supplier</Action>
        </Sheet>
      )}
    </Screen>
  );
}

export function Join() {
  const { hash } = useLocation();
  const { wallet, mode } = useApp();
  const from = String((unpackLink(hash) as { from?: string } | null)?.from ?? "").slice(0, 60) || "Your buyer";
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [link, setLink] = useState("");
  return (
    <Screen title={`${from} wants to pay you`}>
      {!wallet ? <Connect why="Connect the wallet you want to be paid in. It costs nothing." /> : link ? (
        <><p className="lead">Done. Send this link back to {from}.</p><ShareLink link={link} message="Here are my payment details:" /></>
      ) : (
        <>
          <Sheet color="yellow">
            <Field label="Your business name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
            <Field label="City and country" maxLength={80} value={city} onChange={(event) => setCity(event.target.value)} />
            <Row label="Your wallet">{shortWallet(wallet.address)}</Row>
          </Sheet>
          <Action busy={mode === "real" ? "Check your wallet" : undefined} disabled={!name.trim() || !city.trim()} onAct={async () => {
            const { card } = await makeCard(wallet, mode!, name.trim(), city.trim());
            setLink(`${location.origin}/supplier#${packLink(card)}`);
          }}>Confirm my wallet</Action>
          <p className="small">Your wallet signs these details. It moves no money. Payments arrive in a private balance that only you can open.</p>
        </>
      )}
    </Screen>
  );
}
