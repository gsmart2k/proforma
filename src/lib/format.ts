import { formatUnits, parseUnits } from "viem";

export function money(units: string | bigint) {
  const [whole, part = ""] = formatUnits(BigInt(units), 18).split(".");
  const cents = part.replace(/0+$/, "").slice(0, 6).padEnd(2, "0");
  return `${BigInt(whole).toLocaleString("en")}.${cents}`;
}
/** "4,850.00" to base units, or null when it isn't an amount. */
export function toUnits(typed: string): string | null {
  const plain = typed.replace(/[,\s]/g, "");
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(plain)) return null;
  const units = parseUnits(plain, 18);
  return units > 0n ? units.toString() : null;
}
export const amountText = (value: string) => {
  const [number, coin] = value.split(" ");
  return `${money(parseUnits(number, 18))} ${coin}`;
};
export const day = (value: number | string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const shortWallet = (wallet: string) => `${wallet.slice(0, 6)}...${wallet.slice(-4)}`;
export const number = (no: number) => `No. ${String(no).padStart(4, "0")}`;
/** Nearest easy-to-hide amounts: many people move exactly 500 or 1,000. */
export const isRound = (units: string) => {
  const whole = BigInt(units) / 10n ** 18n;
  if (BigInt(units) % 10n ** 18n !== 0n) return false;
  return whole < 10n || /^[1-9]0*$|^[1-9]50*$/.test(whole.toString());
};
export function ago(time: number) {
  const hours = Math.floor((Date.now() - time) / 3_600_000);
  if (hours < 1) return "less than an hour ago";
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
