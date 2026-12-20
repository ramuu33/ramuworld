// 住人 ramu：ramuworld の水に住んでいる
//
// 考え方（2026-11-28 の相談）
//  - 時間は「刻み」ではなく「跡」。時刻の文字は出さず、ramu の様子と居場所で、時間が過ぎたことを感じさせる
//  - 眠るリズムは ramu 本人の睡眠記録から（src/scripts/rhythm.ts、記録は src/data/ramu-sleep.json）。背景の昼と夜も同じリズムで変わる
//  - 居場所：ページ全体のどこでも自由。でたらめに漂い、はしに来たら跳ね返る（壁で反射するブラウン運動）
//    この動きは「どれだけ時間が経ったか」をきちんと計算できるので、いないあいだの分を一度に進められる
//    散らばり方は √時間 に比例：1時間で画面半分くらい、1日で画面2〜3枚、1週間ならページのどこにいてもおかしくない
//    居場所はページの中の位置。スクロールすると、ramu はその場所に残る
//  - 見せ方：水面に手描きの体が浮かび、底に影が落ちる。ふだん（触っていないとき）と寝ているときは影だけ
//    近づく・つつく・しゃべるときに浮かんで姿を見せる。寝ているときは、つつかない限り影だけ
//    夜は、白い体のまま月明かりの青みで暗くなる
//
// 完成するまでは開発中だけ（src/integrations/ramu-dev.ts が読みこむ）。完成したら Water.astro から読みこんで公開サイトにも住ませる
// 開発中だけ、早送りなどのパネルが出る（src/scripts/ramu-dev.ts）。ここへは 'ramu:ff' 'ramu:nights' で話しかけ、'ramu:state' で様子を返す

import ramuUrl from '../assets/ramu.png?url';
import { isAsleep, makeRhythm, rhythm, setRhythm } from './rhythm';

// ---------- セリフ（ramu の言葉で書きかえてOK） ----------
// 時刻は言わない。過ぎた時間を、言葉の「跡」として口にする
const LINES = {
  poke: ['おん？やんのか？', 'おん？やんのか？', 'なんや', '……なに'],
  pokeAsleep: ['……おん？', '……むにゃ'],
  longAway: '……ひさしぶりやん',   // 1週間以上あいて来たとき
  dayAway: 'おん、来たんか',        // 1日くらいあいて来たとき
  again: 'また来たんか',            // さっきも来ていたとき
  waking: '……ふぁ',                // 起きたとき
  wakingLate: 'ねむ……',            // ramu が夜ふかしした次の朝に起きたとき
  glare: '……まぶしい',             // 寝ている時間に、部屋の明かりを明るくされたとき（起きて不機嫌）
  nap: '……ねむ',                   // 起きている時間に、部屋を暗くされたとき（昼寝する）
  stretch: ['……のびる', 'はなせや', 'やめろ〜'],   // 引っぱられたとき
  strain: ['ぐぬぬ……', 'まだや……'],             // 伸びきって、踏んばっているとき
  giveUp: ['……しゃーないな', 'どこ行くねん'],      // 引っぱられすぎて、根負けして運ばれるとき
  shaken: ['ゆらすな〜', 'おい、やめ……'],          // 運ばれながら、ゆらされているとき
  dizzy: 'め、めがまわる……',                      // ゆらされすぎて、目が回ったとき
  afterDizzy: ['……おぼえとけよ', '……きもちわる'], // 目を回したまま下ろされて、ふらふらしたあと
  // つつきすぎ：だんだん怒って、10回で爆発（風船みたいにふくらんで、空気がぬけて飛びまわる）
  annoyed: ['しつこいな', 'なんやねん', '……おい'],  // 4〜6回
  angry: ['おこるで', 'ええかげんにせえ'],          // 7〜9回
  burst: 'ええかげんにせえ！！',                    // 10回：ぷくーっとふくらむ
  deflate: 'ぷしゅーーー',                          // 空気がぬけて飛びまわる
  tired: ['……つかれた', '……もうええ'],            // 落ちたところで
  sulk: '……',                                      // すねているあいだ（つついても）
  grudge: '……この前はよくも',                      // 爆発させられたことを、次に来たときに覚えている
};

