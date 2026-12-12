function referrerCampaign(search, referrers) {
  var from = new URLSearchParams(search).get('from');
  if (!from || !referrers || !Object.prototype.hasOwnProperty.call(referrers, from)) return null;
  return referrers[from];
}

function detectedCampaign(search, referrer, referrers) {
  if (!referrers) return null;
  var params = new URLSearchParams(search);
  var utm = (params.get('utm_source') || '').toLowerCase();
  var host = '';
  if (referrer) {
    try {
      host = new URL(referrer).hostname.toLowerCase();
    } catch (e) {
      host = '';
    }
  }
  var source = utm || host;
  var candidate = null;
  if (source.indexOf('chatgpt.com') !== -1 || source.indexOf('chat.openai.com') !== -1) {
    candidate = 'ai-chatgpt';
  } else if (source.indexOf('perplexity.ai') !== -1) {
    candidate = 'ai-perplexity';
  } else if (source.indexOf('claude.ai') !== -1) {
    candidate = 'ai-claude';
  } else if (source.indexOf('gemini.google.com') !== -1) {
    candidate = 'ai-gemini';
  } else if (source.indexOf('search.naver.com') !== -1) {
    candidate = 'seo-naver';
  } else if (host.indexOf('google.') !== -1 || utm === 'google') {
    candidate = 'seo-google';
  }
  if (!candidate || !Object.prototype.hasOwnProperty.call(referrers, candidate)) return null;
  return referrers[candidate];
}

function tagStoreLinks(links, campaign, preserveGuideCampaign) {
  Array.prototype.forEach.call(links, function (link) {
    var url = new URL(link.getAttribute('href'), window.location.href);
    if (url.hostname !== 'apps.apple.com' || !url.searchParams.has('ct')) return;
    var current = url.searchParams.get('ct') || '';
    if (preserveGuideCampaign && current.indexOf('g-') === 0) return;
    url.searchParams.set('ct', campaign);
    link.setAttribute('href', url.href);
  });
}

function initDialReferrer() {
  if (typeof document === 'undefined') return;
  var data = document.getElementById('dial-referrers');
  if (!data) return;
  var referrers = JSON.parse(data.textContent);
  var storageKey = 'dial_referrer_ct';
  var campaign = referrerCampaign(window.location.search, referrers);
  if (data.hasAttribute('data-placement')) {
    if (campaign) tagStoreLinks(document.querySelectorAll('a[href*="apps.apple.com"]'), campaign);
    return;
  }
  var preserveGuide = false;
  if (campaign) {
    try {
      window.sessionStorage.setItem(storageKey, campaign);
    } catch (e) {}
  } else {
    try {
      var stored = window.sessionStorage.getItem(storageKey);
      if (stored && Object.prototype.hasOwnProperty.call(referrers, stored)) {
        campaign = referrers[stored];
      }
    } catch (e) {}
  }
  if (!campaign) {
    campaign = detectedCampaign(window.location.search, document.referrer || '', referrers);
    if (campaign) {
      preserveGuide = campaign.indexOf('seo-') === 0;
      if (!preserveGuide) {
        try {
          window.sessionStorage.setItem(storageKey, campaign);
        } catch (e) {}
      }
    }
  }
  if (!campaign) return;
  tagStoreLinks(document.querySelectorAll('a[href*="apps.apple.com"]'), campaign, preserveGuide);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDialReferrer);
  } else {
    initDialReferrer();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { referrerCampaign, detectedCampaign, tagStoreLinks, initDialReferrer };
}
