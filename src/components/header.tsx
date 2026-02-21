import { requireAuth } from "@/lib/auth";

export async function Header() {
  const session = await requireAuth();
  const user = session.user;

  return (
    <header className="flex h-16 items-center justify-between border-b border-gray-200 bg-white px-6">
      <div />
      <div className="flex items-center gap-3">
        <span className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
          {user.role}
        </span>
        <span className="text-sm text-gray-700">{user.name}</span>
      </div>
    </header>
  );
}
