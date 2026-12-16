import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { loadYaml } from '../support/yaml.mjs';

const require = createRequire(import.meta.url);
const { referrerCampaign, detectedCampaign, tagStoreLinks } = require('../../dial-referrer.js');

const { referrers } = loadYaml('_data/dial_campaign.yml');

test('referrerCampaign matches known ?from= tokens and rejects unknown ones', () => {
  assert.equal(referrerCampaign('?from=ig-tw', referrers), 'ig-tw');
  assert.equal(referrerCampaign('?from=ig-tw-c', referrers), 'ig-tw-c');
  assert.equal(referrerCampaign('?from=ai-grok', referrers), 'ai-grok');
  assert.equal(referrerCampaign('?from=x-tw', referrers), 'x-tw');
  assert.equal(referrerCampaign('?from=unknown', referrers), null);
});

test('detectedCampaign maps AI assistant and search engine referrers', () => {
  assert.equal(detectedCampaign('?utm_source=chatgpt.com', '', referrers), 'ai-chatgpt');
  assert.equal(detectedCampaign('', 'https://chatgpt.com/c/123', referrers), 'ai-chatgpt');
  assert.equal(detectedCampaign('', 'https://www.perplexity.ai/search', referrers), 'ai-perplexity');
  assert.equal(detectedCampaign('', 'https://search.naver.com/search.naver', referrers), 'seo-naver');
  assert.equal(detectedCampaign('', 'https://www.google.com/', referrers), 'seo-google');
  assert.equal(detectedCampaign('', 'https://www.google.com.tw/', referrers), 'seo-google');
  assert.equal(detectedCampaign('', 'https://google.com.br/', referrers), 'seo-google');
  assert.equal(detectedCampaign('', 'https://google.co.uk/', referrers), 'seo-google');
  assert.equal(detectedCampaign('?utm_source=google', '', referrers), 'seo-google');
  assert.equal(detectedCampaign('', 'https://example.com/', referrers), null);
});

for (const [domain, campaign] of Object.entries({
  'chatgpt.com': 'ai-chatgpt',
  'chat.openai.com': 'ai-chatgpt',
  'claude.ai': 'ai-claude',
  'grok.com': 'ai-grok',
  'gemini.google.com': 'ai-gemini',
  'perplexity.ai': 'ai-perplexity',
  'search.naver.com': 'seo-naver',
})) {
  test(domain + ' accepts hosts and subdomains, and only exact UTM values', () => {
    const from = (host) => detectedCampaign('', 'https://' + host + '/chat', referrers);
    const utm = (value) => detectedCampaign('?utm_source=' + value, '', referrers);
    assert.equal(from(domain), campaign);
    assert.equal(from('www.' + domain), campaign);
    assert.equal(utm(domain.toUpperCase()), campaign);
    assert.equal(utm('www.' + domain), null);
    assert.equal(utm('via-' + domain), null);
    assert.equal(utm(domain + '.example.org'), null);
    assert.equal(from(domain + '.example.org'), null);
    assert.notEqual(from('fake' + domain), campaign);
  });
}

test('X, lookalike domains and arbitrary URLs do not identify assistants or search', () => {
  for (const url of [
    'https://x.com/i/grok',
    'https://twitter.com/grok',
    'https://t.co/grok.com',
    'https://notgoogle.com/',
    'https://google.example.org/',
    'https://example.org/?source=chatgpt.com',
    'https://.grok.com/',
    'https://www..claude.ai/',
    'ftp://grok.com/',
    'not a URL',
  ]) {
    assert.equal(detectedCampaign('', url, referrers), null, url);
  }
  assert.equal(detectedCampaign('?utm_source=x.com', 'https://grok.com/', referrers), null);
  assert.equal(detectedCampaign('?utm_source=grok.com', '', {}), null);
});

test('tagStoreLinks preserves g-* guide tokens when preserveGuideCampaign is true', () => {
  const attrs = {
    guide: 'https://apps.apple.com/tw/app/id6789408903?pt=117700894&ct=g-tw&mt=8',
    landing: 'https://apps.apple.com/tw/app/id6789408903?pt=117700894&ct=site-dial&mt=8',
  };
  const makeLink = (key) => ({
    getAttribute: () => attrs[key],
    setAttribute: (_, value) => {
      attrs[key] = value;
    },
  });
  globalThis.window = { location: { href: 'https://zentsu.app/zh-hant/dial/storage/' } };
  tagStoreLinks([makeLink('guide'), makeLink('landing')], 'seo-google', true);
  assert.match(attrs.guide, /ct=g-tw/);
  assert.match(attrs.landing, /ct=seo-google/);
  tagStoreLinks([makeLink('guide')], 'ai-chatgpt', false);
  assert.match(attrs.guide, /ct=ai-chatgpt/);
});
