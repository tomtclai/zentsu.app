import { serveFilmRanges } from '../support/film-ranges.mjs';
import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

for (const [language, path] of [
  ['en', '/dial/'],
  ['zh-hant', '/zh-hant/dial/'],
]) {
  const en = language === 'en';
  test(
    language + ' separates the free log, curve preview and Pro estimates',
    async ({ page, isMobile }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.clock.setFixedTime(new Date(2027, 2, 9, 8));
      await page.goto(path);
      const slider = page.locator('#chart-slider');
      const sample = page.locator('#sample');
      const projected = en ? /Projected$/ : /推算$/;
      await expect(slider).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('.hero-lede')).toContainText(en ? 'curve preview' : '免費預覽曲線');
      await expect(page.locator('.dial-plan-card').first()).toContainText(
        en ? 'Curve preview' : '預覽藥量曲線',
      );
      await expect(page.locator('.dial-plan-card-pro')).toContainText(en ? 'in mg' : '（毫克）');
      const badge = await page.locator('#hero-primary-cta').boundingBox();
      expect(badge.y + badge.height).toBeLessThan(610);
      await slider.focus();
      await expect(page.locator('.hero-lede')).toContainText(
        en ? 'supported injections' : '支援的注射藥物',
      );
      await expect(sample.locator('.ribbon-notice')).toContainText(
        en ? 'cannot measure blood levels' : '無法測量血中藥物濃度',
      );
      await expect(page.locator('.dial-level-example summary')).toContainText(
        en ? 'Dec 11' : '12 月 11 日',
      );
      await expect(page.locator('#example-description')).toContainText(
        en ? 'separate fictional log' : '另一組虛構紀錄',
      );
      for (let n = 0; n < 2; n++) await slider.press('Shift+ArrowLeft');
      await expect(slider).toHaveAttribute(
        'aria-valuetext',
        en ? /Mar 7.*0\.73 mg, Estimated level$/ : /3月7日.*0\.70 毫克, 估計水平$/,
      );
      await slider.press('End');
      await expect(slider).toHaveAttribute('aria-valuetext', projected);
      // The reading stays on the page while the pearl sits at the far edge.
      const [area, reading] = await sample.evaluate((node) =>
        [node, node.querySelector('.ribbon-reading')].map((el) =>
          el.getBoundingClientRect().toJSON(),
        ),
      );
      expect(reading.x).toBeGreaterThanOrEqual(area.x);
      expect(reading.x + reading.width).toBeLessThanOrEqual(area.x + area.width);
      await slider.press('Home');
      await expect(slider).toHaveAttribute(
        'aria-valuetext',
        en ? /Feb 7.*Estimated level$/ : /2月7日.*估計水平$/,
      );
      await slider.press('Escape');
      await expect(slider).toHaveValue(en ? '240' : '243');
      const box = await slider.boundingBox();
      const pos = { x: box.width - 6, y: box.height / 2 };
      if (isMobile) await slider.tap({ position: pos });
      else await slider.click({ position: pos });
      await expect(slider).toHaveAttribute('aria-valuetext', projected);
      await page.locator('#plans').scrollIntoViewIfNeeded();
      await expect(page.locator('#plans')).toBeInViewport();
      const trial = page.locator('.week-trial');
      await expect(trial).toBeVisible();
      for (const plan of ['lifetime', 'monthly', 'annual']) {
        await page.locator('label[for=dial-plan-' + plan + ']').click();
        await expect(trial).toBeVisible({ visible: plan === 'annual' });
      }
      await page.locator('.dial-currency summary').click();
      await page.locator('.dial-currency-menu button[data-dial-currency="EUR"]').click();
      await expect(trial).toContainText('€');
    },
  );

  test(
    language + ' keeps a still screen until a reduced-motion visitor chooses play',
    async ({ page }) => {
      await serveFilmRanges(page, '/assets/dial-week/' + (en ? '' : 'tw-') + 'loop.mp4');
      const media = [];
      page.on('request', (req) => {
        const path = new URL(req.url()).pathname;
        if (/\.(mp4|webm|vtt)$/.test(path)) media.push(path);
      });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      const video = page.locator('.loop-control video');
      const button = page.locator('.loop-toggle');
      await video.scrollIntoViewIfNeeded();
      await expect(button).toHaveAccessibleName(en ? 'Play demo' : '播放示範影片');
      expect(media).toEqual([]);
      await button.click();
      await expect(button).toHaveAccessibleName(en ? 'Pause demo' : '暫停示範影片');
      await expect.poll(() => video.evaluate((v) => v.currentTime > 0 && v.muted)).toBe(true);
      await button.click();
      await expect(button).toHaveAccessibleName(en ? 'Play demo' : '播放示範影片');
      await expect(video).toHaveJSProperty('paused', true);
      expect(media.length).toBeGreaterThan(0);
      expect(
        media.every((url) =>
          new RegExp('/assets/dial-week/' + (en ? '' : 'tw-') + 'loop[.](mp4|webm)$').test(url),
        ),
      ).toBe(true);
    },
  );

  test(
    language + ' preserves the static example without JavaScript',
    async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        baseURL,
        javaScriptEnabled: false,
        viewport: { width: 375, height: 812 },
      });
      const page = await context.newPage();
      await page.goto(path);
      await expect(page.locator('.ribbon-phone img')).toBeVisible();
      await expect(page.locator('.ribbon-past')).toBeVisible();
      await expect(page.locator('#hero-primary-cta')).toBeVisible();
      await expect(page.locator('#chart-slider')).toBeHidden();
      await expect(page.locator('.loop-toggle')).toBeHidden();
      await context.close();
    },
  );
}

