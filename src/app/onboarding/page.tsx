import { IdentityForm } from "@/components/onboarding/identity-form";

export default function OnboardingIdentityPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-sm text-gray-500">Step 1 of 3</p>
        <h1 className="text-2xl font-bold">Your Identity</h1>
        <p className="mt-1 text-gray-600">Tell us about yourself so your agents can write on your behalf.</p>
      </div>
      <IdentityForm />
    </div>
  );
}
