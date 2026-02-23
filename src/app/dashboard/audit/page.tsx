import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

export default async function AuditPage() {
  await requireAuth();

  const logs = await prisma.auditLog.findMany({
    orderBy: { timestamp: "desc" },
    take: 100,
  });

  const thStyle = { color: "var(--text-muted)" };

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        Audit Log
      </h1>

      {logs.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          No audit logs found.
        </p>
      ) : (
        <div
          className="overflow-x-auto rounded-lg"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid var(--border-divider)" }}>
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Timestamp</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Actor</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Action</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Resource</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider" style={thStyle}>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr
                  key={log.id}
                  className="hover:bg-[#F7F5F0]"
                  style={{ borderBottom: "1px solid var(--border-subtle)" }}
                >
                  <td className="whitespace-nowrap px-4 py-3 text-sm" style={{ color: "var(--text-muted)" }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ color: "var(--text-primary)" }}>
                    <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                      {log.actorType}:
                    </span>{" "}
                    {log.actorId}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ color: "var(--text-secondary)" }}>
                    {log.resourceType}/{log.resourceId}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                      style={
                        log.outcome === "success"
                          ? { background: "var(--state-success-bg)", color: "var(--state-success)" }
                          : { background: "var(--state-error-bg)", color: "var(--state-error)" }
                      }
                    >
                      {log.outcome}
                    </span>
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
