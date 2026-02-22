import { StyleForm } from "@/components/onboarding/style-form";

export default function OnboardingStylePage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-sm text-gray-500">Step 2 of 3</p>
        <h1 className="text-2xl font-bold">Communication Style</h1>
        <p className="mt-1 text-gray-600">How should your agents communicate?</p>
      </div>
      <StyleForm />
    </div>
  );
}
