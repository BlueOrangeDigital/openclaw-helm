import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { PersonaForm } from "@/components/persona-form";
import { DriveSyncConfig } from "@/components/drive-sync-config";
import { SlackConnection } from "@/components/slack-connection";

export default async function PersonaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuth();
  const { id } = await params;

  const persona = await prisma.persona.findUnique({
    where: { id },
    include: {
      agentInstances: { include: { workflowTemplate: true } },
      driveSyncConfigs: { orderBy: { createdAt: "desc" } },
      slackApp: {
        select: {
          id: true,
          slackAppId: true,
          status: true,
          channelId: true,
          channelName: true,
          botUserId: true,
        },
      },
    },
  });

  if (!persona) notFound();

  if (
    session.user.role !== "ADMIN" &&
    persona.ownerUserId !== session.user.id
  ) {
    notFound();
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          href="/dashboard/personas"
          className="text-sm hover:underline"
          style={{ color: "var(--accent)" }}
        >
          &larr; Back to Personas
        </Link>
        <h1
          className="mt-2 text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          {persona.name}
        </h1>
      </div>

      <div
        className="mb-8 rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <h2 className="mb-4 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
          Edit Persona
        </h2>
        <PersonaForm
          initialData={{
            id: persona.id,
            name: persona.name,
            avatarUrl: persona.avatarUrl,
            personalityConfig:
              persona.personalityConfig as Record<string, unknown>,
          }}
        />
      </div>

      <div
        className="mb-8 rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <DriveSyncConfig
          personaId={persona.id}
          initialConfigs={persona.driveSyncConfigs.map((c) => ({
            id: c.id,
            driveFolderId: c.driveFolderId,
            driveFolderName: c.driveFolderName,
            syncIntervalMin: c.syncIntervalMin,
            enabled: c.enabled,
            lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
            lastError: c.lastError,
          }))}
        />
      </div>

      <div className="mb-8">
        <SlackConnection
          personaId={persona.id}
          slackApp={persona.slackApp}
        />
      </div>

      <div
        className="rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <h2 className="mb-4 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
          Agent Instances
        </h2>
        {persona.agentInstances.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>No agents for this persona.</p>
        ) : (
          <ul style={{ borderColor: "var(--border-default)" }} className="divide-y">
            {persona.agentInstances.map((agent) => (
              <li key={agent.id} className="flex items-center justify-between py-3">
                <Link
                  href={`/dashboard/agents/${agent.id}`}
                  className="text-sm font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  {agent.workflowTemplate.name}
                </Link>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>{agent.state}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
