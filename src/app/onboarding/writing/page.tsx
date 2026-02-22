import { WritingChat } from "@/components/onboarding/writing-chat";

export default function OnboardingWritingPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          Step 3 of 3
        </p>
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Writing Style
        </h1>
        <p className="mt-1" style={{ color: "#64748B" }}>
          Share examples so we can learn your voice.
        </p>
      </div>
      <WritingChat />
    </div>
  );
}
