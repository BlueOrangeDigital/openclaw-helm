import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { PersonaForm } from "@/components/persona-form";
import { DriveSyncConfig } from "@/components/drive-sync-config";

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
          className="text-sm text-blue-600 hover:underline"
        >
          &larr; Back to Personas
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          {persona.name}
        </h1>
      </div>

      <div className="mb-8 rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Edit Persona
        </h2>
        <PersonaForm
          initialData={{
            id: persona.id,
            name: persona.name,
            avatarUrl: persona.avatarUrl,
            slackChannelId: persona.slackChannelId,
            personalityConfig:
              persona.personalityConfig as Record<string, unknown>,
          }}
        />
      </div>

      <div className="mb-8 rounded-lg border border-gray-200 bg-white p-5">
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

      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Agent Instances
        </h2>
        {persona.agentInstances.length === 0 ? (
          <p className="text-sm text-gray-500">No agents for this persona.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {persona.agentInstances.map((agent) => (
              <li key={agent.id} className="flex items-center justify-between py-3">
                <Link
                  href={`/dashboard/agents/${agent.id}`}
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  {agent.workflowTemplate.name}
                </Link>
                <span className="text-xs text-gray-500">{agent.state}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
