# Skills Marketplace Design

## Goal

Replace the hardcoded ABM BDR workflow definition with a database-driven skills system. Skills are reusable workflow stage templates that admins can create, browse, and compose into custom workflows via a list-based builder.

## Architecture

Skills are stored as database records containing tool references, prompt templates, and default approval configs. A WorkflowTemplate references an ordered list of skills via a WorkflowSkill join table. The workflow engine resolves templates into the existing StageDefinition interface at runtime — the Claude runtime and ToolProvider remain unchanged.

## Data Model

### Skill

| Field | Type | Description |
|-------|------|-------------|
| id | cuid | Primary key |
| name | String | Skill name (e.g. "ICP Research") |
| description | String | What this skill does |
| category | SkillCategory enum | RESEARCH, OUTREACH, CONTENT, CRM, ANALYTICS, MONITORING, OTHER |
| tools | Json | Array of tool references (e.g. `["apollo.searchPeople"]`) |
| promptTemplate | Text | System prompt template for Claude runtime |
| approvalDefault | Json? | Default approval gate config (`{ type, approverRoles }`) |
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
| approvalOverride | Json? | Override skill's default approval config |
| transitionOnReject | Int? | Position to return to on rejection (default: same position) |

Compound unique on `[workflowTemplateId, position]`.

### WorkflowTemplate changes

- Remove `definitionJson` field
- Add relation to WorkflowSkill[]
- Keep `name`, `description`, `version`, `createdById`

## API Routes

### Skills CRUD

- `GET /api/skills` — list all skills, filterable by category. Authenticated users.
- `POST /api/skills` — create skill. Admin-only.
- `GET /api/skills/[id]` — get skill details. Authenticated users.
- `PUT /api/skills/[id]` — update skill. Admin-only.
- `DELETE /api/skills/[id]` — delete skill (fails if referenced by a workflow). Admin-only.

### Workflow Composition

- `GET /api/workflows` — list workflow templates. Authenticated users.
- `POST /api/workflows` — create workflow from ordered skill IDs. Admin-only.
- `GET /api/workflows/[id]` — get workflow with skills in order. Authenticated users.
- `PUT /api/workflows/[id]` — update workflow (reorder, add/remove skills, change overrides). Admin-only.

Auth uses existing `requireAuth()` and `requireRole("ADMIN")` from `src/lib/auth.ts`.

## UI Components

### Skills Catalog Page (`/dashboard/skills`)

- Grid of skill cards: name, description, category badge, tool count
- Filter by category dropdown
- Admin users see "Create Skill" button

### Skill Create/Edit Form (admin-only)

- Name, description, category dropdown
- Tools multi-select from available adapter tools
- Prompt template textarea
- Default approval gate config (type + roles)
- Optional estimated duration

### Workflow Builder Page (`/dashboard/workflows/new`, `/dashboard/workflows/[id]/edit`)

- Left panel: searchable/filterable skill catalog
- Right panel: ordered pipeline of selected skills
- Click to add skill to pipeline
- Up/down buttons to reorder
- Per-skill: expandable to override approval config
- Save creates/updates WorkflowTemplate

### Workflow List Page (`/dashboard/workflows`)

- Table of workflow templates: name, skill count, version, created by
- Click to view/edit

## Workflow Engine Migration

The workflow engine resolves a WorkflowTemplate by loading its WorkflowSkills (ordered by position) with included Skill relations. Each resolved stage maps to the existing `StageDefinition` interface:

- `name` from Skill
- `tools` from Skill
- `approvalGate` from WorkflowSkill.approvalOverride or Skill.approvalDefault
- `transitions` computed from position order (next position = onComplete, transitionOnReject or same position = onReject)

### ABM BDR Migration

- Seed script creates 8 Skill records (one per existing stage)
- Seed script creates a WorkflowTemplate with 8 WorkflowSkill records
- Delete hardcoded `src/server/workflows/abm-bdr/definition.ts`
- Remove `definitionJson` from schema

The `StageDefinition` interface, `ClaudeRuntime`, and `ToolProvider` remain unchanged.

## Out of Scope

- Skill versioning (edit in place, no history)
- Cross-org or public skill sharing
- Drag-and-drop reordering (up/down buttons for MVP)
- Conditional branching (linear pipeline only)
- Skill duplication/forking
- DRIVE_SYNC / LEARNED knowledge types (separate Tier 2 item)
