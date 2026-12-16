import { test, expect } from '@playwright/test';
import { loadYaml } from '../support/yaml.mjs';

const territoryPrices = loadYaml('_data/dial_territory_prices.yml');

const pickCountryLanguage = async (page, country, hreflang) => {
  const picker = page.locator('.nav-lang-picker');
  await picker.locator(':scope > summary').click();
  await expect(page.locator('.nav-lang-dialog')).toBeVisible();
  const grouped = page.locator(`details.nav-lang-country[data-country="${country}"]`);
  const link = page.locator(`a[data-country="${country}"][hreflang="${hreflang}"]`);
  if ((await grouped.count()) > 0) {
    const summary = grouped.locator(':scope > summary');
    await summary.scrollIntoViewIfNeeded();
    await summary.click();
  }
  await expect(link).toBeVisible();
  const nextPath = new URL(await link.getAttribute('href'), page.url()).pathname;
  await Promise.all([page.waitForURL((url) => url.pathname === nextPath), link.click()]);
};

const stored = (page) =>
  page.evaluate(() => ({
    locale: localStorage.getItem('zentsu-locale'),
    country: localStorage.getItem('zentsu-dial-country'),
    currency: localStorage.getItem('zentsu-dial-currency'),
  }));

test.describe('Dial download links', () => {
  const destinations = (page) =>
    page
      .locator('a[href*="apps.apple.com/"][href*="id6789408903"]')
      .evaluateAll((links) => links.map((link) => link.href));

  test('both English import links follow the selected country and survive reload', async ({
    page,
  }) => {
    await page.goto('/dial/import-dose-history/');
    const original = await destinations(page);
    expect(original).toHaveLength(2);
    for (const link of original) {
      expect(new URL(link).pathname).toBe('/us/app/id6789408903');
      expect(new URL(link).searchParams.get('ct')).toBe('g-en');
    }
    for (const country of ['tw', 'br']) {
      await pickCountryLanguage(page, country, 'en');
      const expected = original.map((link) => link.replace('/us/app/', `/${country}/app/`));
      expect(await destinations(page)).toEqual(expected);
      await page.reload();
      expect(await destinations(page)).toEqual(expected);
    }
  });

  test('a language change keeps the storefront, campaign and custom product page', async ({
    page,
  }) => {
    await page.goto('/pt/dial/medication-log/?from=ai-chatgpt');
    const original = await destinations(page);
    expect(original).toHaveLength(3);
    for (const link of original) {
      const url = new URL(link);
      expect(url.pathname).toBe('/br/app/id6789408903');
      expect(url.searchParams.get('ppid')).toBeTruthy();
      expect(url.searchParams.get('ct')).toBe('ai-chatgpt');
    }
    await pickCountryLanguage(page, 'us', 'pt');
    expect(await destinations(page)).toEqual(
      original.map((link) => link.replace('/br/app/', '/us/app/')),
    );
    await pickCountryLanguage(page, 'br', 'en');
    await expect(page).toHaveURL(/\/dial\/medication-log\/\?from=ai-chatgpt$/);
    const translated = await destinations(page);
    expect(translated.length).toBeGreaterThanOrEqual(2);
    for (const link of translated) {
      expect(new URL(link).pathname).toBe('/br/app/id6789408903');
      expect(new URL(link).searchParams.get('ct')).toBe('ai-chatgpt');
    }
  });

  test('the English missed-dose article, support and privacy follow the same selection', async ({
    page,
  }) => {
    await page.goto('/blog/2026/missed-glp-1-dose-what-to-record/');
    const [article] = await destinations(page);
    expect(new URL(article).pathname).toBe('/us/app/id6789408903');
    await pickCountryLanguage(page, 'tw', 'en');
    expect(await destinations(page)).toEqual([article.replace('/us/app/', '/tw/app/')]);
    for (const path of ['/dial/support/', '/dial/privacy/']) {
      await page.goto(path);
      const [link] = await destinations(page);
      expect(new URL(link).pathname).toBe('/tw/app/id6789408903');
      await pickCountryLanguage(page, 'br', 'en');
      expect(await destinations(page)).toEqual([link.replace('/tw/app/', '/br/app/')]);
      await pickCountryLanguage(page, 'tw', 'en');
    }
    await page.goto('/dial/unit-converter/');
    const campaign = await destinations(page);
    expect(campaign.length).toBeGreaterThan(0);
    for (const link of campaign) expect(new URL(link).pathname).toBe('/us/app/id6789408903');
  });

  test('an unknown saved country leaves the guide storefront intact', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zentsu-dial-country', 'zz'));
    await page.goto('/zh-hant/dial/import-dose-history/');
    const links = await destinations(page);
    expect(links).toHaveLength(2);
    for (const link of links) expect(new URL(link).pathname).toBe('/tw/app/id6789408903');
  });
});

