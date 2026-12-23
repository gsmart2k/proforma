import { Screen, Sheet } from "../ui";

const ROWS: [string, "white" | "yellow" | "pink" | "grey", string][] = [
  ["Your supplier", "yellow", "The payment to them: amount, goods, invoice and date. They don't see your Form M, your balance or your other suppliers."],
  ["Your bank", "pink", "Only the lines you tick, and only if you send the link."],
  ["Rivals and everyone else", "grey", "That you topped up, when, and how much. That someone cashed out, when, and how much. They don't see a payment between two private balances. If the amounts and times match, they can still guess."],
  ["NEAR Intents", "white", "The company that moves the money. It handles both wallets and the amount, and it may have to share records with the law."],
  ["Proforma", "white", "Our server passes your payment along, so it handles both wallets and the amount. It has no database and doesn't save them. Your goods, invoice and Form M never reach it."],
];
export const WhoSees = () => (
  <Screen title="Who can see what" back="/desk">
    <p className="lead">Private doesn't mean invisible. Here is what each side can see.</p>
    {ROWS.map(([who, color, what]) => <Sheet key={who} color={color}><h2>{who}</h2><p>{what}</p></Sheet>)}
    <p className="small">Your payments are kept on this device. The details inside a shared link stay after the # sign, a part browsers don't send to us. You still have to follow your bank's rules for paying for imports, including Form M.</p>
  </Screen>
);
