(() => {
  const scriptUrl = document.currentScript.src;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const canvas of document.querySelectorAll('canvas.today-ribbon')) {
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    const current = canvas.hasAttribute('data-elapsed-days');
    const light = matchMedia('(prefers-color-scheme: light)');
    const size = (canvas.width * 468) / 540 / (current ? 1 : 0.898);
    const center = canvas.width / 2;
    const radius = size * 0.405;
    const width = size * 0.088;
    const start = -Math.PI / 2;
    const sweep = (2 * Math.PI * Number(canvas.dataset.elapsedDays || 2)) / 7;
    function gradientFor(bright) {
      const gradient = ctx.createLinearGradient(
        center - radius,
        center - radius,
        center + radius,
        center + radius,
      );
      gradient.addColorStop(0, 'rgba(215,68,85,.85)');
      gradient.addColorStop(0.55, '#d74455');
      gradient.addColorStop(1, bright);
      return gradient;
    }
    const day = gradientFor('#bb3d4c');
    const night = gradientFor('#e5848f');
    ctx.lineCap = ctx.lineJoin = 'round';
    function ribbon(wave, color, thickness) {
      ctx.beginPath();
      for (let i = 0; i <= 84; i++) {
        const u = i / 84;
        const a = start + u * sweep;
        const r = radius + wave(u) * size * Math.sin(u * Math.PI);
        ctx.lineTo(center + r * Math.cos(a), center + r * Math.sin(a));
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width * thickness;
      ctx.stroke();
    }
    function draw(t) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const isLight = current && light.matches;
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.lineWidth = width * (current ? 2.35 : 1.65);
      ctx.strokeStyle = isLight ? '#f5f3ef' : '#0b0b0c';
      ctx.stroke();
      ctx.lineWidth = width;
      ctx.strokeStyle = isLight ? '#e7e6e3' : '#26262a';
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = isLight ? 'transparent' : 'rgba(215,68,85,.55)';
      ctx.shadowBlur = size * 0.03;
      ribbon((u) => Math.sin(9 * u - 3.1 * t) * 0.0085, 'rgba(215,68,85,.35)', 1.24);
      ribbon((u) => Math.cos(6 * u + 2.4 * t) * 0.0055, isLight ? day : night, 0.88);
      ctx.restore();
      const bob = (Math.sin(t * 3.4) + 1) * 0.5;
      const a = start + sweep + 0.13 + bob * 0.04;
      ctx.beginPath();
      ctx.arc(
        center + radius * Math.cos(a),
        center + radius * Math.sin(a),
        width * (0.26 - bob * 0.05),
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = isLight ? 'rgba(187,61,76,.85)' : 'rgba(229,132,143,.85)';
      ctx.fill();
    }
    let visible = false;
    let frame = 0;
    let last = -Infinity;
    let video;
    if (current) {
      const player = document.createElement('video');
      if (player.canPlayType('video/mp4; codecs="avc1.64001f"')) {
        video = player;
        video.muted = true;
        video.loop = true;
        video.playsInline = true;
        video.preload = 'none';
        canvas.append(video);
        canvas.style.maskImage = 'radial-gradient(closest-side, black 92%, transparent 100%)';
      }
    }
    function tick(ms) {
      if (ms - last > 15) {
        if (video && !video.paused && !video.error && video.readyState >= 2) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        } else {
          draw(ms / 1000);
        }
        last = ms;
      }
      frame = requestAnimationFrame(tick);
    }
    function update() {
      cancelAnimationFrame(frame);
      if (motion.matches || !visible || document.hidden) {
        video?.pause();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      if (video) {
        const theme = light.matches ? 'light' : 'dark';
        const url = new URL(`assets/dial-ring-${theme}.mp4`, scriptUrl).href;
        if (video.src !== url) video.src = url;
        video.play().catch(() => {});
      }
      frame = requestAnimationFrame(tick);
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(canvas);
    motion.addEventListener('change', update);
    if (current) light.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
  }
})();
