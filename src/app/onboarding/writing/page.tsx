import { WritingChat } from "@/components/onboarding/writing-chat";

export default function OnboardingWritingPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-sm text-gray-500">Step 3 of 3</p>
        <h1 className="text-2xl font-bold">Writing Style</h1>
        <p className="mt-1 text-gray-600">Share examples so we can learn your voice.</p>
      </div>
      <WritingChat />
    </div>
  );
}
