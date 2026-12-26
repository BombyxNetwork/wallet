import { useTranslation } from "react-i18next";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useWallet } from "../wallet";
import { useNav } from "../App";
import { Avatar, Coin, TimedAmounts, TokenMark, Header, bomx, short, useCopy, Spinner } from "../parts";
import { addressLink, isDefault } from "../../../lib/network";
import { formatUnits } from "../../../lib/tokens";

export function AccountHeader() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const { copied, copy } = useCopy();
  const a = w.account!;
  return (
    <Header
      left={
        <button className="account-chip" onClick={() => nav.go({ name: "accounts" })} data-testid="account-switcher">
          <Avatar seed={a.owner} size={30} />
          <span>
            <b>{a.name}</b>
            <small>{short(a.address, 7, 5)}</small>
          </span>
          <WalletIcon name="chevron" size={15} />
        </button>
      }
      right={
        <>
          <button className="tool" onClick={() => copy(a.address)} aria-label={t("common.copyAddress")} title={t("common.copyAddress")}>
            <WalletIcon name={copied ? "check" : "copy"} size={17} />
          </button>
          <button className="tool" onClick={() => void w.lock()} aria-label={t("common.lock")} title={t("common.lock")}>
            <WalletIcon name="lock" size={18} />
          </button>
        </>
      }
    />
  );
}

export function NetworkPill() {
  const { t } = useTranslation();
  const w = useWallet();
  const state = w.chainError ? "down" : w.chain ? "up" : "wait";
  const name = w.chain?.network ?? (isDefault(w.net) ? "bombyx-devnet" : new URL(w.net.rpc).host);
  return (
    <span className={"net-pill " + state} title={w.chainError ? t(w.chainError) : w.net.rpc}>
      <i />
      {name}
    </span>
  );
}

export function Home() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const hidden = w.settings.hideBalance;
  const b = w.balance;
  const mask = (v: string) => (hidden ? "••••••" : v);
  const total = b ? b.available + b.held + b.rewards : undefined;
  const text = total === undefined ? "" : bomx(total);
  return (
    <>
      <AccountHeader />
      <main className="body">
        <section className="hero" aria-busy={w.loading}>
          <div className="hero-top">
            <NetworkPill />
            <button
              className="visibility"
              aria-label={t(hidden ? "home.show" : "home.hide")}
              onClick={() => void w.configure({ ...w.settings, hideBalance: !hidden })}
            >
              <WalletIcon name={hidden ? "hidden" : "eye"} size={16} />
            </button>
          </div>
          <div className="balance" data-testid="balance">
            {total === undefined ? (
              w.chainError ? (
                <span className="balance-error">{t(w.chainError)}</span>
              ) : (
                <span className="skeleton" />
              )
            ) : (
              <>
                <strong style={{ fontSize: hidden ? 36 : `min(42px, (100cqi - 60px) / ${text.length} * 1.6)` }}>{mask(text)}</strong>
                <span>BOMX</span>
              </>
            )}
          </div>
          {b && (b.rewards > 0n || b.held > 0n) && (
            <div className="breakdown">
              <div>
                <small>{t("home.available")}</small>
                <b>{mask(bomx(b.available))}</b>
              </div>
              <div>
                <small>{b.held > 0n ? t("home.inFlight") : t("home.rewards")}</small>
                <b>{mask(bomx(b.held > 0n ? b.held : b.rewards))}</b>
              </div>
            </div>
          )}
        </section>
        <div className="quick">
          {(
            [
              ["send", "send", () => nav.go({ name: "send" })],
              ["receive", "receive", () => nav.go({ name: "receive" })],
              ["history", "activity", () => nav.tab({ name: "activity" })],
            ] as const
          ).map(([icon, key, fn], i) => (
            <button key={key} className={"quick-action" + (i === 0 ? " primary" : "")} onClick={fn} data-testid={"action-" + key}>
              <span>
                <WalletIcon name={icon} size={21} />
              </span>
              {t("home." + key)}
            </button>
          ))}
          <a className="quick-action" href={addressLink(w.net, w.account!.address)} target="_blank" rel="noreferrer">
            <span>
              <WalletIcon name="explorer" size={20} />
            </span>
            {t("home.explorer")}
          </a>
        </div>
        <div className="section-head">
          <h2>{t("home.assets")}</h2>
          <button className="tool ghost" disabled={w.loading} onClick={() => void w.refresh().catch(() => undefined)} aria-label={t("common.refresh")}>
            {w.loading ? <Spinner size={16} /> : <WalletIcon name="refresh" size={16} />}
          </button>
        </div>
        <div className="assets">
          <button className="asset-row" onClick={() => nav.go({ name: "send" })} data-testid="asset-bomx">
            <Coin />
            <span className="asset-name">
              BOMX
              <small>Bombyx</small>
            </span>
            <b>{total === undefined ? <span className="skeleton" /> : mask(bomx(total))}</b>
          </button>
          {!!b?.timed.length && (
            <div className="card">
              <b>Recent timed outputs · Not spendable</b>
              <TimedAmounts outputs={b.timed} height={w.chain?.miningHeight} hidden={hidden} />
            </div>
          )}
          {w.tokens?.map((tk) => (
            <button key={tk.mint + tk.program} className="asset-row" onClick={() => nav.go({ name: "asset", mint: tk.mint })} data-testid={"asset-" + tk.mint}>
              <TokenMark mint={tk.mint} symbol={tk.symbol} />
              <span className="asset-name">
                {tk.symbol || short(tk.mint, 6, 4)}
                <small>{tk.name || t("home.unnamedToken")}</small>
              </span>
              <b>{mask(formatUnits(tk.amount, tk.decimals))}</b>
            </button>
          ))}
          {w.tokens && !w.tokens.length && <p className="assets-note">{t("home.noTokens")}</p>}
        </div>
      </main>
    </>
  );
}
