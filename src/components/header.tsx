import { requireAuth } from "@/lib/auth";
import { UserMenu } from "./user-menu";

export async function Header() {
  const session = await requireAuth();
  const user = session.user;

  return (
    <header
      className="flex h-16 items-center justify-between border-b px-6 transition-colors duration-300"
      style={{ background: "var(--bg-header)", borderColor: "var(--border-default)" }}
    >
      <div />
      <UserMenu userName={user.name ?? ""} userRole={user.role} />
    </header>
  );
}
