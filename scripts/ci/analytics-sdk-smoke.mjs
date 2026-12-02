import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const [site, sdk] = process.argv.slice(2);
if (!site || !sdk) {
  throw new Error('Usage: node scripts/ci/analytics-sdk-smoke.mjs <built-site> <pinned-sdk-file>');
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const telemetry = [];
  let sdkRequests = 0;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.errush.org') {
      const file = path.join(site, url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname);
      try {
        const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream';
        await route.fulfill({ status: 200, contentType: type, body: await readFile(file) });
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await route.fulfill({ status: 404 });
      }
    } else if (url.hostname === 'js.monitor.azure.com') {
      sdkRequests++;
      if (url.pathname.endsWith('.js')) {
        await route.fulfill({ status: 200, contentType: 'application/javascript', body: await readFile(sdk) });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
    } else if (url.hostname === 'example.invalid') {
      telemetry.push(route.request().postData() || '');
      await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    } else {
      await route.abort();
    }
  });

  const page = await context.newPage();
  await page.goto('https://www.errush.org/blogposts/cost-optimizing-azure-monitor/?token=PRIVATE_VALUE#SECRET_FRAGMENT', {
    referer: 'https://external.example/?ref=PRIVATE_REFERRER'
  });
  await page.waitForTimeout(1000);
  assert.equal(sdkRequests, 0);
  assert.equal(telemetry.length, 0);
  await page.getByRole('button', { name: 'Allow analytics', exact: true }).click();
  await page.waitForTimeout(18000);
  assert.equal(telemetry.length, 1, 'Expected exactly one telemetry batch after consent');
  assert.match(telemetry[0], /Pageview/);
  assert.doesNotMatch(telemetry[0], /PRIVATE_VALUE|SECRET_FRAGMENT|PRIVATE_REFERRER|external\.example/);
  const events = JSON.parse(telemetry[0]);
  assert.equal(events.length, 1);
  assert.equal(events[0].data.baseType, 'PageviewData');
  await page.getByRole('button', { name: 'Analytics settings' }).click();
  await page.getByRole('button', { name: 'Do not allow analytics' }).click();
  const requestsAfterDenial = sdkRequests;
  await page.reload();
  await page.waitForTimeout(1000);
  assert.equal(sdkRequests, requestsAfterDenial);
  assert.equal(telemetry.length, 1);
  await page.getByRole('button', { name: 'Analytics settings' }).click();
  await page.getByRole('button', { name: 'Allow analytics', exact: true }).click();
  await page.waitForFunction(() => window.Microsoft?.ApplicationInsights);
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Analytics settings' }).click();
  await page.getByRole('button', { name: 'Do not allow analytics' }).click();
  const sentBeforeWithdrawal = telemetry.length;
  await page.getByRole('button', { name: 'Analytics settings' }).click();
  await page.getByRole('button', { name: 'Allow analytics', exact: true }).click();
  await page.waitForTimeout(18000);
  assert.equal(telemetry.length, sentBeforeWithdrawal, 'Withdrawal must prevent later page views');

  const pendingPage = await context.newPage();
  await pendingPage.addInitScript(() => {
    const append = Element.prototype.appendChild;
    Element.prototype.appendChild = function (element) {
      if (element.tagName === 'SCRIPT' && element.src.includes('ai.3.4.6.gbl.min.js')) {
        element.addEventListener('load', () => document.getElementById('analytics-reject').click());
      }
      return append.call(this, element);
    };
  });
  const beforePending = telemetry.length;
  const requestsBeforePending = sdkRequests;
  await pendingPage.goto('https://www.errush.org/blogposts/cost-optimizing-azure-monitor/');
  await pendingPage.waitForFunction(() => localStorage.getItem('blog-analytics-consent') === 'deny');
  await pendingPage.waitForTimeout(18000);
  assert.ok(sdkRequests > requestsBeforePending);
  assert.equal(telemetry.length, beforePending, 'Immediate withdrawal must not send a pending page view');
  console.log('Real SDK consent, redaction, and withdrawal smoke test passed.');
} finally {
  await browser.close();
}
