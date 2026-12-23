import { encodeFunctionData, erc20Abi, getAddress, numberToHex, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ASSETS } from "../../shared/assets.mjs";
import type { Coin } from "./types";

type Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<any>;
  on?(event: string, listener: (value: any) => void): void;
  removeListener?(event: string, listener: (value: any) => void): void;
};
export type FoundWallet = { id: string; name: string; icon?: string; provider: Provider };
export type Wallet = {
  address: string;
  sign(message: string): Promise<string>;
  /** Sends the coin on BNB Chain and returns the transaction hash. */
  send?(coin: Coin, to: string, amount: string): Promise<string>;
  provider?: Provider;
};

const BNB_CHAIN = 56;

/** Ask the browser which wallets are installed (EIP-6963), with the older way as a fallback. */
export function findWallets(): Promise<FoundWallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, FoundWallet>();
    const listen = (event: any) => {
      const { info, provider } = event.detail;
      found.set(info.rdns, { id: info.rdns, name: info.name, icon: info.icon, provider });
    };
    window.addEventListener("eip6963:announceProvider", listen);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", listen);
      const old = (window as any).ethereum as Provider | undefined;
      if (!found.size && old) found.set("browser", { id: "browser", name: "Browser wallet", provider: old });
      resolve([...found.values()]);
    }, 250);
  });
}

function friendly(error: any): Error {
  if (error?.code === 4001 || error?.code === "ACTION_REJECTED") return new Error("You cancelled it in your wallet. Nothing was sent.");
  if (error?.code === -32002) return new Error("Your wallet is already asking you something. Open it to continue.");
  return new Error(error?.message ? `Your wallet said: ${String(error.message).slice(0, 160)}` : "Your wallet didn't answer.");
}

async function useBnbChain(provider: Provider) {
  const chainId = numberToHex(BNB_CHAIN);
  if (Number(await provider.request({ method: "eth_chainId" })) === BNB_CHAIN) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error: any) {
    if (error?.code !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId, chainName: "BNB Smart Chain", nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
        rpcUrls: ["https://bsc-dataseed.bnbchain.org"], blockExplorerUrls: ["https://bscscan.com"],
      }],
    });
  }
}

export async function openWallet({ provider }: FoundWallet, quietly = false): Promise<Wallet | null> {
  try {
    const [address] = await provider.request({ method: quietly ? "eth_accounts" : "eth_requestAccounts" });
    if (!address) return null;
    return {
      address: address.toLowerCase(),
      provider,
      sign: (message) =>
        provider.request({ method: "personal_sign", params: [stringToHex(message), address] }).catch((error) => { throw friendly(error); }),
      async send(coin, to, amount) {
        try {
          await useBnbChain(provider);
          const token = ASSETS[coin].contract as `0x${string}`;
          const held = await provider.request({
            method: "eth_call",
            params: [{ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "balanceOf", args: [address] }) }, "latest"],
          });
          if (BigInt(held) < BigInt(amount)) throw { message: `there isn't enough ${coin} on BNB Chain` };
          const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [getAddress(to), BigInt(amount)] });
          return await provider.request({ method: "eth_sendTransaction", params: [{ from: address, to: token, data, value: "0x0" }] });
        } catch (error) {
          throw friendly(error);
        }
      },
    };
  } catch (error) {
    if (quietly) return null;
    throw friendly(error);
  }
}

/** A throwaway wallet kept in this browser. It only ever holds practice money. */
export function practiceWallet(key: string): Wallet {
  const account = privateKeyToAccount(key as `0x${string}`);
  return { address: account.address.toLowerCase(), sign: (message) => account.signMessage({ message }) };
}
