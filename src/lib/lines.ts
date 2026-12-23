import { digestCopy, makeCopy, packLink } from "../../shared/receipt.mjs";
import { api } from "./api";
import { amountText, day, shortWallet } from "./format";
import type { Copy, Line, LineName, Payment, SealedCopy } from "./types";

export const NAMES: Record<LineName, string> = {
  supplier: "Supplier", amount: "Amount", paidOn: "Paid on", goods: "Goods", invoice: "Invoice",
  formM: "Form M", supplierWallet: "Supplier's wallet", payerWallet: "Payer's wallet",
};
export const ORDER = Object.keys(NAMES) as LineName[];
export const show = (name: LineName, value: string) =>
  name === "amount" ? amountText(value) : name === "paidOn" ? day(value) : name.endsWith("Wallet") ? shortWallet(value) : value;

export function linesOf(payment: Payment): Record<LineName, Line> {
  const values: Partial<Record<LineName, string>> = {
    ...payment.checked, supplier: payment.supplier.name, goods: payment.goods, invoice: payment.invoice, formM: payment.formM,
  };
  return Object.fromEntries(ORDER.map((name) => [name, [payment.salts[name], values[name] ?? ""]])) as Record<LineName, Line>;
}

export async function shareCopy(payment: Payment, kind: Copy["kind"], names: LineName[]) {
  // The supplier's signed card names their wallet, so it only goes along when both are shown.
  const card = names.includes("supplier") && names.includes("supplierWallet") ? payment.supplier.card : undefined;
  const copy = makeCopy(kind, payment.receipt!, linesOf(payment), names, card) as Copy;
  const seal = await api.seal({ digest: digestCopy(copy), forever: kind === "supplier" });
  return `${location.origin}/${kind === "bank" ? "check" : "copy"}#${packLink({ copy, seal } satisfies SealedCopy)}`;
}
