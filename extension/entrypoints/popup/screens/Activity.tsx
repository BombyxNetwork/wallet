import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { systemProgram } from "../../../lib/programs";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { Button } from "../../../components/kit/ui";
import { useTask, useWallet } from "../wallet";
import { Header, Empty, Alert, TimedAmounts, short } from "../parts";
import { history, txLink, formatDelta, type Activity as Row } from "../../../lib/network";

function ago(t: (k: string, o: { n: number }) => string, time: number) {
  const s = Math.max(1, Math.round((Date.now() - time) / 1000));
  if (s < 60) return t("time.seconds", { n: s });
  if (s < 3600) return t("time.minutes", { n: Math.round(s / 60) });
  if (s < 86400) return t("time.hours", { n: Math.round(s / 3600) });
  return new Date(time).toLocaleDateString();
}

export function Activity() {
  const { t } = useTranslation();
  const w = useWallet();
  const a = w.account!;
  const [rows, setRows] = useState<Row[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const { busy, error, run } = useTask();
  const local = w.sent.filter((x) => x.address === a.address && x.rpc === w.net.rpc && x.status !== "confirmed");
  async function page(after = "") {
    const r = await history(w.net, a.address, after);
    setRows((prev) => (after && prev ? [...prev, ...r.transactions] : r.transactions));
    setCursor(r.next_cursor);
  }
  useEffect(() => {
    setRows(undefined);
    void run(() => page());
  }, [a.address, w.net.api]);
  useEffect(() => {
    if (!local.some((x) => x.status === "pending")) return;
    const timer = setInterval(() => {
      void (async () => {
        const c = w.chain ?? (await w.chainFor());
        for (const x of local.filter((x) => x.status === "pending")) {
          const { status } = await c.rpc.txStatus(x.txid);
          if (status === "confirmed") {
            await w.mark(x.txid, "confirmed");
            void page().catch(() => undefined);
            void w.refresh().catch(() => undefined);
          }
        }
      })().catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [local.map((x) => x.txid + x.status).join()]);
  const known = new Set(rows?.map((r) => r.txid));
  return (
    <>
      <Header title={t("activity.title")} />
      <main className="body list">
        {local
          .filter((x) => !known.has(x.txid))
          .map((x) => (
            <a key={x.txid} className="tx pending" href={txLink(w.net, x.txid)} target="_blank" rel="noreferrer">
              <span className="tx-icon">
                <WalletIcon name={x.kind === "call" ? "code" : "send"} size={18} />
              </span>
              <span className="tx-main">
                {x.label}
                <small>
                  <i className="dot" /> {t(x.status === "pending" ? "activity.pending" : "activity.unknown")} · {ago((k, o) => t(k, o), x.time)}
                </small>
              </span>
              <span className="tx-value">
                <b>{x.amount}</b>
              </span>
            </a>
          ))}
        {rows?.map((x) => {
          const n = BigInt(x.delta_atoms);
          const dir = n > 0n ? "in" : n < 0n ? "out" : "call";
          return (
            <a key={x.txid} className={"tx " + dir} href={txLink(w.net, x.txid)} target="_blank" rel="noreferrer" title={x.txid}>
              <span className="tx-icon">
                <WalletIcon name={dir === "in" ? "receive" : dir === "out" ? "send" : "code"} size={18} />
              </span>
              <span className="tx-main">
                {systemProgram(x.program) ?? t("activity." + dir)}
                <small>{short(x.txid, 8, 6)}</small>
                <TimedAmounts outputs={x.timed} height={w.chain?.miningHeight} hidden={w.settings.hideBalance} />
              </span>
              <span className="tx-value">
                <b>
                  {n > 0n ? "+" : ""}
                  {formatDelta(x.delta_atoms)} BOMX
                </b>
                <small>#{x.height.toLocaleString()}</small>
              </span>
            </a>
          );
        })}
        {busy &&
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="tx placeholder">
              <span className="skeleton round" />
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ))}
        {rows && !rows.length && !local.length && !busy && <Empty icon="history" title={t("activity.empty")} text={t("activity.emptyText")} />}
        {error && <Alert text={t(error)} />}
        {(error || cursor) && !busy && (
          <div className="more">
            <Button kind="secondary" onClick={() => void run(() => page(error ? "" : cursor || ""))}>
              {t(error ? "common.retry" : "activity.more")}
            </Button>
          </div>
        )}
      </main>
    </>
  );
}