test('the Taiwan page shows the capture that matches its reading', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 9, 8));
  await page.goto('/zh-hant/dial/');
  await expect(page.locator('.ribbon-phone img')).toHaveAttribute(
    'src',
    '/assets/dial-week/today-tw.webp',
  );
  await expect(page.locator('#chart-slider')).toHaveAttribute(
    'aria-valuetext',
    /3月9日.*0\.57 毫克, 估計水平$/,
  );
});

test.describe('dates', () => {
  test.use({ timezoneId: 'Pacific/Auckland' });

  test('the chart, the phone and the watch face follow the visitor’s own day', async ({ page }) => {
    // Still March 8 in UTC.
    await page.clock.setFixedTime(new Date('2027-03-08T20:30:00Z'));
    await page.goto('/dial/');
    await expect(page.locator('#chart-slider')).toHaveAttribute('aria-valuetext', /^Mar 9/);
    await expect(page.locator('.phone-dates text')).toHaveText([
      'Tuesday, March 9',
      /^Mar 11 9:00\sAM$/,
      'Mar 4',
    ]);
    await expect(page.locator('.dial-face text')).toHaveText(['TUE', '9']);
    await expect(page.locator('.face-hour')).toHaveAttribute('style', /^--at: 0\.7916\d*turn;$/);
  });

  test('the Arabic page writes today the same way on the phone, the watch and the chart', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date('2026-12-23T08:00:00Z'));
    await page.goto('/ar/dial/');
    await expect(page.locator('.phone-dates text').first()).toHaveText('الأربعاء، ١٤ رجب');
    await expect(page.locator('.dial-face text').last()).toHaveText('١٤');
    await expect(page.locator('.ribbon-reading')).toContainText('١٤ رجب');
    await expect(page.locator('.ribbon-reading')).toContainText('٠٫٦٠');
  });
});

for (const path of ['/dial/', '/ar/dial/']) {
  test(path + ' moves the pearl on hover, not on scroll', async ({ page, isMobile }) => {
    test.skip(isMobile, 'A phone has no hover');
    await page.goto(path);
    const slider = page.locator('#chart-slider');
    const value = async () => Number(await slider.inputValue());
    await expect(page.locator('#sample')).not.toHaveClass(/laying/);
    const today = await value();
    const box = await slider.boundingBox();
    const spot = (share) => [box.x + box.width * share, box.y + box.height / 2];
    const from = path === '/dial/' ? (share) => share : (share) => 1 - share;

    await page.mouse.move(640, 10);
    await page.mouse.move(...spot(from(0.2)));
    await expect.poll(value).toBeLessThan(80);
    await page.mouse.move(640, 10, { steps: 3 });
    await expect.poll(value).toBe(today);
    // The chart scrolls under a mouse that a hand keeps nudging.
    await page.mouse.move(640, box.y - 40);
    for (let n = 1; n <= 10; n++) {
      await page.mouse.wheel(0, 12);
      await page.mouse.move(640 + (n % 2), box.y - 40);
      expect(await value()).toBe(today);
    }
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(120);
    await page.waitForTimeout(400);
    expect(await value()).toBe(today);
    await page.mouse.wheel(0, -120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await page.waitForTimeout(250);

    // A click keeps the reading after the pointer leaves.
    await page.mouse.move(...spot(from(0.5)), { steps: 3 });
    await page.mouse.down();
    await page.mouse.up();
    const kept = await value();
    expect(kept).toBeLessThan(today);
    await page.mouse.move(...spot(from(0.3)), { steps: 3 });
    await expect.poll(value).toBeLessThan(kept - 20);
    await page.mouse.move(640, 10, { steps: 3 });
    await expect.poll(value).toBe(kept);
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a finger moves the pearl sideways and scrolls past it', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can send real touches');
    await page.goto('/dial/');
    const slider = page.locator('#chart-slider');
    const today = await slider.inputValue();
    await expect(page.locator('#sample')).not.toHaveClass(/laying/);
    const client = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints });
    const land = async () => {
      await slider.evaluate((node) =>
        node.scrollIntoView({ block: 'center', behavior: 'instant' }),
      );
      const box = await slider.boundingBox();
      const start = { x: box.x + box.width * 0.3, y: box.y + box.height / 2 };
      await touch('touchStart', start);
      return start;
    };

    for (const drift of [0, 0.5, 0.9]) {
      const { x, y } = await land();
      const before = await page.evaluate(() => scrollY);
      for (let n = 1; n <= 12; n++) {
        await touch('touchMove', { x: x + n * 14 * drift, y: y - n * 14 });
        await page.waitForTimeout(16);
      }
      await touch('touchEnd');
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before + 60);
      await expect(slider).toHaveValue(today);
    }

    const { x, y } = await land();
    await touch('touchMove', { x: x + 4, y });
    await expect(slider).toHaveValue(today);
    for (let n = 1; n <= 6; n++) await touch('touchMove', { x: x + n * 10, y: y + n });
    await expect.poll(async () => Number(await slider.inputValue())).toBeLessThan(150);
    const dragged = await slider.inputValue();
    await touch('touchEnd');
    await expect(slider).toHaveValue(dragged);

    await land();
    await touch('touchEnd');
    await expect.poll(async () => Number(await slider.inputValue())).toBeLessThan(95);
  });
});

