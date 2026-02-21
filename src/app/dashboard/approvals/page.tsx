import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

const statusStyles: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-100 text-red-800",
  ESCALATED: "bg-orange-100 text-orange-800",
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

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Approvals</h1>

      <h2 className="mb-3 text-lg font-semibold text-gray-800">
        Pending ({pending.length})
      </h2>

      {pending.length === 0 ? (
        <p className="mb-8 text-sm text-gray-500">No pending approvals.</p>
      ) : (
        <div className="mb-8 overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Agent / Persona
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Stage
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Created
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pending.map((approval) => (
                <tr key={approval.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-700">
                    <a
                      href={`/dashboard/agents/${approval.agentInstanceId}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {approval.agentInstance.persona.name}
                    </a>
                    <span className="block text-xs text-gray-400">
                      {approval.agentInstance.workflowTemplate.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {approval.stageName}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {approval.approvalType}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">
                    {new Date(approval.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[approval.status]}`}
                    >
                      {approval.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold text-gray-800">
        Resolved ({resolved.length})
      </h2>

      {resolved.length === 0 ? (
        <p className="text-sm text-gray-500">No resolved approvals yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Agent / Persona
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Stage
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Type
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Resolved By
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Resolved At
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {resolved.map((approval) => (
                <tr key={approval.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-700">
                    <a
                      href={`/dashboard/agents/${approval.agentInstanceId}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {approval.agentInstance.persona.name}
                    </a>
                    <span className="block text-xs text-gray-400">
                      {approval.agentInstance.workflowTemplate.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {approval.stageName}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {approval.approvalType}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-700">
                    {approval.resolvedBy?.name ?? approval.resolvedBy?.email ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500">
                    {approval.resolvedAt
                      ? new Date(approval.resolvedAt).toLocaleString()
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${statusStyles[approval.status]}`}
                    >
                      {approval.status}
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
