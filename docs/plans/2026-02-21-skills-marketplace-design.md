# Skills Marketplace Design

## User Story

**WHO:** Helm admins
**WANTS:** To create reusable workflow stage templates (skills) and compose them into custom workflows via a list-based builder
**SO THAT:** New campaign workflows can be assembled without code changes, and existing workflows (ABM BDR) become editable and extensible

## Success Metrics

- All existing ABM BDR workflow tests pass after migration to skills-based resolution
- Admins can create a skill, compose a workflow from skills, and launch an agent on it
- Zero regression in the 480 existing tests

## Architecture

Skills are stored as database records containing tool references, prompt templates, monitoring config, and default approval configs. A WorkflowTemplate references an ordered list of skills via a WorkflowSkill join table.

A new **`WorkflowDefinitionResolver`** service sits between the database and the WorkflowEngine. It accepts a WorkflowTemplate (with WorkflowSkill and Skill relations eager-loaded) and returns `StageDefinition[]`. The WorkflowEngine continues to consume `StageDefinition[]` unchanged. ClaudeRuntime and ToolProvider are also unchanged.

```
WorkflowTemplate → WorkflowDefinitionResolver → StageDefinition[] → WorkflowEngine
```

### Snapshot-on-launch immutability

When an AgentInstance is created, the resolver runs and the resolved `StageDefinition[]` is written to the existing `stageDefinitions` Json column on WorkflowTemplate (or a new `resolvedStages` column on AgentInstance — TBD during implementation). This means editing a Skill after launch does not affect running agents. The `stageDefinitions` column is **retained** on WorkflowTemplate as a denormalized cache, not removed.

## Data Model

### Skill

| Field | Type | Description |
|-------|------|-------------|
| id | cuid | Primary key |
| name | String | Unique skill name (e.g. "ICP Research") |
| description | String | What this skill does |
| category | SkillCategory enum | RESEARCH, OUTREACH, CONTENT, CRM, ANALYTICS, MONITORING, OTHER |
| tools | Json | Array of tool references validated against registered adapters |
| promptTemplate | String @db.Text | System prompt for Claude runtime (max 10,000 chars) |
| monitoringConfig | Json? | Optional monitoring hook config (string or `{ intervalMinutes, checkType }`) |
| approvalDefault | Json? | Typed as `ApprovalConfig`: `{ type: "BINARY" | "SELECTION" | "COLLABORATIVE", approverRoles: string[] }` |
| estimatedDurationMinutes | Int? | Optional planning hint |
| createdById | String | FK to User |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### WorkflowSkill (join table)

| Field | Type | Description |
|-------|------|-------------|
| id | cuid | Primary key |
| workflowTemplateId | String | FK to WorkflowTemplate |
| skillId | String | FK to Skill |
| position | Int | Order in the workflow pipeline |
| approvalOverride | Json? | Typed as `ApprovalConfig?` — overrides skill's default |
| rejectToSkillId | String? | FK to Skill within this workflow — stage to return to on rejection. Null = same stage. |

Compound unique on `[workflowTemplateId, position]`.

**Note:** `rejectToSkillId` references a Skill by ID (not position), so reordering does not break rejection routing. The resolver translates this to a stage name string for `StageDefinition.transitions.onReject`.

### ApprovalConfig (TypeScript interface + Zod schema)

```typescript
interface ApprovalConfig {
  type: "BINARY" | "SELECTION" | "COLLABORATIVE";
  approverRoles: ("ADMIN" | "OWNER")[];
}
```

Both `approvalDefault` and `approvalOverride` conform to this shape. Validated via Zod on write. Null means no approval gate.

### WorkflowTemplate changes

- **Retain** `stageDefinitions` — used as snapshot cache for running agents
- **Remove** `toolDependencies` — now derivable by aggregating Skill.tools across linked WorkflowSkills
- Add relation to `WorkflowSkill[]`
- Keep `name`, `description`, `version`, `createdById`

## Validation & Security

### Tool reference allowlist

The `tools` array on Skill is validated on `POST` and `PUT` against the set of tools registered in `MCPRegistry`. Each entry must match `"adapterName.methodName"` where both the adapter and method exist. Invalid references are rejected with 400.

At execution time, `ToolProvider.getToolsForStage()` already silently skips unrecognized tools — this is defense-in-depth.

### Prompt template constraints

- Max length: 10,000 characters (enforced via Zod schema)
- Stored as-is — no template interpolation in MVP
- `promptTemplate` is **omitted** from `GET /api/skills` list responses for non-admin users (returned only in detail view for admins and in the resolver)

### Zod validation schemas

Added to `src/lib/validation.ts`:

- `ApprovalConfigSchema` — validates `{ type, approverRoles }`
- `CreateSkillSchema` — name (1-100 chars), description (1-500 chars), category (enum), tools (array of valid tool refs), promptTemplate (1-10000 chars), monitoringConfig (optional), approvalDefault (optional ApprovalConfig), estimatedDurationMinutes (optional positive int)
- `UpdateSkillSchema` — partial of CreateSkillSchema
- `CreateWorkflowSchema` — name, description, skills (array of `{ skillId, approvalOverride?, rejectToSkillId? }`)
- `UpdateWorkflowSchema` — same shape, replaces entire skill list

