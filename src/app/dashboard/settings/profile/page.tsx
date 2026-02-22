import { ProfileSettingsForm } from "@/components/profile-settings-form";

export default function ProfileSettingsPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Profile Settings</h1>
      <ProfileSettingsForm />
    </div>
  );
}
