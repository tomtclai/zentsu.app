import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKFLOW = 'deploy.yml';
const DEPLOY_STEP = 'Deploy to Cloudflare Pages';
const CORE_PATHS = ['/', '/dial/', '/press/', '/privacy', '/sitemap.xml'];
const STORE_IDS = [
  { pattern: /^\/(?:[a-z]{2,3}(?:-[a-z]{2,4})?\/)?dial\/$/, id: '6789408903', app: 'Dial' },
  { pattern: /^\/press\/$/, id: '6815498399', app: 'Press' },
];
const SKIPPED_SOURCE_DIRS =
  /^(?:_(?!posts\/|notes\/)[^/]+|assets|scripts|tests|node_modules|docs)\//;
const EXIT = { ok: 0, liveCheck: 1, usage: 2, deployFailed: 3, timeout: 4 };

const USAGE = `Usage: npm run verify:live -- [--sha <rev>] [--path /dial/]... [--timeout 15m] [--no-wait] [--json]

Waits for the "Deploy to Cloudflare Pages" run that ships <rev> (default HEAD): the
push run for that commit, or the newest push run on main that contains it, until its
deploy step has run. Then fetches each page with a cache-busting query and checks:
status 200 after redirects, a canonical link equal to the final URL, a non-empty
title, an entry in the live sitemap (unless the page's front matter says
sitemap: false), and the App Store link on the Dial landing pages and /press/.

Pages checked: every --path, the pages whose source changed in <rev>^..<rev>
(permalink from front matter, posts, notes and extensionless file paths), and
${CORE_PATHS.join(', ')}.

Options:
  --sha <rev>        Commit to verify (default HEAD).
  --path <path>      Extra page path, repeatable.
  --timeout <dur>    How long to wait for the deploy, e.g. 900s, 15m (default 15m).
  --no-wait          Skip GitHub Actions and check the live site now.
  --base-url <url>   Site origin (default https://zentsu.app).
  --json             Print the results as JSON.

Exit codes: 0 all checks pass, 1 a live check failed, 2 usage or gh unavailable,
3 the deploy run failed, 4 timed out waiting for a run that deploys <rev>.`;

export function parseDuration(text) {
  const match = /^(\d+)(s|m|h)?$/.exec(String(text).trim());
  if (!match) throw new UsageError(`bad duration '${text}'; use 900s, 15m or 1h`);
  return Number(match[1]) * { s: 1, m: 60, h: 3600 }[match[2] ?? 's'] * 1000;
}

export class UsageError extends Error {}

export function parseArgs(argv) {
  const options = {
    sha: 'HEAD',
    paths: [],
    timeoutMs: parseDuration('15m'),
    wait: true,
    baseUrl: 'https://zentsu.app',
    json: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      if (index + 1 >= argv.length) throw new UsageError(`${argument} needs a value`);
      index += 1;
      return argv[index];
    };
    if (argument === '-h' || argument === '--help') options.help = true;
    else if (argument === '--sha') options.sha = value();
    else if (argument === '--path') options.paths.push(normalizePath(value()));
    else if (argument === '--timeout') options.timeoutMs = parseDuration(value());
    else if (argument === '--no-wait') options.wait = false;
    else if (argument === '--base-url') options.baseUrl = value().replace(/\/+$/, '');
    else if (argument === '--json') options.json = true;
    else throw new UsageError(`unknown argument '${argument}'`);
  }
  return options;
}

function normalizePath(value) {
  const pathOnly = value.replace(/^https?:\/\/[^/]+/, '');
  return pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
}

export function parseFrontMatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!pair) continue;
    fields[pair[1]] = pair[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return fields;
}

export function readNotePaths(notesYaml) {
  const paths = {};
  let inLanguages = false;
  let language = null;
  for (const line of notesYaml.split(/\r?\n/)) {
    if (/^\S/.test(line)) inLanguages = line.startsWith('languages:');
    if (!inLanguages) continue;
    const key = /^ {2}([\w-]+):\s*$/.exec(line);
    if (key) language = key[1].toLowerCase();
    const notePath = /^ {4}path:\s*(\S+)/.exec(line);
    if (notePath && language) paths[language] = notePath[1];
  }
  return paths;
}

