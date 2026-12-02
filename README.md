# Blog

## Local development

Install Hugo Extended (the CI build uses version 0.169.0), then initialize the
pinned PaperMod theme and start the development server:

```bash
git submodule update --init themes/papermod
hugo server --renderToMemory
```

Open the local URL printed by Hugo. Add `-D` to include draft posts. Rendering
to memory avoids changing the tracked site output in `docs/`.

## Optional analytics

The site supports opt-in Application Insights browser page views. Analytics is
disabled unless a production Hugo build receives
`HUGO_PARAMS_APPLICATIONINSIGHTSCONNECTIONSTRING`. The browser code also
requires `https://www.errush.org`; local and preview hosts cannot send
production telemetry. The connection string is public browser configuration,
not a secret. The SDK's cookies and storage are disabled, and referrer URLs,
query strings and fragments are excluded from page-view telemetry.

`infra/analytics.json` describes a workspace-based Application Insights
resource and Log Analytics workspace; see `.azure/deployment-plan.md` for the
target, cost and privacy risks, and outstanding approval gates. No resources
are created by building the site. Before activation, explicitly authorize and
review provisioning, supply the resulting connection string to the deployment
build, and verify that the generated production HTML contains it. The existing
deployment workflow does not yet configure that build input. Direct browser
ingestion exposes the endpoint to spoofed telemetry and usage costs; review
retention, budgets, alerts and privacy requirements before enabling it.

Run `npm test --prefix scripts/ci` for the consent and site checks. To inspect
rendered production markup without deploying, build to a temporary directory
with a test connection string; do not use a production connection string in
public test artifacts.

For the optional real-SDK smoke test, obtain the pinned
`ai.3.4.6.gbl.min.js` from `https://js.monitor.azure.com/scripts/b/`, build
with a test connection string whose ingestion endpoint is
`https://example.invalid/`, and run
`node scripts/ci/analytics-sdk-smoke.mjs <built-site> <sdk-file>`. The test
intercepts network traffic and does not send telemetry to Azure.
