import { test, expect } from '@playwright/test';
import { loadYaml } from '../support/yaml.mjs';
import { DialPage } from '../support/dial-page.mjs';

const campaign = loadYaml('_data/dial_campaign.yml');
const providerToken = String(campaign.provider_token ?? '').trim();

test('english App Store links and JSON-LD stay untagged', async ({ page }) => {
  const dial = new DialPage(page);
  await dial.goto('en');

  const storeLinks = page.locator(
    'main a[href*="apps.apple.com"], .dial-sticky-cta a[href*="apps.apple.com"]',
  );
  const hrefs = await storeLinks.evaluateAll((nodes) =>
    nodes.map((node) => ({
      href: node.href,
      rel: node.getAttribute('rel') ?? '',
    })),
  );

  expect(hrefs.length).toBeGreaterThan(0);

  const ctValues = new Set();
  for (const { href, rel } of hrefs) {
    expect(href).toContain('id6789408903');
    expect(rel).toMatch(/noopener/);

    if (providerToken) {
      const url = new URL(href);
      expect(url.searchParams.get('pt')).toBe(providerToken);
      ctValues.add(url.searchParams.get('ct'));
    }
  }

  if (providerToken) {
    expect(ctValues).toEqual(new Set([campaign.campaigns.landing]));
  }

  const app = await dial.jsonLd('SoftwareApplication');
  for (const field of ['downloadUrl', 'installUrl']) {
    const url = new URL(app[field]);
    expect(url.searchParams.get('pt')).toBeNull();
    expect(url.searchParams.get('ct')).toBeNull();
  }

  for (const sameAs of app.sameAs) {
    const url = new URL(sameAs);
    expect(url.searchParams.get('pt')).toBeNull();
    expect(url.searchParams.get('ct')).toBeNull();
  }
});

const storeLinkSelector = 'a[href*="apps.apple.com"]';

async function storeHrefs(page, path, referer) {
  await page.goto(path, { waitUntil: 'networkidle', referer });
  return page.locator(storeLinkSelector).evaluateAll((nodes) => nodes.map((node) => node.href));
}

async function expectCampaign(hrefs, token) {
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    const url = new URL(href);
    expect(url.searchParams.get('ct')).toBe(token);
    expect(url.searchParams.get('pt')).toBe(providerToken);
    expect(url.searchParams.get('mt')).toBe(String(campaign.media_type));
  }
}

for (const [path, country, group, source] of [
  ['/dial/medication-log/', 'us', 'g-en', 'ig-us'],
  ['/ko/dial/import-dose-history/', 'kr', 'g-kr', 'ig-kr'],
  ['/ko/dial/eppe/', 'kr', 'g-kr', 'ig-kr'],
  ['/ko/dial/printable-dose-log/', 'kr', 'g-kr', 'ig-kr'],
  ['/ko/dial/injection-site-rotation/', 'kr', 'g-kr', 'ig-kr'],
]) {
  test(`all App Store links on ${path} use the general listing and keep the guide campaign`, async ({
    page,
  }) => {
    for (const [query, referer, expected] of [
      ['', undefined, group],
      ['?from=unknown', undefined, group],
      ['', 'https://www.google.com/', group],
      ['?from=unknown', 'https://www.google.com/', group],
      [`?from=${source}`, 'https://www.google.com/', source],
    ]) {
      const links = await storeHrefs(page, path + query, referer);
      await expectCampaign(links, expected);
      await expect(page.locator(`nav ${storeLinkSelector}`)).toHaveCount(1);
      await expect(page.locator(`main ${storeLinkSelector}`).first()).toBeVisible();
      for (const href of links) {
        const url = new URL(href);
        expect(url.pathname).toBe(`/${country}/app/id6789408903`);
        expect(url.searchParams.has('ppid')).toBe(false);
      }
      await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute(
        'content',
        `app-id=6789408903, affiliate-data=ct=${campaign.campaigns.banner}&pt=${providerToken}`,
      );
    }
  });
}

