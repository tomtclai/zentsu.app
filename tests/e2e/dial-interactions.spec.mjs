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

test('the paper rings expand with scroll and stay still with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await new DialPage(page).goto();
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
  await new DialPage(page).goto();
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
