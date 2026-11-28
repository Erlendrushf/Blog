import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { localizeHtml, localizeIndex, startLocalSite } from './local-site.mjs';
import { saveReport } from './report.mjs';
import { scanPage } from './scan.mjs';

test('localizes only canonical URLs, preserving external URLs and data srcsets', () => {
  const html = localizeHtml('<img src="https://www.errush.org/img.jpg" srcset="data:image/png;base64,abc 1x, https://www.errush.org/img.webp 2x"><a href="https://www.errush.org.evil.test/x">x</a>', 'http://127.0.0.1:1234');
  assert.match(html, /src="http:\/\/127\.0\.0\.1:1234\/img.jpg"/);
  assert.match(html, /data:image\/png;base64,abc 1x, http:\/\/127\.0\.0\.1:1234\/img.webp 2x/);
  assert.match(html, /https:\/\/www\.errush\.org\.evil\.test\/x/);
  assert.equal(localizeIndex([{ permalink: 'https://www.errush.org/a/#x' }], 'http://127.0.0.1:1234')[0].permalink, 'http://127.0.0.1:1234/a/#x');
  assert.throws(() => localizeIndex({}, 'http://127.0.0.1:1234'));
});

test('server contains artifact paths and proxy blocks other origins', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'blog-ci-'));
  const root = path.join(temp, 'site');
  await mkdir(root);
  await writeFile(path.join(root, 'index.html'), '<h1>Local</h1>');
  await writeFile(path.join(temp, 'secret'), 'outside');
  await symlink(path.join(temp, 'secret'), path.join(root, 'escape'));
  const site = await startLocalSite(root);
  let browser;
  try {
    assert.equal((await fetch(site.origin)).status, 200);
    assert.equal((await fetch(site.origin + '/escape')).status, 403);
    const status = await new Promise((resolve, reject) => {
      http.get(site.origin + '/%2e%2e%2fsecret', response => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
    browser = await chromium.launch({ args: [...site.chromeFlags, '--disable-quic'] });
    const page = await browser.newPage();
    await page.goto(site.origin);
    await page.evaluate(() => fetch('http://example.invalid/blocked').catch(() => {}));
    assert.ok(site.blocked.has('http://example.invalid'));
  } finally {
    if (browser) await browser.close();
    await site.close();
    await rm(temp, { recursive: true, force: true });
  }
});

test('axe scanner detects a violation and accepts a clean document', async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent('<html lang="en"><title>Fixture</title><main><h1>Fixture</h1><img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="></main></html>');
    assert.ok(await scanPage(page, 'invalid fixture') > 0);
    await page.locator('img').evaluate(element => element.setAttribute('alt', ''));
    assert.equal(await scanPage(page, 'clean fixture'), 0);
  } finally {
    await browser.close();
  }
});

test('report writer rejects incomplete results but accepts low scores', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'blog-report-'));
  try {
    await assert.rejects(saveReport({ lhr: { categories: { performance: { score: 0.1 } } }, report: ['html'] }, temp, 'bad', '/missing'), /did not complete/);
    await assert.rejects(saveReport({ lhr: { categories: { performance: { score: null } } }, report: ['html', '{}'] }, temp, 'bad', '/missing'), /did not complete/);
    assert.equal(await saveReport({ lhr: { categories: { performance: { score: 0 } } }, report: ['html', '{}'] }, temp, 'low', '/'), 0);
    assert.equal(await readFile(path.join(temp, 'low.json'), 'utf8'), '{}');
    await assert.rejects(saveReport({ lhr: { categories: { performance: { score: 1 } } }, report: ['html', '{}'] }, path.join(temp, 'missing'), 'bad', '/'), /ENOENT/);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('Lighthouse command fails when the required homepage is missing', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'blog-missing-'));
  try {
    await assert.rejects(promisify(execFile)(process.execPath, [
      new URL('./lighthouse.mjs', import.meta.url).pathname, temp, path.join(temp, 'reports')
    ]), error => error.code !== 0 && /\/ returned 404/.test(error.stderr));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
