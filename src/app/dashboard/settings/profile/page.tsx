import { ProfileSettingsForm } from "@/components/profile-settings-form";

export default function ProfileSettingsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        Profile Settings
      </h1>
      <ProfileSettingsForm />
    </div>
  );
}
