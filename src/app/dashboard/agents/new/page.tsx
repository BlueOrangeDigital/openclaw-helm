import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { AgentForm } from "@/components/agent-form";

export default async function NewAgentPage() {
  const session = await requireAuth();
  const user = session.user;

  const where = user.role === "ADMIN" ? {} : { ownerUserId: user.id };

  const [personas, workflows] = await Promise.all([
    prisma.persona.findMany({
      where,
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.workflowTemplate.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, version: true },
    }),
  ]);

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <a
          href="/dashboard/agents"
          className="text-sm text-gray-500 hover:text-gray-700"
        >
          &larr; Back
        </a>
        <h1 className="text-2xl font-bold text-gray-900">New Agent</h1>
      </div>

      {personas.length === 0 ? (
        <div className="rounded-md bg-yellow-50 p-4 text-sm text-yellow-800">
          You need to{" "}
          <a href="/dashboard/personas/new" className="font-medium underline">
            create a persona
          </a>{" "}
          first before creating an agent.
        </div>
      ) : (
        <AgentForm personas={personas} workflows={workflows} />
      )}
    </div>
  );
}
