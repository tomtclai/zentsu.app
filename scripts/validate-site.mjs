import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { catalogByCurrency, resolvePrices } = createRequire(import.meta.url)(
  '../dial-currency.js',
);
const { stickyBarVisible } = createRequire(import.meta.url)('../dial-sticky.js');

const outputDirectory = '_site';
const siteOrigin = 'https://zentsu.app';
const errors = [];
const warnings = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function read(path) {
  check(existsSync(path), `Missing required file: ${path}`);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function loadYaml(path) {
  const result = spawnSync(
    'ruby',
    ['-ryaml', '-rjson', '-e', 'puts YAML.load_file(ARGV[0]).to_json', path],
    { encoding: 'utf8' },
  );
  check(result.status === 0, `Failed to parse ${path}: ${result.stderr}`);
  return result.status === 0 ? JSON.parse(result.stdout) : {};
}

function filesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function outputPathFor(url) {
  const { pathname } = new URL(url);
  if (pathname === '/') return join(outputDirectory, 'index.html');
  if (pathname.endsWith('/')) return join(outputDirectory, pathname, 'index.html');

  const filePath = join(outputDirectory, `${pathname}.html`);
  if (existsSync(filePath)) return filePath;
  return join(outputDirectory, pathname, 'index.html');
}

const htmlFiles = filesUnder(outputDirectory).filter((path) => path.endsWith('.html'));
const generatedHtml = htmlFiles.map((path) => read(path)).join('\n');
const sitemap = read(join(outputDirectory, 'sitemap.xml'));
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

check(sitemapUrls.length > 0, 'Sitemap contains no URLs');
check(new Set(sitemapUrls).size === sitemapUrls.length, 'Sitemap contains duplicate URLs');

for (const url of sitemapUrls) {
  const parsed = new URL(url);
  check(parsed.origin === siteOrigin, `Sitemap URL uses the wrong origin: ${url}`);
  check(!parsed.pathname.endsWith('.html'), `Sitemap URL is not extensionless: ${url}`);

  const outputPath = outputPathFor(url);
  const html = read(outputPath);
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"\s*\/?>/g)].map(
    (match) => match[1],
  );
  check(canonicals.length === 1, `${url} must have exactly one canonical URL`);
  check(canonicals[0] === url, `${url} has mismatched canonical ${canonicals[0] ?? '(missing)'}`);
}

for (const path of htmlFiles) {
  const html = read(path);
  const legacyLinks = [...html.matchAll(/href="(\/[^"?#]*\.html)(?:[?#][^"]*)?"/g)].map(
    (match) => match[1],
  );
  check(legacyLinks.length === 0, `${path} links to legacy HTML URLs: ${legacyLinks.join(', ')}`);

  const malformedStoreLinks = [...html.matchAll(/href="(https:\/\/apps\.apple\.com\/[^"]*)"/g)]
    .map((match) => match[1])
    .filter((url) => (url.match(/\?/g) ?? []).length > 1);
  check(malformedStoreLinks.length === 0, `${path} has App Store links with more than one "?": ${malformedStoreLinks.join(', ')}`);

  const relativeResourceUrls = [
    ...[...html.matchAll(/\b(?:href|src|poster)="([^"]+)"/g)].map((match) => match[1]),
    ...[...html.matchAll(/\bsrcset="([^"]+)"/g)].flatMap((match) =>
      match[1].split(',').map((candidate) => candidate.trim().split(/\s+/)[0]),
    ),
  ].filter(
    (url) =>
      url &&
      !url.startsWith('/') &&
      !url.startsWith('#') &&
      !url.startsWith('https://') &&
      !url.startsWith('http://') &&
      !url.startsWith('mailto:') &&
      !url.startsWith('tel:') &&
      !url.startsWith('data:'),
  );
  check(
    relativeResourceUrls.length === 0,
    `${path} uses route-relative resource URLs: ${relativeResourceUrls.join(', ')}`,
  );
}