async function start() {
  mount();
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const layer = $('ramu-layer'), hit = $<HTMLButtonElement>('ramu-hit'), say = $('ramu-say');
  const body = $<HTMLCanvasElement>('ramu-body'), shadow = $<HTMLCanvasElement>('ramu-shadow');
  const ghost = $('ramu-ghost'), zz = $('ramu-z');
  // ページを移っても（ClientRouter で中身が入れかわっても）、同じ ramu をそのまま置きなおす
  const style = document.getElementById('ramu-style')!;
  document.addEventListener('astro:after-swap', () => {
    if (!style.isConnected) document.head.append(style);
    for (const el of [layer, hit, say]) if (!el.isConnected) document.body.append(el);
  });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

  // ---------- 絵の準備：手描きの絵から、輪郭の内側（シルエット）を取り出す ----------
  const src = await loadImg(ramuUrl);
  const W = src.naturalWidth, H = src.naturalHeight;
  const base = canvas(W, H);
  const bg = base.getContext('2d', { willReadFrequently: true })!;
  bg.fillStyle = '#fff'; bg.fillRect(0, 0, W, H);
  bg.drawImage(src, 0, 0);
  const px = bg.getImageData(0, 0, W, H).data;
  const N = W * H;
  const ink = new Uint8Array(N);                    // 線と色のついたところ（羽・角・ほっぺ）
  for (let i = 0; i < N; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    ink[i] = lum < 0.8 || Math.max(r, g, b) - Math.min(r, g, b) > 22 ? 1 : 0;
  }
  // 手描きの線にはすきまがあるので、太らせてから外側を塗りつぶし、残りを「内側」とする
  const R = 6;
  const wall = dilate(ink, W, H, R);
  const outside = new Uint8Array(N);
  const stack: number[] = [];
  const push = (i: number) => { if (!wall[i] && !outside[i]) { outside[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop()!, x = i % W, y = (i / W) | 0;
    if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (y > 0) push(i - W); if (y < H - 1) push(i + W);
  }
  const out2 = dilate(outside, W, H, R);            // 太らせたぶんを戻す
  const silC = canvas(W, H), cutC = canvas(W, H);
  {
    const s = silC.getContext('2d')!.createImageData(W, H);
    const c = cutC.getContext('2d')!.createImageData(W, H);
    for (let i = 0; i < N; i++) {
      if (out2[i] && !ink[i]) continue;
      s.data[i * 4 + 3] = 255;
      for (let k = 0; k < 4; k++) c.data[i * 4 + k] = k === 3 ? 255 : px[i * 4 + k];
    }
    silC.getContext('2d')!.putImageData(s, 0, 0);
    cutC.getContext('2d')!.putImageData(c, 0, 0);
  }
  const shadowImg = canvas(W, H);
  { const g = shadowImg.getContext('2d')!; g.drawImage(silC, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgb(10,24,36)'; g.fillRect(0, 0, W, H); }

  // ---------- 見せ方 ----------
  const DW = () => (innerWidth < 700 ? 108 : 150);    // 表示の幅（px）
  let lastKey = '';
  let dusk = root.dataset.theme === 'dark' ? 1 : 0;   // 夜のぐあい（0＝昼、1＝夜）
  let surfaceUntil = 0;
  const surface = (ms: number) => { surfaceUntil = Math.max(surfaceUntil, performance.now() + ms); };

  // 体の絵は bodySrc に描いておき、毎フレーム「もちもち」の形にゆがめて body に写す（drawBody）
  // 伸びてもはみ出さないように、body のキャンバスはまわりに余白をとる
  const PADX = Math.round(W * 0.45), PADY = Math.round(H * 0.45);
  const bodySrc = canvas(W, H);
  body.width = shadow.width = W + PADX * 2; body.height = shadow.height = H + PADY * 2;
  function render() {
    const dw = DW();
    const key = dusk + '|' + dw;
    if (key === lastKey) return;
    lastKey = key;
    const bctx = bodySrc.getContext('2d')!;
    bctx.clearRect(0, 0, W, H);
    // 影は昼も夜も「光をさえぎる影」。夜は水紋の光が強いぶん、少し濃くする
    shadow.style.opacity = (0.2 + 0.6 * dusk).toFixed(2);
    // 夜も白い体のまま。月明かりのような青みで、夕方から少しずつ暗くなる（色を入れかえない）
    bctx.drawImage(cutC, 0, 0);
    body.style.filter = '';
    if (dusk > 0) {
      const mixc = (a: number, b: number) => Math.round(a + (b - a) * dusk);
      bctx.globalCompositeOperation = 'multiply';
      bctx.fillStyle = `rgb(${mixc(255, 120)},${mixc(255, 152)},${mixc(255, 176)})`;
      bctx.fillRect(0, 0, W, H);
      bctx.globalCompositeOperation = 'destination-in';
      bctx.drawImage(silC, 0, 0);
      bctx.globalCompositeOperation = 'source-over';
      body.style.filter = `drop-shadow(0 0 10px rgba(140,215,232,${(0.22 * dusk).toFixed(2)}))`;
    }
    body.style.width = (dw * body.width) / W + 'px';
    shadow.style.width = body.style.width;
    mesh.dirty = true;
    ghost.style.width = ghost.style.height = dw * 1.1 + 'px';
    hit.style.width = hit.style.height = dw * 0.8 + 'px';
  }

  // ---------- 眠るリズム ----------
  // リズムは rhythm.ts（背景の色と同じもの）。開発中のパネルから記録を差しかえられる
  addEventListener('ramu:nights', (e) => { setRhythm(makeRhythm((e as CustomEvent<number[][]>).detail)); wasAsleep = null; });
  dispatchEvent(new Event('ramu:ready'));            // 開発中のパネルに「聞く準備ができた」と知らせる
  const asleep = (day: number, hour: number) => isAsleep(day, hour);

  // ---------- 時間 ----------
  let offsetMs = 0;                                  // 早送りしたぶん（開発中のパネルだけが使う）
  let hour = new Date().getHours() + new Date().getMinutes() / 60;
  // 最初は時計と同じ決め方（?hour= → このタブで選んだ時間 → 今）
  {
    const q = new URLSearchParams(location.search).get('hour');
    let v: string | null = null; try { v = sessionStorage.getItem('ramu:travel'); } catch { /* */ }
    if (q !== null) hour = parseFloat(q); else if (v !== null) hour = parseFloat(v);
  }
  // 部屋の明かり（ヘッダーの水のつまみ）。自分で選んだ明かりのときだけ、ramu が反応する
  let light = { manual: false, lum: 1 };
  // いま寝ているか：ふだんは ramu のリズムどおり。明かりを変えられると、明るすぎれば起き、暗ければ昼寝する
  const sleepingNow = () => {
    const base = asleep(simDay(), hour);
    if (!light.manual) return { sleeping: base, why: '' };
    if (base && light.lum > 0.6) return { sleeping: false, why: 'glare' };
    if (!base && light.lum < 0.3) return { sleeping: true, why: 'nap' };
    return { sleeping: base, why: '' };
  };
  addEventListener('ramu:time', (e) => {
    const d = (e as CustomEvent<{ hour: number; lum: number }>).detail;
    hour = d.hour;
    light = { manual: !!(d as { manual?: boolean }).manual, lum: d.lum };
    // 部屋の明るさから、夜のぐあい 0〜1（0.05 きざみ。描き直しを減らす）
    const f = Math.min(1, Math.max(0, (0.82 - d.lum) / 0.62));
    dusk = Math.round(f * f * (3 - 2 * f) * 20) / 20;
  });
  const simDay = () => { const d = new Date(Date.now() + offsetMs); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5); };

  // ---------- 居場所 ----------
  // 居場所はページの中の位置（x は画面の幅、y は上から画面何枚ぶんか）。画面に描くときはスクロールのぶんを引く
  const toPx = (p: { x: number; y: number }) => ({ x: p.x * innerWidth, y: p.y * innerHeight - scrollY });
  const maxY = () => Math.max(0.86, document.documentElement.scrollHeight / innerHeight - 0.14);
  const START = { x: 0.5, y: 0.7 };                  // はじめて来た人は、最初の画面で出会う
  const SIGMA = { x: 0.3, y: 0.5 };                  // 1時間で散らばる広さ
  const saved = (() => { try { return JSON.parse(localStorage.getItem('ramu:where') || 'null'); } catch { return null; } })();
  const home = { x: Number.isFinite(saved?.x) ? saved.x : START.x, y: Number.isFinite(saved?.y) ? saved.y : START.y };
  const shown = { ...home };
  // 時間 sec 後の位置を、一度に計算する。はみ出したぶんは、はしで折り返す（鏡に映すように）
  const drift = (v: number, s: number, sec: number, lo: number, hi: number) => reflect(v + s * Math.sqrt(sec / 3600) * gauss(), lo, hi);
  const stepAll = (sec: number) => {
    home.x = drift(home.x, SIGMA.x, sec, 0.1, 0.9);
    home.y = drift(home.y, SIGMA.y, sec, 0.22, maxY());
  };
  const showGhost = () => {
    // さっきまでいたところに、うっすら跡を残して消す
    const p = toPx(shown), d = DW() * 1.1;
    ghost.style.transform = `translate(${p.x - d / 2}px, ${p.y - d / 2}px)`;
    ghost.style.transition = 'none'; ghost.style.opacity = '1';
    requestAnimationFrame(() => requestAnimationFrame(() => { ghost.style.transition = ''; ghost.style.opacity = '0'; }));
  };
  const jump = (sec: number) => { showGhost(); stepAll(sec); shown.x = home.x; shown.y = home.y; };
  const save = () => { try { localStorage.setItem('ramu:where', JSON.stringify({ x: home.x, y: home.y, t: Date.now() + offsetMs })); } catch { /* */ } };
  setInterval(save, 5000);
  addEventListener('pagehide', save);

  // ---------- もちもち（さわると伸びて、離すとぷるんと戻る） ----------
  // 絵を 8×6 のあみの目に分け、それぞれの点を「もとの位置へ戻るばね」と「となりの点とそろうばね」でつなぐ。
  // 揺れは少しずつ止まる（減衰振動）。引っぱっているあいだは、つかんだ場所の近くほど指についてくる（ガウス関数で重みづけ）
  const COLS = 8, ROWS = 6, NV = (COLS + 1) * (ROWS + 1);
  const p0 = new Float32Array(NV * 2), pos = new Float32Array(NV * 2), vel = new Float32Array(NV * 2), wgt = new Float32Array(NV);
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) { const i = (r * (COLS + 1) + c) * 2; p0[i] = (c / COLS) * W; p0[i + 1] = (r / ROWS) * H; }
  pos.set(p0);
  const mesh = {
    resting: true, dirty: true, held: false, moved: false, grab: { x: 0, y: 0 }, pull: { x: 0, y: 0 }, down: { x: 0, y: 0 },
    // 運ぶ：伸びきったまま踏んばりきれなくなると、根負けして体ごとついてくる
    carried: false, ptr: { x: 0, y: 0 }, off: { x: 0, y: 0 }, cv: { x: 0, y: 0 },
    tension: 0, strained: false,                     // 伸びきって踏んばっている時間
  };
  // 伸びは tanh でだんだん伸びにくくなる。伸びきった（STRAIN 以上）まま HOLD 秒たえたら、根負けしてついてくる
  const K = 170, DAMP = 9, COUPLE = 60, GRAB_R = W * 0.33, PULLMAX = W * 0.7, STRAIN = 0.95, HOLD = 0.8;
  const CARRY_K = 90, CARRY_DAMP = 13;               // ついてくるばね（少し遅れて、ぶらんと揺れる）
  function stepMesh(dt: number) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    const L = Math.hypot(mesh.pull.x, mesh.pull.y);
    const f = L > 0 ? (PULLMAX * Math.tanh(L / PULLMAX)) / L : 0;   // 引っぱるほど伸びにくくなる
    const D = mesh.held ? { x: mesh.pull.x * f, y: mesh.pull.y * f } : { x: 0, y: 0 };
    for (let s = 0; s < n; s++) {
      let moving = 0;
      for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
        const v = r * (COLS + 1) + c, i = v * 2;
        for (let k = 0; k < 2; k++) {
          const d = pos[i + k] - p0[i + k] - (k ? D.y : D.x) * wgt[v];
          // となりの点とのずれ（形をそろえる）
          let lap = 0, cnt = 0;
          const nb = (rr: number, cc: number) => { if (rr < 0 || cc < 0 || rr > ROWS || cc > COLS) return; const j = (rr * (COLS + 1) + cc) * 2 + k; lap += (pos[j] - p0[j]) - (pos[i + k] - p0[i + k]); cnt++; };
          nb(r - 1, c); nb(r + 1, c); nb(r, c - 1); nb(r, c + 1);
          const a = -K * d - DAMP * vel[i + k] + COUPLE * (cnt ? lap / cnt : 0);
          vel[i + k] += a * h; pos[i + k] += vel[i + k] * h;
          moving = Math.max(moving, Math.abs(pos[i + k] - p0[i + k]), Math.abs(vel[i + k]) * 0.05);
        }
      }
      mesh.resting = !mesh.held && moving < 0.15;
    }
    if (mesh.resting) { pos.set(p0); vel.fill(0); }
  }
  // 体と影の両方を、同じあみの目でゆがめる（影も一緒に伸びる）
  function drawBody() { warp(body, bodySrc); warp(shadow, shadowImg); }
  function warp(cv: HTMLCanvasElement, src: HTMLCanvasElement) {
    const g = cv.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    if (mesh.resting) { g.drawImage(src, PADX, PADY); return; }
    // 三角形ごとに、もとの絵をゆがめて写す（アフィン変換）
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
      tri(g, src, a, b, e); tri(g, src, a, e, d);
    }
  }
  function tri(g: CanvasRenderingContext2D, src: HTMLCanvasElement, a: number, b: number, c: number) {
    const sx0 = p0[a * 2], sy0 = p0[a * 2 + 1], sx1 = p0[b * 2], sy1 = p0[b * 2 + 1], sx2 = p0[c * 2], sy2 = p0[c * 2 + 1];
    const dx0 = pos[a * 2] + PADX, dy0 = pos[a * 2 + 1] + PADY, dx1 = pos[b * 2] + PADX, dy1 = pos[b * 2 + 1] + PADY, dx2 = pos[c * 2] + PADX, dy2 = pos[c * 2 + 1] + PADY;
    const den = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
    if (!den) return;
    const m11 = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / den;
    const m12 = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / den;
    const m21 = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / den;
    const m22 = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / den;
    const tx = dx0 - m11 * sx0 - m21 * sy0, ty = dy0 - m12 * sx0 - m22 * sy0;
    // つなぎ目のすきまが見えないように、三角形を少しだけ大きく切りぬく
    const cx = (dx0 + dx1 + dx2) / 3, cy = (dy0 + dy1 + dy2) / 3, grow = (x: number, y: number) => { const l = Math.hypot(x - cx, y - cy) || 1; return [x + ((x - cx) / l) * 0.8, y + ((y - cy) / l) * 0.8]; };
    const [ax, ay] = grow(dx0, dy0), [bx, by] = grow(dx1, dy1), [qx, qy] = grow(dx2, dy2);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(qx, qy); g.closePath(); g.clip();
    g.setTransform(m11, m12, m21, m22, tx, ty);
    g.drawImage(src, 0, 0);
    g.restore();
  }
  // 画面の点 → 絵の中の点（いまの位置・傾き・大きさをもどす）
  const pose = { x: 0, y: 0, rot: 0, sx: 1, sy: 1, dw: DW() };
  function toImage(cx: number, cy: number) {
    const s = pose.dw / W, a = (-pose.rot * Math.PI) / 180;
    const dx = cx - pose.x, dy = cy - pose.y;
    const rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
    return { x: rx / (s * pose.sx) + W / 2, y: ry / (s * pose.sy) + H / 2 };
  }

  // ---------- しゃべる・つつく ----------
  let sayTimer = 0, pokeUntil = 0;
  function speak(text: string, ms = 2600) {
    surface(ms + 1500);
    say.textContent = text; say.classList.add('on');
    clearTimeout(sayTimer); sayTimer = window.setTimeout(() => say.classList.remove('on'), ms);
  }
  // さわる：押したまま動かすと伸びる。離すとぷるんと戻る。動かさずに離すと「つつく」（もちっとへこむ）
  hit.style.touchAction = 'none';
  hit.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (burst) return;                               // 爆発中はつかめない
    hit.setPointerCapture(e.pointerId);
    const g = toImage(e.clientX, e.clientY);
    mesh.grab = { x: clamp(g.x, 0, W), y: clamp(g.y, 0, H) };
    for (let v = 0; v < NV; v++) wgt[v] = Math.exp(-((p0[v * 2] - mesh.grab.x) ** 2 + (p0[v * 2 + 1] - mesh.grab.y) ** 2) / (2 * GRAB_R * GRAB_R));
    mesh.held = true; mesh.moved = false; mesh.resting = false; mesh.pull = { x: 0, y: 0 }; mesh.tension = 0; mesh.strained = false;
    mesh.down = { x: e.clientX, y: e.clientY };
    surface(4000);
  });
  hit.addEventListener('pointermove', (e) => {
    if (!mesh.held) return;
    if (!mesh.moved && Math.hypot(e.clientX - mesh.down.x, e.clientY - mesh.down.y) > 6) {
      mesh.moved = true;
      speak(pick(LINES.stretch), 1600);
    }
    if (!mesh.moved) return;
    mesh.ptr = { x: e.clientX, y: e.clientY };
    const q = toImage(e.clientX, e.clientY);
    mesh.pull = { x: q.x - mesh.grab.x, y: q.y - mesh.grab.y };
    surface(2500);
  });
  const letGo = () => {
    if (!mesh.held) return;
    mesh.held = false; mesh.pull = { x: 0, y: 0 };
    // 運んでいたら、離したところに住みつく
    if (mesh.carried) {
      mesh.carried = false; home.x = shown.x; home.y = shown.y; nextWhim = 15 + Math.random() * 30; save();
      // 目を回したまま下ろされた：しばらくふらふらして、ひとこと
      if (dizzy) { dizzyUntil = performance.now() + DIZZY_MS; setTimeout(() => { dizzy = false; speak(pick(LINES.afterDizzy), 2400); }, DIZZY_MS); }
    }
    if (!mesh.moved) {
      // つつく：さわったところの近くが、まんなかへ向かってへこむ → ぷるん
      for (let v = 0; v < NV; v++) { vel[v * 2] += (W / 2 - p0[v * 2]) * 5 * wgt[v]; vel[v * 2 + 1] += (H / 2 - p0[v * 2 + 1]) * 5 * wgt[v]; }
      const now = performance.now();
      const { sleeping } = sleepingNow();
      surface(3500);
      if (now < sulkUntil) { speak(LINES.sulk, 1200); return; }          // すねている
      pokeUntil = now + 700;
      if (sleeping) { speak(pick(LINES.pokeAsleep), 1800); return; }   // 寝ているときは数えない
      heat += 1;
      if (heat >= 10) { startBurst(now); return; }
      speak(pick(heat >= 7 ? LINES.angry : heat >= 4 ? LINES.annoyed : LINES.poke), 1800);
    }
  };
  hit.addEventListener('pointerup', letGo);
  hit.addEventListener('pointercancel', letGo);
  hit.addEventListener('lostpointercapture', letGo);
  // マウスが近くに来たら、気づいて浮かんでくる（寝ているときは気づかない）
  const at = { x: -1e4, y: -1e4, r: 0 };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !wasAsleep && Math.hypot(e.clientX - at.x, e.clientY - at.y) < at.r) surface(2500); }, { passive: true });

  // ---------- 早送り（開発中のパネルから） ----------
  addEventListener('ramu:ff', (e) => {
    const h = (e as CustomEvent<number | null>).detail;
    if (h === null) { offsetMs = 0; dispatchEvent(new CustomEvent('ramu:travel', { detail: null })); return; }
    jump(h * 3600);
    offsetMs += h * 3600e3;
    const d = new Date(Date.now() + offsetMs);
    const to = d.getHours() + d.getMinutes() / 60;
    dispatchEvent(new CustomEvent('ramu:travel', { detail: to }));
    save();
    const line = h >= 168 ? LINES.longAway : h >= 24 ? LINES.dayAway : '';
    if (line && !asleep(simDay(), to)) setTimeout(() => speak(line), 900);
  });

  // ---------- 来たとき ----------
  // 前に来たときから経った時間のぶん、まとめて漂わせて、気づいたらひとこと（寝ていたら気づかない）
  if (saved?.t) {
    const away = (Date.now() - saved.t) / 1000;
    if (away > 60) jump(away);
    let greet = away >= 7 * 86400 ? LINES.longAway : away >= 20 * 3600 ? LINES.dayAway : away >= 120 && away < 3 * 3600 ? LINES.again : '';
    // 前に爆発させられたことを覚えている（3日以内なら、ひとことだけ。言ったら忘れる）
    try {
      const g = Number(localStorage.getItem('ramu:grudge'));
      if (g && Date.now() - g > 120000 && Date.now() - g < 3 * 86400e3) { greet = LINES.grudge; localStorage.removeItem('ramu:grudge'); }
      else if (g && Date.now() - g >= 3 * 86400e3) localStorage.removeItem('ramu:grudge');
    } catch { /* */ }
    if (greet) setTimeout(() => { if (!asleep(simDay(), hour)) speak(greet); }, 1500);
  }

  // ---------- 毎フレーム ----------
  let vis = -1;                                      // 最初の1回は、いまの状態のまま始める
  let lift = 0, shadowLifted = false;                // 持ち上げられているぐあい（0〜1）
  // ゆらされぐあい：運ばれているときの加速度の大きさを、少しずつ忘れながら足し合わせる（最近のゆれほど強く残る）
  let shake = 0, shakeTalk = 0, dizzy = false, dizzyUntil = 0;
  const SHAKE_TAU = 0.6, SHAKE_SAY = 6000, SHAKE_DIZZY = 11000, DIZZY_MS = 3500;
  // つつかれぐあい：1回で 1 ふえて、少しずつ忘れる（4秒で約 1/e）。ゆっくりつつくぶんには爆発しない
  let heat = 0, sulkUntil = 0;
  let burst: { phase: 'inflate' | 'fly'; t0: number; vx: number; vy: number; ox: number; oy: number; spin: number } | null = null;
  const HEAT_TAU = 4, INFLATE_MS = 900, FLY_MS = 2300, SULK_MS = 12000;
  function startBurst(now: number) {
    burst = { phase: 'inflate', t0: now, vx: 0, vy: 0, ox: 0, oy: 0, spin: 0 };
    heat = 0;
    speak(LINES.burst, INFLATE_MS + 300);
    surface(INFLATE_MS + FLY_MS + 4000);
    try { localStorage.setItem('ramu:grudge', String(Date.now())); } catch { /* */ }
  }
  let last = performance.now(), acc = 0, nextWhim = 8 + Math.random() * 20;
  let wasAsleep: boolean | null = null;

  function frame(now: number) {
    // 最初の位置が決まるまでは見せない（左上にいきなり出ないように）
    if (layer.style.visibility !== 'visible') { layer.style.visibility = 'visible'; hit.style.visibility = 'visible'; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const t = now / 1000;
    const { sleeping, why } = sleepingNow();
    if (sleeping !== wasAsleep) {
      if (wasAsleep === true && !sleeping) setTimeout(() => speak(why === 'glare' ? LINES.glare : rhythm().late ? LINES.wakingLate : LINES.waking), why === 'glare' ? 400 : 1200);
      if (wasAsleep === false && sleeping && why === 'nap') speak(LINES.nap);
      wasAsleep = sleeping;
      zz.style.opacity = sleeping ? '0.7' : '0';
      dispatchEvent(new CustomEvent('ramu:state', { detail: { sleeping, rhythm: rhythm() } }));
    }

    // 1秒ごとに、ゆっくり漂う。起きているときは、ときどき気まぐれに別の場所へ
    acc += dt;
    while (acc >= 1) { acc -= 1; stepAll(1); }
    if (!sleeping) {
      nextWhim -= dt;
      if (nextWhim <= 0) { nextWhim = 12 + Math.random() * 30; home.x = 0.15 + Math.random() * 0.7; home.y = clamp(home.y + (Math.random() - 0.5) * 0.8, 0.28, maxY()); }
    }
    const k = 1 - Math.exp(-dt / (sleeping ? 5 : 2.6));
    if (!mesh.carried) shake *= Math.exp(-dt / SHAKE_TAU);
    heat *= Math.exp(-dt / HEAT_TAU);
    if (!mesh.held && !burst) { shown.x += (home.x - shown.x) * k; shown.y += (home.y - shown.y) * k; }
    else if (mesh.carried) {
      // 指のほうへ、ばねで引かれてついてくる（ページの中の px で計算）
      const X = shown.x * innerWidth, Y = shown.y * innerHeight;
      const TX = mesh.ptr.x - mesh.off.x, TY = mesh.ptr.y - mesh.off.y + scrollY;
      const ax = CARRY_K * (TX - X) - CARRY_DAMP * mesh.cv.x, ay = CARRY_K * (TY - Y) - CARRY_DAMP * mesh.cv.y;
      mesh.cv.x += ax * dt; mesh.cv.y += ay * dt;
      shake = shake * Math.exp(-dt / SHAKE_TAU) + Math.hypot(ax, ay) * dt;
      if (shake > SHAKE_SAY && now > shakeTalk && !dizzy) { speak(pick(LINES.shaken), 1600); shakeTalk = now + 2200; }
      if (shake > SHAKE_DIZZY && !dizzy) { dizzy = true; speak(LINES.dizzy, 2200); shakeTalk = now + 3000; }
      shown.x = clamp((X + mesh.cv.x * dt) / innerWidth, 0.02, 0.98); shown.y = (Y + mesh.cv.y * dt) / innerHeight;
      // 体は動きに少し遅れてぶらんとする（慣性）：つかんだところから遠いほど、うしろに残る
      const s = pose.dw / W;
      for (let v = 0; v < NV; v++) { const lag = (1 - wgt[v]) * 0.35 * dt / s; vel[v * 2] -= ax * lag; vel[v * 2 + 1] -= ay * lag; }
      // 指とつかんだ場所のずれは、伸びとして見せる
      const q = toImage(mesh.ptr.x, mesh.ptr.y);
      mesh.pull = { x: q.x - mesh.grab.x, y: q.y - mesh.grab.y };
    } else if (mesh.moved) {
      // 伸びきっているあいだは踏んばる（ぷるぷる震える）。たえきれなくなったら根負け
      const strain = Math.tanh(Math.hypot(mesh.pull.x, mesh.pull.y) / PULLMAX);
      if (strain > STRAIN) {
        if (!mesh.strained) { mesh.strained = true; speak(pick(LINES.strain), 1400); }
        mesh.tension += dt;
        for (let v = 0; v < NV * 2; v++) vel[v] += (Math.random() - 0.5) * 240 * dt * 60;   // ぷるぷる
        if (mesh.tension > HOLD) {
          mesh.carried = true; mesh.cv = { x: 0, y: 0 };
          const s = pose.dw / W, a = (pose.rot * Math.PI) / 180;
          const gx = (mesh.grab.x - W / 2) * s, gy = (mesh.grab.y - H / 2) * s;
          mesh.off = { x: gx * Math.cos(a) - gy * Math.sin(a), y: gx * Math.sin(a) + gy * Math.cos(a) };
          speak(pick(LINES.giveUp), 1800);
        }
      } else {
        mesh.tension = Math.max(0, mesh.tension - dt * 2); mesh.strained = false;
      }
    }

    // 姿勢：寝ているときは傾いて、ゆっくり息をする。起きているときは、まっすぐ小さくはずむ
    const m = reduce || mesh.held ? 0 : 1;            // つかんでいるあいだは、ゆらゆらしない
    const p = toPx(shown);
    let x = p.x, y = p.y, rot: number, sx: number, sy: number;
    if (sleeping) {
      x += m * 7 * Math.sin(t * 0.37); y += m * 5 * Math.sin(t * 0.29 + 1);
      rot = -9 + m * 3 * Math.sin(t * 0.23);
      const br = Math.sin((t * 2 * Math.PI) / 4.6);
      sx = 1 - m * 0.012 * br; sy = 1 + m * 0.03 * br;
    } else {
      x += m * 3 * Math.sin(t * 0.8); y += -m * 6 * Math.abs(Math.sin(t * 1.5));
      rot = m * 2.5 * Math.sin(t * 0.7);
      const br = Math.sin((t * 2 * Math.PI) / 2.8);
      sx = 1 - m * 0.008 * br; sy = 1 + m * 0.016 * br;
    }
    if (now < pokeUntil) { const q = (pokeUntil - now) / 700; y -= m * 14 * Math.sin(q * Math.PI); }
    // 目が回っている：ぐるぐる・ふらふら（運ばれているあいだも、下ろされたあとも。だんだんおさまる）
    if (!reduce && (dizzy || now < dizzyUntil)) {
      const amp = mesh.carried ? 1 : Math.max(0, (dizzyUntil - now) / DIZZY_MS);
      rot += 16 * amp * Math.sin(t * 5.5); x += 8 * amp * Math.sin(t * 2.7); y += 4 * amp * Math.sin(t * 4.1);
    }
    // 爆発：ぷくーっとふくらむ → 空気がぬけた風船みたいに、向きを変えながら飛びまわる → 落ちたところに住む
    let S = 1;
    if (burst) {
      const e = now - burst.t0, mg = DW() * 0.6;
      if (burst.phase === 'inflate') {
        const q = Math.min(1, e / INFLATE_MS);
        S = 1 + 0.6 * q * q;
        x += (Math.random() - 0.5) * 5 * q; y += (Math.random() - 0.5) * 5 * q;   // ぷるぷる
        if (q >= 1) {
          const a = Math.random() * Math.PI * 2;
          burst = { phase: 'fly', t0: now, vx: Math.cos(a), vy: Math.sin(a), ox: 0, oy: 0, spin: 0 };
          speak(LINES.deflate, 1800);
        }
      } else {
        const q = Math.min(1, e / FLY_MS);
        const turn = (Math.random() - 0.5) * 30 * dt, c = Math.cos(turn), sn = Math.sin(turn);
        const vx = burst.vx * c - burst.vy * sn, vy = burst.vx * sn + burst.vy * c;
        const speed = (reduce ? 300 : 950) * (1 - q) + 40;              // 空気がぬけるほど、ゆっくり
        burst.vx = vx; burst.vy = vy;
        burst.ox += vx * speed * dt; burst.oy += vy * speed * dt;
        // 画面のはしで跳ね返る（ヘッダーの下まで）
        const px = x + burst.ox, py = y + burst.oy;
        if (px < mg || px > innerWidth - mg) { burst.vx *= -1; burst.ox = clamp(px, mg, innerWidth - mg) - x; }
        if (py < 100 + mg * 0.5 || py > innerHeight - mg) { burst.vy *= -1; burst.oy = clamp(py, 100 + mg * 0.5, innerHeight - mg) - y; }
        burst.spin += (reduce ? 0 : 900) * (1 - q) * dt;
        x += burst.ox; y += burst.oy; rot += burst.spin;
        S = 1.6 - 0.6 * q;
        if (q >= 1) {
          // 落ちたところに住みつく。しばらくすねる
          home.x = shown.x = clamp(x / innerWidth, 0.1, 0.9);
          home.y = shown.y = clamp((y + scrollY) / innerHeight, 0.22, maxY());
          burst = null; save(); sulkUntil = now + SULK_MS; nextWhim = 20;
          setTimeout(() => speak(pick(LINES.tired), 2400), 400);
        }
      }
    }
    sx *= S; sy *= S;

    render();
    if (!mesh.resting || mesh.dirty) { if (!reduce || mesh.held) stepMesh(dt); else { mesh.resting = true; pos.set(p0); } drawBody(); mesh.dirty = false; }
    const dw = DW();
    const cw = (dw * body.width) / W, ch = (dw * body.height) / W;
    // 姿：浮かんでいるあいだは全部（寝ていれば半分）。ふだんは影だけ（夜は影が見えにくいので、起きていれば体をうっすら）
    const want = now < surfaceUntil ? (sleeping ? 0.6 : 1) : sleeping ? 0 : 0.3 * dusk;
    vis = vis < 0 ? want : vis + (want - vis) * (1 - Math.exp(-dt / 1.4));
    body.style.opacity = String(vis);
    body.style.transform = `translate(${x - cw / 2}px, ${y - ch / 2}px) rotate(${rot}deg) scale(${sx}, ${sy})`;
    Object.assign(pose, { x, y, rot, sx, sy, dw });
    // 影：水面に浮いているときは底に落ちる（光は左上から）。沈むと真下に重なる
    // 運ばれているあいだは水面から持ち上がる：影は遠く、大きく、ぼんやり、うすく
    lift += ((mesh.carried || burst?.phase === 'fly' ? 1 : 0) - lift) * (1 - Math.exp(-dt / 0.35));
    const off = { x: dw * 0.14 * vis * (1 + 0.8 * lift), y: dw * 0.42 * vis * (1 + 0.8 * lift) };
    const grow = 1.04 + 0.12 * lift;
    shadow.style.transform = `translate(${x - cw / 2 + off.x}px, ${y - ch / 2 + off.y}px) rotate(${rot}deg) scale(${sx * grow}, ${sy * grow})`;
    if (lift > 0.01 || shadowLifted) { shadow.style.filter = `blur(${(3.5 + 4 * lift).toFixed(1)}px)`; shadow.style.opacity = ((0.2 + 0.6 * dusk) * (1 - 0.45 * lift)).toFixed(2); shadowLifted = lift > 0.01; }
    hit.style.transform = `translate(${x - dw * 0.4}px, ${y - dw * 0.4}px)`;
    at.x = x; at.y = y; at.r = dw * 0.9;
    zz.style.transform = `translate(${x + dw * 0.42}px, ${y - dw * 0.42 - (m * (t * 6 % 14))}px)`;
    say.style.transform = `translate(${x - say.offsetWidth / 2}px, ${y - dw * 0.62 - 28}px)`;
    requestAnimationFrame(frame);
  }
  render();
  requestAnimationFrame(frame);
}

