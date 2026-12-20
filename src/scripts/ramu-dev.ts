// 開発中だけの ramu パネル（pnpm dev のときだけ src/integrations/ramu-dev.ts が読みこむ。公開サイトには入らない）
// 早送り（いないあいだの時間）と、睡眠の記録の書きかえを試せる
// 出し方：URL に ?ramu-dev をつける（このタブでは出たまま。?ramu-dev=off で消す）
import './ramu';
import { hm, makeRhythm, MYPACE, type Rhythm } from './rhythm';
import sleep from '../data/ramu-sleep.json';

const FLAG = 'ramu:dev';
const qp = new URLSearchParams(location.search);
try { if (qp.has('ramu-dev')) qp.get('ramu-dev') === 'off' ? sessionStorage.removeItem(FLAG) : sessionStorage.setItem(FLAG, '1'); } catch { /* */ }
const on = (() => { try { return sessionStorage.getItem(FLAG) === '1'; } catch { return false; } })();
if (on) mountPanel();

function mountPanel() {
  const panel = document.createElement('aside');
  panel.id = 'ramu-dev';
  panel.innerHTML = `
  <p class="t mono">RAMU（開発中だけ）</p>
  <p class="state"></p>
  <div class="row">
    <button data-ff="1">+1時間</button><button data-ff="6">+6時間</button><button data-ff="24">+1日</button><button data-ff="168">+1週間</button><button data-ff="now">今に戻る</button>
  </div>
  <details>
    <summary class="mono">睡眠の記録（このタブだけで試す・新しい順）</summary>
    <textarea rows="7" spellcheck="false"></textarea>
    <p class="hint">1行に「寝た 起きた」。本物は src/data/ramu-sleep.json</p>
  </details>`;
  const style = document.createElement('style');
  style.textContent = `
#ramu-dev { position: fixed; left: 16px; bottom: 16px; z-index: 50; width: 300px; padding: 14px 16px; border-radius: 18px;
  background: var(--glass); border: 1px solid var(--glass-line); backdrop-filter: blur(14px); color: var(--ink); font-size: 12px; }
#ramu-dev .t { margin: 0 0 6px; font-size: 11px; color: var(--sub); }
#ramu-dev .state { margin: 0 0 10px; }
#ramu-dev .row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
#ramu-dev button { font: inherit; color: inherit; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line); background: transparent; cursor: pointer; }
#ramu-dev textarea { width: 100%; margin-top: 6px; font: 12px var(--font-mono); color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 8px; padding: 6px; }
#ramu-dev .hint { margin: 4px 0 0; color: var(--sub); font-size: 11px; }
#ramu-dev summary { cursor: pointer; font-size: 11px; color: var(--sub); }`;
  document.head.append(style);
  document.body.append(panel);
  document.addEventListener('astro:after-swap', () => {
    if (!style.isConnected) document.head.append(style);
    if (!panel.isConnected) document.body.append(panel);
  });

  const stateEl = panel.querySelector('.state')!;
  const fmt = (h: number) => { h = ((h % 24) + 24) % 24; return Math.floor(h) + ':' + String(Math.round((h % 1) * 60) % 60).padStart(2, '0'); };
  const show = (sleeping: boolean, r: Rhythm) => {
    stateEl.textContent = `いま：${sleeping ? 'ねてる' : 'おきてる'}　｜　リズム：ねる ${fmt(r.bed + MYPACE)}・おきる ${fmt(r.wake + MYPACE)} ごろ（±${Math.round(r.spread * 60)}分）`;
  };
  addEventListener('ramu:state', (e) => { const d = (e as CustomEvent<{ sleeping: boolean; rhythm: Rhythm }>).detail; show(d.sleeping, d.rhythm); });

  panel.querySelectorAll<HTMLButtonElement>('[data-ff]').forEach((b) => b.addEventListener('click', () => {
    dispatchEvent(new CustomEvent('ramu:ff', { detail: b.dataset.ff === 'now' ? null : parseFloat(b.dataset.ff!) }));
  }));

  const ta = panel.querySelector('textarea')!;
  const KEY = 'ramu:dev-nights';
  const parse = (t: string) => t.split('\n').map((l) => l.trim().split(/\s+/).map(hm));
  ta.value = (() => { try { return sessionStorage.getItem(KEY); } catch { return null; } })() ?? sleep.nights.map((n) => n.join(' ')).join('\n');
  const send = () => dispatchEvent(new CustomEvent('ramu:nights', { detail: parse(ta.value) }));
  ta.addEventListener('input', () => { try { sessionStorage.setItem(KEY, ta.value); } catch { /* */ } send(); });
  send();
  addEventListener('ramu:ready', send);
  show(false, makeRhythm(parse(ta.value)));
}
