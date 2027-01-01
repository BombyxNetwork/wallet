import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { parseAddress, toHex } from "@bombyx/sdk";
import { Button } from "../../../components/kit/ui";
import { systemProgram } from "../../../lib/programs";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useTask, useWallet, errorKey, payeeErrors } from "../wallet";
import { useNav } from "../App";
import { Header, Alert, Coin, TokenMark, Line, Spinner, Avatar, bomx, short } from "../parts";
import { formatUnits, parseUnits, type Token } from "../../../lib/tokens";
import { quotePayment, quoteToken, quoteCall, submit, confirmation, funding, type TokenQuote } from "../../../lib/ops";
import { sweepAmount, type Payment, type ContractCall } from "../../../lib/build";
import { txLink } from "../../../lib/network";
import type { Sent } from "../../../lib/keyring";

type Draft = { kind: "bomx"; payment: Payment } | { kind: "token"; quote: TokenQuote };
type Progress = { step: "open" | "wait" | "transfer" | "done" | "failed"; txid?: string; error?: string };

export function Send({ asset }: { asset?: string }) {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const a = w.account!;
  const tokens = w.tokens ?? [];
  const [mint, setMint] = useState(asset ?? "");
  const token = tokens.find((x) => x.mint === mint);
  const decimals = token ? token.decimals : 8;
  const symbol = token ? token.symbol || short(token.mint, 4, 3) : "BOMX";
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [progress, setProgress] = useState<Progress>();
  const { busy, error, setError, run } = useTask();
  const stop = useRef(false);
  useEffect(() => () => void (stop.current = true), []);

  const recipient = useMemo(() => {
    const v = to.trim();
    if (!v) return { ok: false, msg: "" };
    try {
      const raw = toHex(parseAddress(v, "dev"));
      if (raw === a.owner) return { ok: false, msg: "send.self" };
      return { ok: true, msg: "" };
    } catch {
      return { ok: false, msg: "send.badAddress" };
    }
  }, [to, a.owner]);
  const units = useMemo(() => {
    try {
      return amount.trim() ? parseUnits(amount, decimals) : undefined;
    } catch {
      return null;
    }
  }, [amount, decimals]);
  const available = token ? token.amount : (w.balance?.available ?? 0n);
  const over = units != null && (token || w.balance) !== undefined && units > available;
  const blocked = payeeErrors.includes(error);
  const ready = recipient.ok && !blocked && units && !over;

  async function max() {
    if (token) return setAmount(formatUnits(token.amount, token.decimals).replace(/,/g, ""));
    await run(async () => {
      const c = w.chain ?? (await w.chainFor());
      const v = await w.withSigner(async (s) => {
        const { payer, list, r } = await funding(c, s, w.sent);
        return sweepAmount(payer, list, recipient.ok ? to.trim() : s.address, r);
      });
      setAmount(formatUnits(v, 8).replace(/,/g, ""));
    });
  }
  async function review() {
    await run(async () => {
      const c = await w.chainFor();
      if (!units) throw Error("amount");
      const d: Draft = await w.withSigner(async (s) =>
        token
          ? { kind: "token" as const, quote: await quoteToken(c, s, w.sent, token, to.trim(), units) }
          : { kind: "bomx" as const, payment: await quotePayment(c, s, w.sent, to.trim(), units) },
      );
      setDraft(d);
    });
  }
  function entry(kind: Sent["kind"], txid: string, outpoints: string[], label: string, amt: string): Sent {
    return { txid, network: w.chain!.network, rpc: w.net.rpc, address: a.address, time: Date.now(), status: "unknown", kind, label, amount: amt, outpoints };
  }
  async function broadcast(kind: Sent["kind"], draftTx: Payment | ContractCall, label: string, amt: string) {
    const c = w.chain ?? (await w.chainFor());
    const signed = await w.withSigner((s) =>
      draftTx.kind === "payment" ? s.signPayment(c.network, draftTx.prepared, draftTx.intent) : s.signCall(c.network, draftTx.prepared, draftTx.intent),
    );
    const program = draftTx.kind === "call" && systemProgram(draftTx.intent.program);
    await w.remember(entry(kind, signed.txid, draftTx.outpoints, program ? program + " · " + label : label, amt));
    await submit(c, signed);
    await w.mark(signed.txid, "pending");
    return signed.txid;
  }
  async function confirm() {
    if (!draft) return;
    setError("");
    try {
      if (draft.kind === "bomx") {
        setProgress({ step: "transfer" });
        const txid = await broadcast("payment", draft.payment, t("activity.out"), "−" + bomx(draft.payment.amount) + " BOMX");
        setProgress({ step: "done", txid });
      } else {
        const q = draft.quote;
        const label = t("activity.tokenOut", { symbol });
        const amt = "−" + formatUnits(q.amount, q.token.decimals) + " " + symbol;
        let transfer = q.transfer?.draft;
        if (q.open) {
          setProgress({ step: "open" });
          const opened = await broadcast("call", q.open.draft, t("send.openAccount"), "−" + bomx(q.open.draft.deposit + q.open.draft.fee) + " BOMX");
          setProgress({ step: "wait", txid: opened });
          const c = w.chain!;
          if (!(await confirmation(c, opened, 180_000, () => stop.current))) throw Error("unknown");
          await w.mark(opened, "confirmed");
          const remainingSent = w.sent.filter((x) => x.txid !== opened);
          const next = await w.withSigner((s) => quoteCall(c, s, remainingSent, q.request));
          const nextWithdrawals = next.sim.withdrawals ?? next.sim.appended ?? [];
          if (!next.sim.ok || nextWithdrawals.length > 0) throw Error("simulation");
          if (next.draft.fee > q.estimate * 2n) throw Error("fee");
          transfer = next.draft;
        }
        setProgress({ step: "transfer" });
        const txid = await broadcast("token", transfer!, label, amt);
        setProgress({ step: "done", txid });
      }
      void w.refresh().catch(() => undefined);
    } catch (e) {
      setProgress((p) => ({ step: "failed", txid: p?.txid, error: errorKey(e) }));
    }
  }

  if (progress) return <Result progress={progress} symbol={symbol} onDone={() => nav.tab({ name: "home" })} />;
  if (draft)
    return (
      <>
        <Header title={t("send.review")} back={() => setDraft(undefined)} />
        <main className="body">
          <ReviewCard draft={draft} symbol={symbol} />
          <div className="from-line">
            <Avatar seed={a.owner} size={22} />
            <span>
              {t("send.from")} <b>{a.name}</b>
            </span>
            <code>{short(a.address, 7, 5)}</code>
          </div>
          {error && <Alert text={t(error)} />}
        </main>
        <footer className="actions-footer row">
          <Button kind="secondary" onClick={() => setDraft(undefined)}>
            {t("common.back")}
          </Button>
          <Button onClick={() => void confirm()} testid="confirm-send">
            {t("send.confirm")}
          </Button>
        </footer>
      </>
    );
  return (
    <>
      <Header title={t("send.title")} back={nav.back} />
      <main className="body form">
        <div className="field-label">{t("send.asset")}</div>
        <button className="asset-select" disabled={busy} onClick={() => setPicker(!picker)} aria-expanded={picker} data-testid="asset-select">
          {token ? <TokenMark mint={token.mint} symbol={token.symbol} size={30} /> : <Coin size={30} />}
          <span>
            {symbol}
            <small>
              {t("send.balance")}: {token ? formatUnits(token.amount, token.decimals) : w.balance ? bomx(w.balance.available) : "—"}
            </small>
          </span>
          <WalletIcon name="chevron" size={16} />
        </button>
        {picker && (
          <div className="picker" role="listbox">
            {[null, ...tokens].map((x: Token | null) => (
              <button
                key={x?.mint ?? "bomx"}
                role="option"
                aria-selected={(x?.mint ?? "") === mint}
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMint(x?.mint ?? "");
                  setAmount("");
                  setPicker(false);
                }}
              >
                {x ? <TokenMark mint={x.mint} symbol={x.symbol} size={26} /> : <Coin size={26} />}
                <span>{x ? x.symbol || short(x.mint, 4, 3) : "BOMX"}</span>
                <b>{x ? formatUnits(x.amount, x.decimals) : w.balance ? bomx(w.balance.available) : "—"}</b>
              </button>
            ))}
          </div>
        )}
        <label>
          {t("send.to")}
          <textarea
            className={recipient.msg || blocked ? "invalid" : recipient.ok ? "valid" : ""}
            disabled={busy}
            rows={2}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="dbx1…"
            value={to}
            onChange={(e) => {
              setError("");
              setTo(e.target.value.replace(/\s+/g, ""));
            }}
            data-testid="recipient"
          />
        </label>
        {(recipient.msg || blocked) && <small className="field-error">{t(recipient.msg || error)}</small>}
        <label>
          {t("send.amount")}
          <div className={"amount-box" + (units === null || over ? " invalid" : "")}>
            <input
              inputMode="decimal"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
              data-testid="amount"
            />
            <span className="amount-unit">{symbol}</span>
            <button className="max" disabled={busy || blocked} onClick={() => void max()}>
              {t("send.max")}
            </button>
          </div>
        </label>
        {(units === null || over) && <small className="field-error">{t(over ? "errors.funds" : "send.badAmount", { decimals })}</small>}
        {error && !blocked && <Alert text={t(error)} />}
      </main>
      <footer className="actions-footer">
        <Button disabled={!ready || busy} onClick={() => void review()} testid="review">
          {busy && <Spinner />}
          {t("send.next")}
        </Button>
      </footer>
    </>
  );
}