test('a Grok visit carries through to Dial without overwriting placement links', async ({
  page,
}) => {
  const guide = '/zh-hant/dial/import-dose-history/';
  await expectCampaign(await storeHrefs(page, guide, 'https://grok.com/'), 'ai-grok');
  await expectCampaign(await storeHrefs(page, '/dial/unit-converter/'), 'site-us-01');
  await expectCampaign(await storeHrefs(page, '/zh-hant/dial/'), 'ai-grok');
  await expectCampaign(await storeHrefs(page, '/dial/?from=x-en'), 'x-en');
});

test('X and lookalike domains keep the original guide campaign', async ({ page }) => {
  for (const referer of ['https://x.com/', 'https://chatgpt.com.example.org/']) {
    await expectCampaign(await storeHrefs(page, '/pt/dial/import-dose-history/', referer), 'g-br');
  }
});

test('a tagged visit from the English X profile carries x-en', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/dial/?from=x-en'), 'x-en');
});

test('a tagged visit from the Japanese X profile carries x-jp', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/ja/dial/?from=x-jp'), 'x-jp');
});

test('no parameter and unknown values leave store links as built', async ({ page }) => {
  for (const path of ['/dial/', '/ja/dial/']) {
    const built = await storeHrefs(page, path);
    for (const query of ['?from=other', '?from=', '?from=X-EN', '?from=constructor', '?ct=x-en']) {
      expect(await storeHrefs(page, `${path}${query}`)).toEqual(built);
    }
  }
});

test('the referrer script sends no request of its own', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await storeHrefs(page, '/dial/?from=x-en');
  expect(requests.filter((path) => /referrer/.test(path))).toEqual(['/dial-referrer.js']);
});

test('a tagged visit from the Taiwan X profile carries x-tw', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/zh-hant/dial/?from=x-tw'), 'x-tw');
});

test('a tagged visit from the Taiwan Instagram profile carries ig-tw', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/zh-hant/dial/?from=ig-tw'), 'ig-tw');
});

test('a tagged visit from the Korean Instagram profile carries ig-kr', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/ko/dial/?from=ig-kr'), 'ig-kr');
});

test('a tagged visit from the Spanish Instagram profile carries ig-es', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/es-es/dial/?from=ig-es'), 'ig-es');
});

test('a tagged visit from the US Instagram profile carries ig-us', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/dial/?from=ig-us'), 'ig-us');
});

for (const token of ['yt-shorts', 'yt-profile', 'yt-last-shot']) {
  test(`Dial links retain the ${token} campaign outside the converter`, async ({ page }) => {
    await expectCampaign(await storeHrefs(page, `/dial/?from=${token}`), token);
    await expect(page.locator('.week-nav .nav-cta')).toHaveAttribute(
      'href',
      new RegExp('ct=' + token + '&'),
    );
    await expectCampaign(await storeHrefs(page, '/de/dial/'), token);
    await expect(page.locator('.dial-sticky-cta [data-dial-store-link]')).toHaveCount(2);
    await expectCampaign(
      await storeHrefs(page, `/dial/unit-converter/?from=${token}`),
      'site-us-01',
    );
    await expectCampaign(await storeHrefs(page, '/dial/'), token);
  });
}

test('US converter keeps web and Reel campaigns separate from the session', async ({ page }) => {
  const path = '/dial/unit-converter/';
  await storeHrefs(page, '/dial/?from=x-en');
  await expect(page.locator(`.week a[href="${path}"]`)).toBeVisible();
  await expectCampaign(await storeHrefs(page, path), 'site-us-01');
  await expectCampaign(await storeHrefs(page, `${path}?from=ig-us-01`), 'ig-us-01');
  await expectCampaign(await storeHrefs(page, `${path}?from=other`), 'site-us-01');
  await expectCampaign(await storeHrefs(page, '/dial/'), 'x-en');
  await page.goto('/ja/dial/');
  await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0);
});

