import { readFile } from 'node:fs/promises';

// Wrangler dev returns a full 200. Reproduce the deployed Pages byte ranges WebKit needs.
export async function serveFilmRanges(page, path) {
  const bytes = await readFile(`${process.env.SITE_DIR ?? '_site'}${path}`);
  const matchesPath = (url) => url.pathname === path;
  await page.route(matchesPath, async (route) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
    if (!range) return route.continue();
    const start = Number(range[1]);
    const end = Math.min(Number(range[2] || bytes.length - 1), bytes.length - 1);
    await route.fulfill({
      status: 206,
      contentType: 'video/mp4',
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
      },
      body: bytes.subarray(start, end + 1),
    });
  });
}
