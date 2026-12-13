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

async function storeHrefs(page, path) {
  await page.goto(path, { waitUntil: 'networkidle' });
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

test('US converter keeps web and Reel campaigns separate from the session', async ({ page }) => {
  const path = '/dial/unit-converter/';
  await storeHrefs(page, '/dial/?from=x-en');
  await expect(page.locator(`.dial-hero a[href="${path}"]`)).toBeVisible();
  await expectCampaign(await storeHrefs(page, path), 'site-us-01');
  await expectCampaign(await storeHrefs(page, `${path}?from=ig-us-01`), 'ig-us-01');
  await expectCampaign(await storeHrefs(page, `${path}?from=other`), 'site-us-01');
  await expectCampaign(await storeHrefs(page, '/dial/'), 'x-en');
  await page.goto('/ja/dial/');
  await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0);
});

test('all five rings are free and the Dial Pro ad keeps its campaign', async ({ page }) => {
  await expectCampaign(
    await storeHrefs(page, '/dial/ring-styles/'),
    campaign.campaigns.ring_styles,
  );
  await expect(page.locator('#ring-ad-title')).toHaveText(
    'Five new ring styles are coming to Dial Pro',
  );
  const choices = page.getByRole('radio');
  await expect(choices).toHaveCount(5);
  await expect(page.locator('.ring-offer')).toContainText('All five rings are free.');
  await expect(page.locator('.ring-gallery figcaption')).toHaveCount(0);
  for (const [index, choice] of (await choices.all()).entries()) {
    await expect(choice).toHaveAccessibleName(new RegExp(`^Preview ${index + 1} of 5, .+`));
    await choice.check();
    const selected = page.locator('.ring-gallery figure:visible img');
    const thumbnail = page.locator('.ring-gallery label img').nth(index);
    await expect(selected).toHaveAttribute('src', await thumbnail.getAttribute('src'));
  }
});
