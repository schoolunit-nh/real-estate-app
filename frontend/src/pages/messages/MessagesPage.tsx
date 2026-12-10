import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { GlassBentoCard } from "../../components/ui";
import { InquiryChatPane, InquiryThreadList } from "../../features/messages";
import { inquiriesApi } from "../../lib/api";
import type { InquiryMessage, InquiryThread } from "../../types";

export function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [threads, setThreads] = useState<InquiryThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mobileShowChat, setMobileShowChat] = useState(Boolean(searchParams.get("thread")));
  const selectedId = searchParams.get("thread") || threads[0]?.id || null;

  const loadThreads = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const rows = await inquiriesApi.listThreads();
      setThreads(rows);
      setError("");
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Could not load inquiry threads");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads(false);
    const onFocus = () => void loadThreads(true);
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => void loadThreads(true), 20000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [loadThreads]);

  const handleMessage = useCallback((msg: InquiryMessage) => {
    setThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === msg.thread_id);
      if (idx === -1) {
        void loadThreads(true);
        return prev;
      }
      const updated: InquiryThread = {
        ...prev[idx],
        last_message: msg.content,
        updated_at: msg.sent_at,
        unread_count: 0,
      };
      return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  }, [loadThreads]);

  const activeThread = threads.find((t) => t.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Property Inquiries</h1>
        <p className="text-sm text-ink-muted">
          Live WebSocket messaging between Buyers/Tenants, Agents, and Landlords.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      <GlassBentoCard className="overflow-hidden p-0">
        <div className="grid md:grid-cols-12">
          <div
            className={`border-b border-line md:col-span-4 md:block md:border-r md:border-b-0 ${
              mobileShowChat ? "hidden" : "block"
            }`}
          >
            {loading ? (
              <p className="p-6 text-xs text-ink-muted">Loading conversations...</p>
            ) : (
              <InquiryThreadList
                threads={threads}
                selectedId={selectedId}
                onSelect={(id) => {
                  setThreads((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, unread_count: 0 } : t)),
                  );
                  setSearchParams({ thread: id });
                  setMobileShowChat(true);
                }}
              />
            )}
          </div>
          <div className={`md:col-span-8 md:block ${mobileShowChat ? "block" : "hidden"}`}>
            <div className="flex items-center gap-2 border-b border-line bg-stone/60 px-4 py-2.5 md:hidden">
              <button
                type="button"
                onClick={() => setMobileShowChat(false)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink"
              >
                <ArrowLeft size={14} /> All Inquiries
              </button>
            </div>
            <InquiryChatPane thread={activeThread} onMessage={handleMessage} />
          </div>
        </div>
      </GlassBentoCard>
    </div>
  );
}
