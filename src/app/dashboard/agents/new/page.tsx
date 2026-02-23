import Link from "next/link";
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
        <Link
          href="/dashboard/agents"
          className="text-sm hover:opacity-70"
          style={{ color: "#94A3B8" }}
        >
          &larr; Back
        </Link>
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          New Agent
        </h1>
      </div>

      {personas.length === 0 ? (
        <div
          className="rounded-md p-4 text-sm"
          style={{ background: "rgba(255,107,44,0.08)", color: "#FF6B2C" }}
        >
          You need to{" "}
          <Link href="/dashboard/personas/new" className="font-medium underline">
            create a persona
          </Link>{" "}
          first before creating an agent.
        </div>
      ) : (
        <AgentForm personas={personas} workflows={workflows} />
      )}
    </div>
  );
}
