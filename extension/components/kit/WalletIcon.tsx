import type { SVGProps } from "react";

export type WalletIconName =
  | "moon"
  | "sun"
  | "lock"
  | "eye"
  | "hidden"
  | "explorer"
  | "network"
  | "language"
  | "refresh"
  | "key"
  | "back"
  | "close"
  | "copy"
  | "failed"
  | "history"
  | "home"
  | "loading"
  | "receive"
  | "send"
  | "settings"
  | "success";

interface WalletIconProps extends Omit<SVGProps<SVGSVGElement>, "children" | "name"> {
  name: WalletIconName;
  size?: number;
}

function Shape({ name }: { name: WalletIconName }) {
  switch (name) {
    case "moon":
      return <path d="M20.5 14A9 9 0 0 1 10 3.5a8.8 8.8 0 1 0 10.5 10.5Z" />;
    case "sun":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      );
    case "lock":
      return (
        <>
          <rect x="5" y="10" width="14" height="11" rx="3" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v1.5" />
        </>
      );
    case "eye":
    case "hidden":
      return (
        <>
          <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {name === "hidden" && <path d="M4 4l16 16" />}
        </>
      );
    case "explorer":
      return (
        <>
          <path d="M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4M11 13l9-9m-7 0h7v7" />
        </>
      );
    case "network":
      return (
        <>
          <circle cx="12" cy="5" r="3" />
          <circle cx="5" cy="18" r="3" />
          <circle cx="19" cy="18" r="3" />
          <path d="M10.5 8l-4 7m11 0-4-7M8 18h8" />
        </>
      );
    case "language":
      return (
        <>
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </>
      );
    case "refresh":
      return <path d="M20 10a8 8 0 0 0-14-3L4 10m0-5v5h5m-5 4a8 8 0 0 0 14 3l2-3m0 5v-5h-5" />;
    case "key":
      return (
        <>
          <path d="M10 10a6 6 0 1 1 4 4l-2 2H9v3H6v2H3v-4z" />
          <circle cx="16" cy="8" r="1" />
        </>
      );
    case "back":
      return <path d="M14.5 5.5 8 12l6.5 6.5" />;
    case "close":
      return (
        <>
          <path d="m7.6 7.6 8.8 8.8" />
          <path d="m16.4 7.6-8.8 8.8" />
        </>
      );
    case "copy":
      return (
        <>
          <rect x="8.5" y="8.5" width="11" height="11" rx="3.5" />
          <path d="M8.5 14.5H6A2.5 2.5 0 0 1 3.5 12V6A2.5 2.5 0 0 1 6 3.5h6A2.5 2.5 0 0 1 14.5 6v2.5" />
        </>
      );
    case "failed":
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m9.4 9.4 5.2 5.2" />
          <path d="m14.6 9.4-5.2 5.2" />
        </>
      );
    case "history":
      return (
        <>
          <path d="M3.6 12a8.4 8.4 0 1 1 2.6 6.1" />
          <path d="M3.6 8.2V12h3.8" />
          <path d="M12 7.8V12l3 1.9" />
        </>
      );
    case "home":
      return (
        <>
          <path d="M3.8 10.6 12 4l8.2 6.6" />
          <path d="M5.9 9.3V18a2.5 2.5 0 0 0 2.5 2.5h7.2a2.5 2.5 0 0 0 2.5-2.5V9.3" />
        </>
      );
    case "loading":
      return <path d="M12 3.5A8.5 8.5 0 1 1 3.5 12" />;
    case "receive":
      return <path d="M12 4.5v14M6.8 13.3l5.2 5.2 5.2-5.2" />;
    case "send":
      return <path d="M12 19.5v-14M6.8 10.7 12 5.5l5.2 5.2" />;
    case "settings":
      return (
        <>
          <path d="M4 8.5h5M14 8.5h6" />
          <circle cx="11.5" cy="8.5" r="2.5" />
          <path d="M4 15.5h2.5M11.5 15.5H20" />
          <circle cx="9" cy="15.5" r="2.5" />
        </>
      );
    case "success":
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m8.2 12.2 2.8 2.8 4.8-5.4" />
        </>
      );
  }
}

export function WalletIcon({ name, size = 24, ...props }: WalletIconProps) {
  return (
    <svg
      {...props}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <Shape name={name} />
    </svg>
  );
}
