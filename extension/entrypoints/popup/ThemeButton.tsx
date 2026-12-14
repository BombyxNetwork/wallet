import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WalletIcon } from "../../components/kit/WalletIcon";

const key = "bombyx.wallet.theme";
function setTheme(value: string | null) {
  const theme = value === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  return theme;
}

setTheme(localStorage.getItem(key));

export function ThemeButton() {
  const { t } = useTranslation();
  const [theme, update] = useState(document.documentElement.dataset.theme);
  const next = theme === "dark" ? "light" : "dark";
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) update(setTheme(event.newValue));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return (
    <button
      className="tool"
      title={t(next)}
      aria-label={t(next)}
      onClick={() => {
        localStorage.setItem(key, next);
        update(setTheme(next));
      }}
    >
      <WalletIcon name={next === "light" ? "sun" : "moon"} size={19} />
    </button>
  );
}