for (const [path, rings] of [
  ['/dial/', 5],
  ['/dial/ring-styles/', 14],
]) {
  const frame = (page) =>
    page
      .locator('[data-ring=radialDotMatrix] canvas:visible')
      .first()
      .evaluate((canvas) => canvas.toDataURL());

  test(path + ' moves its rings until the visitor pauses them', async ({ page }) => {
    await page.goto(path);
    const button = page.locator('.ring-toggle');
    await page.locator('[data-ring]:visible').first().scrollIntoViewIfNeeded();
    await expect(page.locator('[data-ring] canvas:visible')).toHaveCount(rings);
    await expect(button).toHaveAccessibleName('Pause rings');
    const first = await frame(page);
    await expect.poll(() => frame(page)).not.toBe(first);
    await button.click();
    await expect(button).toHaveAccessibleName('Play rings');
    const paused = await frame(page);
    await page.waitForTimeout(300);
    expect(await frame(page)).toBe(paused);
  });

  test(path + ' keeps every ring as full as it started', async ({ page }) => {
    await page.goto(path);
    await page.locator('[data-ring]:visible').first().scrollIntoViewIfNeeded();
    await expect(page.locator('[data-ring] canvas:visible')).toHaveCount(rings);
    // The wedges show nothing but the days, so one changed pixel means a changed count.
    const wedges = page.locator('[data-ring=kineticWedges] canvas:visible');
    const drawn = () => wedges.evaluate((canvas) => canvas.toDataURL());
    // The rest move, so count the pixels in the ring's own color.
    const filled = () =>
      page.locator('[data-ring] canvas:visible').evaluateAll((canvases) =>
        canvases.map((canvas) => {
          const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            const color = data.slice(i, i + 3);
            if (data[i + 3] > 90 && Math.max(...color) - Math.min(...color) > 60) count++;
          }
          return count;
        }),
      );
    const first = await drawn();
    const start = await filled();
    for (let n = 0; n < 8; n++) {
      await page.waitForTimeout(400);
      expect(await drawn()).toBe(first);
      for (const [i, count] of (await filled()).entries())
        expect(Math.abs(count - start[i]), 'ring ' + i).toBeLessThan(start[i] * 0.25 + 8);
    }
  });

  test(path + ' shows still rings with Reduce Motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await expect(page.locator('[data-ring] img:visible')).toHaveCount(rings);
    await expect(page.locator('[data-ring] canvas:visible')).toHaveCount(0);
    await expect(page.locator('.ring-toggle')).toBeHidden();
  });
}

test('a gallery ring goes back to its picture when the browser drops WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const context = getContext.call(this, type, ...rest);
      if (type === 'webgl2') window.shaders = context;
      return context;
    };
  });
  await page.goto('/dial/ring-styles/');
  const ember = page.locator('[data-ring=ember]:visible').first();
  await ember.scrollIntoViewIfNeeded();
  await expect(ember).toHaveClass(/live/);
  await page.evaluate(() => window.shaders.getExtension('WEBGL_lose_context').loseContext());
  await expect(ember).not.toHaveClass(/live/);
  await expect(ember.locator('img')).toHaveCSS('opacity', '1');
});

