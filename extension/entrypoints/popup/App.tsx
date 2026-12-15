import React, { createContext, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WalletIcon } from "../../components/kit/WalletIcon";
import { WalletProvider, useWallet, token } from "./wallet";
import { Welcome, Unlock, Expired } from "./screens/Gate";
import { Home } from "./screens/Home";
import { Activity } from "./screens/Activity";
import { Send } from "./screens/Send";
import { Receive } from "./screens/Receive";
import { Accounts } from "./screens/Accounts";
import { Asset } from "./screens/Asset";
import { Settings, Sites, NetworkSettings, Password, Phrase, Reset, AutoLock } from "./screens/Settings";
import { Approval } from "./screens/Approval";

export type Route =
  | { name: "home" | "activity" | "settings" | "receive" | "accounts" | "sites" | "network" | "password" | "phrase" | "reset" | "autolock" }
  | { name: "send"; asset?: string }
  | { name: "asset"; mint: string };
type Nav = { route: Route; go: (r: Route) => void; back: () => void; tab: (r: Route) => void };
const NavCtx = createContext<Nav>(null!);
export const useNav = () => useContext(NavCtx);
const tabs = ["home", "activity", "settings"] as const;

function Router() {
  const { t, i18n } = useTranslation();
  const w = useWallet();
  const [stack, setStack] = useState<Route[]>([{ name: "home" }]);
  const route = stack.at(-1)!;
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage || "en";
  }, [i18n.resolvedLanguage]);
  useEffect(() => {
    if (w.phase === "ready" && !token) void w.refresh().catch(() => undefined);
  }, [w.phase, w.account?.index]);
  useEffect(() => {
    if (w.phase !== "ready") setStack([{ name: "home" }]);
  }, [w.phase]);
  const nav: Nav = {
    route,
    go: (r) => setStack((s) => [...s, r]),
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    tab: (r) => setStack([r]),
  };
  if (w.phase === "boot") return <div className="screen boot" />;
  if (w.phase === "expired") return <Expired />;
  if (w.phase === "welcome") return token ? <Expired /> : <Welcome />;
  if (w.phase === "locked") return <Unlock />;
  if (token)
    return (
      <div className="screen" data-screen="approval">
        <Approval />
      </div>
    );
  const views: Record<Route["name"], () => React.ReactElement> = {
    home: () => <Home />,
    activity: () => <Activity />,
    settings: () => <Settings />,
    send: () => <Send asset={route.name === "send" ? route.asset : undefined} />,
    receive: () => <Receive />,
    accounts: () => <Accounts />,
    asset: () => <Asset mint={route.name === "asset" ? route.mint : ""} />,
    sites: () => <Sites />,
    network: () => <NetworkSettings />,
    password: () => <Password />,
    phrase: () => <Phrase />,
    reset: () => <Reset />,
    autolock: () => <AutoLock />,
  };
  const tabbed = (tabs as readonly string[]).includes(route.name);
  return (
    <NavCtx.Provider value={nav}>
      <div className="screen" data-screen={route.name}>
        {views[route.name]()}
        {tabbed && (
          <nav className="tabs">
            {tabs.map((k) => (
              <button key={k} aria-current={k === route.name ? "page" : undefined} onClick={() => k !== route.name && nav.tab({ name: k })}>
                <WalletIcon name={k === "activity" ? "history" : k} size={20} />
                {t("nav." + k)}
              </button>
            ))}
          </nav>
        )}
      </div>
    </NavCtx.Provider>
  );
}

export default function App() {
  return (
    <WalletProvider>
      <Router />
    </WalletProvider>
  );
}
