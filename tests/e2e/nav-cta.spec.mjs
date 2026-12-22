import { test, expect } from '@playwright/test';
import { DialPage } from '../support/dial-page.mjs';

for (const lang of ['en', 'zh-hant', 'de', 'ar']) {
  test(`the landing navigation keeps one persistent download action on ${lang}`, async ({
    page,
  }) => {
    await new DialPage(page).goto(lang);
    const action = page.locator('nav.landing-nav .nav-cta');
    await expect(action).toHaveCount(1);
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(action).toHaveAttribute('href', /ct=site-dial&mt=8/);
    await page.locator('#plans').scrollIntoViewIfNeeded();
    await expect(action).toBeInViewport({ ratio: 1 });
    await page.evaluate(() =>
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
    );
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(page.locator('footer')).toBeInViewport();
  });
}

test('the navigation opens each section on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await new DialPage(page).goto('en');
  for (const link of await page.locator('.landing-nav .anchor a').all()) {
    const target = await link.getAttribute('href');
    await link.click();
    await expect(page.locator(target)).toBeInViewport();
  }
});

for (const lang of ['de', 'el', 'uk']) {
  test(`navigation controls fit a 320px screen on ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await new DialPage(page).goto(lang);
    for (const control of await page
      .locator('.landing-nav .brand, .landing-nav summary, .landing-nav .nav-cta')
      .all()) {
      if (await control.isVisible()) await expect(control).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}
