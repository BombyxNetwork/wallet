import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { recover, recoveryWords, isRecoveryWord } from "@bombyx/sdk/signing";
import { seal, unlockSeed } from "../../lib/vault";
import { begin, ensureAccounts } from "../../lib/keyring";
import { languages } from "../../lib/i18n";
import { WalletIcon } from "../../components/kit/WalletIcon";

type Mode = "welcome" | "create" | "import";
type Step = "intro" | "words" | "verify" | "password" | "done";

function pickChecks() {
  const all = Array.from({ length: 24 }, (_, i) => i);
  const out: number[] = [];
  const rnd = crypto.getRandomValues(new Uint32Array(3));
  for (let i = 0; i < 3; i++) out.push(all.splice(rnd[i]! % all.length, 1)[0]!);
  return out.sort((a, b) => a - b);
}

export function Onboarding() {
  const { t, i18n } = useTranslation();
  const initial = location.hash.slice(1);
  const [mode, setMode] = useState<Mode>(initial === "create" || initial === "import" ? initial : "welcome");
  const [step, setStep] = useState<Step>("intro");
  const [phrase, setPhrase] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [checks, setChecks] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);
  const [inputs, setInputs] = useState<string[]>(Array(24).fill(""));
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [exists, setExists] = useState(false);
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage || "en";
  }, [i18n.resolvedLanguage]);
  useEffect(() => {
    void chrome.storage.local.get("vault").then((v) => setExists(!!v.vault));
  }, []);
  function start(m: Mode) {
    setMode(m);
    setError("");
    setStep(m === "create" ? "intro" : "words");
    history.replaceState(null, "", "#" + m);
    if (m === "create") {
      setPhrase(recoveryWords());
      setChecks(pickChecks());
      setRevealed(false);
    }
  }
  useEffect(() => {
    if (mode !== "welcome") start(mode);
  }, []);
  const list = phrase.split(" ");
  const verified = checks.length === 3 && checks.every((i, k) => answers[k]!.trim().toLowerCase() === list[i]);
  const imported = inputs.map((x) => x.trim().toLowerCase());
  const importValid = imported.every((x) => isRecoveryWord(x));
  const strong = pw.length >= 12;
  function paste(i: number, text: string) {
    const parts = text.trim().toLowerCase().split(/\s+/);
    if (parts.length < 2) return false;
    const next = [...inputs];
    parts.slice(0, 24 - i).forEach((p, k) => (next[i + k] = p));
    setInputs(next);
    return true;
  }
  async function finish() {
    setBusy(true);
    setError("");
    try {
      const source = mode === "create" ? phrase : imported.join(" ");
      try {
        await recover(source);
      } catch {
        throw Error("invalid");
      }
      const v = await seal(source, pw);
      await navigator.locks.request("bombyx-create", async () => {
        if ((await chrome.storage.local.get("vault")).vault) throw Error("exists");
        await chrome.storage.local.set({ vault: v });
      });
      const sd = await unlockSeed(v, pw);
      try {
        await begin(sd);
        await ensureAccounts(sd, v, [], (n) => t("account.default", { n }));
      } finally {
        sd.fill(0);
      }
      setPhrase("");
      setInputs(Array(24).fill(""));
      setPw("");
      setAgain("");
      setStep("done");
    } catch (e) {
      setError(e instanceof Error && e.message === "exists" ? "onboarding.exists" : e instanceof Error && e.message === "invalid" ? "errors.invalid" : "errors.generic");
    } finally {
      setBusy(false);
    }
  }
  const total = mode === "create" ? 4 : 2;
  const index = mode === "create" ? ["intro", "words", "verify", "password"].indexOf(step) : ["words", "password"].indexOf(step);
  const back = () => {
    setError("");
    if (mode === "create" && step === "words") return setStep("intro");
    if (mode === "create" && step === "verify") return setStep("words");
    if (step === "password") return setStep(mode === "create" ? "verify" : "words");
    setMode("welcome");
    history.replaceState(null, "", "#");
  };
  const lang = (
    <label className="ob-lang">
      <WalletIcon name="language" size={16} />
      <select value={i18n.resolvedLanguage} onChange={(e) => void i18n.changeLanguage(e.target.value)} aria-label={t("settings.language")}>
        {Object.entries(languages).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  if (exists && step !== "done")
    return (
      <Shell lang={lang}>
        <section className="ob-card center">
          <span className="ob-icon">
            <WalletIcon name="success" size={30} />
          </span>
          <h1>{t("onboarding.ready")}</h1>
          <p>{t("onboarding.existsText")}</p>
        </section>
      </Shell>
    );
  return (
    <Shell lang={lang}>
      {mode === "welcome" ? (
        <section className="ob-card center hero-card">
          <div className="ob-emblem">
            <img src="/bombyx.svg" width="76" alt="" className="mark" />
          </div>
          <h1>
            Bombyx <span>Wallet</span>
          </h1>
          <p>{t("welcome.tagline")}</p>
          <div className="ob-actions">
            <button className="ob-btn primary" onClick={() => start("create")} data-testid="ob-create">
              {t("welcome.create")}
            </button>
            <button className="ob-btn" onClick={() => start("import")} data-testid="ob-import">
              {t("welcome.import")}
            </button>
          </div>
        </section>
      ) : step === "done" ? (
        <section className="ob-card center">
          <span className="ob-icon good">
            <WalletIcon name="success" size={32} />
          </span>
          <h1>{t("onboarding.ready")}</h1>
          <p>{t("onboarding.readyText")}</p>
          <div className="pin-hint">
            <span className="puzzle">
              <WalletIcon name="plus" size={16} />
            </span>
            {t("onboarding.pin")}
          </div>
          <div className="ob-actions">
            <button
              className="ob-btn primary"
              onClick={() => {
                void chrome.action.openPopup?.().catch(() => undefined);
              }}
            >
              {t("onboarding.open")}
            </button>
          </div>
        </section>
      ) : (
        <section className="ob-card">
          <div className="ob-top">
            <button className="ob-back" onClick={back} aria-label={t("common.back")}>
              <WalletIcon name="back" size={20} />
            </button>
            <div className="ob-steps" aria-label={t("onboarding.step", { n: index + 1, total })}>
              {Array.from({ length: total }, (_, i) => (
                <span key={i} className={i <= index ? "on" : ""} />
              ))}
            </div>
          </div>
          {mode === "create" && step === "intro" && (
            <>
              <h1>{t("onboarding.introTitle")}</h1>
              <p>{t("onboarding.introText")}</p>
              <ul className="ob-tips">
                <li>
                  <WalletIcon name="edit" size={18} />
                  {t("onboarding.tipWrite")}
                </li>
                <li>
                  <WalletIcon name="shield" size={18} />
                  {t("onboarding.tipPrivate")}
                </li>
                <li>
                  <WalletIcon name="key" size={18} />
                  {t("onboarding.tipRecover")}
                </li>
              </ul>
              <button className="ob-btn primary" onClick={() => setStep("words")}>
                {t("onboarding.showPhrase")}
              </button>
            </>
          )}
          {mode === "create" && step === "words" && (
            <>
              <h1>{t("onboarding.wordsTitle")}</h1>
              <p>{t("onboarding.wordsText")}</p>
              <div className={"ob-words" + (revealed ? "" : " blurred")} data-testid="ob-words">
                {list.map((w, i) => (
                  <div key={i}>
                    <span>{i + 1}</span>
                    {w}
                  </div>
                ))}
                {!revealed && (
                  <button className="reveal" onClick={() => setRevealed(true)}>
                    <WalletIcon name="eye" size={18} />
                    {t("onboarding.reveal")}
                  </button>
                )}
              </div>
              <button className="ob-btn primary" disabled={!revealed} onClick={() => setStep("verify")}>
                {t("onboarding.saved")}
              </button>
            </>
          )}
          {mode === "create" && step === "verify" && (
            <>
              <h1>{t("onboarding.verifyTitle")}</h1>
              <p>{t("onboarding.verifyText")}</p>
              <div className="ob-verify">
                {checks.map((i, k) => (
                  <label key={i}>
                    {t("onboarding.wordN", { n: i + 1 })}
                    <input
                      autoComplete="off"
                      spellCheck={false}
                      autoFocus={k === 0}
                      value={answers[k]}
                      className={answers[k] && answers[k]!.trim().toLowerCase() !== list[i] ? "invalid" : ""}
                      onChange={(e) => setAnswers(answers.map((x, j) => (j === k ? e.target.value : x)))}
                      data-testid={"ob-check-" + k}
                    />
                  </label>
                ))}
              </div>
              <button className="ob-btn primary" disabled={!verified} onClick={() => setStep("password")}>
                {t("common.continue")}
              </button>
            </>
          )}
          {mode === "import" && step === "words" && (
            <>
              <h1>{t("onboarding.importTitle")}</h1>
              <p>{t("onboarding.importText")}</p>
              <div className="ob-words inputs">
                {inputs.map((v, i) => (
                  <label key={i} className={v && !isRecoveryWord(v.trim().toLowerCase()) ? "invalid" : ""}>
                    <span>{i + 1}</span>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={v}
                      onFocus={(e) => (e.target.type = "text")}
                      onBlur={(e) => (e.target.type = "password")}
                      onPaste={(e) => {
                        if (paste(i, e.clipboardData.getData("text"))) e.preventDefault();
                      }}
                      onChange={(e) => {
                        if (!paste(i, e.target.value)) setInputs(inputs.map((x, j) => (j === i ? e.target.value.trim() : x)));
                      }}
                      data-testid={"ob-word-" + i}
                    />
                  </label>
                ))}
              </div>
              {error && <div className="ob-error">{t(error)}</div>}
              <button
                className="ob-btn primary"
                disabled={!importValid || busy}
                onClick={async () => {
                  try {
                    await recover(imported.join(" "));
                    setError("");
                    setStep("password");
                  } catch {
                    setError("errors.invalid");
                  }
                }}
              >
                {t("common.continue")}
              </button>
            </>
          )}
          {step === "password" && (
            <>
              <h1>{t("onboarding.passwordTitle")}</h1>
              <p>{t("onboarding.passwordText")}</p>
              <label>
                {t("password.new")}
                <input type="password" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="ob-password" />
              </label>
              <Meter value={pw} />
              <label>
                {t("password.repeat")}
                <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} data-testid="ob-repeat" />
              </label>
              {again && pw !== again && <div className="ob-error">{t("password.mismatch")}</div>}
              <label className="ob-check">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="ob-agree" />
                {t("onboarding.agree")}
              </label>
              {error && <div className="ob-error">{t(error)}</div>}
              <button className="ob-btn primary" disabled={!strong || pw !== again || !agree || busy} onClick={() => void finish()} data-testid="ob-finish">
                {busy ? t("onboarding.creating") : t(mode === "create" ? "welcome.create" : "welcome.import")}
              </button>
            </>
          )}
        </section>
      )}
    </Shell>
  );
}

function Meter({ value }: { value: string }) {
  const { t } = useTranslation();
  const score = useMemo(() => {
    if (value.length < 12) return 0;
    const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(value)).length;
    return Math.min(3, 1 + (value.length >= 16 ? 1 : 0) + (kinds >= 3 ? 1 : 0));
  }, [value]);
  return (
    <div className={"meter s" + score}>
      <div>
        <span />
        <span />
        <span />
      </div>
      <small>{t(["password.min", "password.fair", "password.good", "password.strong"][score]!)}</small>
    </div>
  );
}

function Shell({ children, lang }: { children: React.ReactNode; lang: React.ReactNode }) {
  return (
    <div className="ob">
      <header className="ob-head">
        <span className="ob-brand">
          <img src="/bombyx.svg" width="26" alt="" className="mark" />
          Bombyx Wallet
        </span>
        {lang}
      </header>
      <main className="ob-main">{children}</main>
    </div>
  );
}
