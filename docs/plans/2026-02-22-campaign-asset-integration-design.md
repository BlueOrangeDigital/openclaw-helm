# Campaign Asset Integration Design: Sanity + Zest + Luma

**Date:** 2026-02-22
**Status:** In Review
**Review Iteration:** 2

## Use Cases

**UC-1: Campaign manager wants automated multi-channel asset deployment**
WHO: Campaign manager running ABM campaigns
WANTS: Campaign assets (landing pages, blog posts, one-pagers, events) created directly in Sanity CMS, Zest, and Luma from a single campaign workflow
SO THAT: They eliminate 4-6 hours of manual content creation and publishing per campaign across multiple systems.

**UC-2: Sales rep wants location-aware campaign materials for in-person meetings**
WHO: Sales rep preparing for a prospect meeting
WANTS: One-pagers, event invitations, and meeting agendas personalized with location data (city, venue, timezone)
SO THAT: Outreach feels relevant and local rather than generic, increasing engagement rates.

**UC-3: Marketing ops wants coordinated email sequences with live asset links**
WHO: Marketing operations managing email sequences
WANTS: Email sequences that automatically include links to published landing pages, downloadable PDFs, and webinar registration URLs
SO THAT: Sequences go live with working links on day one instead of requiring manual URL insertion after assets are separately created.

## Success Metrics

- **Time to campaign launch:** Reduce from ~8 hours (manual asset creation across systems) to <1 hour (automated with human approval gates)
- **Asset deployment success rate:** >90% of planned assets created without manual intervention
- **Link accuracy:** 100% of email sequences contain valid, non-expired asset URLs
- **Error recovery:** Failed assets reported with actionable next steps; no silent failures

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

### Stage Approval Gates & Relationships

- **`asset_planning` (COLLABORATIVE):** User reviews and edits all generated copy/content before any external system writes occur. This is the primary content approval gate.
- **`asset_deployment` (BINARY):** User confirms the deployment should proceed. The content itself was already approved at `asset_planning`. This gate is a "go/no-go" confirmation, not a content review. No additional per-document approval is needed — `sanity.publish` executes automatically after the BINARY gate passes.
- **`rejectMap` update in `seed.ts`:** `asset_deployment` rejects back to `asset_planning` (replacing the old `landing_page_deploy -> asset_creation` mapping).

## Touchpoint Manifest (campaign_strategy output)

```typescript
interface TouchpointManifest {
  schemaVersion: "1.0";
  campaignName: string;
  targetAudience: string;
  narrative: string;
  touchpoints: Touchpoint[];
}

interface Touchpoint {
  type: "email" | "one-pager" | "landing-page" | "blog-post" | "webinar" | "in-person" | "social-post" | "linkedin-ad";
  audience: string;
  timing: TimingDescriptor;
  objective: string;
  location?: LocationContext;
}

/** Relative timing within the campaign. Examples: "week-1", "day-3", "pre-event-2d" */
type TimingDescriptor = string;

interface LocationContext {
  city: string;
  region: string;
  suggestedVenue?: string;
  timezone: string; // IANA timezone (e.g., "America/New_York")
}
```

## AssetPlan (asset_planning output)

The `AssetPlan` is the structured inter-stage contract between `asset_planning` and `asset_deployment`. It is stored as a JSON string in the stage's `output` field within stageContext.

**Structured data passing:** Because `stageContext` stores stage outputs as strings (via `result.output`), the `asset_planning` stage prompt instructs Claude to emit the entire `AssetPlan` as a fenced JSON code block (` ```json ... ``` `). The `asset_deployment` stage prompt instructs Claude to extract and parse this JSON block from the prior stage output. This follows the same pattern used by `campaign_strategy` for the `TouchpointManifest`.

```typescript
interface AssetPlan {
  schemaVersion: "1.0";
  campaignName: string;
  assets: PlannedAsset[];
}

type PlannedAsset =
  | EmailAsset
  | OnePagerAsset
  | LandingPageAsset
  | BlogPostAsset
  | WebinarAsset
  | SocialPostAsset
  | InPersonAsset;

interface EmailAsset {
  type: "email";
  touchpointRef: string; // matches Touchpoint.objective for traceability
  variants: {
    audience: string;
    subjectLine: string;
    body: string;
    cta: string;
  }[];
}

interface OnePagerAsset {
  type: "one-pager";
  touchpointRef: string;
  zestPrompt: string;
  talkingPoints: string[];
  targetPersona: string;
}

interface LandingPageAsset {
  type: "landing-page";
  touchpointRef: string;
  slug: string;
  sections: LandingPageSection[];
}

interface LandingPageSection {
  sectionType: "heroSection" | "contentBlock" | "ctaSection" | "formSection" | "cardGrid" | "statsBar";
  content: Record<string, unknown>; // section-type-specific fields
}

interface BlogPostAsset {
  type: "blog-post";
  touchpointRef: string;
  title: string;
  excerpt: string;
  body: string; // Portable Text compatible markdown
  categories: string[];
}

interface WebinarAsset {
  type: "webinar";
  touchpointRef: string;
  title: string;
  description: string;
  dateTime: string; // ISO 8601
  timezone: string; // IANA timezone
  speakerSuggestions: string[];
  location?: LocationContext;
}

interface SocialPostAsset {
  type: "social-post";
  touchpointRef: string;
  platform: "linkedin" | "linkedin-ad";
  variants: {
    copy: string;
    cta?: string;
  }[];
}

interface InPersonAsset {
  type: "in-person";
  touchpointRef: string;
  suggestedVenue: string;
  agenda: string[];
  leaveBehinds: string[]; // references to one-pager touchpointRefs
  location: LocationContext;
}
```

