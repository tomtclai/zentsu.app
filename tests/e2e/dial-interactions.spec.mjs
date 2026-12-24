import { serveFilmRanges } from '../support/film-ranges.mjs';
import { test, expect } from '@playwright/test';
import { DialPage } from '../support/dial-page.mjs';
import { settle } from '../support/visual.mjs';

test('opening and closing the converter film keeps the desktop hero at the top', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop hero layout');
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Embedded player</title>' }),
  );
  await page.goto('/dial/unit-converter/');
  const opener = page.locator('.dial-converter-links .dial-play');
  const dialog = page.getByRole('dialog', { name: 'Dial product film' });
  const expectTop = async () => {
    await settle(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  };
  await expect(opener).toBeInViewport({ ratio: 1 });
  await expectTop();
  await opener.click();
  await expect(dialog.locator('iframe')).toBeVisible();
  await expectTop();
  await dialog.getByRole('button', { name: 'Close film' }).click();
  await expect(opener).toBeFocused();
  await expectTop();
});

test('the dose log loop only plays in view and honors reduced motion', async ({ page }) => {
  await serveFilmRanges(page, '/assets/dial-week/loop.mp4');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await new DialPage(page).goto();
  const clip = page.locator('.loop-control video');
  const playing = () => clip.evaluate((v) => !v.paused && v.currentTime > 0);
  await expect.poll(playing).toBe(false);
  await clip.scrollIntoViewIfNeeded();
  await expect.poll(playing).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(playing).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(playing).toBe(true);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(playing).toBe(false);
});

for (const locale of ['en', 'ar'])
  test(`the ${locale} reading keeps one height below the curve on every date`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await new DialPage(page, locale).goto();
    await expect(page.locator('.ribbon-control')).toBeVisible();
    await settle(page);
    const crossed = await page.evaluate(() => {
      const slider = document.querySelector('#chart-slider');
      const reading = document.querySelector('.ribbon-reading');
      const caption = document.querySelector('.ribbon figcaption span').getBoundingClientRect();
      const box = document.querySelector('.ribbon-curve').getBoundingClientRect();
      const past = document.querySelector('.ribbon-past');
      const half = parseFloat(getComputedStyle(past).strokeWidth) / 2;
      const curve = [past, document.querySelector('.ribbon-future')].flatMap((path) =>
        path
          .getAttribute('d')
          .match(/[\d.-]+ [\d.-]+/g)
          .map((pair) => pair.split(' ').map(Number)),
      );
      const rtl = document.documentElement.dir === 'rtl';
      const bad = [];
      const tops = new Set();
      for (let i = 0; i <= Number(slider.max); i++) {
        slider.value = String(i);
        slider.dispatchEvent(new Event('input'));
        const text = reading.getBoundingClientRect();
        tops.add(Math.round(text.top));
        const hit = curve.some(([px, py]) => {
          const x = rtl ? box.right - px : box.left + px;
          return x > text.left && x < text.right && box.top + py + half > text.top;
        });
        if (hit || text.bottom > caption.top) bad.push(i);
      }
      return { bad, points: curve.length, heights: tops.size };
    });
    expect(crossed.points).toBeGreaterThan(100);
    expect(crossed.bad).toEqual([]);
    expect(crossed.heights).toBe(1);
  });

test('a laptop shows the whole reading without scrolling', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Laptop first screen');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [
    [1280, 800],
    [1366, 768],
    [1440, 789],
  ]) {
    await page.setViewportSize({ width, height });
    await new DialPage(page).goto();
    await expect(page.locator('.ribbon-reading')).toBeInViewport({ ratio: 1 });
  }
});

test('the sample chart scrubs, projects and resets to the current estimate', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await new DialPage(page).goto();
  const slider = page.locator('#chart-slider');
  const pearl = page.locator('.ribbon-pearl');
  const middle = async () => {
    const box = await pearl.boundingBox();
    return box.x + box.width / 2;
  };
  await slider.scrollIntoViewIfNeeded();
  await settle(page);
  await expect(slider).toHaveAttribute('aria-valuetext', /0\.60 mg, Estimated level$/);
  const current = await slider.getAttribute('aria-valuetext');
  const today = await middle();
  const area = await slider.boundingBox();
  await page.mouse.move(today, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.3, area.y + area.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await middle()).toBeCloseTo(area.x + area.width * 0.3, -1);
  await expect(slider).not.toHaveAttribute('aria-valuetext', current);
  await slider.press('Escape');
  await expect(slider).toHaveAttribute('aria-valuetext', current);
  expect(await middle()).toBeCloseTo(today, 0);
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', /mg, Projected$/);
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await expect(slider).toHaveAttribute('aria-valuetext', /mg, Estimated level$/);
  await slider.press('Escape');
  await expect(slider).toHaveAttribute('aria-valuetext', current);
});

