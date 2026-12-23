// The eight Dial Pro rings, for the ring gallery. Bloom, Frost and Dunes are drawn like the
// app’s NatureRing. Mercury, Tide, Prism, Loom and Ember run the app’s own shader, DialRing.metal,
// as WebGL.
(() => {
  const {
    styles,
    play,
    css,
    hex,
    smooth: ease,
    easeInOut,
    disc,
    line,
    stroke,
    layer,
  } = window.dialRings;
  const { PI, sin, cos, min, max, floor, abs, exp, sqrt, hypot } = Math;
  const TAU = PI * 2;
  const TOP = -PI / 2;
  const R = 148;
  const WHITE = [255, 255, 255];
  const fraction = (x) => x - floor(x);
  const random = (i) => fraction(sin(i * 43.23 + 9) * 9823);
  const float = (...color) => color.map((c) => c * 255);
  const polar = (angle, radius) => [radius * cos(angle), radius * sin(angle)];
  const evenly = (colors) =>
    colors.map((color, i) => [i / (colors.length - 1), ...(color[1]?.length ? color : [color])]);

  function shade(fill, stops) {
    for (const [at, color, alpha] of stops) fill.addColorStop(at, css(color, alpha));
    return fill;
  }
  const conic = (ctx, colors) => shade(ctx.createConicGradient(TOP, 0, 0), evenly(colors));
  const linear = (ctx, ends, colors) => shade(ctx.createLinearGradient(...ends), evenly(colors));
  function glow(ctx, x, y, radius, color, alpha, edge = color) {
    disc(ctx, x, y, radius);
    ctx.fillStyle = shade(ctx.createRadialGradient(x, y, 0, x, y, radius), [
      [0, color, alpha],
      [1, edge, 0],
    ]);
    ctx.fill();
  }
  function within(ctx, paint) {
    ctx.save();
    paint();
    ctx.restore();
  }

  // Every nature ring draws in the same 148-point circle. A reset fades the old cycle out, plays
  // the moment and fades the new cycle in.
  const nature = (track, draw, moment) => (ctx, side, state) => {
    const compact = state.points < 108;
    const scale = side / (compact ? 345 : 362);
    ctx.scale(scale, scale);
    const [color, width] = track(state.palette);
    disc(ctx, 0, 0, R);
    stroke(ctx, css(color), max(width, 1 / scale));
    const { reset } = state;
    const options = { time: state.time, compact, dark: state.palette.dark };
    if (!(reset >= 0 && reset < 1)) {
      if (state.fraction > 0) draw(ctx, state.fraction, options);
      return;
    }
    if (reset < 0.32 && state.from > 0)
      layer(ctx, { alpha: 1 - easeInOut((reset - 0.09) / 0.23) }, (sheet) =>
        draw(sheet, state.from, options),
      );
    if (reset > 0.7 && state.fraction > 0)
      layer(ctx, { alpha: easeInOut((reset - 0.7) / 0.3) }, (sheet) =>
        draw(sheet, state.fraction, options),
      );
    moment(ctx, state.from, reset, options);
  };

  const leaf = new Path2D('M0 0Q7 -12 28 -4Q15 8 0 0');
  const petal = new Path2D('M-1 0C4 -5 14 -18 25 -10Q30 -5 26 0Q32 9 21 12C11 14 4 4 -1 0');
  const heart = new Path2D('M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0');
  const veins = new Path2D('M0 0Q11 -2 27 -4');
  for (let x = 3; x <= 18; x += 3)
    for (const side of [-1, 1]) {
      veins.moveTo(x, x * -0.18);
      veins.lineTo(x + 6, x * -0.18 + side * 3.4 * sin((x / 24) * PI) - 0.8);
    }
  const ribs = new Path2D();
  for (let h = -3; h <= 3; h++) {
    ribs.moveTo(2, 0);
    ribs.quadraticCurveTo(13, h * 1.2, 24 - abs(h) * 1.6, h * 3.2);
  }
  const pollen = new Path2D();
  const filaments = new Path2D();
  for (let i = 0; i < 23; i++) {
    const [x, y] = polar(i * 2.4, 2 + 7 * sqrt(i / 23));
    pollen.moveTo(x + 1, y);
    pollen.arc(x, y, 1, 0, TAU);
    filaments.moveTo(0, 0);
    filaments.lineTo(x, y);
  }
  const leaves = [
    [0x8cbb80, 0x388461, 0x123e32],
    [0xd2d77c, 0x729746, 0x123e32],
  ].map((tones) => tones.map(hex));
  const petals = [
    [0x811535, 0xd73769, 0xfc8baa, 0xffdee0],
    [0x811535, 0xf56878, 0xffb292, 0xfff2d7],
  ].map((tones) => tones.map(hex));
  const outline = (ctx, path, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  };

  function drawLeaf(ctx, radius, angle, seed, { compact, dark }) {
    if (radius <= 0.12) return;
    within(ctx, () => {
      ctx.rotate(angle);
      ctx.scale(radius / 28, radius / 28);
      ctx.fillStyle = linear(ctx, [0, -7, 1, 4], leaves[seed % 3 ? 0 : 1]);
      ctx.fill(leaf);
      if (!compact) outline(ctx, veins, css(dark ? [255, 214, 0] : [255, 204, 0], 0.38), 0.45);
    });
  }
  function drawPetal(ctx, seed, { compact }) {
    ctx.fillStyle = linear(ctx, [0, 0, 28, -4], petals[seed % 3 ? 0 : 1]);
    ctx.fill(petal);
    if (compact) return;
    outline(ctx, petal, css(WHITE, 0.52), 0.45);
    outline(ctx, ribs, css(WHITE, 0.32), 0.46);
  }
  function drawFlower(ctx, radius, angle, seed, options) {
    if (radius <= 0.12) return;
    within(ctx, () => {
      ctx.rotate(angle);
      ctx.scale(radius / 28, radius / 28);
      for (let i = 0; i < 5; i++)
        within(ctx, () => {
          ctx.rotate((i * TAU) / 5 + 0.14 * random(seed + i));
          ctx.scale(0.9 + 0.15 * random(seed + i), 0.86 + 0.18 * random(seed - i));
          drawPetal(ctx, seed, options);
        });
      ctx.fillStyle = css(options.dark ? [255, 146, 48] : [255, 141, 40]);
      ctx.fill(heart);
      if (options.compact) return;
      outline(ctx, filaments, css(WHITE, 0.86), 0.57);
      ctx.fillStyle = css(options.dark ? [255, 214, 0] : [255, 204, 0]);
      ctx.fill(pollen);
    });
  }
  function vine(ctx, grown, options) {
    const { time, compact } = options;
    ctx.beginPath();
    ctx.arc(0, 0, R, TOP, TOP + grown * TAU);
    const stem = [0x267361, 0x9dd489, 0x439683, 0xffda91].map(hex);
    stroke(ctx, conic(ctx, stem), compact ? 5 : 2);
    const count = compact ? 29 : 57;
    for (let i = 0; i < count && i / count < grown; i++)
      within(ctx, () => {
        const at = i / count;
        ctx.rotate(at * TAU);
        ctx.translate(0, -R);
        const growth = ease(((grown - at) * R * TAU) / 23);
        const sign = i % 2 ? 1 : -1;
        const angle = sign * (0.7 + random(i) * 0.87 + 0.07 * sin(i + time * 1.7));
        const length = growth * (14 + 13 * random(i + 8));
        const [x, y] = polar(angle, length);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(x * 0.23, y * 0.76, x, y);
        stroke(ctx, css(float(0.45, 0.59, 0.32)), compact ? 2 : 0.94);
        ctx.translate(x * 0.32, y * 0.5);
        drawLeaf(ctx, length * 0.74, angle + sign * 0.89, i, options);
        drawLeaf(ctx, length * 0.67, angle - sign * 0.86, i + 4, options);
        ctx.translate(x * 0.68, y * 0.5);
        if (i % 3 === 1 || i % 7 === 0) {
          const radius = growth * (7 + 7 * random(i + 19));
          drawFlower(ctx, radius, i + 0.06 * sin(time + i), i, options);
        } else drawLeaf(ctx, length * 0.59, angle, i, options);
      });
    ctx.rotate(grown * TAU);
    ctx.translate(0, -R);
    drawFlower(ctx, 17 * ease((grown * R * TAU) / 32), 0.12 * sin(time), 4, options);
  }
  function scatter(ctx, grown, progress, options) {
    glow(ctx, 0, 0, 132, float(1, 0.68, 0.74), 0.33 * exp(-(((progress - 0.39) / 0.14) ** 2)));
    for (let i = 0; i < (options.compact ? 82 : 208); i++) {
      const seed = random(i + 113);
      const depth = random(i + 311);
      const phase = (progress - seed * 0.15) / (0.78 + 0.07 * depth);
      if (phase <= 0 || phase >= 1) continue;
      const entry = ease(phase / 0.15);
      const approach = ease(phase / 0.52);
      const leave = ease((phase - 0.32) / 0.68);
      const angle = TAU * grown * random(i + 18) + phase * (1.35 + depth * 1.3);
      const radius = (R + 24 * (random(i + 82) - 0.5)) * (1 - approach);
      const spread = (i % 4 ? 53 : 102) * sqrt(random(i + 23)) * approach;
      const spin = i * 2.4 + phase * 1.9;
      const drift = (30 + 134 * random(i + 64)) * leave;
      const x = sin(angle) * radius + cos(spin) * spread + sin(spin + 0.7) * drift + leave * 30;
      const y = -cos(angle) * radius + sin(spin) * spread - cos(spin + 0.7) * drift + leave * 97;
      const fade = 1 - ease((phase - 0.56) / 0.44);
      const opacity = entry * fade * min(1, (208 - hypot(x, y)) / 27);
      if (opacity <= 0.01) continue;
      const size = ((9 + depth * 17) * entry * (1 - 0.43 * leave)) / 28;
      within(ctx, () => {
        ctx.globalAlpha *= opacity;
        ctx.translate(x, y);
        ctx.rotate(i + phase * (3 + seed * 5));
        ctx.scale(size, size * (0.22 + 0.78 * abs(cos(i + phase * 8))));
        ctx.translate(-14, 0);
        drawPetal(ctx, i, options);
      });
    }
  }

  const DAY = 17;
  const ice = float(0.63, 0.9, 1);
  const deep = float(0.14, 0.33, 0.49);
  const cobalt = float(0.07, 0.33, 0.73);
  const glacier = float(0.01, 0.59, 0.73);
  const facets = new Path2D();
  for (let i = 0; i < 46; i++) {
    const edge = (n) => ((n + 0.6 * random(n % 46)) * TAU) / 46;
    const [start, end] = [edge(i), edge(i + 1)];
    const outer = i % 2 ? -1 : 1;
    facets.moveTo(...polar(start, R + outer * 10));
    facets.lineTo(...polar(end, R + outer * 10));
    facets.lineTo(
      ...polar(start + (end - start) * random(i + 5), R - outer * (3 + 6 * random(i + 7))),
    );
    facets.closePath();
  }
  function flake(ctx, radius, angle, bold, color = WHITE) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const theta = angle + (TAU * i) / 6;
      ctx.moveTo(0, 0);
      ctx.lineTo(...polar(theta, radius));
      for (const level of bold ? [0.48] : [0.43, 0.7])
        for (const side of [-0.22, 0.22]) {
          const [x, y] = polar(theta, radius * (level + 0.19));
          ctx.moveTo(...polar(theta, radius * level));
          ctx.lineTo(x - sin(theta) * side * radius, y + cos(theta) * side * radius);
        }
    }
    if (bold) stroke(ctx, css(color), radius * 0.17, 'round');
    else stroke(ctx, css(WHITE, 0.94), 0.57 + radius * 0.05);
  }
  function sprig(ctx, length, i, time, compact) {
    const x = -length * (0.18 + 0.64 * random(i + 2));
    const y = i % 2 ? length : -length;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    for (const h of [0.33, 0.62])
      for (const side of [-0.25, 0.25]) {
        ctx.moveTo(x * h, y * h);
        ctx.lineTo(x * (h + 0.27) + side * length, y * (h + 0.27));
      }
    stroke(ctx, css(ice, 0.36 + 0.5 * cos(time * 1.7 + i) ** 6), compact ? 1.9 : 0.9);
    if (!compact && i % 7 === 0) flake(ctx, length * 0.32, i + time * 0.09);
  }
  function frostNight(ctx, grown, { time, compact }) {
    const end = TOP + grown * TAU;
    const arc = () => {
      ctx.beginPath();
      ctx.arc(0, 0, R, TOP, end);
    };
    arc();
    stroke(ctx, css(ice, 0.12), 10);
    const rim = [float(0.27, 0.55, 0.74), ice, [60, 211, 254], WHITE];
    stroke(ctx, conic(ctx, rim), compact ? 7 : 4, 'round');
    const count = compact ? 66 : 180;
    for (let i = 0; i < count; i++) {
      const theta = (i * TAU) / count + 0.02 * random(i) + TOP;
      if (theta >= end) break;
      const length = (7 + 20 * random(i + 11) ** 3) * ease(((end - theta) * R) / 12);
      within(ctx, () => {
        ctx.rotate(theta - TOP);
        ctx.translate(0, -R);
        sprig(ctx, length, i, time, compact);
      });
    }
    ctx.translate(...polar(end, R));
    glow(ctx, 0, 0, 45, ice, 0.5);
    flake(ctx, (compact ? 16 : 11) * ease(grown * 26), time * 0.24);
    disc(ctx, 0, 0, 2);
    ctx.fillStyle = css(WHITE);
    ctx.fill();
  }
  function frostDay(ctx, grown, { time, compact }) {
    const end = TOP + grown * TAU;
    const arc = () => {
      ctx.beginPath();
      ctx.arc(0, 0, R, TOP, end);
    };
    for (let i = 0; i < 16 && !compact; i++) {
      const theta = ((i + 0.25 + 0.5 * random(i)) * TAU) / 16 + TOP;
      if (theta >= end) break;
      const side = i % 2 ? 1 : -1;
      const size = (8 + 6 * random(i + 11)) * ease(((end - theta) * R) / 28);
      within(ctx, () => {
        ctx.rotate(theta - TOP);
        ctx.translate(0, -R + side * (DAY / 2 + size * 0.32));
        ctx.globalAlpha *= 0.54 + 0.22 * cos(time * 1.7 + i) ** 2;
        flake(ctx, size, i + time * 0.09, true, glacier);
        ctx.translate(-size * 1.24, -side * size * 0.14);
        flake(ctx, size * 0.52, i + 1, true, glacier);
      });
    }
    arc();
    const rim = [cobalt, glacier, float(0.16, 0.45, 0.87), glacier, cobalt];
    stroke(ctx, conic(ctx, rim), DAY, 'round');
    if (!compact) {
      within(ctx, () => {
        ctx.beginPath();
        ctx.arc(0, 0, R + DAY / 2, TOP, end);
        ctx.arc(...polar(end, R), DAY / 2, end, end + PI);
        ctx.arc(0, 0, R - DAY / 2, end, TOP, true);
        ctx.arc(0, -R, DAY / 2, TOP + PI, TOP + TAU);
        ctx.clip();
        ctx.fillStyle = css(ice, 0.28);
        ctx.fill(facets);
      });
      arc();
      const bevel = ctx.createRadialGradient(0, 0, R - DAY / 2, 0, 0, R + DAY / 2);
      const stops = [
        [0, deep, 0.48],
        [0.13, ice, 0.42],
        [0.25, ice, 0],
        [0.6, ice, 0.18],
        [0.76, WHITE, 0.52],
        [0.83, ice, 0.12],
        [1, deep, 0.42],
      ];
      stroke(ctx, shade(bevel, stops), DAY, 'round');
    }
    ctx.translate(...polar(end, R));
    const radius = DAY / 2 + (compact ? 13 : 10) * ease(grown * 26);
    disc(ctx, 0, 0, radius);
    ctx.fillStyle = linear(ctx, [0, -radius, 0, radius], [cobalt, deep]);
    ctx.fill();
    stroke(ctx, css(WHITE), 2.2);
    flake(ctx, radius * 0.7, time * 0.24, true);
  }
  function shatter(ctx, grown, phase, { compact }) {
    disc(ctx, 0, 0, R);
    stroke(ctx, css(ice, 0.26 * exp(-(((phase - 0.46) / 0.055) ** 2))), 34);
    const count = compact ? 22 : 42;
    for (let i = 0; i < count; i++) within(ctx, () => shard(ctx, i, count, phase, compact));
    ctx.beginPath();
    for (let i = 0; i < (compact ? 64 : 350); i++) {
      const u = (phase - 0.38 - 0.18 * random(i)) / 0.44;
      if (u <= 0 || u >= 1) continue;
      const radius = R + u * (20 + 54 * random(i + 15));
      const [x, y] = polar(i * 2.4 + u * 0.08, radius);
      const size = (0.4 + 1.25 * random(i + 66)) * sin(u * PI) * ease((202 - radius) / 23);
      ctx.moveTo(x + size, y);
      ctx.arc(x, y, size, 0, TAU);
    }
    ctx.fillStyle = css(WHITE, 0.85);
    ctx.fill();
  }
  function shard(ctx, i, count, phase, compact) {
    const theta = (TAU * i) / count;
    const delay = 0.12 * random(i) + 0.05 * (1 + cos(theta * 3));
    const growth = ease((phase - delay) / 0.16);
    const t = max(0, (phase - 0.445 - 0.105 * random(i + 8)) / 0.44);
    if (growth <= 0 || t >= 0.91) return;
    const fly = t * (2 - t);
    const radius = 146 + (27 + 53 * random(i + 16)) * fly;
    const scale = (0.76 + 0.24 * growth) * (1 - 0.66 * t) * ease((211 - radius) / 32);
    if (scale <= 0) return;
    const [x, y] = polar(theta, radius);
    ctx.globalAlpha *= growth * (1 - ease((t - 0.17) / 0.74));
    ctx.translate(x, y + 16 * t * t);
    ctx.rotate((random(i + 43) - 0.5) * fly * 3.3);
    ctx.scale(scale * max(0.06, abs(cos(t * (2 + (i % 5))))), scale);
    const vertex = (item, level) => {
      const seed = (item % count) * 3 + level;
      const angle = (TAU * (item - 0.5 + (random(seed) - 0.5) * 0.76)) / count;
      const [px, py] = polar(angle, 134 + level * 12 + 3 * random(seed + 23));
      return [px - 146 * cos(theta), py - 146 * sin(theta)];
    };
    const corners = [
      [i, 0],
      [i, 1],
      [i, 2],
      [i + 1, 2],
      [i + 1, 1],
      [i + 1, 0],
    ].map((corner) => vertex(...corner));
    const face = () => {
      line(ctx, corners);
      ctx.closePath();
    };
    face();
    ctx.fillStyle = linear(ctx, [-12, -16, 12, 16], [WHITE, ice, deep, ice, WHITE]);
    ctx.fill();
    const crack = ease((phase - 0.39) / 0.09);
    stroke(ctx, css(WHITE, 0.21 + 0.79 * crack), 0.36 + 0.57 * crack);
    for (const n of [0, 2, 4]) {
      line(ctx, [[0, 0], corners[n], corners[n + 1]]);
      ctx.fillStyle = css(n === 2 ? deep : WHITE, 0.25);
      ctx.fill();
    }
    face();
    ctx.fillStyle = css(WHITE, 0.62 * exp(-(((sin(theta + phase * 6) - 0.5) / 0.18) ** 2)));
    ctx.fill();
    if (compact) return;
    ctx.beginPath();
    for (const [px, py] of corners) {
      ctx.moveTo(px, py);
      ctx.lineTo(px * 0.48, py * 0.62);
      ctx.lineTo(px * 0.25, py * 0.23);
    }
    stroke(ctx, css(WHITE, 0.56), 0.32);
  }

  const ROUND = TAU * R;
  const seeds = Array.from({ length: 2048 }, (_, i) => random(i));
  const sand = (distance, height = 0) => {
    const angle = distance / R;
    return [sin(angle) * (R + height), -cos(angle) * (R + height)];
  };
  const grain = (path, [x, y], r) => {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, TAU);
  };
  function dunes(ctx, grown, { time, compact }) {
    const end = grown * ROUND;
    const [x, y] = sand(end);
    const arc = () => {
      ctx.beginPath();
      ctx.arc(0, 0, R, TOP, TOP + end / R);
    };
    const tones = [0xae481d, 0xffad46, 0xf68230, 0xffe498].map(hex);
    for (const [width, alpha] of [
      [31, 0.06],
      [21, 0.14],
      [6, 1],
    ])
      within(ctx, () => {
        ctx.globalAlpha *= alpha;
        arc();
        stroke(ctx, conic(ctx, tones), width, 'round');
      });
    const threads = [0xef7731, 0xffb847, 0xfff4b4, 0xffa441].map(hex);
    for (let n = 0; n < 10; n += compact ? 3 : 1) {
      const points = [sand(0)];
      for (let s = 0; s < end; s += compact ? 5 : 1.7) {
        const swell = sin(s * 0.036 - time * 1.3 + n * 0.31) * 9;
        const crest = sin(s * 0.062 + time + n * 0.35) * 4;
        points.push(sand(s, (swell + crest + n * 1.7 - 8) * ease(s / 20) * ease((end - s) / 20)));
      }
      line(ctx, [...points, [x, y]]);
      stroke(ctx, css(threads[n % 4], 0.85), 1.3);
    }
    const grains = Array.from({ length: 12 }, () => new Path2D());
    for (let j = 0; j < (compact ? 140 : 680); j++) {
      const u = fraction(seeds[j] + time * (0.055 + 0.1 * seeds[j + 24]));
      const height = sin(j * 3 + time * 2) * 5 + sin(u * PI) * (seeds[j + 6] * 48 - 16);
      const group = floor(u * 6) + (j % 4 ? 0 : 6);
      grain(grains[group], sand(end - (1 - u) * min(end, 520), height), 0.45 + seeds[j + 43] * 1.1);
    }
    grains.forEach((path, i) => {
      ctx.fillStyle = css(
        hex(i < 6 ? 0xffbd60 : 0xfff3bd),
        (0.32 + (i % 6) * 0.12) * ease(end / 30),
      );
      ctx.fill(path);
    });
    arc();
    stroke(ctx, css(hex(0xfff2b7)), 2);
    glow(ctx, x, y, 44, hex(0xff902b), 0.95, hex(0xffca80));
    disc(ctx, x, y, 5);
    ctx.fillStyle = css(hex(0xfff8dc));
    ctx.fill();
  }
  function gust(ctx, grown, phase, { compact }) {
    const head = grown * ROUND + ROUND * phase * (1.21 - 0.18 * phase);
    const wind = ease(phase / 0.19) * (1 - ease((phase - 0.62) / 0.38));
    if (wind <= 0) return;
    const height = (s, n) => {
      const swell = sin(s * 0.029 - phase * 6 + n * 0.18) * 6;
      const ripple = sin(s * 0.053 - phase * 3 + n * 0.21) * 2.5;
      return exp(-(((head - s - 100) / 155) ** 2)) * wind * (swell + ripple + n * 0.83);
    };
    const tones = [
      0x6f2e0b, 0xbf5714, 0xf8a437, 0xffe4a3, 0xffda87, 0xe99636, 0xb9631f, 0x7b350f,
    ].map(hex);
    within(ctx, () => {
      ctx.globalAlpha *= wind * 0.9;
      for (let n = -19; n <= 19; n += compact ? 3 : 1) {
        const i = min(6, floor(((n + 19) * 7) / 38));
        const points = [sand(head - 495)];
        for (let s = head - 495; s <= head + 210; s += compact ? 6 : 2)
          points.push(sand(s, height(s, n)));
        line(ctx, points);
        const across = [tones[i], tones[i + 1], tones[i]];
        stroke(ctx, linear(ctx, [-155, -150, 155, 150], across), compact ? 4.5 : 1.75);
      }
    });
    const grains = Array.from({ length: 18 }, () => new Path2D());
    const streaks = new Path2D();
    for (let j = 0; j < (compact ? 240 : 1900); j++) {
      const u = fraction(seeds[j] + phase * (0.33 + 0.64 * seeds[j + 87]));
      const s = head - 415 + u * 558;
      const envelope = sin(PI * u);
      const lift = j % 3 ? 0 : envelope ** 2 * (4 + 24 * seeds[j + 54]);
      const y = height(s, 38 * seeds[j + 23] - 19) + lift + 2 * sin(7 * u + j);
      const intensity = envelope * (0.36 + 0.62 * seeds[j + 123]);
      const tone = j % 4 === 0 ? 0 : j % 3 === 0 ? 1 : 2;
      grain(grains[6 * tone + floor(6 * intensity)], sand(s, y), 0.28 + 0.87 * seeds[j + 44]);
      if (j % 13) continue;
      streaks.moveTo(...sand(s, y));
      streaks.lineTo(...sand(s + 3 + 5 * seeds[j], y + 0.5));
    }
    const dust = [0xa04312, 0xfff5d1, 0xffe3a2].map(hex);
    grains.forEach((path, i) => {
      ctx.fillStyle = css(dust[floor(i / 6)], (wind * ((i % 6) + 0.5)) / 6);
      ctx.fill(path);
    });
    outline(ctx, streaks, css(hex(0xffdc8d), 0.36 * wind), 0.62);
  }

  const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