### Landing Page Section Type Mapping

| Touchpoint Content | Sanity Section Sequence |
|---|---|
| Landing page (general) | heroSection -> contentBlock -> ctaSection -> formSection |
| Landing page (data-heavy) | heroSection -> statsBar -> contentBlock -> cardGrid -> ctaSection |
| Event page | heroSection -> contentBlock (event details + Luma embed) -> ctaSection |
| Blog/insight post | Uses `blogPost` / `insightArticle` document types directly (not section-based) |

## New Adapters

### SanityAdapter

**File:** `src/server/integrations/sanity/adapter.ts`

Calls the Sanity HTTP Mutations API (version `2024-01-01`) directly using a service account token. Token should have **Editor** role scoped to the target dataset only (minimum privilege).

**Health check:** `GET https://{projectId}.api.sanity.io/v2024-01-01/projects/{projectId}` with Bearer token. 200 = healthy.

| Tool | Description |
|------|-------------|
| `sanity.createPage` | Creates a generic `page` document with sections (for landing pages). Returns doc ID + slug. |
| `sanity.createBlogPost` | Creates a `blogPost` document with title, body, excerpt, categories. |
| `sanity.createInsightArticle` | Creates an `insightArticle` document. |
| `sanity.createEvent` | Creates an `event` document with Luma event ID, date, location, description. |
| `sanity.publish` | Publishes a draft document by ID (expects `drafts.{docId}` format). Verifies the document was created in the current campaign session by checking a `_helmCampaignId` field before publishing. |
| `sanity.getDocument` | Fetches a document by ID for verification/linking. |

**Credentials:** `projectId`, `dataset`, `apiToken` (Editor role, scoped to target dataset)

**Content mapping:** Maps Helm's structured content to CorpSanity's existing section types (heroSection, contentBlock, ctaSection, formSection, cardGrid, statsBar, etc.). Documents are created as drafts, published only after approval.

**Content validation:** Before submitting content to Sanity, the adapter strips HTML tags from all text fields and validates field lengths against Sanity's limits. This prevents AI-generated content from containing executable markup. For `blogPost` and `insightArticle` documents, the body field is validated as well-formed markdown before conversion — malformed content is rejected with an error rather than silently corrupted.

**`_helmCampaignId` tagging:** All documents created by the adapter include a `_helmCampaignId` field set to the agent instance's workflow campaign ID at creation time (injected into the document object before the Sanity mutation API call). The `publish` tool verifies this field matches the current campaign before publishing.

### ZestAdapter

**File:** `src/server/integrations/zest/adapter.ts`

Calls Zest's existing REST API.

**Health check:** `GET {baseUrl}/api/health` with `x-api-key` header. 200 = healthy.

| Tool | Description |
|------|-------------|
| `zest.createRequest` | POST /api/requests with prompt + asset IDs. Validates prompt text (strips HTML, enforces max length 5000 chars) before submission. Returns request ID. |
| `zest.getRequestStatus` | GET /api/requests/{id}. Returns status + document availability. |
| `zest.approveAndGetPdf` | POST /api/approve. Renders PDF and returns signed download URL. |

**Credentials:** `baseUrl`, `apiKey`

**Zest polling strategy:** The `zest.approveAndGetPdf` tool internally polls `getRequestStatus` every 10 seconds, up to a maximum of 5 minutes (30 attempts). If the request is still processing after 5 minutes, the tool returns a timeout error. The `asset_deployment` stage treats this as a skippable failure — it reports the one-pager as "pending manual generation" and continues with remaining assets. This keeps polling synchronous from the executor's perspective (a single long tool call) with no changes needed to AgentExecutor's single-pass model.

