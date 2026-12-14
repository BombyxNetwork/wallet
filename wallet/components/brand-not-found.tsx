import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The standalone HTML is generated from assets/pages/404; no client script is needed.
export default function BrandNotFound({ embedded = false, language = 'en' }: { embedded?: boolean; language?: 'en' | 'zh' }) {
  const html = readFileSync(join(process.cwd(), 'public/404.html'), 'utf8');
  const css = html.match(/<style id="b404-style">([\s\S]*?)<\/style>/)?.[1];
  const body = html.match(/<!--b404-body-->([\s\S]*?)<!--\/b404-body-->/)?.[1];
  if (!css || !body) throw new Error('Invalid public/404.html: regenerate with node assets/pages/404/build.mjs');
  return <div className={`b404-host${embedded ? ' b404-host--embedded' : ''}`} lang={language} role={embedded ? undefined : 'main'}>
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <div dangerouslySetInnerHTML={{ __html: body }} />
  </div>;
}
