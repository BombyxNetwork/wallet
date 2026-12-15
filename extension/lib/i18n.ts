import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import en from "./locales/en";
import zh from "./locales/zh";
import zhTW from "./locales/zh-TW";
import ja from "./locales/ja";
import ko from "./locales/ko";
import es from "./locales/es";
import pt from "./locales/pt";
import fr from "./locales/fr";

export const languages = {
  en: "English",
  zh: "简体中文",
  "zh-TW": "繁體中文",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  pt: "Português",
  fr: "Français",
};
const bundles: Record<keyof typeof languages, Record<string, string>> = { en, zh, "zh-TW": zhTW, ja, ko, es, pt, fr };
export const resources = Object.fromEntries(Object.entries(bundles).map(([k, v]) => [k, { translation: v }]));
void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    supportedLngs: Object.keys(languages),
    fallbackLng: "en",
    keySeparator: false,
    nsSeparator: false,
    detection: { order: ["localStorage", "navigator"], caches: ["localStorage"] },
    interpolation: { escapeValue: false },
  });
export default i18n;
