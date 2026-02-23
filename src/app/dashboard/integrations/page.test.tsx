// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import IntegrationsPage from "./page";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({
    user: { id: "user_1", email: "test@test.com", role: "OWNER" },
  }),
}));

const mockFindMany = vi.fn().mockResolvedValue([]);
const mockFindFirst = vi.fn().mockResolvedValue(null);

vi.mock("@/server/db/client", () => ({
  prisma: {
    integrationCredential: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
    account: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
    },
  },
}));

// Mock IntegrationCard to avoid its internal complexity
vi.mock("@/components/integration-card", () => ({
  IntegrationCard: (props: {
    name: string;
    displayName: string;
    status: string;
    hasCredentials: boolean;
    isGoogleManaged: boolean;
  }) => (
    <div data-testid={`card-${props.name}`}>
      <span data-testid={`name-${props.name}`}>{props.displayName}</span>
      <span data-testid={`status-${props.name}`}>{props.status}</span>
      <span data-testid={`has-creds-${props.name}`}>
        {String(props.hasCredentials)}
      </span>
      <span data-testid={`google-${props.name}`}>
        {String(props.isGoogleManaged)}
      </span>
    </div>
  ),
}));

describe("IntegrationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    mockFindFirst.mockResolvedValue(null);
  });

  it("renders all 11 integration cards", async () => {
    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByTestId("card-slack")).toBeDefined();
    expect(screen.getByTestId("card-apollo")).toBeDefined();
    expect(screen.getByTestId("card-hubspot")).toBeDefined();
    expect(screen.getByTestId("card-google")).toBeDefined();
    expect(screen.getByTestId("card-google-analytics")).toBeDefined();
    expect(screen.getByTestId("card-asana")).toBeDefined();
    expect(screen.getByTestId("card-claude-code")).toBeDefined();
    expect(screen.getByTestId("card-web-research")).toBeDefined();
    expect(screen.getByTestId("card-luma")).toBeDefined();
    expect(screen.getByTestId("card-zest")).toBeDefined();
    expect(screen.getByTestId("card-sanity")).toBeDefined();
  });

  it("shows NOT_CONFIGURED for all integrations when no data exists", async () => {
    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByTestId("status-slack").textContent).toBe(
      "NOT_CONFIGURED",
    );
    expect(screen.getByTestId("status-google").textContent).toBe(
      "NOT_CONFIGURED",
    );
  });

  it("shows CONNECTED for Google integrations when Account has tokens", async () => {
    mockFindFirst.mockResolvedValue({ access_token: "google-token-123" });

    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByTestId("status-google").textContent).toBe("CONNECTED");
    expect(screen.getByTestId("status-google-analytics").textContent).toBe(
      "CONNECTED",
    );
    expect(screen.getByTestId("has-creds-google").textContent).toBe("true");
  });

  it("shows status from IntegrationCredential table for API-key integrations", async () => {
    mockFindMany.mockResolvedValue([
      {
        integration: "slack",
        status: "CONNECTED",
        lastCheckedAt: new Date("2026-01-01"),
      },
      {
        integration: "apollo",
        status: "FAILED",
        lastCheckedAt: new Date("2026-01-02"),
      },
    ]);

    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByTestId("status-slack").textContent).toBe("CONNECTED");
    expect(screen.getByTestId("status-apollo").textContent).toBe("FAILED");
    expect(screen.getByTestId("has-creds-slack").textContent).toBe("true");
    expect(screen.getByTestId("has-creds-apollo").textContent).toBe("true");
  });

  it("marks Google integrations as google-managed", async () => {
    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByTestId("google-google").textContent).toBe("true");
    expect(screen.getByTestId("google-google-analytics").textContent).toBe(
      "true",
    );
    expect(screen.getByTestId("google-slack").textContent).toBe("false");
  });

  it("renders the page heading", async () => {
    const page = await IntegrationsPage();
    render(page);

    expect(screen.getByText("Integrations")).toBeDefined();
  });
});
