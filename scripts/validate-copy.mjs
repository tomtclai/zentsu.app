import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const failures = [];

const EMDASH = /[—―]|\s–\s/;
const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
const NEXT_REMINDER = /\bnext reminders?\b/i;
const HEALTHKIT = /\bHealth ?Kit\b/i;
const AI_CLAIM = /\b(?:AI-powered|AI powered|on-device AI|Apple Intelligence)\b/i;
const ZH_HANT_DENY = ['替尔泊肽', '司美格鲁肽', '利拉鲁肽', '度拉糖肽', '艾塞那肽', '门冬'];
const JA_FORBIDDEN = /ダイエット|痩身|美容|減量|スリム/;

function checkText(rel, text, lang) {
  if (EMDASH.test(text)) failures.push(`${rel}: em-dash or spaced en-dash`);
  if (EMOJI.test(text)) failures.push(`${rel}: emoji`);
  if (NEXT_REMINDER.test(text)) failures.push(`${rel}: use "next dose" instead of "next reminder"`);
  if (HEALTHKIT.test(text)) failures.push(`${rel}: use "Apple Health" instead of "HealthKit"`);
  if (AI_CLAIM.test(text)) failures.push(`${rel}: AI claim`);
  if (lang === 'zh-hant') {
    for (const term of ZH_HANT_DENY) {
      if (text.includes(term)) failures.push(`${rel}: simplified zh-Hant term "${term}"`);
    }
  }
  if (lang === 'ja' && JA_FORBIDDEN.test(text)) {
    const match = text.match(JA_FORBIDDEN);
    failures.push(`${rel}: ja forbidden term "${match[0]}"`);
  }
}

for (const name of readdirSync(join(root, '_data/dial')).filter((n) => n.endsWith('.yml'))) {
  const full = join(root, '_data/dial', name);
  const lang = name.replace(/\.yml$/, '');
  checkText(relative(root, full), readFileSync(full, 'utf8'), lang);
}

for (const name of readdirSync(join(root, '_posts')).filter((n) => n.endsWith('.md'))) {
  const full = join(root, '_posts', name);
  checkText(relative(root, full), readFileSync(full, 'utf8'), 'en');
}

const guideDirs = [
  ['en', join(root, 'dial')],
  ...readdirSync(root)
    .filter((entry) => !entry.startsWith('_') && !entry.startsWith('.'))
    .map((entry) => [entry, join(root, entry, 'dial')])
    .filter(([, dir]) => {
      try {
        return statSync(dir).isDirectory();
      } catch {
        return false;
      }
    }),
];

for (const [lang, dir] of guideDirs) {
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.html'))) {
    if (name === 'privacy.html' || name === 'support.html') continue;
    const full = join(dir, name);
    const raw = readFileSync(full, 'utf8');
    const mainStart = raw.indexOf('<main');
    const mainEnd = raw.indexOf('</main>');
    const body = mainStart !== -1 && mainEnd !== -1 ? raw.slice(mainStart, mainEnd) : raw;
    checkText(relative(root, full), body, lang);
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('validate-copy: ok');