test.describe('country picker', () => {
  test.use({ locale: 'en-US' });

  test('an explicit choice survives a reload and a move to another Dial page', async ({ page }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dial\/$/);

    await pickCountryLanguage(page, 'jp', 'ja');
    expect(await stored(page)).toMatchObject({ locale: 'ja', country: 'jp' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/ja\/dial\/$/);

    await page.goto('/ja/dial/support/', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/ja\/dial\/support\/$/);

    await page.goto('/ja/dial/', { waitUntil: 'networkidle' });
    await pickCountryLanguage(page, 'de', 'de');
    expect(await stored(page)).toMatchObject({ locale: 'de', country: 'de' });

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/de\/dial\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  });

  test('Canada offers English and French on the same storefront', async ({ page }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    await pickCountryLanguage(page, 'ca', 'fr');
    await expect(page).toHaveURL(/\/fr\/dial\/$/);
    expect(await stored(page)).toMatchObject({ locale: 'fr', country: 'ca' });
    if (territoryPrices.CAN) {
      await expect(page.locator('[data-dial-price="lifetime"]').first()).toHaveText(
        territoryPrices.CAN.lifetime_display,
      );
      const faq = page.locator('.dial-faq');
      for (const plan of ['annual', 'monthly', 'lifetime']) {
        await expect(faq.locator(`[data-dial-price="${plan}"]`)).toHaveText(
          territoryPrices.CAN[`${plan}_display`],
        );
      }
      await expect(faq.locator('[data-dial-price-note]')).toHaveText(
        await page.locator('.dial-plans [data-dial-price-note]').textContent(),
      );
    }
    await expect(page.locator('#hero-primary-cta')).toHaveAttribute('href', /apps\.apple\.com\/ca\//);
  });

  test('Switzerland offers German, English, French, and Italian', async ({ page }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    const picker = page.locator('.nav-lang-picker');
    await picker.locator(':scope > summary').click();
    await page.locator('details.nav-lang-country[data-country="ch"] > summary').click();
    await expect(picker.locator('a[data-country="ch"][hreflang="de"]')).toBeVisible();
    await expect(picker.locator('a[data-country="ch"][hreflang="en"]')).toBeVisible();
    await expect(picker.locator('a[data-country="ch"][hreflang="fr"]')).toBeVisible();
    await expect(picker.locator('a[data-country="ch"][hreflang="it"]')).toBeVisible();
  });

  test('United States extras keep the US storefront', async ({ page }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    await pickCountryLanguage(page, 'us', 'es-MX');
    await expect(page).toHaveURL(/\/es\/dial\/$/);
    expect(await stored(page)).toMatchObject({ locale: 'es-MX', country: 'us' });
    if (territoryPrices.USA) {
      await expect(page.locator('[data-dial-price="lifetime"]').first()).toHaveText(
        territoryPrices.USA.lifetime_display,
      );
    }
    await expect(page.locator('#hero-primary-cta')).toHaveAttribute('href', /apps\.apple\.com\/us\//);
  });

  test('Catalan /ca/ is Spain, not Canada', async ({ page }) => {
    await page.goto('/ca/dial/', { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.locator('a[data-country="es"][hreflang="ca"]')).toHaveCount(1);
    await page.locator('.nav-lang-picker > summary').click();
    await page.locator('details.nav-lang-country[data-country="ca"] > summary').click();
    await expect(page.locator('a[data-country="ca"][hreflang="en"]')).toBeVisible();
    await expect(page.locator('a[data-country="ca"][hreflang="fr"]')).toBeVisible();
    await expect(page.locator('a[data-country="ca"][hreflang="ca"]')).toHaveCount(0);
  });

  test('picking a country sets that storefront currency; a later currency click persists', async ({
    page,
  }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    await pickCountryLanguage(page, 'jp', 'ja');
    const afterCountry = await stored(page);
    expect(afterCountry.country).toBe('jp');
    expect(afterCountry.currency).toBe(territoryPrices.JPN?.currency || afterCountry.currency);

    await page.locator('.dial-currency details summary').click();
    await page.locator('[data-dial-currency="EUR"]').click();
    expect(await stored(page)).toMatchObject({ country: 'jp', currency: 'EUR' });
    await page.reload({ waitUntil: 'networkidle' });
    expect(await stored(page)).toMatchObject({ country: 'jp', currency: 'EUR' });
  });
});

test.describe('first visit without a stored choice', () => {
  test.use({ locale: 'de-DE' });

  test('a German browser keeps the requested English page', async ({ page }) => {
    await page.goto('/dial/', { waitUntil: 'networkidle' });
    expect(new URL(page.url()).pathname).toBe('/dial/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});

test.describe('explicit translated routes', () => {
  test.use({ locale: 'en-US' });

  for (const path of ['/dial/', '/de/dial/', '/ar/dial/', '/es/dial/', '/es-es/dial/', '/ca/dial/']) {
    const langs = {
      '/dial/': 'en',
      '/ar/dial/': 'ar',
      '/de/dial/': 'de',
      '/es/dial/': 'es-MX',
      '/es-es/dial/': 'es-ES',
      '/ca/dial/': 'ca',
    };
    test(`an explicit ${path} route stays localized with an English browser`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
      await expect(page.locator('html')).toHaveAttribute('lang', langs[path]);
    });

    test(`an explicit ${path} route ignores a conflicting saved preference`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('zentsu-locale', 'ja'));
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page).toHaveURL(new RegExp(`${path.replaceAll('/', '\\/')}$`));
      await expect(page.locator('html')).toHaveAttribute('lang', langs[path]);
    });
  }
});
