import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { parseAddress, toHex } from '@bombyx/sdk';
import en from '../../extension/lib/locales/en';
import { timedOutputs } from '../../extension/lib/outputs';
import { formatUnits, parseUnits } from '../../extension/lib/tokens';
import { Button } from '../../extension/components/kit/ui';
import { WalletIcon } from '../../extension/components/kit/WalletIcon';
import { Alert, Avatar, Coin, Empty, Group, Header, Row, Spinner, Toggle, TokenMark, short } from '../../extension/entrypoints/popup/parts';
import { Home } from '../../extension/entrypoints/popup/screens/Home';
import { Receive } from '../../extension/entrypoints/popup/screens/Receive';
import { Activity } from '../../extension/entrypoints/popup/screens/Activity';
import { Accounts } from '../../extension/entrypoints/popup/screens/Accounts';
import { Asset } from '../../extension/entrypoints/popup/screens/Asset';
import { ReviewCard } from '../../extension/entrypoints/popup/screens/Send';
import { Brand } from '../../extension/entrypoints/popup/screens/Gate';
import { PreviewContext, accountFor, api, sampleRecipient, silk, useTask, useWallet } from './preview-state';

const translation = { ...en, 'receive.note': 'Sample address only. Do not send funds here.',
  'errors.expired': 'Preview expired. Reload the page to start again.' };
i18n.use(initReactI18next).init({ lng: 'en', keySeparator: false, resources: { en: { translation } } });

function Send({ asset }) {
  const { account, balance, tokens, nav } = useWallet();
  const [mint, setMint] = useState(asset || '');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [draft, setDraft] = useState();
  const token = tokens.find(item => item.mint === mint);
  const symbol = token?.symbol || 'BOMX';
  const decimals = token?.decimals ?? 8;
  const available = token?.amount ?? balance.available;
  const fee = 7367n;
  const max = token ? available : available > fee ? available - fee : 0n;
  const { busy, run, error } = useTask();

  async function review() {
    if (token) {
      setDraft({ kind: 'token', quote: {
        token, amount: units, recipient: to, open: { draft: { deposit: 473000n, fee: 0n } }, estimate: 2075893n,
      } });
    } else {
      const payment = await api('send/prepare', { to, amount: formatUnits(units, 8), fee_atoms: String(fee) });
      setDraft({ kind: 'bomx', id: payment.id, payment: {
        destination: payment.to, amount: BigInt(payment.amount.atoms), fee: BigInt(payment.fee.atoms),
      } });
    }
  }

  if (draft) return <>
    <Header title="Review" back={() => setDraft(undefined)} />
    <main className="body">
      <ReviewCard draft={draft} symbol={symbol} />
      <div className="from-line">
        <Avatar seed={account.owner} size={22} /><span>From <b>{account.name}</b></span><code>{short(account.address, 7, 5)}</code>
      </div>
      {error && <Alert text={translation[error]} />}
    </main>
    <footer className="actions-footer row">
      <Button kind="secondary" disabled={busy} onClick={() => setDraft(undefined)}>Back</Button>
      <Button disabled={busy} testid="confirm-send" onClick={() => run(async () => {
        if (draft.id) await api('send/confirm', { id: draft.id });
        nav.tab({ name: 'done' });
      })}>Confirm</Button>
    </footer>
  </>;

  let recipientError, amountError, units;
  if (to) {
    try {
      if (toHex(parseAddress(to, 'dev')) === account.owner) recipientError = en['send.self'];
    } catch { recipientError = en['send.badAddress']; }
  }
  if (amount) {
    try {
      units = parseUnits(amount, decimals);
      if (units > max) amountError = en['errors.funds'];
    } catch { amountError = i18n.t('send.badAmount', { decimals }); }
  }
  return <>
    <Header title="Send" back={nav.back} />
    <main className="body form">
      <div className="field-label">Asset</div>
      <div className="asset-select">
        {token ? <TokenMark mint={mint} symbol={symbol} size={30} /> : <Coin size={30} />}
        <span>{symbol}<small>Balance: {formatUnits(available, decimals)}</small></span>
        {tokens.length > 0 && <>
          <WalletIcon name="chevron" size={16} />
          <select aria-label="Asset" data-testid="asset-select" value={mint} onChange={e => { setMint(e.target.value); setAmount(''); }}>
            <option value="">BOMX</option>
            {tokens.map(t => <option key={t.mint} value={t.mint}>{t.symbol}</option>)}
          </select>
        </>}
      </div>
      <label>Recipient<textarea rows={2} spellCheck={false} placeholder="dbx1…" data-testid="recipient"
        value={to} onChange={e => setTo(e.target.value.replace(/\s+/g, ''))} /></label>
      {recipientError && <small className="field-error">{recipientError}</small>}
      <button className="text-link" onClick={() => setTo(sampleRecipient)}>Use sample recipient</button>
      <label>Amount
        <div className="amount-box">
          <input inputMode="decimal" placeholder="0" data-testid="amount" value={amount} onChange={e => setAmount(e.target.value)} />
          <span className="amount-unit">{symbol}</span>
          <button className="max" onClick={() => setAmount(formatUnits(max, decimals).replace(/,/g, ''))}>Max</button>
        </div>
      </label>
      {amountError && <small className="field-error">{amountError}</small>}
      {error && <Alert text={translation[error]} />}
    </main>
    <footer className="actions-footer">
      <Button testid="review" disabled={busy || !to || !!recipientError || !units || !!amountError} onClick={() => run(review)}>Review</Button>
    </footer>
  </>;
}

