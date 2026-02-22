import { requireAuth } from "@/lib/auth";

export async function Header() {
  const session = await requireAuth();
  const user = session.user;

  return (
    <header
      className="flex h-16 items-center justify-between border-b px-6"
      style={{ background: "#FFFFFF", borderColor: "rgba(15,29,47,0.08)" }}
    >
      <div />
      <div className="flex items-center gap-3">
        <span
          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ background: "rgba(255,107,44,0.1)", color: "#FF6B2C" }}
        >
          {user.role}
        </span>
        <span className="text-sm font-medium" style={{ color: "#0F1D2F" }}>
          {user.name}
        </span>
      </div>
    </header>
  );
}
