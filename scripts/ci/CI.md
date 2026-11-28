# Local CI checks

The Hugo checks workflow builds once with Hugo extended 0.169.0 and runs the
artifact, internal-link, accessibility, and Lighthouse checks against that
output. It does not change or gate the separate Azure deployment workflow.

To reproduce locally with Python 3, Node 24, and Hugo extended 0.169.0:

```sh
npm ci --prefix scripts/ci
(cd scripts/ci && PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium)
python3 -m unittest discover -s scripts -p 'test_*.py'
hugo --minify --destination /tmp/blog-ci-site
python3 scripts/check_site.py /tmp/blog-ci-site
python3 scripts/check_links.py /tmp/blog-ci-site
npm test --prefix scripts/ci
node scripts/ci/accessibility.mjs /tmp/blog-ci-site
node scripts/ci/lighthouse.mjs /tmp/blog-ci-site /tmp/blog-lighthouse-reports
actionlint .github/workflows/hugo-checks.yml
```

Use an empty destination for each clean build. On Linux, Playwright may also
require system libraries (`npx playwright install --with-deps chromium`).
The lockfile pins Playwright, axe-core, Lighthouse and the other Node
dependencies; Playwright pins its Chromium build. CI pins Node 24, Hugo and
immutable GitHub Action revisions. Update dependency versions and regenerate the
lockfile together, then rerun the checks; review Action revision changes.
The repository header and footer overrides track PaperMod templates and should
be reviewed when updating the theme.

The link check reads generated HTML only; it checks same-host links, assets,
responsive candidates and HTML fragments, resolving relative and root-relative
URLs. It skips external hosts and non-HTTP schemes without requesting them.
Failures identify the source, target and reason.

Browser checks serve the generated artifact on loopback. For this temporary
view, same-site absolute URLs in HTML attributes and srcsets, plus search-index
permalinks, are rewritten to loopback; files on disk are unchanged. Other
origins are blocked and listed if attempted. Third-party resources can
therefore be absent, and the transformed local page is not identical to the
hosted page. Accessibility checks scan home, search and an article in light
and dark modes and probe selected keyboard interactions. An axe violation or
failed interaction blocks CI, but a passing scan is not WCAG conformance or a
substitute for manual assistive-technology testing.

Lighthouse uses its default mobile configuration and writes HTML and JSON
reports for home and two articles to `lighthouse-local-reports` in the
workflow artifacts. Scores are informational and have no budgets. Missing
pages, incomplete reports, runtime errors and artifact publication failures
fail their steps. Reports still run after independent check failures when the
build and browser setup succeeded. These are local lab measurements, not field
Core Web Vitals or measurements of deployed Azure behavior; localization,
blocked resources, hardware and runner variability limit comparisons.

To roll back, revert the CI change commit. No deployment configuration,
Azure resources or generated `docs/` output needs to be changed.