function Settings() {
  const { account, accounts, nav, settings, configure, lock } = useWallet();
  return <>
    <Header title="Settings" />
    <main className="body settings">
      <div className="settings-account">
        <Avatar seed={account.owner} size={40} />
        <span><b>{account.name}</b><small>{short(account.address, 10, 8)}</small></span>
      </div>
      <Group title="Wallet">
        <Row icon="users" label="Accounts" value={accounts.length} onClick={() => nav.go({ name: 'accounts' })} />
        <Row icon="network" label="Network" value="bombyx-devnet" />
      </Group>
      <Group title="Preferences">
        {['dark', 'hideBalance'].map(key => {
          const label = en['settings.' + key];
          return <Row key={key} icon={key === 'dark' ? 'moon' : 'hidden'} label={label}
            value={<Toggle label={label} on={settings[key]} onChange={v => configure({ ...settings, [key]: v })} />} />;
        })}
      </Group>
      <div className="settings-actions">
        <Button kind="secondary" onClick={lock}><WalletIcon name="lock" size={17} />Lock wallet</Button>
      </div>
    </main>
  </>;
}

const tabs = ['home', 'activity', 'settings'];

function Preview() {
  const [stack, setStack] = useState([{ name: 'home' }]);
  const [accounts, setAccounts] = useState([]);
  const [selected, choose] = useState(0);
  const [balance, setBalance] = useState();
  const [settings, configure] = useState(() => ({ dark: matchMedia('(prefers-color-scheme: dark)').matches, hideBalance: false }));
  const { run, busy, error } = useTask();
  const route = stack.at(-1);
  const nav = {
    go: next => setStack([...stack, next]),
    back: () => setStack(stack.slice(0, -1)),
    tab: next => setStack([next]),
  };
  useEffect(() => { document.documentElement.dataset.theme = settings.dark ? 'dark' : 'light'; }, [settings.dark]);
  const refresh = () => run(async () => {
    const { total, addresses, utxos, mining_height } = await api('balance');
    setAccounts(list => list.length ? list : addresses.map(accountFor));
    setBalance({ available: BigInt(total.atoms), timed: timedOutputs(utxos), miningHeight: mining_height });
  });
  useEffect(() => { void refresh(); }, []);
  const wallet = {
    accounts, account: accounts[selected], nav, settings, configure, choose,
    net: { primary: accounts[0]?.address, rpc: 'Sample data' }, chain: { network: 'bombyx-devnet', miningHeight: balance?.miningHeight },
    sent: [], loading: busy, refresh,
    balance: { available: selected ? 0n : balance?.available, held: 0n, rewards: 0n, timed: selected ? [] : balance?.timed },
    tokens: selected ? [] : [silk],
    async create() {
      await api('address/new', {});
      const { addresses } = await api('addresses');
      setAccounts([...accounts, accountFor(addresses[1])]);
      choose(1);
    },
    rename(index, name) {
      setAccounts(accounts.map(a => a.index === index ? { ...a, name: name.trim() } : a));
    },
    lock: () => run(async () => { await api('lock', {}); nav.tab({ name: 'lock' }); }),
  };
  if (error) return <div className="screen"><Alert text={translation[error]} /><Button onClick={() => location.reload()}>Reload preview</Button></div>;
  if (!accounts.length) return <div className="screen boot"><Spinner /></div>;
  if (route.name === 'lock') return <div className="screen gate" data-screen="unlock">
    <header className="bar" />
    <main className="gate-body">
      <Brand compact />
      <div className="unlock-form">
        <p className="tagline">Preview locked</p>
        <Button disabled={busy} onClick={() => run(async () => {
          await api('unlock', { password: 'demo' });
          nav.tab({ name: 'home' });
        })}>Unlock preview</Button>
      </div>
    </main>
  </div>;
  const views = {
    home: <Home />, activity: <Activity />, receive: <Receive />, accounts: <Accounts />,
    asset: <Asset mint={route.mint} />, send: <Send asset={route.asset} />, settings: <Settings />,
    done: <>
      <Header title="Send" />
      <main className="body"><Empty icon="success" title="Preview complete" text="No funds moved." /></main>
      <footer className="actions-footer"><Button onClick={() => nav.tab({ name: 'home' })}>Done</Button></footer>
    </>,
  };
  return <PreviewContext.Provider value={wallet}>
    <div className="screen" data-screen={route.name}>
      {views[route.name]}
      {tabs.includes(route.name) && <nav className="tabs">
        {tabs.map(key => <button key={key} aria-current={key === route.name ? 'page' : undefined} onClick={() => nav.tab({ name: key })}>
          <WalletIcon name={key === 'activity' ? 'history' : key} size={20} />{en['nav.' + key]}
        </button>)}
      </nav>}
    </div>
  </PreviewContext.Provider>;
}

createRoot(document.getElementById('root')).render(<Preview />);
