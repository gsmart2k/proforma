// A supplier signs their own name and wallet, so nobody can swap in a different address on the way.
import { verifyMessage } from "viem";
import type { Card, Mode, Supplier } from "./types";
import type { Wallet } from "./wallet";

const FIRST_LINE = "This is my business and this is where to pay me.";

export async function makeCard(wallet: Wallet, mode: Mode, name: string, city: string): Promise<Supplier> {
  const message = [FIRST_LINE, `Business: ${name}`, `Place: ${city}`, `Wallet: ${wallet.address}`, `Money: ${mode}`].join("\n");
  return { mode, name, city, wallet: wallet.address, card: { message, signature: await wallet.sign(message) } };
}

export async function readCard(card: Card): Promise<Supplier | null> {
  try {
    const found = card.message.match(/^(.+)\nBusiness: (.{1,80})\nPlace: (.{1,80})\nWallet: (0x[0-9a-f]{40})\nMoney: (real|practice)$/);
    if (!found || found[1] !== FIRST_LINE) return null;
    const [, , name, city, wallet, mode] = found;
    const ok = await verifyMessage({ address: wallet as `0x${string}`, message: card.message, signature: card.signature as `0x${string}` });
    return ok ? { name, city, wallet, mode: mode as Mode, card } : null;
  } catch {
    return null;
  }
}
