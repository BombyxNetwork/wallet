import { useTranslation } from "react-i18next";
import { formatBomx } from "@bombyx/sdk";
import { QuickAction } from "../../../../components/kit/ui";
import { WalletIcon } from "../../../../components/kit/WalletIcon";

export type Destination = "send" | "receive" | "history" | "settings";
export function WalletHome({
  busy,
  totals,
  go,
  refresh,
  explorer,
  network,
  hidden,
  hide,
}: {
  hidden: boolean;
  hide: (value: boolean) => void;
  busy: boolean;
  totals?: [bigint, bigint];
  go: (v: Destination | "network") => void;
  refresh: () => void;
  explorer: string;
  network: string;
}) {
  const { t } = useTranslation();
  const amount = (v?: bigint) => (hidden ? "••••" : v === undefined ? "—" : formatBomx(v));
  const total = amount(totals?.[0]);
  const loading = busy && !totals;
  return (
    <>
      <section className="hero" aria-busy={busy}>
        <button className="visibility" aria-label={t(hidden ? "show" : "hide")} onClick={() => hide(!hidden)}>
          {t("balance")}
          <WalletIcon name={hidden ? "hidden" : "eye"} size={16} />
        </button>
        <div className="balance">
          {loading ? (
            <span className="skeleton" />
          ) : (
            <>
              <strong style={{ fontSize: Math.min(44, 449 / total.length) }}>{total}</strong>
              <span>BOMX</span>
            </>
          )}
        </div>
        <div className="breakdown" data-testid="pp-wallet-balance-breakdown">
          <div>
            <small>{t("available")}</small>
            <b>{loading ? <span className="skeleton" /> : amount(totals?.[1])}</b>
          </div>
          <div>
            <small>{t("pending")}</small>
            <b>{loading ? <span className="skeleton" /> : amount(totals && totals[0] - totals[1])}</b>
          </div>
        </div>
      </section>
      <div className="actions">
        {(["send", "receive", "network"] as const).map((k) => (
          <QuickAction
            key={k}
            disabled={busy}
            icon={<WalletIcon name={k} size={22} />}
            primary={k === "send"}
            label={t(k)}
            onClick={() => go(k)}
          />
        ))}
        <a href={explorer} target="_blank" rel="noreferrer" className="pp-action">
          <span>
            <WalletIcon name="explorer" size={21} />
          </span>
          <span>{t("explorer")}</span>
        </a>
      </div>
      <div className="pair section-title">
        <h2>{t("assets")}</h2>
        <button className="tool" disabled={busy} onClick={refresh} aria-label={t("retry")}>
          <WalletIcon name="refresh" size={17} className={busy ? "spin" : ""} />
        </button>
      </div>
      <button className="asset" disabled={busy} onClick={() => go("receive")}>
        <span className="coin">
          <img src="/bombyx.svg" width="26" alt="" />
        </span>
        <span>
          Bombyx
          <small className="asset-network" title={network}>
            {network}
          </small>
        </span>
        <b>
          {loading ? <span className="skeleton" /> : total}
          <small>BOMX</small>
        </b>
        <WalletIcon name="back" className="arrow" size={16} />
      </button>
    </>
  );
}
