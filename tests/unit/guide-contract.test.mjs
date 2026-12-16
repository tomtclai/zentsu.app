import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const landing = read('dial.html') + read('_includes/dial/guide.html');
const guide = read('dial/medication-log.html');
const copy = read('_data/dial/en.yml');

test('the medication log guide has a stable public route and links back to Dial support', () => {
  assert.match(guide, /permalink: \/dial\/medication-log\//);
  assert.match(guide, /canonical: https:\/\/zentsu\.app\/dial\/medication-log\//);
  assert.match(guide, /href="\/dial\/support\/"/);
  assert.match(guide, /href="\/dial\/privacy\/"/);
});

test('the landing guide points to the article and states the product boundary', () => {
  assert.match(landing, /href="\/dial\/medication-log\/"/);
  assert.match(landing, /free phone log/);
  assert.match(landing, /Apple Watch logging/);
  assert.match(guide, /Use the terms and schedule from your prescriber or\s+pharmacy/);
  assert.match(guide, /The report reflects the entries you\s+made/);
});

test('English plan copy keeps the free phone log separate from Pro tools', () => {
  const freeSummary = copy.match(/free_summary: (.+)/)?.[1] ?? '';
  const proSummary = copy.match(/pro_summary: (.+)/)?.[1] ?? '';
  assert.match(freeSummary, /phone log/);
  assert.doesNotMatch(freeSummary, /Watch|chart|export/i);
  assert.match(proSummary, /wrist|chart|export/i);
});

test('the CSV import guide has its own canonical route and is reachable from recording and support', () => {
  const imported = read('dial/import-dose-history.html');
  for (const source of [landing, guide, read('dial/support.html')]) {
    assert.match(source, /href="\/dial\/import-dose-history\/"/);
  }
  assert.match(imported, /permalink: \/dial\/import-dose-history\//);
  assert.match(imported, /canonical: https:\/\/zentsu\.app\/dial\/import-dose-history\//);
  assert.match(imported, /include dial-guide\/head.html/);
  assert.match(imported, /include dial-guide\/store-url.html/);
  assert.match(imported, /before closing that summary/);
  assert.match(imported, /does not convert them into mg/);
});

test('the Brazilian CSV guide links to the Portuguese medication log in the article', () => {
  const source = read('pt/dial/import-dose-history.html');
  const article = source.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? '';
  assert.match(article, /href="\/pt\/dial\/medication-log\/"/);
  assert.doesNotMatch(article, /href="\/dial\/medication-log\/"/);
});

test('localized CSV guides keep native entry points and reciprocal alternate membership', () => {
  const alternates = read('_data/alternates.yml').split('dial-import:')[1];
  for (const lang of ['en', 'zh-hant', 'pt', 'ko']) {
    const prefix = lang === 'en' ? '' : `${lang}/`;
    const path = `/${prefix}dial/import-dose-history/`;
    const source = read(`${prefix}dial/import-dose-history.html`);
    assert.ok(source.includes(`canonical: https://zentsu.app${path}`));
    assert.ok(source.includes(`permalink: ${path}`));
    assert.ok(source.includes('alternate_group: dial-import'));
    assert.ok(alternates.includes(`${lang}: ${path}`));
    assert.ok(source.includes('include dial-guide/head.html'));
    assert.ok(source.includes('include dial-guide/store-url.html'));
    assert.ok(source.includes('25 MB'));
    assert.ok(source.includes('1.3.4'));
    if (lang !== 'en') {
      assert.ok(read(`_data/dial/${lang}.yml`).includes(`link_url: ${path}`));
      const support = lang === 'pt' ? read('pt/dial/support.html') : read('_data/dial_support.yml');
      assert.ok(support.includes(path));
      assert.ok(read('_data/dial_guides.yml').includes(path));
    }
  }
});