test('switching to Taiwan carries only the approved campaign and section', async ({ page }) => {
  await page.goto('/dial/?from=ig-week-c&ignored=private#sample');
  await page.locator('.nav-lang-picker>summary').click();
  await page.locator('.nav-lang-country[data-country=tw]>summary').click();
  await page.locator('a[hreflang=zh-hant][data-country=tw]').click();
  await expect(page).toHaveURL('/zh-hant/dial/?from=ig-week-c#sample');
  await expect(page.locator('#hero-primary-cta')).toHaveAttribute(
    'href',
    /apps\.apple\.com\/tw\/app\/id6789408903\?.*ct=ig-week-c/,
  );
});

test('the 24-second film is self-hosted, on demand and returns keyboard focus', async ({
  page,
  isMobile,
}) => {
  const folder = '/assets/dial-week/';
  const hash = createHash('sha256');
  for (const file of ['film.mp4', 'film-mobile.mp4', 'film.webm']) {
    hash.update(await readFile((process.env.SITE_DIR ?? '_site') + folder + file));
  }
  const revision = '?v=' + hash.digest('hex').slice(0, 12);
  const mp4 = folder + (isMobile ? 'film-mobile.mp4' : 'film.mp4');
  await serveFilmRanges(page, mp4);
  const requests = [];
  page.on('request', (r) => requests.push(new URL(r.url())));
  await page.goto('/dial/');
  expect(requests.filter((u) => u.pathname.includes('/film'))).toEqual([]);
  const opener = page.locator('#studio-open');
  await expect(opener).toHaveAttribute('href', folder + 'film.mp4' + revision);
  await opener.click();
  const dialog = page.locator('#studio-film');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Open MP4' })).toHaveAttribute(
    'href',
    folder + 'film.mp4' + revision,
  );
  await expect(dialog.locator('iframe')).toHaveCount(0);
  const video = dialog.locator('video');
  await expect
    .poll(() => video.evaluate((v) => v.currentTime > 0 && v.muted && v.playsInline))
    .toBe(true);
  await expect.poll(() => video.evaluate((v) => Math.round(v.duration))).toBe(24);
  const playing = new URL(await video.evaluate((v) => v.currentSrc));
  expect([mp4, folder + 'film.webm']).toContain(playing.pathname);
  expect(playing.search).toBe(revision);
  const webm = await video.evaluate((v) => v.canPlayType('video/webm; codecs="vp9, opus"'));
  if (playing.pathname === mp4 && webm) {
    await video.dispatchEvent('error');
    await expect(video).toHaveJSProperty(
      'src',
      new URL(folder + 'film.webm' + revision, page.url()).href,
    );
  }
  await expect(video.locator('track')).toHaveAttribute('src', '/assets/dial-week/film.vtt');
  await expect(dialog.getByRole('link', { name: 'Read the transcript' })).toHaveAttribute(
    'href',
    '/assets/dial-week/film-transcript.txt',
  );
  expect(requests.every((u) => u.origin === new URL(page.url()).origin)).toBe(true);
  if (isMobile) expect(requests.some((u) => u.pathname.endsWith('/film.mp4'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(dialog.locator('video')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('data saver keeps both silent demos at their poster until play', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } }),
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const path of ['/dial/', '/zh-hant/dial/']) {
    await page.goto(path);
    const clip = page.locator('.loop-control video');
    await clip.scrollIntoViewIfNeeded();
    await expect(page.locator('.loop-toggle')).toBeVisible();
    await expect(clip).not.toHaveAttribute('src', /.+/);
    await expect(clip).toHaveJSProperty('paused', true);
  }
});

test('a storage-blocked visit keeps the approved source and no other query fields', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new Error('Storage unavailable');
      },
    }),
  );
  await page.goto('/dial/?from=ig-week-b&ignored=private');
  await expect(page.locator('a[hreflang=zh-hant][data-country=tw]')).toHaveAttribute(
    'href',
    /\/zh-hant\/dial\/\?from=ig-week-b$/,
  );
  await expect(page.locator('.hero-converter a')).toHaveAttribute(
    'href',
    /\/unit-converter\/\?from=ig-week-b$/,
  );
  await expect(page.locator('#hero-primary-cta')).toHaveAttribute('href', /ct=ig-week-b&mt=8$/);
  await expect(page.locator('[href*="ignored=private"]')).toHaveCount(0);
});
