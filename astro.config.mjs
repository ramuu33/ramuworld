// @ts-check
import { defineConfig } from 'astro/config';
import addBook from './src/integrations/add-book.ts';
import ramuDev from './src/integrations/ramu-dev.ts';

// 本の追加（/add-book）と住人 ramu（完成するまで）は、自分のパソコンで pnpm dev しているときだけ動かす。
// 公開するサイトには入れない（ログインも秘密の鍵もいらない、いちばん安全な形）
const isDev = process.argv.includes('dev');

export default defineConfig({
  // ページを移るとき、次のページを先に読んでおく（速く感じる）
  prefetch: true,
  integrations: isDev ? [addBook(), ramuDev()] : [],
});
