import { describe, it, expect, vi } from "vitest";
import { EventEmitterService } from "./event-emitter";
import type { AppEvent } from "./event-emitter";

function makeEvent(overrides: Partial<AppEvent> = {}): AppEvent {
  return {
    type: "agent_state_change",
    data: { agentId: "a1" },
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

describe("EventEmitterService", () => {
  it("emit sends to channel subscribers", () => {
    const emitter = new EventEmitterService();
    const cb = vi.fn();
    emitter.subscribe("agents", cb);

    const event = makeEvent();
    emitter.emit("agents", event);

    expect(cb).toHaveBeenCalledWith(event);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("emit also sends to 'all' subscribers", () => {
    const emitter = new EventEmitterService();
    const allCb = vi.fn();
    emitter.subscribe("all", allCb);

    const event = makeEvent();
    emitter.emit("agents", event);

    expect(allCb).toHaveBeenCalledWith(event);
    expect(allCb).toHaveBeenCalledTimes(1);
  });

  it("emit to 'all' channel does not double-fire 'all' subscribers", () => {
    const emitter = new EventEmitterService();
    const allCb = vi.fn();
    emitter.subscribe("all", allCb);

    const event = makeEvent();
    emitter.emit("all", event);

    expect(allCb).toHaveBeenCalledTimes(1);
  });

  it("subscribe returns unsubscribe function that works", () => {
    const emitter = new EventEmitterService();
    const cb = vi.fn();
    const unsubscribe = emitter.subscribe("agents", cb);

    emitter.emit("agents", makeEvent());
    expect(cb).toHaveBeenCalledTimes(1);

    unsubscribe();

    emitter.emit("agents", makeEvent());
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("unsubscribe cleans up empty channel sets", () => {
    const emitter = new EventEmitterService();
    const cb = vi.fn();
    const unsubscribe = emitter.subscribe("agents", cb);

    unsubscribe();

    // Emitting should be a no-op with no listeners
    emitter.emit("agents", makeEvent());
    expect(cb).not.toHaveBeenCalled();
  });

  it("multiple subscribers on same channel all receive events", () => {
    const emitter = new EventEmitterService();
    const cb1 = vi.fn();
    const cb2 = vi.fn();
    const cb3 = vi.fn();
    emitter.subscribe("agents", cb1);
    emitter.subscribe("agents", cb2);
    emitter.subscribe("agents", cb3);

    const event = makeEvent();
    emitter.emit("agents", event);

    expect(cb1).toHaveBeenCalledWith(event);
    expect(cb2).toHaveBeenCalledWith(event);
    expect(cb3).toHaveBeenCalledWith(event);
  });

  it("emit to channel with no subscribers is a no-op", () => {
    const emitter = new EventEmitterService();
    // Should not throw
    expect(() => emitter.emit("nonexistent", makeEvent())).not.toThrow();
  });
});
