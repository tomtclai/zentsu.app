(() => {
  const dialog = document.querySelector('#dial-film');
  if (!dialog?.showModal) return;

  const player = dialog.querySelector('.dial-film-player');
  const links = dialog.querySelector('.dial-film-actions template');
  const youtube = links.content.querySelector('.dial-youtube');
  const mp4 = links.content.querySelector('.dial-mp4');
  const close = dialog.querySelector('.dial-close');
  const details = dialog.querySelector('.dial-film-details');
  let opener;
  let film;
  const modified = (event) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

  function playYouTube() {
    const frame = document.createElement('iframe');
    frame.title = film.dataset.title;
    frame.setAttribute('aria-describedby', 'dial-transcript');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = `https://www.youtube-nocookie.com/embed/${film.dataset.youtube}?autoplay=1&playsinline=1&rel=0`;
    player.replaceChildren(frame);
  }

  function playLocal(video) {
    video.currentTime = 0;
    video.play().catch(() => {
      if (dialog.open && video.isConnected) video.focus();
    });
  }

  function prepareLocal() {
    const fragment = document.importNode(dialog.querySelector('#dial-local-player').content, true);
    const video = fragment.querySelector('video');
    video.setAttribute('aria-label', film.dataset.title);
    video.setAttribute('aria-describedby', 'dial-transcript');
    const asset = `dial-${opener.dataset.film}`;
    video.poster = new URL(`${asset}-poster.jpg`, mp4.href).href;
    const captions = document.createElement('track');
    captions.kind = 'captions';
    captions.srclang = 'en';
    captions.label = 'English';
    captions.src = new URL(`${asset}.vtt`, mp4.href).href;
    video.append(captions);
    const controller = new AbortController();
    video.addEventListener(
      'error',
      async () => {
        if (!video.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"')) return;
        try {
          const response = await fetch(mp4.href, { signal: controller.signal });
          if (!response.ok) throw new Error(response.statusText);
          const movie = await response.blob();
          if (!dialog.open || !video.isConnected) return;
          video.src = URL.createObjectURL(movie);
          playLocal(video);
        } catch {
          if (dialog.open && video.isConnected) youtube.focus();
        }
      },
      { once: true, signal: controller.signal },
    );
    dialog.addEventListener(
      'close',
      () => {
        controller.abort();
        video.pause();
        if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
      },
      { once: true },
    );
    player.replaceChildren(fragment);
    video.src = mp4.href;
    video.load();
    playLocal(video);
  }

  for (const link of document.querySelectorAll('.dial-play[data-film]')) {
    link.hidden = false;
    link.addEventListener('click', (event) => {
      if (link.href && modified(event)) return;
      const template = document.getElementById(`dial-film-${link.dataset.film}`);
      if (!template) return;
      event.preventDefault();
      opener = link;
      film = template;
      youtube.href = `https://www.youtube.com/watch?v=${film.dataset.youtube}`;
      youtube.target = '_blank';
      youtube.rel = 'noopener';
      mp4?.setAttribute('href', opener.getAttribute('href'));
      if (!youtube.isConnected) links.replaceWith(links.content);
      details.replaceChildren(document.importNode(film.content, true));
      details.querySelector('.dial-sr-only').id = 'dial-transcript';
      dialog.showModal();
      close.focus({ preventScroll: true });
      playYouTube();
    });
  }
  mp4?.addEventListener('click', (event) => {
    if (modified(event)) return;
    const video = player.querySelector('video');
    if (video?.error) return;
    event.preventDefault();
    if (video) playLocal(video);
    else prepareLocal();
  });
  dialog.querySelector('.dial-replay').addEventListener('click', () => {
    const video = player.querySelector('video');
    if (video) playLocal(video);
    else playYouTube();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    player.replaceChildren();
    details.replaceChildren();
    opener?.focus({ preventScroll: true });
  });
})();
