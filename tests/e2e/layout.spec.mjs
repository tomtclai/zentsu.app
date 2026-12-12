import { test, expect } from '@playwright/test';
import { loadYaml } from '../support/yaml.mjs';
import { DialPage } from '../support/dial-page.mjs';

const alternates = loadYaml('_data/alternates.yml').dial;
const locales = ['en', 'de', 'ar', 'ja'];

test('Today switches appearance and keeps the red level chart', async ({ page }) => {
  await page.goto('/dial/');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const suffix = colorScheme === 'light' ? '-light' : '';
    for (const selector of ['.dial-phone-hero img', '.dial-example img']) {
      const shot = page.locator(selector);
      await expect
        .poll(() =>
          shot.evaluate((img) => img.currentSrc && new URL(img.currentSrc).pathname.split('.')[0]),
        )
        .toBe(`/assets/dial-web-today-arc-en${suffix}`);
      const colors = await shot.evaluate(async (img) => {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 450;
        canvas.height = 978;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 450, 978);
        const pixels = ctx.getImageData(30, 700, 360, 130).data;
        let red = 0;
        let teal = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] - pixels[i + 1] > 60) red++;
          if (pixels[i + 1] - pixels[i] > 60) teal++;
        }
        return { red, teal };
      });
      expect(colors.red).toBeGreaterThan(250);
      expect(colors.teal).toBe(0);
    }
  }
});

test('unit converter screenshot follows appearance changes without reloading', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/dial/unit-converter/');
  const screenshot = page.locator('.dial-phone img');
  for (const colorScheme of ['light', 'dark', 'light']) {
    await page.emulateMedia({ colorScheme });
    const suffix = colorScheme === 'dark' ? '-dark' : '';
    const src = new URL(`/assets/dial-unit-converter-us${suffix}.png`, page.url()).href;
    await expect(screenshot).toHaveJSProperty('currentSrc', src);
    await screenshot.evaluate((image) => image.decode());
    await expect(screenshot).toHaveJSProperty('naturalWidth', 1206);
    await expect(screenshot).toHaveJSProperty('naturalHeight', 2622);
    await expect(screenshot).toBeVisible();
  }
});

for (const lang of locales) {
  test(`layout on ${lang} mobile`, async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'layout checks run on mobile-webkit only');

    const dial = new DialPage(page);
    await dial.goto(lang);

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

    if (lang === 'ar') {
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    }

    const countries = await page
      .locator('.nav-lang [data-country]')
      .evaluateAll((nodes) => [...new Set(nodes.map((node) => node.getAttribute('data-country')))]);
    expect(countries).toHaveLength(175);
    const hreflangs = await page
      .locator('.nav-lang a[hreflang]')
      .evaluateAll((nodes) => [...new Set(nodes.map((node) => node.getAttribute('hreflang')))]);
    expect(hreflangs).toEqual(
      expect.arrayContaining(Object.keys(alternates).filter((code) => code !== 'es')),
    );
  });
}