export function sourcePage(file, source, notePaths) {
  if (!/\.(html|md)$/.test(file) || SKIPPED_SOURCE_DIRS.test(file)) return null;
  const front = parseFrontMatter(source);
  if (!front || front.published === 'false') return null;
  const page = { requireSitemap: front.sitemap !== 'false' };
  if (front.permalink) return { ...page, path: front.permalink };
  const post = /^_posts\/(\d{4})-\d{2}-\d{2}-(.+)\.(?:md|html)$/.exec(file);
  if (post) return { ...page, path: `/blog/${post[1]}/${front.slug || post[2]}/` };
  const note = /^_notes\/(.+)\.md$/.exec(file);
  if (note) {
    const prefix = notePaths[(front.lang || 'en').toLowerCase()];
    return prefix ? { ...page, path: `${prefix}${note[1]}/` } : null;
  }
  if (file.startsWith('_')) return null;
  const withoutExtension = file.replace(/\.(html|md)$/, '');
  if (withoutExtension === 'index' || withoutExtension.endsWith('/index')) {
    return {
      ...page,
      path: `/${withoutExtension.replace(/\/?index$/, '')}/`.replace(/^\/\/$/, '/'),
    };
  }
  return { ...page, path: `/${withoutExtension}` };
}

export function parseSitemap(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((match) => match[1]);
}

function attribute(tag, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag);
  return match ? match[1] : null;
}

export function canonicalOf(html) {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if ((attribute(tag, 'rel') ?? '').toLowerCase().split(/\s+/).includes('canonical'))
      return attribute(tag, 'href');
  }
  return null;
}

export function storeIdFor(pagePath) {
  return STORE_IDS.find((entry) => entry.pattern.test(pagePath)) ?? null;
}

export function checkPage({ pagePath, status, finalUrl, html, sitemap, requireSitemap }) {
  const problems = [];
  if (status !== 200) problems.push(`status ${status}`);
  if (pagePath.endsWith('.xml')) {
    if (parseSitemap(html).length === 0) problems.push('sitemap lists no URLs');
    return problems;
  }
  const canonical = canonicalOf(html);
  if (!canonical) problems.push('no canonical link');
  else if (canonical !== finalUrl) problems.push(`canonical ${canonical} is not ${finalUrl}`);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!title || !title[1].trim()) problems.push('empty or missing <title>');
  if (requireSitemap && !sitemap.has(finalUrl)) problems.push('not in the live sitemap');
  const store = storeIdFor(pagePath);
  if (store && !new RegExp(`apps\\.apple\\.com/[^"'\\s]*id${store.id}\\b`).test(html)) {
    problems.push(`no App Store link to ${store.app} (id${store.id})`);
  }
  return problems;
}

