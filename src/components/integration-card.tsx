"use client";

import { useState } from "react";

interface IntegrationField {
  key: string;
  label: string;
  required: boolean;
  type?: "text" | "password" | "url";
}

export interface IntegrationCardProps {
  name: string;
  displayName: string;
  status: string;
  hasCredentials: boolean;
  lastCheckedAt: string | null;
  isGoogleManaged: boolean;
  fields: IntegrationField[];
}

const statusColors: Record<string, string> = {
  NOT_CONFIGURED: "bg-gray-100 text-gray-600",
  CONNECTED: "bg-green-100 text-green-700",
  FAILED: "bg-red-100 text-red-700",
};

export function IntegrationCard({
  name,
  displayName,
  status: initialStatus,
  hasCredentials,
  lastCheckedAt,
  isGoogleManaged,
  fields,
}: IntegrationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const credentials: Record<string, string> = {};
    for (const field of fields) {
      const value = formData.get(field.key) as string;
      if (value) {
        credentials[field.key] = value;
      }
    }

    try {
      const res = await fetch(`/api/integrations/${name}/credentials`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentials }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save credentials");
        return;
      }

      setStatus("CONNECTED");
    } catch {
      setError("Failed to save credentials");
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setError(null);

    try {
      const res = await fetch(`/api/integrations/${name}/health`, {
        method: "POST",
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Health check failed");
        setStatus("FAILED");
        return;
      }

      const data = await res.json();
      setStatus(data.status ?? "CONNECTED");
    } catch {
      setError("Health check failed");
      setStatus("FAILED");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white transition-shadow hover:shadow-md">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between p-5 text-left"
        data-testid="integration-card-toggle"
      >
        <h3 className="font-semibold text-gray-900">{displayName}</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[status] ?? "bg-gray-100 text-gray-600"}`}
          data-testid="status-badge"
        >
          {status}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 px-5 pb-5 pt-3">
          {error && (
            <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {isGoogleManaged ? (
            <p className="text-sm text-gray-500">
              {status === "NOT_CONFIGURED"
                ? "Not configured \u2014 sign in with Google to connect"
                : "Connected via Google sign-in"}
            </p>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              {fields.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`${name}-${field.key}`}
                    className="mb-1 block text-sm font-medium text-gray-700"
                  >
                    {field.label}
                  </label>
                  <input
                    id={`${name}-${field.key}`}
                    name={field.key}
                    type={field.type ?? "password"}
                    required={field.required && !hasCredentials}
                    placeholder={
                      hasCredentials ? "Leave blank to keep existing" : undefined
                    }
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                  />
                </div>
              ))}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing}
                  className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  {testing ? "Testing..." : "Test Connection"}
                </button>
              </div>
            </form>
          )}

          {lastCheckedAt && (
            <p className="mt-3 text-xs text-gray-400">
              Last checked: {new Date(lastCheckedAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
