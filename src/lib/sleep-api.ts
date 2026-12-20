// 睡眠の受け口（/api/sleep）の中身。Cloudflare Pages Functions（functions/api/sleep.ts）と、
// 手元の開発サーバー（src/integrations/ramu-dev.ts）の両方がこれを使う
//
//  POST /api/sleep  … iPhone のショートカットが、ヘルスケアの睡眠の記録を送ってくる（合言葉が必要）
//    本文：1行に1つ「始まり,終わり,種類」（日時は ISO 8601。例 2026-11-29T01:40:00+09:00,2026-11-29T03:10:00+09:00,コア）
//    ヘルスケアの記録は「深い・コア・レム・覚醒・ベッドにいる」などの細切れなので、ここで夜ごとにまとめる
//  GET  /api/sleep  … サイトが読む。返すのはリズム（平均の寝る・起きる時刻、ばらつき、昨夜の夜ふかし）だけ
//    毎晩の記録は外に出さない（必要なものだけ出す）
//
// 守り方：合言葉はシークレット（RAMU_SLEEP_TOKEN）に置き、ハッシュどうしを時間差の出ない方法で比べる。
//         本文の大きさと行数に上限。保存するのは夜ごとの寝た・起きた時刻だけ（眠りの深さは残さない）

import { makeRhythm, type Rhythm } from '../scripts/rhythm';

export type KV = { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
export type Env = { RAMU_SLEEP: KV; RAMU_SLEEP_TOKEN?: string };
type Night = { date: string; bed: number; wake: number };

const MAX_BYTES = 64 * 1024, MAX_LINES = 3000, KEEP = 14;
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

export async function handle(req: Request, env: Env): Promise<Response> {
  // 保存場所がまだつながっていないとき（連携していないとき）は、なにも返さない。サイトは手元の記録で暮らす
  if (!env.RAMU_SLEEP) return req.method === 'GET' ? json(null) : json({ error: 'not configured' }, 503);
  if (req.method === 'GET') {
    const r = await env.RAMU_SLEEP.get('rhythm');
    // 10分キャッシュ（毎回保存場所を読まない）
    return json(r ? JSON.parse(r) : null, 200, { 'Cache-Control': 'public, max-age=600' });
  }
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405, { Allow: 'GET, POST' });

  if (!env.RAMU_SLEEP_TOKEN || !(await sameSecret(req.headers.get('Authorization') ?? '', `Bearer ${env.RAMU_SLEEP_TOKEN}`))) {
    return json({ error: 'unauthorized' }, 401);
  }
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > MAX_BYTES) return json({ error: 'too large' }, 413);
  const text = await req.text();
  if (text.length > MAX_BYTES) return json({ error: 'too large' }, 413);

  const nights = toNights(parseSamples(text));
  if (!nights.length) return json({ error: 'no nights found' }, 422);

  // 前の記録と合わせる（同じ夜は新しいほうで上書き）。新しい順に KEEP 夜ぶん残す
  const old: Night[] = JSON.parse((await env.RAMU_SLEEP.get('nights')) ?? '[]');
  const byDate = new Map(old.map((n) => [n.date, n]));
  for (const n of nights) byDate.set(n.date, n);
  const all = [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, KEEP);
  const rhythm: Rhythm & { updated: string } = { ...makeRhythm(all.map((n) => [n.bed, n.wake])), updated: new Date().toISOString() };
  await env.RAMU_SLEEP.put('nights', JSON.stringify(all));
  await env.RAMU_SLEEP.put('rhythm', JSON.stringify(rhythm));
  return json({ ok: true, nights: all.length, received: nights.length });
}

// ---------- 細切れの記録 → 夜ごと ----------
type Sample = { start: number; end: number; startLocal: number; endLocal: number; dateLocal: string; asleep: boolean };

export function parseSamples(text: string): Sample[] {
  const out: Sample[] = [];
  for (const line of text.split(/\r?\n/).slice(0, MAX_LINES)) {
    const [a, b, kind = ''] = line.split(',').map((s) => s.trim());
    const s = local(a), e = local(b);
    if (!s || !e || e.t <= s.t || e.t - s.t > 24 * 3600e3) continue;
    // 「覚醒」は眠っていない。「ベッドにいる」は眠りの記録がないとき（iPhone だけのとき）に使う
    if (/覚醒|awake/i.test(kind)) continue;
    out.push({ start: s.t, end: e.t, startLocal: s.h, endLocal: e.h, dateLocal: s.date, asleep: !/ベッド|in ?bed/i.test(kind) });
  }
  // 眠りの記録（コア・深い・レムなど）があれば、そちらだけを使う
  return out.some((x) => x.asleep) ? out.filter((x) => x.asleep) : out;
}

export function toNights(samples: Sample[]): Night[] {
  samples.sort((a, b) => a.start - b.start);
  const groups: Sample[][] = [];
  for (const s of samples) {
    const g = groups[groups.length - 1];
    // 90分以上あいたら、別の眠り
    if (g && s.start - Math.max(...g.map((x) => x.end)) < 90 * 60e3) g.push(s); else groups.push([s]);
  }
  const nights: Night[] = [];
  for (const g of groups) {
    const first = g[0], last = g.reduce((m, x) => (x.end > m.end ? x : m));
    if (last.end - first.start < 3 * 3600e3) continue;   // 3時間より短いのは昼寝とみなして数えない
    // その夜の名前：寝はじめが昼12時より前なら、前の日の夜
    const date = first.startLocal < 12 ? prevDate(first.dateLocal) : first.dateLocal;
    nights.push({ date, bed: round(first.startLocal), wake: round(last.endLocal) });
  }
  return nights;
}

// ISO 8601 の日時を読む。時刻は書かれている土地の時刻のまま使う（タイムゾーンの計算をしない）
function local(s?: string) {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const t = Date.parse(s!);
  if (!Number.isFinite(t)) return null;
  return { t, h: +m[4] + +m[5] / 60, date: `${m[1]}-${m[2]}-${m[3]}` };
}
function prevDate(d: string) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); }
const round = (h: number) => Math.round(h * 60) / 60;

// 合言葉を比べる：両方を SHA-256 にしてから、全部のバイトを比べる（早く終わらないので、時間差で中身が推測されない）
async function sameSecret(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}
