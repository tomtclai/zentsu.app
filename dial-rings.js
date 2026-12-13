(() => {
  const stage = document.querySelector('.dial-stage');
  if (!stage) return;
  const rings = document.createElement('dial-paper-waves');
  rings.setAttribute('aria-hidden', 'true');
  stage.prepend(rings);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const native =
    CSS.supports('animation-timeline: scroll(root block)') &&
    CSS.supports('animation-range: 0px 100px');
  let start = 0;
  let end = 1;
  let frame = 0;
  let previous = 0;
  let scale = 1;

  function target() {
    return 1 + 0.43 * Math.max(0, Math.min(1, (scrollY - start) / (end - start)));
  }

  function paint(now) {
    const goal = target();
    const dt = previous ? now - previous : 16;
    scale += (goal - scale) * (1 - Math.exp(-dt / 55));
    if (Math.abs(goal - scale) < 0.0001) scale = goal;
    rings.style.transform = `scale(${scale})`;
    frame = scale === goal ? 0 : requestAnimationFrame(paint);
    previous = frame ? now : 0;
  }

  function request() {
    if (!frame && scale !== target()) frame = requestAnimationFrame(paint);
  }

  function measure() {
    const box = stage.getBoundingClientRect();
    const anchor = Math.max(0, box.top + scrollY);
    start = Math.max(0, anchor - document.documentElement.clientHeight * 0.62);
    end = Math.max(start + 1, anchor + box.height * 0.84);
    if (native) {
      rings.style.animationRange = `${start}px ${end}px`;
    } else {
      request();
    }
  }

  const observer = new ResizeObserver(measure);
  function update() {
    if (reduce.matches) {
      observer.disconnect();
      removeEventListener('scroll', request);
      removeEventListener('resize', measure);
      cancelAnimationFrame(frame);
      previous = frame = 0;
      scale = 1;
      rings.style.removeProperty('transform');
      return;
    }
    observer.observe(stage);
    observer.observe(stage.parentElement);
    addEventListener('resize', measure);
    if (!native) addEventListener('scroll', request, { passive: true });
    measure();
  }
  reduce.addEventListener('change', update);
  update();
})();
