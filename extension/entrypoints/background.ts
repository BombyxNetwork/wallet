import { action, allowed, type Approval } from "../lib/provider";

type Pending = {
  key: string;
  tab: number;
  document: string;
  id: string;
  token: string;
  request: Approval;
  popup: number;
  window: number;
  expires: number;
};
type Reply = { id: string; result?: unknown; error?: string };

export default defineBackground(() => {
  const session = chrome.storage.session;
  const ready = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  const popup = chrome.runtime.getURL("popup.html");
  const serial = <T>(task: () => Promise<T>) =>
    navigator.locks.request("bombyx-requests", async () => {
      await ready;
      return task();
    });
  const grantKey = (tab: number) => "grant:" + tab;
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
  async function handle(m: any, sender: chrome.runtime.MessageSender) {
    if (sender.id !== chrome.runtime.id || !sender.url) return null;
    const p = await active();
    if (sender.url === popup && m.type === "lock") {
      if (p) await end(p);
      await session.clear();
      return true;
    }
    if (sender.url.startsWith(popup + "#")) {
      if (!p || sender.url !== popup + "#" + p.token || m.token !== p.token || sender.tab?.id !== p.popup) return null;
      if (m.type === "view") return p.request;
      if (m.type === "approve") {
        if (p.request.action.method === "connect" && typeof m.result === "string") {
          await session.set({ [grantKey(p.tab)]: { key: p.key, address: m.result } });
        } else {
          const grant = (await session.get(grantKey(p.tab)))[grantKey(p.tab)];
          if (!p.request.address || grant?.key !== p.key || grant.address !== p.request.address) {
            await end(p);
            return false;
          }
        }
        await end(p, m.result);
      } else await end(p);
      return true;
    }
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
    const key = JSON.stringify([tab, document, origin]);
    const grant = (await session.get(grantKey(tab)))[grantKey(tab)];
    if (m.type === "leave") {
      if (grant?.key === key) await session.remove(grantKey(tab));
      if (p?.key === key) await end(p);
      return true;
    }
    const id = m.id;
    if (m.type !== "request" || typeof id !== "string" || id.length !== 36) return null;
    const a = action(m.action);
    const address = grant?.key === key ? grant.address : undefined;
    if (a.method !== "connect" && !address) return { id, error: "Connect first" };
    if (a.method === "getAddress") return { id, result: address };
    if (p) return { id, error: "A request is pending" };
    const token = crypto.randomUUID();
    const w = await chrome.windows.create({
      type: "popup",
      url: popup + "#" + token,
      width: 399,
      height: 675,
      focused: true,
    });
    const popupTab = w?.tabs?.[0]?.id;
    if (!popupTab || !w?.id) throw Error("Window unavailable");
    const pending: Pending = {
      key,
      tab,
      document,
      id,
      token,
      request: { origin, action: a, address },
      popup: popupTab,
      window: w.id,
      expires: Date.now() + 120000,
    };
    await session.set({ pending });
    return { pending: true };
  }
  chrome.runtime.onMessage.addListener((m, sender, respond) => {
    serial(() => handle(m, sender)).then(respond, () => respond(null));
    return true;
  });
  chrome.tabs.onRemoved.addListener(
    (tab) =>
      void serial(async () => {
        await session.remove(grantKey(tab));
        const p = await active();
        if (p && (p.tab === tab || p.popup === tab)) await end(p);
      }),
  );
});
