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
  if (!new URL(request.url).searchParams.has('demo')) {
    return new Response(await readFile(path.join(process.cwd(), 'public/install.html')), { headers });
  }
  const token = issuePreview(request.headers.get('x-bombyx-ip') || 'local');
  if (!token) return new Response('Preview limit reached. Try again in 15 minutes.', { status: 429, headers });
  const explorer = new URL(process.env.NEXT_PUBLIC_EXPLORER_URL || 'http://127.0.0.1:3004').origin;
  return new Response(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Extension preview — Bombyx Wallet</title>
<link rel="icon" href="/bombyx.svg">
<link rel="stylesheet" href="/preview/tokens.css">
<link rel="stylesheet" href="/preview/popup.css">
<style>
body{margin:0;padding:14px 0;min-height:100svh;align-content:center;gap:16px}
html #root{width:min(375px,100vw);height:min(600px,calc(100svh - 67px))}
aside{display:flex;justify-content:space-between;width:min(336px,92vw);font-size:12px;color:var(--p2-muted)}
aside a{text-decoration:underline;text-underline-offset:3px}
</style>
</head>
<body>
<div id="root" data-token="${escapeAttribute(token)}" data-explorer="${escapeAttribute(explorer)}"></div>
<aside>Extension preview · Sample data <a href="/">Install wallet ↗</a></aside>
<script src="/preview/preview.js"></script>
</body>
</html>`, { headers });
}
