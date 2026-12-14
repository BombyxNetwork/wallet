export type Action =
  | { method: "connect" | "getAddress" }
  | { method: "signMessage"; message: string }
  | { method: "signTransaction"; to: string; amountAtoms: string };
export type Approval = { origin: string; action: Action; address?: string };
export function allowed(origin: string) {
  try {
    const u = new URL(origin);
    return (
      origin === u.origin &&
      (u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}
export function action(x: unknown): Action {
  if (!x || typeof x !== "object") throw Error("Invalid request");
  const { method, message, to, amountAtoms } = x as Record<string, unknown>;
  if (method === "connect" || method === "getAddress") return { method };
  if (
    method === "signMessage" &&
    typeof message === "string" &&
    message.trim() &&
    new TextEncoder().encode(message).length <= 4096 &&
    !/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(message)
  )
    return { method, message };
  if (
    method === "signTransaction" &&
    typeof to === "string" &&
    /^dbx1[a-z0-9]{59}$/.test(to) &&
    typeof amountAtoms === "string" &&
    /^[1-9][0-9]{0,17}$/.test(amountAtoms)
  )
    return { method, to, amountAtoms };
  throw Error("Invalid request");
}
