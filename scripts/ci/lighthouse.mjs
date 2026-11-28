import { mkdir } from 'node:fs/promises';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { chromium } from 'playwright';
import { startLocalSite } from './local-site.mjs';
import { saveReport } from './report.mjs';

const [directory, reportDirectory] = process.argv.slice(2);
if (!directory || !reportDirectory) {
  throw new Error('Usage: node lighthouse.mjs <build-output-directory> <report-directory>');
}
await mkdir(reportDirectory, { recursive: true });
const site = await startLocalSite(directory);
let chrome;
try {
  chrome = await chromeLauncher.launch({
    chromePath: chromium.executablePath(),
    chromeFlags: [...site.chromeFlags, '--headless', '--no-sandbox', '--disable-gpu', '--disable-quic']
  });
  const pages = [
    ['home', '/'],
    ['firewall', '/blogposts/azurefw-aadconnectruleset-bicep/'],
    ['cost', '/blogposts/cost-optmization-in-the-wild/']
  ];
  for (const [name, pathname] of pages) {
    const response = await fetch(site.origin + pathname);
    if (!response.ok) throw new Error(`${pathname} returned ${response.status}`);
    const result = await lighthouse(site.origin + pathname, {
      port: chrome.port, output: ['html', 'json'], logLevel: 'error'
    });
    const score = await saveReport(result, reportDirectory, name, pathname);
    console.log(`${pathname}: performance ${Math.round(score * 100)}/100`);
  }
} finally {
  try {
    if (chrome) await chrome.kill();
  } finally {
    if (site.blocked.size) console.log(`Blocked external origins: ${[...site.blocked].sort().join(', ')}`);
    await site.close();
  }
}
