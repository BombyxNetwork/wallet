export default defineContentScript({
  matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*"],
  world: "MAIN",
  runAt: "document_start",
  main() {
    if (window.top !== window) return;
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
        }, 125000);
        window.addEventListener("message", reply);
        window.postMessage({ channel: "bombyx:request", id, action }, location.origin);
      });
    Object.defineProperty(window, "bombyx", {
      value: Object.freeze({
        connect: () => request({ method: "connect" }),
        getAddress: () => request({ method: "getAddress" }),
        signMessage: (message: string) => request({ method: "signMessage", message }),
        signTransaction: ({ to, amountAtoms }: { to: string; amountAtoms: string }) =>
          request({ method: "signTransaction", to, amountAtoms }),
      }),
    });
  },
});
