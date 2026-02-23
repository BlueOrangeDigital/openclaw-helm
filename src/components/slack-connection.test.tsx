// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SlackConnection } from "./slack-connection";

beforeEach(() => {
  vi.restoreAllMocks();
});

const defaultProps = {
  personaId: "persona-123",
  slackApp: null,
};

describe("SlackConnection", () => {
  it("renders title", () => {
    render(<SlackConnection {...defaultProps} />);
    expect(screen.getByText("Slack Connection")).toBeInTheDocument();
  });

  it("shows Connect to Slack button when no slackApp", () => {
    render(<SlackConnection {...defaultProps} />);
    expect(screen.getByTestId("connect-slack-button")).toHaveTextContent(
      "Connect to Slack",
    );
    expect(
      screen.getByText(/Connect this persona to Slack/),
    ).toBeInTheDocument();
  });

  it("does not show status badge when no slackApp", () => {
    render(<SlackConnection {...defaultProps} />);
    expect(screen.queryByTestId("slack-status-badge")).not.toBeInTheDocument();
  });

  it("calls POST endpoint and redirects on connect", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ oauthUrl: "https://slack.com/oauth/authorize?..." }),
    });
    vi.stubGlobal("fetch", mockFetch);

    // Mock window.location
    const locationSpy = vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      href: "",
    } as Location);
    const hrefSetter = vi.fn();
    Object.defineProperty(window, "location", {
      get: () => ({ href: "" }),
      set: () => {},
      configurable: true,
    });
    Object.defineProperty(window.location, "href", {
      set: hrefSetter,
      configurable: true,
    });

    render(<SlackConnection {...defaultProps} />);
    fireEvent.click(screen.getByTestId("connect-slack-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/personas/persona-123/slack-app",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
    });

    locationSpy.mockRestore();
  });

  it("shows error on connect failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Workspace not configured" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(<SlackConnection {...defaultProps} />);
    fireEvent.click(screen.getByTestId("connect-slack-button"));

    await waitFor(() => {
      expect(screen.getByTestId("slack-error")).toHaveTextContent(
        "Workspace not configured",
      );
    });
  });

  it("shows generic error on network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network error")),
    );

    render(<SlackConnection {...defaultProps} />);
    fireEvent.click(screen.getByTestId("connect-slack-button"));

    await waitFor(() => {
      expect(screen.getByTestId("slack-error")).toHaveTextContent(
        "Failed to connect to Slack",
      );
    });
  });

  it("shows Connecting... loading state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(new Promise(() => {})),
    );

    render(<SlackConnection {...defaultProps} />);
    fireEvent.click(screen.getByTestId("connect-slack-button"));

    await waitFor(() => {
      expect(screen.getByTestId("connect-slack-button")).toHaveTextContent(
        "Connecting...",
      );
    });
  });

  it("shows Pending Install state with Complete Installation button", () => {
    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "PENDING_INSTALL",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    expect(screen.getByTestId("slack-status-badge")).toHaveTextContent(
      "Pending Install",
    );
    expect(screen.getByTestId("complete-install-button")).toHaveTextContent(
      "Complete Installation",
    );
    expect(
      screen.getByText(/installation is not yet complete/),
    ).toBeInTheDocument();
  });

  it("calls POST on Complete Installation click", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ oauthUrl: "https://slack.com/oauth/authorize" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "PENDING_INSTALL",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    fireEvent.click(screen.getByTestId("complete-install-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/personas/persona-123/slack-app",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
    });
  });

  it("shows Active state with channel name and bot user", () => {
    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "ACTIVE",
          channelId: "C123",
          channelName: "helm-persona",
          botUserId: "U456",
        }}
      />,
    );

    expect(screen.getByTestId("slack-status-badge")).toHaveTextContent(
      "Active",
    );
    expect(screen.getByTestId("slack-active-info")).toBeInTheDocument();
    expect(screen.getByText(/helm-persona/)).toBeInTheDocument();
    expect(screen.getByText(/U456/)).toBeInTheDocument();
  });

  it("shows Active state without channel name when not set", () => {
    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "ACTIVE",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    expect(screen.getByTestId("slack-status-badge")).toHaveTextContent(
      "Active",
    );
    expect(screen.queryByText(/#/)).not.toBeInTheDocument();
  });

  it("shows Failed state with Reconnect button", () => {
    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "FAILED",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    expect(screen.getByTestId("slack-status-badge")).toHaveTextContent(
      "Failed",
    );
    expect(screen.getByTestId("reconnect-slack-button")).toHaveTextContent(
      "Reconnect to Slack",
    );
    expect(screen.getByText(/installation failed/)).toBeInTheDocument();
  });

  it("Reconnect button calls POST endpoint", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ oauthUrl: "https://slack.com/oauth/authorize" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "FAILED",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    fireEvent.click(screen.getByTestId("reconnect-slack-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/personas/persona-123/slack-app",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
    });
  });

  it("shows error on Complete Installation failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "OAuth state expired" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    render(
      <SlackConnection
        personaId="persona-123"
        slackApp={{
          id: "app-1",
          slackAppId: "A123",
          status: "PENDING_INSTALL",
          channelId: null,
          channelName: null,
          botUserId: null,
        }}
      />,
    );

    fireEvent.click(screen.getByTestId("complete-install-button"));

    await waitFor(() => {
      expect(screen.getByTestId("slack-error")).toHaveTextContent(
        "OAuth state expired",
      );
    });
  });
});
