import { createContext, useContext, useState } from 'react';
import { addressToText, fromHex, SYSTEM_PROGRAMS } from '@bombyx/sdk';
import { timedOutputs } from '../../extension/lib/outputs';
import { formatUnits } from '../../extension/lib/tokens';

const root = document.getElementById('root');
const { token, explorer } = root.dataset;
root.removeAttribute('data-token');

export const PreviewContext = createContext(null);
export const useWallet = () => useContext(PreviewContext);
export const useNav = () => useWallet().nav;
export const MAX_ACCOUNTS = 2;
export const isDefault = () => true;
export const addressLink = () => explorer;
export const txLink = () => undefined;
export const tokenLink = () => undefined;
export const errorKey = error => error.message === 'expired' ? 'errors.expired' : 'errors.generic';
export const payeeErrors = ["errors.programPayee", "errors.contractPayee", "errors.tokenProgram"];
export const sampleRecipient = 'dbx1qxzprupr3atkhyc7j74z03wll7r9h06muhw2dfgd69p9rlzuuakaq3ckmff';
export const silk = {
  symbol: 'SILK', name: 'Silk', amount: 1000_00000000n, decimals: 8,
  mint: '9b9b08' + '0'.repeat(50) + '3a72ec8a', program: SYSTEM_PROGRAMS.brc1,
};

export async function api(path, body) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error(response.status === 401 ? 'expired' : 'preview');
  return response.json();
}

export function accountFor({ index, address: owner }) {
  return { index, owner, name: 'Account ' + (index + 1), address: addressToText('dev', fromHex(owner)) };
}

export function formatDelta(value) {
  const n = BigInt(value);
  return (n < 0n ? '−' : '') + formatUnits(n < 0n ? -n : n, 8);
}

export async function history(net, address) {
  if (address !== net.primary) return { transactions: [] };
  const { txs } = await api('history');
  return { transactions: txs.map(tx => ({ ...tx, program: tx.contract?.program_id, timed: timedOutputs(tx.outputs ?? []) })) };
}

export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(task) {
    setBusy(true);
    setError('');
    try { return await task(); }
    catch (err) { setError(errorKey(err)); }
    finally { setBusy(false); }
  }
  return { busy, error, run };
}
