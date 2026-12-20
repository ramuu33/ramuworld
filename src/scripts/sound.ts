// サイトの音。音のファイルは使わず、ブラウザの中で作る（Web Audio）。水とガラスの部屋に合う、やわらかい音だけ
//  - はじめから音あり。左の列（スマホは明かりの帯のとなり）のスピーカーで切れる。切ったことは覚えておく
//  - ブラウザは、見る人が一度ページを押すかキーを打つまで音を出させないので、それまでは鳴らさない（鳴らそうとしても静かに何もしない）
//  - 動きを減らす設定でも、音はスイッチしだい（動きと音は別のもの）
const KEY = 'ramu:sound';
let on = localStorage.getItem(KEY) !== 'off';   // はじめから音あり（見る人がスピーカーで切ったら、それを覚えておく）
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

const audio = () => {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    // ほんの少しの響き（短い残響）で、部屋の中で鳴っている感じに
    const delay = ctx.createDelay(); delay.delayTime.value = 0.11;
    const fb = ctx.createGain(); fb.gain.value = 0.22;
    const wet = ctx.createGain(); wet.gain.value = 0.18;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    master.connect(ctx.destination);
    master.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(wet); wet.connect(ctx.destination);
  }
  return ctx;
};
const ready = () => on && ctx && ctx.state === 'running' && master;

// 録音した音（Kenney の CC0 の音。public/sounds/CREDITS.txt）。押す・乗せる・スイッチの3つ
// 取ってくるのはページを開いたとき（小さいので）。音のデータに直すのは、最初に触られたとき（それまで音の機器を使わない）
type Sample = 'tap' | 'hover' | 'switch' | 'book-place' | 'book-flip' | 'book-close';
const VOL: Record<Sample, number> = { tap: 1.2, hover: 0.5, switch: 1.0, 'book-place': 1.1, 'book-flip': 1.3, 'book-close': 1.3 };   // 全体の音量（0.5）をかけて、押す 0.6・乗せる 0.25・スイッチ 0.5 になる
const bytes = new Map<Sample, Promise<ArrayBuffer>>();
const buffers = new Map<Sample, AudioBuffer>();
const decoding = new Map<Sample, Promise<void>>();
const fetchSample = (n: Sample) => { if (!bytes.has(n)) bytes.set(n, fetch(`/sounds/${n}.m4a`).then((r) => r.arrayBuffer())); };
const decodeSample = (n: Sample): Promise<void> => {
  if (buffers.has(n)) return Promise.resolve();
  const running = decoding.get(n); if (running) return running;
  fetchSample(n);
  const task = bytes.get(n)!.then((b) => audio().decodeAudioData(b.slice(0))).then((buf) => { buffers.set(n, buf); }).catch(() => {}).finally(() => decoding.delete(n));
  decoding.set(n, task); return task;
};
const SAMPLES: Sample[] = ['tap', 'hover', 'switch', 'book-place', 'book-flip', 'book-close'];
if (on) SAMPLES.forEach(fetchSample);
// 鳴らす：データに直し終わっていれば、すぐ。まだなら終わるのを待って鳴らす（1回目が無音にならないように）
// rate・vol：同じ音でも、毎回少し高さと大きさを変えると、くり返しに聞こえず本物っぽくなる
const sample = (n: Sample, rate = 1, vol = 1) => {
  if (!on || !ctx || ctx.state !== 'running') return;
  const go = () => {
    const b = buffers.get(n); if (!b || !ready()) return;
    const s = ctx!.createBufferSource(), g = ctx!.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = VOL[n] * vol; s.connect(g);
    g.connect(master!);
    s.start();
  };
  if (buffers.has(n)) go(); else decodeSample(n).then(go);
};
// 見る人の最初の操作で、音を出せるようにする
const unlock = () => { if (!on) return; audio().resume(); SAMPLES.forEach(decodeSample); };
addEventListener('pointerdown', unlock, { passive: true });
addEventListener('keydown', unlock);

