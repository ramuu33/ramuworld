// ramu の眠るリズム（背景の色と、住人 ramu の両方が使う）
//
//  - 寝た・起きた時刻を「円の上の角度」として平均する（23:30 と 0:30 の平均は 0:00。ふつうに足すと 12:00 になってしまう）
//  - 新しい夜ほど重く数える。夜ごとのばらつき（円の標準偏差）のぶん、毎晩少しだけ気まぐれにずれる
//  - 「ramu の時間」：ramu が起きた瞬間を朝 7 時、寝た瞬間を夜 23 時とみなして、そのあいだを伸び縮みさせる
//    （円の上の目盛りを、ramu の暮らしに合わせて引きのばす）。背景の色はこの時間で決まる
//    → ramu が寝ているあいだは夜、起きると朝が来る

import sleep from '../data/ramu-sleep.json';

export type Rhythm = { bed: number; wake: number; spread: number; late: boolean };
// 体内時計（約24.2時間）のぶん遅寝ぎみにする量。睡眠を固定時刻（1:30〜9:00）で決めたので 0（決めた時刻どおり）
export const MYPACE = 0;

export function hm(s: string) { const [h, m = '0'] = s.split(':'); return parseInt(h, 10) + parseInt(m, 10) / 60; }
// 夕方12時を起点にした時間（12〜36）。夜をまたいでも大小が比べられる
export function eve(h: number) { return ((((h - 12) % 24) + 24) % 24) + 12; }

export function makeRhythm(nights: number[][]): Rhythm {
  nights = nights.filter((p) => p.length === 2 && p.every((v) => Number.isFinite(v)));
  if (!nights.length) return { bed: 1.5, wake: 9, spread: 0.5, late: false };
  const w = nights.map((_, i) => 0.75 ** i);       // 新しい夜ほど重く
  const b = circMean(nights.map((n) => n[0]), w), k = circMean(nights.map((n) => n[1]), w);
  // いちばん新しい夜が、いつもより1時間以上おそく寝ていたら「夜ふかし」
  const late = eve(nights[0][0]) > eve(b.mean) + 1;
  return { bed: b.mean, wake: k.mean, spread: Math.min(1.5, Math.max(0.15, (b.sd + k.sd) / 2)), late };
}

// いまの記録（ramu-sleep.json）から作ったリズム。開発中のパネルから差しかえられる
let current = makeRhythm(sleep.nights.map(([b, w]) => [hm(b), hm(w)]));
export const rhythm = () => current;
export function setRhythm(r: Rhythm) { current = r; }

// 公開サイトでは、毎朝 iPhone から届いた最新のリズムを /api/sleep から読む（functions/api/sleep.ts）
// 読めなかったら（まだ届いていない・つながらない）、ramu-sleep.json のまま暮らす
export async function loadRemote() {
  try {
    const res = await fetch('/api/sleep', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const d = await res.json();
    if (!d || ![d.bed, d.wake, d.spread].every(Number.isFinite)) return;
    current = { bed: d.bed, wake: d.wake, spread: d.spread, late: !!d.late };
  } catch { /* つながらなくても、手元の記録で暮らす */ }
}

// その日（夕方から次の朝まで）に寝る・起きる時刻（夕方12時起点の時間）
function night(n: number, r: Rhythm) {
  const b = eve(r.bed) + MYPACE + jitter(n, 1) * r.spread * 0.6;
  let e = eve(r.wake) + MYPACE + jitter(n, 2) * r.spread * 0.6;
  if (e <= b) e += 24;
  return { b, e };
}

// day：その土地の日付（1970-01-01 からの日数）、hour：0〜24
export function isAsleep(day: number, hour: number, r = current) {
  for (const n of [day, day - 1]) {
    const { b, e } = night(n, r);
    const t = hour + 24 * (day - n);
    if (t >= b && t < e) return true;
  }
  return false;
}

// ramu の時間（0〜24）。起きた瞬間＝7時、寝た瞬間＝23時。そのあいだはまっすぐ伸び縮みさせる
const WAKE = 7, BED = 23;
export function bodyHour(day: number, hour: number, r = current) {
  // いまを含む「起きている → 寝ている」のひとまとまりを探す
  for (const n of [day, day - 1, day - 2]) {
    const cur = night(n, r), prev = night(n - 1, r);
    const t = hour + 24 * (day - n);                // n 日の夕方12時起点の時間
    const wakePrev = prev.e - 24;                     // 前の夜から起きた時刻（n 日の時間で）
    if (t >= wakePrev && t < cur.b) return WAKE + ((t - wakePrev) / (cur.b - wakePrev)) * (BED - WAKE);
    if (t >= cur.b && t < cur.e) return (BED + ((t - cur.b) / (cur.e - cur.b)) * (24 - BED + WAKE)) % 24;
  }
  return hour;
}

export function localDay(ms = Date.now()) { const d = new Date(ms); return Math.floor((ms - d.getTimezoneOffset() * 60000) / 864e5); }

// 日ごとに決まる、-1〜1 の気まぐれ
function jitter(day: number, salt: number) { let x = Math.imul(day ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35); x ^= x >>> 15; x = Math.imul(x, 0x27d4eb2d); x ^= x >>> 13; return ((x >>> 0) / 4294967295) * 2 - 1; }
// 円の上の平均（時刻を角度として）と、ばらつき（時間）
function circMean(hours: number[], w: number[]) {
  let s = 0, c = 0, sw = 0;
  hours.forEach((h, i) => { const a = (h / 24) * 2 * Math.PI; s += w[i] * Math.sin(a); c += w[i] * Math.cos(a); sw += w[i]; });
  const Rbar = Math.hypot(s, c) / sw;
  const mean = ((((Math.atan2(s, c) / (2 * Math.PI)) * 24) % 24) + 24) % 24;
  const sd = (Math.sqrt(-2 * Math.log(Math.max(1e-6, Rbar))) / (2 * Math.PI)) * 24;
  return { mean, sd };
}