test('the ring gallery keeps its web and YouTube campaigns separate from the session', async ({
  page,
}) => {
  await expectCampaign(await storeHrefs(page, '/dial/?from=x-en'), 'x-en');
  const path = '/dial/ring-styles/';
  await expect(
    page.getByRole('link', { name: 'Preview free and Pro countdown rings' }),
  ).toHaveAttribute('href', path);
  await expectCampaign(await storeHrefs(page, path), campaign.campaigns.ring_styles);
  await expectCampaign(await storeHrefs(page, `${path}?from=yt-rings`), 'yt-rings');
  await expectCampaign(
    await storeHrefs(page, `${path}?from=other`),
    campaign.campaigns.ring_styles,
  );
  await expectCampaign(await storeHrefs(page, '/dial/'), 'x-en');
});

test('the English plans link previews all five free rings and opens the full gallery', async ({
  page,
}) => {
  await page.goto('/dial/');
  const link = page.getByRole('link', { name: 'Preview free and Pro countdown rings' });
  await link.scrollIntoViewIfNeeded();
  const samples = link.locator('img');
  await expect(samples).toHaveCount(5);
  await expect(link).toContainText('Five free rings in Settings → Appearance.');
  await expect(link).toContainText('Dial Pro adds eight more.');
  for (const sample of await samples.all()) {
    await expect(sample).toHaveAttribute('alt', '');
    await expect(sample).toBeVisible();
    await expect(sample).toBeInViewport({ ratio: 1 });
    await expect.poll(() => sample.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  }
  const sources = await samples.evaluateAll((images) => images.map((image) => image.currentSrc));
  expect(new Set(sources).size).toBe(5);
  await link.press('Enter');
  await expect(page).toHaveURL(/\/dial\/ring-styles\/$/);
});

test('the ring gallery separates five free rings and eight Dial Pro rings', async ({ page }) => {
  await page.goto('/dial/ring-styles/');
  await expect(page.locator('#ring-ad-title')).toHaveText('Eight countdown rings in Dial Pro');
  const internalNames =
    /\b(?:radial ?dot ?matrix|(?:kinetic ?)?wedges|harmonic ?halo|liquid ?reservoir|liquid ?ribbon|mercury|tide|prism|loom|ember|frost|bloom|dunes)\b/i;
  await expect(page.locator('main')).not.toContainText(internalNames);
  for (const meta of [
    'name="description"',
    'property="og:description"',
    'name="twitter:description"',
  ]) {
    await expect(page.locator(`meta[${meta}]`)).toHaveAttribute(
      'content',
      /five free styles and eight Dial Pro styles/,
    );
    await expect(page.locator(`meta[${meta}]`)).not.toHaveAttribute('content', internalNames);
  }
  const groups = [
    [
      'Free',
      [
        'three rows of dots',
        'a circle split into seven segments',
        'fine overlapping curves',
        'a circle filling from the bottom',
        'a rounded arc with a dot at the tip',
      ],
    ],
    [
      'Dial Pro',
      [
        'a band of liquid silver',
        'a blue wave',
        'a spectrum of colored bars',
        'woven strands of gold and violet',
        'a glowing orange arc',
        'delicate ice crystals',
        'a green vine with pink blossoms',
        'ripples of golden sand',
      ],
    ],
  ];
  await expect(page.locator('.ring-group')).toHaveText(groups.map(([label]) => label));
  const styles = groups.flatMap(([label, descriptions]) =>
    descriptions.map((description) => ({ description, label })),
  );
  const choices = page.getByRole('radio');
  await expect(choices).toHaveCount(styles.length);
  await expect(choices.first()).toBeChecked();
  for (const [index, choice] of (await choices.all()).entries()) {
    const { description, label } = styles[index];
    await expect(choice).toHaveAccessibleName(`${label}, ${description}`);
    await choice.check();
    await expect(page.locator('.ring-gallery figure:visible figcaption')).toHaveText(label);
    const selected = page.locator('.ring-gallery figure:visible img');
    const thumbnail = page.locator('.ring-gallery label img').nth(index);
    await expect(selected).toHaveAttribute('src', await thumbnail.getAttribute('src'));
    await expect(selected).toHaveJSProperty('naturalWidth', 780);
  }
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect
    .poll(() =>
      page.locator('.ring-gallery figure:visible img').evaluate((image) => image.currentSrc),
    )
    .toMatch(/Dunes\.dark\.png$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function followFooter(page, path, token) {
  await page.locator(`footer a[href*="${path}"]`).first().click();
  await page.waitForURL((url) => url.pathname === path);
  await expectCampaign(
    await page.locator(storeLinkSelector).evaluateAll((nodes) => nodes.map((node) => node.href)),
    token,
  );
}

test('Instagram reaches the Store via a guide and a linked Dial article', async ({ page }) => {
  await page.goto('/dial/?from=ig-us');
  await followFooter(page, '/dial/import-dose-history/', 'ig-us');
  await followFooter(page, '/blog/2026/missed-glp-1-dose-what-to-record/', 'ig-us');
  await expect(page.locator('meta[name="apple-itunes-app"]')).toHaveAttribute(
    'content',
    /ct=site-dial-banner/,
  );
});

async function blockSessionStorage(page) {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Denied', 'SecurityError');
      },
    }),
  );
}

