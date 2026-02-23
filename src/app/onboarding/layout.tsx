import { requireAuth } from "@/lib/auth";

export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAuth();

  return (
    <div
      className="flex min-h-screen items-center justify-center"
      style={{ background: "#F7F5F0" }}
    >
      <div
        className="w-full max-w-2xl rounded-lg bg-white p-8 shadow-md"
        style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      >
        {children}
      </div>
    </div>
  );
}