// 音の部品：高さが変わる、やわらかい音（sine / triangle）。立ち上がりと消え方を決める
const tone = (f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, attack = 0.008, cut = 0) => {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out: AudioNode = g;
  if (cut) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 0.5; g.connect(lp); out = lp; }
  o.connect(g); out.connect(master!); o.start(t); o.stop(t + dur + 0.02);
};
// 小さな「かた」：ごく短い雑音を、帯域をしぼって鳴らす（キーを打つ音）
const click = (freq: number, vol: number, dur = 0.03) => {
  if (!ready()) return;
  const c = ctx!, t = c.currentTime, n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.6; g.gain.value = vol;
  s.connect(bp); bp.connect(g); g.connect(master!); s.start(t);
};

export const sfx = {
  // ramu が跳ぶ：ぽよん（上がる音）。n 番目ほど少し高く
  hop: (n = 0) => tone(420 + n * 18, 720 + n * 26, 0.16, 0.12),
  // 着地：ぽん（やわらかい低い音）
  land: () => tone(260, 150, 0.12, 0.16),
  // 文字が現れる：ガラスをはじいたような、短い高い音
  pop: (n = 0) => tone(1180 + n * 40, 1120 + n * 40, 0.22, 0.035, 'triangle'),
  // キーを打つ
  key: () => click(2200 + Math.random() * 1600, 0.14),
  // Enter：少し低く、しっかり
  enter: () => click(1200, 0.22, 0.05),
  // 光が差しこむ：ふわっとした、やわらかい和音（ゆっくり立ち上がって、長く消える）
  light: () => {
    if (!ready()) return;
    const c = ctx!, t = c.currentTime;
    [523.25, 659.25, 783.99, 1174.66].forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sine'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 1800;
      g.gain.setValueAtTime(0.0001, t + i * 0.09); g.gain.exponentialRampToValueAtTime(0.05, t + 0.7 + i * 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(lp); lp.connect(g); g.connect(master!); o.start(t + i * 0.09); o.stop(t + 3.3);
    });
  },
  // 明かりの帯を動かす：水滴のような、ぽつ（明るいほど高い）
  drop: (v: number) => tone(500 + v * 900, 380 + v * 700, 0.09, 0.05),
  // 押したとき：水のしずく（Kenney drop_004）
  tap: () => sample('tap'),
  // 乗せたとき：短いしずく（Kenney drop_003）を小さく
  hover: () => sample('hover'),
  // 乗せて0.5秒でページを移るとき：スイッチの音（Kenney switch29）
  go: () => sample('switch'),
  // 乗せて明かりの帯が出るとき：すっと引き出される、やわらかい音（低いところから上へすべる）
  open: () => tone(520, 900, 0.22, 0.035),
  // スクロールで1行進んだとき：左の列に乗せたときと同じ、短いしずく
  tick: () => sample('hover'),
  // プロフィールの ramu：ちょっと顔を出す「ぴょこ」、引っこむ「ひゅ」、飛び出す「ぽんっ✨」
  peek: () => tone(520, 880, 0.12, 0.05, 'sine', 0, 0.01, 2400),
  hide: () => tone(760, 420, 0.1, 0.035, 'sine', 0, 0.006, 2000),
  appear: () => { tone(360, 1080, 0.15, 0.07, 'sine', 0, 0.006, 2600); tone(1568, 1568, 0.28, 0.014, 'triangle', 0.08, 0.01, 3200); tone(2093, 2093, 0.24, 0.01, 'triangle', 0.14, 0.01, 3600); },
  // 本：積読タワーに1冊積まれる（Kenney book_place_2）。毎回、高さと大きさを少しずつ変える
  place: () => sample('book-place', 0.9 + Math.random() * 0.2, 0.7 + Math.random() * 0.3),
  // 音のスイッチを入れたとき：スイッチの音
  hello: () => sample('switch'),
};