### Audit logging

All skill and workflow mutations are logged via the existing `AuditLog` model:
- Actions: `SKILL_CREATED`, `SKILL_UPDATED`, `SKILL_DELETED`, `WORKFLOW_CREATED`, `WORKFLOW_UPDATED`
- Captures `userId`, `resourceId`, `timestamp`, and changed fields (tools, promptTemplate) in the `details` Json column

### Size limits

- Max 20 tools per skill
- Max 30 skills per workflow
- Max 100 skills total (can be raised later)

## API Routes

### Skills CRUD

- `GET /api/skills?category=X` — list skills. Returns: `{ data: Skill[], total: number }`. Non-admins receive skills without `promptTemplate`. Authenticated users.
- `POST /api/skills` — create skill. Returns `201` with created skill. Admin-only.
- `GET /api/skills/[id]` — skill details (full object for admins, redacted for others). Authenticated.
- `PUT /api/skills/[id]` — update skill. Rejects if skill has active agent instances using it. Admin-only.
- `DELETE /api/skills/[id]` — returns `409 Conflict` if referenced by any workflow. Soft-delete (archived) to preserve audit trail. Admin-only.

### Workflow Composition

- `GET /api/workflows` — list workflow templates. Returns `{ data: WorkflowTemplate[], total: number }`. Authenticated.
- `POST /api/workflows` — create workflow from ordered skill list. Admin-only. Returns `201`.
- `GET /api/workflows/[id]` — workflow with skills in order. Authenticated.
- `PUT /api/workflows/[id]` — replace skill list. Rejects if any agent instance is actively running this workflow. Admin-only.

Auth uses existing `requireAuth()` and `requireRole("ADMIN")` from `src/lib/auth.ts`. Admin routes return `403` to non-admins.

## WorkflowDefinitionResolver

New service at `src/server/services/workflow-definition-resolver.ts`:

```typescript
class WorkflowDefinitionResolver {
  constructor(private readonly prisma: PrismaClient) {}

  async resolve(workflowTemplateId: string): Promise<StageDefinition[]> {
    // Load WorkflowSkills ordered by position with Skill relations
    // Map each to StageDefinition:
    //   name: skill.name
    //   description: skill.description
    //   tools: skill.tools
    //   approvalGate: workflowSkill.approvalOverride ?? skill.approvalDefault
    //   monitoringHook: skill.monitoringConfig
    //   transitions: { onComplete: nextSkill?.name ?? null, onReject: rejectSkill?.name ?? skill.name }
  }
}
```

This is the only new service. WorkflowEngine remains unchanged — it receives `StageDefinition[]` as before.

## UI Components

### Skills Catalog Page (`/dashboard/skills`)

- Grid of skill cards: name, description, category badge, tool count
- Filter by category dropdown
- Admin users see "Create Skill" button
- Empty state: "No skills yet. Create your first skill to get started."

### Skill Create/Edit Form (admin-only)

- Name, description, category dropdown
- Tools multi-select from available adapter tools (fetched from registry)
- Prompt template textarea (with character count)
- Monitoring config (optional)
- Default approval gate config (type dropdown + role checkboxes)
- Optional estimated duration

### Workflow Builder Page (`/dashboard/workflows/new`, `/dashboard/workflows/[id]/edit`)

- Left panel: searchable/filterable skill catalog
- Right panel: ordered pipeline of selected skills
- Click to add skill to pipeline
- Up/down buttons to reorder
- Per-skill: expandable to override approval config and set reject target
- Save creates/updates WorkflowTemplate
- Empty state in left panel when no skills match search
- Validation: prevents saving empty pipeline

### Workflow List Page (`/dashboard/workflows`)

- Table of workflow templates: name, skill count, version, created by
- Click to view/edit

## Workflow Engine Migration

### ABM BDR Migration

The seed script (`prisma/seed.ts`):
1. Creates or finds a system admin user (first ADMIN user, or creates one)
2. Creates 8 Skill records (one per existing ABM BDR stage, including `monitoringConfig` for the monitoring stage)
3. Creates a WorkflowTemplate with 8 WorkflowSkill records pointing to those skills in order
4. Sets `rejectToSkillId` for stages with non-linear reject transitions (e.g. landing_page_deploy rejects to asset_creation)
5. Resolves and snapshots `stageDefinitions` on the WorkflowTemplate

After migration is verified:
- Delete `src/server/workflows/abm-bdr/definition.ts` and its test
- Add integration test that verifies seeded workflow resolves to equivalent `StageDefinition[]`

### Rollback strategy

Keep `definition.ts` in the codebase until the seed migration is verified in staging. The `stageDefinitions` column is retained (not removed), so the engine can always fall back to the denormalized snapshot.

## Out of Scope

- Skill versioning (edit in place, no history)
- Cross-org or public skill sharing
- Drag-and-drop reordering (up/down buttons for MVP)
- Conditional branching (linear pipeline only)
- Skill duplication/forking
- Prompt template interpolation/variables
- DRIVE_SYNC / LEARNED knowledge types (separate Tier 2 item)