export function ReviewCard({ draft, symbol }: { draft: Draft; symbol: string }) {
  const { t } = useTranslation();
  if (draft.kind === "bomx") {
    const p = draft.payment;
    return (
      <div className="review">
        <div className="review-amount">
          <Coin size={44} />
          <strong>{bomx(p.amount)}</strong>
          <span>BOMX</span>
        </div>
        <div className="card">
          <div className="addr">
            <small>{t("send.to")}</small>
            <code>{p.destination}</code>
          </div>
          <Line label={t("send.amount")}>{bomx(p.amount)} BOMX</Line>
          <Line label={t("send.fee")}>{bomx(p.fee)} BOMX</Line>
          <Line label={t("send.total")} strong>
            {bomx(p.amount + p.fee)} BOMX
          </Line>
        </div>
      </div>
    );
  }
  const q = draft.quote;
  const program = systemProgram(q.token.program);
  const bomxCost = (q.open ? q.open.draft.deposit + q.open.draft.fee : 0n) + (q.transfer ? q.transfer.draft.fee : q.estimate);
  return (
    <div className="review">
      <div className="review-amount">
        <TokenMark mint={q.token.mint} symbol={q.token.symbol} size={44} />
        <strong>{formatUnits(q.amount, q.token.decimals)}</strong>
        <span>{symbol}</span>
      </div>
      <div className="card">
        <div className="addr">
          <small>{t("send.to")}</small>
          <code>{q.recipient}</code>
        </div>
        <Line label={t("send.token")}>
          <code title={q.token.mint}>{short(q.token.mint, 6, 6)}</code>
        </Line>
        <Line label={t("asset.program")}>
          {program ?? <code title={q.token.program}>{short(q.token.program, 6, 6)}</code>}
        </Line>
        {q.open && (
          <Line label={t("send.accountDeposit")}>{bomx(q.open.draft.deposit)} BOMX</Line>
        )}
        <Line label={t("send.fee")}>
          {q.open ? "≈ " : ""}
          {bomx(bomxCost - (q.open ? q.open.draft.deposit : 0n))} BOMX
        </Line>
        <Line label={t("send.totalBomx")} strong>
          {q.open ? "≈ " : ""}
          {bomx(bomxCost)} BOMX
        </Line>
      </div>
      {!program && (
        <Alert
          tone="warn"
          text={
            q.open
              ? "Unverified custom token program — verify the program ID before depositing BOMX."
              : "Unverified custom token program — verify the program ID before confirming."
          }
        />
      )}
      {q.open && <Alert tone="info" text={t("send.openNotice")} />}
    </div>
  );
}

