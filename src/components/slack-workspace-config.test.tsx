// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SlackWorkspaceConfig } from "./slack-workspace-config";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("SlackWorkspaceConfig", () => {
  it("shows loading state initially", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(new Promise(() => {})),
    );
    render(<SlackWorkspaceConfig />);
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });

  it("renders title and description", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(
        screen.getByText("Slack Workspace Configuration"),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Configure your Slack workspace tokens/),
    ).toBeInTheDocument();
  });

  it("shows Not Configured badge when not configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByTestId("workspace-status-badge")).toHaveTextContent(
        "Not Configured",
      );
    });
  });

  it("shows Connected badge and workspace name when configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            status: "connected",
            workspaceId: "T123",
            workspaceName: "My Workspace",
          }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByTestId("workspace-status-badge")).toHaveTextContent(
        "Connected",
      );
    });
    expect(screen.getByTestId("workspace-info")).toHaveTextContent(
      "My Workspace",
    );
  });

  it("renders form fields for config and refresh tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByLabelText("Access Token")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Refresh Token")).toBeInTheDocument();

    expect(screen.getByLabelText("Access Token")).toHaveAttribute(
      "type",
      "password",
    );
    expect(screen.getByLabelText("Refresh Token")).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("shows placeholder text when already configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            status: "connected",
            workspaceName: "Test",
          }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByTestId("workspace-status-badge")).toHaveTextContent(
        "Connected",
      );
    });

    const inputs = screen.getAllByPlaceholderText(
      "Leave blank to keep existing",
    );
    expect(inputs).toHaveLength(2);
  });

  it("calls PUT endpoint on save with form data", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            workspaceId: "T456",
            workspaceName: "New Workspace",
          }),
      });
    vi.stubGlobal("fetch", mockFetch);

    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByLabelText("Access Token")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Access Token"), {
      target: { value: "xoxe.xoxp-config-token" },
    });
    fireEvent.change(screen.getByLabelText("Refresh Token"), {
      target: { value: "xoxe-refresh-token" },
    });

    fireEvent.click(screen.getByText("Save Configuration"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/workspace/slack-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          configToken: "xoxe.xoxp-config-token",
          refreshToken: "xoxe-refresh-token",
        }),
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("workspace-status-badge")).toHaveTextContent(
        "Connected",
      );
    });
  });

  it("shows error on save failure", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ error: "Invalid token" }),
      });
    vi.stubGlobal("fetch", mockFetch);

    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByLabelText("Access Token")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Access Token"), {
      target: { value: "bad-token" },
    });
    fireEvent.change(screen.getByLabelText("Refresh Token"), {
      target: { value: "bad-refresh" },
    });

    fireEvent.click(screen.getByText("Save Configuration"));

    await waitFor(() => {
      expect(screen.getByTestId("workspace-error")).toHaveTextContent(
        "Invalid token",
      );
    });
  });

  it("shows generic error on network failure", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      })
      .mockRejectedValueOnce(new Error("Network error"));
    vi.stubGlobal("fetch", mockFetch);

    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByLabelText("Access Token")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Access Token"), {
      target: { value: "token" },
    });
    fireEvent.change(screen.getByLabelText("Refresh Token"), {
      target: { value: "refresh" },
    });

    fireEvent.click(screen.getByText("Save Configuration"));

    await waitFor(() => {
      expect(screen.getByTestId("workspace-error")).toHaveTextContent(
        "Failed to save workspace config",
      );
    });
  });

  it("shows saving loading state", async () => {
    let resolveSave: (value: unknown) => void;
    const savePromise = new Promise((resolve) => {
      resolveSave = resolve;
    });

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ status: "not_configured" }),
      })
      .mockReturnValueOnce(savePromise);
    vi.stubGlobal("fetch", mockFetch);

    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByLabelText("Access Token")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Access Token"), {
      target: { value: "token" },
    });
    fireEvent.change(screen.getByLabelText("Refresh Token"), {
      target: { value: "refresh" },
    });

    fireEvent.click(screen.getByText("Save Configuration"));

    await waitFor(() => {
      expect(screen.getByText("Saving...")).toBeInTheDocument();
    });

    resolveSave!({
      ok: true,
      json: () => Promise.resolve({ workspaceId: "T1", workspaceName: "WS" }),
    });

    await waitFor(() => {
      expect(screen.getByText("Update Configuration")).toBeInTheDocument();
    });
  });

  it("shows Update Configuration button when already configured", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            status: "connected",
            workspaceName: "Existing",
          }),
      }),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByText("Update Configuration")).toBeInTheDocument();
    });
  });

  it("handles failed GET status gracefully", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network error")),
    );
    render(<SlackWorkspaceConfig />);

    await waitFor(() => {
      expect(screen.getByTestId("workspace-status-badge")).toHaveTextContent(
        "Not Configured",
      );
    });
  });
});
