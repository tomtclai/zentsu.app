import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { chromium, test, expect } from '@playwright/test';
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

async function verifyFilm(page, requirePlayback = false) {
  const bytes = await readFile(`${process.env.SITE_DIR ?? '_site'}/assets/Dial-Arc.mp4`);
  await page.route('**/assets/Dial-Arc.mp4', async (route) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
    if (!range) return route.continue();
    const start = Number(range[1]);
    const end = Math.min(Number(range[2] || bytes.length - 1), bytes.length - 1);
    await route.fulfill({
      status: 206,
      contentType: 'video/mp4',
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
      },
      body: bytes.subarray(start, end + 1),
    });
  });
  const dial = new DialPage(page);
  await dial.goto();
  await page.locator('#dial-film template').evaluate((template) => {
    template.content.querySelector('video').setAttribute('muted', '');
    document.addEventListener(
      'play',
      ({ target }) => {
        if (target instanceof HTMLMediaElement) target.muted = true;
      },
      true,
    );
  });
  const opener = page.getByRole('link', { name: 'See it in Dial' });
  const film = page.getByRole('dialog', { name: 'Dial product film' });
  const video = page.locator('#dial-film video');
  await expect(film).toBeHidden();
  await expect(video).toHaveCount(0);
  await opener.click();
  await expect(film).toBeVisible();
  await expect(video).toHaveJSProperty('muted', true);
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
  if (requirePlayback) expect(supportsFilm).toBeTruthy();
  if (supportsFilm) {
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(0);
    await expect(video).toHaveJSProperty('error', null);
    await expect.poll(() => video.evaluate((el) => el.currentSrc)).not.toBe('');
    await expect.poll(() => video.evaluate((el) => el.duration)).toBeCloseTo(20, 1);
    await expect
      .poll(() => video.evaluate((el) => el.seekable.length && el.seekable.end(0)))
      .toBeGreaterThan(10);
    await video.evaluate((el) => {
      el.pause();
      el.currentTime = 10;
    });
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(10, 1);
    await film.getByRole('button', { name: 'Replay' }).click();
    await expect.poll(() => video.evaluate((el) => !el.paused && el.currentTime < 5)).toBe(true);
  } else {
    await expect(video).toHaveJSProperty('src', new URL('/assets/Dial-Arc.mp4', page.url()).href);
    await expect(film.locator('#dial-transcript')).toContainText('November 10');
  }
  await page.keyboard.press('Escape');
  await expect(film).toBeHidden();
  await expect(video).toHaveJSProperty('paused', true);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(film).toBeVisible();
  if (supportsFilm) {
    await expect
      .poll(() =>
        video.evaluate((el) => {
          if (!el.paused && el.currentTime > 0 && el.currentTime < 5) return true;
          return {
            paused: el.paused,
            time: el.currentTime,
            readyState: el.readyState,
            networkState: el.networkState,
            seeking: el.seeking,
            error: el.error?.message ?? null,
            src: el.currentSrc,
          };
        }),
      )
      .toBe(true);
    await expect(video).toHaveJSProperty('error', null);
  }
  await film.getByRole('button', { name: /Close/ }).click();
  await expect(film).toBeHidden();
  await expect(video).toHaveJSProperty('paused', true);
}

test('the film plays, replays, and pauses when dismissed', async ({ page }) => {
  await verifyFilm(page);
});

if (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) {
  test('the film plays in native Chrome on first click and after reopening', async ({
    baseURL,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Desktop Chrome only');
    const chrome = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
    try {
      const page = await chrome.newPage({ baseURL });
      await verifyFilm(page, true);
      await expect(page.locator('#dial-film video')).toHaveJSProperty(
        'currentSrc',
        new URL('/assets/Dial-Arc.mp4', baseURL).href,
      );
    } finally {
      await chrome.close();
    }
  });
}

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
