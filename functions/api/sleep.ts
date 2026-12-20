// Cloudflare Pages Functions：/api/sleep（中身は src/lib/sleep-api.ts）
// Cloudflare 側で用意するもの：
//   KV の名前空間を作り、この Pages プロジェクトに RAMU_SLEEP という名前でつなぐ
//   シークレット RAMU_SLEEP_TOKEN（長いランダムな文字列。リポジトリには書かない）
import { handle, type Env } from '../../src/lib/sleep-api';

export const onRequest = (ctx: { request: Request; env: Env }) => handle(ctx.request, ctx.env);
