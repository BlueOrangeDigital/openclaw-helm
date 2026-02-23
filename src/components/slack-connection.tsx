"use client";

import { useState } from "react";

interface SlackApp {
  id: string;
  slackAppId: string;
  status: string;
  channelId?: string | null;
  channelName?: string | null;
  botUserId?: string | null;
}

interface SlackConnectionProps {
  personaId: string;
  slackApp: SlackApp | null;
}

const statusStyles: Record<string, { bg: string; color: string; label: string }> = {
  ACTIVE: { bg: "rgba(22,163,74,0.1)", color: "#16A34A", label: "Active" },
  PENDING_INSTALL: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04", label: "Pending Install" },
  FAILED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626", label: "Failed" },
};

export function SlackConnection({ personaId, slackApp }: SlackConnectionProps) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    setConnecting(true);
    setError(null);

    try {
      const res = await fetch(`/api/personas/${personaId}/slack-app`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to create Slack app");
        return;
      }

      const data = await res.json();
      if (data.oauthUrl) {
        window.location.href = data.oauthUrl;
      }
    } catch {
      setError("Failed to connect to Slack");
    } finally {
      setConnecting(false);
    }
  }

  async function handleCompleteInstall() {
    setConnecting(true);
    setError(null);

    try {
      const res = await fetch(`/api/personas/${personaId}/slack-app`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to get install URL");
        return;
      }

      const data = await res.json();
      if (data.oauthUrl) {
        window.location.href = data.oauthUrl;
      }
    } catch {
      setError("Failed to get install URL");
    } finally {
      setConnecting(false);
    }
  }

  const status = slackApp?.status;
  const s = status ? statusStyles[status] ?? statusStyles.FAILED : null;

  return (
    <div
      className="rounded-lg bg-white p-5"
      style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      data-testid="slack-connection"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold" style={{ color: "#0F1D2F" }}>
          Slack Connection
        </h2>
        {s && (
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium"
            style={{ background: s.bg, color: s.color }}
            data-testid="slack-status-badge"
          >
            {s.label}
          </span>
        )}
      </div>

      {error && (
        <div
          className="mb-3 rounded-md p-3 text-sm"
          style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
          data-testid="slack-error"
        >
          {error}
        </div>
      )}

      {!slackApp && (
        <div>
          <p className="mb-3 text-sm" style={{ color: "#94A3B8" }}>
            Connect this persona to Slack to enable automatic channel creation and messaging.
          </p>
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: "#FF6B2C" }}
            data-testid="connect-slack-button"
          >
            {connecting ? "Connecting..." : "Connect to Slack"}
          </button>
        </div>
      )}

      {status === "PENDING_INSTALL" && (
        <div>
          <p className="mb-3 text-sm" style={{ color: "#94A3B8" }}>
            Slack app created but installation is not yet complete. Click below to finish the OAuth installation.
          </p>
          <button
            type="button"
            onClick={handleCompleteInstall}
            disabled={connecting}
            className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: "#FF6B2C" }}
            data-testid="complete-install-button"
          >
            {connecting ? "Loading..." : "Complete Installation"}
          </button>
        </div>
      )}

      {status === "ACTIVE" && slackApp && (
        <div className="space-y-2" data-testid="slack-active-info">
          {slackApp.channelName && (
            <p className="text-sm" style={{ color: "#0F1D2F" }}>
              Channel: <span className="font-medium">#{slackApp.channelName}</span>
            </p>
          )}
          {slackApp.botUserId && (
            <p className="text-sm" style={{ color: "#94A3B8" }}>
              Bot User ID: {slackApp.botUserId}
            </p>
          )}
        </div>
      )}

      {status === "FAILED" && slackApp && (
        <div>
          <p className="mb-3 text-sm" style={{ color: "#94A3B8" }}>
            The Slack app installation failed. Try connecting again.
          </p>
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            style={{ background: "#FF6B2C" }}
            data-testid="reconnect-slack-button"
          >
            {connecting ? "Connecting..." : "Reconnect to Slack"}
          </button>
        </div>
      )}
    </div>
  );
}