// Absolute self-references (canonicals, hreflang, og:image, JSON-LD) are resolved
// against the build rather than against production, so a page that has not been
// deployed yet still gets its own URLs checked.
for (const path of htmlFiles) {
  const html = read(path);
  const selfReferences = [...html.matchAll(/https:\/\/zentsu\.app(\/[^"'\s]*)?/g)].map(
    (match) => match[1] ?? '/',
  );
  for (const reference of selfReferences) {
    const [pathname] = reference.split(/[?#]/);
    const target = /\.[a-z0-9]+$/i.test(pathname)
      ? join(outputDirectory, pathname)
      : outputPathFor(`${siteOrigin}${pathname}`);
    check(existsSync(target), `${path} references ${pathname}, which the build does not produce`);
  }
}

const localizedPages = new Map();
for (const path of htmlFiles) {
  const html = read(path);
  const alternates = new Map(
    [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\s*\/?>/g)].map(
      (match) => [match[1], match[2]],
    ),
  );
  if (alternates.size === 0) continue;

  const canonical = html.match(/<link rel="canonical" href="([^"]+)"\s*\/?>/)?.[1];
  const documentLanguage = html.match(/<html\b[^>]*\slang="([^"]+)"/)?.[1];
  check(canonical, `${path} declares hreflang alternates without a canonical URL`);
  check(documentLanguage, `${path} declares hreflang alternates without an html lang attribute`);
  localizedPages.set(canonical, { path, documentLanguage, alternates });
}

check(localizedPages.size > 0, 'No page declares hreflang alternates');

function alternateSignature(alternates) {
  return [...alternates].map(([language, url]) => `${language}=${url}`).join(' ');
}

for (const [canonical, page] of localizedPages) {
  const selfUrl = page.alternates.get(page.documentLanguage);
  check(
    selfUrl === canonical,
    `${canonical} must list itself under hreflang="${page.documentLanguage}", found ${selfUrl ?? '(missing)'}`,
  );
  if (page.alternates.has('en')) {
    check(
      page.alternates.get('x-default') === page.alternates.get('en'),
      `${canonical} must point x-default at its English alternate`,
    );
  } else {
    check(!page.alternates.has('x-default'), `${canonical} has no English alternate, so it must not declare x-default`);
  }

  for (const [language, url] of page.alternates) {
    if (language === 'x-default') continue;
    const partner = localizedPages.get(url);
    check(
      partner !== undefined,
      `${canonical} points hreflang="${language}" at ${url}, which declares no alternates of its own`,
    );
    if (!partner) continue;
    check(
      (partner.documentLanguage === language || (language === 'es' && partner.documentLanguage === 'es-MX')),
      `${canonical} labels ${url} as hreflang="${language}" but that page renders lang="${partner.documentLanguage}"`,
    );
    check(
      alternateSignature(partner.alternates) === alternateSignature(page.alternates),
      `${canonical} and ${url} disagree on their hreflang set`,
    );
  }
}

const dialSpanish = read(join(outputDirectory, 'es/dial/index.html'));
const dialEnglish = read(join(outputDirectory, 'dial/index.html'));
check(
  /<script type="application\/json" id="zentsu-locales">/.test(dialEnglish),
  'The English Dial page must expose published locales to the language picker',
);
check(
  dialEnglish.includes('src="/locale.js'),
  'The English Dial page must load locale.js',
);
const dialNav = dialEnglish.slice(dialEnglish.indexOf('<nav'), dialEnglish.indexOf('</nav>'));
const pickerCountries = new Set(
  [...dialNav.matchAll(/\sdata-country="([^"]+)"/g)].map((match) => match[1]),
);
check(pickerCountries.size === 175, `The Dial country picker must list 175 storefronts, found ${pickerCountries.size}`);
check(pickerCountries.has('us') && pickerCountries.has('gb') && pickerCountries.has('ca'), 'The Dial picker must include US, UK, and Canada');
check(dialEnglish.includes('class="nav-lang-dialog"'), 'The Dial picker must be a modal, not a flat language list');
check(!dialNav.includes('data-country="ca" data-page="ca"'), 'Canada must not use the Catalan /ca/ page');
check(
  dialNav.includes('hreflang="en"') && dialNav.includes('hreflang="es-MX"') && dialNav.includes('hreflang="es-ES"'),
  'The Dial picker must expose English, Mexican Spanish, and Spain Spanish',
);
check(
  dialNav.includes('hreflang="zh"') && dialNav.includes('hreflang="zh-hant"'),
  'The Dial picker must list Simplified Chinese and Traditional Chinese separately',
);
check(
  dialNav.includes('data-country="ca"') && dialNav.includes('hreflang="ca"'),
  'Canada is a country row; Catalan remains a language under Spain',
);
const alternateGroups = loadYaml('_data/alternates.yml');
const dialGuideGroups = [
  'dial-import',
  'dial-dose-log',
  'dial-site-rotation',
  'dial-medication-log',
  'dial-missed-dose',
  'dial-change-injection-day',
  'dial-side-effects-log',
  'dial-storage',
  'dial-travel',
  'dial-pen-needles',
  'dial-sharps-disposal',
  'dial-site-reactions',
  'dial-eppe',
  'dial-contraception',
  'dial-surgery',
  'dial-injection-time',
];
const dialGuideGroupRoutes = dialGuideGroups.flatMap((group) =>
  Object.entries(alternateGroups[group] ?? {}).map(([lang, route]) => ({ group, lang, route })),
);
for (const { group, route } of dialGuideGroupRoutes) {
  const guideHtml = read(outputPathFor(`${siteOrigin}${route}`));
  const guideNav = guideHtml.slice(guideHtml.indexOf('<nav'), guideHtml.indexOf('</nav>'));
  check(
    guideNav.includes('data-country="de"') && !guideNav.includes('href=""'),
    `${route} (${group}): every country in the picker must link to this guide or that country's Dial page`,
  );
}
check(
  !dialEnglish.includes('nav-lang-options'),
  'The Dial language picker must not use the two-button segmented toggle',
);
check(
  dialEnglish.includes('rel="preload"') &&
    dialEnglish.includes('type="image/avif"') &&
    dialEnglish.includes('imagesrcset="/assets/dial-web-today'),
  'The English Dial page must preload the hero AVIF capture',
);
check(
  dialEnglish.includes('"isAccessibleForFree": true'),
  'The English Dial page schema must declare isAccessibleForFree',
);
check(
  dialEnglish.includes('"@type": "Offer"') &&
    dialEnglish.includes('"price": 0') &&
    !dialEnglish.includes('"name": "Lifetime"'),
  'The English Dial page schema must describe the app as a free download, with Pro plans named as Dial Pro offers',
);
check(
  stickyBarVisible(true, false) === false,
  'Sticky bar must stay hidden while the hero CTA is visible',
);
check(
  stickyBarVisible(false, true) === false,
  'Sticky bar must stay hidden while the closer CTA is visible',
);
check(
  stickyBarVisible(false, false) === true,
  'Sticky bar must show when neither the hero nor closer CTA is visible',
);
check(
  dialSpanish.includes('content="https://zentsu.app/assets/dial-og-es.png"'),
  'The Spanish Dial page must use the Spanish social banner',
);
check(existsSync('assets/dial-og-es.png'), 'Missing Spanish social banner: assets/dial-og-es.png');
for (const [label, html, boundaries] of [
  [
    '/dial/',
    dialEnglish,
    [
      'Dial does not calculate doses',
      'not a measurement',
      'Ask your prescriber or pharmacist',
    ],
  ],
  [
    '/es/dial/',
    dialSpanish,
    [
      'Dial no calcula dosis',
      'no una medición',
      'Consulta con tu médico o farmacéutico',
    ],
  ],
]) {
  for (const boundary of boundaries) {
    check(html.includes(boundary), `${label} is missing required boundary text: "${boundary}"`);
  }
  check(!/[—]|\s–\s/.test(html), `${label} contains an em-dash or spaced en-dash`);
}

const dialPrices = loadYaml('_data/dial_prices.yml');
const dialStorefronts = loadYaml('_data/dial_storefronts.yml');
const dialCampaign = loadYaml('_data/dial_campaign.yml');
const dialCopy = Object.fromEntries(
  readdirSync('_data/dial').map((file) => [file.replace(/\.yml$/, ''), loadYaml(`_data/dial/${file}`)]),
);
const dialCurrencyPrices = loadYaml('_data/dial_currency_prices.yml') ?? {};
const dialTerritoryPrices = loadYaml('_data/dial_territory_prices.yml') ?? {};
check(
  Object.keys(dialTerritoryPrices).length === 175,
  `dial_territory_prices.yml must cover 175 storefronts, found ${Object.keys(dialTerritoryPrices).length}`,
);
const dialPickerCurrencies = [
  ...new Set([...Object.values(dialPrices).map((row) => row.currency), ...Object.keys(dialCurrencyPrices)]),
];
const dialRoutes = loadYaml('_data/alternates.yml').dial ?? {};
for (const [lang, route] of Object.entries(dialRoutes)) {
  const key = lang === 'es-MX' ? 'es' : lang === 'es-ES' ? 'es-es' : lang;
  const prices = dialPrices[key];
  const storefront = dialStorefronts[key];
  check(Boolean(storefront), `Missing Dial storefront mapping for locale ${lang}`);
  check(Boolean(prices), `Missing ASC storefront prices for Dial locale ${lang}`);
  if (!prices || !storefront) continue;
  check(
    prices.territory === storefront.territory,
    `${lang} prices territory ${prices.territory} does not match storefront ${storefront.territory}`,
  );

  const html = read(outputPathFor(`${siteOrigin}${route}`));
  for (const display of [prices.lifetime_display, prices.annual_display, prices.monthly_display]) {
    check(html.includes(display), `${route} is missing storefront price ${display}`);
  }
  check(html.includes(storefront.note), `${route} is missing the storefront price note`);
  check(
    html.includes(`"priceCurrency": "${prices.currency}"`),
    `${route} schema is missing priceCurrency ${prices.currency}`,
  );
  check(html.includes('"price": 0'), `${route} schema is missing the free download offer`);
  check(
    html.includes('"@type": "AggregateOffer"') &&
      html.includes(`"lowPrice": "${prices.monthly}"`) &&
      html.includes(`"highPrice": "${prices.lifetime}"`),
    `${route} schema is missing the Dial Pro AggregateOffer from storefront prices`,
  );
  check(
    /<input[^>]*id="dial-plan-annual"[^>]*\schecked/.test(html) &&
      !/<input[^>]*id="dial-plan-(lifetime|monthly)"[^>]*\schecked/.test(html),
    `${route} plan picker must default to Annual`,
  );
  check(
    html.includes(
      `<meta name="apple-itunes-app" content="app-id=6789408903, affiliate-data=ct=${dialCampaign.campaigns.banner}&amp;pt=${dialCampaign.provider_token}" />`,
    ),
    `${route} Smart App Banner is missing its ${dialCampaign.campaigns.banner} affiliate-data`,
  );
  const landingCampaignTokens = new Set(
    [...html.matchAll(/href="https:\/\/apps\.apple\.com\/[^"]*?[?&]ct=([^&"]+)/g)].map((match) => match[1]),
  );
  check(
    landingCampaignTokens.size === 1 && landingCampaignTokens.has(dialCampaign.campaigns.landing),
    `${route} App Store links must all carry ct=${dialCampaign.campaigns.landing}, found ${[...landingCampaignTokens].join(', ')}`,
  );
  check(
    html.includes(`"sameAs": ["https://apps.apple.com/${storefront.country}/app/id6789408903"]`),
    `${route} schema sameAs must point at the ${storefront.country} App Store listing`,
  );
  if (lang !== 'en') {
    check(!html.includes('Prices shown are U.S. prices'), `${route} still claims U.S. prices`);
  }
  check(html.includes('class="dial-currency"'), `${route} is missing the currency picker`);
  check(html.includes('id="dial-price-data"'), `${route} is missing the currency price catalog`);
  for (const currency of dialPickerCurrencies) {
    check(
      html.includes(`data-dial-currency="${currency}"`),
      `${route} currency picker is missing ${currency}`,
    );
  }
  check(
    html.includes('class="nav-lang"'),
    `${route} is missing the language picker`,
  );
  const nav = html.slice(html.indexOf('<nav'), html.indexOf('</nav>'));
  check(nav.includes('class="nav-lang"'), `${route} language picker is not in the nav`);
  check(!nav.includes('class="dial-currency"'), `${route} currency picker leaked into the nav`);
  const storeUrl =
    `https://apps.apple.com/${storefront.country}/app/id6789408903?pt=${dialCampaign.provider_token}&ct=${dialCampaign.campaigns.landing}&mt=${dialCampaign.media_type}`;
  check(
    nav.includes(`href="${storeUrl}"`),
    `${route} nav CTA must point at the ${storefront.country} App Store listing`,
  );
  check(
    /id="plans-cta"/.test(html) && html.includes(`href="${storeUrl}"`),
    `${route} plans-card CTA must point at the ${storefront.country} App Store listing`,
  );
}

const dialBlogStoreUrl = `https://apps.apple.com/us/app/id6789408903?pt=${dialCampaign.provider_token}&amp;ct=${dialCampaign.campaigns.blog}&amp;mt=${dialCampaign.media_type}`;
for (const route of [
  '/blog/2026/how-long-semaglutide-stays-in-your-system/',
  '/blog/2026/missed-glp-1-dose-what-to-record/',
  '/blog/2026/bring-your-glp-1-log-to-your-doctor/',
]) {
  const html = read(outputPathFor(`${siteOrigin}${route}`));
  check(html.includes(`href="${dialBlogStoreUrl}"`), `${route} App Store link must carry ct=${dialCampaign.campaigns.blog}`);
}
{
  const html = read(outputPathFor(`${siteOrigin}/dial/medication-log/`));
  check(
    html.includes(`href="${dialBlogStoreUrl.replaceAll('&amp;', '&')}"`),
    `/dial/medication-log/ App Store link must carry ct=${dialCampaign.campaigns.blog}`,
  );
  check(
    html.includes(`affiliate-data=ct=${dialCampaign.campaigns.banner}&amp;pt=${dialCampaign.provider_token}`),
    '/dial/medication-log/ is missing the Smart App Banner',
  );
}

check(
  !existsSync(outputPathFor(`${siteOrigin}/dial/titration-record/`)),
  '/dial/titration-record/ is unpublished (DEC-2026-07-10-dial-cut-titration) and must only redirect',
);

function storefrontKey(hreflang) {
  if (hreflang === 'es-MX') return 'es';
  if (hreflang === 'es-ES') return 'es-es';
  return hreflang;
}

function frontMatterScalar(source, field) {
  const frontMatter = source.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  return frontMatter.match(new RegExp(`^${field}:[ \\t]*['"]?([^'"\\n#]*?)['"]?[ \\t]*$`, 'm'))?.[1] || undefined;
}

const dialGuideSources = new Map(
  ['dial', ...readdirSync('.').filter((name) => !/^[._]|^node_modules$/.test(name)).map((name) => join(name, 'dial'))]
    .filter((directory) => existsSync(directory) && statSync(directory).isDirectory())
    .flatMap((directory) => readdirSync(directory).filter((name) => /\.(html|md)$/.test(name)).map((name) => join(directory, name)))
    .map((path) => readFileSync(path, 'utf8'))
    .map((source) => [frontMatterScalar(source, 'permalink'), source])
    .filter(([permalink]) => permalink),
);
const campaignTokenLimit = 30;
const productPageIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const labelCitedGroups = new Set(['dial-dose-log', 'dial-site-rotation']);

for (const { group, lang, route } of dialGuideGroupRoutes.filter(({ route }) => route.includes('/dial/'))) {
  const html = read(outputPathFor(`${siteOrigin}${route}`));
  const source = dialGuideSources.get(route) ?? '';
  check(source !== '', `${route} has no source page with that permalink`);
  const country = dialStorefronts[storefrontKey(lang)]?.country;
  check(Boolean(country), `${route} has no Dial storefront for hreflang ${lang}`);
  const pageLang = frontMatterScalar(source, 'lang') ?? storefrontKey(lang);
  const campaign = dialCampaign.guide_campaigns?.[pageLang] ?? frontMatterScalar(source, 'store_campaign') ?? dialCampaign.campaigns.blog;
  const productPageId = frontMatterScalar(source, 'store_ppid');
  check(
    campaign.length <= campaignTokenLimit && /^[A-Za-z0-9._-]+$/.test(campaign),
    `${route} store_campaign "${campaign}" must be 1 to ${campaignTokenLimit} letters, digits, dots, underscores or hyphens`,
  );
  check(
    productPageId === undefined || productPageIdPattern.test(productPageId),
    `${route} store_ppid "${productPageId}" is not a custom product page id`,
  );
  const productPageQuery = productPageId ? `ppid=${productPageId}&` : '';
  const storeUrl = `https://apps.apple.com/${country}/app/id6789408903?${productPageQuery}pt=${dialCampaign.provider_token}&ct=${campaign}&mt=${dialCampaign.media_type}`;
  check(html.includes(`href="${storeUrl}"`), `${route} App Store link must be ${storeUrl}`);
  check(
    html.includes(`affiliate-data=ct=${dialCampaign.campaigns.banner}&amp;pt=${dialCampaign.provider_token}`),
    `${route} is missing the Smart App Banner`,
  );
  check(html.includes('"@type": "Article"'), `${route} is missing its Article JSON-LD`);
  check((html.match(/<time datetime="\d{4}-\d{2}-\d{2}"\s*>/g) ?? []).length === 2, `${route} must show published and reviewed dates`);
  check(
    html.includes('dailymed.nlm.nih.gov') || lang !== 'en' || !labelCitedGroups.has(group),
    `${route} must cite the FDA label on DailyMed`,
  );
  const lastModified = frontMatterScalar(source, 'last_modified_at');
  if (lastModified) {
    const sitemapEntry = sitemap.match(new RegExp(`<loc>${siteOrigin}${route}</loc>\\s*<lastmod>([^<]+)</lastmod>`))?.[1] ?? '';
    check(sitemapEntry.startsWith(lastModified), `${route} sets last_modified_at ${lastModified} but the sitemap lastmod is "${sitemapEntry}"`);
  }
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  check(description.length > 0 && description.length < 155, `${route} meta description must be 1 to 154 characters, found ${description.length}`);
  const body = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  check(!/[—―]|\s[–-]\s/.test(body), `${route} contains an em-dash or a spaced dash`);
}

const samplePrices = {
  en: { currency: 'USD', lifetime_display: '$129.99', lang: 'en' },
  uk: { currency: 'USD', lifetime_display: '$149.99', lang: 'uk' },
  de: { currency: 'EUR', lifetime_display: '149,99 €', lang: 'de' },
  ja: { currency: 'JPY', lifetime_display: '¥22,000', lang: 'ja' },
};
const catalog = catalogByCurrency(samplePrices);
check(catalog.USD.lifetime_display === '$129.99', 'USD catalog should keep the first storefront');
check(catalog.EUR.lifetime_display === '149,99 €', 'EUR catalog is missing');
const ukDefault = resolvePrices(
  {
    lang: 'uk',
    defaultCurrency: 'USD',
    defaultNote: 'Ukraine note',
    overrideNote: 'Shown in {currency}.',
    prices: samplePrices,
  },
  'USD',
);
check(ukDefault.row.lifetime_display === '$149.99', 'Ukrainian USD preset should keep Ukraine prices');
const ukYen = resolvePrices(
  {
    lang: 'uk',
    defaultCurrency: 'USD',
    defaultNote: 'Ukraine note',
    overrideNote: 'Shown in {currency}.',
    prices: samplePrices,
  },
  'JPY',
);
check(ukYen.row.lifetime_display === '¥22,000', 'Currency override should load the JPY storefront');
check(ukYen.note === 'Shown in JPY.', 'Override note should name the chosen currency');
const sampleCurrencyPrices = {
  HKD: { territory: 'HKG', currency: 'HKD', lifetime_display: 'HK$988' },
  EUR: { territory: 'AUT', currency: 'EUR', lifetime_display: '€149.99' },
};
const fullCatalog = catalogByCurrency(samplePrices, sampleCurrencyPrices);
check(fullCatalog.HKD?.lifetime_display === 'HK$988', 'Catalog should add currencies no language covers');
check(fullCatalog.EUR.lifetime_display === '149,99 €', 'Language storefront rows should win over currency rows');
const ukHongKong = resolvePrices(
  {
    lang: 'uk',
    defaultCurrency: 'USD',
    defaultNote: 'Ukraine note',
    overrideNote: 'Shown in {currency} from {storefront}.',
    prices: samplePrices,
    currencyPrices: sampleCurrencyPrices,
  },
  'HKD',
);
check(ukHongKong.row.lifetime_display === 'HK$988', 'Currency override should load the HKD storefront');
check(ukHongKong.note === 'Shown in HKD from HKG.', 'HKD override note should name its storefront');

const compactHeadlineLocales = new Set(['ja', 'zh', 'zh-hant', 'ko']);
const headlineLimits = { default: 40, compact: 16 };
const descriptionLimit = 155;
const dialCopyDir = '_data/dial';
const strictCopy = process.env.DIAL_STRICT_COPY !== '0';
const copyIssues = [];

for (const name of readdirSync(dialCopyDir).filter((entry) => entry.endsWith('.yml'))) {
  const lang = name.replace(/\.yml$/, '');
  const copy = loadYaml(join(dialCopyDir, name));
  const headline = copy?.hero?.headline_lead ?? '';
  const headlineLimit = compactHeadlineLocales.has(lang)
    ? headlineLimits.compact
    : headlineLimits.default;
  if (headline.length > headlineLimit) {
    copyIssues.push(
      `${lang} hero.headline_lead is ${headline.length} characters (limit ${headlineLimit})`,
    );
  }
}

for (const path of readdirSync('.').filter((name) => name === 'dial.html' || /\/dial\.html$/.test(name))) {
  const frontMatter = read(path).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  const description = frontMatter.match(/^description:\s*['"]?(.*?)['"]?\s*$/m)?.[1] ?? '';
  if (description.length > descriptionLimit) {
    copyIssues.push(`${path} description is ${description.length} characters (limit ${descriptionLimit})`);
  }
}

for (const entry of readdirSync('.').filter((dir) => {
  const route = join(dir, 'dial.html');
  return existsSync(route);
})) {
  const path = join(entry, 'dial.html');
  const frontMatter = read(path).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  const description = frontMatter.match(/^description:\s*['"]?(.*?)['"]?\s*$/m)?.[1] ?? '';
  if (description.length > descriptionLimit) {
    copyIssues.push(`${path} description is ${description.length} characters (limit ${descriptionLimit})`);
  }
}

for (const issue of copyIssues) {
  if (strictCopy) check(false, issue);
  else warn(issue);
}

const notFound = read(join(outputDirectory, '404.html'));
check(
  /<meta name="robots" content="noindex, nofollow"\s*\/>/.test(notFound),
  '404 page must be noindex',
);
check(!sitemapUrls.includes(`${siteOrigin}/404.html`), '404 page must not appear in the sitemap');

check(
  !generatedHtml.includes('fonts.googleapis.com'),
  'Generated HTML requests fonts.googleapis.com',
);
check(!generatedHtml.includes('fonts.gstatic.com'), 'Generated HTML requests fonts.gstatic.com');
for (const fontAsset of [
  'assets/fonts.css',
  'assets/fonts/inter-tight-latin-v9.woff2',
  'assets/fonts/jetbrains-mono-latin-v24.woff2',
]) {
  check(existsSync(fontAsset), `Missing self-hosted font asset: ${fontAsset}`);
}

const macAppStoreBadgeAsset = 'assets/download-on-the-mac-app-store.svg';
const macAppStoreBadgeHash = '15111cd04380b58d95307dcb07f0b6b06304dbc7504c57fd9cdbf0a2f78e3a92';
check(
  existsSync(macAppStoreBadgeAsset),
  `Missing official Mac App Store badge: ${macAppStoreBadgeAsset}`,
);
if (existsSync(macAppStoreBadgeAsset)) {
  const actualHash = createHash('sha256').update(readFileSync(macAppStoreBadgeAsset)).digest('hex');
  check(actualHash === macAppStoreBadgeHash, 'Official Mac App Store badge must remain unmodified');
}
const pressPage = read(join(outputDirectory, 'press', 'index.html'));
const pressBadgeLinks =
  pressPage.match(/<a[^>]*class="app-store-badge-link"[^>]*>[\s\S]*?<\/a>/g) ?? [];
if (pressBadgeLinks.length > 0) {
  check(
    pressBadgeLinks.length === 1,
    `Press must contain at most one official App Store badge, found ${pressBadgeLinks.length}`,
  );
  check(
    pressBadgeLinks[0].includes(`src="/${macAppStoreBadgeAsset}"`),
    'Official Mac App Store badge must use the root-relative self-hosted asset',
  );
  check(
    pressPage.includes('Apple, the Apple logo, Mac, and macOS are trademarks of Apple Inc.'),
    'Press footer must include the Apple trademark credit required with the badge',
  );
  const pressCss = read('press.css');
  check(
    /\.app-store-badge-link img\s*{[\s\S]*?height:\s*40px;/.test(pressCss),
    'Official Mac App Store badge must render at least 40 CSS pixels high',
  );
  check(
    /\.app-store-badge-link\s*{[\s\S]*?padding:\s*10px;/.test(pressCss),
    'Official Mac App Store badge must preserve one-quarter-height clear space',
  );
}
check(
  !generatedHtml.includes('Once the app ships'),
  'Generated HTML contains stale app launch copy',
);

function ratingPropertiesIn(node) {
  if (Array.isArray(node)) return node.flatMap(ratingPropertiesIn);
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node).flatMap(([key, value]) => [
    ...(['aggregateRating', 'review'].includes(key) ? [key] : []),
    ...ratingPropertiesIn(value),
  ]);
}

for (const path of htmlFiles) {
  const blocks = read(path).matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  );
  for (const [, json] of blocks) {
    let data;
    try {
      data = JSON.parse(json);
    } catch (error) {
      check(false, `${path}: JSON-LD does not parse: ${error.message}`);
      continue;
    }
    check(
      ratingPropertiesIn(data).length === 0,
      `${path}: JSON-LD carries aggregateRating or review. Google's review snippet guidelines forbid marking up ratings from other websites such as the App Store.`,
    );
  }
}

const redirects = read(join(outputDirectory, '_redirects'));
for (const line of redirects.split('\n')) {
  const [, destination] = line.trim().split(/\s+/);
  if (destination)
    check(!destination.endsWith('.html'), `Redirect destination is not extensionless: ${line}`);
}

if (errors.length > 0) {
  console.error(errors.map((error) => `- ${error}`).join('\n'));
  process.exit(1);
}

if (warnings.length > 0) {
  console.warn(warnings.map((warning) => `- ${warning}`).join('\n'));
}

console.log(
  `Validated ${sitemapUrls.length} canonical URLs, ${htmlFiles.length} HTML files, ${localizedPages.size} localized pages, and the custom 404.`,
);
