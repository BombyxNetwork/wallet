import type { ExplorerLock } from "@bombyx/sdk";

type Output = {
  lock?: ExplorerLock["lock"] | { kind: ExplorerLock["lock"]; address: string; unlock_height?: number };
  address?: string;
  unlock_height?: number;
  value_atoms?: string;
  amount?: string;
  spent_by?: string | null;
};

export type TimedOutput = { amount: string; unlockHeight: number };

function kind({ lock }: Output) {
  return typeof lock === "string" ? lock : lock?.kind;
}

export function isPayment(output: Output) {
  return output.lock == null || kind(output) === "pay";
}

export function timedOutputs(outputs: Output[], address?: string) {
  const timed: TimedOutput[] = [];
  for (const output of outputs) {
    if (kind(output) !== "timed" || output.spent_by) continue;
    const lock = typeof output.lock === "object" ? output.lock : output;
    if (address && lock.address !== address) continue;
    const amount = output.value_atoms ?? output.amount;
    const height = lock.unlock_height;
    if (height != null && Number.isSafeInteger(height) && height >= 0 && amount && /^\d{1,20}$/.test(amount))
      timed.push({ amount, unlockHeight: height });
  }
  return timed;
}
