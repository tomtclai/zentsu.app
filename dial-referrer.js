function referrerCampaign(search, referrers) {
  var from = new URLSearchParams(search).get('from');
  if (!from || !referrers || !Object.prototype.hasOwnProperty.call(referrers, from)) return null;
  return referrers[from];
}

function googleSearchHost(host) {
  var match = host.match(/(?:^|\.)google\.([a-z.]+)$/);
  if (!match) return false;
  // Regional search domains from https://www.google.com/supported_domains
  var suffixes = (
    'com ad ae com.af com.ag al am co.ao com.ar as at com.au az ba com.bd be bf bg com.bh bi bj ' +
    'com.bn com.bo com.br bs bt co.bw by com.bz ca cd cf cg ch ci co.ck cl cm cn com.co co.cr ' +
    'com.cu cv com.cy cz de dj dk dm com.do dz com.ec ee com.eg es com.et fi com.fj fm fr ga ge ' +
    'gg com.gh com.gi gl gm gr com.gt gy com.hk hn hr ht hu co.id ie co.il im co.in iq is it je ' +
    'com.jm jo co.jp co.ke com.kh ki kg co.kr com.kw kz la com.lb li lk co.ls lt lu lv com.ly ' +
    'co.ma md me mg mk ml com.mm mn com.mt mu mv mw com.mx com.my co.mz com.na com.ng com.ni ne ' +
    'nl no com.np nr nu co.nz com.om com.pa com.pe com.pg com.ph com.pk pl pn com.pr ps pt com.py ' +
    'com.qa ro ru rw com.sa com.sb sc se com.sg sh si sk com.sl sn so sm sr st com.sv td tg co.th ' +
    'com.tj tl tm tn to com.tr tt com.tw co.tz com.ua co.ug co.uk com.uy co.uz com.vc co.ve co.vi ' +
    'com.vn vu ws rs co.za co.zm co.zw cat'
  ).split(' ');
  return suffixes.includes(match[1]);
}

function detectedSource(search, referrer, referrers) {
  if (!referrers) return null;
  var params = new URLSearchParams(search);
  var utm = (params.get('utm_source') || '').toLowerCase();
  var host = '';
  if (referrer) {
    try {
      var url = new URL(referrer);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        host = url.hostname.toLowerCase().replace(/\.$/, '');
        if (host.startsWith('.') || host.includes('..')) host = '';
      }
    } catch (e) {
      host = '';
    }
  }
  function matches(domain) {
    if (utm) return utm === domain;
    return host === domain || host.endsWith('.' + domain);
  }
  var candidate = null;
  if (matches('chatgpt.com') || matches('chat.openai.com')) {
    candidate = 'ai-chatgpt';
  } else if (matches('perplexity.ai')) {
    candidate = 'ai-perplexity';
  } else if (matches('claude.ai')) {
    candidate = 'ai-claude';
  } else if (matches('grok.com')) {
    candidate = 'ai-grok';
  } else if (matches('gemini.google.com')) {
    candidate = 'ai-gemini';
  } else if (matches('search.naver.com')) {
    candidate = 'seo-naver';
  } else if (googleSearchHost(host) || utm === 'google') {
    candidate = 'seo-google';
  }
  if (!candidate || !Object.prototype.hasOwnProperty.call(referrers, candidate)) return null;
  return candidate;
}

function detectedCampaign(search, referrer, referrers) {
  var source = detectedSource(search, referrer, referrers);
  return source && referrers[source];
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

// Some in-app browsers disable session storage. Carry only the approved source
// key on internal Dial links, never the rest of the incoming query string.
function carryDialSource(source) {
  document.querySelectorAll('a[href^="/"]').forEach(function (link) {
    var url = new URL(link.href);
    if (url.origin !== window.location.origin || url.searchParams.has('from')) return;
    if (
      !/^\/(?:[a-z-]+\/)?(?:dial|notes)\//.test(url.pathname) &&
      !link.hasAttribute('data-dial-article')
    )
      return;
    url.searchParams.set('from', source);
    link.href = url.href;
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
    } catch (e) {
      carryDialSource(new URLSearchParams(window.location.search).get('from'));
    }
  } else {
    try {
      var stored = window.sessionStorage.getItem(storageKey);
      if (stored && Object.prototype.hasOwnProperty.call(referrers, stored)) {
        campaign = referrers[stored];
      }
    } catch (e) {}
  }
  if (!campaign) {
    var source = detectedSource(window.location.search, document.referrer || '', referrers);
    if (source) {
      campaign = referrers[source];
      preserveGuide = campaign.indexOf('seo-') === 0;
      if (!preserveGuide) {
        try {
          window.sessionStorage.setItem(storageKey, campaign);
        } catch (e) {
          carryDialSource(source);
        }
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
