# Campaign Asset Integration Design: Sanity + Zest + Luma

**Date:** 2026-02-22
**Status:** Approved

## Problem

The `asset_creation` stage generates campaign assets (emails, landing page copy, social posts) and saves them to Google Docs. There is no connection to the company website (Sanity CMS), no one-pager/brochure generation (Zest), and no event creation (Luma). The campaign strategy stage outputs narrative text with no structured touchpoint plan, so assets are generated generically rather than as a coordinated, location-aware campaign flow.

## Solution

1. Update `campaign_strategy` to output a **structured touchpoint manifest** with location-aware personalization.
2. Replace `asset_creation` with two stages: **`asset_planning`** (generates all copy/content as structured JSON) and **`asset_deployment`** (creates everything in external systems).
3. Absorb `landing_page_deploy` into `asset_deployment`.
4. Build three new adapters: **SanityAdapter**, **ZestAdapter**, **LumaAdapter**.
5. Update `sequence_copy` to consume asset URLs from stageContext.

## Architecture: Adapter-Per-Service

Three new adapters following the existing `BaseAdapter` pattern, each independently testable and registered in `MCPRegistry`.

## Updated Workflow (8 Stages)

| Stage | Type | Description | Approval | Key Tools |
|-------|------|-------------|----------|-----------|
| `campaign_strategy` | RESEARCH | Outputs structured touchpoint manifest with location data | COLLABORATIVE | web-research.search |
| `icp_research` | RESEARCH | Scores prospects, enriches with location data | BINARY | apollo.searchPeople, apollo.enrichCompany |
| `asset_planning` | CONTENT | Reads touchpoint manifest + ICP data, generates all copy/content drafts as structured JSON | COLLABORATIVE | web-research.search |
| `asset_deployment` | CONTENT | Creates everything in Sanity/Zest/Luma, stores URLs in stageContext | BINARY | sanity.*, zest.*, luma.* |
| `hubspot_load` | CRM | Loads contacts into HubSpot | BINARY | hubspot.* |
| `sequence_copy` | OUTREACH | Generates email sequences with asset links (PDFs, landing pages, webinar registration) | COLLABORATIVE | -- |
| `campaign_launch` | OUTREACH | Pre-launch checklist, activate sequences | BINARY | hubspot.enrollInSequence |
| `monitoring` | MONITORING | Track metrics | -- | google-analytics.getCampaignMetrics |

## Touchpoint Manifest (campaign_strategy output)

```typescript
interface TouchpointManifest {
  campaignName: string;
  targetAudience: string;
  narrative: string;
  touchpoints: Touchpoint[];
}

interface Touchpoint {
  type: "email" | "one-pager" | "landing-page" | "blog-post" | "webinar" | "in-person" | "social-post" | "linkedin-ad";
  audience: string;
  timing: string;
  objective: string;
  location?: LocationContext;
}

interface LocationContext {
  city: string;
  region: string;
  suggestedVenue?: string;
  timezone: string;
}
```

## New Adapters

### SanityAdapter

**File:** `src/server/integrations/sanity/adapter.ts`

Calls the Sanity HTTP Mutations API directly using a service account token.

| Tool | Description |
|------|-------------|
| `sanity.createPage` | Creates a generic `page` document with sections (for landing pages). Returns doc ID + slug. |
| `sanity.createBlogPost` | Creates a `blogPost` document with title, body, excerpt, categories. |
| `sanity.createInsightArticle` | Creates an `insightArticle` document. |
| `sanity.createEvent` | Creates an `event` document with Luma event ID, date, location, description. |
| `sanity.publish` | Publishes a draft document by ID. |
| `sanity.getDocument` | Fetches a document by ID for verification/linking. |

**Credentials:** `projectId`, `dataset`, `apiToken`

**Content mapping:** Maps Helm's structured content to CorpSanity's existing section types (heroSection, contentBlock, ctaSection, formSection, cardGrid, statsBar, etc.). Documents are created as drafts, published only after approval.

### ZestAdapter

**File:** `src/server/integrations/zest/adapter.ts`

Calls Zest's existing REST API.

