# Azure deployment plan: Blog Application Insights

**Status:** Ready for Validation — preparation approved; deployment not authorized

## 1. Project overview

Add opt-in, production-only Application Insights browser page-view monitoring to the existing Hugo blog without changing its Static Web Apps hosting or deploying an API. This plan does not authorize deployment or publication.

## 2. Requirements and Azure context

| Attribute | Decision |
|---|---|
| Classification | Production blog; expected analytics volume not yet measured |
| Cost | Consumption-based; estimate costs and configure appropriate monitoring before deployment |
| Subscription | Blog-sub (`62d2734b-888f-47ae-86fa-9dbc5f8006de`), explicitly selected |
| Directory | `0a4a11c9-c259-4f74-addc-3491186ea0dd` |
| Resource group | Existing `RSG-Blog` |
| Region | West Europe, explicitly selected during planning |
| Privacy | Visitors must opt in before loading the SDK or sending telemetry; no cookies or browser storage from the SDK; review privacy wording and data handling before launch |
| Environment | Production hostname `www.errush.org`; no production telemetry from local or preview hosts |

## 3. Existing components

| Component | Technology | Evidence |
|---|---|---|
| Website | Hugo / PaperMod | `config.toml`, `layouts/_partials/extend_head.html` |
| Hosting | Azure Static Web Apps Free | `errush`, `RSG-Blog`, West Europe; custom domain `www.errush.org` |
| Deployment | GitHub Actions | `.github/workflows/azure-static-web-apps-brave-island-0a3a41103.yml`; no API |
| Browser checks | Node / Playwright; Hugo site checks | `.github/workflows/hugo-checks.yml`, `scripts/ci/` |

There is no Application Insights resource or Log Analytics workspace in `RSG-Blog`. Existing resources in `concert-stats` belong to a different application and will not be reused without explicit permission.

## 4. Recipe and architecture

Use the existing static-site deployment process; do not introduce a new application deployment pipeline, Bicep project, API, or container. Prepare the minimum ARM deployment inputs needed for a resource-group-scoped, incremental Azure CLI validation and what-if review of the two new monitoring resources. Resource names and data retention must be reviewed before deployment.

| Component | Azure service | Plan |
|---|---|---|
| Existing site | Static Web Apps Free | Leave unchanged |
| Browser telemetry | Workspace-based Application Insights | One new component, consumption based |
| Telemetry storage | Log Analytics workspace | One new workspace, consumption based; select retention deliberately |

The connection string is public browser configuration, not a credential. Browser ingestion security, SDK endpoints, telemetry redaction, costs, and the inability to use direct SDK ingestion if local authentication is disabled must be checked before activation. No service secrets or user identities should be embedded.

## 5. Policy constraints and risks

- The subscription-scoped policy list returned `SecurityCenterBuiltIn` with default enforcement. This is not a full evaluation of inherited policies or their effects; validate against the target scope before provisioning.
- Review retention, regional processing, consent wording and any legal requirements. Disabling cookies alone does not establish compliance.
- SDK metrics exclude visitors who decline consent or block scripts. Avoid collecting query strings, fragments, form inputs, and unnecessary dependencies or exception details.
- Usage-based ingestion and retention can incur charges. Estimate costs based on observed telemetry; budgets and alerts do not prevent all charges. A hard daily cap causes data loss.
- Azure and GitHub deployment require separate explicit authorization. Preserve the existing live site and its current deployment token.
- SDK loading or analytics failure must not block navigation. Existing MathJax functionality must be preserved. The current PR workflow does not provide an automatic preview deployment.

## 6. Provisioning limits and capacity evidence

Read-only inspection on 2 December 2026:

| Resource type | New | Existing in `RSG-Blog` | Total in `RSG-Blog` after | Existing in West Europe | Documented bound / evidence |
|---|---:|---:|---:|---:|---|
| `Microsoft.Insights/components` | 1 | 0 | 1 | 0 | Azure Resource Manager documents a general limit of 800 resources per type per resource group, with exceptions. This is not confirmation of service-specific quota or capacity. |
| `Microsoft.OperationalInsights/workspaces` | 1 | 0 | 1 | 2 | Microsoft documents no fixed workspace-count limit for nonlegacy tiers, subject to resource group and subscription limits. ARM's general per-type resource-group limit is 800, with exceptions. |

