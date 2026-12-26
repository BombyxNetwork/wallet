import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { HttpError } from "@bombyx/sdk";
import {
  load,
  begin,
  seed as sessionSeed,
  end,
  touch,
  ensureAccounts,
  addAccount,
  renameAccount,
  select as saveSelected,
  saveSettings,
  saveNetwork,
  record,
  update,
  wipe,
  spendable,
  type Account,
  type Settings,
  type Site,
  type Sent,
} from "../../lib/keyring";
import { unlockSeed, reseal, reveal, signer, type Signer, type Vault } from "../../lib/vault";
import { connect, api, history, defaults, origins, rpcClient, type Chain, type Network } from "../../lib/network";
import { isPayment, timedOutputs, type TimedOutput } from "../../lib/outputs";
import { total } from "../../lib/ops";
import { holdings, type Token } from "../../lib/tokens";
import type { Approval } from "../../lib/provider";
import { parseDec, MAX_AMOUNT } from "@bombyx/sdk";

export type Phase = "boot" | "welcome" | "locked" | "ready" | "expired";
export type Balance = { available: bigint; held: bigint; rewards: bigint; timed: TimedOutput[] };
export const token = location.hash.slice(1);
export const notify = (type: string, result?: unknown) => chrome.runtime.sendMessage({ type, token, result });

const cacheKey = (n: Network, address: string) => "cache:" + n.rpc + ":" + address;
async function stash(n: Network, address: string, b: Balance, tokens: Token[]) {
  const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
  await chrome.storage.session.set({ [cacheKey(n, address)]: json({ b, tokens }) });
}
async function cached(n: Network, address: string) {
  const raw = (await chrome.storage.session.get(cacheKey(n, address)))[cacheKey(n, address)];
  if (typeof raw !== "string") return;
  try {
    const v = JSON.parse(raw);
    const b: Balance = { available: BigInt(v.b.available), held: BigInt(v.b.held), rewards: BigInt(v.b.rewards), timed: v.b.timed ?? [] };
    const tokens: Token[] = v.tokens.map((x: Token & { amount: string }) => ({ ...x, amount: BigInt(x.amount) }));
    return { b, tokens };
  } catch {}
}

export const payeeErrors = ["errors.programPayee", "errors.contractPayee", "errors.tokenProgram"];

export function errorKey(e: unknown) {
  if (e instanceof HttpError && e.status === 429) return "errors.limited";
  const m = e instanceof Error ? e.message : "";
  const known = ["funds", "wrong", "access", "weak", "invalid", "expired", "network", "rpc", "amount", "fee", "limit", "simulation", "unknown", "locked", "indexer", "token", "endpoint", "mismatch"];
  const key = "errors." + m;
  return known.includes(m) || payeeErrors.includes(key) ? key : "errors.generic";
}

