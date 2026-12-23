// Dial’s countdown rings, drawn the way the app draws them. The five free rings live here.
// The gallery page adds the Dial Pro rings from dial-rings-pro.js. Geometry, timing and colors
// follow DialRingCanvasDrawers.swift, so a change there needs the same change here.
window.dialRings = (() => {
  const { PI, sin, cos, min, max, floor, ceil, round, abs, exp } = Math;
  const TAU = PI * 2;
  const TOP = -PI / 2;
  const unit = (x) => min(1, max(0, x));
  const mix = (a, b, t) => (t === 1 ? b : a + (b - a) * t);
  const smooth = (x) => unit(x) ** 2 * (3 - 2 * unit(x));
  const easeOut = (x) => 1 - (1 - unit(x)) ** 3;
  const easeInOut = (x) => {
    const t = unit(x);
    return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
  };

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

  // Composite a group as one image, so its opacity and shadow apply to the whole group.
  const spare = [];
  function layer(ctx, { alpha = 1, shadow, blur = 0 }, paint) {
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
    ctx.globalAlpha *= alpha;
    if (shadow) {
      ctx.shadowColor = shadow;
      ctx.shadowBlur = blur * 2;
    }
    ctx.drawImage(sheet.canvas, 0, 0);
    ctx.restore();
    spare.push(sheet);
  }

  // How a ring moves from the old cycle to the new one after a shot is logged.
  function transition({ fraction, reset, from }) {
    const live = reset >= 0 && reset < 1 && from !== fraction;
    const start = live ? from : fraction;
    const phase = live ? reset : 0;
    const sweep = unit((phase - 0.09) / 0.82);
    const progress = easeInOut(sweep);
    const erase = start === 1 && fraction === 0;
    const arcStart = erase ? progress : 0;
    const arcEnd = erase ? 1 : mix(start, fraction, progress);
    const fades = min(start, fraction) === 0 && max(start, fraction) > 0;
    return {
      from: start,
      to: fraction,
      phase,
      sweep,
      progress,
      erase,
      arcStart,
      arcEnd,
      pulse: sin(PI * unit(phase / 0.18) * 0.5),
      forward: fraction >= start || erase,
      opacity: fades ? unit((arcEnd - arcStart) / min(0.045, max(start, fraction))) : 1,
    };
  }

  function liquidRibbon(ctx, s, state) {
    const { base, bright, track, dark } = state.palette;
    const { time } = state;
    const r = s * 0.405;
    const width = s * 0.088;
    const move = transition(state);
    const start = TOP + move.arcStart * TAU;
    const total = (move.arcEnd - move.arcStart) * TAU;
    const wave = (offset) =>
      Array.from({ length: 85 }, (_, i) => {
        const u = i / 84;
        const rad = r + offset(u) * s * sin(u * PI);
        return [cos(start + u * total) * rad, sin(start + u * total) * rad];
      });
    disc(ctx, 0, 0, r);
    stroke(ctx, css(track), width);
    if (total > 0) {
      const shadow = dark ? css(base, 0.55) : undefined;
      layer(ctx, { alpha: move.opacity, shadow, blur: s * 0.03 }, (sheet) => {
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
    }
    // The drop that runs ahead of the ribbon.
    const shown = (f) => (f > 0.04 && f < 0.94 ? 1 : 0);
    const opacity = mix(shown(move.from), shown(move.to), move.progress);
    if (opacity > 0) {
      const bob = (sin(time * 3.4) + 1) / 2;
      const angle = start + total + 0.13 + bob * 0.04;
      disc(ctx, cos(angle) * r, sin(angle) * r, width * (0.26 - bob * 0.05));
      ctx.fillStyle = css(bright, 0.85 * opacity);
      ctx.fill();
    }
    const ripple = (1 - move.sweep) * 0.65 * move.pulse;
    if (ripple > 0) {
      disc(ctx, 0, 0, r * (0.76 + easeOut(move.sweep) * 0.46));
      stroke(ctx, css(bright, ripple), s * 0.015);
    }
  }

  function kineticWedges(ctx, s, state) {
    const { base, bright, track, dark } = state.palette;
    const r = s * 0.405;
    const width = s * 0.094;
    const count = state.days;
    const step = TAU / count;
    const gap = min(0.095, step * 0.12);
    const span = step - gap;
    const move = transition(state);
    const first = floor(min(move.from, move.to) * count);
    const steps = ceil(max(move.from, move.to) * count) - 1 - first;
    for (let i = 0; i < count; i++) {
      const before = unit(move.from * count - i);
      const after = unit(move.to * count - i);
      const order = move.forward ? i - first : first + steps - i;
      const delay = steps > 0 ? (order * 0.576) / steps : 0;
      const local =
        before === after ? 0 : unit((move.phase - 0.04 - delay) / (steps > 0 ? 0.34 : 0.916));
      const progress = easeInOut(local);
      const start = move.erase ? progress : 0;
      const end = move.erase ? before : mix(before, after, progress);
      const pulse = sin(PI * local);
      const offset = pulse * s * 0.016;
      const angle = TOP + i * step + gap / 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + offset * 0.45, angle, angle + span);
      stroke(ctx, css(track), width);
      if (end <= start) continue;
      ctx.save();
      if (dark && pulse > 0.001) {
        ctx.shadowColor = css(base, 0.5 * pulse);
        ctx.shadowBlur = s * 0.038;
      }
      ctx.beginPath();
      ctx.arc(0, 0, r + offset, angle + start * span, angle + end * span);
      const alpha = mix(1 - (0.16 * i) / count, 1, pulse);
      stroke(ctx, css(blend(base, bright, pulse), alpha), width * (1 - start * 0.28));
      ctx.restore();
    }
  }

  function harmonicHalo(ctx, s, state) {
    const { base, bright, track, dark } = state.palette;
    const { time } = state;
    const radius = s * 0.395;
    const move = transition(state);
    const amplitude = 1 + 0.65 * sin(PI * move.phase);
    const echo = easeOut(move.sweep);
    const loop = (count, offset, start = 0, span = 1) =>
      Array.from({ length: count + 1 }, (_, i) => {
        const theta = TOP + (start + (i / count) * span) * TAU;
        const rad = radius + offset(theta) * s;
        return [cos(theta) * rad, sin(theta) * rad];
      });
    disc(ctx, 0, 0, radius);
    stroke(ctx, css(track), s * 0.036);
    if (move.pulse > 0 && echo < 1) {
      line(
        ctx,
        loop(96, (a) => echo * 0.095 + sin(a * 3 + time * 3.2) * 0.012 * (1 - echo)),
      );
      ctx.closePath();
      const alpha = (1 - echo) * 0.65 * move.pulse;
      stroke(ctx, css(bright, alpha), s * 0.018 * (1 - echo * 0.7));
    }
    const strands = [
      [3, 1, 0.02, 0.24, 0.015, base],
      [5, -1.35, 0.014, 0.36, 0.011, base],
      [4, 0.65, 0.011, 0.54, 0.0095, bright],
    ];
    strands.forEach(([freq, phase, amp, alpha, width, color], i) => {
      line(
        ctx,
        loop(128, (a) => sin(a * freq + time * 1.35 * phase + i) * amp * amplitude),
      );
      ctx.closePath();
      stroke(ctx, css(color, alpha), s * width);
    });
    const span = move.arcEnd - move.arcStart;
    if (span <= 0) return;
    const shadow = dark ? css(base, 0.65) : undefined;
    layer(ctx, { alpha: move.opacity, shadow, blur: s * 0.0225 }, (sheet) => {
      const wave = (a) => sin(a * 3 + time * 1.35) * 0.014 * amplitude;
      line(sheet, loop(max(1, ceil(128 * span)), wave, move.arcStart, span));
      stroke(sheet, css(base), s * 0.044, 'round');
    });
  }

  function radialDotMatrix(ctx, s, state) {
    const { base, bright, off } = state.palette;
    const columns = 28;
    const move = transition(state);
    const initial = round(move.from * columns);
    const final = round(move.to * columns);
    const low = min(initial, final);
    const high = max(initial, final);
    const lead = (column, count) => (column === count - 1 ? 1 : 0);
    const fade = (column, count) => 1 - (0.5 * (count - column - 1)) / max(6, count);
    for (let column = 0; column < columns; column++) {
      const angle = TOP + (column / columns) * TAU;
      const changed = column >= low && column < high;
      const order = move.forward ? column - low : high - 1 - column;
      const tail = changed
        ? fade(column, high)
        : mix(fade(column, initial), fade(column, final), move.progress);
      const head = changed
        ? lead(column, high)
        : mix(lead(column, initial), lead(column, final), move.progress);
      [0.355, 0.405, 0.455].forEach((radius, row) => {
        const delay = (order / max(1, high - low)) * 0.45 + row * 0.14;
        const local = changed ? unit((move.phase - delay) / 0.27) : 0;
        const wave = sin(PI * local);
        let unlit = column >= high ? 1 : 0;
        if (changed)
          unlit = final < initial ? easeInOut((local - 0.44) / 0.56) : 1 - easeInOut(local / 0.56);
        const x = cos(angle) * radius * s;
        const y = sin(angle) * radius * s;
        const small = s * 0.00775;
        if (unlit > 0) {
          disc(ctx, x, y, small);
          ctx.fillStyle = css(off, 0.14 * unlit);
          ctx.fill();
        }
        if (unlit >= 1) return;
        const shimmer = 0.8 + 0.2 * sin(state.time * 3.6 - column * 0.32 - row * 0.8);
        const glow = max(head, wave);
        const size = mix(0.011 + tail * 0.0055, 0.0175, head) + wave * 0.011;
        disc(ctx, x, y, mix(s * size, small, unlit));
        ctx.fillStyle = css(blend(base, bright, glow), min(1, tail * shimmer + glow) * (1 - unlit));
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
    const { from, to, phase } = transition(state);
    const change = to - from;
    const level = mix(from, to, smooth(change > 0 ? (phase - 0.15) / 0.78 : phase));
    const flow = smooth(phase / 0.1) * smooth((0.87 - phase) / 0.21) * smooth(change * 5);
    const contact = flow * smooth((phase - 0.15) / 0.09);
    const amplitude = 0.022 * min(1, level * 12, (1 - level) * 12) * (1 - 0.9 * contact);
    const offset = (x, back) => {
      const angle = ((x + 0.475) / 0.95) * TAU;
      const wave = back ? 0.85 * sin(1.1 * angle - 2.1 * time) : sin(angle + 2.75 * time);
      const surface = wave * amplitude - (back ? 0.008 : 0);
      if (contact <= 0) return surface;
      const distance = abs(x) * 200;
      const dimple = 0.012 * exp((-distance * distance) / 70);
      const ripple = 0.004 * cos(0.19 * distance - 26 * phase) * exp(-distance / 38);
      return surface + contact * (dimple + ripple);
    };
    disc(ctx, 0, 0, inner);
    ctx.fillStyle = css(dark ? WHITE : [0, 0, 0], 0.045);
    ctx.fill();
    if (level <= 0 && flow <= 0) return;
    ctx.save();
    ctx.clip();
    const surface = inner - level * inner * 2;
    const hit = surface + s * offset(0, false);
    if (flow > 0) {
      const top = -s / 2;
      const distance = (hit - top + 0.025 * s) * unit(phase / 0.15) ** 1.6;
      const width = 0.034 * s * flow;
      const tip = width / (1 + (1.8 * distance) / s) ** 0.34;
      const middle = tip + 0.22 * (width - tip);
      const end = top + distance;
      const shade = dark ? [0, 0, 0] : WHITE;
      ctx.beginPath();
      ctx.moveTo(-width, top);
      ctx.quadraticCurveTo(-middle, top + distance / 2, -tip, end);
      ctx.arc(0, end, tip, PI, 0, true);
      ctx.quadraticCurveTo(middle, top + distance / 2, width, top);
      ctx.closePath();
      const stops = [
        [0, 0.34],
        [0.22, 0.1],
        [0.5, 0.28],
        [0.8, 0.14],
        [1, 0.45],
      ].map(([at, amount]) => [at, blend(base, shade, amount)]);
      ctx.fillStyle = gradient(ctx, [-width, top, width, top], stops);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-width * 0.6, top);
      ctx.quadraticCurveTo(-middle * 0.6, top + distance / 2, -tip * 0.6, end);
      stroke(ctx, css(glow, 0.42), s * 0.00625 * flow);
    }
    if (level > 0) {
      for (const back of [true, false]) {
        line(
          ctx,
          Array.from({ length: 95 }, (_, i) => {
            const x = (i / 94 - 0.5) * 0.95;
            return [s * x, surface + s * offset(x, back)];
          }),
        );
        if (!back && level < 1) stroke(ctx, css(bright, dark ? 0.92 : 0.82), s * 0.019);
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
      if (level > 0.14) {
        ctx.save();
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
    }
    for (let i = 0; i < 2 && contact > 0; i++) {
      const spread = ((phase - 0.15) * 2.7 + i * 0.5) % 1;
      ctx.beginPath();
      ctx.ellipse(
        0,
        hit + s * 0.005,
        s * (0.025 + spread * 0.1),
        s * (0.005 + spread * 0.01),
        0,
        0,
        TAU,
      );
      stroke(ctx, css(glow, 0.4 * contact * sin(PI * spread)), s * 0.00625);
    }
    ctx.restore();
  }

  const styles = {
    kineticWedges: { draw: kineticWedges, reset: 1.55 },
    radialDotMatrix: { draw: radialDotMatrix, reset: 1.55 },
    liquidRibbon: { draw: liquidRibbon, reset: 1.55 },
    harmonicHalo: { draw: harmonicHalo, reset: 1.55 },
    liquidReservoir: { draw: liquidReservoir, reset: 1.55, drains: true },
  };

  // `elapsed` runs from 0, just after a shot, to 1, when the next one is due.
  function paint(ctx, name, { elapsed, from, reset, time, tint, dark, days, side, points }) {
    const { draw, drains } = styles[name];
    const fill = (value) => (drains ? 1 - value : value < 0.001 ? 0 : value);
    const { width, height } = ctx.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    draw(ctx, side, {
      time,
      reset,
      days,
      points,
      fraction: fill(elapsed),
      from: fill(from ?? elapsed),
      palette: palette(tint, dark),
    });
  }

  // A shot a week, sped up. The ring fills to the sample day, runs to the day the next shot is
  // due, plays the app’s reset as that shot is logged, and starts the next week.
  const WEEK = 9;
  function week(t, { sample, due, intro, rest, reset, drains }) {
    const start = drains ? 1 : 0;
    if (intro) {
      if (t < 0) return { elapsed: start };
      if (t < reset) return { elapsed: sample, from: start, reset: t / reset };
      t -= reset;
    }
    const lead = rest + (due - sample) * WEEK;
    if (t < lead) return { elapsed: max(sample, sample + (t - rest) / WEEK) };
    t = (t - lead) % (reset + 0.7 + due * WEEK + rest);
    if (t < 0.5 && due === 1) return { elapsed: 1 };
    if (due === 1) t -= 0.5;
    if (t < reset) return { elapsed: 0, from: due, reset: t / reset };
    return { elapsed: min(due, max(0, (t - reset - 0.7) / WEEK)) };
  }

  // The days left, sliding over when the shot is logged.
  function readout(ctx, name, { elapsed, from, reset }, { days, side, dark }) {
    const left = (at) => String(max(1, days - floor(at * days + 1e-6)));
    const size = side * 0.335;
    ctx.setTransform(1, 0, 0, 1, ctx.canvas.width / 2, ctx.canvas.height / 2 + size * 0.36);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    // The app’s rounded bold numeral, which only Safari has as a font.
    ctx.fillStyle = ctx.strokeStyle = css(dark ? hex(0xf5f3ef) : hex(0x111114));
    ctx.lineWidth = size * 0.045;
    ctx.lineJoin = 'round';
    const write = (text, y) => {
      ctx.fillText(text, 0, y);
      ctx.strokeText(text, 0, y);
    };
    const length = styles[name].reset;
    const since = reset === undefined ? length : reset * length;
    const slide =
      length === 1.95 ? Number(reset === undefined || reset >= 0.4) : unit((since - 0.41) / 0.35);
    if (slide >= 1) return write(left(elapsed), 0);
    const travel = size * 1.25;
    ctx.beginPath();
    ctx.rect(-side / 2, -size * 0.36 - travel / 2, side, travel);
    ctx.save();
    ctx.clip();
    write(left(from), travel * smooth(slide));
    write(left(elapsed), travel * (smooth(slide) - 1));
    ctx.restore();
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

    rings = rings.filter(({ name }) => styles[name].ready?.() ?? true);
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
    function render(ring) {
      const { name, tint, scale, days = 7, time, points } = ring;
      const dark = ring.dark ?? night.matches;
      const side = ring.context.canvas.width * scale;
      const moment = ring.ambient
        ? { elapsed: ring.sample }
        : week(time - (ring.delay ?? 0), { ...styles[name], ...ring });
      paint(ring.context, name, { ...moment, time, tint, dark, days, side, points });
      if (ring.numeral) readout(ring.context, name, moment, { days, side, dark });
    }
    function tick(now) {
      const step = min(0.1, (now - last) / 1000);
      last = now;
      beat++;
      for (const ring of visible) {
        ring.time += step;
        if (!ring.ambient || (beat + rings.indexOf(ring)) % 2) render(ring);
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      const moving = !still.matches && !stopped;
      toggle.hidden = still.matches;
      toggle.classList.toggle('playing', moving);
      toggle.setAttribute('aria-label', moving ? toggle.dataset.pause : playLabel);
      for (const { host } of rings) host.classList.toggle('live', !still.matches);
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
    kineticWedges: { tint: 0x14b8a6, sample: 5 / 7 },
    radialDotMatrix: { tint: 0xff9500, sample: 6 / 7 },
    liquidRibbon: { tint: 0xd74455, sample: 0.75 },
    harmonicHalo: { tint: 0xaf52de, sample: 0.63 },
    liquidReservoir: { tint: 0x2f80ed, sample: 0.43 },
  };
  if (samples.length)
    play(
      samples.map((host, i) => ({
        host,
        name: host.dataset.ring,
        ...looks[host.dataset.ring],
        dark: true,
        due: 1,
        intro: true,
        rest: 1.4,
        delay: 0.35 + i * 0.16,
        scale: 1 / 1.12,
      })),
      document.querySelector('.ring-toggle'),
    );

  return { styles, play, css, hex, smooth, easeInOut, disc, line, stroke, layer };
})();
