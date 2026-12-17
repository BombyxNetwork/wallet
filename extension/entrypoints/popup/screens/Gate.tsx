import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/kit/ui";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useTask, useWallet } from "../wallet";
import { Alert, Spinner, SiteMark, hostOf } from "../parts";
import { languages } from "../../../lib/i18n";

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className={"brand" + (compact ? " compact" : "")}>
      <div className="emblem">
        <img className="mark" src="/bombyx.svg" width={compact ? 60 : 78} alt="" />
      </div>
      <h1>
        Bombyx <span>Wallet</span>
      </h1>
    </div>
  );
}
export function LanguagePicker() {
  const { t, i18n } = useTranslation();
  return (
    <label className="language">
      <WalletIcon name="language" size={17} />
      <select aria-label={t("settings.language")} value={i18n.resolvedLanguage} onChange={(e) => void i18n.changeLanguage(e.target.value)}>
        {Object.entries(languages).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Welcome() {
  const { t } = useTranslation();
  const open = (mode: string) => {
    void chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html#" + mode) });
    window.close();
  };
  return (
    <div className="screen gate" data-screen="welcome">
      <header className="bar">
        <div className="bar-side">
          <LanguagePicker />
        </div>
      </header>
      <main className="gate-body">
        <Brand />
        <p className="tagline">{t("welcome.tagline")}</p>
      </main>
      <footer className="actions-footer">
        <Button onClick={() => open("create")}>{t("welcome.create")}</Button>
        <Button kind="secondary" onClick={() => open("import")}>
          {t("welcome.import")}
        </Button>
      </footer>
    </div>
  );
}

export function Unlock() {
  const { t } = useTranslation();
  const w = useWallet();
  const [pw, setPw] = useState("");
  const { busy, error, run } = useTask();
  const submit = () => void run(() => w.unlock(pw)).then(() => setPw(""));
  return (
    <div className="screen gate" data-screen="unlock">
      <header className="bar">
        <div className="bar-side">
          <LanguagePicker />
        </div>
      </header>
      <main className="gate-body">
        {w.request ? (
          <div className="origin-card">
            <SiteMark origin={w.request.origin} />
            <div>
              <strong>{hostOf(w.request.origin)}</strong>
              <small>{t("approval.unlockToContinue")}</small>
            </div>
          </div>
        ) : (
          <Brand compact />
        )}
        <form
          className="unlock-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (pw) submit();
          }}
        >
          <label>
            {t("unlock.password")}
            <input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={pw}
              disabled={busy}
              onChange={(e) => setPw(e.target.value)}
            />
          </label>
          {error && <Alert text={t(error)} />}
          <Button disabled={!pw || busy} onClick={submit}>
            {busy && <Spinner />}
            {t("unlock.action")}
          </Button>
        </form>
      </main>
      <footer className="gate-foot">
        <small>{t("unlock.forgot")}</small>
      </footer>
    </div>
  );
}

export function Expired() {
  const { t } = useTranslation();
  return (
    <div className="screen gate" data-screen="expired">
      <main className="gate-body center">
        <span className="empty-icon">
          <WalletIcon name="timer" size={26} />
        </span>
        <h2>{t("approval.expired")}</h2>
        <p>{t("approval.expiredText")}</p>
      </main>
      <footer className="actions-footer">
        <Button kind="secondary" onClick={() => window.close()}>
          {t("common.close")}
        </Button>
      </footer>
    </div>
  );
}
