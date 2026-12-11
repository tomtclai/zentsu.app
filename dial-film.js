(() => {
  const dialog = document.querySelector('#dial-film');
  if (!dialog?.showModal) return;
  const template = dialog.querySelector('template');
  const video = template.content.querySelector('video');
  const opener = document.querySelector('.dial-play');
  let fetching = false;
  video.addEventListener('error', async () => {
    if (!dialog.open || fetching || video.src.startsWith('blob:')) return;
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
  });
  function restart() {
    video.currentTime = 0;
    video.play().catch(() => video.focus());
  }
  opener.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!video.isConnected) template.replaceWith(video);
    dialog.showModal();
    restart();
  });
  dialog.querySelector('.dial-replay').addEventListener('click', restart);
  dialog.querySelector('.dial-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    video.pause();
    opener.focus({ preventScroll: true });
  });
})();
