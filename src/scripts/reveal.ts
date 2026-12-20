// 画面に入ってきたら、ふわっと下からすべりこんで出る
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let io: IntersectionObserver | null = null;
function setup() {
  io?.disconnect();
  const els = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (reduce || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io?.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -18% 0px', threshold: 0.05 });
  els.forEach((e) => { if (!e.classList.contains('in')) io!.observe(e); });
}
// ページを移ったあとは、最初から見えている中身を「むわっ」と大きく浮かせない（小さく、すぐ出す）。
// スクロールして出てくるものは、今までどおりゆっくり
document.addEventListener('astro:after-swap', () => {
  const h = document.documentElement; h.dataset.swap = '';
  setTimeout(() => delete h.dataset.swap, 900);
});
document.addEventListener('astro:page-load', setup);
setup();
