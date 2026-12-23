import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { money, day, number } from "../lib/format";
import { shareCopy } from "../lib/lines";
import { useApp } from "../lib/store";
import { Action, Problem, Row, Screen, Sheet, ShareLink } from "../ui";

export function PaymentPage() {
  const { id = "" } = useParams();
  const { saved, followPayment } = useApp();
  const payment = saved.payments.find((one) => one.id === id);
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => { followPayment(id).catch((error) => setProblem(error.message)); }, [id]);
  if (!payment) return <Screen title="Payment not found" back="/desk"><p className="lead">Payments are kept on the device you paid from. Open it there.</p></Screen>;

  const { state, receipt } = payment;
  const stopped = state === "FAILED" || state === "REFUNDED";
  const title = state === "SUCCESS" ? "Paid" : stopped ? "Not paid" : "On its way";
  return (
    <Screen title={title} back="/desk">
      <p className="lead" aria-live="polite">
        {state === "SUCCESS" ? `${payment.supplier.name} has the money.`
          : stopped ? "This payment didn't go through. The money goes back to your private balance."
          : "This usually takes under a minute. Please don't pay again while you wait."}
      </p>
      <Sheet>
        <div className="head"><strong>Your copy</strong><span className="typed">{number(payment.no)}</span></div>
        <Row label="Supplier">{payment.supplier.name}</Row>
        <Row label="Amount">{money(payment.amount)} {payment.coin}</Row>
        <Row label="Goods">{payment.goods}</Row>
        <Row label="Invoice">{payment.invoice}</Row>
        {payment.formM && <Row label="Form M">{payment.formM}</Row>}
        <Row label="Date">{day(payment.at)}</Row>
      </Sheet>
      <Problem>{problem}</Problem>
      {receipt && (link ? <Sheet color="yellow"><h2>Supplier's copy</h2><ShareLink link={link} message={`Payment for invoice ${payment.invoice}`} /></Sheet> : (
        <div className="bottom">
          <Action onAct={async () => setLink(await shareCopy(payment, "supplier", ["supplier", "supplierWallet", "amount", "paidOn", "goods", "invoice"]))}>Send the supplier's copy</Action>
          <Link className="button plain" to={`/payment/${id}/bank`}>Make the bank's copy</Link>
        </div>
      ))}
      {link && <Link className="button plain" to={`/payment/${id}/bank`}>Make the bank's copy</Link>}
    </Screen>
  );
}
