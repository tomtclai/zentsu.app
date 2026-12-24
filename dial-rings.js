// Dial’s countdown rings, moving the way they do in the app between shots. How full a ring is never
// changes. The five free rings live here. The gallery page adds the Dial Pro rings from
// dial-rings-pro.js. Geometry, timing and colors follow DialRingCanvasDrawers.swift, so a change
// there needs the same change here.
window.dialRings = (() => {
  const { PI, sin, cos, min, max, floor, ceil, round } = Math;
  const TAU = PI * 2;
  const TOP = -PI / 2;
  const DAYS = 7;
  const unit = (x) => min(1, max(0, x));
  const smooth = (x) => unit(x) ** 2 * (3 - 2 * unit(x));

  const hex = (value) => [value >> 16, (value >> 8) & 255, value & 255];
  const css = ([r, g, b], alpha = 1) => `rgb(${r} ${g} ${b} / ${alpha})`;
  const toward = (from, to, t) => from.map((c, i) => c + (to[i] - c) * t);
  const lab = (color) => {
    const [r, g, b] = color.map((c) =>
      c <= 10.31475 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4,
    );
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [l, m, s];
  };
  // SwiftUI mixes colors in Oklab. Its cube-root cone values mix the same way.
  const blend = (from, to, t) => {
    if (t <= 0) return from;
    const [l, m, s] = toward(lab(from), lab(to), t).map((c) => c ** 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((c) => 255 * unit(c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
  };

  const WHITE = [255, 255, 255];
  function palette(tint, dark) {
    const base = hex(tint);
    return {
      dark,
      base,
      bright: toward(base, dark ? WHITE : [17, 17, 20], dark ? 0.34 : 0.14),
      glow: toward(base, WHITE, 0.52),
      track: hex(dark ? 0x26262a : 0xe6e4e0),
      off: dark ? WHITE : [17, 17, 17],
    };
  }

  function gradient(ctx, [x0, y0, x1, y1], stops) {
    const fill = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [at, color, alpha] of stops) fill.addColorStop(at, css(color, alpha));
    return fill;
  }
  function disc(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, max(0, r), 0, TAU);
  }
  function line(ctx, points) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
  }
  function stroke(ctx, style, width, cap = 'butt') {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = cap;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // Composite a group as one image, so its shadow applies to the whole group.
  const spare = [];
  function layer(ctx, { shadow, blur }, paint) {
    const { width, height } = ctx.canvas;
    const sheet = spare.pop() ?? document.createElement('canvas').getContext('2d');
    if (sheet.canvas.width !== width || sheet.canvas.height !== height)
      Object.assign(sheet.canvas, { width, height });
    sheet.setTransform(1, 0, 0, 1, 0, 0);
    sheet.clearRect(0, 0, width, height);
    sheet.setTransform(ctx.getTransform());
    sheet.save();
    paint(sheet);
    sheet.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (shadow) {
      ctx.shadowColor = shadow;
      ctx.shadowBlur = blur * 2;
    }
    ctx.drawImage(sheet.canvas, 0, 0);
    ctx.restore();
    spare.push(sheet);
  }

  function liquidRibbon(ctx, s, state) {
    const { base, bright, track, dark } = state.palette;
    const { time } = state;
    const r = s * 0.405;
    const width = s * 0.088;
    const total = state.fraction * TAU;
    const wave = (offset) =>
      Array.from({ length: 85 }, (_, i) => {
        const u = i / 84;
        const rad = r + offset(u) * s * sin(u * PI);
        return [cos(TOP + u * total) * rad, sin(TOP + u * total) * rad];
      });
    disc(ctx, 0, 0, r);
    stroke(ctx, css(track), width);
    const shadow = dark ? css(base, 0.55) : undefined;
    layer(ctx, { shadow, blur: s * 0.03 }, (sheet) => {
      line(
        sheet,
        wave((u) => sin(u * 9 - time * 3.1) * 0.0085),
      );
      stroke(sheet, css(base, 0.35), width * 1.24, 'round');
      line(
        sheet,
        wave((u) => cos(u * 6 + time * 2.4) * 0.0055),
      );
      const stops = [
        [0, base, 0.85],
        [0.55, base],
        [1, bright],
      ];
      stroke(sheet, gradient(sheet, [-r, -r, r, r], stops), width * 0.88, 'round');
    });
    // The drop that runs ahead of the ribbon.
    const bob = (sin(time * 3.4) + 1) / 2;
    const angle = TOP + total + 0.13 + bob * 0.04;
    disc(ctx, cos(angle) * r, sin(angle) * r, width * (0.26 - bob * 0.05));
    ctx.fillStyle = css(bright, 0.85);
    ctx.fill();
  }

  // The app moves this ring only when a shot is logged, so here it stays still.
  function kineticWedges(ctx, s, { palette, fraction }) {
    const r = s * 0.405;
    const width = s * 0.094;
    const step = TAU / DAYS;
    const gap = min(0.095, step * 0.12);
    const span = step - gap;
    for (let i = 0; i < DAYS; i++) {
      const angle = TOP + i * step + gap / 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, angle, angle + span);
      stroke(ctx, css(palette.track), width);
      const filled = unit(fraction * DAYS - i);
      if (!filled) continue;
      ctx.beginPath();
      ctx.arc(0, 0, r, angle, angle + filled * span);
      stroke(ctx, css(palette.base, 1 - (0.16 * i) / DAYS), width);
    }
  }

  function harmonicHalo(ctx, s, state) {
    const { base, bright, track, dark } = state.palette;
    const { time, fraction } = state;
    const radius = s * 0.395;
    const loop = (count, offset, span = 1) =>
      Array.from({ length: count + 1 }, (_, i) => {
        const theta = TOP + (i / count) * span * TAU;
        const rad = radius + offset(theta) * s;
        return [cos(theta) * rad, sin(theta) * rad];
      });
    disc(ctx, 0, 0, radius);
    stroke(ctx, css(track), s * 0.036);
    const strands = [
      [3, 1, 0.02, 0.24, 0.015, base],
      [5, -1.35, 0.014, 0.36, 0.011, base],
      [4, 0.65, 0.011, 0.54, 0.0095, bright],
    ];
    strands.forEach(([freq, phase, amp, alpha, width, color], i) => {
      line(
        ctx,
        loop(128, (a) => sin(a * freq + time * 1.35 * phase + i) * amp),
      );
      ctx.closePath();
      stroke(ctx, css(color, alpha), s * width);
    });
    const shadow = dark ? css(base, 0.65) : undefined;
    layer(ctx, { shadow, blur: s * 0.0225 }, (sheet) => {
      const wave = (a) => sin(a * 3 + time * 1.35) * 0.014;
      line(sheet, loop(ceil(128 * fraction), wave, fraction));
      stroke(sheet, css(base), s * 0.044, 'round');
    });
  }

  function radialDotMatrix(ctx, s, state) {
    const { base, bright, off } = state.palette;
    const columns = 28;
    const lit = round(state.fraction * columns);
    for (let column = 0; column < columns; column++) {
      const angle = TOP + (column / columns) * TAU;
      const lead = column === lit - 1;
      const tail = 1 - (0.5 * (lit - column - 1)) / max(6, lit);
      [0.355, 0.405, 0.455].forEach((radius, row) => {
        const x = cos(angle) * radius * s;
        const y = sin(angle) * radius * s;
        if (column >= lit) {
          disc(ctx, x, y, s * 0.00775);
          ctx.fillStyle = css(off, 0.14);
        } else {
          const shimmer = 0.8 + 0.2 * sin(state.time * 3.6 - column * 0.32 - row * 0.8);
          disc(ctx, x, y, s * (lead ? 0.0175 : 0.011 + tail * 0.0055));
          ctx.fillStyle = lead ? css(blend(base, bright, 1)) : css(base, tail * shimmer);
        }
        ctx.fill();
      });
    }
  }

  const bubbles = [
    [0.26, 0.12, 0.22, 0.013],
    [0.42, 0.48, 0.18, 0.017],
    [0.58, 0.78, 0.25, 0.012],
    [0.71, 0.31, 0.2, 0.015],
    [0.35, 0.86, 0.27, 0.01],
    [0.64, 0.62, 0.16, 0.014],
  ];
  function liquidReservoir(ctx, s, state) {
    const { base, bright, glow, dark } = state.palette;
    const { time } = state;
    const inner = s * 0.455;
    const amplitude = 0.022;
    const offset = (x, back) => {
      const angle = ((x + 0.475) / 0.95) * TAU;
      return back
        ? 0.85 * sin(1.1 * angle - 2.1 * time) * amplitude - 0.008
        : sin(angle + 2.75 * time) * amplitude;
    };
    disc(ctx, 0, 0, inner);
    ctx.fillStyle = css(dark ? WHITE : [0, 0, 0], 0.045);
    ctx.fill();
    ctx.save();
    ctx.clip();
    // The water drains as the days pass.
    const surface = inner - (1 - state.fraction) * inner * 2;
    for (const back of [true, false]) {
      line(
        ctx,
        Array.from({ length: 95 }, (_, i) => {
          const x = (i / 94 - 0.5) * 0.95;
          return [s * x, surface + s * offset(x, back)];
        }),
      );
      if (!back) stroke(ctx, css(bright, dark ? 0.92 : 0.82), s * 0.019);
      ctx.lineTo(s * 0.475, inner + s * 0.02);
      ctx.lineTo(-s * 0.475, inner + s * 0.02);
      ctx.closePath();
      const stops = [
        [0, bright, dark ? 0.56 : 0.38],
        [0.5, base, dark ? 0.42 : 0.28],
        [1, base, dark ? 0.24 : 0.16],
      ];
      ctx.fillStyle = back
        ? css(base, dark ? 0.26 : 0.18)
        : gradient(ctx, [0, surface - s * amplitude, 0, inner], stops);
      ctx.fill();
    }
    ctx.clip();
    for (const [across, start, speed, size] of bubbles) {
      const rise = (start + time * speed) % 1;
      const x = (across - 0.5) * 0.91 * s + sin(time * 2.5 + start * 10) * s * 0.01;
      disc(ctx, x, inner - rise * (inner - surface - s * 0.02), s * size);
      ctx.fillStyle = css(glow, (1 - rise) * 0.35);
      ctx.fill();
    }
    ctx.restore();
  }

  const styles = {
    kineticWedges: { draw: kineticWedges },
    radialDotMatrix: { draw: radialDotMatrix },
    liquidRibbon: { draw: liquidRibbon },
    harmonicHalo: { draw: harmonicHalo },
    liquidReservoir: { draw: liquidReservoir },
  };

  // The days left until the next shot.
  function readout(ctx, { fraction, side, dark }) {
    const size = side * 0.335;
    const left = String(DAYS - floor(fraction * DAYS + 1e-6));
    ctx.setTransform(1, 0, 0, 1, ctx.canvas.width / 2, ctx.canvas.height / 2 + size * 0.36);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    // The app’s rounded bold numeral, which only Safari has as a font.
    ctx.fillStyle = ctx.strokeStyle = css(dark ? hex(0xf5f3ef) : hex(0x111114));
    ctx.lineWidth = size * 0.045;
    ctx.lineJoin = 'round';
    ctx.fillText(left, 0, 0);
    ctx.strokeText(left, 0, 0);
  }

  // Put moving rings over their pictures. The pictures stay for Reduce Motion, and wherever a ring
  // cannot be drawn.
  function play(rings, toggle) {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const night = matchMedia('(prefers-color-scheme: dark)');
    const playLabel = toggle.getAttribute('aria-label');
    const visible = new Set();
    let stopped = false;
    let frame = 0;
    let last = 0;
    let beat = 0;

    const drawable = ({ name }) => styles[name].ready?.() ?? true;
    rings = rings.filter(drawable);
    if (!rings.length) return;
    const seen = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const ring = rings.find(({ host }) => host === target);
        visible[isIntersecting ? 'add' : 'delete'](ring);
      }
      sync();
    });
    const sized = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        const ring = rings.find(({ canvas }) => canvas === target);
        const size = round(target.clientWidth * min(devicePixelRatio, 3));
        if (target.width !== size) Object.assign(target, { width: size, height: size });
        ring.points = target.clientWidth * ring.scale;
        if (size) render(ring);
      }
    });
    // `fraction` is how much of the time between shots has passed.
    function render({ name, context: ctx, tint, scale, fraction, time, points, numeral, ...ring }) {
      // A browser can take its WebGL context back at any time.
      if (!drawable({ name })) return ring.host.classList.remove('live');
      const dark = ring.dark ?? night.matches;
      const { width, height } = ctx.canvas;
      const side = width * scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      styles[name].draw(ctx, side, { time, points, fraction, palette: palette(tint, dark) });
      if (numeral) readout(ctx, { fraction, side, dark });
    }
    function tick(now) {
      const step = min(0.1, (now - last) / 1000);
      last = now;
      beat++;
      for (const ring of visible) {
        ring.time += step;
        if (!ring.small || (beat + rings.indexOf(ring)) % 2) render(ring);
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      const moving = !still.matches && !stopped;
      toggle.hidden = still.matches;
      toggle.classList.toggle('playing', moving);
      toggle.setAttribute('aria-label', moving ? toggle.dataset.pause : playLabel);
      for (const ring of rings)
        ring.host.classList.toggle('live', !still.matches && drawable(ring));
      const run = moving && visible.size > 0;
      if (run && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else if (!run) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    }

    for (const ring of rings) {
      ring.time = 0;
      ring.canvas = document.createElement('canvas');
      ring.canvas.setAttribute('aria-hidden', 'true');
      ring.context = ring.canvas.getContext('2d');
      ring.host.append(ring.canvas);
      sized.observe(ring.canvas);
      seen.observe(ring.host);
    }
    toggle.addEventListener('click', () => {
      stopped = !stopped;
      sync();
    });
    still.addEventListener('change', sync);
    night.addEventListener('change', () => rings.forEach(render));
    sync();
  }

  const samples = [...document.querySelectorAll('.dial-ring-samples [data-ring]')];
  const looks = {
    kineticWedges: { tint: 0x14b8a6, fraction: 5 / 7 },
    radialDotMatrix: { tint: 0xff9500, fraction: 6 / 7 },
    liquidRibbon: { tint: 0xd74455, fraction: 0.75 },
    harmonicHalo: { tint: 0xaf52de, fraction: 0.63 },
    liquidReservoir: { tint: 0x2f80ed, fraction: 0.43 },
  };
  if (samples.length)
    play(
      samples.map((host) => ({
        host,
        name: host.dataset.ring,
        ...looks[host.dataset.ring],
        dark: true,
        scale: 1 / 1.12,
      })),
      document.querySelector('.ring-toggle'),
    );

  return { styles, play, css, hex, smooth, disc, line, stroke };
})();
