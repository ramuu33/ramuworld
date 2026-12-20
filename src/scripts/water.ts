// 背景の水紋と、海の生き物・植物の影（夜は光）
// 軽くする工夫（prototypes/perf-bench.html で測って決めた）
//  - 細かさを下げて描いて、画面いっぱいに引きのばす（PC 50%、スマホ 38%）
//  - 波が消えたら（スクロールして下へ行くと）、重い水紋の計算はしない
//  - 1秒に30回だけ描く
//  - 遅い端末では、さらに細かさを下げる
//  - 「動きを減らす」設定の人には、止まった絵を1枚だけ描く
//  - WebGL が使えないときは、CSS のグラデーションのまま
import { FRAG, VERT } from './water-shader';

type RGB = [number, number, number];
type Time = { top: RGB; bot: RGB; light: RGB; amount: number; cap: number; lum: number; sun: number };

const canvas = document.getElementById('water') as HTMLCanvasElement | null;
const gl = canvas?.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'default' }) ?? null;

if (canvas && gl) start(canvas, gl);

function start(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  let scale = small ? 0.38 : 0.5;

  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const prog = gl.createProgram()!;
  try {
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
  } catch (e) {
    console.warn('水紋を表示できませんでした', e);
    return;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const u = {
    res: U('res'), t: U('t'), wallBot: U('wallBot'), wallTop: U('wallTop'), lightCol: U('lightCol'),
    amount: U('amount'), cap: U('cap'), fade: U('fade'), dip: U('dip'), rest: U('rest'),
    fishA: U('fishA'), night: U('night'), skipWaves: U('skipWaves'), glow: U('glow'), prism: U('prism'), rays: U('rays'), detail: U('detail'), water: U('water'), focus: U('focus'), deep: U('deep'), glint: U('glint'), sea: U('sea'), dayNew: U('dayNew'), sun: U('sun'), spot: U('spot'), spotLight: U('spotLight'),
  };
  gl.uniform1f(u.dip, 0.2); gl.uniform1f(u.rest, 0.0); gl.uniform1f(u.fishA, 0.0);   // 生き物の影はなし（住人は ramu だけ）

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * dpr * scale);
    canvas.height = Math.round(innerHeight * dpr * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.res, canvas.width, canvas.height);
    dirty = true;
  };

  // 時計から色をもらう。少しずつ近づけて、なめらかに切りかえる
  let target: Time | null = null;
  let cur: Time | null = null;
  addEventListener('ramu:time', (e) => { target = (e as CustomEvent<Time>).detail; if (!cur) cur = structuredClone(target); dirty = true; });

  // 波が消えていく具合（0＝波あり、1＝消えた）
  // トップページ：LAB の見出し（data-fade-anchor）が画面の上 3 割に来るころ、波は完全に消える
  // ほかのページ：少しスクロールすると消える
  let anchor = document.querySelector<HTMLElement>('[data-fade-anchor]');
  document.addEventListener('astro:page-load', () => { anchor = document.querySelector<HTMLElement>('[data-fade-anchor]'); dirty = true; });
  // 背景は、どのページも「静かな部屋の色」。トップページ（data-spot がある）だけ、まんなかに一か所、水面ではね返った光が差しこむ。
  // 文字を読むページの後ろでは、何も動かさない（動く背景は読む速さを落とすため）。ページを移るとき、光はゆっくり現れて、ゆっくり消える
  // 前の画面いっぱいの水紋は ?bg=classic で見られる
  const classic = new URLSearchParams(location.search).get('bg') === 'classic';
  const spot = classic ? 0 : 1;
  let spotLight = document.querySelector('[data-spot]') ? 1 : 0;
  const fadeNow = () => {
    if (anchor) {
      const top = anchor.getBoundingClientRect().top;
      return Math.min(1, Math.max(0, 1 - (top - innerHeight * 0.3) / (innerHeight * 0.7)));
    }
    return Math.min(1, Math.max(0, scrollY / (innerHeight * 0.6)));
  };

  let dirty = true, lastDraw = -1e9, drawn = 0, slowSum = 0, slowFactor = 1;
  const t0 = performance.now();
  const WATER_SPEED = 0.45;   // 水紋の動きの速さ（1 がもとの速さ）
  const NIGHT_GLOW = +(new URLSearchParams(location.search).get('glow') ?? 3.5);   // 夜の輝きの強さ（?glow= で試せる）
  gl.uniform1f(u.glow, NIGHT_GLOW);
  gl.uniform1f(u.dayNew, +(new URLSearchParams(location.search).get('day') ?? 1));   // 昼も夜と同じ光の網（?day=0 で前の昼）
  gl.uniform1f(u.sea, +(new URLSearchParams(location.search).get('sea') ?? 1));   // 夜を海の色にする
  gl.uniform1f(u.glint, +(new URLSearchParams(location.search).get('glint') ?? 1));   // 水面のきらめき
  gl.uniform1f(u.focus, +(new URLSearchParams(location.search).get('focus') ?? 1));   // ピントの差
  gl.uniform1f(u.deep, +(new URLSearchParams(location.search).get('deep') ?? 1));     // 夜、下ほど暗く
  gl.uniform1f(u.water, +(new URLSearchParams(location.search).get('water') ?? 1));   // 水の表現の強さ（?water= で試せる）
  gl.uniform1f(u.detail, +(new URLSearchParams(location.search).get('detail') ?? 1.6));   // 網の目の細かさ（?detail= で試せる）
  gl.uniform1f(u.rays, +(new URLSearchParams(location.search).get('rays') ?? 1));   // 光の柱の強さ（?rays= で試せる）
  gl.uniform1f(u.prism, +(new URLSearchParams(location.search).get('prism') ?? 2));   // プリズムの強さ（?prism= で試せる）
  addEventListener('resize', resize);
  addEventListener('scroll', () => { dirty = true; }, { passive: true });
  resize();

  const step = (now: number) => {
    requestAnimationFrame(step);
    if (!cur || !target) return;
    if (reduce && !dirty) return;                       // 止まった絵：変わったときだけ描き直す
    if (!reduce && now - lastDraw < 32) return;          // 1秒に30回
    const k = reduce ? 1 : 0.08;
    const T = target as Time, C = cur as Time;
    (['top', 'bot', 'light'] as const).forEach((key) => { C[key] = C[key].map((v, i) => v + (T[key][i] - v) * k) as RGB; });
    C.amount += (T.amount - C.amount) * k; C.cap += (T.cap - C.cap) * k; C.lum += (T.lum - C.lum) * k; C.sun += ((T.sun ?? 0) - (C.sun ?? 0)) * k;
    const f = fadeNow();
    gl.uniform1f(u.t, reduce ? 3.0 : ((now - t0) / 1000) * WATER_SPEED);
    gl.uniform3fv(u.wallTop, C.top); gl.uniform3fv(u.wallBot, C.bot); gl.uniform3fv(u.lightCol, C.light);
    gl.uniform1f(u.amount, C.amount); gl.uniform1f(u.cap, C.cap); gl.uniform1f(u.sun, C.sun ?? 0);
    gl.uniform1f(u.fade, f);
    const lightGoal = document.querySelector('[data-spot]') ? 1 : 0;
    spotLight += (lightGoal - spotLight) * (reduce ? 1 : 0.06);
    if (Math.abs(lightGoal - spotLight) < 0.002) spotLight = lightGoal;
    gl.uniform1f(u.spot, spot); gl.uniform1f(u.spotLight, spotLight);
    gl.uniform1f(u.skipWaves, f > 0.999 || spot > 0.999 ? 1.0 : 0.0);   // 一か所の光だけのときは、画面いっぱいの水紋は計算しない
    const night = Math.min(1, Math.max(0, (0.6 - C.lum) / 0.3));
    gl.uniform1f(u.night, night);
    // 夜は細い線がつぶれないように、少し細かく描く
    const want = (small ? 0.38 : 0.5) * (night > 0.5 ? 1.3 : 1) * slowFactor;
    if (Math.abs(want - scale) > 0.01) { scale = want; resize(); }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (drawn === 0) canvas.classList.add('on');        // 1枚目が描けたら、ふわっと見せる
    // はじめの60回で遅ければ、さらに細かさを下げる
    if (drawn > 0 && drawn <= 60) {
      slowSum += now - lastDraw;
      if (drawn === 60 && slowSum / 60 > 45 && scale > 0.3) { slowFactor = 0.7; }
    }
    drawn++; lastDraw = now; dirty = false;
  };
  requestAnimationFrame(step);
}
