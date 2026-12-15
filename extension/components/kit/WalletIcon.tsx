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
  | "success"
  | "plus"
  | "chevron"
  | "check"
  | "edit"
  | "shield"
  | "globe"
  | "timer"
  | "warning"
  | "code"
  | "coins"
  | "users"
  | "info"
  | "unlink"
  | "trash"
  | "external";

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
    case "plus":
      return <path d="M12 5v14M5 12h14" />;
    case "chevron":
      return <path d="m7 10 5 5 5-5" />;
    case "check":
      return <path d="m5.5 12.5 4 4 9-9.5" />;
    case "edit":
      return <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm9.5-13.5 4 4" />;
    case "shield":
      return (
        <>
          <path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.6 7 9 4.1-1.4 7-4.7 7-9V6z" />
          <path d="m9 12 2.2 2.2L15.5 10" />
        </>
      );
    case "globe":
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5S9.6 5.9 12 3.5Z" />
        </>
      );
    case "timer":
      return (
        <>
          <circle cx="12" cy="13" r="7.5" />
          <path d="M12 9v4l2.5 1.5M9.5 3h5" />
        </>
      );
    case "warning":
      return (
        <>
          <path d="M10.3 4.3 3 17.2A2 2 0 0 0 4.7 20h14.6a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9.5v4M12 16.8v.2" />
        </>
      );
    case "code":
      return <path d="m8.5 7.5-5 4.5 5 4.5m7-9 5 4.5-5 4.5M13.5 5l-3 14" />;
    case "coins":
      return (
        <>
          <ellipse cx="9" cy="7" rx="5.5" ry="2.5" />
          <path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5" />
          <ellipse cx="15" cy="13" rx="5.5" ry="2.5" />
          <path d="M9.5 13v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5v-4" />
        </>
      );
    case "users":
      return (
        <>
          <circle cx="9" cy="8.5" r="3.5" />
          <path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5M15.5 5.2a3.5 3.5 0 0 1 0 6.6M17.5 14.8c1.8.7 3 2.3 3.5 4.7" />
        </>
      );
    case "info":
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11v5.5M12 7.8v.2" />
        </>
      );
    case "unlink":
      return <path d="M9.5 14.5 7.7 16.3a3 3 0 0 1-4.2-4.2l2.6-2.6M14.5 9.5l1.8-1.8a3 3 0 0 1 4.2 4.2l-2.6 2.6M8 3v2.5M3 8h2.5M16 21v-2.5M21 16h-2.5" />;
    case "trash":
      return <path d="M4.5 7h15M10 4h4M6.5 7l.9 11.2A2 2 0 0 0 9.4 20h5.2a2 2 0 0 0 2-1.8L17.5 7M10 11v5M14 11v5" />;
    case "external":
      return <path d="M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4M13 4h7v7M20 4l-9 9" />;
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
