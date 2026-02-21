import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Hoist mocks so they're available before module imports
const { mockAuth, mockTransition, mockResolve } = vi.hoisted(() => {
  return { mockAuth: vi.fn(), mockTransition: vi.fn(), mockResolve: vi.fn() };
});

vi.mock("next-auth", () => {
  return {
    default: vi.fn(() => ({
      handlers: { GET: vi.fn(), POST: vi.fn() },
      auth: mockAuth,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })),
  };
});

vi.mock("next-auth/providers/google", () => ({
  default: vi.fn(() => ({ id: "google", name: "Google" })),
}));

vi.mock("@auth/prisma-adapter", () => ({
  PrismaAdapter: vi.fn(() => ({})),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: {
      findMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    workflowTemplate: { update: vi.fn() },
    workflowSkill: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@/server/services/workflow-definition-resolver", () => ({
  WorkflowDefinitionResolver: class {
    resolve = mockResolve;
  },
}));

vi.mock("@/server/services/agent-lifecycle", () => ({
  AgentLifecycleService: class {
    transition = mockTransition;
  },
}));

import { GET, POST } from "./route";
import {
  GET as GET_BY_ID,
  PATCH,
} from "./[id]/route";
import { prisma } from "@/server/db/client";

const adminSession = {
  user: { id: "u1", name: "Admin", email: "admin@blueorangedigital.com", role: "ADMIN" },
};

const ownerSession = {
  user: { id: "u2", name: "Owner", email: "owner@blueorangedigital.com", role: "OWNER" },
};

const mockAgent = {
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wt_1",
  workflowVersion: 1,
  state: "CREATED",
  currentStage: null,
  stageContext: {},
  costBudget: 10.0,
  costSpent: 0.0,
  pollingIntervalMin: 30,
  lastActivityAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  persona: {
    id: "persona_1",
    ownerUserId: "u2",
    name: "Scout",
  },
  workflowTemplate: {
    id: "wt_1",
    name: "ABM BDR",
  },
};

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/agents", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("GET /api/agents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns all agents for ADMIN", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValueOnce([mockAgent] as never);

    const response = await GET();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toHaveLength(1);
    expect(vi.mocked(prisma.agentInstance.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it("returns only owned agents for OWNER", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValueOnce([mockAgent] as never);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(vi.mocked(prisma.agentInstance.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { persona: { ownerUserId: "u2" } },
      }),
    );
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await GET();
    expect(response.status).toBe(401);
  });
});

describe("POST /api/agents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates an agent with valid data", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    mockResolve.mockResolvedValueOnce([]);
    vi.mocked(prisma.agentInstance.create).mockResolvedValueOnce(mockAgent as never);

    const request = makeRequest({
      personaId: "persona_1",
      workflowTemplateId: "wt_1",
      workflowVersion: 1,
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    const data = await response.json();
    expect(data.id).toBe("agent_1");
  });

  it("snapshots resolved stages into workflowTemplate on launch", async () => {
    const resolvedStages = [
      {
        name: "Research",
        description: "Research stage",
        tools: ["web-research.search"],
        promptTemplate: "Do research",
        transitions: { onComplete: null, onReject: "Research" },
      },
    ];
    mockAuth.mockResolvedValueOnce(adminSession);
    mockResolve.mockResolvedValueOnce(resolvedStages);
    vi.mocked(prisma.workflowTemplate.update).mockResolvedValueOnce({} as never);
    vi.mocked(prisma.agentInstance.create).mockResolvedValueOnce(mockAgent as never);

    const request = makeRequest({
      personaId: "persona_1",
      workflowTemplateId: "wt_1",
      workflowVersion: 1,
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    expect(mockResolve).toHaveBeenCalledWith("wt_1");
    expect(vi.mocked(prisma.workflowTemplate.update)).toHaveBeenCalledWith({
      where: { id: "wt_1" },
      data: { stageDefinitions: resolvedStages },
    });
  });

  it("returns 400 for invalid data", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);

    const request = makeRequest({
      // missing required fields
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Validation error");
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = makeRequest({
      personaId: "persona_1",
      workflowTemplateId: "wt_1",
      workflowVersion: 1,
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });
});

describe("GET /api/agents/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns agent detail for ADMIN", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
      approvalRequests: [],
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.id).toBe("agent_1");
  });

  it("returns 404 for non-existent agent", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/agents/missing");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when OWNER accesses another user's agent", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
      persona: { ...mockAgent.persona, ownerUserId: "other_user" },
      approvalRequests: [],
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("allows OWNER to access their own agent", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
      approvalRequests: [],
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/agents/agent_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/agents/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("transitions agent state", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    mockTransition.mockResolvedValueOnce({
      ...mockAgent,
      state: "RUNNING",
    });

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ state: "RUNNING" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
    expect(mockTransition).toHaveBeenCalledWith("agent_1", "RUNNING", "u1");
  });

  it("returns 400 for invalid state", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ state: "INVALID" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(400);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ state: "RUNNING" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/agents/[id] — threshold updates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("accepts costBudget, costWarningThreshold, costPauseThreshold", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValueOnce({
      ...mockAgent,
      costBudget: 25.0,
      costWarningThreshold: 80,
      costPauseThreshold: 120,
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({
        costBudget: 25.0,
        costWarningThreshold: 80,
        costPauseThreshold: 120,
      }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.costBudget).toBe(25.0);
    expect(data.costWarningThreshold).toBe(80);
    expect(data.costPauseThreshold).toBe(120);
    expect(vi.mocked(prisma.agentInstance.update)).toHaveBeenCalledWith({
      where: { id: "agent_1" },
      data: {
        costBudget: 25.0,
        costWarningNotifiedAt: null,
        costWarningThreshold: 80,
        costPauseThreshold: 120,
      },
    });
  });

  it("clears costWarningNotifiedAt when costBudget is updated", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValueOnce({
      ...mockAgent,
      costBudget: 50.0,
      costWarningNotifiedAt: null,
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ costBudget: 50.0 }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
    expect(vi.mocked(prisma.agentInstance.update)).toHaveBeenCalledWith({
      where: { id: "agent_1" },
      data: {
        costBudget: 50.0,
        costWarningNotifiedAt: null,
      },
    });
  });

  it("rejects invalid threshold values (costWarningThreshold: 0 → 400)", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ costWarningThreshold: 0 }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Validation error");
  });

  it("allows OWNER to update thresholds on own agent", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValueOnce({
      ...mockAgent,
      persona: { ...mockAgent.persona, ownerUserId: "u2" },
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValueOnce({
      ...mockAgent,
      costBudget: 20.0,
    } as never);

    const request = new NextRequest("http://localhost/api/agents/agent_1", {
      method: "PATCH",
      body: JSON.stringify({ costBudget: 20.0 }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "agent_1" }),
    });
    expect(response.status).toBe(200);
    expect(vi.mocked(prisma.agentInstance.update)).toHaveBeenCalledWith({
      where: { id: "agent_1" },
      data: {
        costBudget: 20.0,
        costWarningNotifiedAt: null,
      },
    });
  });
});