// ---------- 画面の部品（ramu の層・つつく場所・吹き出し） ----------
function mount() {
  const style = document.createElement('style');
  style.id = 'ramu-style';
  style.textContent = CSS;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend', `
<div id="ramu-layer" aria-hidden="true">
  <canvas id="ramu-shadow"></canvas>
  <canvas id="ramu-body"></canvas>
  <div id="ramu-ghost"></div>
  <div id="ramu-z" class="mono">z</div>
</div>
<button id="ramu-hit" type="button" tabindex="-1" aria-hidden="true"></button>
<p id="ramu-say" aria-hidden="true"></p>`);
}

const CSS = `
#ramu-layer { position: fixed; inset: 0; z-index: 0; pointer-events: none; visibility: hidden; }
#ramu-layer canvas, #ramu-ghost { position: absolute; left: 0; top: 0; transform-origin: 50% 50%; will-change: transform; }
#ramu-shadow { filter: blur(3.5px); mix-blend-mode: multiply; opacity: 0.2; }
#ramu-body { transition: filter 0.6s; }
#ramu-ghost { border-radius: 50%; background: radial-gradient(closest-side, rgba(90, 130, 170, 0.16), transparent); opacity: 0; transition: opacity 3.5s ease; }
[data-theme='dark'] #ramu-ghost { background: radial-gradient(closest-side, rgba(140, 220, 235, 0.16), transparent); }
#ramu-z { position: absolute; left: 0; top: 0; font-size: 13px; color: var(--sub); opacity: 0; transition: opacity 1.2s; }
#ramu-hit { position: fixed; left: 0; top: 0; z-index: 3; visibility: hidden; border: 0; padding: 0; background: transparent; border-radius: 50%; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#ramu-say {
  position: fixed; left: 0; top: 0; z-index: 4; margin: 0; padding: 6px 12px; border-radius: 14px;
  background: var(--glass); border: 1px solid var(--glass-line); backdrop-filter: blur(10px); color: var(--ink);
  font-size: 13px; white-space: nowrap; opacity: 0; transition: opacity 0.4s; pointer-events: none;
}
#ramu-say.on { opacity: 1; }
/* ramu は自分の家（/ramu/、data-ramu-home）にだけいる。ほかのページは静か */
body:not(:has([data-ramu-home])) #ramu-layer, body:not(:has([data-ramu-home])) #ramu-hit, body:not(:has([data-ramu-home])) #ramu-say { display: none !important; }
`;

// ---------- 道具 ----------
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function loadImg(src: string) { const i = new Image(); i.src = src; return i.decode().then(() => i); }
function reflect(v: number, lo: number, hi: number) { const L = hi - lo; const u = ((((v - lo) % (2 * L)) + 2 * L) % (2 * L)); return lo + (u > L ? 2 * L - u : u); }
function clamp(v: number, a: number, b: number) { return Math.min(b, Math.max(a, v)); }
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
// 0/1 の地図を、半径 r の正方形ぶん太らせる（横→縦の2回）
function dilate(m: Uint8Array, W: number, H: number, r: number) {
  const a = new Uint8Array(m.length), b = new Uint8Array(m.length);
  for (let y = 0; y < H; y++) { let run = -1e9; for (let x = 0; x < W; x++) { if (m[y * W + x]) run = x; if (x - run <= r) a[y * W + x] = 1; } run = 1e9; for (let x = W - 1; x >= 0; x--) { if (m[y * W + x]) run = x; if (run - x <= r) a[y * W + x] = 1; } }
  for (let x = 0; x < W; x++) { let run = -1e9; for (let y = 0; y < H; y++) { if (a[y * W + x]) run = y; if (y - run <= r) b[y * W + x] = 1; } run = 1e9; for (let y = H - 1; y >= 0; y--) { if (a[y * W + x]) run = y; if (run - y <= r) b[y * W + x] = 1; } }
  return b;
}

// いちばん最後に始める（上の CSS などがそろってから）
const w0 = window as unknown as { __ramu?: boolean };
if (!w0.__ramu) { w0.__ramu = true; start(); }
