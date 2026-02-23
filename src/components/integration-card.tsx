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

const statusStyles: Record<string, { bg: string; color: string }> = {
  NOT_CONFIGURED: { bg: "var(--border-divider)", color: "var(--text-muted)" },
  CONNECTED: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  FAILED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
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

  const s = statusStyles[status] ?? statusStyles.NOT_CONFIGURED;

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
    <div
      className="rounded-lg transition-shadow hover:shadow-md"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between p-5 text-left"
        data-testid="integration-card-toggle"
      >
        <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>
          {displayName}
        </h3>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ background: s.bg, color: s.color }}
          data-testid="status-badge"
        >
          {status}
        </span>
      </button>

      {expanded && (
        <div
          className="px-5 pb-5 pt-3"
          style={{ borderTop: "1px solid var(--border-divider)" }}
        >
          {error && (
            <div
              className="mb-3 rounded-md p-3 text-sm"
              style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
            >
              {error}
            </div>
          )}

          {isGoogleManaged ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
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
                    className="mb-1 block text-sm font-medium"
                    style={{ color: "var(--text-primary)" }}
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
                    className="w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]"
                    style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
                  />
                </div>
              ))}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  style={{ background: "var(--accent)" }}
                >
                  {saving ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing}
                  className="rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
                  style={{
                    border: "1px solid var(--border-default)",
                    color: "var(--text-primary)",
                  }}
                >
                  {testing ? "Testing..." : "Test Connection"}
                </button>
              </div>
            </form>
          )}

          {lastCheckedAt && (
            <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
              Last checked: {new Date(lastCheckedAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
