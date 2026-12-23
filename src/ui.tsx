import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { shortWallet } from "./lib/format";
import { useApp } from "./lib/store";
import { findWallets, type FoundWallet } from "./lib/wallet";

export const Logo = () => (
  <Link to="/" className="logo">
    <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" stroke="#14161f" strokeWidth="2">
      <path fill="#ffb3cb" d="M13 13h14v14H13z" /><path fill="#ffe14d" d="M7 7h14v14H7z" /><path fill="#fff" d="M1 1h14v14H1z" />
    </svg>
    Proforma
  </Link>
);

export function useTitle(title: string) {
  useEffect(() => { document.title = title === "Proforma" ? title : `${title} | Proforma`; }, [title]);
}

/** Every app screen: who you are at the top, then a title and the content. */
export function Screen({ title, back, wide, children }: { title: string; back?: string; wide?: boolean; children: ReactNode }) {
  const { mode, saved, change, wallet, leave } = useApp();
  useTitle(title);
  return (
    <div className="page">
      {mode === "practice" && (
        <div className="strip">
          <span>Practice money. You're the {saved.who === "importer" ? "buyer" : "supplier"}.</span>
          <button className="text" onClick={() => change((now) => ({ who: now.who === "importer" ? "supplier" : "importer" }))}>
            Be the {saved.who === "importer" ? "supplier" : "buyer"}
          </button>
        </div>
      )}
      {mode === "real" && wallet && (
        <div className="strip real">
          <span>Real money. Wallet {shortWallet(wallet.address)}</span>
          <button className="text" onClick={leave}>Disconnect</button>
        </div>
      )}
      <main className={wide ? "screen wide" : "screen"}>
        <header className="bar">
          {back ? (
            <Link to={back} className="back" aria-label="Back">
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M15 5l-7 7 7 7" /></svg>
            </Link>
          ) : <Logo />}
          <h1>{title}</h1>
        </header>
        {children}
      </main>
    </div>
  );
}

export const Sheet = ({ color = "white", children }: { color?: "white" | "yellow" | "pink" | "grey"; children: ReactNode }) => (
  <section className={`sheet ${color}`}>{children}</section>
);
export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="row"><span className="label">{label}</span><span className="typed">{children}</span></div>
);
export const Hidden = ({ width = "60%" }: { width?: string }) => <span role="img" aria-label="Hidden" className="hidden" style={{ width }} />;

export function Field({ label, note, error, ...input }: { label: string; note?: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="typed" autoComplete="off" aria-invalid={!!error} aria-describedby={error || note ? id + "n" : undefined} {...input} />
      {(error || note) && <p id={id + "n"} className={error ? "wrong" : "small"}>{error ?? note}</p>}
    </div>
  );
}
export const Problem = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="problem">{children}</p> : null);

/** A button that can be busy, and shows what went wrong underneath. */
export function Action({ children, busy, onAct, plain, disabled }: {
  children: ReactNode; busy?: string; onAct: () => Promise<unknown>; plain?: boolean; disabled?: boolean;
}) {
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  return (
    <>
      <Problem>{problem}</Problem>
      <button className={plain ? "button plain" : "button"} disabled={working || disabled} onClick={async () => {
        setWorking(true); setProblem("");
        try { await onAct(); } catch (error: any) { setProblem(error.message); } finally { setWorking(false); }
      }}>{working ? busy ?? "One moment..." : children}</button>
    </>
  );
}

export function ShareLink({ link, message }: { link: string; message: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = "share" in navigator;
  return (
    <div className="share">
      <label className="label" htmlFor="share">Your link</label>
      <input id="share" className="typed link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <button className="button" onClick={async () => {
        await navigator.clipboard.writeText(link).then(() => setCopied(true), () => document.querySelector<HTMLInputElement>("#share")?.select());
      }}>{copied ? "Copied" : "Copy link"}</button>
      {canShare && <button className="button plain" onClick={() => navigator.share({ text: message, url: link }).catch(() => {})}>Send it</button>}
      <p className="small">Anyone with this link can read it, so send it only to them.</p>
    </div>
  );
}

/** Shown wherever a wallet is needed and none is connected. */
export function Connect({ why }: { why: string }) {
  const { info, startPractice, startReal } = useApp();
  const [wallets, setWallets] = useState<FoundWallet[] | null>(null);
  useEffect(() => { findWallets().then(setWallets); }, []);
  return (
    <div className="stack">
      <p className="lead">{why}</p>
      <Sheet>
        <h2>Try it with practice money</h2>
        <p>Nothing to install. You get a practice wallet and a practice supplier to pay.</p>
        <button className="button" onClick={startPractice}>Start practising</button>
      </Sheet>
      {info?.real && (
        <Sheet>
          <h2>Use your own wallet</h2>
          <p>Real USDT or USDC on BNB Chain. While we're testing, each payment stops at {info.maxReal} dollars.</p>
          {wallets?.map((one) => <Action key={one.id} plain busy="Check your wallet" onAct={() => startReal(one)}>{one.name}</Action>)}
          {wallets?.length === 0 && <p className="small">We can't find a wallet here. On a phone, open this page inside your wallet app's browser.</p>}
        </Sheet>
      )}
    </div>
  );
}
