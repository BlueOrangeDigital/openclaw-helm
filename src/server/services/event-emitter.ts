export type EventType =
  | "agent_state_change"
  | "new_activity"
  | "approval_created"
  | "cost_alert";

export interface AppEvent {
  type: EventType;
  data: Record<string, unknown>;
  timestamp: string;
}

type EventCallback = (event: AppEvent) => void;

class EventEmitterService {
  private listeners = new Map<string, Set<EventCallback>>();

  emit(channel: string, event: AppEvent): void {
    const channelListeners = this.listeners.get(channel);
    if (channelListeners) {
      for (const callback of channelListeners) {
        callback(event);
      }
    }
    // Also emit to "all" channel
    if (channel !== "all") {
      const allListeners = this.listeners.get("all");
      if (allListeners) {
        for (const callback of allListeners) {
          callback(event);
        }
      }
    }
  }

  subscribe(channel: string, callback: EventCallback): () => void {
    if (!this.listeners.has(channel)) {
      this.listeners.set(channel, new Set());
    }
    this.listeners.get(channel)!.add(callback);

    return () => {
      const set = this.listeners.get(channel);
      if (set) {
        set.delete(callback);
        if (set.size === 0) this.listeners.delete(channel);
      }
    };
  }
}

// Singleton
export const eventEmitter = new EventEmitterService();
export { EventEmitterService };
