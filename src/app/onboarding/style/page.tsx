import { StyleForm } from "@/components/onboarding/style-form";

export default function OnboardingStylePage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          Step 2 of 3
        </p>
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Communication Style
        </h1>
        <p className="mt-1" style={{ color: "#64748B" }}>
          How should your agents communicate?
        </p>
      </div>
      <StyleForm />
    </div>
  );
}
