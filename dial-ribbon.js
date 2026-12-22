(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => 1 - (1 - t) ** 3;
  const draw = (points) =>
    points.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');

  const smooth = (t) => t * t * (3 - 2 * t);
  const DEG = Math.PI / 180;

  // The laid strip runs left to right, then winds up into a ring standing on its right end.
  // Turning the ring moves the end where the strip joins it.
  function wind(strip, center, radius, turn = 0) {
    const ring = Array.from({ length: 73 }, (_, i) => {
      const angle = (90 - turn - (290 * i) / 72) * DEG;
      return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
    });
    return strip.concat(ring);
  }
  function shade(gradient, from, to) {
    gradient.setAttribute('x1', from[0]);
    gradient.setAttribute('y1', from[1]);
    gradient.setAttribute('x2', to[0]);
    gradient.setAttribute('y2', to[1]);
  }

  const stage = document.querySelector('#sample');
  if (!stage) return;
  const data = JSON.parse(stage.querySelector('#dial-curve').textContent);
  const { mg, now } = data;
  const last = mg.length - 1;
  const top = 0.9;

  function setupHero() {
    const svg = stage.querySelector('.ribbon-curve');
    const past = svg.querySelector('.ribbon-past');
    const future = svg.querySelector('.ribbon-future');
    const hill = svg.querySelector('.ribbon-hill');
    const gradient = svg.querySelector('#ribbon-stroke');
    const control = stage.querySelector('.ribbon-control');
    const pearl = stage.querySelector('.ribbon-pearl');
    const reading = stage.querySelector('.ribbon-reading');
    const [date, value, kind] = reading.children;
    const slider = stage.querySelector('#chart-slider');
    const caption = stage.querySelector('figcaption span');
    const mirrored = document.documentElement.dir === 'rtl';
    const locale = document.documentElement.lang;
    const amount = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const time = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
    });
    const start = Date.parse(data.start + 'Z') + data.shift * 864e5;
    let width = 0;
    let height = 0;
    let points = [];
    let frame = 0;

    function show(index) {
      index = clamp(Math.round(index), 0, last);
      const [x, y] = points[index];
      const left = mirrored ? width - x : x;
      const label = index > now ? data.projected : data.estimated;
      const text = amount.format(mg[index]) + ' ' + data.unit;
      const when = time.format(start + index * data.step * 36e5);
      slider.value = String(index);
      slider.setAttribute('aria-valuetext', when + ', ' + text + ', ' + label);
      pearl.style.translate = left + 'px ' + y + 'px';
      date.textContent = when;
      value.textContent = text;
      kind.textContent = label;
      // The reading stays under the curve: left of the pearl on the way down, right on the way up.
      const slope = mg[Math.min(index + 6, last)] - mg[Math.max(index - 6, 0)];
      const lean = clamp(slope * 8, -1, 1) * (mirrored ? -1 : 1);
      const half = reading.offsetWidth / 2 + 12;
      const under = clamp(left + lean * half * 0.6, half, width - half);
      // On a steep rise the curve dips beside the pearl, so the reading clears its lowest point there.
      const center = mirrored ? width - under : under;
      const above = points.filter(([px]) => Math.abs(px - center) <= half);
      const floor = Math.max(y, ...above.map(([, py]) => py - 10));
      reading.style.translate = under + 'px ' + floor + 'px';
    }
    function paint(laid) {
      const strip = points.slice(0, Math.floor(laid) + 1);
      const [x] = strip.at(-1);
      const slope =
        laid < last ? `Q${x + width * 0.03} ${height} ${x + width * 0.2} ${height}` : '';
      hill.setAttribute('d', `${draw(strip)}${slope}V${height + 2}H0Z`);
      future.setAttribute('d', laid > now ? draw(strip.slice(now)) : '');
      return strip;
    }
    function settle() {
      cancelAnimationFrame(frame);
      stage.classList.remove('rolled', 'laying');
      past.setAttribute('d', draw(points.slice(0, now + 1)));
      paint(last);
      show(slider.valueAsNumber);
    }
    function layout() {
      const box = svg.getBoundingClientRect();
      if (box.width === width && box.height === height) return;
      ({ width, height } = box);
      points = mg.map((level, i) => [(i / last) * width, height * (1 - level / top)]);
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      shade(gradient, points[0], [points[now][0], points[0][1]]);
      settle();
    }
    // A ring rolls in, lays the month down behind it and shrinks into the pearl at today. The
    // projection follows.
    function unroll() {
      const size = clamp(width * 0.035, 30, 52);
      let begin;
      stage.classList.add('rolled', 'laying');
      const tick = (ms) => {
        begin ??= ms;
        const t = (ms - begin) / 1700;
        if (t > 1.35) return settle();
        const at = now * smooth(clamp(t, 0, 1));
        const strip = paint(t < 1 ? at : mix(now, last, ease((t - 1) / 0.35)));
        const tip = points[Math.min(Math.floor(at), now)];
        const radius = size * (1 - smooth(clamp((t - 0.72) / 0.28, 0, 1)));
        const center = [tip[0], tip[1] - radius];
        past.setAttribute('d', draw(t < 1 ? wind(strip, center, radius) : strip.slice(0, now + 1)));
        pearl.style.translate =
          (mirrored ? width - center[0] : center[0]) + 'px ' + center[1] + 'px';
        if (t > 0.72) stage.classList.remove('rolled');
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }

    // On iOS a tap on a range track can focus the input without moving it, so every pointer uses
    // the chart's own coordinates. Keys keep the native range behavior.
    let active = null;
    const follow = (event) => {
      const box = svg.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      settle();
      show((mirrored ? 1 - x : x) * last);
    };
    slider.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      active = event.pointerId;
      slider.focus({ preventScroll: true });
      slider.setPointerCapture(event.pointerId);
      follow(event);
    });
    slider.addEventListener('pointermove', (event) => {
      if (active === event.pointerId) follow(event);
    });
    for (const type of ['pointerup', 'pointercancel'])
      slider.addEventListener(type, () => (active = null));
    slider.addEventListener('input', () => {
      settle();
      show(slider.valueAsNumber);
    });
    slider.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') return show(now);
      const day = event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key);
      if (!day && !['PageUp', 'PageDown'].includes(event.key)) return;
      event.preventDefault();
      const forward =
        event.key === 'PageUp' || event.key === (mirrored ? 'ArrowLeft' : 'ArrowRight');
      show(slider.valueAsNumber + (forward ? 24 : -24) / data.step);
    });

    control.hidden = false;
    stage.classList.add('ready');
    if (caption.dataset.ready) {
      caption.textContent = caption.dataset.ready;
      stage.setAttribute('aria-label', caption.dataset.ready);
    }
    layout();
    new ResizeObserver(layout).observe(svg);
    if (!reduce.matches && scrollY < innerHeight / 2) unroll();
  }

  // At the end of the page the strip winds back into the app icon as the visitor scrolls: the ring
  // rolls to the middle, gathers the strip, then turns its gap to the top right for the pearl.
  function setupCloser() {
    const section = document.querySelector('.dial-closer');
    const svg = section?.querySelector('.closer-ring');
    if (!svg) return;
    const band = svg.querySelector('.closer-band');
    const pearl = svg.querySelector('.closer-pearl');
    const gradient = svg.querySelector('#closer-stroke');
    let half;
    let previous = -1;

    function paint() {
      const box = svg.getBoundingClientRect();
      const reach = document.documentElement.scrollHeight - innerHeight;
      const enter = box.top + scrollY - innerHeight * 0.92;
      const finish = Math.min(box.top + box.height / 2 + scrollY - innerHeight * 0.46, reach);
      const t = reduce.matches ? 1 : clamp((scrollY - enter) / (finish - enter), 0, 1);
      if (t === previous) return;
      previous = t;
      const gather = smooth(clamp(t / 0.75, 0, 1));
      const turn = smooth(clamp((t - 0.55) / 0.45, 0, 1));
      const radius = mix(34, 100, gather);
      const thick = smooth(clamp((t - 0.45) / 0.4, 0, 1));
      const right = mix(half, 0, gather);
      const left = mix(-half - 20, 0, gather);
      const strip = [];
      for (let i = 0; i <= now && gather < 1; i++) {
        const swing = (mg[i] - mg[now]) * 150 * (1 - gather) ** 2;
        strip.push([mix(left, right, i / now), 100 - swing]);
      }
      const center = [right, 100 - radius];
      band.setAttribute('d', draw(wind(strip, center, radius, 170 * turn)));
      band.style.strokeWidth = mix(9, 38, thick);
      const gap = 70.7 * turn;
      pearl.style.translate = center[0] + gap - 70.7 + 'px ' + (center[1] - gap + 70.7) + 'px';
      shade(gradient, [mix(-half, -100, gather), -100], [mix(half, 100, gather), 100]);
    }
    function layout() {
      half = (section.clientWidth / 2) * (300 / svg.getBoundingClientRect().width);
      previous = -1;
      paint();
    }
    let queued = 0;
    const request = () => {
      queued ||= requestAnimationFrame(() => {
        queued = 0;
        paint();
      });
    };
    new IntersectionObserver(
      ([entry]) => {
        (entry.isIntersecting ? addEventListener : removeEventListener)('scroll', request, {
          passive: true,
        });
        request();
      },
      { rootMargin: '20%' },
    ).observe(section);
    new ResizeObserver(layout).observe(section);
    reduce.addEventListener('change', layout);
  }

  setupHero();
  setupCloser();
})();
