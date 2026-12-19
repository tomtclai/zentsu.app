// Explicit country and language selection only. Requested URLs never auto-redirect.
(function () {
  const LOCALE_KEY = 'zentsu-locale';
  const COUNTRY_KEY = 'zentsu-dial-country';

  function writeStored(language, country) {
    try {
      if (language) localStorage.setItem(LOCALE_KEY, language);
      if (country) localStorage.setItem(COUNTRY_KEY, country);
    } catch {
      // Navigation still works when storage is unavailable.
    }
  }

  function readCountry() {
    try {
      return localStorage.getItem(COUNTRY_KEY);
    } catch {
      return null;
    }
  }

  function countryName(picker, country) {
    const grouped = picker.querySelector(`details.nav-lang-country[data-country="${country}"]`);
    if (grouped) return grouped.getAttribute('data-country-name') || '';
    const link = picker.querySelector(`a[data-country="${country}"][hreflang]`);
    return link ? link.textContent.trim() : '';
  }

  function markCurrent(picker, country, language) {
    picker.querySelectorAll('[aria-current]').forEach((node) => {
      node.removeAttribute('aria-current');
    });
    if (!country) return;
    const grouped = picker.querySelector(`details.nav-lang-country[data-country="${country}"]`);
    if (grouped) {
      grouped.querySelector('summary')?.setAttribute('aria-current', 'true');
    }
    picker.querySelectorAll(`a[data-country="${country}"][hreflang]`).forEach((node) => {
      const currentLanguage = language && node.getAttribute('hreflang') === language;
      if (!grouped && currentLanguage) node.setAttribute('aria-current', 'page');
      else if (!grouped) node.setAttribute('aria-current', 'true');
      else if (currentLanguage) node.setAttribute('aria-current', 'page');
    });
    const summary = picker.querySelector('[data-country-summary]');
    const name = countryName(picker, country);
    if (summary && name) {
      const label = summary.getAttribute('aria-label') || '';
      summary.setAttribute('aria-label', label.replace(/:.*$/, `: ${name}`));
      summary.setAttribute('title', summary.getAttribute('aria-label'));
    }
  }

  function showCountryStep(picker) {
    picker.classList.remove('nav-lang-step-language');
    picker.querySelectorAll('.nav-lang-country').forEach((node) => {
      node.open = false;
    });
    const back = picker.querySelector('.nav-lang-back');
    if (back) back.hidden = true;
    const title = picker.querySelector('#nav-lang-title');
    if (title && title.dataset.countryTitle) title.textContent = title.dataset.countryTitle;
  }

  function showLanguageStep(picker, countryNode) {
    picker.classList.add('nav-lang-step-language');
    picker.querySelectorAll('.nav-lang-country').forEach((node) => {
      node.open = node === countryNode;
    });
    const back = picker.querySelector('.nav-lang-back');
    if (back) back.hidden = false;
    const title = picker.querySelector('#nav-lang-title');
    if (title) {
      if (!title.dataset.countryTitle) title.dataset.countryTitle = title.textContent;
      title.textContent = picker.getAttribute('data-language-title') || title.textContent;
    }
  }

  function choose(link) {
    const language = link.getAttribute('hreflang');
    const country = link.getAttribute('data-country');
    writeStored(language, country);
    window.dispatchEvent(new CustomEvent('zentsu-dial-country', { detail: { country, language } }));
    const target = new URL(link.href, location.origin);
    if (document.querySelector('.week-nav')) {
      // Dial locale changes carry only approved campaign keys and known section anchors.
      const config = document.getElementById('dial-referrers');
      const allowed = config ? JSON.parse(config.textContent) : {};
      const known = (key) =>
        typeof key === 'string' && Object.prototype.hasOwnProperty.call(allowed, key);
      let source = new URLSearchParams(location.search).get('from');
      if (!known(source)) {
        try {
          source = sessionStorage.getItem('dial_referrer_ct');
        } catch {}
      }
      if (!known(source)) source = target.searchParams.get('from');
      if (!known(source) && typeof detectedSource === 'function') {
        source = detectedSource(location.search, document.referrer, allowed);
      }
      const sections = [
        '#main-content',
        '#how-it-works',
        '#logging-title',
        '#level-title',
        '#watch-title',
        '#privacy-title',
        '#faq-title',
        '#plans-title',
        '#availability-title',
        '#supporting-title',
      ];
      if (['/dial/', '/zh-hant/dial/'].includes(target.pathname))
        sections.push('#sample', '#plans');
      target.search = '';
      if (known(source)) target.searchParams.set('from', source);
      target.hash = sections.includes(location.hash) ? location.hash : '';
    } else {
      target.search = location.search;
      target.hash = location.hash;
    }
    link.href = target.href;
    if (target.pathname === location.pathname) {
      return false;
    }
    return true;
  }

  // Article links can be plain anchors without the navigation button's data attribute.
  function applyDialStorefront(country) {
    document.querySelectorAll('a[href^="https://apps.apple.com/"]').forEach((link) => {
      const url = new URL(link.href);
      if (!/^\/[a-z]{2}\/app\/id6789408903$/.test(url.pathname)) return;
      url.pathname = url.pathname.replace(/^\/[a-z]{2}\//, `/${country}/`);
      link.href = url.href;
    });
  }

  function bindPicker() {
    const picker = document.querySelector('.nav-lang-picker');
    if (!picker) return;

    const links = picker.querySelectorAll('a[data-country][hreflang]');
    const countries = new Set(Array.from(links, (link) => link.dataset.country));
    const stored = readCountry();
    const storedCountry = countries.has(stored) ? stored : null;
    // Product pages use dial-currency.js. Dedicated campaigns keep their own storefront.
    if (!document.querySelector('#dial-price-data, #dial-referrers[data-placement]')) {
      if (storedCountry) applyDialStorefront(storedCountry);
      window.addEventListener('zentsu-dial-country', (event) => {
        const country = event.detail?.country;
        if (countries.has(country)) applyDialStorefront(country);
      });
    }
    const summaryCountry = picker
      .querySelector('[aria-current="true"][data-country], summary[aria-current="true"]')
      ?.closest('[data-country]')
      ?.getAttribute('data-country');
    const currentLanguage = document.documentElement.lang;
    markCurrent(picker, storedCountry || summaryCountry, currentLanguage);

    links.forEach((link) => {
      link.addEventListener('click', (event) => {
        const shouldNavigate = choose(link);
        if (!shouldNavigate) {
          event.preventDefault();
          picker.open = false;
          showCountryStep(picker);
          markCurrent(picker, link.getAttribute('data-country'), link.getAttribute('hreflang'));
        }
      });
    });

    picker.querySelectorAll('.nav-lang-country').forEach((countryNode) => {
      countryNode.addEventListener('click', (event) => {
        event.stopPropagation();
      });
      countryNode.querySelector('summary')?.addEventListener('click', (event) => {
        event.preventDefault();
        countryNode.open = true;
        showLanguageStep(picker, countryNode);
      });
    });

    picker.querySelector('.nav-lang-back')?.addEventListener('click', () => {
      showCountryStep(picker);
    });

    picker.querySelectorAll('[data-nav-lang-close]').forEach((node) => {
      node.addEventListener('click', () => {
        picker.open = false;
        showCountryStep(picker);
      });
    });

    document.addEventListener('click', (event) => {
      if (!picker.contains(event.target)) {
        picker.open = false;
        showCountryStep(picker);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && picker.open) {
        picker.open = false;
        showCountryStep(picker);
        const summary = picker.querySelector('[data-country-summary]');
        if (summary) summary.focus();
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindPicker);
    } else {
      bindPicker();
    }
  }
})();
