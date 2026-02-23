import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { UpdateAgentStateSchema, UpdateAgentThresholdsSchema } from "@/lib/validation";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import { NotificationService } from "@/server/services/notification-service";
import { SlackAdapter } from "@/server/integrations/slack/adapter";
import { CredentialStore } from "@/server/integrations/credential-store";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const agent = await prisma.agentInstance.findUnique({
      where: { id },
      include: {
        persona: true,
        workflowTemplate: true,
        approvalRequests: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    // Ownership check: non-admin can only access their own agents
    if (
      session.user.role !== "ADMIN" &&
      agent.persona.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(agent);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;
    const body = await request.json();

    // Check if this is a config update (thresholds or polling interval)
    const thresholdFields = ["costBudget", "costWarningThreshold", "costPauseThreshold", "pollingIntervalMin"];
    const isThresholdUpdate = thresholdFields.some((f) => f in body);

    if (isThresholdUpdate) {
      const parsed = UpdateAgentThresholdsSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Validation error", details: parsed.error.flatten() },
          { status: 400 },
        );
      }

      // Verify the agent exists and user has access
      const agent = await prisma.agentInstance.findUnique({
        where: { id },
        include: { persona: true },
      });

      if (!agent) {
        return NextResponse.json({ error: "Agent not found" }, { status: 404 });
      }

      if (
        session.user.role !== "ADMIN" &&
        agent.persona.ownerUserId !== session.user.id
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      // Build update data from provided fields
      const updateData: Record<string, unknown> = {};
      if (parsed.data.costBudget !== undefined) {
        updateData.costBudget = parsed.data.costBudget;
        // Reset warning notification when budget changes
        updateData.costWarningNotifiedAt = null;
      }
      if (parsed.data.costWarningThreshold !== undefined) {
        updateData.costWarningThreshold = parsed.data.costWarningThreshold;
      }
      if (parsed.data.costPauseThreshold !== undefined) {
        updateData.costPauseThreshold = parsed.data.costPauseThreshold;
      }
      if (parsed.data.pollingIntervalMin !== undefined) {
        updateData.pollingIntervalMin = parsed.data.pollingIntervalMin;
      }

      const updated = await prisma.agentInstance.update({
        where: { id },
        data: updateData,
      });

      return NextResponse.json(updated);
    }

    // Otherwise, handle as a state transition
    const parsed = UpdateAgentStateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const lifecycleService = new AgentLifecycleService(prisma);
    const updated = await lifecycleService.transition(
      id,
      parsed.data.state,
      session.user.id,
    );

    // Initialize Slack thread when agent transitions to RUNNING
    if (parsed.data.state === "RUNNING" && !updated.slackThreadTs) {
      try {
        let credentialStore: CredentialStore | undefined;
        try {
          credentialStore = new CredentialStore(prisma);
        } catch {
          // CREDENTIAL_ENCRYPTION_KEY not configured — proceed without credential store
        }
        const notificationService = new NotificationService(
          prisma,
          new SlackAdapter(),
          credentialStore,
        );
        await notificationService.initializeThread(id);
      } catch (error) {
        console.error("Failed to initialize Slack thread:", error);
      }
    }

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    if (error instanceof Error && error.message.includes("Invalid state transition")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
