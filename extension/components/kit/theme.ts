import type { CSSProperties } from "react";

export const color = {
  page: "var(--p2-canvas)",
  panel: "var(--p2-panel)",
  card: "var(--p2-card)",
  control: "var(--p2-control)",
  track: "var(--p2-track)",
  hairline: "var(--p2-hairline-row)",
  ring: "var(--p2-inset-hairline)",
  ringBrass: "var(--p2-ring-brass)",
  ringRed: "var(--p2-ring-red)",
  bone: "var(--p2-ink)",
  text2: "var(--p2-muted)",
  text3: "var(--p2-faint)",
  brass: "var(--p2-brass)",
  brassSoft: "var(--p2-brass-soft)",
  green: "var(--p2-gain)",
  greenSoft: "var(--p2-gain-bg)",
  red: "var(--p2-loss)",
  redSoft: "var(--p2-red-soft)",

  status: "var(--p2-status)",
  statusSoft: "var(--p2-status-soft)",
} as const;

export const size = {
  frameW: 375,
  frameH: 600,
  header: 56,
  tabBar: 68,
  padX: 18,
  cta: 48,
  ctaSmall: 46,
  chip: 34,
  navButton: 32,
} as const;

export const radius = { panel: 22, card: 18, small: 18, pill: 999 } as const;

export const mono = "var(--p2-font-mono)";
export const sans = "var(--p2-font)";

export const type = {
  amount: { fontFamily: mono, fontSize: 42, lineHeight: "46px", letterSpacing: "-.04em" },
  amountMd: { fontFamily: mono, fontSize: 34, lineHeight: "38px", letterSpacing: "-.035em" },
  amountSm: { fontFamily: mono, fontSize: 30, lineHeight: "34px", letterSpacing: "-.034em" },
  title: { fontSize: 22, letterSpacing: "-.026em" },
  question: { fontSize: 19, lineHeight: 1.36, letterSpacing: "-.02em" },
  navTitle: { fontSize: 15, fontWeight: 500 },
  rowTitle: { fontSize: 14, fontWeight: 500 },
  body: { fontSize: 14, lineHeight: 1.6 },
  label: { fontSize: 13 },
  caption: { fontSize: 12 },
  overline: { fontFamily: mono, fontSize: 11, letterSpacing: ".13em" },
  numSm: { fontFamily: mono, fontSize: 13 },
  numXs: { fontFamily: mono, fontSize: 11 },
} as const satisfies Record<string, CSSProperties>;
