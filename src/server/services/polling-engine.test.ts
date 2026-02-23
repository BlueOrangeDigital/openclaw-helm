import { describe, it, expect, vi, beforeEach } from "vitest";

const mockUpsertJobScheduler = vi.fn();
const mockRemoveJobScheduler = vi.fn();
const mockAdd = vi.fn();
const mockQueueClose = vi.fn();
const mockWorkerClose = vi.fn();
const mockGetJobs = vi.fn();

vi.mock("bullmq", () => {
  return {
    Queue: vi.fn(function () {
      return {
        upsertJobScheduler: mockUpsertJobScheduler,
        removeJobScheduler: mockRemoveJobScheduler,
        add: mockAdd,
        close: mockQueueClose,
        getJobs: mockGetJobs,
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
  const mockApprovalService = {
    escalate: vi.fn(),
    findById: vi.fn(),
  };
  const mockNotificationService = {
    sendApprovalReminder: vi.fn(),
    sendApprovalEscalated: vi.fn(),
  };

  let engine: PollingEngine;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetJobs.mockResolvedValue([]);
    mockNotificationService.sendApprovalReminder.mockResolvedValue(undefined);
    mockNotificationService.sendApprovalEscalated.mockResolvedValue(undefined);
    engine = new PollingEngine(
      mockConnection,
      mockExecutor,
      mockApprovalService as never,
      undefined,
      mockNotificationService as never,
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

  describe("cancelEscalation", () => {
    it("removes matching escalation jobs from the queue", async () => {
      const mockRemove = vi.fn();
      mockGetJobs.mockResolvedValue([
        { data: { approvalId: "apr-1", type: "escalation" }, remove: mockRemove },
        { data: { approvalId: "apr-2", type: "escalation" }, remove: vi.fn() },
        { data: { agentId: "agent-1", type: "wake-up" }, remove: vi.fn() },
      ]);

      await engine.cancelEscalation("apr-1");

      expect(mockGetJobs).toHaveBeenCalledWith(["delayed", "waiting"]);
      expect(mockRemove).toHaveBeenCalled();
    });

    it("does nothing when no matching jobs exist", async () => {
      mockGetJobs.mockResolvedValue([
        { data: { approvalId: "apr-2", type: "escalation" }, remove: vi.fn() },
      ]);

      await engine.cancelEscalation("apr-1");

      // No jobs should have been removed
    });
  });

  describe("processEscalation", () => {
    // processEscalation is private, so we test it through the worker callback
    // We need to capture the worker callback and invoke it directly
    it("skips if approval is already resolved", async () => {
      mockApprovalService.findById.mockResolvedValue({
        id: "apr-1",
        status: "APPROVED",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 0,
      });

      // Get the worker callback by capturing it from the Worker constructor
      engine.startProcessing();
      const workerCallback = vi.mocked(Worker).mock.calls[0][1] as (job: never, token: never) => Promise<void>;

      await workerCallback({ data: { approvalId: "apr-1", type: "escalation" } } as never, "" as never);

      expect(mockApprovalService.escalate).not.toHaveBeenCalled();
    });

    it("sends reminder and reschedules when escalationCount < 3", async () => {
      mockApprovalService.findById.mockResolvedValue({
        id: "apr-1",
        status: "PENDING",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 0,
      });
      mockApprovalService.escalate.mockResolvedValue({
        id: "apr-1",
        status: "PENDING",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 1,
      });

      engine.startProcessing();
      const workerCallback = vi.mocked(Worker).mock.calls[0][1] as (job: never, token: never) => Promise<void>;

      await workerCallback({ data: { approvalId: "apr-1", type: "escalation" } } as never, "" as never);

      expect(mockApprovalService.escalate).toHaveBeenCalledWith("apr-1");
      expect(mockNotificationService.sendApprovalReminder).toHaveBeenCalledWith(
        "agent-1",
        "apr-1",
        "review",
        1,
      );
      expect(mockAdd).toHaveBeenCalledWith(
        "escalation-apr-1",
        { approvalId: "apr-1", type: "escalation" },
        { delay: 15 * 60 * 1000 },
      );
    });

    it("sends escalated notification and stops rescheduling at count >= 3", async () => {
      mockApprovalService.findById.mockResolvedValue({
        id: "apr-1",
        status: "PENDING",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 2,
      });
      mockApprovalService.escalate.mockResolvedValue({
        id: "apr-1",
        status: "ESCALATED",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 3,
      });

      engine.startProcessing();
      const workerCallback = vi.mocked(Worker).mock.calls[0][1] as (job: never, token: never) => Promise<void>;

      // Clear the add mock from scheduleEscalationCheck expectations
      mockAdd.mockClear();

      await workerCallback({ data: { approvalId: "apr-1", type: "escalation" } } as never, "" as never);

      expect(mockApprovalService.escalate).toHaveBeenCalledWith("apr-1");
      expect(mockNotificationService.sendApprovalEscalated).toHaveBeenCalledWith(
        "agent-1",
        "apr-1",
        "review",
      );
      // Should NOT reschedule
      expect(mockAdd).not.toHaveBeenCalled();
    });

    it("skips notification when notificationService is not provided", async () => {
      const engineWithoutNotif = new PollingEngine(
        mockConnection,
        mockExecutor,
        mockApprovalService as never,
      );

      mockApprovalService.findById.mockResolvedValue({
        id: "apr-1",
        status: "PENDING",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 0,
      });
      mockApprovalService.escalate.mockResolvedValue({
        id: "apr-1",
        status: "PENDING",
        agentInstanceId: "agent-1",
        stageName: "review",
        escalationCount: 1,
      });

      engineWithoutNotif.startProcessing();
      const workerCallback = vi.mocked(Worker).mock.calls[0][1] as (job: never, token: never) => Promise<void>;

      await workerCallback({ data: { approvalId: "apr-1", type: "escalation" } } as never, "" as never);

      expect(mockApprovalService.escalate).toHaveBeenCalled();
      expect(mockNotificationService.sendApprovalReminder).not.toHaveBeenCalled();
    });
  });
});
