"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import type { AppEvent } from "@/server/services/event-emitter";

export function useEventStream(channel = "all") {
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const connect = useCallback(() => {
    const es = new EventSource(
      `/api/events?channel=${encodeURIComponent(channel)}`
    );
    eventSourceRef.current = es;

    es.onopen = () => {
      setIsConnected(true);
      setError(null);
    };

    es.onmessage = (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as AppEvent;
        setEvents((prev) => [parsed, ...prev]);
      } catch {
        // Ignore malformed events
      }
    };

    es.onerror = () => {
      setIsConnected(false);
      setError("Connection lost");
      es.close();
      // Auto-reconnect after 3 seconds
      setTimeout(connect, 3000);
    };
  }, [channel]);

  useEffect(() => {
    connect();
    return () => {
      eventSourceRef.current?.close();
    };
  }, [connect]);

  return { events, isConnected, error };
}
