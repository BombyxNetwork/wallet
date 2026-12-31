import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/kit/ui";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { MnemonicGrid } from "../screens/wallet/MnemonicGrid";
import { useTask, useWallet } from "../wallet";
import { useNav } from "../App";
import { Header, Group, Row, Avatar, Alert, Empty, SiteMark, Toggle, CopyButton, Spinner, hostOf, short } from "../parts";
import { languages } from "../../../lib/i18n";
import { autolockChoices } from "../../../lib/keyring";
import { defaults, endpoint, isDefault } from "../../../lib/network";

const site = "https://bombyx.network";
function useTheme() {
  const key = "bombyx.wallet.theme";
  const [theme, set] = useState(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  return {
    dark: theme === "dark",
    toggle: (dark: boolean) => {
      const v = dark ? "dark" : "light";
      localStorage.setItem(key, v);
      document.documentElement.dataset.theme = v;
      set(v);
    },
  };
}

export function Settings() {
  const { t, i18n } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const theme = useTheme();
  const a = w.account!;
  const count = Object.keys(w.sites).length;
  return (
    <>
      <Header title={t("settings.title")} />
      <main className="body settings">
        <div className="settings-account">
          <Avatar seed={a.owner} size={40} />
          <span>
            <b>{a.name}</b>
            <small>{short(a.address, 10, 8)}</small>
          </span>
          <CopyButton text={a.address} label={t("common.copyAddress")} />
        </div>
        <Group title={t("settings.wallet")}>
          <Row icon="users" label={t("accounts.title")} value={w.accounts.length} onClick={() => nav.go({ name: "accounts" })} />
          <Row icon="globe" label={t("sites.title")} value={count || undefined} onClick={() => nav.go({ name: "sites" })} testid="settings-sites" />
          <Row icon="network" label={t("network.title")} hint={hostOf(w.net.rpc)} onClick={() => nav.go({ name: "network" })} />
        </Group>
        <Group title={t("settings.security")}>
          <Row icon="timer" label={t("autolock.title")} value={t("autolock.minutes", { count: w.settings.autolock })} onClick={() => nav.go({ name: "autolock" })} />
          <Row icon="key" label={t("phrase.title")} onClick={() => nav.go({ name: "phrase" })} />
          <Row icon="shield" label={t("password.title")} onClick={() => nav.go({ name: "password" })} />
        </Group>
        <Group title={t("settings.preferences")}>
          <Row
            icon="language"
            label={t("settings.language")}
            chevron={false}
            value={
              <select aria-label={t("settings.language")} value={i18n.resolvedLanguage} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
                {Object.entries(languages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            }
          />
          <Row icon="moon" label={t("settings.dark")} chevron={false} value={<Toggle on={theme.dark} onChange={theme.toggle} label={t("settings.dark")} />} />
          <Row
            icon="hidden"
            label={t("settings.hideBalance")}
            chevron={false}
            value={<Toggle on={w.settings.hideBalance} onChange={(v) => void w.configure({ ...w.settings, hideBalance: v })} label={t("settings.hideBalance")} />}
          />
        </Group>
        <Group title={t("settings.about")}>
          <Row icon="explorer" label={t("settings.website")} href={site} />
          <Row icon="info" label={t("settings.help")} href="https://docs.bombyx.network/guides/wallet" />
          <Row icon="shield" label={t("settings.privacy")} href={site + "/privacy"} />
          <Row icon="code" label={t("settings.version")} value={chrome.runtime.getManifest().version} />
        </Group>
        <div className="settings-actions">
          <Button kind="secondary" onClick={() => void w.lock()}>
            <WalletIcon name="lock" size={17} />
            {t("common.lock")}
          </Button>
          <button className="danger-link" onClick={() => nav.go({ name: "reset" })}>
            {t("reset.title")}
          </button>
        </div>
      </main>
    </>
  );
}

export function Sites() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const list = Object.values(w.sites).sort((a, b) => b.at - a.at);
  return (
    <>
      <Header title={t("sites.title")} back={nav.back} />
      <main className="body list">
        {!list.length && <Empty icon="globe" title={t("sites.empty")} text={t("sites.emptyText")} />}
        {list.map((s) => {
          const acct = w.accounts.find((a) => a.index === s.index);
          return (
            <div className="site-row" key={s.origin}>
              <SiteMark origin={s.origin} />
              <span>
                <b>{hostOf(s.origin)}</b>
                <small>
                  {acct?.name ?? short(s.address)} · {new Date(s.at).toLocaleDateString()}
                </small>
              </span>
              <button className="pill-button" onClick={() => void w.revoke(s.origin)} data-testid={"revoke-" + hostOf(s.origin)}>
                {t("sites.disconnect")}
              </button>
            </div>
          );
        })}
      </main>
    </>
  );
}

export function AutoLock() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  return (
    <>
      <Header title={t("autolock.title")} back={nav.back} />
      <main className="body">
        <p className="lead">{t("autolock.text")}</p>
        <div className="choices" role="radiogroup">
          {autolockChoices.map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={w.settings.autolock === m}
              onClick={() => void w.configure({ ...w.settings, autolock: m })}
            >
              {t("autolock.minutes", { count: m })}
              {w.settings.autolock === m && <WalletIcon name="check" size={18} />}
            </button>
          ))}
        </div>
      </main>
    </>
  );
}

