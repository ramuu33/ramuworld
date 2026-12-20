// 背景の時間（画面には出さない。裏で色だけが変わる）
// 色を決める時間は、時計の時刻ではなく「ramu の時間」（src/scripts/rhythm.ts）：
// ramu が起きると朝、寝ると夜。ramu の睡眠の記録に合わせて、一日の目盛りが伸び縮みする。
// 背景の水紋（water.ts）と ramu（ramu.ts）は 'ramu:time' イベントで受け取る。
// 確かめるとき：?hour=3 のように時計の時刻を決められる。開発中のパネルの早送りは 'ramu:travel' で時刻を動かす
//
// 部屋の明かり（ヘッダー右の細い色の帯）：
//  - ふだん：ramu の時間の色
//  - 帯をタップ・なぞる：1日の色の流れ（朝 → 夜）の好きなところで止まる。選んだ明かりは、その訪問のあいだだけ覚えておく（sessionStorage 'ramu:light'）。
//    次に来たときは、また ramu の時間の色から始まる（戻すボタンは置かない）
//  - なぞりながら指を帯から下（または上）に離すほど、ゆっくり動く（細かく合わせる。iPhone の動画のシークバーと同じ）。文字は出さない
//  - 帯をダブルクリックしても ramu の時間に戻る（キーボードは Home）
//  - ramu は明かりに反応する（ramu.ts）。'ramu:time' の manual で、自分で選んだ明かりかどうかを渡す
import { bodyHour, localDay, loadRemote } from './rhythm';


type RGB = [number, number, number];
type Look = { top: RGB; bot: RGB; light: RGB; amount: number; cap: number; sun: number; name: string };

// 色は「白・黒・プールの青・太陽の光」だけ（ピンクや紫は使わない）
// 差しこむ光の帯は入れない。波（光の網）と部屋の色だけで時間を表す
//  朝：あたたかい太陽の色の波
//  昼：白い部屋に、プールの青い波
//  午後：金色の波
//  夕方：青が深くなっていく
//  夜：黒と青緑
const NIGHT = { top: [0.02, 0.075, 0.11] as RGB, bot: [0.0, 0.042, 0.07] as RGB, light: [0.55, 0.85, 0.92] as RGB, amount: 0.9, cap: 1.9, sun: 0 };
const MORNING = { top: [0.955, 0.96, 0.955] as RGB, bot: [0.885, 0.9, 0.915] as RGB, light: [1.0, 0.93, 0.8] as RGB, amount: 0.45, cap: 2.2, sun: 0 };
const POOL = { top: [0.94, 0.972, 0.99] as RGB, bot: [0.82, 0.905, 0.955] as RGB, light: [0.5, 0.86, 1.0] as RGB, amount: 0.5, cap: 2.2, sun: 0 };
const AFTERNOON = { top: [0.965, 0.958, 0.935] as RGB, bot: [0.895, 0.885, 0.86] as RGB, light: [1.0, 0.87, 0.64] as RGB, amount: 0.5, cap: 2.2, sun: 0 };
const DUSK = { top: [0.2, 0.31, 0.43] as RGB, bot: [0.09, 0.15, 0.24] as RGB, light: [0.55, 0.78, 0.98] as RGB, amount: 0.75, cap: 2.0, sun: 0 };
const KEYS = [
  { h: 0, name: 'NIGHT', ...NIGHT }, { h: 4.8, name: 'NIGHT', ...NIGHT },
  { h: 6.5, name: 'MORNING', ...MORNING }, { h: 8, name: 'MORNING', ...MORNING },
  { h: 10, name: 'DAY', ...POOL }, { h: 14.5, name: 'DAY', ...POOL },
  { h: 16.3, name: 'AFTERNOON', ...AFTERNOON }, { h: 17.4, name: 'AFTERNOON', ...AFTERNOON },
  { h: 18.6, name: 'DUSK', ...DUSK }, { h: 19.6, name: 'NIGHT', ...NIGHT }, { h: 24, name: 'NIGHT', ...NIGHT },
];

export function lookAt(hour: number): Look {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const k0 = Math.min(1, Math.max(0, (hour - a.h) / (b.h - a.h)));
  const k = k0 * k0 * (3 - 2 * k0);
  const L = (u: number, v: number) => u + (v - u) * k;
  const mix = (u: RGB, v: RGB) => u.map((x, j) => L(x, v[j])) as RGB;
  return {
    top: mix(a.top, b.top), bot: mix(a.bot, b.bot), light: mix(a.light, b.light),
    amount: L(a.amount, b.amount), cap: L(a.cap, b.cap), sun: L(a.sun, b.sun),
    name: k < 0.5 ? a.name : b.name,
  };
}

