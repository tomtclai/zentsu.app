import { test, expect } from '@playwright/test';
import { settle } from '../support/visual.mjs';

// Keep the previous English widgets under test without adding them to another language.
test.beforeEach(async ({ page }) => {
  await page.route('**/__fixtures__/dial-legacy-hero/', (route) =>
    route.fulfill({
      path: 'tests/fixtures/dial-legacy-hero.html',
      contentType: 'text/html',
    }),
  );
});

test('the paper rings expand with scroll and stay still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/__fixtures__/dial-legacy-hero/');
  await settle(page);
  const waves = page.locator('.dial-stage dial-paper-waves');
  const scale = () =>
    waves.evaluate((el) => {
      const transform = getComputedStyle(el).transform;
      return transform === 'none' ? 1 : new DOMMatrixReadOnly(transform).a;
    });
  await expect.poll(scale).toBe(1);
  await page.locator('.dial-stage').evaluate((stage) => {
    const box = stage.getBoundingClientRect();
    window.scrollBy({ top: box.top + box.height / 3, behavior: 'instant' });
  });
  await expect.poll(scale).toBeGreaterThan(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(scale).toBe(1);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await settle(page);
  expect(await scale()).toBe(1);
});

test('the sample chart scrubs, projects and resets to the current estimate', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__fixtures__/dial-legacy-hero/');
  const chart = page.locator('.dial-phone-hero dial-sample-chart');
  const slider = chart.locator('[role="slider"]');
  const selection = chart.locator('.chart-selection');
  await slider.scrollIntoViewIfNeeded();
  await settle(page);
  await expect(slider).toHaveAttribute('aria-valuetext', /0\.60 mg, estimated$/);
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
  await expect(slider).toHaveAttribute('aria-valuetext', /mg, projected$/);
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuenow', '0');
  await expect(slider).toHaveAttribute('aria-valuetext', /mg, estimated$/);
  await slider.press('Escape');
  await expectReset();
});
