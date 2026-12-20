// 背景の大きな文字：スクロールより少し遅れて動く（奥にあるように見える）
// 中身と別の速さで動くので、重なっている場所がずれていく
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let raf = 0;
function update() {
  raf = 0;
  document.querySelectorAll<HTMLElement>('.sec > .giant').forEach((g) => {
    const r = (g.parentElement as HTMLElement).getBoundingClientRect();
    if (r.bottom < -200 || r.top > innerHeight + 200) return;
    // セクションの真ん中が画面の真ん中にあるとき 0。上へ行くほど、文字は下へ取り残される
    let off = (r.top + r.height / 2 - innerHeight / 2) * -0.22;
    // まだ画面に入っていないセクションの文字は、上へ持ち上げない（最初の画面に、次の文字が見えないように）
    off = Math.max(off, -Math.max(0, innerHeight - r.top) * 0.22);
    g.style.transform = `translate3d(0, ${off.toFixed(1)}px, 0)`;
  });
}
const kick = () => { if (!raf) raf = requestAnimationFrame(update); };
if (!reduce) {
  addEventListener('scroll', kick, { passive: true });
  addEventListener('resize', kick);
  document.addEventListener('astro:page-load', kick);
  kick();
}
