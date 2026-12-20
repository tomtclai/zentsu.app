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
      await page.goto(path);
      const slider = page.locator('#chart-slider');
      const sample = page.locator('#sample');
      await expect(slider).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('.week-description')).toContainText(
        en ? 'curve preview' : '免費預覽曲線',
      );
      await expect(page.locator('.dial-plan-card').first()).toContainText(
        en ? 'Curve preview' : '預覽藥量曲線',
      );
      await expect(page.locator('.dial-plan-card-pro')).toContainText(en ? 'in mg' : '（毫克）');
      const badge = await page.locator('#hero-primary-cta').boundingBox();
      expect(badge.y + badge.height).toBeLessThan(610);
      await page.locator('.week-demo-link').click();
      await expect(slider).toBeFocused();
      await expect(page.locator('.week-description')).toContainText(
        en ? 'supported injections' : '支援的注射藥物',
      );
      await expect(sample.locator('.stage-sample')).toContainText(
        en ? 'Drag to Dec 10' : '拖曳曲線到 12 月 10 日',
      );
      await expect(page.locator('#example-head')).toContainText(en ? 'Dec 11' : '12 月 11 日');
      await expect(page.locator('#example-description')).toContainText(
        en ? 'separate fictional log' : '另一組虛構紀錄',
      );
      for (let n = 0; n < (en ? 2 : 4); n++) {
        await slider.press(en ? 'Shift+ArrowLeft' : 'ArrowLeft');
      }
      await expect(slider).toHaveAttribute(
        'aria-valuetext',
        en ? /Dec 10.*0\.73 mg estimated/ : /12 月 10 日.*估計值 0\.84 毫克/,
      );
      await slider.press('End');
      await expect(slider).toHaveAttribute('aria-valuetext', en ? /projected/ : /未來推估值/);
      const offsets = await sample
        .locator('.instrument,.lens-image')
        .evaluateAll((nodes) => nodes.map((n) => [n.scrollTop, n.scrollLeft]));
      expect(offsets).toEqual([
        [0, 0],
        [0, 0],
      ]);
      // Read both rectangles in one frame, including while #sample scrolls into position.
      const [crop, reading] = await sample
        .locator('.lens-image, .bubble')
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
      expect(reading.y).toBeGreaterThanOrEqual(crop.y);
      expect(reading.y + reading.height).toBeLessThanOrEqual(crop.y + crop.height);
      expect(reading.x).toBeGreaterThanOrEqual(crop.x);
      expect(reading.x + reading.width).toBeLessThanOrEqual(crop.x + crop.width);
      await slider.press('Home');
      await expect(slider).toHaveAttribute(
        'aria-valuetext',
        en ? /Nov 12.*estimated/ : /11 月 14 日.*估計值/,
      );
      await slider.press('Escape');
      await expect(slider).toHaveValue(en ? '240' : '30');
      await sample.locator('button[data-mode=log]').click();
      await expect(slider).toBeHidden();
      await expect(sample).toHaveAttribute('aria-label', en ? /abdomen/ : /左上腹/);
      await sample.locator('button[data-mode=level]').click();
      const box = await slider.boundingBox();
      const pos = { x: box.width - 6, y: box.height / 2 };
      if (isMobile) await slider.tap({ position: pos });
      else await slider.click({ position: pos });
      await expect(slider).toHaveAttribute('aria-valuetext', en ? /projected/ : /未來推估值/);
      await page.locator('.week-nav .small a').click();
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
      await expect(page.locator('.lens-image img')).toBeVisible();
      await expect(page.locator('#hero-primary-cta')).toBeVisible();
      await expect(page.locator('.modes')).toBeHidden();
      await expect(page.locator('.loop-toggle')).toBeHidden();
      await context.close();
    },
  );
}

test('a lost network request leaves the localized still and log switch usable', async ({
  page,
}) => {
  await page.route('**/assets/dial-week/chart-tw.json', (r) => r.abort());
  await page.goto('/zh-hant/dial/');
  await expect(page.locator('.plot')).toBeHidden();
  await expect(page.locator('.lens-image img')).toBeVisible();
  await page.locator('.modes [data-mode=log]').click();
  await expect(page.locator('#sample')).toHaveAttribute('aria-label', /左上腹/);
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
  await expect(page.locator('.dial-converter-hero')).toHaveAttribute(
    'href',
    /\/unit-converter\/\?from=ig-week-b$/,
  );
  await expect(page.locator('#hero-primary-cta')).toHaveAttribute('href', /ct=ig-week-b&mt=8$/);
  await expect(page.locator('[href*="ignored=private"]')).toHaveCount(0);
});
