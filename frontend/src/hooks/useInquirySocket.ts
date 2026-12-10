import { useCallback, useEffect, useRef, useState } from "react";
import { inquiriesApi } from "../lib/api";
import type { InquiryMessage } from "../types";

export function useInquirySocket(
  threadId: string | null,
  onMessage?: (msg: InquiryMessage) => void,
) {
  const [messages, setMessages] = useState<InquiryMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    setMessages([]);
    setError("");
    if (!threadId) {
      return;
    }

    let active = true;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    setLoading(true);
    inquiriesApi
      .listMessages(threadId)
      .then((rows) => {
        if (!active) return;
        setMessages((prev) => {
          const seen = new Set(rows.map((r) => r.id));
          const extra = prev.filter((m) => m.thread_id === threadId && !seen.has(m.id));
          return [...rows, ...extra];
        });
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load messages");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    async function connectSocket() {
      if (!active || !threadId) return;
      let ticket: string | undefined;
      try {
        const res = await inquiriesApi.getWsTicket(threadId);
        ticket = res.ticket;
      } catch {
        ticket = undefined;
      }
      if (!active || !threadId) return;

      const ws = new WebSocket(inquiriesApi.socketUrl(threadId, ticket));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        attempt = 0;
        setConnected(true);
      };
      ws.onclose = (evt) => {
        if (!active) return;
        setConnected(false);
        wsRef.current = null;
        if (evt.code === 4401 || evt.code === 4403 || evt.code === 4404) {
          return;
        }
        const delay = Math.min(15000, 1000 * 2 ** Math.min(attempt, 4));
        attempt += 1;
        reconnectTimer = window.setTimeout(() => {
          void connectSocket();
        }, delay);
      };
      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(evt.data) as InquiryMessage & { error?: string };
          if (parsed.error) {
            setError(parsed.error);
            return;
          }
          if (!parsed.id || parsed.thread_id !== threadId) return;
          setMessages((prev) => (prev.some((m) => m.id === parsed.id) ? prev : [...prev, parsed]));
          onMessageRef.current?.(parsed);
          inquiriesApi.markRead(threadId).catch(() => {});
        } catch {
          /* ignore malformed frame */
        }
      };
    }

    void connectSocket();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [threadId]);

  const sendMessage = useCallback(
    async (content: string) => {
      if (!threadId || !content.trim()) return;
      const trimmed = content.trim();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ content: trimmed }));
        return;
      }
      const created = await inquiriesApi.sendMessage(threadId, trimmed);
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      onMessageRef.current?.(created);
    },
    [threadId],
  );

  return {
    messages: threadId ? messages : [],
    loading,
    error,
    connected: threadId ? connected : false,
    sendMessage,
  };
}