const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// 時計の時刻（ふだんは今。?hour= や早送りで決めたときはその時刻）
let travel: number | null = (() => { const q = new URLSearchParams(location.search).get('hour'); return q === null ? null : parseFloat(q); })();
addEventListener('ramu:travel', (e) => { const h = (e as CustomEvent<number | null>).detail; travel = h === null ? null : ((h % 24) + 24) % 24; kick(); });
const clockNow = () => {
  if (travel !== null) return travel;
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};
// 自分で選んだ明かり（ramu の時間の目盛りで 0〜24）。null は ramu の時間（ふだん）
const LIGHT = 'ramu:light';
try { localStorage.removeItem(LIGHT); } catch { /* 前は次の訪問まで覚えていた。その名残を消す */ }
let manual: number | null = (() => { try { const v = sessionStorage.getItem(LIGHT); return v === null ? null : parseFloat(v); } catch { return null; } })();
if (manual !== null && !Number.isFinite(manual)) manual = null;
const saveLight = () => { try { manual === null ? sessionStorage.removeItem(LIGHT) : sessionStorage.setItem(LIGHT, String(manual)); } catch { /* 保存できなくても動く */ } };
const autoHour = () => bodyHour(localDay(), clockNow());
let shown = manual ?? autoHour();

const NAMES: Record<string, string> = { NIGHT: '夜', MORNING: '朝', DAY: '昼', AFTERNOON: '午後', DUSK: '夕方' };
const wrap = (h: number) => ((h % 24) + 24) % 24;

// 毎回の更新。色が動いているあいだだけ毎フレーム、止まっているときは1秒に1回
let raf = 0, timer = 0;
function tick() {
  raf = 0;
  const hour = clockNow();
  const auto = bodyHour(localDay(), hour);
  const goal = manual ?? auto;
  const diff = ((((goal - shown) % 24) + 36) % 24) - 12;   // 近いまわり方で追いかける
  shown = Math.abs(diff) < 1e-4 || reduce ? goal : (shown + diff * 0.12 + 24) % 24;
  const look = lookAt(shown);
  const lum = 0.3 * look.top[0] + 0.6 * look.top[1] + 0.1 * look.top[2];

  root.style.setProperty('--wall-top', css(look.top));
  const tc = document.getElementById('theme-color');
  if (tc && tc.getAttribute('content') !== css(look.top)) tc.setAttribute('content', css(look.top));   // 上のバーの色も部屋の色に
  root.style.setProperty('--wall-bot', css(look.bot));
  root.dataset.theme = lum < 0.45 ? 'dark' : 'light';
  root.dataset.band = lum >= 0.45 && lum < 0.8 ? 'mid' : lum < 0.45 && lum > 0.25 ? 'dusk' : 'none';
  paintBar(look);

  // hour は時計の時刻（ramu が寝ているかを決める）、body は ramu の時間（色を決めた時間）
  dispatchEvent(new CustomEvent('ramu:time', { detail: { ...look, lum, hour, body: shown, manual: manual !== null } }));

  if (Math.abs(diff) >= 1e-4 || dragging) kick(); else { clearTimeout(timer); timer = window.setTimeout(kick, 1000); }
}
function kick() { if (!raf) raf = requestAnimationFrame(tick); }
kick();
// ---------- 部屋の明かりの帯 ----------
const T0 = 6.5, T1 = 21.5;                         // 帯の左はし（朝）と右はし（夜）：ramu の時間の目盛り
const toT = (h: number) => { let x = wrap(h); if (x < T0 - 2) x += 24; return Math.min(1, Math.max(0, (x - T0) / (T1 - T0))); };
const fromT = (t: number) => wrap(T0 + Math.min(1, Math.max(0, t)) * (T1 - T0));
const track = document.getElementById('lbtrack');
let dragging = false;

