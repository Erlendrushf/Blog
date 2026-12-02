import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('../../static/js/analytics.js', import.meta.url), 'utf8');

function fixture({ hostname = 'www.errush.org', stored = null, storageFails = false, failInitialization = false } = {}) {
  const elements = Object.fromEntries(
    ['analytics-consent', 'analytics-settings', 'analytics-accept', 'analytics-reject', 'analytics-message']
      .map(id => [id, {
        hidden: true, textContent: '', handlers: {},
        addEventListener(type, handler) { this.handlers[type] = handler; },
        focus() {},
        click() { this.handlers.click(); }
      }])
  );
  const scripts = [];
  const views = [];
  let initializer;
  let instance;
  class ApplicationInsights {
    constructor({ config }) { this.config = config; this.trace = {}; this.flushes = 0; instance = this; }
    loadAppInsights() {
      if (failInitialization) {
        failInitialization = false;
        throw new Error('SDK initialization failed');
      }
    }
    getTraceCtx() { return this.trace; }
    addTelemetryInitializer(callback) { initializer = callback; }
    trackPageView(view) { views.push(view); }
    flush() { this.flushes++; }
  }
  const context = {
    location: { protocol: 'https:', hostname, origin: `https://${hostname}`, pathname: '/blogposts/post/' },
    document: {
      currentScript: { dataset: { connectionString: 'test-connection' } },
      getElementById: id => elements[id],
      createElement: () => ({}),
      head: { appendChild: script => scripts.push(script) }
    },
    localStorage: {
      getItem: () => stored,
      setItem: (_key, value) => {
        if (storageFails) throw new Error('storage unavailable');
        stored = value;
      }
    },
    window: { Microsoft: { ApplicationInsights: { ApplicationInsights } } },
    setTimeout: callback => callback(),
    console: { error() {} }
  };
  runInNewContext(source, context);
  return { elements, scripts, views, get instance() { return instance; }, get initializer() { return initializer; } };
}

test('requires opt-in and sends one sanitized page view', () => {
  const f = fixture();
  assert.equal(f.elements['analytics-consent'].hidden, false);
  assert.equal(f.scripts.length, 0);
  f.elements['analytics-accept'].click();
  assert.equal(f.scripts.length, 1);
  f.scripts[0].onload();
  assert.equal(f.views.length, 1);
  assert.equal(f.views[0].uri, 'https://www.errush.org/blogposts/post/');
  assert.equal(f.views[0].refUri, '');
  assert.equal(f.instance.config.disableCookiesUsage, true);
  assert.equal(f.instance.config.isStorageUseDisabled, true);
  assert.equal(f.instance.trace.pageName, '/blogposts/post/');
  assert.equal(f.initializer({ baseType: 'PageviewData' }), true);
  const pageView = { baseType: 'PageviewData', baseData: { refUri: 'https://example.test/?secret=value', properties: { refUri: 'https://example.test/?secret=value' } } };
  assert.equal(f.initializer(pageView), true);
  assert.equal(pageView.baseData.refUri, undefined);
  assert.equal(pageView.baseData.properties.refUri, undefined);
  assert.equal(f.initializer({ baseType: 'RemoteDependencyData' }), false);
  f.elements['analytics-settings'].click();
  f.elements['analytics-accept'].click();
  assert.equal(f.views.length, 1);
});

test('withdrawal disables telemetry and prevents a pending SDK load from starting', () => {
  const active = fixture({ stored: 'allow' });
  active.scripts[0].onload();
  active.elements['analytics-reject'].click();
  assert.equal(active.instance.config.disableTelemetry, true);
  assert.equal(active.instance.flushes, 1);
  assert.equal(active.initializer({ baseType: 'PageviewData' }), false);
  active.elements['analytics-accept'].click();
  assert.equal(active.views.length, 1);
  assert.equal(active.instance.config.disableTelemetry, true);

  const pending = fixture();
  pending.elements['analytics-accept'].click();
  pending.elements['analytics-reject'].click();
  pending.scripts[0].onload();
  assert.equal(pending.views.length, 0);
  assert.equal(pending.instance, undefined);
});

test('does not track denied consent, other hosts, or unsaved choices', () => {
  assert.equal(fixture({ stored: 'deny' }).scripts.length, 0);
  assert.equal(fixture({ hostname: 'preview.example.org', stored: 'allow' }).scripts.length, 0);
  const f = fixture({ storageFails: true });
  f.elements['analytics-accept'].click();
  assert.equal(f.scripts.length, 0);
  assert.match(f.elements['analytics-message'].textContent, /could not be saved/);
});

test('retries failed SDK initialization rather than using a partially initialized instance', () => {
  const f = fixture({ failInitialization: true });
  f.elements['analytics-accept'].click();
  f.scripts[0].onload();
  assert.equal(f.views.length, 0);
  f.elements['analytics-settings'].click();
  f.elements['analytics-accept'].click();
  assert.equal(f.scripts.length, 2);
  f.scripts[1].onload();
  assert.equal(f.views.length, 1);
  assert.equal(f.instance.trace.pageName, '/blogposts/post/');
});
