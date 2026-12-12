(() => {
  const stage = document.querySelector('.dial-stage');
  if (!stage) return;
  const rings = document.createElement('dial-paper-waves');
  rings.setAttribute('aria-hidden', 'true');
  stage.prepend(rings);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  function paint() {
    frame = 0;
    const box = stage.getBoundingClientRect();
    const anchor = Math.max(0, box.top + scrollY);
    const start = Math.max(0, anchor - innerHeight * 0.62);
    const end = Math.max(start + 1, anchor + box.height * 0.84);
    const progress = Math.max(0, Math.min(1, (scrollY - start) / (end - start)));
    rings.style.setProperty(
      '--paper-scale',
      reduce.matches ? '1' : (1 + 0.43 * progress).toFixed(5),
    );
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  reduce.addEventListener('change', request);
  new ResizeObserver(request).observe(stage);
  paint();
})();
