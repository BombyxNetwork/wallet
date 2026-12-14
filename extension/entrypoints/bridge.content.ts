import { action } from "../lib/provider";
export default defineContentScript({
  matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
  runAt: "document_start",
  main() {
    if (window.top !== window) return;
    let pending: string | undefined;
    let timer: number | undefined;
    let used = false;
    const reply = (id: string, result?: unknown, error?: string) => {
      if (id !== pending) return;
      pending = undefined;
      window.clearTimeout(timer);
      window.postMessage({ channel: "bombyx:reply", id, result, error }, location.origin);
    };
    chrome.runtime.onMessage.addListener((m, sender) => {
      if (sender.id === chrome.runtime.id && m.id) reply(m.id, m.result, m.error);
    });
    window.addEventListener("message", async (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.channel !== "bombyx:request") return;
      const { id } = e.data;
      if (typeof id !== "string" || id.length !== 36 || pending === id) return;
      if (pending) {
        window.postMessage({ channel: "bombyx:reply", id, error: "A request is pending" }, location.origin);
        return;
      }
      pending = id;
      timer = window.setTimeout(() => reply(id, undefined, "Request expired"), 124000);
      try {
        used = true;
        const answer = await chrome.runtime.sendMessage({ type: "request", id, action: action(e.data.action) });
        if (!answer) throw Error();
        if (!answer.pending) reply(id, answer.result, answer.error);
      } catch {
        reply(id, undefined, "Invalid or disconnected request");
      }
    });
    window.addEventListener("pagehide", () => {
      if (used) void chrome.runtime.sendMessage({ type: "leave" }).catch(() => undefined);
    });
  },
});
