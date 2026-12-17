import { issuePreview } from '@/lib/preview';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

function escapeAttribute(value: string) {
  return value.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]!);
}

export async function GET(request: Request) {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
  const params = new URL(request.url).searchParams;
  const explorer = new URL(process.env.NEXT_PUBLIC_EXPLORER_URL || 'https://explorer.devnet.bombyx.network').origin;
  if (!params.has('demo')) {
    switch (params.get('visit')) {
      case 'home': return Response.redirect(process.env.NEXT_PUBLIC_HOME_URL || 'https://bombyx.network');
      case 'docs': return Response.redirect(process.env.NEXT_PUBLIC_DOCS_URL || 'https://docs.bombyx.network');
      case 'faucet': return Response.redirect(process.env.NEXT_PUBLIC_FAUCET_URL || 'https://faucet.devnet.bombyx.network');
      case 'explorer': return Response.redirect(explorer);
    }
    return new Response(await readFile(path.join(process.cwd(), 'public/install.html')), { headers });
  }
  const token = issuePreview(request.headers.get('x-bombyx-ip') || 'local');
  if (!token) return new Response('Preview limit reached. Try again in 15 minutes.', { status: 429, headers });
  return new Response(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Extension preview — Bombyx Wallet</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Bombyx Wallet">
<meta property="og:title" content="Extension preview — Bombyx Wallet">
<meta property="og:description" content="Try the Bombyx Wallet extension with sample data.">
<meta property="og:url" content="https://wallet.devnet.bombyx.network/?demo">
<meta property="og:image" content="https://bombyx.network/og/wallet.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Bombyx Wallet">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://bombyx.network/og/wallet.png">
<link rel="icon" href="/bombyx.svg">
<link rel="stylesheet" href="/preview/tokens.css">
<link rel="stylesheet" href="/preview/popup.css">
<style>
body{margin:0;padding:14px 0;min-height:100svh;align-content:center;gap:16px}
html #root{width:min(375px,100vw);height:min(600px,calc(100svh - 67px))}
aside{display:flex;justify-content:space-between;width:min(336px,92vw);font-size:12px;color:var(--p2-muted)}
aside a{text-decoration:underline;text-underline-offset:3px}
.tx:not([href]){cursor:default;pointer-events:none}
a.text-link:not([href]){display:none}
.asset-select{position:relative}
.asset-select select{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.asset-select:focus-within{outline:2px solid var(--p2-ink)}
</style>
</head>
<body>
<div id="root" data-token="${escapeAttribute(token)}" data-explorer="${escapeAttribute(explorer)}"></div>
<aside>Extension preview · Sample data <a href="https://chromewebstore.google.com/detail/bombyx-wallet/bpaooofancemenbpfpoelajbpoffmgip" target="_blank" rel="noreferrer">Install wallet ↗</a></aside>
<script src="/preview/preview.js"></script>
</body>
</html>`, { headers });
}
