import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/kit/ui";
import { systemProgram } from "../../../lib/programs";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useTask, useWallet, notify, errorKey, payeeErrors } from "../wallet";
import { Header, Avatar, Alert, Line, SiteMark, Spinner, bomx, short, hostOf } from "../parts";
import { quotePayment, quoteCall, submit, describeCall, tokenChanges, allowanceChanges, callRiskSummary, staticWritableRisks, callRequest, type Simulation, type Decoded, type TokenChange, type AllowanceChange, type CallRisks, type StaticWritableRisk } from "../../../lib/ops";
import type { Payment, ContractCall } from "../../../lib/build";
import { api, type Chain } from "../../../lib/network";
import { formatUnits, parseMint } from "../../../lib/tokens";

type Prepared =
  | { kind: "none" }
  | { kind: "payment"; draft: Payment }
  | {
      kind: "call";
      draft?: ContractCall;
      sim: Simulation;
      decoded: Decoded;
      changes: (TokenChange & { decimals: number; symbol: string })[];
      allowances: (AllowanceChange & { decimals: number; symbol: string })[];
      risks: CallRisks;
      staticRisks: StaticWritableRisk[];
    };

export function Approval() {
  const { t } = useTranslation();
  const w = useWallet();
  const r = w.request!;
  const a = r.action;
  const [pick, setPick] = useState(w.account?.index ?? 0);
  const [chain, setChain] = useState<Chain>();
  const [prep, setPrep] = useState<Prepared>();
  const [problem, setProblem] = useState("");
  const { busy, error, run } = useTask();
  const index = a.method === "connect" ? pick : r.index!;
  const account = w.accounts.find((x) => x.index === index);

  useEffect(() => {
    void (async () => {
      if (a.method === "connect") return setPrep({ kind: "none" });
      if (!account || account.address !== r.address) throw Error("expired");
      const c = await w.chainFor();
      setChain(c);
      if ("network" in a && a.network && a.network !== c.network) throw Error("network");
      if (a.method === "signMessage") return setPrep({ kind: "none" });
      if (a.method === "signTransaction" || a.method === "sendTransaction") {
        const draft = await w.withSigner((s) => quotePayment(c, s, w.sent, a.to, BigInt(a.amountAtoms)), index);
        return setPrep({ kind: "payment", draft });
      }
      if (a.method !== "signContractCall" && a.method !== "sendContractCall") throw Error("invalid");
      const req = callRequest(a);
      const [q, decoded] = await Promise.all([
        w.withSigner((s) => quoteCall(c, s, w.sent, req, req.gasLimit), index),
        describeCall(w.net, a.program, a.data),
      ]);
      // Never swallow RPC errors in tokenChanges/allowanceChanges/mint lookups: fail closed so a 429/timeout
      // cannot hide a token drain, invert a loss into a gain, or misformat decimals by 10^18x.
      const [raw, rawAllow, staticRisks] = await Promise.all([
        tokenChanges(c.rpc, account.owner, q.sim),
        allowanceChanges(c.rpc, account.owner, q.sim),
        staticWritableRisks(c.rpc, account.owner, a.program, req.accounts),
      ]);
      const metaFor = async (mint: string) => {
        const postMint = q.sim.changed_accounts?.find((x) => x.id === mint)?.account;
        const [m, info] = await Promise.all([
          postMint ? Promise.resolve(postMint) : c.rpc.getAccount(mint),
          api(w.net, "/api/token/" + mint).catch(() => null),
        ]);
        const decimals = m?.data_hex ? parseMint(m.data_hex).decimals : 0;
        const symbol = typeof info?.metadata?.symbol === "string" ? info.metadata.symbol.replace(/[^\x20-\x7e]/g, "").slice(0, 10) : "";
        return { decimals, symbol };
      };
      const changes = await Promise.all(raw.map(async (x) => ({ ...x, ...(await metaFor(x.mint)) })));
      const allowances = await Promise.all(rawAllow.map(async (x) => ({ ...x, ...(await metaFor(x.mint)) })));
      const risks = callRiskSummary(account.owner, a.program, q.sim, req.accounts);
      setPrep({ kind: "call", draft: q.sim.ok ? q.draft : undefined, sim: q.sim, decoded, changes, allowances, risks, staticRisks });
    })().catch((e) => {
      const key = errorKey(e);
      setProblem(key);
      if (a.method !== "signTransaction" && a.method !== "sendTransaction") return;
      if (payeeErrors.includes(key) || key === "errors.rpc" || key === "errors.limited")
        void notify("reject", t(key, { lng: "en" }));
    });
  }, []);

  async function approve() {
    if (!(await notify("view"))) throw Error("expired");
    if (a.method === "connect") {
      await notify("approve", { address: account!.address, index });
      return;
    }
    const c = chain!;
    const base = { network: c.network, address: account!.address };
    if (a.method === "signMessage") {
      const proof = await w.withSigner((s) => s.signMessage(c.network, r.origin, a.message), index);
      await notify("approve", { ...proof, ...base, origin: r.origin });
      return;
    }
    if (!prep || prep.kind === "none" || (prep.kind === "call" && !prep.draft)) throw Error("invalid");
    const d = prep.draft!;
    const signed = await w.withSigner(
      (s) => (d.kind === "payment" ? s.signPayment(c.network, d.prepared, d.intent) : s.signCall(c.network, d.prepared, d.intent)),
      index,
    );
    if (a.method === "signTransaction" || a.method === "signContractCall") {
      await notify("approve", { ...signed, ...base });
      return;
    }
    const label = d.kind === "payment" ? t("activity.out") : (prep.kind === "call" && prep.decoded.instruction) || t("approval.call");
    const spent = d.kind === "payment" ? d.amount + d.fee : d.deposit + d.fee;
    await w.remember({
      txid: signed.txid,
      network: c.network,
      rpc: w.net.rpc,
      address: account!.address,
      time: Date.now(),
      status: "unknown",
      kind: d.kind === "payment" ? "payment" : "call",
      label: [hostOf(r.origin), prep.kind === "call" && systemProgram(prep.decoded.program), label].filter(Boolean).join(" · "),
      amount: "−" + bomx(spent) + " BOMX",
      outpoints: d.outpoints,
    });
    await submit(c, signed);
    await w.mark(signed.txid, "pending");
    await notify("approve", { txid: signed.txid, ...base });
  }

  const titles: Record<string, string> = {
    connect: "approval.connectTitle",
    signMessage: "approval.messageTitle",
    signTransaction: "approval.paymentTitle",
    sendTransaction: "approval.paymentTitle",
    signContractCall: "approval.callTitle",
    sendContractCall: "approval.callTitle",
  };
  const actions: Record<string, string> = {
    connect: "approval.connect",
    signMessage: "approval.sign",
    signTransaction: "approval.sign",
    sendTransaction: "approval.send",
    signContractCall: "approval.sign",
    sendContractCall: "approval.confirm",
  };
  const blocked = !!problem || !prep || (prep.kind === "call" && !prep.sim.ok);
  return (
    <>
      <Header left={<img className="mark" src="/bombyx.svg" width="26" alt="Bombyx" />} title={t(titles[a.method] ?? "approval.title")} />
      <main className="body approval">
        <div className="origin-card">
          <SiteMark origin={r.origin} size={40} />
          <div>
            <strong>{hostOf(r.origin)}</strong>
            <small>{r.origin}</small>
          </div>
        </div>
        {a.method === "connect" && (
          <>
            <p className="lead">{t("approval.connectText")}</p>
            <div className="field-label">{t("approval.chooseAccount")}</div>
            <div className="choices accounts" role="radiogroup">
              {w.accounts.map((x) => (
                <button key={x.index} role="radio" aria-checked={x.index === pick} onClick={() => setPick(x.index)}>
                  <Avatar seed={x.owner} size={28} />
                  <span>
                    <b>{x.name}</b>
                    <small>{short(x.address, 9, 6)}</small>
                  </span>
                  {x.index === pick && <WalletIcon name="check" size={18} />}
                </button>
              ))}
            </div>
            <ul className="permits">
              <li>
                <WalletIcon name="check" size={16} />
                {t("approval.permitAddress")}
              </li>
              <li>
                <WalletIcon name="shield" size={16} />
                {t("approval.permitAsk")}
              </li>
            </ul>
          </>
        )}
        {a.method === "signMessage" && (
          <>
            <p className="lead">{t("approval.messageText")}</p>
            <pre className="message" dir="auto">
              {a.message}
            </pre>
          </>
        )}
        {prep?.kind === "payment" && (
          <div className="card">
            <div className="review-amount small">
              <strong>{bomx(prep.draft.amount)}</strong>
              <span>BOMX</span>
            </div>
            <div className="addr">
              <small>{t("send.to")}</small>
              <code>{prep.draft.destination}</code>
            </div>
            <Line label={t("send.fee")}>{bomx(prep.draft.fee)} BOMX</Line>
            <Line label={t("send.total")} strong>
              {bomx(prep.draft.amount + prep.draft.fee)} BOMX
            </Line>
          </div>
        )}
        {prep?.kind === "call" && <CallReview prep={prep} />}
        {a.method !== "connect" && account && (
          <div className="from-line">
            <Avatar seed={account.owner} size={22} />
            <span>
              <b>{account.name}</b>
            </span>
            <code>{chain?.network ?? "…"}</code>
          </div>
        )}
        {!prep && !problem && (
          <div className="loading-line">
            <Spinner /> {t("approval.preparing")}
          </div>
        )}
        {(a.method === "sendTransaction" || a.method === "sendContractCall") && prep && !problem && (
          <p className="hint">{t("approval.broadcastNote")}</p>
        )}
        {(a.method === "signTransaction" || a.method === "signContractCall") && prep && !problem && (
          <p className="hint">This returns a signed transaction to the site without broadcasting it; the site may broadcast it later.</p>
        )}
        {problem && <Alert text={t(problem)} />}
        {error && <Alert text={t(error)} />}
      </main>
      <footer className="actions-footer row">
        <Button kind="secondary" disabled={busy} onClick={() => void notify("reject")}>
          {t("approval.reject")}
        </Button>
        <Button disabled={blocked || busy} onClick={() => void run(approve)} testid="approve">
          {busy && <Spinner />}
          {t(actions[a.method] ?? "approval.confirm")}
        </Button>
      </footer>
    </>
  );
}

