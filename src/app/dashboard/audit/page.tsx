import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

export default async function AuditPage() {
  await requireAuth();

  const logs = await prisma.auditLog.findMany({
    orderBy: { timestamp: "desc" },
    take: 100,
  });

  const thStyle = { color: "#94A3B8" };

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
      >
        Audit Log
      </h1>

      {logs.length === 0 ? (
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          No audit logs found.
        </p>
      ) : (
        <div
          className="overflow-x-auto rounded-lg bg-white"
          style={{ border: "1px solid rgba(15,29,47,0.08)" }}
        >
          <table className="min-w-full">
            <thead style={{ borderBottom: "1px solid rgba(15,29,47,0.06)" }}>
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
                  style={{ borderBottom: "1px solid rgba(15,29,47,0.04)" }}
                >
                  <td className="whitespace-nowrap px-4 py-3 text-sm" style={{ color: "#94A3B8" }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ color: "#0F1D2F" }}>
                    <span className="text-xs" style={{ color: "#94A3B8" }}>
                      {log.actorType}:
                    </span>{" "}
                    {log.actorId}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium" style={{ color: "#0F1D2F" }}>
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ color: "#64748B" }}>
                    {log.resourceType}/{log.resourceId}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                      style={
                        log.outcome === "success"
                          ? { background: "rgba(22,163,74,0.1)", color: "#16A34A" }
                          : { background: "rgba(220,38,38,0.1)", color: "#DC2626" }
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
