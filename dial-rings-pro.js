// The eight Dial Pro rings, for the ring gallery. Bloom, Frost and Dunes are drawn like the
// app’s NatureRing. Mercury, Tide, Prism, Loom and Ember run the app’s own shader, DialRing.metal,
// as WebGL.
(() => {
  const { styles, play, css, hex, smooth: ease, disc, line, stroke } = window.dialRings;
  const { PI, sin, cos, min, max, floor, abs, exp, sqrt } = Math;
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

  // Every nature ring draws in the same 148-point circle.
  const nature = (track, draw) => (ctx, side, state) => {
    const compact = state.points < 108;
    const scale = side / (compact ? 345 : 362);
    ctx.scale(scale, scale);
    const [color, width] = track(state.palette);
    disc(ctx, 0, 0, R);
    stroke(ctx, css(color), max(width, 1 / scale));
    draw(ctx, state.fraction, { time: state.time, compact, dark: state.palette.dark });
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
  const ROUND = TAU * R;
  const seeds = Array.from({ length: 723 }, (_, i) => random(i));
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
  const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
#define saturate(x) clamp(x, 0., 1.)
#define copysign(x, y) ((y) < 0. ? -(x) : (x))
uniform vec2 size;
uniform float time, fill, material, mode;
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
void main() {
  vec2 position = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  color = dialPressRing(position, vec4(0, 0, size), 1., time, 0., fill, material, mode);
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
      ['size', 'time', 'fill', 'material', 'mode'].map((name) => [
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(gl.canvas, -size / 2, -size / 2);
  };

  const track = (width) => (palette) => [palette.track, width];
  Object.assign(styles, {
    mercury: { draw: material(0), ready },
    tide: { draw: material(1), ready },
    prism: { draw: material(2), ready },
    loom: { draw: material(3), ready },
    ember: { draw: material(4), ready },
    frost: {
      draw: nature(
        ({ dark, track: grey }) => (dark ? [grey, 7] : [float(0.82, 0.88, 0.93), DAY]),
        (ctx, grown, options) => (options.dark ? frostNight : frostDay)(ctx, grown, options),
      ),
    },
    bloom: { draw: nature(track(4), vine) },
    dunes: { draw: nature(track(17), dunes) },
  });

  const gallery = document.querySelector('.ring-gallery');
  if (!gallery) return;
  const shared = { tint: 0xd74455, fraction: 5 / 7, scale: 0.912, numeral: true };
  const rings = [...gallery.querySelectorAll('[data-ring]')].map((host) => ({
    host,
    name: host.dataset.ring,
    small: Boolean(host.closest('label')),
    ...shared,
  }));
  play(rings, gallery.querySelector('.ring-toggle'));
})();
