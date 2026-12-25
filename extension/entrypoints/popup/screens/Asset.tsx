import { useTranslation } from "react-i18next";
import { Button } from "../../../components/kit/ui";
import { systemProgram } from "../../../lib/programs";
import { WalletIcon } from "../../../components/kit/WalletIcon";
import { useWallet } from "../wallet";
import { useNav } from "../App";
import { Header, TokenMark, Line, CopyButton, Empty, short } from "../parts";
import { formatUnits } from "../../../lib/tokens";
import { tokenLink } from "../../../lib/network";

export function Asset({ mint }: { mint: string }) {
  const { t } = useTranslation();
  const w = useWallet();
  const nav = useNav();
  const tk = w.tokens?.find((x) => x.mint === mint);
  if (!tk)
    return (
      <>
        <Header back={nav.back} />
        <main className="body">
          <Empty icon="coins" title={t("asset.missing")} />
        </main>
      </>
    );
  const program = systemProgram(tk.program);
  const symbol = tk.symbol || short(tk.mint, 4, 3);
  return (
    <>
      <Header title={symbol} back={nav.back} />
      <main className="body">
        <section className="asset-hero">
          <TokenMark mint={tk.mint} symbol={tk.symbol} size={52} />
          <strong>{formatUnits(tk.amount, tk.decimals)}</strong>
          <span>{tk.name || t("home.unnamedToken")}</span>
        </section>
        <div className="row-buttons">
          <Button onClick={() => nav.go({ name: "send", asset: tk.mint })}>
            <WalletIcon name="send" size={18} />
            {t("home.send")}
          </Button>
          <Button kind="secondary" onClick={() => nav.go({ name: "receive" })}>
            <WalletIcon name="receive" size={18} />
            {t("home.receive")}
          </Button>
        </div>
        <div className="card details">
          <Line label={t("asset.mint")}>
            <code>{short(tk.mint, 8, 6)}</code>
            <CopyButton text={tk.mint} />
          </Line>
          <Line label={t("asset.program")}>
            <span className="program">
              {program && <b>{program}</b>}
              <code>{short(tk.program, 8, 6)}</code>
            </span>
            <CopyButton text={tk.program} />
          </Line>
          <Line label={t("asset.decimals")}>{tk.decimals}</Line>
        </div>
        <p className="assets-note">{t("asset.verify")}</p>
        <a className="text-link" href={tokenLink(w.net, tk.mint)} target="_blank" rel="noreferrer">
          {t("asset.explorer")} <WalletIcon name="external" size={14} />
        </a>
      </main>
    </>
  );
}
