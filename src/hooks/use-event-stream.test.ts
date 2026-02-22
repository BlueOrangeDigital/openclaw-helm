// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useEventStream } from "./use-event-stream";

type EventSourceHandler = ((event: MessageEvent) => void) | null;
type OpenHandler = ((event: Event) => void) | null;
type ErrorHandler = ((event: Event) => void) | null;

class MockEventSource {
  url: string;
  onopen: OpenHandler = null;
  onmessage: EventSourceHandler = null;
  onerror: ErrorHandler = null;
  close = vi.fn();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  static instances: MockEventSource[] = [];
  static clear() {
    MockEventSource.instances = [];
  }
}

describe("useEventStream", () => {
  beforeEach(() => {
    MockEventSource.clear();
    vi.stubGlobal("EventSource", MockEventSource);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("creates EventSource with correct URL", () => {
    renderHook(() => useEventStream("agents"));

    expect(MockEventSource.instances).toHaveLength(1);
    expect(MockEventSource.instances[0].url).toBe(
      "/api/events?channel=agents"
    );
  });

  it("defaults channel to 'all'", () => {
    renderHook(() => useEventStream());

    expect(MockEventSource.instances[0].url).toBe("/api/events?channel=all");
  });

  it("updates isConnected on open", () => {
    const { result } = renderHook(() => useEventStream());

    expect(result.current.isConnected).toBe(false);

    act(() => {
      MockEventSource.instances[0].onopen?.(new Event("open"));
    });

    expect(result.current.isConnected).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it("parses events and prepends to state", () => {
    const { result } = renderHook(() => useEventStream());

    const event1 = {
      type: "agent_state_change",
      data: { agentId: "a1" },
      timestamp: "2026-01-01T00:00:00.000Z",
    };
    const event2 = {
      type: "new_activity",
      data: { activityId: "b1" },
      timestamp: "2026-01-01T00:01:00.000Z",
    };

    act(() => {
      MockEventSource.instances[0].onmessage?.(
        new MessageEvent("message", { data: JSON.stringify(event1) })
      );
    });

    expect(result.current.events).toHaveLength(1);
    expect(result.current.events[0]).toEqual(event1);

    act(() => {
      MockEventSource.instances[0].onmessage?.(
        new MessageEvent("message", { data: JSON.stringify(event2) })
      );
    });

    expect(result.current.events).toHaveLength(2);
    expect(result.current.events[0]).toEqual(event2);
    expect(result.current.events[1]).toEqual(event1);
  });

  it("handles errors and sets error state", () => {
    const { result } = renderHook(() => useEventStream());

    act(() => {
      MockEventSource.instances[0].onopen?.(new Event("open"));
    });
    expect(result.current.isConnected).toBe(true);

    act(() => {
      MockEventSource.instances[0].onerror?.(new Event("error"));
    });

    expect(result.current.isConnected).toBe(false);
    expect(result.current.error).toBe("Connection lost");
    expect(MockEventSource.instances[0].close).toHaveBeenCalled();
  });

  it("auto-reconnects after error with 3s delay", () => {
    renderHook(() => useEventStream());

    expect(MockEventSource.instances).toHaveLength(1);

    act(() => {
      MockEventSource.instances[0].onerror?.(new Event("error"));
    });

    expect(MockEventSource.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(MockEventSource.instances).toHaveLength(2);
  });

  it("cleans up on unmount", () => {
    const { unmount } = renderHook(() => useEventStream());

    const instance = MockEventSource.instances[0];
    unmount();

    expect(instance.close).toHaveBeenCalled();
  });

  it("caps events at 100 (MAX_EVENTS)", () => {
    const { result } = renderHook(() => useEventStream());

    act(() => {
      const es = MockEventSource.instances[0];
      for (let i = 0; i < 120; i++) {
        es.onmessage?.(
          new MessageEvent("message", {
            data: JSON.stringify({
              type: "test",
              data: { index: i },
              timestamp: `2026-01-01T00:00:${String(i).padStart(2, "0")}.000Z`,
            }),
          })
        );
      }
    });

    expect(result.current.events).toHaveLength(100);
    // Most recent event should be first
    expect(result.current.events[0].data).toEqual({ index: 119 });
  });

  it("cancels pending reconnect timer on unmount", () => {
    const { unmount } = renderHook(() => useEventStream());

    // Trigger an error to schedule a reconnect
    act(() => {
      MockEventSource.instances[0].onerror?.(new Event("error"));
    });

    // Unmount before the reconnect timer fires
    unmount();

    // Advance timers — reconnect should NOT create a new EventSource
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    // Only the original instance should exist (no reconnect after unmount)
    expect(MockEventSource.instances).toHaveLength(1);
  });
});
