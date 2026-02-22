import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import Link from "next/link";

export default async function WorkflowsPage() {
  const session = await requireAuth();
  const isAdmin = session.user.role === "ADMIN";

  const workflows = await prisma.workflowTemplate.findMany({
    include: {
      _count: { select: { workflowSkills: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const thStyle = { color: "#94A3B8" };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Workflows
        </h1>
        {isAdmin && (
          <Link
            href="/dashboard/workflows/new"
            className="rounded-md px-4 py-2 text-sm font-medium text-white"
            style={{ background: "#FF6B2C" }}
          >
            Create Workflow
          </Link>
        )}
      </div>

      {workflows.length === 0 ? (
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          No workflows found.
        </p>
      ) : (
        <div
          className="overflow-hidden rounded-lg bg-white"
          style={{ border: "1px solid rgba(15,29,47,0.08)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid rgba(15,29,47,0.06)" }}>
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Name</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Skills</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Version</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Created By</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {workflows.map((workflow) => (
                <tr
                  key={workflow.id}
                  className="hover:bg-[#F7F5F0]"
                  style={{ borderBottom: "1px solid rgba(15,29,47,0.04)" }}
                >
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium" style={{ color: "#0F1D2F" }}>
                    {workflow.name}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "#94A3B8" }}>
                    {workflow._count.workflowSkills}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "#94A3B8" }}>
                    v{workflow.version}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "#94A3B8" }}>
                    {workflow.createdBy.name ?? "Unknown"}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm">
                    <Link
                      href={`/dashboard/workflows/${workflow.id}/edit`}
                      className="font-medium"
                      style={{ color: "#FF6B2C" }}
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