function Result({ progress, symbol, onDone }: { progress: Progress; symbol: string; onDone: () => void }) {
  const { t } = useTranslation();
  const w = useWallet();
  const p = progress;
  const tx = p.txid ? w.sent.find((x) => x.txid === p.txid) : undefined;
  const confirmed = tx?.status === "confirmed";
  useEffect(() => {
    if (p.step !== "done" || !p.txid || confirmed) return;
    const timer = setInterval(() => {
      void (async () => {
        const c = w.chain ?? (await w.chainFor());
        const { status } = await c.rpc.txStatus(p.txid!);
        if (status === "confirmed") {
          await w.mark(p.txid!, "confirmed");
          void w.refresh().catch(() => undefined);
        }
      })().catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [p.step, p.txid, confirmed]);
  const icon = p.step === "failed" ? "failed" : p.step === "done" ? (confirmed ? "success" : "send") : null;
  return (
    <>
      <Header title={t("send.title")} />
      <main className="body result">
        <span className={"result-icon " + (p.step === "failed" ? "bad" : confirmed ? "good" : "")}>
          {icon ? <WalletIcon name={icon} size={34} /> : <Spinner size={30} />}
        </span>
        <h2>
          {p.step === "failed"
            ? t("send.failed")
            : p.step === "done"
              ? t(confirmed ? "send.confirmed" : "send.submitted")
              : t("send.step." + p.step)}
        </h2>
        <p>
          {p.step === "failed"
            ? t(p.error ?? "errors.generic")
            : p.step === "done"
              ? t(confirmed ? "send.confirmedText" : "send.submittedText", { symbol })
              : t("send.stepText." + p.step)}
        </p>
        {p.txid && (
          <a className="tx-link" href={txLink(w.net, p.txid)} target="_blank" rel="noreferrer">
            <code>{short(p.txid, 10, 8)}</code>
            <WalletIcon name="external" size={14} />
          </a>
        )}
      </main>
      <footer className="actions-footer">
        {p.step === "done" || p.step === "failed" ? (
          <Button onClick={onDone}>{t("common.done")}</Button>
        ) : (
          <small className="keep-open">{t("send.keepOpen")}</small>
        )}
      </footer>
    </>
  );
}
