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

  const DAY = 864e5;
  const local = new Date();
  const today = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
  const lang = document.documentElement.lang;
  // The app’s Arabic captures use the Hijri calendar and Arabic digits. Browsers differ unless told.
  const locale = lang.startsWith('ar') ? 'ar-SA-u-ca-islamic-umalqura-nu-arab' : lang;
  // A date the way the app writes it, counted from the visitor’s own today at nine.
  const written = (days, options) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: 'UTC',
      ...options,
    }).format(today + days * DAY + 9 * 36e5);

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
    const mirrored = document.documentElement.dir === 'rtl';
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
    // The sample month ends today, wherever the visitor is. Its clock times stay as logged.
    const sampled = Date.parse(data.start + 'Z');
    const start = sampled + today - Math.floor((sampled + now * data.step * 36e5) / DAY) * DAY;
    let width = 0;
    let height = 0;
    let points = [];
    let floor = 0;
    let edge = 0;
    let frame = 0;
    // The pearl rests at the time the visitor picked, today at first. `goal` is where it is heading.
    let picked = now;
    let goal = now;
    let shown = now;

    function show(at) {
      shown = clamp(at, 0, last);
      const index = Math.round(shown);
      const whole = Math.min(Math.floor(shown), last - 1);
      const [x, y] = points[whole].map((from, i) => mix(from, points[whole + 1][i], shown - whole));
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
      // The reading slides along one line below the logged month and stops where the
      // projected pearl would sink into it.
      const half = reading.offsetWidth / 2 + 12;
      const under = clamp(x, half, edge - half);
      reading.style.translate = (mirrored ? width - under : under) + 'px ' + floor + 'px';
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
      show(goal);
    }
    function pick(index) {
      picked = goal = clamp(Math.round(index), 0, last);
      settle();
    }
    // Roll the pearl along the curve.
    function glide(index) {
      cancelAnimationFrame(frame);
      goal = index;
      const tick = () => {
        if (reduce.matches || Math.abs(goal - shown) < 0.1) return show(goal);
        show(mix(shown, goal, 0.3));
        frame = requestAnimationFrame(tick);
      };
      tick();
    }
    function layout() {
      const box = svg.getBoundingClientRect();
      if (box.width === width && box.height === height) return;
      ({ width, height } = box);
      points = mg.map((level, i) => [(i / last) * width, height * (1 - level / top)]);
      floor = Math.max(...points.slice(0, now + 1).map(([, y]) => y)) - 10;
      edge = points.find(([, y]) => y > floor + 12)?.[0] ?? width;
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

    // Hovering moves the pearl, leaving brings it back and a click or a drag keeps it. A finger has to
    // tap or drag sideways, so swiping down the page past the chart leaves the pearl alone.
    // On iOS a tap on a range track can focus the input without moving it, so every pointer uses
    // the chart's own coordinates. Keys keep the native range behavior.
    let active = null;
    let touch = null;
    const under = (event) => {
      const box = svg.getBoundingClientRect();
      const x = clamp((event.clientX - box.left) / box.width, 0, 1);
      return (mirrored ? 1 - x : x) * last;
    };
    const grab = (event) => {
      touch = null;
      active = event.pointerId;
      slider.focus({ preventScroll: true });
      slider.setPointerCapture(event.pointerId);
      pick(under(event));
    };
    // Browsers also report a pointer that rests while the page scrolls beneath it.
    let resting = true;
    let place;
    let scrolled = -Infinity;
    addEventListener('scroll', () => (scrolled = performance.now()), { passive: true });
    addEventListener(
      'pointermove',
      (event) => {
        const spot = event.screenX + ' ' + event.screenY;
        resting = spot === (place ?? spot) || performance.now() - scrolled < 200;
        place = spot;
      },
      { capture: true, passive: true },
    );
    slider.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      if (event.pointerType === 'touch') touch = [event.clientX, event.clientY];
      else grab(event);
    });
    slider.addEventListener('pointermove', (event) => {
      if (active === event.pointerId) return pick(under(event));
      if (event.pointerType !== 'touch') {
        if (!resting && !stage.classList.contains('laying')) glide(under(event));
        return;
      }
      if (!touch || !event.isPrimary) return;
      const across = Math.abs(event.clientX - touch[0]);
      if (across > 8 && across > Math.abs(event.clientY - touch[1])) grab(event);
    });
    slider.addEventListener('pointerup', (event) => {
      if (touch && event.isPrimary) grab(event);
      active = null;
    });
    slider.addEventListener('pointercancel', () => (active = touch = null));
    slider.addEventListener('pointerleave', () => {
      if (active === null && goal !== picked) glide(picked);
    });
    // Chrome’s own slider jumps to a finger as soon as it lands, even when the finger then scrolls.
    let finger = false;
    for (const type of ['touchstart', 'touchend', 'touchcancel'])
      slider.addEventListener(type, (event) => (finger = event.touches.length > 0), {
        passive: true,
      });
    slider.addEventListener('input', () => {
      if (finger) slider.value = String(goal);
      else pick(slider.valueAsNumber);
    });
    slider.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') return pick(now);
      const day = event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key);
      if (!day && !['PageUp', 'PageDown'].includes(event.key)) return;
      event.preventDefault();
      const forward =
        event.key === 'PageUp' || event.key === (mirrored ? 'ArrowLeft' : 'ArrowRight');
      pick(slider.valueAsNumber + (forward ? 24 : -24) / data.step);
    });

    // The screenshot in the phone carries the day it was taken, so its dates are written again.
    const [heading, next, hour, previous] = stage.querySelectorAll('.phone-dates tspan');
    const short = { month: 'short', day: 'numeric' };
    heading.textContent = written(0, { weekday: 'long', month: 'long', day: 'numeric' });
    next.textContent = written(2, short);
    hour.textContent = written(2, { hour: 'numeric', minute: '2-digit' }).replace(/^0/, '');
    previous.textContent = written(-5, short);

    control.hidden = false;
    stage.classList.add('ready');
    layout();
    new ResizeObserver(layout).observe(svg);
    if (!reduce.matches && scrollY < innerHeight / 2) unroll();
  }

  function setupFace() {
    const face = document.querySelector('.dial-face svg');
    const [weekday, day] = face.querySelectorAll('text');
    weekday.textContent = written(0, { weekday: 'short' }).toLocaleUpperCase(locale);
    day.textContent = written(0, { day: 'numeric' }).match(/\p{N}+/u);
    const minutes = local.getMinutes() + local.getSeconds() / 60;
    for (const [hand, turn] of [
      ['.face-hour', (local.getHours() + minutes / 60) / 12],
      ['.face-minute', minutes / 60],
      ['.face-second', local.getSeconds() / 60],
    ])
      face.querySelector(hand).style.setProperty('--at', turn + 'turn');
    face.removeAttribute('hidden');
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
      // The ring turns once the whole strip is in. Any earlier, a straight edge joins the two.
      const gather = smooth(clamp(t / 0.66, 0, 1));
      const turn = smooth(clamp((t - 0.66) / 0.34, 0, 1));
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
      // The pearl leaves the middle late, when the gap has come around to let it out.
      const gap = 70.7 * turn ** 4;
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
  setupFace();
  setupCloser();
})();