**Zest-side change required:** Add API key authentication middleware (`x-api-key` header check) to Zest's API routes for service-to-service auth. Requirements:
- API key: minimum 32-character random string, generated via `crypto.randomBytes(32).toString('hex')`
- Stored in Zest as an environment variable (`HELM_API_KEY`), in Helm via CredentialStore
- Key rotation: generate a new key, update both systems, old key honored for 24 hours (grace period)
- Middleware applied to all `/api/requests` and `/api/approve` routes
- Initial setup: admin generates key in Zest admin panel (displayed once), copies into Helm's credential store UI. If lost, regenerate in Zest and re-enter in Helm.

**Zest rate limits:** Zest is an internal application we control. No external rate limits apply. The 25-asset-per-campaign cap (see asset_deployment) limits fan-out. If Zest becomes overloaded, it returns standard HTTP 503 which triggers the adapter's exponential backoff.

**Signed URL handling:** PDF download URLs returned by Zest are signed with a 7-day expiry. These URLs are stored in stageContext and passed to `sequence_copy` for embedding in email sequences. The 7-day window is sufficient for campaign setup. URLs are not proxied through Helm — they point directly to Zest's storage. Signed URLs should not be logged at DEBUG level; only the request ID is logged.

### LumaAdapter

**File:** `src/server/integrations/luma/adapter.ts`

Calls the Luma API for event management.

**Health check:** `GET https://api.lu.ma/public/v1/user/me` with Bearer token. 200 = healthy.

| Tool | Description |
|------|-------------|
| `luma.createEvent` | Creates event with title, description, date, location, timezone. Validates timezone against IANA tz database. Returns event ID + registration URL. |
| `luma.getEvent` | Fetches event details by ID. |

**Credentials:** `apiKey`

**Content validation:** Event descriptions are validated as plain text (HTML tags stripped). Timezone strings are validated against a known IANA timezone list before submission.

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

Output: structured JSON `AssetPlan` emitted as a fenced JSON code block in the stage output, stored in stageContext. All content follows BOD voice rules (defined in the persona's personalityConfig and knowledge documents).

### asset_deployment stage

Reads approved `AssetPlan` by extracting the JSON code block from the `asset_planning` stage output in stageContext. Executes in order:
1. Create Luma events -> get registration URLs
2. Create Sanity event pages (embed Luma IDs)
3. Create Sanity landing pages, blog posts, insight articles (as drafts)
4. Submit Zest requests for one-pagers -> poll internally (up to 5 min each) -> get PDF URLs
5. Publish all Sanity drafts (ownership verified via `_helmCampaignId`)
6. Store all URLs and asset references in stageContext

**Asset count limit:** Maximum 25 assets per campaign run. The stage prompt instructs Claude to stop and report if the AssetPlan contains more than 25 assets, preventing API quota exhaustion.

### sequence_copy stage (updated)

Reads asset URLs from `asset_deployment` stageContext. Each email touch includes contextual links: one-pager PDF URLs, landing page URLs, webinar registration links, blog post URLs.

## Error Handling

- **Sanity:** Documents created as drafts first (not visible until published). Partial failure leaves harmless unpublished drafts. All documents include `_helmCampaignId` for traceability and cleanup.
- **Zest:** Asynchronous requests with internal polling (10s intervals, 5 min timeout). If slow/failed, stage skips that one-pager and reports it as needing manual generation.
- **Luma:** If event creation fails, Sanity event page is created without Luma ID. User notified to set up manually.
- **Re-runnable:** Approved asset plan persists in stageContext. Re-running `asset_deployment` doesn't require re-doing `asset_planning`.
- **Summary:** Stage reports what was created, what failed, and what needs manual attention.
- **Rate limiting:** All adapters implement exponential backoff on HTTP 429 responses (initial delay 1s, max 3 retries).

## Credentials & Configuration

| Integration | Credential Keys | Setup | Minimum Privilege |
|-------------|----------------|-------|-------------------|
| `sanity` | `projectId`, `dataset`, `apiToken` | Sanity API token from sanity.io/manage | Editor role, scoped to target dataset |
| `zest` | `baseUrl`, `apiKey` | Zest base URL + API key (min 32-char random) | API key with request/approve access only |
| `luma` | `apiKey` | Luma API key | Event creation scope |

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
| `src/server/integrations/registry-setup.test.ts` | EDIT - update registration tests |
| `prisma/seed.ts` | EDIT - update workflow stages, update rejectMap |
| `prisma/skill-prompts.ts` | EDIT - new prompts for asset_planning, asset_deployment; update campaign_strategy |
| `src/types/workflow.ts` | EDIT - add TouchpointManifest, AssetPlan, and related types |

## Files Affected (Zest)

| File | Action |
|------|--------|
| `agency/src/middleware.ts` or `agency/src/app/(main)/api/middleware.ts` | NEW - API key auth middleware |

**Dependency:** The Zest API key middleware must be deployed before `asset_deployment` can call Zest. Track as a separate task/ticket in the Zest project.

## No Changes Needed

- **CorpSanity** - uses Sanity Mutations API directly, no code changes needed
