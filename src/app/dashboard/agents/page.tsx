import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { AgentCard } from "@/components/agent-card";

export default async function AgentsPage() {
  const session = await requireAuth();
  const user = session.user;

  const where =
    user.role === "ADMIN" ? {} : { persona: { ownerUserId: user.id } };

  const agents = await prisma.agentInstance.findMany({
    where,
    include: { persona: true, workflowTemplate: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Agents</h1>
        <a
          href="/dashboard/agents/new"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          New Agent
        </a>
      </div>

      {agents.length === 0 ? (
        <p className="text-sm text-gray-500">No agents found.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
        </div>
      )}
    </div>
  );
}
