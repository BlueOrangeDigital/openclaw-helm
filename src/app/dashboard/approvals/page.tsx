import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

const statusStyles: Record<string, { bg: string; color: string }> = {
  PENDING: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
  APPROVED: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  REJECTED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  ESCALATED: { bg: "rgba(255,107,44,0.1)", color: "#FF6B2C" },
};

export default async function ApprovalsPage() {
  const session = await requireAuth();
  const isAdmin = session.user.role === "ADMIN";

  const approvals = await prisma.approvalRequest.findMany({
    where: isAdmin ? {} : { approverUserId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      agentInstance: {
        include: {
          persona: { select: { name: true } },
          workflowTemplate: { select: { name: true } },
        },
      },
      resolvedBy: { select: { name: true, email: true } },
    },
  });

  const pending = approvals.filter((a) => a.status === "PENDING");
  const resolved = approvals.filter((a) => a.status !== "PENDING");

  const thStyle = {
    color: "var(--text-muted)",
  };

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        Approvals
      </h1>

      <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
        Pending ({pending.length})
      </h2>

      {pending.length === 0 ? (
        <p className="mb-8 text-sm" style={{ color: "var(--text-muted)" }}>
          No pending approvals.
        </p>
      ) : (
        <div
          className="mb-8 overflow-x-auto rounded-lg"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid var(--border-divider)" }}>
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Agent / Persona</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Stage</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Type</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Created</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Status</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((approval) => {
                const s = statusStyles[approval.status] ?? statusStyles.PENDING;
                return (
                  <tr
                    key={approval.id}
                    className="hover:bg-[#F7F5F0]"
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>
                      <a
                        href={`/dashboard/agents/${approval.agentInstanceId}`}
                        className="font-medium"
                        style={{ color: "var(--accent)" }}
                      >
                        {approval.agentInstance.persona.name}
                      </a>
                      <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                        {approval.agentInstance.workflowTemplate.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>{approval.stageName}</td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>{approval.approvalType}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm" style={{ color: "var(--text-muted)" }}>
                      {new Date(approval.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                        style={{ background: s.bg, color: s.color }}
                      >
                        {approval.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
        Resolved ({resolved.length})
      </h2>

      {resolved.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          No resolved approvals yet.
        </p>
      ) : (
        <div
          className="overflow-x-auto rounded-lg"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid var(--border-divider)" }}>
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Agent / Persona</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Stage</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Type</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Resolved By</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Resolved At</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Status</th>
              </tr>
            </thead>
            <tbody>
              {resolved.map((approval) => {
                const s = statusStyles[approval.status] ?? statusStyles.PENDING;
                return (
                  <tr
                    key={approval.id}
                    className="hover:bg-[#F7F5F0]"
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>
                      <a
                        href={`/dashboard/agents/${approval.agentInstanceId}`}
                        className="font-medium"
                        style={{ color: "var(--accent)" }}
                      >
                        {approval.agentInstance.persona.name}
                      </a>
                      <span className="block text-xs" style={{ color: "var(--text-muted)" }}>
                        {approval.agentInstance.workflowTemplate.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>{approval.stageName}</td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>{approval.approvalType}</td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>
                      {approval.resolvedBy?.name ?? approval.resolvedBy?.email ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm" style={{ color: "var(--text-muted)" }}>
                      {approval.resolvedAt
                        ? new Date(approval.resolvedAt).toLocaleString()
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                        style={{ background: s.bg, color: s.color }}
                      >
                        {approval.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
