import { action, allowed, signing, type Approval } from "../lib/provider";
import { connect, normalize } from "../lib/network";
import type { Site } from "../lib/keyring";

type Pending = {
  tab: number;
  document: string;
  origin: string;
  id: string;
  token: string;
  request: Approval;
  popup: number;
  window: number;
  expires: number;
};
type Reply = { id: string; result?: unknown; error?: string };
const LIFETIME = 5 * 60 * 1000;

export default defineBackground(() => {
  const session = chrome.storage.session;
  const local = chrome.storage.local;
  const ready = Promise.all([
    local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }),
    session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }),
  ]);
  const popup = chrome.runtime.getURL("popup.html");
  const onboarding = chrome.runtime.getURL("onboarding.html");
  const serial = <T>(task: () => Promise<T>) =>
    navigator.locks.request("bombyx-requests", async () => {
      await ready;
      return task();
    });
  async function sites(): Promise<Record<string, Site>> {
    return (await local.get("sites")).sites ?? {};
  }
  async function grant(origin: string) {
    const site = (await sites())[origin];
    if (!site) return;
    const { accounts = [] } = await local.get("accounts");
    return (accounts as { index: number; address: string }[]).some(
      (a) => a.index === site.index && a.address === site.address,
    )
      ? site
      : undefined;
  }
  async function broadcast(origin: string | null, event: string) {
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs.map((t) =>
        t.id ? chrome.tabs.sendMessage(t.id, { type: "event", origin, event }).catch(() => undefined) : undefined,
      ),
    );
  }
  async function revoke(origin: string) {
    const all = await sites();
    if (!all[origin]) return false;
    delete all[origin];
    await local.set({ sites: all });
    await broadcast(origin, "disconnect");
    return true;
  }
  async function end(p: Pending, result?: unknown, error = "Request rejected") {
    await session.remove("pending");
    const reply: Reply = { id: p.id, result, error: result === undefined ? error : undefined };
    await chrome.tabs.sendMessage(p.tab, reply, { documentId: p.document }).catch(() => undefined);
    await chrome.windows.remove(p.window).catch(() => undefined);
  }
  async function active(): Promise<Pending | undefined> {
    const p: Pending | undefined = (await session.get("pending")).pending;
    if (p && p.expires <= Date.now()) {
      await end(p, undefined, "Request expired");
      return;
    }
    return p;
  }
  async function arm() {
    const { seed } = await session.get("seed");
    if (!seed) return chrome.alarms.clear("autolock");
    const { settings } = await local.get("settings");
    const minutes = Number(settings?.autolock) || 15;
    await chrome.alarms.create("autolock", { delayInMinutes: minutes });
  }
  async function lock() {
    await session.remove("seed");
    await chrome.alarms.clear("autolock");
  }
  let netCache: { key: string; value: string; at: number } | null = null;
  async function network() {
    const { net } = await local.get("net");
    const norm = normalize(net);
    const key = JSON.stringify(norm);
    if (netCache && netCache.key === key && Date.now() - netCache.at < 60_000) return netCache.value;
    const value = (await connect(norm)).network;
    netCache = { key, value, at: Date.now() };
    return value;
  }
  async function trusted(m: any, sender: chrome.runtime.MessageSender, p: Pending | undefined) {
    const url = sender.url!;
    if (url.startsWith(popup + "#")) {
      if (!p || url !== popup + "#" + p.token || m.token !== p.token || sender.tab?.id !== p.popup) return null;
      if (m.type === "touch") return arm().then(() => true);
      if (m.type === "view") return p.request;
      if (m.type !== "approve") {
        await end(p, undefined, m.type === "reject" && typeof m.result === "string" ? m.result : undefined);
        void arm();
        return true;
      }
      const a = p.request.action;
      if (a.method === "connect") {
        const r = m.result;
        if (!r || typeof r.address !== "string" || !Number.isInteger(r.index)) {
          await end(p);
          void arm();
          return false;
        }
        const all = await sites();
        all[p.origin] = { origin: p.origin, index: r.index, address: r.address, at: Date.now() };
        await local.set({ sites: all });
        await end(p, r.address);
        void arm();
        return true;
      }
      const g = await grant(p.origin);
      if (!g || g.address !== p.request.address || m.result === undefined) {
        await end(p);
        void arm();
        return false;
      }
      await end(p, m.result);
      void arm();
      return true;
    }
    if (m.type === "touch") return arm().then(() => true);
    if (m.type === "lock") {
      await lock();
      return true;
    }
    if (m.type === "revoke" && typeof m.origin === "string") return revoke(m.origin);
    if (m.type === "reset") {
      if (p) await end(p);
      await chrome.alarms.clear("autolock");
      await broadcast(null, "disconnect");
      return true;
    }
    if (m.type === "accounts") {
      const all = await sites();
      for (const origin of Object.keys(all)) if (!(await grant(origin))) await revoke(origin);
      return true;
    }
    return null;
  }
  async function handle(m: any, sender: chrome.runtime.MessageSender) {
    if (sender.id !== chrome.runtime.id || !sender.url || !m || typeof m !== "object") return null;
    const p = await active();
    if (sender.url === popup || sender.url.startsWith(popup + "#") || sender.url.startsWith(onboarding))
      return trusted(m, sender, p);
    const tab = sender.tab?.id,
      document = sender.documentId,
      origin = sender.origin;
    if (
      !tab ||
      !document ||
      !origin ||
      sender.frameId !== 0 ||
      !allowed(origin) ||
      new URL(sender.url).origin !== origin
    )
      return null;
    if (m.type === "leave") {
      if (p && p.tab === tab && p.document === document) await end(p);
      return true;
    }
    const id = m.id;
    if (m.type !== "request" || typeof id !== "string" || id.length !== 36) return null;
    const a = action(m.action);
    const g = await grant(origin);
    if (a.method === "getNetwork") return { id, result: await network() };
    if (a.method === "disconnect") return { id, result: await revoke(origin) };
    if (a.method === "getAddress") return g ? { id, result: g.address } : { id, error: "Connect first" };
    if (a.method === "connect" && g) return { id, result: g.address };
    if (signing(a) && !g) return { id, error: "Connect first" };
    if (p) return { id, error: "Another request is waiting for approval" };
    const token = crypto.randomUUID();
    const w = await chrome.windows.create({
      type: "popup",
      url: popup + "#" + token,
      width: 380,
      height: 640,
      focused: true,
    });
    const popupTab = w?.tabs?.[0]?.id;
    if (!popupTab || !w?.id) throw Error("Window unavailable");
    const pending: Pending = {
      tab,
      document,
      origin,
      id,
      token,
      request: { origin, action: a, address: g?.address, index: g?.index },
      popup: popupTab,
      window: w.id,
      expires: Date.now() + LIFETIME,
    };
    await session.set({ pending });
    return { pending: true };
  }
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    // Handle read-only getNetwork outside the global "bombyx-requests" mutex so an untrusted page
    // cannot hold the IPC lock for 15s during an outbound RPC fetch.
    if (
      m &&
      typeof m === "object" &&
      m.type === "request" &&
      typeof m.id === "string" &&
      m.id.length === 36 &&
      m.action?.method === "getNetwork" &&
      sender.id === chrome.runtime.id &&
      sender.url &&
      sender.tab?.id &&
      sender.documentId &&
      sender.origin &&
      sender.frameId === 0 &&
      allowed(sender.origin) &&
      new URL(sender.url).origin === sender.origin
    ) {
      ready
        .then(() => network())
        .then((result) => respond({ id: m.id, result }))
        .catch(() => respond({ id: m.id, error: "Network unavailable" }));
      return true;
    }
    serial(() => handle(m, sender)).then(respond, (e) =>
      respond(e instanceof Error && e.message === "Invalid request" ? { error: e.message } : null),
    );
    return true;
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "autolock") void serial(lock);
  });
  chrome.storage.session.onChanged.addListener((changes) => {
    if ("seed" in changes) void serial(arm);
  });
  chrome.tabs.onRemoved.addListener(
    (tab) =>
      void serial(async () => {
        const p = await active();
        if (p && (p.tab === tab || p.popup === tab)) await end(p);
      }),
  );
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    await ready;
    if (reason === "install" && !(await local.get("vault")).vault) await chrome.tabs.create({ url: onboarding });
  });
});
