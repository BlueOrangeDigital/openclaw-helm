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
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Agents</h1>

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
