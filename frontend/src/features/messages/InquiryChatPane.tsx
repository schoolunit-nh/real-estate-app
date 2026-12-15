import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Send, Wifi, WifiOff } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "../../components/ui";
import { useInquirySocket } from "../../hooks/useInquirySocket";
import { useAuth } from "../../lib/auth-context";
import { cn, formatDateTime } from "../../lib/format";
import type { InquiryMessage, InquiryThread } from "../../types";

interface InquiryChatPaneProps {
  thread: InquiryThread | null;
  onMessage?: (msg: InquiryMessage) => void;
}

export function InquiryChatPane({ thread, onMessage }: InquiryChatPaneProps) {
  const { user } = useAuth();
  const { messages, loading, error: loadError, connected, sendMessage } = useInquirySocket(
    thread?.id ?? null,
    onMessage,
  );
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setError("");
    setDraft("");
  }, [thread?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, thread?.id]);

  if (!thread) {
    return (
      <div className="flex h-full min-h-[360px] items-center justify-center p-6">
        <EmptyState
          compact
          variant="messages"
          title="Select a conversation"
          description="Choose a thread from the left to read messages and reply."
          className="border-0"
        />
      </div>
    );
  }

  const isAdvertiser = user?.role === "agent" || user?.role === "landlord";

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    const text = draft;
    setError("");
    setSending(true);
    try {
      await sendMessage(text);
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  }

  const displayError = error || loadError;

  return (
    <div className="flex h-[calc(100dvh-16rem)] min-h-[380px] max-h-[620px] flex-col md:h-[560px] md:max-h-none">
      <header className="flex flex-col items-start gap-2.5 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          {thread.property?.slug ? (
            <Link
              to={`/properties/${thread.property.slug}`}
              className="inline-flex items-center gap-1 truncate text-sm font-semibold text-ink hover:text-brand hover:underline"
            >
              <span className="truncate">{thread.property.title}</span>
              <ArrowUpRight size={13} className="shrink-0" />
            </Link>
          ) : (
            <h3 className="truncate text-sm font-semibold text-ink">
              {thread.property?.title ?? thread.subject}
            </h3>
          )}
          <p className="truncate text-xs text-ink-muted">
            {thread.customer?.name} · {thread.partner?.name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {thread.property?.slug && (
            <Link
              to={`/properties/${thread.property.slug}`}
              className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-stone"
            >
              View Listing
            </Link>
          )}
          <Link
            to={isAdvertiser ? "/studio/deals" : "/account"}
            className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-stone"
          >
            {isAdvertiser ? "Manage Deals" : "My Portal"}
          </Link>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
              connected ? "bg-emerald-50 text-emerald-700" : "bg-stone text-ink-faint",
            )}
          >
            {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
            {connected ? "Live" : "Synced"}
          </span>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-5">
        {loading ? (
          <p className="text-xs text-ink-muted">Loading conversation...</p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-ink-muted">No messages yet. Say hello to start the conversation.</p>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === user?.id;
            return (
              <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                <span className="mb-1 text-[10px] text-ink-faint">
                  {m.sender_name} · {m.sender_role}
                </span>
                <div
                  className={cn(
                    "max-w-md rounded-2xl px-4 py-2.5 text-sm break-words whitespace-pre-wrap",
                    mine ? "bg-ink text-white" : "border border-line bg-stone text-ink",
                  )}
                >
                  {m.content}
                </div>
                <span className="mt-1 font-mono text-[10px] text-ink-faint">
                  {formatDateTime(m.sent_at)}
                </span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {displayError && (
        <div className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {displayError}
        </div>
      )}

      <form onSubmit={handleSend} className="border-t border-line p-4">
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={4000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a message about title docs, inspection, or offer..."
            className="flex-1 rounded-full border border-line bg-white px-4 py-2.5 text-sm text-ink"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <Send size={14} /> {sending ? "Sending..." : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