function CallReview({ prep }: { prep: Extract<Prepared, { kind: "call" }> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { sim, decoded, draft, changes, allowances, risks, staticRisks } = prep;
  const verifiedSystem = systemProgram(decoded.program);
  return (
    <>
      <div className="card">
        <Line label={t("approval.program")}>
          <span className="program">
            {verifiedSystem ? (
              <b>{verifiedSystem}</b>
            ) : (
              decoded.name && <b title="Self-reported program name from contract IDL">{decoded.name} (unverified)</b>
            )}
            <code title={decoded.program}>{short(decoded.program, 6, 6)}</code>
          </span>
        </Line>
        <Line label={t("approval.instruction")}>
          {decoded.instruction ? (
            <code>
              {decoded.instruction}
              {!verifiedSystem && " (self-reported)"}
            </code>
          ) : (
            <span className="muted">{t("approval.unknownInstruction")}</span>
          )}
        </Line>
        {decoded.args.map(([k, v]) => (
          <Line key={k} label={<span className="arg">{k}</span>}>
            <code title={v}>{v.length > 24 ? short(v, 10, 8) : v}</code>
          </Line>
        ))}
        <button className="disclosure" onClick={() => setOpen(!open)} aria-expanded={open}>
          {t("approval.details")}
          <WalletIcon name="chevron" size={14} />
        </button>
        {open && (
          <div className="raw">
            <small>{t("approval.accounts")}</small>
            {(draft?.intent.accounts ?? []).map((x, i) => (
              <code key={i}>
                {x.writable ? "W " : "R "}
                {short(x.id, 10, 8)}
              </code>
            ))}
            <small>{t("approval.data")}</small>
            <code className="data">{draft?.intent.data || "—"}</code>
          </div>
        )}
      </div>
      <div className={"sim " + (sim.ok ? "ok" : "bad")}>
        <WalletIcon name={sim.ok ? "success" : "warning"} size={17} />
        <span>
          {sim.ok ? t("approval.simOk") : t("approval.simFail")}
          <small>{sim.ok ? t("approval.gas", { n: sim.gas_used.toLocaleString() }) : sim.error}</small>
        </span>
      </div>
      {!verifiedSystem && sim.ok && (
        <p className="hint">
          Simulation reflects current chain state only. An unverified contract can behave differently on-chain if block height or external state changes.
        </p>
      )}
      {risks.isLoaderCall && (
        <div className="card">
          <small className="card-title">Program loader operation (high risk)</small>
          <Line label="Warning">
            <b className="neg">
              {decoded.instruction === "set_authority"
                ? "Transfers or permanently renounces program authority"
                : decoded.instruction === "set_idl"
                  ? "Overwrites on-chain program IDL metadata"
                  : decoded.instruction === "upgrade" || decoded.instruction === "upgrade_from_buffer"
                    ? "Replaces executable on-chain program bytecode"
                    : decoded.instruction === "close_program"
                      ? "Permanently closes program and reclaims its rent"
                      : decoded.instruction === "write_buffer" || decoded.instruction === "close_buffer"
                        ? "Modifies or closes a program upgrade staging buffer"
                        : "Modifies on-chain program metadata / authority"}
            </b>
          </Line>
        </div>
      )}
      {staticRisks.length > 0 && (
        <div className="card">
          <small className="card-title">Writable sensitive accounts (warning)</small>
          {staticRisks.map((sr) => (
            <Line key={sr.id} label={<b className="neg">{sr.label}</b>}>
              <code title={sr.id}>{short(sr.id, 6, 4)}</code>
            </Line>
          ))}
        </div>
      )}
      {changes.length > 0 && (
        <div className="card">
          <small className="card-title">{t("approval.tokenChanges")}</small>
          {changes.map((c) => {
            const d = c.after - c.before;
            return (
              <Line
                key={c.account}
                label={
                  <span className="program">
                    {c.symbol && <b>{c.symbol}</b>}
                    <code title={c.mint}>{short(c.mint, 6, 4)}</code>
                  </span>
                }
              >
                <b className={d < 0n ? "neg" : "pos"}>
                  {d < 0n ? "−" : "+"}
                  {formatUnits(d < 0n ? -d : d, c.decimals)}
                </b>
              </Line>
            );
          })}
        </div>
      )}
      {allowances.length > 0 && (
        <div className="card">
          <small className="card-title">Spending approval (warning)</small>
          {allowances.map((al) => {
            const unlimited = al.after >= (1n << 63n);
            return (
              <Line
                key={al.account}
                label={
                  <span className="program">
                    <b>{al.symbol || short(al.mint, 6, 4)}</b>
                    <code title={al.spender}>to {short(al.spender, 6, 4)}</code>
                  </span>
                }
              >
                <b className={al.after > al.before ? "neg" : "pos"}>
                  {al.after === 0n ? "Revoked" : unlimited ? "Unlimited" : formatUnits(al.after, al.decimals)}
                </b>
              </Line>
            );
          })}
        </div>
      )}
      {risks.cpiSystemPrograms.length > 0 && (
        <div className="card">
          <small className="card-title">System program access (warning)</small>
          <Line label="Invokes / modifies">
            <b className="neg">{risks.cpiSystemPrograms.join(", ")}</b>
          </Line>
        </div>
      )}
      {risks.appended.length > 0 && (
        <div className="card">
          <small className="card-title">Contract BOMX payouts</small>
          {risks.appended.map((out, idx) => (
            <Line
              key={idx}
              label={
                out.recipient ? (
                  <code title={out.recipient}>{out.isOther ? `to ${short(out.recipient, 6, 4)}` : "to you"}</code>
                ) : (
                  <span>contract output</span>
                )
              }
            >
              <b className={out.isOther ? "neg" : "pos"}>{bomx(out.amount)} BOMX</b>
            </Line>
          ))}
        </div>
      )}
      {draft && (
        <div className="card">
          {draft.deposit > 0n && <Line label={t("approval.deposit")}>{bomx(draft.deposit)} BOMX</Line>}
          <Line label={t("send.fee")}>{bomx(draft.fee)} BOMX</Line>
          <Line label={t("send.total")} strong>
            {bomx(draft.deposit + draft.fee)} BOMX
          </Line>
        </div>
      )}
    </>
  );
}