export const soundOn = () => on;
export const setSound = (v: boolean) => {
  on = v; localStorage.setItem(KEY, v ? 'on' : 'off');
  if (v) { SAMPLES.forEach(fetchSample); const c = audio(); SAMPLES.forEach(decodeSample); c.resume().then(() => sfx.hello()); }
  dispatchEvent(new CustomEvent('ramu:sound', { detail: v }));
};

// リンクやボタンを押したら、サイトのどこでも「とっ」。押した瞬間に鳴る（ページを移る前に）。
// 音のスイッチ自身は、入れたときの音があるので鳴らさない
addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const el = (e.target as Element).closest?.('a[href], button, [role="button"], summary, label');
  if (!el || el.id === 'sndbtn') return;
  // その場所だけの音（data-sound）があれば、しずくの代わりにそれを鳴らす（本を開く・閉じるなど）
  // 背表紙は1回目に押すと引き出されて表紙が見え、2回目で本のページへ。1回目だけ別の音（data-sound-first）
  const h = el as HTMLElement, first = h.classList?.contains('spine') && !h.classList.contains('open');
  const own = ((first && h.dataset?.soundFirst) || h.dataset?.sound) as Sample | undefined;
  if (own && SAMPLES.includes(own)) { if (on) { const c = audio(); SAMPLES.forEach(decodeSample); c.resume().then(() => sample(own, 1, first ? 0.7 : 1)); } return; }
  // 初めて押したときは、音を出す準備（resume）が終わってから鳴らす
  if (on) { const c = audio(); SAMPLES.forEach(decodeSample); c.resume().then(sfx.tap); }
}, { capture: true, passive: true });
addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = (document.activeElement as Element | null)?.closest?.('a[href], button, [role="button"], summary');
  if (el && el.id !== 'sndbtn') sfx.tap();
});

// 乗せたときの音：印（data-hover-sound）を付けたものだけ。マウスのときだけ（指で触るとクリックの音と重なるので）。
// 同じものの中で、文字からアイコンへ移っただけでは鳴り直さない
{
  let hovered: Element | null = null;
  addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as Element).closest?.('[data-hover-sound]') ?? null;
    if (el === hovered) return;
    hovered = el;
    if (el) sfx.hover();
  }, { passive: true });
  addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!(e.relatedTarget as Element | null)?.closest?.('[data-hover-sound]')) hovered = null;
  }, { passive: true });
}

// スクロールの音：印（data-scroll-sound）を付けた箱の中で、1行（子の要素1つ）ぶん進むたびに「カチ」。
// ずっと鳴らすとうるさいので、行の区切りを通ったときだけ。速く回しても鳴りすぎないように間をあける
addEventListener('scroll', (e) => {
  const box = e.target as HTMLElement;
  if (!(box instanceof HTMLElement) || !box.matches('[data-scroll-sound]')) return;
  const first = box.firstElementChild as HTMLElement | null;
  const row = first ? first.getBoundingClientRect().height : 0;
  if (!row) return;
  const i = Math.round(box.scrollTop / row);
  const prev = Number(box.dataset.scrollRow ?? i), now = performance.now(), lastT = Number(box.dataset.scrollT ?? 0);
  if (i !== prev && now - lastT > 45) { sfx.tick(); box.dataset.scrollT = String(now); }
  box.dataset.scrollRow = String(i);
}, { capture: true, passive: true });

// 明かりの帯：動かすと、ぽつ、ぽつ（少し動くたびに1回。速く動かしても鳴りすぎない）
{
  const track = document.getElementById('lbtrack');
  let last = -1, lastT = 0;
  if (track) new MutationObserver(() => {
    if (!track.classList.contains('drag')) return;
    const v = Number(track.getAttribute('aria-valuenow')) || 0, now = performance.now();
    if (last < 0 || (Math.abs(v - last) >= 6 && now - lastT > 60)) { if (last >= 0) sfx.drop(v / 100); last = v; lastT = now; }
  }).observe(track, { attributes: true, attributeFilter: ['aria-valuenow'] });
  track?.addEventListener('pointerup', () => (last = -1));
}
