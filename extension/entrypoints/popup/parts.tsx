import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { taggedHash, utf8, toHex } from "@bombyx/sdk";
import { WalletIcon, type WalletIconName } from "../../components/kit/WalletIcon";
import type { TimedOutput } from "../../lib/outputs";
import { formatUnits } from "../../lib/tokens";

export const short = (v: string, a = 8, b = 6) => (v.length > a + b + 1 ? v.slice(0, a) + "…" + v.slice(-b) : v);
export const bomx = (atoms: bigint) => formatUnits(atoms, 8);

export function TimedAmounts({ outputs, height, hidden }: { outputs: TimedOutput[]; height?: number; hidden: boolean }) {
  return outputs.map(({ amount, unlockHeight }, i) => (
    <small key={i} className="timed-amount">
      {hidden ? "••••••" : bomx(BigInt(amount))} BOMX · {height != null && height >= unlockHeight ? "Unlocked at" : "Locked until"} mining height {unlockHeight}
    </small>
  ));
}

function hues(seed: string) {
  const h = taggedHash("bombyx/wallet-avatar", utf8(seed));
  return [((h[0]! << 8) | h[1]!) % 360, ((h[2]! << 8) | h[3]!) % 360, h[4]! % 4];
}
export function Avatar({ seed, size = 32, label }: { seed: string; size?: number; label?: string }) {
  const [a, b, shape] = hues(seed);
  const angle = [135, 45, 200, 300][shape];
  return (
    <i
      className="avatar"
      aria-hidden={!label}
      aria-label={label}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(${angle}deg, hsl(${a} 62% 62%), hsl(${b} 58% 38%))`,
      }}
    />
  );
}
export function TokenMark({ mint, symbol, size = 38 }: { mint: string; symbol: string; size?: number }) {
  const [a] = hues(mint);
  return (
    <i className="token-mark" style={{ width: size, height: size, background: `hsl(${a} 42% 46%)` }} aria-hidden>
      {(symbol || "?").slice(0, 2).toUpperCase()}
    </i>
  );
}
export function Coin({ size = 38 }: { size?: number }) {
  return (
    <i className="coin" style={{ width: size, height: size }} aria-hidden>
      <img src="/bombyx.svg" width={Math.round(size * 0.66)} alt="" />
    </i>
  );
}
export function SiteMark({ origin, size = 36 }: { origin: string; size?: number }) {
  const host = (() => {
    try {
      return new URL(origin).hostname.replace(/^www\./, "");
    } catch {
      return origin;
    }
  })();
  const [a] = hues(origin);
  return (
    <i className="site-mark" style={{ width: size, height: size, color: `hsl(${a} 50% 40%)` }} aria-hidden>
      {host.slice(0, 1).toUpperCase()}
    </i>
  );
}
export const hostOf = (origin: string) => {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
};

export function Header({
  title,
  back,
  right,
  left,
}: {
  title?: ReactNode;
  back?: () => void;
  right?: ReactNode;
  left?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header className={"bar" + (title ? "" : " plain")}>
      <div className="bar-side">
        {back ? (
          <button className="tool" onClick={back} aria-label={t("common.back")}>
            <WalletIcon name="back" size={20} />
          </button>
        ) : (
          left
        )}
      </div>
      {title && <strong className="bar-title">{title}</strong>}
      <div className="bar-side end">{right}</div>
    </header>
  );
}

export function Row({
  icon,
  label,
  hint,
  value,
  onClick,
  href,
  danger,
  chevron = !!onClick,
  testid,
}: {
  icon?: WalletIconName | ReactNode;
  label: ReactNode;
  hint?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  chevron?: boolean;
  testid?: string;
}) {
  const body = (
    <>
      {icon && <span className="row-icon">{typeof icon === "string" ? <WalletIcon name={icon as WalletIconName} size={19} /> : icon}</span>}
      <span className="row-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {value !== undefined && <span className="row-value">{value}</span>}
      {chevron && <WalletIcon name="back" className="row-chevron" size={15} />}
      {href && <WalletIcon name="external" className="row-chevron ext" size={15} />}
    </>
  );
  const cls = "row" + (danger ? " danger" : "");
  if (href)
    return (
      <a className={cls} href={href} target="_blank" rel="noreferrer" data-testid={testid}>
        {body}
      </a>
    );
  if (onClick)
    return (
      <button className={cls} onClick={onClick} data-testid={testid}>
        {body}
      </button>
    );
  return (
    <div className={cls} data-testid={testid}>
      {body}
    </div>
  );
}
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="group">
      {title && <h3>{title}</h3>}
      <div className="group-body">{children}</div>
    </section>
  );
}
export function Alert({ text, tone = "error" }: { text: string; tone?: "error" | "warn" | "info" }) {
  return (
    <div className={"alert " + tone} role={tone === "error" ? "alert" : "status"}>
      <WalletIcon name={tone === "info" ? "info" : tone === "warn" ? "warning" : "failed"} size={17} />
      <span>{text}</span>
    </div>
  );
}
export function Empty({ icon, title, text, children }: { icon: WalletIconName; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <WalletIcon name={icon} size={26} />
      </span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
export function useCopy() {
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(""), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  return {
    copied,
    copy: (text: string, tag = text) => void navigator.clipboard.writeText(text).then(() => setCopied(tag)),
  };
}
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  return (
    <button className="tool" onClick={() => copy(text)} aria-label={label ?? t("common.copy")} title={label ?? t("common.copy")}>
      <WalletIcon name={copied ? "check" : "copy"} size={17} />
    </button>
  );
}
export function Line({ label, children, strong }: { label: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div className={"line" + (strong ? " strong" : "")}>
      <span>{label}</span>
      <span className="line-value">{children}</span>
    </div>
  );
}
export function Spinner({ size = 17 }: { size?: number }) {
  return <WalletIcon name="loading" size={size} className="spin" />;
}
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className={"toggle" + (on ? " on" : "")} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}
export const avatarSeed = (owner: string) => toHex(utf8(owner)).slice(0, 64);
