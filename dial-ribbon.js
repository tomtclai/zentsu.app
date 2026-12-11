(() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  for (const canvas of document.querySelectorAll('canvas.today-ribbon')) {
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    const size = (canvas.width * 468) / 540 / 0.898;
    const center = canvas.width / 2;
    const radius = size * 0.405;
    const width = size * 0.088;
    const start = -Math.PI / 2;
    const sweep = (2 * Math.PI * 2) / 7;
    const gradient = ctx.createLinearGradient(
      center - radius,
      center - radius,
      center + radius,
      center + radius,
    );
    gradient.addColorStop(0, 'rgba(215,65,82,.85)');
    gradient.addColorStop(0.55, '#d74152');
    gradient.addColorStop(1, '#e5818d');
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
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.lineWidth = width * 1.65;
      ctx.strokeStyle = '#0b0b0c';
      ctx.stroke();
      ctx.lineWidth = width;
      ctx.strokeStyle = '#26262a';
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = 'rgba(215,65,82,.55)';
      ctx.shadowBlur = size * 0.03;
      ribbon((u) => Math.sin(9 * u - 3.1 * t) * 0.0085, 'rgba(215,65,82,.35)', 1.24);
      ribbon((u) => Math.cos(6 * u + 2.4 * t) * 0.0055, gradient, 0.88);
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
      ctx.fillStyle = 'rgba(229,129,141,.85)';
      ctx.fill();
    }
    let visible = false;
    let frame = 0;
    let last = -Infinity;
    function tick(ms) {
      if (ms - last > 15) {
        draw(ms / 1000);
        last = ms;
      }
      frame = requestAnimationFrame(tick);
    }
    function update() {
      cancelAnimationFrame(frame);
      if (motion.matches) ctx.clearRect(0, 0, canvas.width, canvas.height);
      else if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(canvas);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
  }
})();
