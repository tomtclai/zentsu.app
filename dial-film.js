(() => {
  const dialog = document.querySelector('#dial-film');
  const opener = document.querySelector('.dial-play');
  if (!dialog?.showModal || !opener) return;

  const player = dialog.querySelector('.dial-film-player');
  const youtube = dialog.querySelector('.dial-youtube');
  const mp4 = dialog.querySelector('.dial-mp4');
  const close = dialog.querySelector('.dial-close');
  const videoId = new URL(youtube.href).searchParams.get('v');
  const modified = (event) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

  function playYouTube() {
    const frame = document.createElement('iframe');
    frame.title = 'Dial Pro on Apple Watch';
    frame.setAttribute('aria-describedby', 'dial-transcript');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`;
    player.replaceChildren(frame);
  }

  function playLocal(video) {
    video.currentTime = 0;
    video.play().catch(() => {
      if (dialog.open && video.isConnected) video.focus();
    });
  }

  function prepareLocal() {
    const fragment = document.importNode(dialog.querySelector('template').content, true);
    const video = fragment.querySelector('video');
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

  opener.addEventListener('click', (event) => {
    if (modified(event)) return;
    event.preventDefault();
    dialog.showModal();
    close.focus({ preventScroll: true });
    playYouTube();
  });
  mp4.addEventListener('click', (event) => {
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
    opener.focus({ preventScroll: true });
  });
})();
