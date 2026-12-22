(() => {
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
