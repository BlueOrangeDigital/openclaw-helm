import { requireAuth } from "@/lib/auth";
import { UserMenu } from "./user-menu";

export async function Header() {
  const session = await requireAuth();
  const user = session.user;

  return (
    <header
      className="flex h-16 items-center justify-between border-b px-6"
      style={{ background: "#FFFFFF", borderColor: "rgba(15,29,47,0.08)" }}
    >
      <div />
      <UserMenu userName={user.name ?? ""} userRole={user.role} />
    </header>
  );
}
