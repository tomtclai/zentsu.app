(() => {
  const stage = document.querySelector('#sample');
  if (!stage) return;
  const picture = stage.querySelector('.lens-image img');
  const buttons = Array.from(stage.querySelectorAll('.modes button'));
  const sample = stage.querySelector('.stage-sample');
  const plot = stage.querySelector('.plot');
  const slider = document.querySelector('#chart-slider');
  const tw = document.documentElement.lang.toLowerCase() === 'zh-hant';
  let resetPlot = () => {};
  function setMode(mode) {
    stage.dataset.mode = mode;
    buttons.forEach((button) =>
      button.setAttribute('aria-pressed', String(mode === button.dataset.mode)),
    );
    picture.alt = mode === 'log' ? picture.dataset.altLog : picture.dataset.altLevel;
    sample.textContent = mode === 'level' && plot?.hidden ? picture.alt : sample.dataset[mode];
    stage.setAttribute('aria-label', sample.textContent);
    resetPlot();
  }
  for (const button of buttons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = buttons[['ArrowLeft', 'Home'].includes(event.key) ? 0 : 1];
      next.click();
      next.focus();
    });
  }
  stage.querySelector('.modes').hidden = false;
  const focusSample = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    setMode('level');
    event.preventDefault();
    stage.scrollIntoView({ block: 'center' });
    if (slider && !plot.hidden) slider.focus({ preventScroll: true });
    else buttons[0].focus({ preventScroll: true });
  };
  document.querySelector('.week-demo-link').addEventListener('click', focusSample);

  // The chart reads fictional records. There is no editor or medication input.
  async function setupChart() {
    const response = await fetch(plot.dataset.chart);
    if (!response.ok) return setMode(stage.dataset.mode);
    const { points, nowX } = await response.json();
    const today = Number(slider.defaultValue);
    if (
      !Array.isArray(points) ||
      points.length !== Number(slider.max) + 1 ||
      points[today].x !== nowX
    )
      return setMode(stage.dataset.mode);
    const group = plot.querySelector('.cursor');
    const dot = plot.querySelector('circle');
    const caption = plot.querySelector('.bubble');
    const valueNode = document.createElement('span');
    let timer;
    function show(index, visible = true) {
      clearTimeout(timer);
      index = Math.max(0, Math.min(points.length - 1, Math.round(index)));
      const point = points[index];
      const future = point.x > nowX;
      const kind = tw ? (future ? '未來推估值' : '估計值') : future ? 'projected' : 'estimated';
      const value = tw
        ? kind + ' ' + point.mg.toFixed(2) + ' 毫克'
        : point.mg.toFixed(2) + ' mg ' + kind;
      slider.value = String(index);
      slider.setAttribute('aria-valuetext', point.label + ', ' + value);
      group.setAttribute('visibility', visible ? 'visible' : 'hidden');
      caption.hidden = !visible;
      if (!visible) return;
      group.setAttribute('transform', 'translate(' + (point.x - 60) + ' 0)');
      dot.setAttribute('cy', point.y - 1580.77);
      valueNode.textContent = value;
      caption.replaceChildren(point.label, valueNode);
    }
    resetPlot = () => show(today, false);
    resetPlot();
    slider.addEventListener('input', () => show(slider.valueAsNumber));
    slider.addEventListener('focus', () => {
      if (slider.matches(':focus-visible')) show(slider.valueAsNumber);
    });
    slider.addEventListener('blur', resetPlot);
    slider.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        resetPlot();
        return;
      }
      if (
        ['PageUp', 'PageDown'].includes(event.key) ||
        (event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key))
      ) {
        event.preventDefault();
        show(
          slider.valueAsNumber +
            (['PageUp', 'ArrowRight'].includes(event.key) ? 1 : -1) * (tw ? 7 : 8),
        );
      }
    });
    const fromPointer = (event) => {
      const bounds = plot.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width) * 1200 + 60;
      show(((x - points[0].x) / (points.at(-1).x - points[0].x)) * (points.length - 1));
    };
    // On iOS a tap on a range track can focus the input without moving it.
    // Use chart coordinates for touch and pen. Keep native range handling for mouse and keys.
    let activePointer = null;
    slider.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' || !event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      activePointer = event.pointerId;
      slider.focus({ preventScroll: true });
      slider.setPointerCapture(event.pointerId);
      fromPointer(event);
    });
    slider.addEventListener('pointermove', (event) => {
      if (activePointer === event.pointerId || (event.pointerType === 'mouse' && !event.buttons))
        fromPointer(event);
    });
    slider.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && !event.buttons && !slider.matches(':focus-visible'))
        resetPlot();
    });
    slider.addEventListener('pointerup', (event) => {
      if (activePointer !== event.pointerId) return;
      activePointer = null;
      fromPointer(event);
      if (event.pointerType !== 'mouse') timer = setTimeout(resetPlot, 3500);
    });
    slider.addEventListener('pointercancel', (event) => {
      activePointer = null;
      // WebKit can send a cancellation followed by pointerup for an ordinary tap.
      // Leave the readout visible long enough to read, just as on touch release.
      if (event.pointerType === 'touch') timer = setTimeout(resetPlot, 3500);
      else resetPlot();
    });
    plot.hidden = false;
    sample.textContent = sample.dataset[stage.dataset.mode];
    stage.setAttribute('aria-label', sample.textContent);
  }
  if (plot) setupChart().catch(() => setMode(stage.dataset.mode));

  const opener = document.querySelector('#studio-open');
  const modal = document.querySelector('#studio-film');
  if (opener && modal?.showModal) {
    const screen = modal.querySelector('.studio-screen');
    const close = modal.querySelector('.studio-close');
    const error = modal.querySelector('.studio-status');
    opener.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (modal.open) return;
      const video = document.createElement('video');
      video.playsInline = true;
      video.controls = true;
      video.muted = true;
      video.defaultMuted = true;
      video.preload = 'none';
      video.poster = '/assets/dial-week/film.jpg';
      video.setAttribute('aria-labelledby', 'studio-title');
      video.setAttribute('aria-describedby', 'studio-description');
      const description = document.createElement('track');
      description.kind = 'descriptions';
      description.label = 'English descriptions';
      description.srclang = 'en';
      description.src = '/assets/dial-week/film.vtt';
      video.append(description);
      const mp4 = video.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"');
      const webm = video.canPlayType('video/webm; codecs="vp9, opus"');
      error.hidden = !!(mp4 || webm);
      const compact = matchMedia('(max-width: 760px)').matches || navigator.connection?.saveData;
      const variant = (file) => new URL(file + opener.search, opener.href).href;
      const movieURL = compact ? variant('film-mobile.mp4') : opener.href;
      const webmURL = variant('film.webm');
      if (mp4 || webm) video.src = mp4 ? movieURL : webmURL;
      video.addEventListener('error', () => {
        if (!video.isConnected || !modal.open) return;
        if (webm && video.src === movieURL) {
          video.src = webmURL;
          video.play().catch(() => {});
          return;
        }
        error.hidden = false;
      });
      screen.replaceChildren(video);
      modal.showModal();
      if (video.hasAttribute('src')) video.play().catch(() => {});
      close.focus({ preventScroll: true });
    });
    close.addEventListener('click', () => modal.close());
    modal.addEventListener('click', (event) => {
      if (event.target === modal) modal.close();
    });
    modal.addEventListener('close', () => {
      const video = screen.querySelector('video');
      screen.replaceChildren();
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      opener.focus({ preventScroll: true });
    });
  }

  const movie = document.querySelector('.loop-control video');
  if (!movie) return;
  const button = document.querySelector('.loop-toggle');
  const playLabel = button.getAttribute('aria-label');
  const mp4 = movie.canPlayType('video/mp4; codecs="avc1.64001F"');
  const webm = movie.canPlayType('video/webm; codecs="vp9"');
  if (!mp4 && !webm) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const dataSaver =
    navigator.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches;
  let visible = false;
  let stopped = reduce.matches || dataSaver;
  function syncControl() {
    const playing = !movie.paused;
    button.classList.toggle('playing', playing);
    button.setAttribute('aria-label', playing ? button.dataset.pause : playLabel);
  }
  function syncMovie() {
    if (!visible || document.hidden || stopped || document.querySelector('dialog[open]')) {
      movie.pause();
      return;
    }
    if (!movie.hasAttribute('src')) movie.src = mp4 ? movie.dataset.src : movie.dataset.webm;
    movie.muted = true;
    movie.play().catch(syncControl);
  }
  button.addEventListener('click', () => {
    stopped = !movie.paused;
    if (!stopped) visible = true;
    syncMovie();
  });
  movie.addEventListener('play', syncControl);
  movie.addEventListener('pause', syncControl);
  movie.addEventListener('error', () => {
    if (webm && movie.getAttribute('src') === movie.dataset.src) {
      movie.src = movie.dataset.webm;
      syncMovie();
      return;
    }
    stopped = true;
    button.hidden = true;
  });
  reduce.addEventListener('change', () => {
    stopped = reduce.matches || dataSaver;
    syncMovie();
  });
  document.addEventListener('visibilitychange', syncMovie);
  for (const dialog of document.querySelectorAll('dialog')) {
    new MutationObserver(syncMovie).observe(dialog, {
      attributes: true,
      attributeFilter: ['open'],
    });
  }
  if ('IntersectionObserver' in window)
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.35;
        syncMovie();
      },
      { threshold: [0, 0.35] },
    ).observe(movie);
  button.hidden = false;
})();
