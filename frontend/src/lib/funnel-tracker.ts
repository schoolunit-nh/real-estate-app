import { getToken } from "./api/client";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8001";
const SESSION_KEY_STORAGE = "jajarent.funnel_session";
const FLUSH_DELAY_MS = 1400;
const MAX_BATCH = 20;

interface QueuedEvent {
  property_id: string;
  event_type: "impression" | "click" | "view";
  source: string;
  session_key: string;
}

const seenImpressions = new Set<string>();
let queue: QueuedEvent[] = [];
let flushTimer: number | null = null;
let listenersBound = false;

function getSessionKey(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY_STORAGE);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY_STORAGE, generated);
    return generated;
  } catch {
    return "sess-ephemeral";
  }
}

export function flushFunnelEvents(useKeepalive = false): void {
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (queue.length === 0) return;

  const batch = queue.splice(0, MAX_BATCH);
  const token = getToken();
  try {
    void fetch(`${API_BASE}/api/analytics/events`, {
      method: "POST",
      keepalive: useKeepalive,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ events: batch }),
    }).catch(() => {});
  } catch {
    /* ignore tracking transport errors */
  }

  if (queue.length > 0) {
    flushTimer = window.setTimeout(() => flushFunnelEvents(false), 300);
  }
}

function bindLifecycleFlush(): void {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushFunnelEvents(true);
  });
  window.addEventListener("pagehide", () => flushFunnelEvents(true));
}

export function trackPropertyImpression(propertyId: string, source = "feed"): void {
  if (!propertyId || typeof window === "undefined") return;
  const dedupeKey = `${propertyId}:${source}`;
  if (seenImpressions.has(dedupeKey)) return;
  seenImpressions.add(dedupeKey);

  bindLifecycleFlush();
  queue.push({
    property_id: propertyId,
    event_type: "impression",
    source,
    session_key: getSessionKey(),
  });

  if (queue.length >= MAX_BATCH) {
    flushFunnelEvents(false);
  } else if (flushTimer === null) {
    flushTimer = window.setTimeout(() => flushFunnelEvents(false), FLUSH_DELAY_MS);
  }
}

export function trackPropertyClick(propertyId: string, source = "feed"): void {
  if (!propertyId || typeof window === "undefined") return;
  bindLifecycleFlush();
  queue.push({
    property_id: propertyId,
    event_type: "click",
    source,
    session_key: getSessionKey(),
  });
  flushFunnelEvents(true);
}
