import type { CSSProperties, ReactNode } from "react";
import { QrCode } from "../QrCode";
import { color, mono, radius, size, type } from "./theme";
export function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="wallet-frame"
      data-screen={label}
      data-testid={`pp-screen-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
      style={{
        background: color.panel,
        color: color.bone,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

export function Body({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      className="wallet-body"
      style={{
        flex: 1,
        minHeight: 0,
        padding: `6px ${size.padX}px 0`,
        overflow: "hidden",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Footer({ children, row }: { children: ReactNode; row?: boolean }) {
  return (
    <div
      className="wallet-footer"
      style={{
        padding: "12px 18px 16px",
        flexShrink: 0,
        display: row ? "grid" : "flex",
        gridTemplateColumns: row ? "1fr 1fr" : undefined,
        flexDirection: row ? undefined : "column",
        gap: 10,
      }}
    >
      {children}
    </div>
  );
}

export function Card({
  children,
  pad = 16,
  tone = "default",
  style,
  testid,
  onClick,
}: {
  children: ReactNode;
  pad?: number | string;
  tone?: "default" | "brass" | "red";
  style?: CSSProperties;
  testid?: string;
  onClick?: () => void;
}) {
  const ring = tone === "brass" ? color.ringBrass : tone === "red" ? color.ringRed : color.ring;
  const base: CSSProperties = {
    background: color.card,
    borderRadius: radius.card,
    boxShadow: ring,
    padding: typeof pad === "number" ? pad : pad,
    ...style,
  };

  if (onClick) {
    return (
      <button
        type="button"
        className="pp-card pp-interactive-card"
        data-testid={testid}
        data-tone={tone}
        onClick={onClick}
        style={{
          ...base,
          border: "none",
          font: "inherit",
          color: "inherit",
          textAlign: "left",
          width: "100%",
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <div data-testid={testid} data-tone={tone} style={base}>
      {children}
    </div>
  );
}

export function Button({
  children,
  kind = "primary",
  height,
  onClick,
  disabled,
  testid,
}: {
  children: ReactNode;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  height?: number;
  onClick?: () => void;
  disabled?: boolean;
  testid?: string;
}) {
  const base: CSSProperties = {
    width: "100%",
    fontFamily: "inherit",
    fontSize: kind === "primary" ? 16 : 15,
    fontWeight: 500,
    border: "none",
    borderRadius: radius.pill,
    cursor: disabled ? "not-allowed" : "pointer",
    height: height ?? (kind === "primary" ? size.cta : size.ctaSmall),
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  };

  const kinds: Record<string, CSSProperties> = {
    primary: {
      color: disabled ? color.text2 : color.panel,
      background: disabled ? color.control : color.bone,
    },
    secondary: { color: disabled ? color.text3 : color.bone, background: color.card },
    ghost: { color: disabled ? color.text3 : color.text2, background: "transparent", height: 24 },
    danger: {
      color: disabled ? color.text3 : color.red,
      background: "transparent",
      border: `1px solid ${disabled ? "rgba(196,112,94,.12)" : "rgba(196,112,94,.3)"}`,
    },
  };
  return (
    <button
      type="button"
      className={`cta ${kind}`}
      data-testid={testid}
      onClick={onClick}
      disabled={disabled}
      style={{ ...base, ...kinds[kind] }}
    >
      {children}
    </button>
  );
}

export const Money = ({ children, fg = color.bone, s = 13 }: { children: ReactNode; fg?: string; s?: number }) => (
  <span style={{ fontFamily: mono, fontSize: s, color: fg }}>{children}</span>
);

export function Balance({
  caption,
  value,
  deltaAmount,
  delta,
  deltaFg = color.green,
  deltaBg = color.greenSoft,
  note,
}: {
  caption?: string;
  value: string;

  deltaAmount?: string;
  delta?: string;
  deltaFg?: string;
  deltaBg?: string;
  note?: string;
}) {
  return (
    <div style={{ textAlign: "center" }}>
      {caption && <div style={{ ...type.label, color: color.text2, marginBottom: 8 }}>{caption}</div>}
      <div style={type.amount}>{value}</div>
      {(delta || deltaAmount) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            marginTop: 12,
          }}
        >
          {deltaAmount && (
            <Money s={14} fg={deltaFg}>
              {deltaAmount}
            </Money>
          )}
          {delta && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                background: deltaBg,
                borderRadius: radius.pill,
                padding: "6px 13px",
              }}
            >
              <Money fg={deltaFg}>{delta}</Money>
            </span>
          )}
        </div>
      )}
      {note && <div style={{ ...type.caption, color: color.text2, marginTop: 10 }}>{note}</div>}
    </div>
  );
}

export function QuickAction({
  icon,
  label,
  primary,
  soon,
  disabled,
  onClick,
  testid,
}: {
  icon: ReactNode;
  label: string;
  primary?: boolean;

  soon?: boolean;

  disabled?: boolean;
  onClick?: () => void;
  testid?: string;
}) {
  const off = soon || disabled;
  return (
    <button
      type="button"
      className="pp-action"
      onClick={off ? undefined : onClick}
      disabled={off}
      data-testid={testid}
      aria-disabled={off || undefined}
      style={{
        background: "none",
        border: "none",
        font: "inherit",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 9,
        cursor: off ? "default" : "pointer",
        opacity: off ? 0.45 : 1,
      }}
    >
      <span
        style={{
          width: 52,
          height: 52,
          borderRadius: "50%",
          background: primary ? color.brass : color.card,
          color: primary ? color.panel : color.bone,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </span>
      <span style={{ ...type.caption, color: primary ? color.brass : color.text2 }}>
        {label}
        {soon && <span style={{ ...type.numXs, color: color.text2, marginLeft: 4 }}>SOON</span>}
      </span>
    </button>
  );
}

export function QrBlock({
  value,
  dim = 184,
  overlay,
}: {
  value: string;
  dim?: number;

  overlay?: ReactNode;
}) {
  return (
    <div
      style={{
        boxShadow: color.ring,
        alignSelf: "center",
        position: "relative",
        width: dim,
        height: dim,
        background: "#fff",
        borderRadius: radius.card,
        padding: 14,
        boxSizing: "border-box",
      }}
    >
      <QrCode value={value} size={dim - 28} />
      {overlay && (
        <span
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: color.bone,
            borderRadius: "50%",
            padding: 4,
          }}
        >
          {overlay}
        </span>
      )}
    </div>
  );
}