test('the Arabic chart runs right to left, like the app', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await new DialPage(page).goto('ar');
  const slider = page.locator('#chart-slider');
  const pearl = page.locator('.ribbon-pearl');
  await slider.press('Home');
  const first = await pearl.boundingBox();
  await slider.press('End');
  const last = await pearl.boundingBox();
  expect(first.x).toBeGreaterThan(last.x);
});

test('the opening roll settles on the finished chart', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await new DialPage(page).goto();
  const sample = page.locator('#sample');
  await expect(sample).toHaveClass('ribbon ready');
  await expect(sample.locator('.ribbon-phone')).toHaveCSS('opacity', '1');
  await expect(sample.locator('.ribbon-reading')).toHaveCSS('opacity', '1');
  await expect(sample.locator('.ribbon-reading strong')).toHaveText('0.60 mg');
});

test('the closing ribbon rolls into the finished ring', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const dial = new DialPage(page);
  await dial.goto();
  const ring = page.locator('.closer-band');
  const width = () => ring.evaluate((el) => el.getBBox().width);
  await page.locator('.dial-closer').evaluate((el) =>
    window.scrollTo({
      top: el.getBoundingClientRect().top + scrollY - innerHeight * 0.8,
      behavior: 'instant',
    }),
  );
  await expect.poll(width).toBeGreaterThan(210);
  await dial.closerPrimaryCta.evaluate((el) =>
    el.scrollIntoView({ block: 'center', behavior: 'instant' }),
  );
  await expect.poll(async () => Math.round(await width())).toBe(200);
});

test('the closing ring stays round at every step of the scroll', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await new DialPage(page).goto();
  const steps = await page.evaluate(async () => {
    const band = document.querySelector('.closer-band');
    const pearl = document.querySelector('.closer-pearl');
    const top = document.querySelector('.dial-closer').getBoundingClientRect().top + scrollY;
    const drawn = new Map();
    for (let y = top - innerHeight; y < document.documentElement.scrollHeight; y += 12) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const path = band.getAttribute('d');
      // The ring’s 73 points and the one where the strip joins it.
      const points = path
        .match(/-?[\d.]+ -?[\d.]+/g)
        .slice(-74)
        .map((pair) => pair.split(' ').map(Number));
      const gaps = points
        .slice(1)
        .map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
      // Eight points around the pearl’s edge, in the ring’s own coordinates.
      const box = pearl.getBoundingClientRect();
      const inside = band.getScreenCTM().inverse();
      const covered = Array.from({ length: 8 }, (_, n) => (n * Math.PI) / 4).some((angle) => {
        const x = box.x + (box.width / 2) * (1 + Math.cos(angle));
        const y = box.y + (box.height / 2) * (1 + Math.sin(angle));
        return band.isPointInStroke(new DOMPoint(x, y).matrixTransform(inside));
      });
      drawn.set(path, { gap: Math.max(...gaps), covered });
    }
    return [...drawn.values()];
  });
  expect(steps.length).toBeGreaterThan(15);
  expect(Math.max(...steps.map(({ gap }) => gap))).toBeLessThan(12);
  expect(steps.filter(({ covered }) => covered)).toEqual([]);
});

test('ring film opens a single landscape player on demand and restores focus on close', async ({
  page,
}) => {
  const requests = [];
  await page.route(/youtube(-nocookie)?\.com\//, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<title>Embedded player</title>' });
  });
  await page.goto('/dial/ring-styles/', { waitUntil: 'networkidle' });
  expect(requests).toEqual([]);
  const opener = page.getByRole('button', { name: 'Watch the rings in motion' });
  const dialog = page.getByRole('dialog', { name: 'Dial product film' });
  const videoId = await page.locator('#dial-film-rings').getAttribute('data-youtube');
  expect(videoId).toBe('SxWASVe3cCw');
  await expect(page.locator('#dial-film iframe, #dial-local-player')).toHaveCount(0);
  await opener.click();
  const frame = dialog.locator('iframe');
  const close = dialog.getByRole('button', { name: 'Close film' });
  await expect(close).toBeFocused();
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAccessibleName('Countdown rings in Dial Pro');
  await expect(frame).toHaveAccessibleDescription(/Ice shatters, petals scatter/);
  await expect(dialog).toContainText('Tech House vibes by Alejandro Magaña via Mixkit');
  const { width, height } = await frame.boundingBox();
  expect(width / height).toBeCloseTo(16 / 9, 2);
  await expect
    .poll(() => requests)
    .toEqual([`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`]);
  await expect(dialog.getByRole('link', { name: 'Watch on YouTube' })).toHaveAttribute(
    'href',
    `https://www.youtube.com/watch?v=${videoId}`,
  );
  await expect(dialog.locator('video, .dial-mp4')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#dial-film iframe')).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(frame).toBeVisible();
  await close.click();
  await expect(opener).toBeFocused();
  await expect(page.locator('#dial-film iframe')).toHaveCount(0);
});
