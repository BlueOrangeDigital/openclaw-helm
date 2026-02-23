"use client";

import { useState, useEffect } from "react";

const statusStyles: Record<string, { bg: string; color: string; label: string }> = {
  connected: { bg: "rgba(22,163,74,0.1)", color: "#16A34A", label: "Connected" },
  not_configured: { bg: "var(--border-divider)", color: "var(--text-muted)", label: "Not Configured" },
  error: { bg: "rgba(220,38,38,0.1)", color: "#DC2626", label: "Error" },
};

interface WorkspaceStatus {
  status: string;
  workspaceId?: string;
  workspaceName?: string;
}

export function SlackWorkspaceConfig() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workspaceStatus, setWorkspaceStatus] = useState<WorkspaceStatus>({
    status: "not_configured",
  });

  useEffect(() => {
    async function fetchStatus() {
      try {
        const res = await fetch("/api/workspace/slack-config");
        if (res.ok) {
          const data = await res.json();
          setWorkspaceStatus(data);
        }
      } catch {
        // leave as not_configured
      } finally {
        setLoading(false);
      }
    }
    fetchStatus();
  }, []);

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const configToken = formData.get("configToken") as string;
    const refreshToken = formData.get("refreshToken") as string;

    try {
      const res = await fetch("/api/workspace/slack-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configToken, refreshToken }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save workspace config");
        return;
      }

      const data = await res.json();
      setWorkspaceStatus({
        status: "connected",
        workspaceId: data.workspaceId,
        workspaceName: data.workspaceName,
      });
    } catch {
      setError("Failed to save workspace config");
    } finally {
      setSaving(false);
    }
  }

  const s = statusStyles[workspaceStatus.status] ?? statusStyles.not_configured;
  const isConfigured = workspaceStatus.status === "connected";

  return (
    <div
      className="rounded-lg p-5"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      data-testid="slack-workspace-config"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
          Slack Workspace Configuration
        </h2>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ background: s.bg, color: s.color }}
          data-testid="workspace-status-badge"
        >
          {s.label}
        </span>
      </div>

      <p className="mb-4 text-sm" style={{ color: "var(--text-muted)" }}>
        Configure your Slack workspace tokens to enable per-persona Slack app creation.
        This is required before connecting personas to Slack.
      </p>

      {loading ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>Loading...</p>
      ) : (
        <>
          {isConfigured && workspaceStatus.workspaceName && (
            <div
              className="mb-4 rounded-md p-3 text-sm"
              style={{ background: "rgba(22,163,74,0.06)", color: "#16A34A" }}
              data-testid="workspace-info"
            >
              Connected to workspace: <strong>{workspaceStatus.workspaceName}</strong>
            </div>
          )}

          {error && (
            <div
              className="mb-3 rounded-md p-3 text-sm"
              style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
              data-testid="workspace-error"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSave} className="max-w-lg space-y-4">
            <div>
              <label
                htmlFor="configToken"
                className="mb-1 block text-sm font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Access Token
              </label>
              <input
                id="configToken"
                name="configToken"
                type="password"
                required={!isConfigured}
                placeholder={isConfigured ? "Leave blank to keep existing" : undefined}
                className="w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]"
                style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
              />
            </div>

            <div>
              <label
                htmlFor="refreshToken"
                className="mb-1 block text-sm font-medium"
                style={{ color: "var(--text-primary)" }}
              >
                Refresh Token
              </label>
              <input
                id="refreshToken"
                name="refreshToken"
                type="password"
                required={!isConfigured}
                placeholder={isConfigured ? "Leave blank to keep existing" : undefined}
                className="w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]"
                style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              style={{ background: "var(--accent)" }}
            >
              {saving ? "Saving..." : isConfigured ? "Update Configuration" : "Save Configuration"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