function setManual(h: number | null) {
  manual = h === null ? null : wrap(h);
  saveLight(); kick();
}
// 帯の色：部屋の色に、水の光の色を少し混ぜる（朝・昼・午後の白さの違いが見えるように）
// 暗い色（夕方・夜）ほど、やわらかい青灰色へ持ち上げる（白い部屋の中で重たく見えないように）
function stripColor(t: number): RGB {
  const l = lookAt(fromT(t));
  const c = l.top.map((v, j) => v * 0.65 + l.light[j] * 0.35) as RGB;
  const lum = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2], lift = 0.55 * (1 - lum);
  return c.map((v, j) => v + ([0.74, 0.8, 0.87][j] - v) * lift) as RGB;
}
// 色の並びだけを渡す（向きは CSS が決める：パソコンは縦、スマホは横）
if (track) track.style.setProperty('--stops', Array.from({ length: 33 }, (_, i) => `${css(stripColor(i / 32))} ${(i / 32) * 100}%`).join(','));
// 帯が縦か横か（画面の大きさで変わる）。縦なら上が朝、下が夜
const vertical = () => !!track && track.clientHeight > track.clientWidth;
function paintBar(look: Look) {
  if (!track) return;
  const t = toT(shown), name = NAMES[look.name] ?? look.name;
  track.style.setProperty('--at', (t * 100).toFixed(2) + '%');
  // 光の先のにじみは、今の色（明かりのアイコンも同じ色で光るので、帯のまわり全体に渡す）
  (track.closest('.lb') as HTMLElement ?? track).style.setProperty('--pick', css(stripColor(t)));
  const v = vertical();
  track.style.setProperty('--tw', (v ? track.clientHeight : track.clientWidth) + 'px');
  track.setAttribute('aria-orientation', v ? 'vertical' : 'horizontal');
  track.setAttribute('aria-valuenow', String(Math.round(t * 100)));
  track.setAttribute('aria-valuetext', name);
}

// なぞる：はじめにタップした場所へ飛び、そのあとは動いた量だけ進む。
// 指（マウス）が帯から横に離れるほど（横の帯なら縦に）、動きが小さくなる（離れた距離 40px ごとに半分、4分の1…）
let last = 0, val = 0;
if (track) {
  const r = () => track.getBoundingClientRect();
  track.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const b = r();
    dragging = true; track.classList.add('drag'); track.setPointerCapture(e.pointerId);
    const v = vertical(), p = v ? e.clientY : e.clientX;
    val = Math.min(1, Math.max(0, v ? (p - b.top) / b.height : (p - b.left) / b.width)); last = p;
    setManual(fromT(val));
  });
  track.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const b = r();
    const v = vertical(), p = v ? e.clientY : e.clientX;
    const away = Math.max(0, v ? Math.abs(e.clientX - (b.left + b.width / 2)) - 14 : Math.abs(e.clientY - (b.top + b.height / 2)) - 14);
    const k = (e.shiftKey ? 0.25 : 1) / 2 ** (away / 40);
    val = Math.min(1, Math.max(0, val + ((p - last) / (v ? b.height : b.width)) * k)); last = p;
    setManual(fromT(val));
  });
  const release = () => { if (!dragging) return; dragging = false; track.classList.remove('drag'); kick(); };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  // ホイールと矢印キー：少しずつ（Shift で大きく）。Home で ramu の時間に戻る
  // 縦の帯では、下へ回す・↓ で夜のほうへ。横の帯では、→ で夜のほうへ
  const nudge = (d: number) => { setManual(fromT(toT(manual ?? shown) + d)); };
  track.addEventListener('wheel', (e) => { e.preventDefault(); nudge((vertical() ? 1 : -1) * Math.sign(e.deltaY || -e.deltaX) * (e.shiftKey ? 0.05 : 0.01)); }, { passive: false });
  track.addEventListener('keydown', (e) => {
    if (e.key === 'Home') { e.preventDefault(); setManual(null); return; }
    const later = vertical() ? 'ArrowDown' : 'ArrowUp';
    const step = e.key === 'ArrowRight' || e.key === later ? 1 : e.key === 'ArrowLeft' || e.key === (later === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown') ? -1 : 0;
    if (!step) return;
    e.preventDefault(); nudge(step * (e.shiftKey ? 0.1 : 0.01));
  });
  track.addEventListener('dblclick', () => { setManual(null); });
}

// 画面の大きさが変わると、帯の向き（縦・横）と長さが変わるので塗りなおす
addEventListener('resize', kick);

// 最新の睡眠のリズムを読んだら、色を合わせなおす（ゆっくり追いかける）
loadRemote().then(kick);

// ページを移るとき、新しいページにもいまの色をそのまま引きつぐ（一瞬白くならないように）
document.addEventListener('astro:before-swap', (e) => {
  const nr = (e as unknown as { newDocument: Document }).newDocument.documentElement;
  nr.setAttribute('style', root.getAttribute('style') || '');
  for (const k of ['theme', 'band']) { const v = root.dataset[k]; if (v) nr.dataset[k] = v; }
  const tc = document.getElementById('theme-color')?.getAttribute('content');
  if (tc) (e as unknown as { newDocument: Document }).newDocument.getElementById('theme-color')?.setAttribute('content', tc);
});
