import { useTranslation } from "react-i18next";
import { Button, QrBlock } from "../../../components/kit/ui";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useWallet } from "../wallet";
import { useNav } from "../App";
import { Header, Avatar, useCopy } from "../parts";

export function Receive() {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const a = w.account!;
  const { copied, copy } = useCopy();
  return (
    <>
      <Header title={t("receive.title")} back={nav.back} />
      <main className="body receive">
        <div className="receive-account">
          <Avatar seed={a.owner} size={24} />
          <b>{a.name}</b>
        </div>
        <QrBlock value={a.address} dim={212} overlay={<img src="/bombyx.svg" width="22" alt="" style={{ filter: "invert(1)" }} />} />
        <button className="address-box" onClick={() => copy(a.address)} data-testid="receive-address">
          <code>{a.address}</code>
        </button>
        <p className="receive-note">{t("receive.note")}</p>
      </main>
      <footer className="actions-footer">
        <Button onClick={() => copy(a.address)}>
          <WalletIcon name={copied ? "check" : "copy"} size={18} />
          {t(copied ? "common.copied" : "common.copyAddress")}
        </Button>
      </footer>
    </>
  );
}
