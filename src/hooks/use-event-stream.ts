"use client";
import { useState, useEffect, useRef } from "react";
import type { AppEvent } from "@/server/services/event-emitter";

const MAX_EVENTS = 100;

export function useEventStream(channel = "all") {
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function connect() {
      // Close any existing connection before opening a new one
      eventSourceRef.current?.close();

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
          setEvents((prev) => {
            const next = [parsed, ...prev];
            return next.length > MAX_EVENTS ? next.slice(0, MAX_EVENTS) : next;
          });
        } catch {
          // Ignore malformed events
        }
      };

      es.onerror = () => {
        setIsConnected(false);
        setError("Connection lost");
        es.close();
        // Auto-reconnect after 3 seconds
        reconnectTimerRef.current = setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      // Clear pending reconnect timer to prevent orphaned connections
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    };
  }, [channel]);

  return { events, isConnected, error };
}
