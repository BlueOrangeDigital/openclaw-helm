function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

interface AuditEntry {
  id: string;
  timestamp: Date | string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: string;
  actorType: string;
  actorId: string;
}

export function ActivityFeed({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) {
    return (
      <p className="py-4 text-center text-sm" style={{ color: "#94A3B8" }}>
        No recent activity
      </p>
    );
  }

  return (
    <ul className="divide-y" style={{ borderColor: "rgba(15,29,47,0.06)" }}>
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-start gap-3 py-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium" style={{ color: "#0F1D2F" }}>
              {entry.action}
            </p>
            <p className="truncate text-xs" style={{ color: "#94A3B8" }}>
              {entry.resourceType}/{entry.resourceId}
            </p>
          </div>
          <div className="text-right">
            <span
              className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
              style={
                entry.outcome === "success"
                  ? { background: "rgba(22,163,74,0.1)", color: "#16A34A" }
                  : { background: "rgba(220,38,38,0.1)", color: "#DC2626" }
              }
            >
              {entry.outcome}
            </span>
            <p className="mt-1 text-xs" style={{ color: "#94A3B8" }}>
              {timeAgo(new Date(entry.timestamp))}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
