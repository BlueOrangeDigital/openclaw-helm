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
        <h1 className="text-2xl font-bold text-gray-900">Personas</h1>
        <Link
          href="/dashboard/personas/new"
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          New Persona
        </Link>
      </div>

      {personas.length === 0 ? (
        <p className="text-sm text-gray-500">No personas found.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {personas.map((persona) => (
            <Link
              key={persona.id}
              href={`/dashboard/personas/${persona.id}`}
              className="block rounded-lg border border-gray-200 bg-white p-5 transition-shadow hover:shadow-md"
            >
              <h3 className="font-semibold text-gray-900">{persona.name}</h3>
              <p className="mt-1 text-sm text-gray-500">
                {persona._count.agentInstances} agent
                {persona._count.agentInstances !== 1 ? "s" : ""}
              </p>
              <p className="mt-2 text-xs text-gray-400">
                Created {new Date(persona.createdAt).toLocaleDateString()}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
