import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState, GlassBentoCard, PageHeader } from "../../components/ui";
import { InquiryChatPane, InquiryThreadList } from "../../features/messages";
import { inquiriesApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import type { InquiryMessage, InquiryThread } from "../../types";

export function MessagesPage() {
  const { user } = useAuth();
  const isAdvertiser = user?.role === "agent" || user?.role === "landlord";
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
    <div className="space-y-4 sm:space-y-6">
      <PageHeader title="Messages" description="Conversations about listings, offers and viewings." />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {!loading && threads.length === 0 ? (
        <EmptyState
          variant="messages"
          title={isAdvertiser ? "No buyer inquiries yet" : "No conversations yet"}
          description={
            isAdvertiser
              ? "Messages from interested tenants and buyers about your live listings will appear here."
              : "Ask a question on any listing to start a direct chat with the host or agent."
          }
          action={
            <Link
              to={isAdvertiser ? "/studio/properties" : "/properties"}
              className="btn-primary min-h-11 px-5 py-2.5 text-xs"
            >
              {isAdvertiser ? "Manage My Listings" : "Browse Properties"}
            </Link>
          }
          secondaryAction={
            <Link
              to={isAdvertiser ? "/studio/properties/new" : "/account"}
              className="btn-tertiary min-h-11 px-4 py-2.5 text-xs"
            >
              {isAdvertiser ? "New Listing Draft" : "My Portal"}
            </Link>
          }
        />
      ) : (
        <GlassBentoCard className="overflow-hidden p-0">
          <div className="grid md:grid-cols-12">
            <div
              className={`min-w-0 border-b border-line md:col-span-4 md:block md:border-r md:border-b-0 ${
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
            <div className={`min-w-0 md:col-span-8 md:block ${mobileShowChat ? "block" : "hidden"}`}>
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
      )}
    </div>
  );
}
