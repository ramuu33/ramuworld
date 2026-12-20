// ガラスの光
// スクロール：カードが画面の下から上へ動くのに合わせて、縁の光がすべるように回り、表面の光だまりが斜めに横切る
// カーソル：近いときは、縁の光と表面の光がカーソルの方を向く
// （ページを移っても、この1つの見張り役で全部のガラスに効く）
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;
let raf = 0, px = -1e4, py = -1e4;

function update() {
  raf = 0;
  document.querySelectorAll<HTMLElement>('[data-glass]').forEach((g) => {
    const r = g.getBoundingClientRect();
    if (r.bottom < -100 || r.top > innerHeight + 100) return;
    // スクロールの進み具合：カードが画面の下にあるとき 0、上にあるとき 1
    const prog = Math.max(0, Math.min(1, (innerHeight - r.top) / (innerHeight + r.height)));
    let ang = 60 + prog * 260;
    let mx = -15 + prog * 130, my = -25 + prog * 150;
    let hot = 0;
    if (finePointer) {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = px - cx, dy = py - cy;
      const dist = Math.hypot(dx / (r.width * 0.6), dy / (r.height * 0.6));
      hot = Math.max(0, Math.min(1, 1.2 - dist * 0.6));
      if (hot > 0) {
        // カーソルが近いほど、カーソルの方へ寄せる
        const pAng = (Math.atan2(dy, dx) * 180) / Math.PI + 90 - 40;
        const d = ((((pAng - ang) % 360) + 540) % 360) - 180;
        ang += d * hot;
        mx += (((px - r.left) / r.width) * 100 - mx) * hot;
        my += (((py - r.top) / r.height) * 100 - my) * hot;
      }
    }
    g.style.setProperty('--ang', `${ang.toFixed(1)}deg`);
    g.style.setProperty('--mx', `${mx.toFixed(1)}%`);
    g.style.setProperty('--my', `${my.toFixed(1)}%`);
    g.style.setProperty('--hot', hot.toFixed(3));
  });
}
const kick = () => { if (!raf) raf = requestAnimationFrame(update); };
if (!reduce) {
  addEventListener('scroll', kick, { passive: true });
  addEventListener('resize', kick);
  if (finePointer) addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; kick(); }, { passive: true });
  document.addEventListener('astro:page-load', kick);
  kick();
}