export function NetworkSettings() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const [form, setForm] = useState(w.net);
  const { busy, error, run } = useTask();
  const field = (k: keyof typeof form, label: string) => (
    <label>
      {label}
      <input type="url" spellCheck={false} disabled={busy} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </label>
  );
  const save = () =>
    void run(async () => {
      await w.changeNetwork({ rpc: endpoint(form.rpc), api: endpoint(form.api).replace(/\/$/, ""), web: endpoint(form.web).replace(/\/$/, "") });
      nav.back();
    });
  return (
    <>
      <Header title={t("network.title")} back={nav.back} />
      <main className="body form">
        <button className={"preset" + (isDefault(form) ? " on" : "")} onClick={() => setForm(defaults)}>
          <span className="coin" style={{ width: 34, height: 34 }}>
            <img src="/bombyx.svg" width="22" alt="" />
          </span>
          <span>
            {t("network.public")}
            <small>{new URL(defaults.rpc).hostname}</small>
          </span>
          {isDefault(form) && <WalletIcon name="check" size={18} />}
        </button>
        {field("rpc", t("network.rpc"))}
        {field("api", t("network.api"))}
        {field("web", t("network.web"))}
        <p className="hint">{t("network.hint")}</p>
        {error && <Alert text={t(error)} />}
      </main>
      <footer className="actions-footer">
        <Button disabled={busy} onClick={save}>
          {busy && <Spinner />}
          {t("common.save")}
        </Button>
      </footer>
    </>
  );
}

export function Password() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, run } = useTask();
  const valid = cur && next.length >= 12 && next === again;
  return (
    <>
      <Header title={t("password.title")} back={nav.back} />
      <main className="body form">
        {done ? (
          <Empty icon="success" title={t("password.done")} />
        ) : (
          <>
            <label>
              {t("password.current")}
              <input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
            </label>
            <label>
              {t("password.new")}
              <input type="password" autoComplete="new-password" placeholder={t("password.min")} value={next} onChange={(e) => setNext(e.target.value)} />
            </label>
            <label>
              {t("password.repeat")}
              <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </label>
            {again && next !== again && <small className="field-error">{t("password.mismatch")}</small>}
            {error && <Alert text={t(error)} />}
          </>
        )}
      </main>
      <footer className="actions-footer">
        {done ? (
          <Button onClick={nav.back}>{t("common.done")}</Button>
        ) : (
          <Button
            disabled={!valid || busy}
            onClick={() =>
              void run(async () => {
                await w.changePassword(cur, next);
                setDone(true);
              })
            }
          >
            {busy && <Spinner />}
            {t("password.save")}
          </Button>
        )}
      </footer>
    </>
  );
}

export function Phrase() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const [pw, setPw] = useState("");
  const [words, setWords] = useState("");
  const { busy, error, run } = useTask();
  return (
    <>
      <Header title={t("phrase.title")} back={nav.back} />
      <main className="body">
        <Alert tone="warn" text={t("phrase.warning")} />
        {words ? (
          <MnemonicGrid mnemonic={words} />
        ) : (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => setWords(await w.words(pw)));
            }}
          >
            <label>
              {t("unlock.password")}
              <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
            {error && <Alert text={t(error)} />}
          </form>
        )}
      </main>
      <footer className="actions-footer">
        {words ? (
          <Button onClick={() => (setWords(""), nav.back())}>{t("common.done")}</Button>
        ) : (
          <Button disabled={!pw || busy} onClick={() => void run(async () => setWords(await w.words(pw)))}>
            {busy && <Spinner />}
            {t("phrase.reveal")}
          </Button>
        )}
      </footer>
    </>
  );
}

export function Reset() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const [ok, setOk] = useState(false);
  const { busy, run } = useTask();
  return (
    <>
      <Header title={t("reset.title")} back={nav.back} />
      <main className="body">
        <Empty icon="trash" title={t("reset.heading")} text={t("reset.text")} />
        <label className="check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          {t("reset.confirm")}
        </label>
      </main>
      <footer className="actions-footer">
        <Button kind="danger" disabled={!ok || busy} onClick={() => void run(() => w.reset())}>
          {t("reset.action")}
        </Button>
      </footer>
    </>
  );
}
