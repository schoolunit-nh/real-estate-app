import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Settings } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { EmptyState, GlassBentoCard, PageHeader, PaginationBar } from "../../components/ui";
import { notificationsApi, type NotificationItem } from "../../lib/api";
import { cn, formatDateTime } from "../../lib/format";

const PAGE_SIZE = 10;

export function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [knownCategories, setKnownCategories] = useState<string[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchNotifications = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError("");
      try {
        const rows = await notificationsApi.list({
          unreadOnly,
          category: categoryFilter !== "all" ? categoryFilter : undefined,
          limit: PAGE_SIZE + 1,
          offset: (targetPage - 1) * PAGE_SIZE,
        });
        setHasNext(rows.length > PAGE_SIZE);
        const pageRows = rows.slice(0, PAGE_SIZE);
        setItems(pageRows);
        setKnownCategories((prev) => {
          const next = new Set(prev);
          pageRows.forEach((n) => {
            if (n.category) next.add(n.category);
          });
          return Array.from(next).sort();
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load notifications.");
      } finally {
        setLoading(false);
      }
    },
    [unreadOnly, categoryFilter],
  );

  useEffect(() => {
    void fetchNotifications(page);
  }, [fetchNotifications, page]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  async function handleMarkAllRead() {
    setError("");
    try {
      await notificationsApi.markAllRead();
      if (unreadOnly) {
        setPage(1);
        setItems([]);
        setHasNext(false);
      } else {
        setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark notifications read.");
    }
  }

  async function handleOpenNotification(item: NotificationItem) {
    if (!item.is_read) {
      notificationsApi.markRead(item.id).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)));
    }
    if (item.target_route) {
      navigate(item.target_route);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Notifications"
        description="Track offers, inspections, listing approvals, and account activity."
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
          <button
            type="button"
            onClick={() => {
              setUnreadOnly(false);
              setCategoryFilter("all");
              setPage(1);
            }}
            className={cn(
              "min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
              !unreadOnly && categoryFilter === "all"
                ? "border-brand bg-brand text-white"
                : "border-line bg-white text-ink-muted hover:bg-stone hover:text-ink",
            )}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => {
              setUnreadOnly((v) => !v);
              setPage(1);
            }}
            className={cn(
              "min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
              unreadOnly
                ? "border-brand bg-brand text-white"
                : "border-line bg-white text-ink-muted hover:bg-stone hover:text-ink",
            )}
          >
            Unread Only
          </button>
          {knownCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategoryFilter((prev) => (prev === cat ? "all" : cat));
                setPage(1);
              }}
              className={cn(
                "min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition-colors",
                categoryFilter === cat
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-white text-ink-muted hover:bg-stone hover:text-ink",
              )}
            >
              {cat.replace(/_/g, " ")}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              aria-label="Mark all read"
              title="Mark all read"
              className="btn-tertiary h-10 w-10 shrink-0 px-0 text-xs sm:w-auto sm:px-3.5"
            >
              <CheckCheck size={14} />
              <span className="hidden sm:inline">Mark All Read</span>
            </button>
          )}
          <Link to="/settings" className="btn-primary min-h-10 shrink-0 px-3 py-2 text-xs sm:px-3.5">
            <Settings size={14} /> Preferences
          </Link>
        </div>
      </div>

      <GlassBentoCard title={`Activity Feed (${items.length})`} icon={<Bell size={15} />}>
        {loading ? (
          <p className="py-8 text-center text-xs text-ink-muted">Loading notifications...</p>
        ) : items.length === 0 ? (
          <EmptyState
            variant="notifications"
            title={unreadOnly ? "No unread notifications" : "You are all caught up"}
            description="New updates about your listings, viewings, and offers will appear here."
            action={
              unreadOnly || categoryFilter !== "all" || page > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setUnreadOnly(false);
                    setCategoryFilter("all");
                    setPage(1);
                  }}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  Show All Notifications
                </button>
              ) : (
                <Link to="/properties" className="btn-primary px-4 py-2 text-xs">
                  Browse Properties
                </Link>
              )
            }
            secondaryAction={
              <Link to="/settings" className="btn-tertiary px-4 py-2 text-xs">
                Notification Preferences
              </Link>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center",
                  item.is_read
                    ? "border-line bg-white/85"
                    : "border-amber-200 bg-amber-50/50",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                    <span className="rounded-md bg-stone px-2 py-0.5 text-[11px] font-medium capitalize text-ink-muted">
                      {item.category.replace(/_/g, " ")}
                    </span>
                    <span className="text-[11px] tabular-nums text-ink-faint">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-ink">{item.title}</p>
                  <p className="text-xs text-ink-muted">{item.body}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!item.is_read && (
                    <button
                      type="button"
                      onClick={async () => {
                        await notificationsApi.markRead(item.id).catch(() => {});
                        setItems((prev) =>
                          prev.map((x) => (x.id === item.id ? { ...x, is_read: true } : x)),
                        );
                      }}
                      className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      Mark Read
                    </button>
                  )}
                  {item.target_route && (
                    <button
                      type="button"
                      onClick={() => void handleOpenNotification(item)}
                      className="rounded-xl bg-brand px-3.5 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
                    >
                      Open
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassBentoCard>

      {!loading && (
        <PaginationBar
          page={page}
          hasNext={hasNext}
          pageSize={PAGE_SIZE}
          currentCount={items.length}
          alwaysShow={items.length > 0}
          onPageChange={(nextPage) => {
            setPage(nextPage);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}
