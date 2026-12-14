import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatBomx, parseBomx, parseDec, MAX_AMOUNT } from "@bombyx/sdk";
import { recoveryWords } from "@bombyx/sdk/signing";
import { languages } from "../../lib/i18n";
import { seal, unlock, reveal, type Vault } from "../../lib/vault";
import {
  connect,
  defaults,
  endpoint,
  history,
  payment,
  formatDelta,
  type Network,
  type Signer,
  type Payment,
  type Activity,
} from "../../lib/network";
import type { Approval } from "../../lib/provider";
import { Frame, Body, Footer, Button, QrBlock } from "../../components/kit/ui";
import { ThemeButton } from "./ThemeButton";
import { WalletIcon } from "../../components/kit/WalletIcon";
import { WalletHome, type Destination } from "./screens/wallet/WalletHome";
import { MnemonicGrid } from "./screens/wallet/MnemonicGrid";

type Screen =
  | Destination
  | "boot"
  | "welcome"
  | "create"
  | "import"
  | "unlock"
  | "home"
  | "review"
  | "result"
  | "export"
  | "phrase"
  | "network"
  | "approval"
  | "expired";
type Broadcast = {
  txid: string;
  rpc: string;
  network: string;
  address: string;
  time: number;
  status: "pending" | "unknown" | "confirmed";
};
const token = location.hash.slice(1);
const short = (v: string) => v.slice(0, 9) + "…" + v.slice(-7);
const storage = chrome.storage.local;
const notify = (type: string, result?: unknown) => chrome.runtime.sendMessage({ type, token, result });

function rpcHost(rpc: string) {
  try {
    return new URL(rpc).host;
  } catch {
    return rpc;
  }
}

