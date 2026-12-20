// 住人 ramu（完成するまでは開発中だけ）
// pnpm dev しているときだけ、ramu を読みこむ。公開サイトには入らない
// 今は住む場所がないので、どのページにも出てこない（src/scripts/ramu.ts の CSS。data-ramu-home があるページにだけ出る）
// 完成したら：Water.astro の go() で import('../scripts/ramu') するようにすれば、公開サイトにも住む
// URL に ?ramu-dev をつけると、早送りなどのパネルも出る（src/scripts/ramu-dev.ts。パネルは公開しない）
// /api/sleep（睡眠の受け口）も手元で動かす。合言葉は .env の RAMU_SLEEP_TOKEN
import type { AstroIntegration } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handle, type KV } from '../lib/sleep-api';

// 手元で /api/sleep を試すための、メモリの中だけの保存場所（開発サーバーを止めると消える）
const mem = new Map<string, string>();
const memKV: KV = { get: async (k) => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); } };
async function token(root: string) {
  if (process.env.RAMU_SLEEP_TOKEN) return process.env.RAMU_SLEEP_TOKEN.trim();
  try { return ((await readFile(join(root, '.env'), 'utf8')).match(/^\s*RAMU_SLEEP_TOKEN\s*=\s*["']?([^"'\s]+)/m) ?? [])[1]; } catch { return undefined; }
}

export default function ramuDev(): AstroIntegration {
  return {
    name: 'ramuworld-ramu-dev',
    hooks: {
      'astro:config:setup': ({ injectScript }) => {
        // ramu-dev.ts が ramu.ts を読みこむので、ramu 本体もいっしょに動く
        injectScript('page', `import '/src/scripts/ramu-dev.ts';`);
      },
      // 公開サイトでは Cloudflare（functions/api/sleep.ts）が受け持つ /api/sleep を、手元でも同じ中身で動かす
      'astro:server:setup': ({ server }) => {
        const root = server.config.root;
        server.middlewares.use(async (req, res, next) => {
          if (!req.url?.startsWith('/api/sleep')) return next();
          let body = '';
          if (req.method === 'POST') for await (const c of req) { body += c; if (body.length > 70000) break; }
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const r = await handle(new Request('http://localhost' + req.url, { method: req.method, headers, body: req.method === 'POST' ? body : undefined }), { RAMU_SLEEP: memKV, RAMU_SLEEP_TOKEN: await token(root) });
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await r.text());
        });
      },
    },
  };
}
