function referrerCampaign(search, referrers) {
  var from = new URLSearchParams(search).get('from');
  if (!from || !referrers || !Object.prototype.hasOwnProperty.call(referrers, from)) return null;
  return referrers[from];
}

function tagStoreLinks(links, campaign) {
  Array.prototype.forEach.call(links, function (link) {
    var url = new URL(link.getAttribute('href'), window.location.href);
    if (url.hostname !== 'apps.apple.com' || !url.searchParams.has('ct')) return;
    url.searchParams.set('ct', campaign);
    link.setAttribute('href', url.href);
  });
}

function initDialReferrer() {
  if (typeof document === 'undefined') return;
  var data = document.getElementById('dial-referrers');
  if (!data) return;
  var campaign = referrerCampaign(window.location.search, JSON.parse(data.textContent));
  if (!campaign) return;
  tagStoreLinks(document.querySelectorAll('a[href*="apps.apple.com"]'), campaign);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDialReferrer);
  } else {
    initDialReferrer();
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { referrerCampaign, tagStoreLinks, initDialReferrer };
}