| Tool | Description |
|------|-------------|
| `zest.createRequest` | POST /api/requests with prompt + asset IDs. Returns request ID. |
| `zest.getRequestStatus` | GET /api/requests/{id}. Returns status + document availability. |
| `zest.approveAndGetPdf` | POST /api/approve. Renders PDF and returns signed download URL. |

**Credentials:** `baseUrl`, `apiKey`

**Zest-side change required:** Add API key authentication middleware (`x-api-key` header check) to Zest's API routes for service-to-service auth.

### LumaAdapter

**File:** `src/server/integrations/luma/adapter.ts`

Calls the Luma API for event management.

| Tool | Description |
|------|-------------|
| `luma.createEvent` | Creates event with title, description, date, location, timezone. Returns event ID + registration URL. |
| `luma.getEvent` | Fetches event details by ID. |

**Credentials:** `apiKey`

## Content Generation Flow

### asset_planning stage

Reads `campaign_strategy` touchpoint manifest and `icp_research` data from stageContext. Generates for each touchpoint:

- **Emails:** Subject line, body copy, CTA (3 variants x 2 audiences)
- **One-pager briefs:** Zest prompt text, key talking points, target persona
- **Landing page copy:** Hero, value props, CTA, section-by-section content mapped to Sanity section types
- **Blog/insight posts:** Title, excerpt, full body (Portable Text compatible)
- **Webinar details:** Topic, description, date/time (timezone-aware), speaker suggestions
- **Social posts:** LinkedIn posts, ad copy variants
- **In-person meeting:** Suggested venue, agenda, leave-behind one-pager reference

Output: structured JSON `AssetPlan` stored in stageContext. All content follows BOD voice rules.

### asset_deployment stage

Reads approved `AssetPlan`. Executes in order:
1. Create Luma events -> get registration URLs
2. Create Sanity event pages (embed Luma IDs)
3. Create Sanity landing pages, blog posts, insight articles (as drafts)
4. Submit Zest requests for one-pagers -> poll -> get PDF URLs
5. Publish all Sanity drafts
6. Store all URLs and asset references in stageContext

### sequence_copy stage (updated)

Reads asset URLs from `asset_deployment` stageContext. Each email touch includes contextual links: one-pager PDF URLs, landing page URLs, webinar registration links, blog post URLs.

## Error Handling

- **Sanity:** Documents created as drafts first (not visible until published). Partial failure leaves harmless unpublished drafts.
- **Zest:** Asynchronous requests. If slow/failed, stage skips that one-pager and reports it.
- **Luma:** If event creation fails, Sanity event page is created without Luma ID. User notified to set up manually.
- **Re-runnable:** Approved asset plan persists in stageContext. Re-running `asset_deployment` doesn't require re-doing `asset_planning`.
- **Summary:** Stage reports what was created, what failed, and what needs manual attention.

## Credentials & Configuration

| Integration | Credential Keys | Setup |
|-------------|----------------|-------|
| `sanity` | `projectId`, `dataset`, `apiToken` | Sanity API token with write access from sanity.io/manage |
| `zest` | `baseUrl`, `apiKey` | Zest base URL + API key |
| `luma` | `apiKey` | Luma API key |

All stored via existing `CredentialStore` with per-user encryption.

## Files Affected (Helm)

| File | Action |
|------|--------|
| `src/server/integrations/sanity/adapter.ts` | NEW |
| `src/server/integrations/sanity/adapter.test.ts` | NEW |
| `src/server/integrations/zest/adapter.ts` | NEW |
| `src/server/integrations/zest/adapter.test.ts` | NEW |
| `src/server/integrations/luma/adapter.ts` | NEW |
| `src/server/integrations/luma/adapter.test.ts` | NEW |
| `src/server/integrations/registry-setup.ts` | EDIT - register 3 new adapters |
| `prisma/seed.ts` | EDIT - update workflow stages |
| `prisma/skill-prompts.ts` | EDIT - new prompts for asset_planning, asset_deployment; update campaign_strategy |
| `src/types/workflow.ts` | EDIT - add touchpoint manifest types |

## Files Affected (Zest)

| File | Action |
|------|--------|
| `agency/src/middleware.ts` or `agency/src/app/(main)/api/middleware.ts` | NEW - API key auth middleware |

## No Changes Needed

- **CorpSanity** - uses Sanity Mutations API directly, no code changes needed
