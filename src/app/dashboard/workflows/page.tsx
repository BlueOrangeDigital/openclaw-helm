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

  const thStyle = { color: "var(--text-muted)" };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          Workflows
        </h1>
        {isAdmin && (
          <Link
            href="/dashboard/workflows/new"
            className="rounded-md px-4 py-2 text-sm font-medium text-white"
            style={{ background: "var(--accent)" }}
          >
            Create Workflow
          </Link>
        )}
      </div>

      {workflows.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          No workflows found.
        </p>
      ) : (
        <div
          className="overflow-hidden rounded-lg"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid var(--border-divider)" }}>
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
                  style={{ borderBottom: "1px solid var(--border-subtle)" }}
                >
                  <td className="whitespace-nowrap px-6 py-4 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {workflow.name}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "var(--text-muted)" }}>
                    {workflow._count.workflowSkills}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "var(--text-muted)" }}>
                    v{workflow.version}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm" style={{ color: "var(--text-muted)" }}>
                    {workflow.createdBy.name ?? "Unknown"}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm">
                    <Link
                      href={`/dashboard/workflows/${workflow.id}/edit`}
                      className="font-medium"
                      style={{ color: "var(--accent)" }}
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
