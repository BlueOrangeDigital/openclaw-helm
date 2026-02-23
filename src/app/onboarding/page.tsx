import { requireAuth } from "@/lib/auth";
import { IdentityForm } from "@/components/onboarding/identity-form";

export default async function OnboardingIdentityPage() {
  const session = await requireAuth();

  return (
    <div>
      <div className="mb-6">
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          Step 1 of 3
        </p>
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Your Identity
        </h1>
        <p className="mt-1" style={{ color: "#64748B" }}>
          Tell us about yourself so your agents can write on your behalf.
        </p>
      </div>
      <IdentityForm userName={session.user.name ?? ""} />
    </div>
  );
}