#define saturate(x) clamp(x, 0., 1.)
#define copysign(x, y) ((y) < 0. ? -(x) : (x))
uniform vec2 size;
uniform float time, fill, material, mode, seconds, previousFill;
out vec4 color;
const float tau = 6.28318530718;
const float radius = .4275;
const float halfStroke = .0425;
const float circumference = tau * radius / halfStroke;
float band(float d, float width) {
    float u = d / width;
    return exp(-u * u);
}
float hash(float n) {
    return fract(sin(n * 176.83) * 13738.187);
}
struct Surface {
    float angle;
    float phase;
    float h;
    float front;
    float tip;
    float edge;
    float aa;
    vec2 uv;
};
vec3 mercury(Surface s) {
    vec3 ice = vec3(.54, .89, 1.);
    vec3 silver = vec3(.92, .97, 1.);
    float z = sqrt(saturate(1. - dot(s.uv, s.uv)));
    float a = sin(5. * s.angle - 2. * s.phase);
    float b = sin(9. * s.angle - 3. * s.phase + .8 * a);
    float c = cos(2. * s.angle - s.phase);
    float wave = .20 * a + .105 * b + .16 * c;
    vec2 slope = vec2(.14 * cos(5. * s.angle - 2. * s.phase) +
                          .10 * cos(9. * s.angle - 3. * s.phase + .8 * a), wave);
    float surge = exp(-abs(s.front) * .42) * s.tip;
    slope += .12 * surge * sin(2.4 * s.front - s.phase + 3. * s.h);
    vec3 normal = normalize(vec3(s.uv + slope * z * z, z));
    vec3 ray = reflect(vec3(0., 0., -1.), normal);
    float elevation = ray.y + .22 * ray.x + .06 * c;
    float sky = 1. - smoothstep(-.24, .02, elevation);
    vec3 metalColor = mix(vec3(.042, .055, .08), silver * (.50 + .34 * abs(elevation)), sky);
    metalColor += silver * .64 * band(elevation + .22, .095);
    metalColor += ice * .32 * band(elevation + .08, .05);
    metalColor += silver * (.67 + .18 * a) * band(elevation - .78, .31);
    metalColor += silver * .62 * band(elevation - .62, .068);
    metalColor += ice * .24 * band(elevation - .45, .075);
    float panels = sin(3. * s.angle - s.phase + .9 * ray.x + .8 * ray.z + .23 * ray.y + .5 * c);
    metalColor *= 1. - .68 * band(panels, .29);
    metalColor += silver * .5 * band(panels + .38, .09);
    metalColor += silver * .4 * band(panels - .56, .18);
    metalColor = mix(metalColor, silver, (1. - normal.z) * (1. - normal.z));
    metalColor = pow(max(metalColor, 0.), vec3(1.32)) * .89;
    return metalColor + ice * (.13 * surge + .4 * s.edge);
}
vec2 cellPhase(vec2 p) {
    return fract(sin(vec2(dot(p, vec2(93.4, 231.6)), dot(p, vec2(135.7, 16.2)))) * 3436.97) * tau;
}
float folds(vec2 q, float t) {
    q += .17 * sin(q.yx * 2.6 + t) + .077 * cos(4.7 * q.yx - t);
    vec2 cell = floor(q);
    vec2 local = fract(q);
    float a = 8., b = 8.;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 dp = vec2(float(i), float(j));
            vec2 delta = dp + .5 + .35 * sin(cellPhase(cell + dp) + t) - local;
            float d = dot(delta, delta);
            b = min(b, max(a, d));
            a = min(a, d);
        }
    }
    return sqrt(b) - sqrt(a);
}
vec3 tide(Surface s) {
    vec3 aqua = vec3(.015, .96, .92);
    vec3 sun = vec3(.82, 1., .99);
    vec2 q = vec2(cos(s.angle), sin(s.angle)) * (4.9 - 1.02 * s.h - .23 * s.h * s.h * s.h);
    q += .42 * vec2(sin(3. * s.angle - s.phase), cos(3. * s.angle - s.phase));
    float v = folds(q, s.phase);
    float w = folds(q * 1.37 + vec2(.4 * cos(s.phase), 3.), -2. * s.phase);
    float sunbeam = .5 + .5 * sin(8. * s.angle - s.h * .68 - 2. * s.phase +
                                    .4 * sin(13. * s.angle + 2. * s.phase));
    float depth = saturate(.45 - .38 * s.h + .18 * sin(2. * s.angle - 2. * s.phase) + .15 * sunbeam);
    vec3 sea = mix(vec3(.005, .105, .4), vec3(0., .89, .86), depth);
    sea += aqua * .26 * sunbeam * sunbeam;
    sea += sun * (.63 * exp(-v * 19.) + .32 * exp(-w * 22.)) * (.32 + .77 * sunbeam);
    sea += sun * (.35 * s.edge + .34 * exp(-abs(s.h + .78) * 19.));
    if (s.front < 4.6 && s.tip > 0.) {
        float foam = 0.;
        for (int i = 0; i < 18; i++) {
            vec2 seed = cellPhase(vec2(float(i), 23.)) / tau;
            float age = fract(4. * s.phase / tau + seed.x);
            vec2 center = vec2(age * (.95 + 3.3 * seed.y), .86 * sin(float(i) * 7.4) - age * .38);
            float size = .035 + .098 * seed.y;
            float d = length(vec2(s.front, s.h) - center) / size;
            foam += exp(-abs(d - .65) * 2.9) * (1. - age);
        }
        sea += sun * s.tip * (foam + .88 * exp(-s.front * 4.7));
    }
    return sea;
}
vec3 loom(Surface s) {
    vec3 gold = vec3(1., .29, .037);
    vec3 white = vec3(1., .84, .59);
    vec3 purple = vec3(.44, .34, .86);
    float front = exp(-s.front * .57) * s.tip;
    vec3 fluid = mix(vec3(.21, .05, .011), vec3(.56, .14, .02),
                       .5 + .5 * sin(2. * s.angle - 2. * s.phase + s.h));
    fluid += vec3(.1, .06, .08) * pow(abs(s.h), 3.);
    float width = max(.047, .57 * s.aa);
    for (int i = 0; i < 20; i++) {
        float n = float(i);
        float r = hash(n);
        float phase = floor(n / 5.) * 1.5707963;
        float v = fract(n / 5.) - .4;
        float a = 3. * s.angle - 2. * s.phase + phase + v * 1.2;
        float wave = .52 * sin(a) + .22 * sin(5. * s.angle - 4. * s.phase + phase) +
                     .15 * cos(2. * s.angle + phase + s.phase);
        wave += v * .43 + .1 * (r - .5);
        float d = s.h - wave * (1. - front * .89);
        float glimmer = pow(max(0., cos(s.angle * 4. - s.phase * 6. + r * 6.)), 24.);
        vec3 hue = i < 5 ? purple : mix(gold, white, r * r);
        fluid += hue * (.25 + r * r * .83 + glimmer) *
                 (.047 / width * band(d, width) + .14 * exp(-abs(d) * 9.));
    }
    fluid += front * gold * 1.55 + white * s.edge * .56;
    fluid += white * .12 * exp(-abs(s.h + .76) * 12.);
    return 1. - exp(-fluid) + white * band(s.front, .23) * s.tip;
}
vec3 lightLoom(Surface s) {
    float gather = s.tip * exp(-s.front * .52);
    float twist = 3. * s.angle - 2. * s.phase + .24 * sin(4. * s.angle - s.phase);
    vec3 plum = mix(vec3(.41, .20, .57), vec3(.77, .28, .39),
                      .5 + .5 * sin(2. * s.angle - s.phase + s.h));
    vec3 weave = plum;
    float weight = 1.;
    for (int i = 0; i < 3; i++) {
        float angle = twist + float(i) * tau / 3.;
        float depth = .5 + .5 * cos(angle);
        float d = s.h - .64 * sin(angle) * (1. - .87 * gather);
        vec3 dye = i == 0 ? vec3(.98, .49, .16) :
                     i == 1 ? vec3(.57, .31, .91) : vec3(.94, .28, .46);
        vec3 gleam = i == 1 ? vec3(.96, .85, 1.) : vec3(1., .94, .73);
        float sheen = .5 + .5 * sin(2. * angle + s.phase);
        float filament = band(d + .07, max(.064, .65 * s.aa));
        vec3 silk = mix(dye, gleam, (.49 + .38 * sheen) * filament + .28 * band(d - .13, .05));
        float strength = (.75 + 9. * depth * depth) * band(d, .29);
        weave += silk * strength;
        weight += strength;
    }
    float rim = saturate(dot(s.uv, s.uv));
    vec3 silk = mix(weave / weight, plum, .32 * rim * rim);
    float glint = s.tip * band(s.front - .91, .49) * band(s.h, .19);
    silk = mix(silk, vec3(1., .77, .44), gather * (1. - rim));
    return mix(silk, vec3(1., .97, .84), glint);
}
vec3 lightEmber(Surface s, float heat, float shine) {
    float rim = saturate(dot(s.uv, s.uv));
    float flow = .16 * sin(3. * s.angle - s.phase) + .07 * sin(7. * s.angle - 2. * s.phase);
    float d = s.h - flow * (1. - shine);
    vec3 shell = mix(vec3(.77, .063, .19), vec3(1., .32, .065),
                       (1. - .77 * rim) * (.61 + .39 * heat));
    float flame = band(d, .38 + .13 * heat);
    vec3 fire = mix(shell, vec3(1., .57, .055), (.64 * flame + .36 * shine) * (1. - rim));
    float seam = band(d, .095 + .055 * heat) * (.40 + .34 * heat);
    float coal = band(s.front - 1., .86) * band(s.h, .46) * s.tip;
    return mix(fire, vec3(1., .95, .68), saturate(seam + coal) * (1. - rim));
}
vec3 ember(Surface s, bool light) {
    vec3 sun = vec3(1., .66, .16);
    vec3 hot = vec3(1., .95, .81);
    float shine = exp(-s.front * .42) * s.tip;
    float heat = .5 + .5 * sin(4. * s.angle - 2. * s.phase + .55 * sin(7. * s.angle + s.phase));
    vec3 col;
    if (light) {
        col = lightEmber(s, heat, shine);
    } else {
        vec3 copper = vec3(1., .157, .022);
        col = vec3(.32, .046, .018) + copper * (.18 * heat + .23 * s.edge);
        col += copper * exp(-abs(s.h) * 2.6) * (.8 + .6 * shine);
        col += (copper * .86 + sun * (.22 + shine) + hot * .47 * heat) * band(s.h, .14);
        col += shine * (copper * .86 + sun * exp(-abs(s.h) * 7.) + hot * 3. * exp(-s.front * 4.));
    }
    if (s.front < 12. && s.tip > 0.) {
        float sparks = light ? 1. - smoothstep(.32, .78, dot(s.uv, s.uv)) : 1.;
        for (int i = 0; i < 28; i++) {
            float n = float(i);
            float age = fract(s.phase / tau * float(5 + i % 5) + hash(n));
            float velocity = 2. + hash(n + 82.) * 9.;
            float dx = s.front - age * velocity;
            if (abs(dx) > .85) continue;
            float rise = (hash(n + 66.) * 2. - 1.) * 1.58;
            vec2 delta = vec2(dx, s.h - age * rise - .23 * age * age);
            vec2 dir = normalize(vec2(velocity, rise + .46 * age));
            float size = max(.026 + .046 * hash(n + 41.), .55 * s.aa);
            float dist = length(vec2(dot(delta, dir) * .27, dot(delta, dir.yx * vec2(-1., 1.)))) / size;
            col += mix(hot, sun, age) * (2. * exp(-dist * dist) + .21 * exp(-dist * .52)) *
                   pow(1. - age, 1.7) * s.tip * sparks;
        }
    }
    return col;
}
vec4 prism(float turn, float h, float start, float end, float phase, float light, float aa) {
    float index = floor(turn * 56.);
    float u = (index + .5) / 56.;
    vec2 local = vec2((turn - u) * circumference, h);
    vec2 halfSize = vec2(.41 * circumference / 56., 1.);
    vec2 q = abs(local) - halfSize + .14;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .14;
    float mask = saturate(.5 - d / aa);
    if (mask == 0.) return vec4(0.);
    float lit = saturate(end * 56. - index) - saturate(start * 56. - index);
    float gleam = band(fract(u - phase / tau + .5) - .5, .062);
    float ignition = band((end - u) * 56. - .43, .83) * smoothstep(.0, .025, 1. - end + start);
    float v = local.x / halfSize.x;
    vec3 dye = mix(vec3(.20, .28, 1.), vec3(.57, .112, 1.), smoothstep(.04, .55, u));
    vec3 hue = mix(dye, vec3(1., .095, .49), smoothstep(.52, 1., u));
    vec3 ice = vec3(.93, .92, 1.);
    float facet = smoothstep(-.56, -.5, h + .14 * v);
    float facet2 = smoothstep(.35, .38, h - .2 * v);
    float lip = band(d + .04, .045);
    float bevel = band(d + .09, .065);
    float caustic = band(h + .34 + .26 * sin(2. * u * tau - 2. * phase) + .12 * v, .105);
    vec3 track = mix(vec3(.13, .13, .17), vec3(.82, .81, .86), light);
    track += .068 * lip + .034 * (1. - facet) + .036 * bevel - .032 * h;
    vec3 body = hue * (.57 + .24 * facet - .22 * facet2 + .41 * bevel + .15 * v);
    body += hue * band(h - .74, .22) * .54;
    body += ice * (.29 * lip * (.82 - .36 * v - .5 * h) + .13 * caustic + .28 * band(h + .80, .10));
    body += ice * (.064 * band(v + .42, .25) + .18 * band(h - .72, .085));
    body += gleam * (hue * .54 + ice * (.18 + .33 * caustic));
    body += ignition * (ice * (.71 + .5 * caustic) + hue * .5);
    return vec4(vec3(mix(saturate(track), saturate(body), lit) * mask), float(mask));
}
vec4 dialPressRing(vec2 position, vec4 bounds, float scale, float timeSeconds,
                                     float arcStart, float arcEnd, float styleIndex, float lightMode) {
    float side = min(bounds.z, bounds.w);
    if (side <= 0.) return vec4(0.);
    vec2 p = (position - bounds.xy - bounds.zw * .5) / side;
    float h = (radius - length(p)) / halfStroke;
    float aa = 1. / max(1., side * scale * halfStroke);
    float mask = saturate(.5 + (1. - abs(h)) / aa);
    if (mask == 0.) return vec4(0.);
    float turn = fract(atan(p.x, -p.y) / tau + 1.);
    float phase = fract(timeSeconds / 8.) * tau;
    float start = saturate(arcStart);
    float end = clamp(arcEnd, start, 1.);
    int style = int(styleIndex);
    if (style == 2) return prism(turn, h, start, end, phase, lightMode, aa);
    float span = end - start;
    vec3 track = mix(vec3(.14, .15, .18), vec3(.84, .85, .88), lightMode);
    if (lightMode > 0. && style == 3) track = vec3(.874, .855, .91);
    if (lightMode > 0. && style == 4) track = vec3(.905, .85, .83);
    track += .068 * band(abs(h) - .91, .075) - .027 * h;
    float offset = (fract(turn - (start + end) * .5 + .5) - .5) * circumference;
    float extent = .5 * span * circumference;
    float r = min(extent, 1.);
    float tip = smoothstep(0., .035, 1. - span);
    float cap = max(0., abs(offset) - extent + r);
    vec2 q = vec2(copysign(cap, offset), h);
    float flatDistance = max(abs(offset) - extent, abs(h) - r);
    float d = span == 1. ? abs(h) - 1. : mix(flatDistance, length(q) - r, tip);
    q.x *= tip;
    float wet = span > 0. ? saturate(.5 - d / aa) : 0.;
    if (wet > 0.) {
        Surface s = Surface(turn * tau, phase, h, max(0., extent - offset), tip,
                     exp(-abs(d) * 15.), aa, q / max(r, .001));
        vec3 ink;
        if (style == 0) ink = mercury(s);
        else if (style == 1) ink = tide(s);
        else if (style == 3) ink = lightMode > 0. ? lightLoom(s) : loom(s);
        else ink = ember(s, lightMode > 0.);
        track = mix(track, saturate(ink), wet / mask);
    }
    return vec4(vec3(saturate(track) * mask), float(mask));
}
vec3 background() { return vec3(0.); }
vec3 ring(vec2 p, float t, float progress, float style, float mode, float scale) {
    vec4 c = vec4(dialPressRing(p + 78., vec4(0.,0.,156.,156.),scale, t + 1.28, 0., progress, style,mode));
    return c.rgb + background() * (1. - c.a);
}
vec3 breaker(vec3 base, float x, float y, float sec) {
    vec3 cyan = vec3(.008,.89,.96);
    vec3 foam = vec3(.74,1.,1.);
    float swell = .96+.04*sin(13.*sec);
    y /= swell;
    float chop = sin(.34*x+9.*sec)+.41*sin(.72*x-14.*sec);
    float top = 1. + 21.*band(x+5.,21.) + 3.*band(x+37.,12.) + chop;
    float bottom = -5.7 + .63*chop;
    vec2 q = vec2(x-5.,y-12.4);
    float theta = atan(q.x,q.y);
    float rho = length(q);
    float hollow = 8.5 - rho + .38*sin(5.*theta+12.*sec);
    float body = max(max(y-top,bottom-y),max(hollow,x-4.+.75*y));
    float bend = clamp(theta,-1.45,1.81);
    vec2 curl = vec2(sin(bend),cos(bend))*(9.6-.72*bend);
    float lip = length(q-curl) - mix(3.85,.86,smoothstep(-1.4,1.81,bend))
              + .37*sin(9.*bend+sec*11.);
    float d = min(body,lip);
    float wake = smoothstep(-77.,-22.,x);
    vec2 uv = vec2(.097*x-sec*4.,.132*y+.33*sin(.21*x-sec*7.));
    float caustic = folds(uv,sec*3.);
    float ray = .5+.5*sin(x*.34-y*.13+.77*sin(x*.36+sec*9.)+sec*8.);
    vec3 sea = mix(vec3(.005,.17,.44),cyan,exp(-abs(d)*.14));
    sea += cyan*(.18*ray+.19*band(rho-14.,2.));
    sea += foam*(.52*exp(-caustic*16.)+.14*band(rho-11.8,.65));
    vec3 color = mix(base,sea,wake*(1.-smoothstep(-.26,.26,d)));
    color += wake*(foam*.88*band(d,.63)+cyan*.24*band(d,2.75));
    for (int i=0;i<41;i++) {
        float seed = hash(float(i)+27.);
        float age = fract(sec*(1.4+seed)+hash(float(i)+71.));
        float arc = age*(1.-age)*4.;
        vec2 center = i<18
            ? vec2(6.+age*(12.+19.*seed),22.-16.*age+arc*(4.+8.*hash(float(i)+97.)))
            : vec2(-7.-68.*age,16.*(1.-age)+arc*(21.*seed-11.));
        float size = .51+1.37*hash(float(i)+41.);
        float db = length(vec2(x,y)-center);
        float fade = smoothstep(.0,.1,age)*(1.-smoothstep(.61,1.,age));
        color += fade*(foam*.86*band(db-size,.44)+cyan*.48*band(db,size*1.21));
        color += fade*foam*band(length(vec2(x,y)-center+size*.38),.47);
    }
    return color;
}
vec3 waterShot(vec2 point, float side, float sec, float mode, float scale) {
    vec2 p = (point/side-.5)*156.;
    float r = length(p);
    if (r < 31. || r > 77.95) return background();
    if (sec <= 0.) return ring(p,sec,1.,1.,mode,scale);
    const float duration = 2.16;
    if (sec >= duration+.29) return ring(p,sec,0.,1.,mode,scale);
    float progress = min(sec/duration,1.);
    vec4 arc = vec4(dialPressRing(p+78.,vec4(0.,0.,156.,156.),scale,sec+1.28,progress,1.,1.,mode));
    vec3 base = arc.rgb + background()*(1.-arc.a);
    float turn = fract(atan(p.x,-p.y)/tau+1.);
    float x = (fract(turn-progress+.5)-.5)*tau*66.69;
    if (x < -80. || x > 42.) return base;
    float energy = smoothstep(0.,.21,sec)*(1.-smoothstep(duration-.05,duration+.29,sec));
    float clip = smoothstep(31.,39.,r)*(1.-smoothstep(74.,77.9,r));
    return saturate(mix(base,breaker(base,x,66.69-r,sec),energy*clip));
}
vec3 join(vec3 a, vec3 b, float k) {
    float h = saturate(.5+.5*(a.z-b.z)/k);
    vec3 result = mix(a,b,h);
    result.z -= k*h*(1.-h);
    return result;
}
vec3 drop(vec2 q,float radius,float stretch) {
    vec2 scale = vec2(1./stretch,1.);
    vec2 uv = q*scale;
    return vec3(uv/max(radius,.01),length(uv)-radius);
}
vec3 mirror(vec2 p,vec2 xy,float dist,float sec) {
    float z = sqrt(saturate(1.-dot(xy,xy)));
    vec2 warp = vec2(.061*sin(.17*p.y+7.*sec),.083*cos(.22*p.x-5.*sec));
    vec3 n = normalize(vec3(xy+warp*z*z,z));
    vec3 ray = reflect(vec3(0.,0.,-1.),n);
    float horizon = ray.y+.19*ray.x+.15*sin(sec*5.+.068*p.x);
    vec3 silver = vec3(.92,.96,1.);
    vec3 blue = vec3(.58,.81,1.);
    vec3 c = mix(vec3(.025,.037,.063),silver*(.51+.41*abs(horizon)),1.-smoothstep(-.2,-.03,horizon));
    c += silver*(.95*band(horizon+.21,.1)+.72*band(horizon-.77,.25));
    c += blue*(.49*band(horizon-.5,.063)+.45*band(horizon+.07,.042));
    float pane = ray.x+.38*ray.z-.21*ray.y+.22*sin(.08*p.y+sec*4.);
    c *= 1.-.91*band(pane+.45,.19);
    c += silver*.69*band(pane+.19,.079)+blue*.51*band(pane-.5,.07);
    c += silver*1.44*band(length(n.xy-vec2(-.38,-.52)),.153);
    return mix(c,silver,pow(1.-z,2.)) + blue*.32*band(dist,.47);
}
vec3 silverShot(vec2 point,float side, float sec, float mode, float scale) {
    vec2 p = (point/side-.5)*156.;
    float r = length(p);
    if (sec <= 0.) return ring(p,sec,1.,0.,mode,scale);
    vec4 channel = vec4(dialPressRing(p+78.,vec4(0.,0.,156.,156.),scale,sec+1.28,0.,0.,0.,mode));
    if (channel.a == 0.) return background();
    vec3 track = channel.rgb + background()*(1.-channel.a);
    if (sec >= 2.36) return track;
    float t = saturate(sec/2.08);
    float progress = t-.58*sin(tau*t)/tau;
    float turn = fract(atan(p.x,-p.y)/tau+1.);
    float x = (fract(turn-progress+.5)-.5)*tau*66.69;
    float y = 66.69-r;
    vec2 radial = p/r;
    vec2 tangent = vec2(-radial.y,radial.x);
    float gather = smoothstep(0.,.25,sec);
    float collapse = smoothstep(2.06,2.36,sec);
    float beat = sin(tau*t*3.);
    float shift = gather*(1.-collapse)*.33*beat;
    float stretch = 1.+(.85+.46*cos(tau*t*3.))*gather*(1.-collapse);
    float size = mix(6.63,5.99+.19*beat,gather)*(1.-collapse);
    vec3 field = drop(vec2(x,y-shift),size,stretch);
    float remaining = (1.-progress)*tau*66.69;
    float along = (fract(turn-(progress+1.)*.5+.5)-.5)*tau*66.69+.5*remaining;
    if (remaining>.01) {
        float cap = min(6.63,remaining*.5);
        float neck = band(along-15.,14.)*gather;
        float width = cap*(1.-neck*(.58+.22*beat));
        vec2 q = vec2(along-clamp(along,cap,remaining-cap),y-1.23*neck*sin(.19*along+11.*sec));
        vec3 strand = drop(q,width,1.);
        field = join(field,strand,2.1);
    }
    float loose = smoothstep(.12,.37,sec)*(1.-smoothstep(1.76,2.09,sec));
    for (int i=0;i<3;i++) {
        float cycle = .5-.5*cos(tau*(t*(2.+float(i)*.5)+.31*float(i)));
        float trail = loose*(9.+9.*float(i)+(14.+3.*float(i))*cycle);
        float height = mix(shift,(1.55+.91*float(i))*sin(11.*t+3.*float(i)),loose);
        float radius = (3.97-float(i)*1.17)*loose;
        vec3 bead = drop(vec2(x+trail,y-height),radius,1.02+.58*(1.-cycle));
        if (loose>0.) field = join(field,bead,2.5*loose);
    }
    vec2 normal = tangent*field.x-radial*field.y;
    vec3 color = mirror(p,normal,field.z,sec);
    float mask = saturate(.5-3.*field.z)*(1.-smoothstep(2.29,2.36,sec));
    vec3 col = mix(track,saturate(color)*channel.a+background()*(1.-channel.a),mask);
    return saturate(mix(ring(p,sec,1.,0.,mode,scale),col,smoothstep(0.,.15,sec)));
}
vec3 facetShot(vec2 point, float side, float sec, float mode, float scale) {
    vec3 bg = vec3(0.);
    vec4 rect = vec4(0.,0.,side,side);
    vec2 p = (point - side*.5) / side;
    vec4 lit = vec4(dialPressRing(point,rect,scale,1.28+min(sec,0.),0.,1.,2.,mode));
    if (lit.a == 0.) return bg;
    vec4 dim = vec4(dialPressRing(point,rect,scale,1.28,1.,1.,2.,mode));
    float turn = fract(atan(p.x,-p.y)/tau + 1.);
    float index = floor(turn*56.);
    float arrival = .11 + 1.9*index/55.;
    float age = sec - arrival;
    float pulse = smoothstep(-.11,0.,age) * (1.-smoothstep(0.,.16,age));
    float power = 1. - smoothstep(.035,.31,age);
    vec3 peak = min(vec3(lit.a),lit.rgb * 1.85 + lit.a*vec3(.61,.66,.77));
    vec3 face = mix(lit.rgb,peak,pulse);
    return mix(dim.rgb,face,power) + bg*(1.-lit.a);
}
vec3 spindle(vec2 p, float t) {
    float r = length(p);
    float turn = fract(atan(p.x,-p.y)/tau + 1.);
    vec3 amber = vec3(1.,.29,.037);
    vec3 honey = vec3(1.,.81,.47);
    vec3 violet = vec3(.46,.28,1.);
    vec3 light = vec3(0.);
    for (int i = 0; i < 4; ++i) {
        float n = float(i);
        float phase = n * tau * .25;
        float clock = saturate((t - .17 - .126*n) / 1.98);
        float front = clock - .49*sin(tau*clock)/tau;
        float lead = turn - front;
        if (lead < -.01 || clock >= 1.) continue;
        float wave = smoothstep(.0,.095,clock) * (1.-smoothstep(.84,1.,clock));
        float loose = wave * (1. - smoothstep(0.,.235,lead));
        float twist = tau * (3.*turn + .25*n) - 2. - t*2.8;
        float sweep = 26.*lead + 4.9*t + phase;
        float bow = 11.5 + 8.*sin(sweep) + 2.9*cos(sweep*1.7 + phase);
        float y = 66.69 - (3.8 + loose*2.)*sin(twist) -
                  1.28*sin(5.*turn*tau - 4. - t*3.1 + phase) - loose*bow;
        float taper = smoothstep(.0,.048,max(lead,0.));
        float spread = mix(1.8, 3.35, loose) * mix(1., taper, wave);
        float inv = inversesqrt(1. + .65*loose*loose);
        vec3 dye = i == 0 ? violet : (i == 2 ? vec3(.84,.38,.80) : amber);
        float exposure = .62 + .38*cos(twist);
        float gate = 1. - smoothstep(.973,1.,front);
        float cap = max(0.,-lead)*tau*r;
        float glow = length(vec2((r-y)*inv,cap));
        if (glow > 12.) continue;
        light += gate*dye*(.13 + .14*exposure)*band(glow,spread+1.08);
        for (int j = 0; j < 6; ++j) {
            float id = float(j);
            float b = hash(6.*n + id);
            float z = (id - 2.5) / 2.5;
            float offset = spread * (z + .22*sin(2.*twist + 3.*z + 4.5*t));
            float dist = length(vec2((r-y-offset)*inv,cap));
            vec3 hue = mix(dye,honey,b*b*(i == 0 ? .32 : .9));
            float glint = pow(saturate(cos(4.*tau*turn - 10.*t + phase + b)),27.);
            float core = band(dist,.24+.19*b);
            float shine = .51 + .67*exposure + .42*loose;
            light += gate*hue*shine*(.24+.81*b+1.22*glint)*(core+.17*band(dist,1.17));
        }
        light += gate*wave*honey*band((r-y)*inv,.76)*band(lead,.007);
    }
    return 1.-exp(-light);
}
vec3 threadShot(vec2 point, float side, float sec, float mode, float scale) {
    vec2 p = (point / side - .5) * 156.;
    vec3 bg = vec3(0.);
    float r = length(p);
    if (r < 34. || r > 77.95) return bg;
    vec4 bounds = vec4(0.,0.,156.,156.);
    vec4 base = vec4(dialPressRing(p + 78., bounds,scale, sec + 1.28, 0., 0., 3.,mode));
    vec3 track = base.rgb + bg * (1. - base.a);
    if (sec >= 2.60) return track;
    vec3 rgb = track;
    if (sec < .32) {
        vec4 original = vec4(dialPressRing(p + 78., bounds,scale, sec + 1.28, 0., 1., 3.,mode));
        rgb = mix(original.rgb + bg * (1. - original.a), track, smoothstep(.03, .32, sec));
    }
    if (sec <= 0.) return rgb;
    float alpha = smoothstep(0.,.24,sec) * smoothstep(34.,40.,r) * (1. - smoothstep(73.,77.9,r));
    vec3 strands = spindle(p, sec);
    return saturate(rgb + (1. - rgb) * strands * alpha);
}
float noise(vec2 p) {
    vec2 f = smoothstep(vec2(0.),vec2(1.),fract(p));
    float key = dot(floor(p),vec2(1.,43.));
    return mix(mix(hash(key),hash(key+1.),f.x),mix(hash(key+43.),hash(key+44.),f.x),f.y);
}
vec3 burn(vec2 point, float side, float sec, float mode, float scale) {
    vec3 bg = vec3(0.);
    vec2 p = (point / side - .5) * 156.;
    float r = length(p);
    if (r < 31. || r > 77.95) return bg;
    vec4 rect = vec4(0.,0.,156.,156.);
    vec4 base = vec4(dialPressRing(p+78.,rect,scale,sec+1.28,0.,0.,4.,mode));
    vec3 track = base.rgb + bg * (1.-base.a);
    const float duration = 2.08;
    if (sec >= duration + .84) return track;
    vec4 molten = vec4(dialPressRing(p+78.,rect,scale,sec+1.28,0.,1.,4.,mode));
    vec3 full = molten.rgb + bg * (1.-molten.a);
    if (sec <= 0.) return full;
    float turn = fract(atan(p.x,-p.y)/tau+1.);
    float progress = min(sec/duration,1.);
    float y = 66.69-r;
    float ahead = (turn-progress)*tau*66.69;
    vec3 col = mix(track,full,smoothstep(-3.,2.,ahead)*(1.-smoothstep(.993,1.,progress)));
    vec3 red = vec3(1.,.056,.004);
    vec3 gold = vec3(1.,.43,.015);
    vec3 white = vec3(1.,.96,.68);
    float envelope = smoothstep(31.,40.,r)*(1.-smoothstep(74.,77.9,r));
    float x = (fract(progress-turn+.5)-.5)*tau*66.69;
    vec3 light = vec3(0.);
    float heat = smoothstep(0.,.09,sec)*(1.-smoothstep(duration,duration+.28,sec));
    if (heat>0. && x > -65. && x < 134.) {
        heat *= smoothstep(-65.,-21.,x)*(1.-smoothstep(103.,134.,x));
        float trail = max(0.,x);
        float drift = .13*trail + .076*trail*sin(trail*.18-sec*19.);
        float h = y-drift;
        vec2 q = vec2(.056*x-7.*sec,.185*h+1.7*sec);
        float twist = noise(q*.55+3.4)-.5;
        q.y += twist*1.85;
        float fire = .56*noise(q)+.29*noise(q*2.15)+.15*noise(q*4.81);
        float fall = length(vec2(x/(x<0.?10.:72.),h/13.));
        float fuel = 1. - fall + (fire-.5)*1.65;
        float flame = smoothstep(.01,.18,fuel);
        vec3 color = mix(red,gold,smoothstep(.18,.58,fuel));
        color = mix(color,white,smoothstep(.52,.87,fuel));
        light += heat*(color*flame + red*.66*band(x,45.)*band(h,14.));
        light += heat*white*.86*band(x,17.)*band(h,3.9);
    }
    for (int layer=0;layer<4;layer++) {
        float count = 62. + float(layer)*4.;
        float slot = turn*count;
        for (int j=-2;j<=2;j++) {
            float lane = floor(slot)+float(j);
            float seed = fract(lane/count)*count + 103.*float(layer);
            float origin = lane+hash(seed+4.);
            float age = sec-duration*fract(origin/count);
            float life = age/(.31+.52*hash(seed+86.));
            if (life<=0. || life>=1.) continue;
            float speed = hash(seed+21.);
            float offset = (1.-exp(-age*5.));
            float dx = (slot-origin)*tau/count*r - (speed-.45)*15.*offset;
            float dy = y - (hash(seed+38.)-.5)*10. - offset*(3.+28.*hash(seed+72.)) + 9.*age*age;
            float dist = length(vec2(dx,dy/(1.+3.*exp(-age*8.))));
            vec3 color = mix(white,gold,smoothstep(.02,.27,life));
            color = mix(color,red,smoothstep(.28,.77,life));
            float glint = .86 + .34*sin(seed+36.*age);
            light += color*glint*(1.-life)*(1.57*band(dist,.34+.51*speed)+.26*band(dist,1.8));
        }
    }
    return saturate(col + light*envelope);
}
vec4 dialMaterialRing(vec2 position, vec4 bounds, float displayScale,
                                       float time, float fill, float material, float mode,
                                       float seconds, float previousFill) {
    float side = min(bounds.z,bounds.w);
    if (side <= 0.) return vec4(0.);
    vec2 p = (position-bounds.xy-bounds.zw*.5)/side;
    float r = length(p);
    if (r > .5 || r < .19) return vec4(0.);
    vec4 target = vec4(dialPressRing(position,bounds,displayScale,time,0.,fill,material,mode));
    if (seconds < 0. || seconds >= 2.92 || previousFill == fill) return vec4(target);
    vec2 point = (p+.5)*156.;
    float scale = displayScale*side/156.;
    vec3 color;
    switch (int(material)) {
        case 0: color = silverShot(point,156.,seconds,mode,scale); break;
        case 1: color = waterShot(point,156.,seconds,mode,scale); break;
        case 2: color = facetShot(point,156.,seconds,mode,scale); break;
        case 3: color = threadShot(point,156.,seconds,mode,scale); break;
        default: color = burn(point,156.,seconds,mode,scale); break;
    }
    vec4 track = vec4(dialPressRing(position,bounds,displayScale,time,0.,0.,material,mode));
    float alpha = track.a;
    if (material == 0. || material == 2.) {
        color = min(color,alpha);
    } else {
        alpha = max(alpha,saturate(1.4*max(color.r,max(color.g,color.b))));
    }
    vec4 shot = vec4(color,alpha);
    if (previousFill < 1.) {
        float turn = fract(atan(p.x,-p.y)/tau+1.);
        float extent = (material == 2.) ? saturate(previousFill*56.-floor(turn*56.))
                                      : smoothstep(-.004,.004,previousFill-turn);
        shot = mix(track,shot,extent);
    }
    vec4 prior = vec4(dialPressRing(position,bounds,displayScale,time,0.,previousFill,material,mode));
    shot = mix(prior,shot,smoothstep(0.,.12,seconds));
    return vec4(mix(shot,target,smoothstep(2.64,2.92,seconds)));
}
void main() {
  vec2 position = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  color = dialMaterialRing(position, vec4(0, 0, size), 1., time, fill, material, mode, seconds, previousFill);
}`;

  // One hidden WebGL canvas draws all five shader rings. Each result is copied to its own canvas.
  let gl;
  let slots;
  function prepare() {
    gl = document.createElement('canvas').getContext('webgl2', { alpha: true, antialias: false });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [
      [
        gl.VERTEX_SHADER,
        '#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}',
      ],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(
        gl
          .getAttachedShaders(program)
          .map((s) => gl.getShaderInfoLog(s))
          .join(''),
      );
      gl = null;
      return;
    }
    gl.useProgram(program);
    slots = Object.fromEntries(
      ['size', 'time', 'fill', 'material', 'mode', 'seconds', 'previousFill'].map((name) => [
        name,
        gl.getUniformLocation(program, name),
      ]),
    );
  }
  const ready = () => {
    if (gl === undefined) prepare();
    return Boolean(gl);
  };
  const material = (index) => (ctx, side, state) => {
    if (gl.isContextLost()) return;
    const size = Math.round(side);
    if (gl.canvas.width !== size) Object.assign(gl.canvas, { width: size, height: size });
    gl.viewport(0, 0, size, size);
    gl.uniform2f(slots.size, size, size);
    gl.uniform1f(slots.time, state.time % 8);
    gl.uniform1f(slots.fill, state.fraction);
    gl.uniform1f(slots.material, index);
    gl.uniform1f(slots.mode, state.palette.dark ? 0 : 1);
    gl.uniform1f(slots.seconds, state.reset >= 0 ? state.reset * 2.92 : -1);
    gl.uniform1f(slots.previousFill, state.from);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(gl.canvas, -size / 2, -size / 2);
  };

  const track = (width) => (palette) => [palette.track, width];
  Object.assign(styles, {
    mercury: { draw: material(0), reset: 2.92, ready },
    tide: { draw: material(1), reset: 2.92, ready },
    prism: { draw: material(2), reset: 2.92, ready },
    loom: { draw: material(3), reset: 2.92, ready },
    ember: { draw: material(4), reset: 2.92, ready },
    frost: {
      draw: nature(
        ({ dark, track: grey }) => (dark ? [grey, 7] : [float(0.82, 0.88, 0.93), DAY]),
        (ctx, grown, options) => (options.dark ? frostNight : frostDay)(ctx, grown, options),
        shatter,
      ),
      reset: 1.95,
    },
    bloom: { draw: nature(track(4), vine, scatter), reset: 1.95 },
    dunes: { draw: nature(track(17), dunes, gust), reset: 1.95 },
  });

  // The gallery. Each small ring keeps moving, and the chosen one also logs a shot every week.
  const gallery = document.querySelector('.ring-gallery');
  if (!gallery) return;
  const shared = { tint: 0xd74455, sample: 5 / 7, due: 5 / 7, scale: 0.912, numeral: true };
  const rings = [...gallery.querySelectorAll('[data-ring]')].map((host) => ({
    host,
    name: host.dataset.ring,
    ambient: Boolean(host.closest('label')),
    rest: 2,
    ...shared,
  }));
  gallery.addEventListener('change', () => {
    for (const ring of rings) if (!ring.ambient) ring.time = 0;
  });
  play(rings, gallery.querySelector('.ring-toggle'));
})();
