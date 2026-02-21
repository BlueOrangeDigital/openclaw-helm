import { describe, it, expect, vi, beforeEach } from "vitest";

const mockUpsertJobScheduler = vi.fn();
const mockRemoveJobScheduler = vi.fn();
const mockAdd = vi.fn();
const mockQueueClose = vi.fn();
const mockWorkerClose = vi.fn();

vi.mock("bullmq", () => {
  return {
    Queue: vi.fn(function () {
      return {
        upsertJobScheduler: mockUpsertJobScheduler,
        removeJobScheduler: mockRemoveJobScheduler,
        add: mockAdd,
        close: mockQueueClose,
      };
    }),
    Worker: vi.fn(function () {
      return {
        close: mockWorkerClose,
      };
    }),
  };
});

import { Queue, Worker } from "bullmq";
import { PollingEngine } from "./polling-engine";

describe("PollingEngine", () => {
  const mockConnection = {} as never;
  const mockExecutor = { execute: vi.fn() } as never;
  const mockApprovalService = { escalate: vi.fn() } as never;

  let engine: PollingEngine;

  beforeEach(() => {
    vi.clearAllMocks();
    engine = new PollingEngine(
      mockConnection,
      mockExecutor,
      mockApprovalService,
    );
  });

  it("creates a Queue on construction", () => {
    expect(Queue).toHaveBeenCalledWith("agent-wake-ups", {
      connection: mockConnection,
    });
  });

  it("scheduleAgent calls queue.upsertJobScheduler with correct params", async () => {
    await engine.scheduleAgent("agent-1", 5);

    expect(mockUpsertJobScheduler).toHaveBeenCalledWith(
      "agent-agent-1",
      { every: 5 * 60 * 1000 },
      { name: "wake-agent-1", data: { agentId: "agent-1", type: "wake-up" } },
    );
  });

  it("cancelAgent calls queue.removeJobScheduler", async () => {
    await engine.cancelAgent("agent-2");

    expect(mockRemoveJobScheduler).toHaveBeenCalledWith("agent-agent-2");
  });

  it("scheduleEscalationCheck calls queue.add with delay", async () => {
    await engine.scheduleEscalationCheck("approval-1", 60000);

    expect(mockAdd).toHaveBeenCalledWith(
      "escalation-approval-1",
      { approvalId: "approval-1", type: "escalation" },
      { delay: 60000 },
    );
  });

  it("startProcessing creates a Worker", () => {
    engine.startProcessing();

    expect(Worker).toHaveBeenCalledWith(
      "agent-wake-ups",
      expect.any(Function),
      { connection: mockConnection },
    );
  });

  it("close cleans up worker and queue", async () => {
    engine.startProcessing();

    await engine.close();

    expect(mockWorkerClose).toHaveBeenCalled();
    expect(mockQueueClose).toHaveBeenCalled();
  });

  it("close works when no worker is running", async () => {
    await engine.close();

    expect(mockQueueClose).toHaveBeenCalled();
    expect(mockWorkerClose).not.toHaveBeenCalled();
  });

  it("stopProcessing closes worker and sets it to null", async () => {
    engine.startProcessing();

    await engine.stopProcessing();

    expect(mockWorkerClose).toHaveBeenCalled();

    // Reset to verify second stop is a no-op
    mockWorkerClose.mockClear();

    await engine.stopProcessing();
    expect(mockWorkerClose).not.toHaveBeenCalled();
  });
});
