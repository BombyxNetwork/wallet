import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { bech32m } from '@scure/base';
import { formatBomx } from '@bombyx/sdk';
import '../../extension/lib/i18n';
import { Frame, Body, Footer, Button, QrBlock } from '../../extension/components/kit/ui';
import { WalletIcon } from '../../extension/components/kit/WalletIcon';
import { ThemeButton } from '../../extension/entrypoints/popup/ThemeButton';
import { WalletHome } from '../../extension/entrypoints/popup/screens/wallet/WalletHome';

const root = document.getElementById('root');
const { token, explorer } = root.dataset;
root.removeAttribute('data-token');
const short = value => value.slice(0, 9) + '…' + value.slice(-7);

async function api(path, body) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (response.status === 401) throw Error('Preview expired. Reload this page to start again.');
  if (!response.ok) throw Error(result.error || 'Could not load the preview.');
  return result;
}

function Preview() {
  const { t } = useTranslation();
  const [screen, setScreen] = useState('home');
  const [hidden, hide] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [account, setAccount] = useState();
  const [rows, setRows] = useState([]);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [draft, setDraft] = useState();
  const address = account?.address || '';
  const home = screen === 'home';
  const locked = screen === 'lock';

  async function run(task) {
    setError('');
    setBusy(true);
    try { await task(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function refresh() {
    const { total, addresses } = await api('balance');
    const bytes = Uint8Array.from(addresses[0].address.match(/../g), hex => parseInt(hex, 16));
    const balance = BigInt(total.atoms);
    setAccount({ address: bech32m.encode('dbx', [0, ...bech32m.toWords(bytes)]), totals: [balance, balance] });
  }
  useEffect(() => { void run(refresh); }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  function copy() {
    navigator.clipboard.writeText(address).then(() => setCopied(true), () => setError('Copy failed.'));
  }
  function go(next) {
    setError('');
    if (next !== 'review') setDraft(undefined);
    if (next !== 'send' && next !== 'review') { setAmount(''); setTo(''); }
    if (next === 'history') void run(async () => setRows((await api('history')).txs));
    setScreen(next);
  }
  const action = (label, task, disabled = false) =>
    <Footer><Button onClick={() => run(task)} disabled={disabled || busy}>{label}</Button></Footer>;
  const copyButton = <Button onClick={copy}>{t(copied ? 'copied' : 'copy')}</Button>;
  return <Frame label={screen}>
    <header>
      {home ? <button className="account" disabled={!address} onClick={copy} title={t('copy')}>
        <img className="mark" src="/bombyx.svg" width="35" alt="" />
        <span>{t('account')}<small>{copied ? t('copied') : address ? short(address) : '—'}
          <WalletIcon name={copied ? 'success' : 'copy'} size={14} /></small></span>
      </button> : locked ? <img className="mark" src="/bombyx.svg" width="35" alt="Bombyx" /> : <>
        <button className="tool" disabled={busy} onClick={() => go(screen === 'review' ? 'send' : 'home')} aria-label="Back">
          <WalletIcon name="back" size={21} />
        </button>
        <strong>{screen === 'done' ? 'Preview complete' : t(screen)}</strong>
      </>}
      <div className="tools">
        <ThemeButton />
        {home && <button className="tool" disabled={busy} aria-label={t('lock')} onClick={() => run(async () => {
          await api('lock', {}); setAccount(undefined); setRows([]); go('lock');
        })}><WalletIcon name="lock" size={19} /></button>}
      </div>
    </header>
    {busy && <div className="progress" role="progressbar" />}
    <Body key={screen} style={{ overflowY: 'auto', paddingBottom: 12 }}>
      {error && <p className="alert" role="alert">{error}</p>}
      {home && <WalletHome busy={busy} totals={account?.totals} network="bombyx-devnet" hidden={hidden}
        hide={hide} refresh={() => run(refresh)} explorer={explorer} go={go} />}
      {screen === 'receive' && address && <div className="center">
        <h2>{t('receive')} BOMX</h2><small>Sample address · Do not send funds</small>
        <QrBlock value={address} dim={228} /><code>{address}</code>
      </div>}
      {screen === 'send' && <>
        <label>{t('to')}<textarea spellCheck={false} placeholder="dbx1…" value={to} onChange={e => setTo(e.target.value)} /></label>
        <button className="pair hint" onClick={() => setTo('2b'.repeat(32))}>Use sample recipient</button>
        <label>{t('amount')}<div className="amount-input"><input inputMode="decimal" placeholder="0.00"
          value={amount} onChange={e => setAmount(e.target.value)} /><strong>BOMX</strong></div></label>
        <div className="pair hint"><small>{t('available')}</small><b>{account ? formatBomx(account.totals[1]) : '—'} BOMX</b></div>
      </>}
      {screen === 'review' && draft && <div className="bill">
        <div className="field"><small>{t('to')}</small><code>{draft.to}</code></div>
        {['amount', 'fee'].map(key => <div key={key} className="pair"><small>{t(key)}</small>
          <b>{formatBomx(BigInt(draft[key].atoms))} BOMX</b></div>)}
        <div className="pair total"><small>Total</small><b>{formatBomx(BigInt(draft.amount.atoms) + BigInt(draft.fee.atoms))} BOMX</b></div>
      </div>}
      {screen === 'history' && rows.map(row => {
        const sent = row.delta_bomx.startsWith('-');
        return <div className={'pair activity ' + (sent ? 'sent' : 'received')} key={row.txid}>
          <span className="tx-icon"><WalletIcon name={sent ? 'send' : 'receive'} size={19} /></span>
          <span>{t(sent ? 'sent' : 'received')}<small>{short(row.txid)}</small></span>
          <b className="tx-value">{sent ? '' : '+'}{row.delta_bomx.replace(/\.?0+$/, '')} BOMX</b>
        </div>;
      })}
      {screen === 'settings' && <div className="options">
        <button className="pair" onClick={() => go('network')}>{t('network')}<WalletIcon name="network" /></button>
        <a className="pair" href="/">Install wallet<WalletIcon name="explorer" /></a>
      </div>}
      {screen === 'network' && <div className="options">
        <div className="pair">bombyx-devnet <WalletIcon name="success" /></div>
        <a className="pair" href="/">Use a custom RPC in the extension <WalletIcon name="explorer" /></a>
      </div>}
      {(screen === 'done' || locked) && <div className="empty">
        <WalletIcon name={locked ? 'lock' : 'success'} size={38} />
        <h2>{locked ? 'Preview locked' : 'No funds moved'}</h2>
      </div>}
    </Body>
    {locked && action('Unlock preview', async () => { await api('unlock', { password: 'demo' }); go('home'); await refresh(); })}
    {screen === 'receive' && <Footer>{copyButton}</Footer>}
    {screen === 'send' && action(t('review'), async () => {
      setDraft(await api('send/prepare', { to: to.trim(), amount })); go('review');
    }, !to || !amount)}
    {screen === 'review' && action('Finish preview', async () => { await api('send/confirm', { id: draft.id }); go('done'); })}
    {screen === 'done' && action(t('done'), () => go('home'))}
    {['home', 'history', 'settings'].includes(screen) && <nav>
      {['home', 'history', 'settings'].map(key => <button key={key} disabled={busy}
        aria-current={key === screen ? 'page' : undefined} onClick={() => go(key)}>
        <WalletIcon name={key} size={20} />{t(key)}
      </button>)}
    </nav>}
  </Frame>;
}

createRoot(root).render(<Preview />);
