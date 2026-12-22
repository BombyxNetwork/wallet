export default defineContentScript({
  matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
  world: "MAIN",
  runAt: "document_start",
  main() {
    if (window.top !== window) return;
    const listeners = new Map<string, Set<(data?: unknown) => void>>();
    window.addEventListener("message", (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.channel !== "bombyx:event") return;
      for (const fn of listeners.get(e.data.event) ?? []) {
        try {
          fn();
        } catch {}
      }
    });
    const request = (action: object) =>
      new Promise((resolve, reject) => {
        const id = crypto.randomUUID();
        const done = () => {
          window.removeEventListener("message", reply);
          clearTimeout(timer);
        };
        function reply(e: MessageEvent) {
          if (
            e.source !== window ||
            e.origin !== location.origin ||
            e.data?.channel !== "bombyx:reply" ||
            e.data.id !== id
          )
            return;
          done();
          if (e.data.error) reject(new Error(e.data.error));
          else resolve(e.data.result);
        }
        const timer = setTimeout(() => {
          done();
          reject(new Error("Request expired"));
        }, 305000);
        window.addEventListener("message", reply);
        window.postMessage({ channel: "bombyx:request", id, action }, location.origin);
      });
    type Payment = { to: string; amountAtoms: string; network?: string };
    type Call = {
      program: string;
      accounts: { id: string; writable: boolean }[];
      data: string;
      deposit?: { account: number; amountAtoms: string } | null;
      gasLimit?: string | null;
      fuelLimit?: string | null;
      network?: string;
    };
    const payment = (method: string, p: Payment) =>
      request({ method, to: p?.to, amountAtoms: p?.amountAtoms, network: p?.network });
    const call = (method: string, c: Call) =>
      request({
        method,
        program: c?.program,
        accounts: c?.accounts,
        data: c?.data,
        deposit: c?.deposit ?? null,
        gasLimit: c?.gasLimit ?? c?.fuelLimit ?? null,
        network: c?.network,
      });
    Object.defineProperty(window, "bombyx", {
      value: Object.freeze({
        isBombyx: true,
        connect: () => request({ method: "connect" }),
        getAddress: () => request({ method: "getAddress" }),
        getNetwork: () => request({ method: "getNetwork" }),
        disconnect: () => request({ method: "disconnect" }),
        signMessage: (message: string) => request({ method: "signMessage", message }),
        signTransaction: (p: Payment) => payment("signTransaction", p),
        sendTransaction: (p: Payment) => payment("sendTransaction", p),
        signContractCall: (c: Call) => call("signContractCall", c),
        sendContractCall: (c: Call) => call("sendContractCall", c),
        on: (event: string, fn: () => void) => {
          if (event !== "disconnect" || typeof fn !== "function") return;
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(fn);
        },
        off: (event: string, fn: () => void) => void listeners.get(event)?.delete(fn),
      }),
    });
    window.dispatchEvent(new Event("bombyx#initialized"));
  },
});