test('blocked storage carries Instagram through the inline English missed-dose article', async ({
  page,
}) => {
  await blockSessionStorage(page);
  await page.goto('/pt/dial/missed-dose/?from=ig-br&extra=private');
  const article = '/blog/2026/missed-glp-1-dose-what-to-record/';
  await page.locator(`main a[href*="${article}"]`).click();
  await page.waitForURL(article + '?from=ig-br');
  await expectCampaign(
    await page.locator(storeLinkSelector).evaluateAll((nodes) => nodes.map((node) => node.href)),
    'ig-br',
  );
});

test('blocked storage carries detected Grok traffic but leaves search visits on guide campaigns', async ({
  page,
}) => {
  await blockSessionStorage(page);
  const guide = '/pt/dial/import-dose-history/';
  await expectCampaign(await storeHrefs(page, guide, 'https://google.com.br/'), 'g-br');
  await followFooter(page, '/pt/dial/medication-log/', 'g-br');
  expect(new URL(page.url()).search).toBe('');
  await page.goto(guide + '?extra=private', { referer: 'https://grok.com/chat/private' });
  await followFooter(page, '/pt/dial/medication-log/', 'ai-grok');
  expect(new URL(page.url()).search).toBe('?from=ai-grok');
});

test('blocked storage carries only the approved Instagram source across Brazilian guides', async ({
  page,
}) => {
  await blockSessionStorage(page);
  await page.goto('/pt/dial/?from=ig-br&extra=private');
  await expect(page.locator('footer a[href="/"]')).toHaveCount(1);
  await followFooter(page, '/pt/dial/import-dose-history/', 'ig-br');
  await followFooter(page, '/pt/dial/medication-log/', 'ig-br');
  expect(new URL(page.url()).search).toBe('?from=ig-br');
  await page.goto('/pt/dial/?from=unknown');
  await followFooter(page, '/pt/dial/import-dose-history/', 'g-br');
  expect(new URL(page.url()).search).toBe('');
});

test('notes, support and privacy do not count as guides', async ({ page }) => {
  await expectCampaign(await storeHrefs(page, '/pt/dial/support/'), 'site-dial');
  await expectCampaign(await storeHrefs(page, '/pt/dial/privacy/'), 'site-dial');
  await expectCampaign(await storeHrefs(page, '/zh-hant/notes/2026-12-04-tw-1/'), 'notes-tw');
  await page.goto('/zh-hant/notes/?from=ig-tw');
  await page.locator('.note-list a').first().click();
  await expect(page.locator('.note-links a[href*="apps.apple.com"]')).toHaveAttribute(
    'href',
    /ct=ig-tw&/,
  );
});

for (const token of [
  'yt-week-en',
  'ig-week-en',
  'ig-week-a',
  'ig-week-b',
  'ig-week-c',
  'ig-week-tw',
]) {
  test('Dial keeps the distinct ' + token + ' campaign on Store links', async ({ page }) => {
    const path = token.endsWith('-tw') ? '/zh-hant/dial/' : '/dial/';
    await expectCampaign(await storeHrefs(page, path + '?from=' + token), token);
    await expectCampaign(await storeHrefs(page, path), token);
  });
}
