# User Persona & Campaign Management Design

**Date:** 2026-02-22
**Status:** Approved
**Author:** Josh + Claude

## Problem Statement

The Helm platform lacks two foundational capabilities:

1. **User Identity:** Agents don't know who the human user is beyond basic auth (name/email). They can't write on behalf of the user because they have no context about role, company, communication style, or voice.

2. **Campaign Management UX:** When a user opens the app or a chat, there's no overview of active campaigns, no routing to help them manage multiple workflows, and no proactive surfacing of pending actions.

## Design Decisions

- **Approach A selected:** Separate `UserProfile` model (not extending `User` directly) for clean separation of auth vs. profile concerns.
- **Hybrid onboarding:** Form for structured fields + conversational chat for writing style capture.
- **Global profile:** One profile per person, used across all agents/personas. No per-agent overrides.
- **Both surfaces:** Dashboard home for campaign overview + chat agent awareness for conversational routing.

## Data Model

### New: `UserProfile` (1:1 with User)

```prisma
model UserProfile {
  id                  String   @id @default(cuid())
  userId              String   @unique @map("user_id")

  // Business identity
  title               String?          // "CEO", "VP Marketing"
  company             String?          // "Blue Orange Digital"
  companyDescription  String?  @db.Text @map("company_description")
  industry            String?          // "AI & Data Consulting"

  // Communication style
  tone                String?          // "Professional but approachable"
  formalityLevel      String?  @map("formality_level") // "casual", "formal", "semi-formal"
  preferredSignOff    String?  @map("preferred_sign_off") // "Best, Josh"
  writingStyleSummary String?  @db.Text @map("writing_style_summary") // AI-generated from samples
  sampleWriting       Json     @default("[]") @map("sample_writing") // Array of example messages/emails

  // Onboarding state
  onboardingCompleted Boolean  @default(false) @map("onboarding_completed")

  createdAt           DateTime @default(now()) @map("created_at")
  updatedAt           DateTime @updatedAt @map("updated_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("user_profiles")
}
```

The `User` model gets a `profile UserProfile?` back-reference.

## Onboarding Wizard

**Route:** `/onboarding` — middleware redirects here when `user.profile` is null or `onboardingCompleted === false`.

### Step 1: Your Identity (form)
- Title (text input)
- Company (text input)
- Company Description (textarea)
- Industry (text input)

### Step 2: Communication Style (form)
- Tone selector (dropdown: professional, casual, friendly, authoritative)
- Formality level (radio: casual / semi-formal / formal)
- Preferred sign-off (text input)

### Step 3: Writing Style (chat)
- Embedded mini-chat with a lightweight agent
- Agent asks: "Share 2-3 examples of emails or messages you've sent — I'll learn your voice."
- User pastes samples
- Agent extracts `writingStyleSummary` and confirms back
- User approves or adjusts

**Skip option:** Each step has "Skip for now." Onboarding marked complete even if partial. Editable later at `/dashboard/settings/profile`.

**Post-onboarding:** Redirect to `/dashboard`.

## Campaign Management

### Dashboard Home (`/dashboard`)

- **Active Campaigns section:** Cards per agent instance showing:
  - Agent/persona name
  - Current workflow stage (e.g., "Stage 3 of 8: Asset Creation")
  - State badge (Running, Blocked, Paused)
  - Pending actions count
  - Last activity timestamp
  - Quick actions: Pause, Resume, Open Chat
- **Pending Actions section:** Aggregated approvals and alerts across all agents
- **"Start New Campaign" button:** Prominent CTA routing to agent creation

### Chat Agent Awareness

When a conversation starts, the agent receives:
1. The user's profile (identity, style, voice)
2. A summary of the user's other active campaigns (name, stage, state)

The agent greets the user and asks if they'd like to:
1. Continue working on this campaign's current stage
2. Check on other campaigns
3. Start something new

## System Prompt Integration

### Injection Order in `buildChatSystemPrompt`

1. **User identity** (new) — who the agent writes on behalf of
2. **Persona identity** (existing) — agent's own name/personality
3. **Campaign awareness** (new) — summary of user's active campaigns
4. **Workflow stage context** (existing) — current stage, tools, prior outputs
5. **Instructions** (existing, modified) — updated greeting logic

### User Identity Prompt Block

```
You are writing on behalf of {userName}, {title} at {company}.
{companyDescription}
Communication style: {tone}, {formalityLevel}.
Sign-off: {preferredSignOff}.
Writing style: {writingStyleSummary}
```

### Campaign Awareness Prompt Block

```
The user has the following active campaigns:
- {agentName}: {workflowName} — Stage {n} of {total}: {stageName} ({state})
...

When starting a conversation, greet the user and ask if they'd like to:
(1) continue working on this campaign's current stage,
(2) check on their other campaigns, or
(3) start something new.
```

### Stage Prompt Integration

`buildStageSystemPrompt` also gets the user profile injected so autonomous stage execution (strategy docs, email copy, outreach sequences) writes as the user.

## Settings Page

**Route:** `/dashboard/settings/profile`

Mirrors onboarding fields as an edit form. Includes a "Re-capture writing style" button that reopens the mini-chat. Changes save immediately and take effect on next chat message.

## Scope

### In Scope
- `UserProfile` Prisma model + migration
- Onboarding wizard (3-step: form, form, chat)
- Middleware redirect for incomplete onboarding
- Dashboard campaign overview component
- Chat prompt builder updates (user identity + campaign awareness)
- Stage prompt builder updates (user identity)
- Profile settings page
- API routes for profile CRUD and writing style extraction

### Out of Scope
- Per-agent profile overrides
- Email/push notifications for campaign updates (Slack only)
- Profile sharing across team members
- Writing style re-analysis on profile edit (manual re-capture only)
