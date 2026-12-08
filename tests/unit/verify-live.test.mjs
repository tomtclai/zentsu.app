import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canonicalOf,
  checkPage,
  deployStepConclusion,
  newestRunContaining,
  pagesToCheck,
  parseArgs,
  parseDuration,
  parseFrontMatter,
  readNotePaths,
  sourcePage,
  UsageError,
} from '../../scripts/verify-live.mjs';

const notePaths = { en: '/notes/', ja: '/ja/notes/', 'zh-hant': '/zh-hant/notes/' };
const page = (frontMatter, body = '<p>x</p>') => `---\n${frontMatter}\n---\n${body}`;

test('front matter values lose their quotes', () => {
  assert.deepEqual(parseFrontMatter(page('permalink: \'/dial/\'\nlang: "ja"\nsitemap: false')), {
    permalink: '/dial/',
    lang: 'ja',
    sitemap: 'false',
  });
  assert.equal(parseFrontMatter('<html></html>'), null);
});

test('note language paths come from _data/notes.yml', () => {
  const yaml =
    'campaigns:\n  en: notes-en\nlanguages:\n  en:\n    path: /notes/\n  zh-hant:\n    path: /zh-hant/notes/\n';
  assert.deepEqual(readNotePaths(yaml), { en: '/notes/', 'zh-hant': '/zh-hant/notes/' });
});

test('changed sources map to their public URLs', () => {
  assert.deepEqual(
    sourcePage('zh-hant/dial/storage.html', page('permalink: /zh-hant/dial/storage/'), notePaths),
    {
      path: '/zh-hant/dial/storage/',
      requireSitemap: true,
    },
  );
  assert.equal(
    sourcePage('_posts/2026-05-21-jwt-anatomy.md', page('slug: jwt-anatomy'), notePaths).path,
    '/blog/2026/jwt-anatomy/',
  );
  assert.equal(
    sourcePage('_posts/2026-09-04-how-long.md', page('title: x'), notePaths).path,
    '/blog/2026/how-long/',
  );
  assert.equal(
    sourcePage('_notes/2026-12-04-tw-1.md', page('lang: "zh-Hant"'), notePaths).path,
    '/zh-hant/notes/2026-12-04-tw-1/',
  );
  assert.equal(sourcePage('index.html', page('title: Zentsu'), notePaths).path, '/');
  assert.equal(sourcePage('ja/dial/index.html', page('title: x'), notePaths).path, '/ja/dial/');
  assert.equal(sourcePage('terms.html', page('title: Terms'), notePaths).path, '/terms');
  assert.equal(
    sourcePage('coil/privacy.html', page('sitemap: false'), notePaths).requireSitemap,
    false,
  );
});

test('non-page sources map to nothing', () => {
  assert.equal(sourcePage('_data/dial/ja.yml', 'x: 1', notePaths), null);
  assert.equal(sourcePage('_layouts/default.html', page('title: x'), notePaths), null);
  assert.equal(sourcePage('_includes/head-common.html', '<meta>', notePaths), null);
  assert.equal(sourcePage('dial.css', 'body{}', notePaths), null);
  assert.equal(sourcePage('naver.html', 'naver-site-verification', notePaths), null);
  assert.equal(sourcePage('press/convert/x.html', page('published: false'), notePaths), null);
  assert.equal(sourcePage('tests/fixtures/page.html', page('title: x'), notePaths), null);
});

test('canonical is read whatever the attribute order', () => {
  assert.equal(
    canonicalOf('<link href="https://zentsu.app/a/" rel="canonical">'),
    'https://zentsu.app/a/',
  );
  assert.equal(
    canonicalOf("<link rel='alternate' href='x'><link rel='canonical' href='https://zentsu.app/'>"),
    'https://zentsu.app/',
  );
  assert.equal(canonicalOf('<link rel="icon" href="x">'), null);
});

const html = (canonical, title = 'Dial', extra = '') =>
  `<html><head><title>${title}</title><link rel="canonical" href="${canonical}"></head><body>${extra}</body></html>`;

test('a healthy page passes', () => {
  const finalUrl = 'https://zentsu.app/ja/dial/';
  const problems = checkPage({
    pagePath: '/ja/dial/',
    status: 200,
    finalUrl,
    html: html(finalUrl, 'Dial', '<a href="https://apps.apple.com/jp/app/id6789408903?pt=1">'),
    sitemap: new Set([finalUrl]),
    requireSitemap: true,
  });
  assert.deepEqual(problems, []);
});

