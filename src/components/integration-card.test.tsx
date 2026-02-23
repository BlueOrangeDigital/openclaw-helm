// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { IntegrationCard, type IntegrationCardProps } from "./integration-card";

const defaultProps: IntegrationCardProps = {
  name: "slack",
  displayName: "Slack",
  status: "NOT_CONFIGURED",
  hasCredentials: false,
  lastCheckedAt: null,
  isGoogleManaged: false,
  fields: [
    { key: "bot_token", label: "Bot Token", required: true },
    { key: "signing_secret", label: "Signing Secret", required: true },
  ],
};

function renderCard(overrides: Partial<IntegrationCardProps> = {}) {
  return render(<IntegrationCard {...defaultProps} {...overrides} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("IntegrationCard", () => {
  it("renders integration name and status badge", () => {
    renderCard();
    expect(screen.getByText("Slack")).toBeInTheDocument();
    expect(screen.getByTestId("status-badge")).toHaveTextContent(
      "NOT_CONFIGURED",
    );
  });

  it("shows NOT_CONFIGURED badge when status is NOT_CONFIGURED", () => {
    renderCard({ status: "NOT_CONFIGURED" });
    const badge = screen.getByTestId("status-badge");
    expect(badge).toHaveTextContent("NOT_CONFIGURED");
    expect(badge.style.background).toBe("var(--border-divider)");
    expect(badge.style.color).toBe("var(--text-muted)");
  });

  it("shows CONNECTED badge (green) when status is CONNECTED", () => {
    renderCard({ status: "CONNECTED" });
    const badge = screen.getByTestId("status-badge");
    expect(badge).toHaveTextContent("CONNECTED");
    expect(badge.style.background).toContain("rgba(22");
    expect(badge.style.color).toBe("rgb(22, 163, 74)");
  });

  it("shows FAILED badge (red) when status is FAILED", () => {
    renderCard({ status: "FAILED" });
    const badge = screen.getByTestId("status-badge");
    expect(badge).toHaveTextContent("FAILED");
    expect(badge.style.background).toContain("rgba(220");
    expect(badge.style.color).toBe("rgb(220, 38, 38)");
  });

  it("expands form on click for non-Google integrations", () => {
    renderCard();
    expect(screen.queryByLabelText("Bot Token")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(screen.getByLabelText("Bot Token")).toBeInTheDocument();
    expect(screen.getByLabelText("Signing Secret")).toBeInTheDocument();
  });

  it('shows "Connected via Google sign-in" for Google-managed integrations', () => {
    renderCard({ isGoogleManaged: true, status: "CONNECTED" });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(
      screen.getByText("Connected via Google sign-in"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Bot Token")).not.toBeInTheDocument();
  });

  it("shows Google not-configured message for unconfigured Google integration", () => {
    renderCard({ isGoogleManaged: true, status: "NOT_CONFIGURED" });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(
      screen.getByText(
        "Not configured \u2014 sign in with Google to connect",
      ),
    ).toBeInTheDocument();
  });

  it("shows credential input fields when expanded", () => {
    renderCard();
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(screen.getByLabelText("Bot Token")).toBeInTheDocument();
    expect(screen.getByLabelText("Signing Secret")).toBeInTheDocument();
  });

  it('credential inputs have type="password"', () => {
    renderCard();
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    const botTokenInput = screen.getByLabelText("Bot Token");
    const signingSecretInput = screen.getByLabelText("Signing Secret");

    expect(botTokenInput).toHaveAttribute("type", "password");
    expect(signingSecretInput).toHaveAttribute("type", "password");
  });

  it("respects explicit field type", () => {
    renderCard({
      fields: [{ key: "url", label: "API URL", required: true, type: "url" }],
    });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(screen.getByLabelText("API URL")).toHaveAttribute("type", "url");
  });

  it('shows "Leave blank to keep existing" placeholder when hasCredentials is true', () => {
    renderCard({ hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    const inputs = screen.getAllByPlaceholderText(
      "Leave blank to keep existing",
    );
    expect(inputs).toHaveLength(2);
  });

  it("Save button calls PUT endpoint with form data", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderCard();
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    const botTokenInput = screen.getByLabelText("Bot Token");
    const signingSecretInput = screen.getByLabelText("Signing Secret");

    fireEvent.change(botTokenInput, { target: { value: "xoxb-test-token" } });
    fireEvent.change(signingSecretInput, { target: { value: "secret123" } });

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/integrations/slack/credentials",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            credentials: {
              bot_token: "xoxb-test-token",
              signing_secret: "secret123",
            },
          }),
        },
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("status-badge")).toHaveTextContent("CONNECTED");
    });
  });

  it("Test Connection button calls POST health endpoint", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ status: "CONNECTED" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ status: "CONNECTED", hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Test Connection"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/integrations/slack/health",
        { method: "POST" },
      );
    });
  });

  it("shows error message on save failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Invalid credentials" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(screen.getByText("Invalid credentials")).toBeInTheDocument();
    });
  });

  it("shows error message on test connection failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Connection refused" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ status: "CONNECTED", hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Test Connection"));

    await waitFor(() => {
      expect(screen.getByText("Connection refused")).toBeInTheDocument();
      expect(screen.getByTestId("status-badge")).toHaveTextContent("FAILED");
    });
  });

  it("shows loading state on save button", async () => {
    let resolvePromise: (value: unknown) => void;
    const pendingPromise = new Promise((resolve) => {
      resolvePromise = resolve;
    });
    const mockFetch = vi.fn().mockReturnValue(pendingPromise);
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(screen.getByText("Saving...")).toBeInTheDocument();
    });

    resolvePromise!({ ok: true, json: () => Promise.resolve({}) });

    await waitFor(() => {
      expect(screen.getByText("Save")).toBeInTheDocument();
    });
  });

  it("shows loading state on test connection button", async () => {
    let resolvePromise: (value: unknown) => void;
    const pendingPromise = new Promise((resolve) => {
      resolvePromise = resolve;
    });
    const mockFetch = vi.fn().mockReturnValue(pendingPromise);
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ status: "CONNECTED", hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Test Connection"));

    await waitFor(() => {
      expect(screen.getByText("Testing...")).toBeInTheDocument();
    });

    resolvePromise!({
      ok: true,
      json: () => Promise.resolve({ status: "CONNECTED" }),
    });

    await waitFor(() => {
      expect(screen.getByText("Test Connection")).toBeInTheDocument();
    });
  });

  it("handles network error on save gracefully", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error("Network error"));
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(
        screen.getByText("Failed to save credentials"),
      ).toBeInTheDocument();
    });
  });

  it("handles network error on test connection gracefully", async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error("Network error"));
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ status: "CONNECTED", hasCredentials: true });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    fireEvent.click(screen.getByText("Test Connection"));

    await waitFor(() => {
      expect(screen.getByText("Health check failed")).toBeInTheDocument();
      expect(screen.getByTestId("status-badge")).toHaveTextContent("FAILED");
    });
  });

  it("displays lastCheckedAt when provided", () => {
    renderCard({ lastCheckedAt: "2026-01-15T10:00:00Z", status: "CONNECTED" });
    fireEvent.click(screen.getByTestId("integration-card-toggle"));

    expect(screen.getByText(/Last checked:/)).toBeInTheDocument();
  });

  it("collapses on second click", () => {
    renderCard();
    const toggle = screen.getByTestId("integration-card-toggle");

    fireEvent.click(toggle);
    expect(screen.getByLabelText("Bot Token")).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByLabelText("Bot Token")).not.toBeInTheDocument();
  });
});
