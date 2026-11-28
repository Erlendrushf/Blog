import { chromium } from 'playwright';
import { startLocalSite } from './local-site.mjs';
import { scanPage } from './scan.mjs';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: node accessibility.mjs <build-output-directory>');

const site = await startLocalSite(directory);
let browser;
try {
  browser = await chromium.launch({ args: [...site.chromeFlags, '--disable-quic'] });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === site.origin) return route.continue();
    site.blocked.add(url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  const pages = ['/', '/blogposts/azurefw-aadconnectruleset-bicep/', '/search/'];
  let violations = 0;
  for (const theme of ['light', 'dark']) for (const pathname of pages) {
    await page.emulateMedia({ colorScheme: theme });
    const response = await page.goto(site.origin + pathname, { waitUntil: 'networkidle' });
    if (!response?.ok()) throw new Error(`Could not load ${pathname}: ${response?.status()}`);
    if (pathname === '/search/') {
      await page.locator('#searchInput:enabled').waitFor();
      await page.locator('#searchInput').fill('Azure Firewall');
      await page.locator('#searchResults a').first().waitFor();
      await page.locator('#searchInput').press('ArrowDown');
      const active = await page.evaluate(() => ({
        isResult: document.activeElement?.matches('#searchResults a'),
        href: document.activeElement?.href,
        outline: getComputedStyle(document.activeElement).outlineStyle
      }));
      if (!active.isResult || !active.href.startsWith(site.origin + '/') || active.outline === 'none') {
        throw new Error(`Search keyboard focus failed: ${JSON.stringify(active)}`);
      }
      await page.keyboard.press('Enter');
      await page.waitForURL(url => url.origin === site.origin && url.pathname !== '/search/');
      if (!(await page.locator('main').count())) throw new Error('Search result did not load a local page');
      await page.goto(site.origin + pathname, { waitUntil: 'networkidle' });
      await page.locator('#searchInput:enabled').fill('Azure Firewall');
      await page.locator('#searchResults a').first().waitFor();
    }
    if (pathname.includes('azurefw-aadconnectruleset-bicep')) {
      const code = page.locator('.post-content pre').first();
      await code.focus();
      const before = await code.evaluate(element => element.scrollLeft);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
      const after = await code.evaluate(element => element.scrollLeft);
      if (after <= before) throw new Error('Code block did not scroll using the keyboard');
    }
    violations += await scanPage(page, `${theme} ${pathname}`);
  }
  const costPath = '/blogposts/cost-optmization-in-the-wild/';
  const costResponse = await page.goto(site.origin + costPath, { waitUntil: 'networkidle' });
  if (!costResponse?.ok()) throw new Error(`Could not load ${costPath}: ${costResponse?.status()}`);
  const fallback = await page.locator('picture img').first().getAttribute('src');
  if (!fallback || new URL(fallback, site.origin).origin !== site.origin) {
    throw new Error(`Cost article image fallback is not local: ${fallback}`);
  }
  const imageResponse = await page.request.get(new URL(fallback, site.origin).href);
  if (!imageResponse.ok()) throw new Error(`Cost article image fallback returned ${imageResponse.status()}`);
  if (violations) throw new Error(`${violations} accessibility violations found`);
} finally {
  try {
    if (browser) await browser.close();
  } finally {
    if (site.blocked.size) console.log(`Blocked external origins: ${[...site.blocked].sort().join(', ')}`);
    await site.close();
  }
}