test('each broken property is named', () => {
  const problems = checkPage({
    pagePath: '/dial/',
    status: 404,
    finalUrl: 'https://zentsu.app/dial/',
    html: html('https://zentsu.app/dial.html', ' '),
    sitemap: new Set(),
    requireSitemap: true,
  });
  assert.deepEqual(problems, [
    'status 404',
    'canonical https://zentsu.app/dial.html is not https://zentsu.app/dial/',
    'empty or missing <title>',
    'not in the live sitemap',
    'no App Store link to Dial (id6789408903)',
  ]);
});

test('press needs its own app id and pages outside the sitemap can opt out', () => {
  const finalUrl = 'https://zentsu.app/press/';
  const dialLink = '<a href="https://apps.apple.com/app/id6789408903">';
  assert.deepEqual(
    checkPage({
      pagePath: '/press/',
      status: 200,
      finalUrl,
      html: html(finalUrl, 'Press', dialLink),
      sitemap: new Set(),
      requireSitemap: false,
    }),
    ['no App Store link to Press (id6815498399)'],
  );
});

test('the sitemap itself needs only a status and entries', () => {
  const xml = '<urlset><url><loc>https://zentsu.app/</loc></url></urlset>';
  assert.deepEqual(
    checkPage({
      pagePath: '/sitemap.xml',
      status: 200,
      finalUrl: 'https://zentsu.app/sitemap.xml',
      html: xml,
      sitemap: new Set(),
      requireSitemap: false,
    }),
    [],
  );
  assert.deepEqual(
    checkPage({
      pagePath: '/sitemap.xml',
      status: 200,
      finalUrl: 'x',
      html: '<urlset/>',
      sitemap: new Set(),
      requireSitemap: false,
    }),
    ['sitemap lists no URLs'],
  );
});

test('the newest run that contains the commit is the one to wait for', () => {
  const runs = [
    { databaseId: 1, headSha: 'aaa', createdAt: '2026-12-07T10:00:00Z' },
    { databaseId: 3, headSha: 'ccc', createdAt: '2026-12-07T12:00:00Z' },
    { databaseId: 2, headSha: 'bbb', createdAt: '2026-12-07T11:00:00Z' },
  ];
  const ancestry = { ccc: ['bbb', 'aaa'], bbb: ['aaa'] };
  const contains = (head, sha) => (ancestry[head] ?? []).includes(sha);
  assert.equal(newestRunContaining(runs, 'aaa', contains).databaseId, 3);
  assert.equal(newestRunContaining(runs, 'ddd', contains), null);
  assert.equal(newestRunContaining(runs, 'ccc', () => false).databaseId, 3);
});

test('the deploy step conclusion is found among the jobs', () => {
  const jobs = [
    { name: 'test', steps: [{ name: 'Checkout', conclusion: 'success' }] },
    { name: 'deploy', steps: [{ name: 'Deploy to Cloudflare Pages', conclusion: 'skipped' }] },
  ];
  assert.equal(deployStepConclusion(jobs), 'skipped');
  assert.equal(deployStepConclusion([]), null);
});

test('core pages are always checked once', () => {
  const pages = pagesToCheck(['/dial/', '/ja/dial/'], [{ path: '/terms', requireSitemap: true }]);
  assert.deepEqual(
    pages.map((entry) => entry.path),
    ['/terms', '/dial/', '/ja/dial/', '/', '/press/', '/privacy', '/sitemap.xml'],
  );
  assert.equal(pages.find((entry) => entry.path === '/sitemap.xml').requireSitemap, false);
});

test('arguments and durations', () => {
  const options = parseArgs([
    '--sha',
    'abc',
    '--path',
    'https://zentsu.app/dial/',
    '--path',
    'ja/dial/',
    '--timeout',
    '2m',
    '--no-wait',
  ]);
  assert.equal(options.sha, 'abc');
  assert.deepEqual(options.paths, ['/dial/', '/ja/dial/']);
  assert.equal(options.timeoutMs, 120_000);
  assert.equal(options.wait, false);
  assert.equal(parseDuration('900'), 900_000);
  assert.throws(() => parseArgs(['--bogus']), UsageError);
  assert.throws(() => parseArgs(['--sha']), UsageError);
  assert.throws(() => parseDuration('soon'), UsageError);
});
