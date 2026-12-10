import { useEffect, useRef, useState } from "react";
import { Send, Wifi, WifiOff } from "lucide-react";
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
      <div className="flex h-full items-center justify-center p-8 text-sm text-ink-muted">
        Select an inquiry conversation to start messaging.
      </div>
    );
  }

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
    <div className="flex h-[560px] flex-col">
      <header className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            {thread.property?.title ?? thread.subject}
          </h3>
          <p className="text-xs text-ink-muted">
            {thread.customer?.name} · {thread.partner?.name}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
            connected ? "bg-emerald-50 text-emerald-700" : "bg-stone text-ink-faint",
          )}
        >
          {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
          {connected ? "Live" : "REST"}
        </span>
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