The Azure quota CLI returned `BadRequest` for both provider scopes, so provider-specific regional quota is **not verified**; neither response demonstrates available capacity. The resource counts were obtained from explicitly subscription-scoped Azure resource lists. The Resource Graph command-generation tool could not authenticate, although Azure CLI could read the target subscription. Service provider metadata lists West Europe for both resource types. Provider validation and review of the actual deployment are still required; stop on capacity, policy, permissions, or validation errors.

Sources: [Azure Monitor limits](https://learn.microsoft.com/en-us/azure/azure-monitor/fundamentals/service-limits) and [ARM limits](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits).

## 7. Execution checklist

### Planning

- [x] Inspect the existing application and subscription.
- [x] Confirm target subscription, region, and visitor opt-in.
- [x] Inspect available resource counts and documented bounds; record unsupported quota queries.
- [x] User approves this plan before implementation.

### Preparation

- [x] Research the browser SDK, consent behavior, collection endpoints, ARM resource schemas and supported validation.
- [x] Prepare resource-group deployment inputs; use incremental mode and explicit subscription and region.
- [x] Add opt-in and withdrawal controls, privacy documentation, and SDK initialization only after consent. Disable SDK cookies and storage, dependency and exception collection; remove query strings, fragments and referrers from page-view telemetry.
- [x] Gate collection to the production hostname, persist consent, and allow withdrawal. An already sent or in-flight request cannot be recalled.
- [x] Add focused consent tests and an isolated real-SDK smoke test. Automated accessibility scans are not a substitute for assistive-technology testing.
- [x] Run targeted repository checks and record limitations.
- [ ] Complete the Azure validation workflow.

### Validation and deployment

- [ ] All validation checks pass
  - [ ] Core validation helper: blocked because it requires a Bicep template, while this approved plan uses ARM JSON. Azure CLI authentication, ARM validation and what-if were run directly instead; this does not constitute a pass of the helper.
  - [x] Docker build: not applicable to this static Hugo site.
  - [ ] Azure Policy validation: full effective policy assessment is not established by the subscription policy listing or ARM validation.
- [ ] Validate deployment inputs and inspect an Azure what-if for the exact target and artifact; stop on unexpected changes or incomplete results.
- [ ] Obtain explicit deployment authorization, separately from plan approval.
- [ ] Provision only the reviewed resources if authorized; verify resource status and connection configuration.
- [ ] Deploy the blog only with explicit authorization; verify consent and telemetry flow against the actual deployed version.

## 8. Validation proof

On 2 December 2026, resource-group ARM validation succeeded and incremental
what-if showed two creates and the existing Static Web App ignored. The exact
preview inputs were West Europe, 90-day retention, workspace
`log-errush-blog-weu`, and component `appi-errush-blog-weu`. These names and
retention are proposed, not deployment approval. The preview showed public
browser ingestion with local authentication enabled and IP masking enabled;
it did not establish quota capacity or a spending limit. Revalidate and re-run
what-if if the template, inputs, target or Azure state changes.

The configured Hugo artifact, links, automated accessibility checks, unit tests,
and isolated pinned-SDK browser test passed. The browser test intercepted all
network requests and used a dummy ingestion endpoint. It checked no pre-consent
SDK request, URL and referrer redaction, persistent denial, re-acceptance and
immediate withdrawal. It cannot prove behavior of already in-flight requests.
No resource creation, site deployment, or live telemetry verification has been
performed. The existing deployment workflow does not yet supply the connection
string to Hugo; activation requires verifying the actual build input and output.
Budget, alerts, detailed cost estimates, retention and privacy review remain
before activation.

## 9. Planned files

- `.azure/deployment-plan.md`: this plan.
- Existing Hugo shared partials and site assets: opt-in control and browser instrumentation.
- Focused existing test locations: consent and telemetry checks.
- Minimal ARM deployment input: monitoring resources only, after approval.
- Directly related privacy and operator documentation.
