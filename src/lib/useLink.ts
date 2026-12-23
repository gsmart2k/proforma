import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { checkCopy, unpackLink } from "../../shared/receipt.mjs";
import { readCard } from "./card";
import { useApp } from "./store";
import type { SealedCopy } from "./types";

type Verdict = "checking" | "ok" | "expired" | "changed";

/** Opens a shared copy from the part of the link after "#", which never reaches our server. */
export function useSharedCopy(kind: "bank" | "supplier") {
  const { hash } = useLocation();
  const { info } = useApp();
  const [result, setResult] = useState<{ verdict: Verdict; sealed?: SealedCopy; confirmed: boolean }>({ verdict: "checking", confirmed: false });
  useEffect(() => {
    if (!info) return;
    let live = true;
    (async () => {
      const sealed = unpackLink(hash) as SealedCopy | null;
      if (!sealed?.copy || sealed.copy.kind !== kind) return live && setResult({ verdict: "changed", confirmed: false });
      const verdict = checkCopy(sealed, info.publicKey) as Verdict;
      const { shown, card, receipt } = sealed.copy;
      const who = card && (await readCard(card));
      const confirmed = !!who && who.name === shown.supplier?.[1] && who.wallet === shown.supplierWallet?.[1] && who.mode === receipt.body.mode;
      if (live) setResult({ verdict, sealed, confirmed });
    })();
    return () => { live = false; };
  }, [hash, info, kind]);
  return result;
}
