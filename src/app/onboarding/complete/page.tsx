"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function OnboardingCompletePage() {
  const router = useRouter();

  useEffect(() => {
    async function complete() {
      try {
        await fetch("/api/profile/complete-onboarding", { method: "POST" });
      } finally {
        router.push("/dashboard");
      }
    }
    complete();
  }, [router]);

  return (
    <div className="flex items-center justify-center py-12">
      <p style={{ color: "#94A3B8" }}>Completing setup...</p>
    </div>
  );
}