export default function App() {
  const { t, i18n } = useTranslation();
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage || "en";
  }, [i18n.resolvedLanguage]);
  const [screen, setScreen] = useState<Screen>("boot");
  const [vault, setVault] = useState<Vault>();
  const [net, setNet] = useState<Network>(defaults);
  const host = rpcHost(net.rpc);
  const [form, setForm] = useState<Network>(defaults);
  const [request, setRequest] = useState<Approval>();
  const [pw, setPw] = useState("");
  const [repeat, setRepeat] = useState("");
  const [words, setWords] = useState("");
  const [passwordStep, setPasswordStep] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [draft, setDraft] = useState<Payment>();
  const [network, setNetwork] = useState("");
  const [totals, setTotals] = useState<[bigint, bigint]>();
  const [rows, setRows] = useState<Activity[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [last, setLast] = useState<Broadcast>();
  const signer = useRef<Signer | undefined>(undefined);
  const generation = useRef(0);
  const address = signer.current?.address || "";
  const action = request?.action;
  const [networkBack, setNetworkBack] = useState<"settings" | "send" | "home">("settings");
  const [balanceHidden, setBalanceHidden] = useState(false);
  function wipe() {
    generation.current++;
    signer.current?.close();
    signer.current = undefined;
    setWords("");
    setPw("");
    setRepeat("");
    setDraft(undefined);
    setTotals(undefined);
    setNetwork("");
    setPasswordStep(false);
    setSaved(false);
    setAmount("");
    setTo("");
    setRows([]);
    setCursor(null);
    setError("");
    setBusy(false);
  }
  function lock() {
    wipe();
    if (token) {
      void notify("reject");
      window.close();
      return;
    }
    void notify("lock");
    setScreen("unlock");
  }
  useEffect(() => {
    let active = true;
    async function init() {
      await storage.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
      const { vault, net = defaults, last } = await storage.get(["vault", "net", "last"]);
      const req = token ? await notify("view") : null;
      if (!active) return;
      setNet(net);
      setForm(net);
      setVault(vault);
      setLast(last);
      setRequest(req);
      setScreen(token && !req ? "expired" : vault ? "unlock" : "welcome");
    }
    init().catch(() => setScreen("expired"));
    const close = () => signer.current?.close();
    window.addEventListener("pagehide", close);
    return () => {
      active = false;
      close();
      window.removeEventListener("pagehide", close);
    };
  }, []);
  useEffect(() => {
    if (!token) return;
    const expires = setTimeout(() => {
      void notify("reject");
      window.close();
    }, 120000);
    return () => clearTimeout(expires);
  }, []);
  useEffect(() => {
    if (!address) return;
    const timer = setTimeout(lock, 120000);
    return () => clearTimeout(timer);
  }, [address, screen]);
  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timeout);
  }, [copied]);
  async function run(task: () => Promise<void>, fallback = "error") {
    if (busy) return;
    const g = generation.current;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      if (g === generation.current)
        setError(
          e instanceof Error && ["funds", "wrong", "access", "weak", "invalid", "expired"].includes(e.message)
            ? e.message
            : fallback,
        );
    } finally {
      if (g === generation.current) setBusy(false);
    }
  }
  async function refresh(s: Signer, n: Network) {
    const { rpc, network } = await connect(n);
    const coins = await rpc.getUtxos(s.owner);
    if (signer.current !== s) return;
    const total = coins.reduce((v, c) => v + parseDec(c.amount, "balance", MAX_AMOUNT), 0n);
    if (total > MAX_AMOUNT) throw Error("balance");
    setNetwork(network);
    setTotals([total, total]);
  }
  async function access() {
    let v = vault;
    if (!v) {
      if (pw.length < 12 || pw !== repeat) throw Error("weak");
      if (screen === "create" && !saved) throw Error("invalid");
      try {
        v = await seal(words, pw);
      } catch {
        throw Error("invalid");
      }
      await navigator.locks.request("bombyx-create", async () => {
        if ((await storage.get("vault")).vault) throw Error("expired");
        await storage.set({ vault: v });
      });
      setVault(v);
    }
    const s = await unlock(v, pw).catch(() => {
      throw Error("wrong");
    });
    setPw("");
    setRepeat("");
    setWords("");
    signer.current = s;
    if (!request) {
      setScreen("home");
      await refresh(s, net);
      return;
    }
    if (request.address && request.address !== s.address) {
      wipe();
      setScreen("expired");
      return;
    }
    setScreen("approval");
    if (request.action.method === "connect") return;
    const data = await connect(net);
    if (request.action.method === "signTransaction") {
      const coins = await data.rpc.getUtxos(s.owner);
      if (signer.current !== s) return;
      setDraft(payment(s, coins, request.action.to, request.action.amountAtoms));
    }
    if (signer.current === s) setNetwork(data.network);
  }
  function go(next: Screen) {
    if (busy) return;
    setError("");
    setPw("");
    setRepeat("");
    setPasswordStep(false);
    setSaved(false);
    setWords(next === "create" ? recoveryWords() : "");
    setCopied(false);
    setDraft(undefined);
    setScreen(next);
    if (next === "history") {
      setRows([]);
      setCursor(null);
      void run(() => loadHistory());
    }
    if (next === "network") {
      setForm(net);
      setNetworkBack(screen === "send" || screen === "home" ? screen : "settings");
    }
  }
  async function loadHistory(after = "") {
    const s = signer.current!;
    const data = await connect(net);
    const page = await history(net, s.address, data.network, after);
    if (signer.current !== s) return;
    setRows((prev) => (after ? [...prev, ...page.transactions] : page.transactions));
    setCursor(page.next_cursor);
  }
  async function review() {
    if (net.rpc === defaults.rpc) throw Error("access");
    const s = signer.current!;
    const data = await connect(net);
    const coins = await data.rpc.getUtxos(s.owner);
    if (signer.current !== s) return;
    setDraft(payment(s, coins, to.trim(), String(parseBomx(amount))));
    setNetwork(data.network);
    setScreen("review");
  }
  async function approve() {
    const s = signer.current!;
    if (request) {
      if (!(await notify("view"))) throw Error("expired");
      if (action?.method === "connect") {
        await notify("approve", s.address);
        return;
      }
      if (action?.method === "signMessage") {
        const proof = s.signMessage(network, request.origin, action.message);
        await notify("approve", { ...proof, network, origin: request.origin, address: s.address });
        return;
      }
    }
    if (!draft) throw Error("invalid");
    const signed = s.signPayment(network, draft.prepared, draft.intent);
    if (request) {
      await notify("approve", { ...signed, network, address: s.address });
      return;
    }
    const data = await connect(net);
    if (signer.current !== s || data.network !== network) throw Error("expired");
    const record: Broadcast = {
      txid: signed.txid,
      network,
      rpc: net.rpc,
      address: s.address,
      time: Date.now(),
      status: "unknown",
    };
    await storage.set({ last: record });
    setLast(record);
    setScreen("result");
    setDraft(undefined);
    setAmount("");
    setTo("");
    if (signer.current !== s) return;
    const id = await data.rpc.sendRawTx(signed.tx_hex);
    if (id !== signed.txid) throw Error("unknown");
    record.status = "pending";
    setLast({ ...record });
    await storage.set({ last: record });
    await refresh(s, net);
  }
  async function check() {
    if (!last || last.rpc !== net.rpc) return;
    const data = await connect(net);
    if (data.network !== last.network) throw Error("network");
    const { status } = await data.rpc.txStatus(last.txid);
    const updated: Broadcast = {
      ...last,
      status: status === "confirmed" ? "confirmed" : status === "mempool" ? "pending" : "unknown",
    };
    await storage.set({ last: updated });
    setLast(updated);
  }
  async function save() {
    const n = { rpc: endpoint(form.rpc), explorer: endpoint(form.explorer).replace(/\/$/, "") };
    const origins = [
      ...new Set(
        Object.values(n).map((v) => {
          const u = new URL(v);
          return u.protocol + "//" + u.hostname + "/*";
        }),
      ),
    ];
    if (!(await chrome.permissions.request({ origins }))) throw Error("access");
    const s = signer.current!;
    await connect(n);
    if (signer.current !== s) return;
    await notify("lock");
    await storage.set({ net: n });
    setNet(n);
    setTotals(undefined);
    setScreen("home");
    await refresh(s, n);
  }
  function copy() {
    void navigator.clipboard
      .writeText(address)
      .then(() => setCopied(true))
      .catch(() => setError("error"));
  }
  const back =
    screen === "create" || screen === "import"
      ? "welcome"
      : screen === "review"
        ? "send"
        : screen === "network"
          ? networkBack
          : screen === "export"
            ? "settings"
            : "home";
  function goBack() {
    if (screen === "create" && passwordStep) {
      setPw("");
      setRepeat("");
      setError("");
      setPasswordStep(false);
      return;
    }
    go(back);
  }
  const button = (label: string, fn: () => void, disabled = false) => (
    <Button disabled={busy || disabled} onClick={fn}>
      {busy && <WalletIcon name="loading" size={17} className="spin" />}
      {t(label)}
    </Button>
  );
  const password = (
    <label>
      {t("password")}
      <input
        type="password"
        autoComplete="off"
        value={pw}
        disabled={busy}
        placeholder={screen === "create" || screen === "import" ? t("minLength") : undefined}
        onKeyDown={(e) => {
          if (e.key === "Enter" && screen === "unlock" && pw && !e.nativeEvent.isComposing) void run(access);
        }}
        onChange={(e) => setPw(e.target.value)}
      />
    </label>
  );
  const isLast = last && last.address === address && last.rpc === net.rpc;
  const details = draft && (
    <div className="bill">
      <div className="field">
        <small>{t("to")}</small>
        <code>{draft.destination}</code>
      </div>
      <div className="pair">
        <small>{t("amount")}</small>
        <b>{formatBomx(draft.amount)} BOMX</b>
      </div>
      <div className="pair">
        <small>{t("fee")}</small>
        <b>{formatBomx(draft.fee)} BOMX</b>
      </div>
      <div className="pair total">
        {t("total")}
        <b>{formatBomx(draft.fee + draft.amount)} BOMX</b>
      </div>
    </div>
  );
  const gate = screen === "welcome" || screen === "unlock";
  const tabs = screen === "home" || screen === "history" || screen === "settings";
  const explorer = net.explorer + "/address/" + encodeURIComponent(address);
  const title = screen === "approval" ? t(action!.method) : screen === "result" ? t("txid") : t(screen);
  const language = (
    <select aria-label={t("language")} value={i18n.language} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
      {Object.entries(languages).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
  return (
    <Frame label={screen}>
      <header>
        {screen === "home" ? (
          <button className="account" onClick={copy} title={t("copy")}>
            <img className="mark" src="/bombyx.svg" width="35" alt="" />
            <span>
              {t("account")}
              <small>
                {copied ? t("copied") : short(address)} <WalletIcon name={copied ? "success" : "copy"} size={14} />
              </small>
            </span>
          </button>
        ) : gate || screen === "boot" ? (
          <div className="language">
            <WalletIcon name="language" size={17} />
            {language}
          </div>
        ) : (
          <>
            {screen === "approval" || screen === "expired" ? (
              <img className="mark" src="/bombyx.svg" width="28" alt="Bombyx" />
            ) : (
              <button className="tool" disabled={busy} onClick={goBack} aria-label={t("cancel")}>
                <WalletIcon name="back" size={21} />
              </button>
            )}
            <strong>{title}</strong>
          </>
        )}
        <div className="tools">
          <ThemeButton />
          {screen === "home" && (
            <button className="tool" onClick={lock} title={t("lock")} aria-label={t("lock")}>
              <WalletIcon name="lock" size={19} />
            </button>
          )}
        </div>
      </header>
      {busy && <div className="progress" role="progressbar" aria-label={title} />}
      <Body
        key={screen === "create" && passwordStep ? "password" : screen}
        style={{ overflowY: "auto", paddingBottom: 12 }}
      >
        {request && (
          <div className="origin">
            <WalletIcon name="explorer" size={18} />
            <div>
              <strong>{request.origin}</strong>
              {screen === "unlock" && <small>{t(request.action.method)}</small>}
            </div>
          </div>
        )}
        {screen === "expired" && (
          <div className="empty">
            <WalletIcon name="failed" size={38} />
            <h2>{t("expired")}</h2>
          </div>
        )}
        {gate && (
          <div className={request ? "gate compact" : "gate"}>
            <div className="emblem">
              <img className="mark" src="/bombyx.svg" width="84" alt="" />
            </div>
            <h1>
              Bombyx <span>Wallet</span>
            </h1>
            <small>BOMX · ML-DSA-87</small>
          </div>
        )}
        {screen === "create" && (
          <div className="steps" aria-hidden="true">
            <span />
            <span className={passwordStep ? "filled" : ""} />
          </div>
        )}
        {((screen === "create" && !passwordStep) || screen === "import") && (
          <>
            <h2>{t("phrase")}</h2>
            <p>{t("safety")}</p>
            {screen === "create" ? (
              <>
                <MnemonicGrid mnemonic={words} />
                <label className="check">
                  <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
                  {t("saved")}
                </label>
              </>
            ) : (
              <textarea
                aria-label={t("phrase")}
                spellCheck={false}
                autoComplete="off"
                value={words}
                onChange={(e) => setWords(e.target.value)}
              />
            )}
          </>
        )}
        {((screen === "create" && passwordStep) || screen === "import") && (
          <>
            {screen === "create" && (
              <div className="empty password-title">
                <WalletIcon name="lock" size={32} />
                <h2>{t("setPassword")}</h2>
              </div>
            )}
            {password}
            <label>
              {t("repeat")}
              <input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
          </>
        )}
        {screen === "export" && (
          <div className="empty secure">
            <WalletIcon name="key" size={36} />
            <h2>{t("phrase")}</h2>
            <p>{t("safety")}</p>
          </div>
        )}
        {(screen === "unlock" || screen === "export") && password}
        {screen === "phrase" && (
          <>
            <p>{t("safety")}</p>
            <MnemonicGrid mnemonic={words} />
          </>
        )}
        {screen === "home" && (
          <>
            <WalletHome
              busy={busy}
              totals={totals}
              explorer={explorer}
              network={network || host}
              hidden={balanceHidden}
              hide={setBalanceHidden}
              go={go}
              refresh={() => void run(() => refresh(signer.current!, net))}
            />
            {isLast && (
              <button className="pair recent" onClick={() => go("result")}>
                {t("check")}
                <code>{short(last.txid)}</code>
              </button>
            )}
          </>
        )}
        {screen === "send" && (
          <>
            {net.rpc === defaults.rpc ? (
              <>
                <div className="empty secure">
                  <WalletIcon name="network" size={38} />
                  <h2>{t("network")}</h2>
                  <p>{t("access")}</p>
                </div>
              </>
            ) : (
              <>
                <label>
                  {t("to")}
                  <textarea
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={to}
                    placeholder="dbx1…"
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <label>
                  {t("amount")}
                  <div className="amount-input">
                    <input
                      inputMode="decimal"
                      style={{ fontSize: amount.length > 14 ? 17 : 25 }}
                      value={amount}
                      placeholder="0.00"
                      onChange={(e) => setAmount(e.target.value)}
                    />
                    <strong>BOMX</strong>
                  </div>
                </label>
                <div className="pair hint">
                  <small>{t("available")}</small>
                  <b>{totals ? formatBomx(totals[1]) : "—"} BOMX</b>
                </div>
                <div className="pair hint">
                  <small>{t("network")}</small>
                  <code>{network || host}</code>
                </div>
              </>
            )}
          </>
        )}
        {screen === "receive" && (
          <div className="center">
            <h2>{t("receive")} BOMX</h2>
            <small>
              {t("account")} · {network || host}
            </small>
            <QrBlock value={address} dim={228} />
            <code>{address}</code>
          </div>
        )}
        {screen === "history" && (
          <>
            {!rows.length && !error && !busy && (
              <div className="empty">
                <WalletIcon name="history" size={36} />
                <h2>{t("none")}</h2>
              </div>
            )}
            {rows.map((x) => {
              const n = BigInt(x.delta_atoms);
              const direction = n > 0n ? "received" : n < 0n ? "sent" : "history";
              return (
                <a
                  className={"pair activity " + direction}
                  key={x.txid}
                  target="_blank"
                  rel="noreferrer"
                  href={net.explorer + "/tx/" + encodeURIComponent(x.txid)}
                  title={x.txid}
                >
                  <span className="tx-icon">
                    <WalletIcon name={n > 0n ? "receive" : n < 0n ? "send" : "history"} size={19} />
                  </span>
                  <span>
                    {t(direction)}
                    <small>{short(x.txid)}</small>
                  </span>
                  <span className="tx-value">
                    <b>
                      {n > 0n ? "+" : ""}
                      {formatDelta(x.delta_atoms)} BOMX
                    </b>
                    <small>#{x.height}</small>
                  </span>
                </a>
              );
            })}
            {busy &&
              [0, 1, 2].map((i) => (
                <div key={i} className="activity placeholder">
                  <span className="skeleton" />
                  <span className="skeleton" />
                  <span className="skeleton" />
                </div>
              ))}
            {error
              ? button("retry", () => void run(() => loadHistory(cursor || "")))
              : cursor && button("more", () => void run(() => loadHistory(cursor)))}
          </>
        )}
        {screen === "settings" && (
          <>
            <div className="settings-account">
              <img src="/bombyx.svg" className="mark" width="43" alt="" />
              <div>
                {t("account")}
                <small>{short(address)}</small>
              </div>
              <button className="tool" onClick={copy} aria-label={t("copy")}>
                <WalletIcon name={copied ? "success" : "copy"} size={18} />
              </button>
            </div>
            <div className="options">
              <div className="pair">
                <WalletIcon name="language" size={20} />
                {t("language")}
                {language}
              </div>
              {(["network", "export"] as const).map((k) => (
                <button key={k} className="pair" onClick={() => go(k)}>
                  <WalletIcon name={k === "network" ? "network" : "key"} size={20} />
                  <span>
                    {t(k)}
                    {k === "network" && <small>{host}</small>}
                  </span>
                  <WalletIcon name="back" className="arrow" size={17} />
                </button>
              ))}
              <button className="pair" onClick={lock}>
                <WalletIcon name="lock" size={20} />
                {t("lock")}
              </button>
            </div>
          </>
        )}
        {screen === "network" && (
          <>
            <button className="pair preset" disabled={busy} onClick={() => setForm(defaults)}>
              <span className="coin">
                <img src="/bombyx.svg" width="24" alt="" />
              </span>
              <span>
                Bombyx RPC<small>{new URL(defaults.rpc).hostname}</small>
              </span>
              <WalletIcon
                name={form.rpc === defaults.rpc && form.explorer === defaults.explorer ? "success" : "refresh"}
                size={20}
              />
            </button>
            <label>
              {t("custom")}
              <input
                type="url"
                disabled={busy}
                spellCheck={false}
                value={form.rpc}
                onChange={(e) => setForm({ ...form, rpc: e.target.value })}
              />
            </label>
            <label>
              {t("explorer")}
              <input
                type="url"
                disabled={busy}
                spellCheck={false}
                value={form.explorer}
                onChange={(e) => setForm({ ...form, explorer: e.target.value })}
              />
            </label>
          </>
        )}
        {(screen === "review" || screen === "approval") && (
          <>
            {action?.method === "connect" && (
              <div className="share">
                <img src="/bombyx.svg" className="mark" width="56" alt="" />
                <p>{t("shareInfo")}</p>
              </div>
            )}
            {action?.method === "signMessage" && (
              <div className="field">
                <small>{t("message")}</small>
                <pre dir="auto">{action.message}</pre>
              </div>
            )}
            {details}
            <div className="field">
              <small>{draft ? t("from") : t("account")}</small>
              <code>{address}</code>
            </div>
            {network && (
              <div className="field">
                <small>{t("network")}</small>
                <code>
                  {network} · {net.rpc}
                </code>
              </div>
            )}
          </>
        )}
        {screen === "result" && last && (
          <div className={"empty result " + last.status}>
            <WalletIcon
              name={last.status === "confirmed" ? "success" : last.status === "pending" ? "history" : "failed"}
              size={48}
            />
            <h2>{t(last.status)}</h2>
            <code>{last.txid}</code>
            {button("check", () => void run(check))}
          </div>
        )}
      </Body>
      {error && (
        <div className="alert" role="alert">
          <WalletIcon name="failed" size={18} />
          {t(error)}
        </div>
      )}
      {screen === "receive" && (
        <Footer>
          <Button onClick={copy}>
            <WalletIcon name={copied ? "success" : "copy"} size={19} />
            {t(copied ? "copied" : "copy")}
          </Button>
        </Footer>
      )}
      {screen === "send" && net.rpc === defaults.rpc && <Footer>{button("network", () => go("network"))}</Footer>}
      {screen === "welcome" && (
        <Footer>
          {button("create", () => go("create"))}
          <Button kind="secondary" onClick={() => go("import")}>
            {t("import")}
          </Button>
        </Footer>
      )}
      {screen === "create" && !passwordStep && (
        <Footer>{button("continue", () => setPasswordStep(true), !saved)}</Footer>
      )}
      {(screen === "unlock" || screen === "import" || (screen === "create" && passwordStep)) && (
        <Footer>
          {button(
            screen,
            () => void run(access),
            !pw || (screen !== "unlock" && !repeat) || (screen === "create" && !saved),
          )}
        </Footer>
      )}
      {screen === "export" && (
        <Footer>
          {button(
            "export",
            () =>
              void run(async () => {
                const s = signer.current;
                const value = await reveal(vault!, pw);
                if (s && s === signer.current) {
                  setWords(value);
                  setPw("");
                  setScreen("phrase");
                }
              }, "wrong"),
            !pw,
          )}
        </Footer>
      )}
      {screen === "network" && <Footer>{button("save", () => void run(save))}</Footer>}
      {screen === "send" && net.rpc !== defaults.rpc && (
        <Footer>{button("review", () => void run(review), !to || !amount)}</Footer>
      )}
      {screen === "review" && <Footer>{button("confirm", () => void run(approve))}</Footer>}
      {screen === "approval" && (
        <Footer row>
          <Button kind="secondary" onClick={() => void notify("reject")}>
            {t("reject")}
          </Button>
          {button(action!.method, () => void run(approve), action?.method !== "connect" && !network)}
        </Footer>
      )}
      {tabs && (
        <nav>
          {(["home", "history", "settings"] as const).map((k) => (
            <button
              disabled={busy}
              key={k}
              aria-current={k === screen ? "page" : undefined}
              onClick={() => {
                if (k !== screen) go(k);
              }}
            >
              <WalletIcon name={k} size={20} />
              {t(k)}
            </button>
          ))}
        </nav>
      )}
      {(screen === "result" || screen === "phrase") && <Footer>{button("done", () => go("home"))}</Footer>}
    </Frame>
  );
}
