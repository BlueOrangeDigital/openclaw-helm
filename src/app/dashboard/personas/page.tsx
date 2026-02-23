import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { Plus } from "lucide-react";

export default async function PersonasPage() {
  const session = await requireAuth();
  const user = session.user;

  const where =
    user.role === "ADMIN" ? {} : { ownerUserId: user.id };

  const personas = await prisma.persona.findMany({
    where,
    include: { _count: { select: { agentInstances: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          Personas
        </h1>
        <Link
          href="/dashboard/personas/new"
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white"
          style={{ background: "var(--accent)" }}
        >
          <Plus className="h-4 w-4" />
          New Persona
        </Link>
      </div>

      {personas.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          No personas found.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {personas.map((persona) => (
            <Link
              key={persona.id}
              href={`/dashboard/personas/${persona.id}`}
              className="block rounded-lg p-5 transition-shadow hover:shadow-md"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
            >
              <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>
                {persona.name}
              </h3>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
                {persona._count.agentInstances} agent
                {persona._count.agentInstances !== 1 ? "s" : ""}
              </p>
              <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
                Created {new Date(persona.createdAt).toLocaleDateString()}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
