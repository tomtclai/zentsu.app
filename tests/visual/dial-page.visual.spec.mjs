import { test, expect, expectFullPageScreenshot, settle } from '../support/visual.mjs';

const locales = ['en', 'zh-hant', 'de', 'ja', 'ar', 'ko', 'fr', 'es', 'es-es'];
const schemes = [
  { name: 'light', colorScheme: 'light' },
  { name: 'dark', colorScheme: 'dark' },
];

async function prepareDialPage(page, lang, colorScheme) {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  await page.addInitScript((language) => {
    localStorage.setItem('zentsu-locale', language);
  }, lang);

  const path = lang === 'en' ? '/dial/' : `/${lang}/dial/`;
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = Math.max(window.innerHeight, 1);
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await Promise.all(
      [...document.images].map((image) => {
        image.loading = 'eager';
        return image.decode();
      }),
    );
    window.scrollTo(0, 0);
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const intersectsViewport = (element) => {
          const bounds = element.getBoundingClientRect();
          return bounds.bottom > 0 && bounds.top < innerHeight;
        };
        const navAction = document.querySelector('.week-nav .nav-cta');
        if (navAction)
          return intersectsViewport(navAction) && !document.querySelector('.dial-sticky-cta');
        const heroVisible = intersectsViewport(document.getElementById('hero-primary-cta'));
        const closerVisible = intersectsViewport(document.getElementById('closer-primary-cta'));
        const footerVisible = intersectsViewport(document.querySelector('body > footer'));
        return (
          document.querySelector('.dial-sticky-cta').hidden ===
          (heroVisible || closerVisible || footerVisible)
        );
      }),
    )
    .toBe(true);
  await settle(page);
}

for (const lang of locales) {
  for (const scheme of schemes) {
    test(`@visual dial ${lang} ${scheme.name}`, async ({ page }) => {
      await prepareDialPage(page, lang, scheme.colorScheme);
      await expectFullPageScreenshot(page, `${lang}-${scheme.name}.png`);
    });
  }
}

test('@visual dial en light support', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('zentsu-locale', 'en');
  });
  await page.goto('/dial/support/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expectFullPageScreenshot(page, 'en-light-support.png');
});

test('@visual dial en light privacy', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('zentsu-locale', 'en');
  });
  await page.goto('/dial/privacy/', { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expectFullPageScreenshot(page, 'en-light-privacy.png');
});

for (const scheme of schemes) {
  test(`@visual dial en ${scheme.name} unit converter`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme.colorScheme, reducedMotion: 'reduce' });
    await page.goto('/dial/unit-converter/', { waitUntil: 'networkidle' });
    await expectFullPageScreenshot(page, `en-${scheme.name}-unit-converter.png`);
  });
}

for (const scheme of schemes) {
  test(`@visual dial en ${scheme.name} ring styles`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme.colorScheme, reducedMotion: 'reduce' });
    await page.goto('/dial/ring-styles/', { waitUntil: 'networkidle' });
    await expectFullPageScreenshot(page, `en-${scheme.name}-ring-styles.png`);
  });
}