export function newestRunContaining(runs, sha, contains) {
  const ordered = [...runs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return ordered.find((run) => run.headSha === sha || contains(run.headSha, sha)) ?? null;
}

export function deployStepConclusion(jobs) {
  for (const job of jobs ?? []) {
    for (const step of job.steps ?? []) {
      if (step.name === DEPLOY_STEP) return step.conclusion || step.status;
    }
  }
  return null;
}

function run(command, args) {
  return execFileSync(command, args, {
    cwd: siteRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function gh(args) {
  return JSON.parse(run('gh', args));
}

function githubContains(head, sha) {
  try {
    const status = run('gh', [
      'api',
      `repos/{owner}/{repo}/compare/${sha}...${head}`,
      '--jq',
      '.status',
    ]);
    return status === 'ahead' || status === 'identical';
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForDeploy(sha, timeoutMs, log) {
  const deadline = Date.now() + timeoutMs;
  let announced = null;
  while (Date.now() < deadline) {
    const runs = gh([
      'run',
      'list',
      '--workflow',
      WORKFLOW,
      '--branch',
      'main',
      '--event',
      'push',
      '--limit',
      '20',
      '--json',
      'databaseId,headSha,status,conclusion,createdAt,url',
    ]);
    const candidate = newestRunContaining(runs, sha, githubContains);
    if (candidate) {
      if (announced !== candidate.databaseId) {
        log(`deploy run ${candidate.url} (${candidate.headSha.slice(0, 9)})`);
        announced = candidate.databaseId;
      }
      if (candidate.status === 'completed') {
        if (candidate.conclusion !== 'success') {
          return {
            code: EXIT.deployFailed,
            message: `deploy run ${candidate.conclusion}: ${candidate.url}`,
          };
        }
        const view = gh(['run', 'view', String(candidate.databaseId), '--json', 'jobs']);
        const deployed = deployStepConclusion(view.jobs);
        if (deployed === 'success') return { code: EXIT.ok, run: candidate };
        if (announced !== `${candidate.databaseId}-skipped`) {
          log(
            `deploy step ${deployed ?? 'missing'} in ${candidate.url} because main moved on; waiting for the newer run`,
          );
          announced = `${candidate.databaseId}-skipped`;
        }
      }
    }
    await sleep(15_000);
  }
  return {
    code: EXIT.timeout,
    message: `no deploy of ${sha.slice(0, 9)} finished within the timeout`,
  };
}

function changedPages(sha) {
  let files;
  try {
    files = run('git', ['diff', '--name-only', '--diff-filter=ACMR', `${sha}^`, sha])
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
  const notesFile = path.join(siteRoot, '_data', 'notes.yml');
  const notePaths = fs.existsSync(notesFile)
    ? readNotePaths(fs.readFileSync(notesFile, 'utf8'))
    : {};
  const pages = [];
  for (const file of files) {
    let source;
    try {
      source = run('git', ['show', `${sha}:${file}`]);
    } catch {
      continue;
    }
    const page = sourcePage(file, source, notePaths);
    if (page) pages.push(page);
  }
  return pages;
}

async function fetchPage(baseUrl, pagePath, token) {
  const url = new URL(pagePath, `${baseUrl}/`);
  url.searchParams.set('verify-live', token);
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'cache-control': 'no-cache' },
  });
  const finalUrl = new URL(response.url);
  finalUrl.search = '';
  return { status: response.status, finalUrl: finalUrl.toString(), html: await response.text() };
}

async function verifyPages(options, pages, token, log) {
  const sitemapResponse = await fetchPage(options.baseUrl, '/sitemap.xml', token);
  const sitemap = new Set(sitemapResponse.status === 200 ? parseSitemap(sitemapResponse.html) : []);
  const results = [];
  for (const page of pages) {
    let problems = [];
    let finalUrl = new URL(page.path, `${options.baseUrl}/`).toString();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const fetched = await fetchPage(options.baseUrl, page.path, `${token}-${attempt}`);
        finalUrl = fetched.finalUrl;
        problems = checkPage({
          pagePath: page.path,
          ...fetched,
          sitemap,
          requireSitemap: page.requireSitemap,
        });
      } catch (error) {
        problems = [`fetch failed: ${error.message}`];
      }
      if (problems.length === 0 || attempt === 3) break;
      await sleep(10_000);
    }
    results.push({ path: page.path, url: finalUrl, ok: problems.length === 0, problems });
    log(problems.length === 0 ? `ok    ${finalUrl}` : `FAIL  ${finalUrl}: ${problems.join('; ')}`);
  }
  return results;
}

export function pagesToCheck(extraPaths, changed) {
  const byPath = new Map();
  for (const page of changed) byPath.set(page.path, page);
  for (const pagePath of [...extraPaths, ...CORE_PATHS]) {
    if (!byPath.has(pagePath))
      byPath.set(pagePath, { path: pagePath, requireSitemap: !pagePath.endsWith('.xml') });
  }
  return [...byPath.values()];
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`verify-live: ${error.message}\n\n${USAGE}`);
    return EXIT.usage;
  }
  if (options.help) {
    console.log(USAGE);
    return EXIT.ok;
  }
  const log = options.json ? (line) => console.error(line) : (line) => console.log(line);
  let sha;
  try {
    sha = run('git', ['rev-parse', '--verify', `${options.sha}^{commit}`]);
  } catch {
    console.error(`verify-live: '${options.sha}' is not a commit in this repository`);
    return EXIT.usage;
  }
  if (options.wait) {
    let deploy;
    try {
      deploy = await waitForDeploy(sha, options.timeoutMs, log);
    } catch (error) {
      console.error(
        `verify-live: reading GitHub Actions failed (is gh signed in?): ${error.stderr?.toString().trim() || error.message}`,
      );
      return EXIT.usage;
    }
    if (deploy.code !== EXIT.ok) {
      console.error(`verify-live: ${deploy.message}`);
      return deploy.code;
    }
  }
  const pages = pagesToCheck(options.paths, changedPages(sha));
  const results = await verifyPages(options, pages, `${sha.slice(0, 9)}-${Date.now()}`, log);
  const failed = results.filter((result) => !result.ok);
  if (options.json) console.log(JSON.stringify({ sha, results }, null, 2));
  log(
    `${results.length - failed.length} of ${results.length} page(s) pass on ${options.baseUrl} for ${sha.slice(0, 9)}`,
  );
  return failed.length ? EXIT.liveCheck : EXIT.ok;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
