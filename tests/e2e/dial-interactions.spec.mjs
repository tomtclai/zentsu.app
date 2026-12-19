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

test('the sample chart scrubs, projects and resets to the current estimate', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await new DialPage(page).goto();
  const chart = page.locator('#sample .plot');
  const slider = chart.locator('#chart-slider');
  const selection = chart.locator('.cursor');
  await slider.scrollIntoViewIfNeeded();
  await settle(page);
  await expect(slider).toHaveAttribute('aria-valuetext', /0\.60 mg estimated$/);
  const current = await slider.getAttribute('aria-valuetext');
  const expectReset = async () => {
    await expect(selection).toHaveAttribute('visibility', 'hidden');
    await expect(slider).toHaveAttribute('aria-valuetext', current);
  };
  if (!isMobile) {
    await slider.hover();
    await expect(selection).toHaveAttribute('visibility', 'visible');
    await expect(slider).not.toHaveAttribute('aria-valuetext', current);
    await page.mouse.move(0, 0);
    await expectReset();
  }
  await slider.press('ArrowRight');
  await expect(selection).toHaveAttribute('visibility', 'visible');
  await expect(slider).toHaveAttribute('aria-valuetext', /mg projected$/);
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await expect(slider).toHaveAttribute('aria-valuetext', /mg estimated$/);
  await slider.press('Escape');
  await expectReset();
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