function useWalletState() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [vault, setVault] = useState<Vault>();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selected, setSelected] = useState(0);
  const [net, setNet] = useState<Network>(defaults);
  const [settings, setSettings] = useState<Settings>({ autolock: 15, hideBalance: false });
  const [sites, setSites] = useState<Record<string, Site>>({});
  const [sent, setSent] = useState<Sent[]>([]);
  const [chain, setChain] = useState<Chain>();
  const [chainError, setChainError] = useState("");
  const [balance, setBalance] = useState<Balance>();
  const [tokens, setTokens] = useState<Token[]>();
  const [request, setRequest] = useState<Approval>();
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const { t } = useTranslation();
  const account = accounts.find((a) => a.index === selected) ?? accounts[0];

  const boot = useCallback(async () => {
    const d = await load();
    const req = token ? await notify("view").catch(() => null) : null;
    setVault(d.vault);
    setNet(d.net);
    setSettings(d.settings);
    setSites(d.sites);
    setSent(d.sent);
    setAccounts(d.accounts);
    setSelected(d.selected);
    if (token && !req) return setPhase("expired");
    setRequest(req ?? undefined);
    if (!d.vault) return setPhase("welcome");
    const sd = await sessionSeed();
    if (!sd) return setPhase("locked");
    const list = await ensureAccounts(sd, d.vault, d.accounts, (n) => t("account.default", { n }));
    sd.fill(0);
    setAccounts(list);
    setPhase("ready");
  }, [t]);

  useEffect(() => {
    void boot().catch(() => setPhase("expired"));
    const onSession = (changes: Record<string, chrome.storage.StorageChange>) => {
      if ("seed" in changes && !changes.seed.newValue) {
        generation.current++;
        setPhase((p) => (p === "ready" ? "locked" : p));
      }
    };
    const onLocal = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.sites) setSites(changes.sites.newValue ?? {});
      if (changes.sent) setSent(changes.sent.newValue ?? []);
      if (changes.accounts) setAccounts(changes.accounts.newValue ?? []);
      if (changes.vault && !changes.vault.newValue) setPhase("welcome");
    };
    chrome.storage.session.onChanged.addListener(onSession);
    chrome.storage.local.onChanged.addListener(onLocal);
    let last = 0;
    const active = () => {
      if (Date.now() - last < 20000) return;
      last = Date.now();
      void (token ? notify("touch") : touch());
    };
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    return () => {
      chrome.storage.session.onChanged.removeListener(onSession);
      chrome.storage.local.onChanged.removeListener(onLocal);
      window.removeEventListener("pointerdown", active);
      window.removeEventListener("keydown", active);
    };
  }, [boot]);

  async function unlock(password: string) {
    if (!vault) throw Error("expired");
    const sd = await unlockSeed(vault, password).catch(() => {
      throw Error("wrong");
    });
    try {
      await begin(sd);
      const list = await ensureAccounts(sd, vault, accounts, (n) => t("account.default", { n }));
      setAccounts(list);
    } finally {
      sd.fill(0);
    }
    setPhase("ready");
  }
  async function lock() {
    generation.current++;
    setBalance(undefined);
    setTokens(undefined);
    await end();
    setPhase("locked");
  }
  async function withSigner<T>(fn: (s: Signer) => T | Promise<T>, index = account?.index ?? 0): Promise<T> {
    const sd = await sessionSeed();
    if (!sd) {
      setPhase("locked");
      throw Error("locked");
    }
    const s = signer(sd, index);
    sd.fill(0);
    try {
      return await fn(s);
    } finally {
      s.close();
    }
  }
  async function chainFor(n = net) {
    const c = await connect(n);
    setChain(c);
    setChainError("");
    return c;
  }
  async function refresh(a = account, n = net) {
    if (!a) return;
    const g = ++generation.current;
    setLoading(true);
    const hit = await cached(n, a.address);
    if (hit && g === generation.current) {
      setBalance((v) => v ?? hit.b);
      setTokens((v) => v ?? hit.tokens);
    }
    try {
      const rpc = rpcClient(n);
      const verified = chainFor(n).catch((e) => {
        setChainError(errorKey(e));
        throw e;
      });
      const listed = holdings(n, rpc, a.owner).catch(() => null);
      const [c, all, summary, current] = await Promise.all([
        verified,
        rpc.getUtxos(a.owner, { timed: true }),
        api(n, "/api/address/" + a.address, { limit: "1" })
          .then((r) => ({
            rewards: parseDec(r.pending_atoms, "pending", MAX_AMOUNT),
            balance: parseDec(r.balance_atoms, "balance", MAX_AMOUNT),
          }))
          .catch(() => null),
        load().then((d) => d.sent),
      ]);
      if (g !== generation.current || !c) return;
      const available = total(spendable(all, current));
      const payments = total(all.filter(isPayment));
      let next = { available, held: payments - available, rewards: summary?.rewards ?? 0n, timed: timedOutputs(all) };
      setBalance(next);
      if (summary && summary.balance > payments && !next.timed.length) {
        const page = await history(n, a.address, "", 100).catch(() => null);
        if (g !== generation.current) return;
        if (page) {
          const timed = page.transactions.flatMap((tx) => tx.timed).filter((o) => o.unlockHeight > c.miningHeight);
          next = { ...next, timed };
          setBalance(next);
        }
      }
      const list = await listed;
      if (g !== generation.current) return;
      setTokens(list ?? []);
      await stash(n, a.address, next, list ?? []);
    } finally {
      if (g === generation.current) setLoading(false);
    }
  }
  async function choose(index: number) {
    await saveSelected(index);
    setSelected(index);
    setBalance(undefined);
    setTokens(undefined);
    const a = accounts.find((x) => x.index === index);
    if (a) void refresh(a).catch(() => undefined);
  }
  async function create(name: string) {
    const sd = await sessionSeed();
    if (!sd) throw Error("locked");
    try {
      const list = await addAccount(sd, accounts, name);
      setAccounts(list);
      const a = list.at(-1)!;
      setSelected(a.index);
      setBalance(undefined);
      setTokens(undefined);
      void refresh(a).catch(() => undefined);
    } finally {
      sd.fill(0);
    }
  }
  async function rename(index: number, name: string) {
    setAccounts(await renameAccount(accounts, index, name));
  }
  async function configure(next: Settings) {
    await saveSettings(next);
    setSettings(next);
    void touch();
  }
  async function changeNetwork(n: Network) {
    if (!(await chrome.permissions.request({ origins: origins(n) }))) throw Error("access");
    const c = await connect(n);
    await saveNetwork(n);
    setNet(n);
    setChain(c);
    setBalance(undefined);
    setTokens(undefined);
    void refresh(account, n).catch(() => undefined);
  }
  async function changePassword(current: string, next: string) {
    const stored: Vault | undefined = (await chrome.storage.local.get("vault")).vault;
    if (!stored) throw Error("expired");
    if (next.length < 12) throw Error("weak");
    const v = await reseal(stored, current, next).catch((e) => {
      throw Error(e instanceof Error && e.message === "weak" ? "weak" : "wrong");
    });
    await chrome.storage.local.set({ vault: v });
    setVault(v);
  }
  async function words(password: string) {
    if (!vault) throw Error("expired");
    return reveal(vault, password).catch(() => {
      throw Error("wrong");
    });
  }
  async function revoke(origin: string) {
    await chrome.runtime.sendMessage({ type: "revoke", origin });
  }
  async function reset() {
    await wipe();
    setVault(undefined);
    setAccounts([]);
    setPhase("welcome");
  }
  async function remember(entry: Sent) {
    setSent(await record(entry));
  }
  async function mark(txid: string, status: Sent["status"]) {
    setSent(await update(txid, status));
  }
  return {
    phase,
    vault,
    accounts,
    account,
    net,
    settings,
    sites,
    sent,
    chain,
    chainError,
    balance,
    tokens,
    request,
    loading,
    unlock,
    lock,
    withSigner,
    chainFor,
    refresh,
    choose,
    create,
    rename,
    configure,
    changeNetwork,
    changePassword,
    words,
    revoke,
    reset,
    remember,
    mark,
  };
}
export type Wallet = ReturnType<typeof useWalletState>;
const Ctx = createContext<Wallet | null>(null);
export function WalletProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useWalletState()}>{children}</Ctx.Provider>;
}
export function useWallet() {
  return useContext(Ctx)!;
}

export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  async function run<T>(task: () => Promise<T>): Promise<T | undefined> {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      return await task();
    } catch (e) {
      if (alive.current) setError(errorKey(e));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
