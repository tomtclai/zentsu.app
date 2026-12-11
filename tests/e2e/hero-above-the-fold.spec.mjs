import { test, expect } from '@playwright/test';
import { DialPage } from '../support/dial-page.mjs';

const introOrder = (lang) => [
  '.dial-brandline',
  ...(lang === 'en' ? ['.dial-category', '#dial-title'] : ['#dial-title', '.dial-category']),
  '.dial-hero-free',
  '.dial-actions-primary',
];

async function heroTops(page, selectors) {
  const tops = [];
  for (const selector of selectors) {
    const box = await page.locator(selector).first().boundingBox();
    expect(box, `${selector} is rendered`).toBeTruthy();
    tops.push([selector, Math.round(box.y)]);
  }
  return tops;
}

function assertAscending(tops) {
  for (let index = 1; index < tops.length; index += 1) {
    const [previousSelector, previousTop] = tops[index - 1];
    const [selector, top] = tops[index];
    expect(top, `${selector} renders below ${previousSelector}`).toBeGreaterThan(previousTop);
  }
}

test('@mobile-only hero screenshot sits below CTA row', async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'hero above-the-fold check runs on mobile-webkit only');

  await page.setViewportSize({ width: 375, height: 812 });
  const dial = new DialPage(page);
  await dial.goto('en');

  const ctaRow = page.locator('.dial-actions-primary');
  const heroShot = page.locator('.dial-phone-hero');

  const ctaBox = await ctaRow.boundingBox();
  const shotBox = await heroShot.boundingBox();
  const viewport = page.viewportSize();

  expect(ctaBox).toBeTruthy();
  expect(shotBox).toBeTruthy();
  expect(viewport).toBeTruthy();

  expect(shotBox.y).toBeGreaterThanOrEqual(ctaBox.y + ctaBox.height - 1);
  expect(shotBox.y).toBeLessThan(viewport.height);
});

for (const lang of ['en', 'de', 'ar', 'ja']) {
  test(`@mobile-only hero reads in order on ${lang}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'hero order check runs on mobile-webkit only');

    await page.setViewportSize({ width: 375, height: 812 });
    const dial = new DialPage(page);
    await dial.goto(lang);

    assertAscending(
      await heroTops(page, [
        ...introOrder(lang),
        '.dial-phone-hero',
        '.dial-quick-answer',
        '.dial-hero-detail',
        '.dial-platforms',
        '.dial-hero-legal',
      ]),
    );
  });
}

test('desktop hero presents the question and download before the detailed answer', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'desktop hero order check runs on desktop-chromium only');

  const dial = new DialPage(page);
  await dial.goto('en');

  assertAscending(await heroTops(page, [...introOrder('en'), '.dial-quick-answer']));
});

test('the film plays, replays, and pauses when dismissed', async ({ page }) => {
  const dial = new DialPage(page);
  await dial.goto();
  const opener = page.getByRole('link', { name: 'See it in Dial' });
  const film = page.getByRole('dialog', { name: 'Dial product film' });
  const video = page.locator('#dial-film video');
  await expect(film).toBeHidden();
  await expect(video).toHaveCount(0);
  await opener.click();
  await expect(film).toBeVisible();
  await expect(film.getByRole('link', { name: 'Watch on YouTube' })).toHaveAttribute(
    'href',
    /^https:\/\/(www\.youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}$/,
  );
  await expect(film.getByRole('link', { name: 'Life in Silico by Scott Buckley' })).toHaveAttribute(
    'href',
    'https://www.scottbuckley.com.au/library/life-in-silico/',
  );
  const supportsFilm = await video.evaluate((el) =>
    el.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'),
  );
  if (supportsFilm) {
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(0);
    await expect.poll(() => video.evaluate((el) => el.duration)).toBeCloseTo(20, 1);
    await video.evaluate((el) => {
      el.pause();
      el.currentTime = 10;
    });
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(10, 1);
    await film.getByRole('button', { name: 'Replay' }).click();
    await expect.poll(() => video.evaluate((el) => !el.paused && el.currentTime < 5)).toBe(true);
  } else {
    await expect(video).toHaveAttribute('src', '/assets/Dial-Arc.mp4');
    await expect(film.locator('#dial-transcript')).toContainText('November 10');
  }
  await page.keyboard.press('Escape');
  await expect(film).toBeHidden();
  await expect(video).toHaveJSProperty('paused', true);
  await expect(opener).toBeFocused();
  await opener.click();
  await film.getByRole('button', { name: /Close/ }).click();
  await expect(film).toBeHidden();
});

test('the live ring yields to the still capture when reduced motion is enabled', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const dial = new DialPage(page);
  await dial.goto();
  const ring = page.locator('canvas.today-ribbon');
  await ring.scrollIntoViewIfNeeded();
  const painted = () =>
    ring.evaluate((el) =>
      el
        .getContext('2d')
        .getImageData(0, 0, el.width, el.height)
        .data.some((value) => value > 0),
    );
  await expect.poll(painted).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(painted).toBe(false);
  await expect(page.locator('.dial-phone-hero')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.dial-phone-hero img')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(painted).toBe(true);
});
