import { existsSync } from 'node:fs';
import { serveFilmRanges } from '../support/film-ranges.mjs';
import { chromium, test, expect } from '@playwright/test';
import { DialPage } from '../support/dial-page.mjs';

const weekLocales = ['en', 'zh-hant'];
const introOrder = (lang) =>
  weekLocales.includes(lang)
    ? ['.week-nav .brand', '.week-category', '#dial-title', '.week-description', '.week-actions']
    : [
        '.dial-brandline',
        '#dial-title',
        '.dial-category',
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

  const ctaRow = page.locator('.week-actions');
  const heroShot = page.locator('#sample');

  const ctaBox = await ctaRow.boundingBox();
  const shotBox = await heroShot.boundingBox();
  const viewport = page.viewportSize();

  expect(ctaBox).toBeTruthy();
  expect(shotBox).toBeTruthy();
  expect(viewport).toBeTruthy();

  expect(shotBox.y).toBeGreaterThanOrEqual(ctaBox.y + ctaBox.height - 1);
  expect(shotBox.y).toBeLessThan(viewport.height);
});

for (const lang of [...weekLocales, 'de', 'ar', 'ja']) {
  test(`@mobile-only hero reads in order on ${lang}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'hero order check runs on mobile-webkit only');

    await page.setViewportSize({ width: 375, height: 812 });
    const dial = new DialPage(page);
    await dial.goto(lang);

    assertAscending(
      await heroTops(page, [
        ...introOrder(lang),
        ...(weekLocales.includes(lang)
          ? ['#sample', '.example-band', '#plans']
          : ['.dial-phone-hero']),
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

test('the English hero links to the converter without a regional qualifier', async ({ page }) => {
  await new DialPage(page).goto('en');
  const link = page.locator('.week a[href="/dial/unit-converter/"]');
  await expect(link).toBeVisible();
  await expect(link).toContainText(/unit converter/i);
  await expect(link).not.toContainText(/\b(?:US|U\.S|United States)\b/i);
});

const films = [
  {
    name: 'Watch the iPhone demo',
    section: '.dial-logging',
    badgeSection: '.week-actions',
    title: 'Dial on iPhone',
    id: 'P96crWinfRI',
    path: '/assets/Dial-Arc.mp4',
    asset: 'dial-arc',
    credit: 'Life in Silico by Scott Buckley',
    transcript: 'When was my last shot?',
    duration: 20,
  },
  {
    name: 'See it on Watch',
    section: '.dial-watch-band .dial-watch-actions',
    title: 'Dial Pro on Apple Watch',
    id: '5LLzdcIlo3w',
    path: '/assets/dial-watch.mp4',
    asset: 'dial-watch',
    credit: 'Deep Techno Ambience by Alejandro Magaña via Mixkit',
    transcript: 'calculated from your dose history',
    duration: 15,
  },
  {
    name: 'See it in 15s',
    section: '.dial-converter-links',
    url: '/dial/unit-converter/',
    title: 'Dial unit converter',
    id: 'EazQRcejK3k',
    path: '/assets/dial-converter.mp4',
    asset: 'dial-converter',
    credit: 'Digital Clouds via Mixkit',
    transcript: 'Your prescriber sets the dose.',
    duration: 15,
  },
];

async function verifyFilm(page, expected, requirePlayback = false) {
  const { path, id, asset } = expected;
  const requests = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      /(^|\.)(youtube(-nocookie)?\.com|ytimg\.com|googlevideo\.com)$/.test(url.hostname) ||
      /^\/assets\/dial-(watch|arc|converter)(?:\.(?:mp4|vtt)|-poster\.jpg)$/i.test(url.pathname)
    )
      requests.push(url.href);
  });
  await page.route('https://www.youtube-nocookie.com/embed/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Embedded player</title>' }),
  );
  await serveFilmRanges(page, path);
  if (expected.url) {
    await page.goto(expected.url);
    await expect(page.locator('.dial-converter a[href="/dial/#how-it-works"]')).toBeVisible();
    await expect(page.locator('main video')).toHaveCount(0);
  } else {
    await new DialPage(page).goto();
  }
  expect(requests).toEqual([]);
  await page.locator('#dial-local-player').evaluate((template) => {
    template.content.querySelector('video').setAttribute('muted', '');
    document.addEventListener(
      'play',
      ({ target }) => {
        if (target instanceof HTMLMediaElement) target.muted = true;
      },
      true,
    );
  });
  const section = page.locator(expected.section);
  const opener = section.getByRole('link', { name: expected.name });
  await expect(
    page.locator(expected.badgeSection ?? expected.section).locator('.app-store-badge-link'),
  ).toBeVisible();
  const film = page.getByRole('dialog', { name: 'Dial product film' });
  const video = page.locator('#dial-film video');
  const frame = film.locator('iframe');
  const replay = film.getByRole('button', { name: 'Replay' });
  const local = film.getByRole('link', { name: 'Play MP4' });
  const youtube = film.getByRole('link', { name: 'Watch on YouTube' });
  await expect(film).toBeHidden();
  await expect(page.locator('#dial-film iframe')).toHaveCount(0);
  await expect(video).toHaveCount(0);
  await expect(opener).toHaveAttribute('href', path);
  await opener.click();
  await expect(film).toBeVisible();
  await expect(film.getByRole('button', { name: 'Close film' })).toBeFocused();
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('title', expected.title);
  await expect(frame).toHaveAttribute('aria-describedby', 'dial-transcript');
  await expect(frame).toHaveAttribute('allow', /autoplay/);
  await expect(youtube).toHaveAttribute('href', `https://www.youtube.com/watch?v=${id}`);
  const embed = new URL(await frame.getAttribute('src'));
  expect(embed.origin).toBe('https://www.youtube-nocookie.com');
  expect(embed.pathname).toBe(`/embed/${id}`);
  expect(embed.searchParams.get('autoplay')).toBe('1');
  expect(embed.searchParams.get('playsinline')).toBe('1');
  await expect.poll(() => requests).toEqual([embed.href]);
  await replay.click();
  await expect.poll(() => requests).toEqual([embed.href, embed.href]);
  await expect(frame).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(film).toBeHidden();
  await expect(page.locator('#dial-film iframe')).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(frame).toBeVisible();
  await expect(local).toHaveAttribute('href', path);
  await local.click();
  await expect(frame).toHaveCount(0);
  await expect(video).toHaveJSProperty('muted', true);
  await expect(video).toHaveJSProperty('controls', true);
  await expect(video).toHaveJSProperty('playsInline', true);
  await expect(video).toHaveJSProperty('autoplay', false);
  await expect(film).toContainText(expected.credit);
  await expect(video).toHaveJSProperty(
    'poster',
    new URL(`/assets/${asset}-poster.jpg`, page.url()).href,
  );
  await expect(video).toHaveAttribute('aria-label', expected.title);
  await expect(video).toHaveAttribute('aria-describedby', 'dial-transcript');
  await expect(video.locator('track[kind="captions"][srclang="en"]')).toHaveJSProperty(
    'src',
    new URL(`/assets/${asset}.vtt`, page.url()).href,
  );
  await expect(film.locator('#dial-transcript')).toContainText(expected.transcript);
  const supportsFilm = await video.evaluate((el) =>
    el.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'),
  );
  if (requirePlayback) {
    expect(supportsFilm).toBeTruthy();
    await page.waitForFunction(() => {
      const player = document.querySelector('#dial-film video');
      return player && player.readyState >= player.HAVE_FUTURE_DATA;
    });
  }
  if (supportsFilm) {
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeGreaterThan(0);
    await expect(video).toHaveJSProperty('error', null);
    await expect.poll(() => video.evaluate((el) => el.currentSrc)).not.toBe('');
    await expect.poll(() => video.evaluate((el) => el.duration)).toBeCloseTo(expected.duration, 1);
    await expect
      .poll(() => video.evaluate((el) => el.seekable.length && el.seekable.end(0)))
      .toBeGreaterThan(10);
    await video.evaluate((el) => {
      el.pause();
      el.currentTime = 10;
    });
    await expect.poll(() => video.evaluate((el) => el.currentTime)).toBeCloseTo(10, 1);
    await replay.click();
    await expect.poll(() => video.evaluate((el) => !el.paused && el.currentTime < 5)).toBe(true);
  } else {
    await expect(video).toHaveJSProperty('src', new URL(path, page.url()).href);
  }
  await page.keyboard.press('Escape');
  await expect(film).toBeHidden();
  await expect(video).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(film).toBeVisible();
  await expect(frame).toBeVisible();
  await local.click();
  if (requirePlayback)
    await expect(video).toHaveJSProperty('currentSrc', new URL(path, page.url()).href);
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
  await expect(video).toHaveCount(0);
}

for (const film of films) {
  test(`${film.title} loads YouTube only on demand, replays, supports local playback and removes players on close`, async ({
    page,
  }) => {
    await verifyFilm(page, film);
  });
}

if (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) {
  for (const film of films) {
    test(`${film.title} supports native Chrome playback`, async ({ baseURL, browserName }) => {
      test.skip(browserName !== 'chromium', 'Desktop Chrome only');
      const chrome = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
      try {
        const page = await chrome.newPage({ baseURL });
        await verifyFilm(page, film, true);
      } finally {
        await chrome.close();
      }
    });
  }
}

test('the live ring yields to the still capture when reduced motion is enabled', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const dial = new DialPage(page);
  await dial.goto('de');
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

test('the German page retains its localized countdown and original hero actions', async ({
  page,
}) => {
  const dial = new DialPage(page);
  await dial.goto('de');
  await expect(page.locator('.dial-hero #dial-title')).toHaveText(
    'Dein Tagebuch für die Abnehmspritze.',
  );
  await expect(page.locator('.dial-hero .dial-phone-hero img')).toHaveAttribute(
    'src',
    '/assets/dial-web-today-arc-de.webp',
  );
  await expect(page.locator('.dial-hero .dial-play')).toHaveAttribute('href', '#how-it-works');
  await expect(page.locator('.dial-hero .dial-actions-primary #hero-primary-cta')).toHaveAttribute(
    'href',
    /apps\.apple\.com\/de\/app\/id6789408903\?.*ct=site-dial/,
  );
  await expect(page.locator('script[src^="/dial-ribbon.js"]')).toHaveCount(1);
  await expect(page.locator('.week-nav, #sample, dial-paper-waves, dial-sample-chart')).toHaveCount(
    0,
  );
});
