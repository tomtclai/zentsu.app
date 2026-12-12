(() => {
  const dialog = document.querySelector('#dial-film');
  if (!dialog?.showModal) return;
  const template = dialog.querySelector('template');
  const opener = document.querySelector('.dial-play');
  let video;
  let fetching = false;
  function prepareVideo() {
    const fragment = document.importNode(template.content, true);
    video = fragment.querySelector('video');
    template.replaceWith(fragment);
    video.addEventListener('error', recoverPlayback);
    video.poster = video.dataset.poster;
    const captions = video.querySelector('track');
    captions.src = captions.dataset.src;
    video.src = opener.href;
    video.load();
  }
  async function recoverPlayback() {
    if (!dialog.open || fetching || !video.src || video.src.startsWith('blob:')) return;
    if (!video.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"')) return;
    fetching = true;
    try {
      const response = await fetch(opener.href);
      if (!response.ok) throw new Error(response.statusText);
      const movie = await response.blob();
      video.src = URL.createObjectURL(movie);
      if (dialog.open) restart();
    } catch {
      if (dialog.open) dialog.querySelector('.dial-film-actions a').focus();
    } finally {
      fetching = false;
    }
  }
  function restart() {
    video.currentTime = 0;
    video.play().catch(() => {
      if (dialog.open) video.focus();
    });
  }
  opener.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
    if (!video) prepareVideo();
    restart();
  });
  dialog.querySelector('.dial-replay').addEventListener('click', restart);
  dialog.querySelector('.dial-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    video?.pause();
    opener.focus({ preventScroll: true });
  });
})();
