import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { referrerCampaign, detectedCampaign, tagStoreLinks } = require('../../dial-referrer.js');

const referrers = {
  'ig-tw': 'ig-tw',
  'ig-tw-c': 'ig-tw-c',
  'ai-chatgpt': 'ai-chatgpt',
  'ai-perplexity': 'ai-perplexity',
  'seo-google': 'seo-google',
  'seo-naver': 'seo-naver',
};

test('referrerCampaign matches known ?from= tokens and rejects unknown ones', () => {
  assert.equal(referrerCampaign('?from=ig-tw', referrers), 'ig-tw');
  assert.equal(referrerCampaign('?from=ig-tw-c', referrers), 'ig-tw-c');
  assert.equal(referrerCampaign('?from=unknown', referrers), null);
});

test('detectedCampaign maps AI assistant and search engine referrers', () => {
  assert.equal(detectedCampaign('?utm_source=chatgpt.com', '', referrers), 'ai-chatgpt');
  assert.equal(detectedCampaign('', 'https://chatgpt.com/c/123', referrers), 'ai-chatgpt');
  assert.equal(detectedCampaign('', 'https://www.perplexity.ai/search', referrers), 'ai-perplexity');
  assert.equal(detectedCampaign('', 'https://search.naver.com/search.naver', referrers), 'seo-naver');
  assert.equal(detectedCampaign('', 'https://www.google.com/', referrers), 'seo-google');
  assert.equal(detectedCampaign('', 'https://example.com/', referrers), null);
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
