import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { notificationsApi, type NotificationItem } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { enableFcmWebPush, isFcmConfigured, subscribeForegroundPush } from "../../lib/firebase-push";
import { cn, formatDateTime } from "../../lib/format";

interface NotificationBellProps {
  variant?: "default" | "ghost";
}

export function NotificationBell({ variant = "default" }: NotificationBellProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [pushStatus, setPushStatus] = useState("");
  const ref = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const rows = await notificationsApi.list();
      setItems(rows);
    } catch {
      /* ignore transient errors */
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    let cancelled = false;
    void load();
    let unsub = () => {};
    void subscribeForegroundPush(() => {
      void load();
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unsub = fn;
      }
    });
    const timer = !isFcmConfigured()
      ? window.setInterval(() => {
          void load();
        }, 30000)
      : null;
    return () => {
      cancelled = true;
      unsub();
      if (timer !== null) window.clearInterval(timer);
    };
  }, [load, user]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  if (!user) return null;

  const unreadCount = items.filter((i) => !i.is_read).length;

  async function handleTap(item: NotificationItem) {
    setOpen(false);
    if (!item.is_read) {
      notificationsApi.markRead(item.id).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
    }
    // Push onto history so Back returns to the previous screen
    navigate(item.target_route || "/");
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void load();
        }}
        aria-label="Notifications"
        className={cn(
          "relative flex h-10 w-10 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-stone hover:text-ink sm:h-9 sm:w-9",
          variant === "default" ? "border border-line bg-white" : "border border-transparent bg-transparent",
        )}
      >
        <Bell size={15} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[4.5rem] z-50 overflow-hidden rounded-2xl border border-line bg-white shadow-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="text-xs font-semibold text-ink">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
            </span>
            <div className="flex items-center gap-2">
              {isFcmConfigured() && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await enableFcmWebPush();
                    setPushStatus(res.message);
                  }}
                  className="text-[11px] font-medium text-ink-muted underline hover:text-ink"
                >
                  Enable Push
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await notificationsApi.markAllRead();
                    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                >
                  <CheckCheck size={12} /> Mark all read
                </button>
              )}
            </div>
          </div>

          {pushStatus && (
            <div className="border-b border-line bg-stone/60 px-4 py-2 text-[11px] text-ink-muted">
              {pushStatus}
            </div>
          )}

          <div className="max-h-96 divide-y divide-line overflow-y-auto">
            {items.length === 0 ? (
              <p className="p-6 text-center text-xs text-ink-muted">You&apos;re all caught up.</p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleTap(item)}
                  className={`block w-full px-4 py-3 text-left transition-colors hover:bg-stone/70 ${
                    item.is_read ? "bg-white" : "bg-amber-50/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">{item.title}</span>
                    {!item.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{item.body}</p>
                  <span className="mt-1 block text-[10px] text-ink-faint">
                    {formatDateTime(item.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="flex items-center justify-between border-t border-line bg-stone/40 px-4 py-2.5 text-xs">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="font-semibold text-ink hover:underline"
            >
              View all notifications
            </Link>
            <Link
              to="/settings"
              onClick={() => setOpen(false)}
              className="text-ink-muted hover:text-ink hover:underline"
            >
              Preferences
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
