import http from 'node:http';
import path from 'node:path';
import { readFile, realpath, stat } from 'node:fs/promises';
import { parse, serialize } from 'parse5';

const canonical = new URL('https://www.errush.org/');
const mime = {
  '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2'
};

function localizeUrl(value, origin) {
  try {
    const url = new URL(value);
    if (url.origin === canonical.origin) return origin + url.pathname + url.search + url.hash;
  } catch {
    // Relative URLs are already local.
  }
  return value;
}

export function localizeHtml(html, origin) {
  const document = parse(html);
  function visit(node) {
    for (const attr of node.attrs || []) {
      if (attr.name === 'srcset') {
        attr.value = attr.value.replace(/(^\s*|,\s*)https:\/\/www\.errush\.org(?=\/)/g, `$1${origin}`);
      } else {
        attr.value = localizeUrl(attr.value, origin);
      }
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(document);
  return serialize(document);
}

export function localizeIndex(data, origin) {
  if (!Array.isArray(data)) throw new Error('Search index must be an array');
  return data.map(item => ({ ...item, permalink: localizeUrl(item.permalink, origin) }));
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

export async function startLocalSite(directory) {
  const root = await realpath(directory);
  const blocked = new Set();
  let origin;
  const site = http.createServer(async (req, res) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405).end();
        return;
      }
      const requestUrl = new URL(req.url, origin);
      const requestedPath = decodeURIComponent(requestUrl.pathname);
      let file = path.resolve(root, '.' + requestedPath);
      if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      file = await realpath(file);
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403).end();
        return;
      }
      let body = await readFile(file);
      const ext = path.extname(file).toLowerCase();
      if (ext === '.html') body = Buffer.from(localizeHtml(body.toString('utf8'), origin));
      if (file === path.join(root, 'index.json')) {
        body = Buffer.from(JSON.stringify(localizeIndex(JSON.parse(body.toString('utf8')), origin)));
      }
      res.writeHead(200, {
        'content-type': mime[ext] || 'application/octet-stream',
        'cache-control': 'no-store',
        'content-length': body.length
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') res.writeHead(404).end('Not found');
      else {
        console.error('Local site error:', error);
        res.writeHead(500).end('Local site error');
      }
    }
  });
  const port = await listen(site);
  origin = `http://127.0.0.1:${port}`;

  const proxy = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (url.origin !== origin || url.username || url.password) {
      blocked.add(url.origin);
      res.writeHead(403).end('External requests blocked');
      return;
    }
    const upstream = http.request(url, { method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('error', error => {
      console.error('Local proxy error:', error);
      res.writeHead(502).end();
    });
    req.pipe(upstream);
  });
  proxy.on('connect', (req, socket) => {
    blocked.add(`https://${req.url}`);
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  });
  let proxyPort;
  try {
    proxyPort = await listen(proxy);
  } catch (error) {
    await close(site);
    throw error;
  }
  return {
    origin, blocked,
    chromeFlags: [
      `--proxy-server=http://127.0.0.1:${proxyPort}`,
      '--proxy-bypass-list=<-loopback>',
      '--disable-background-networking'
    ],
    close: async () => {
      try { await close(proxy); } finally { await close(site); }
    }
  };
}
