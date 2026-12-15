import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/kit/ui";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useTask, useWallet } from "../wallet";
import { useNav } from "../App";
import { Header, Avatar, Alert, CopyButton, short, Spinner } from "../parts";
import { MAX_ACCOUNTS } from "../../../lib/keyring";

export function Accounts() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");
  const { busy, error, run } = useTask();
  const save = () => void run(() => w.rename(editing!, name)).then(() => setEditing(null));
  return (
    <>
      <Header title={t("accounts.title")} back={nav.back} />
      <main className="body list">
        {w.accounts.map((a) => (
          <div key={a.index} className={"account-row" + (a.index === w.account?.index ? " current" : "")}>
            {editing === a.index ? (
              <form
                className="rename"
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
              >
                <Avatar seed={a.owner} size={34} />
                <input autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} aria-label={t("accounts.name")} />
                <button type="submit" className="tool" aria-label={t("common.save")} disabled={!name.trim()}>
                  <WalletIcon name="check" size={17} />
                </button>
              </form>
            ) : (
              <>
                <button
                  className="account-pick"
                  onClick={() => {
                    void w.choose(a.index);
                    nav.back();
                  }}
                  data-testid={"account-" + a.index}
                >
                  <Avatar seed={a.owner} size={34} />
                  <span>
                    <b>{a.name}</b>
                    <small>{short(a.address, 9, 6)}</small>
                  </span>
                  {a.index === w.account?.index && <WalletIcon name="check" size={18} className="tick" />}
                </button>
                <CopyButton text={a.address} label={t("common.copyAddress")} />
                <button
                  className="tool"
                  aria-label={t("accounts.rename")}
                  onClick={() => {
                    setEditing(a.index);
                    setName(a.name);
                  }}
                >
                  <WalletIcon name="edit" size={16} />
                </button>
              </>
            )}
          </div>
        ))}
        {error && <Alert text={t(error)} />}
      </main>
      <footer className="actions-footer">
        <Button
          kind="secondary"
          disabled={busy || w.accounts.length >= MAX_ACCOUNTS}
          onClick={() => void run(() => w.create(t("account.default", { n: w.accounts.length + 1 }))).then(() => nav.back())}
          testid="add-account"
        >
          {busy ? <Spinner /> : <WalletIcon name="plus" size={18} />}
          {t("accounts.add")}
        </Button>
      </footer>
    </>
  );
}
