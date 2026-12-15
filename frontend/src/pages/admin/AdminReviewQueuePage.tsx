import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Combobox, EmptyState, GlassBentoCard, PageHeader, StatusPill, type ComboboxOption } from "../../components/ui";
import { ReviewInspectorPane } from "../../features/admin";
import { propertiesApi } from "../../lib/api";
import { cn, formatNaira } from "../../lib/format";
import type { PropertyDetail } from "../../types";

const QUEUE_STATUS_OPTIONS: ComboboxOption[] = [
  { value: "pending_review", label: "Pending Review" },
  { value: "changes_requested", label: "Changes Requested" },
  { value: "rejected", label: "Rejected" },
  { value: "published", label: "Published Live" },
];

export function AdminReviewQueuePage() {
  const [queueStatus, setQueueStatus] = useState("pending_review");
  const [items, setItems] = useState<PropertyDetail[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [error, setError] = useState("");

  function load() {
    setError("");
    propertiesApi
      .listReviewQueue(queueStatus)
      .then((rows) => {
        setItems(rows);
        setSelectedId((prev) => (rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? ""));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load review queue"));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueStatus]);

  const selected = items.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Review Pipeline"
        description="Approve listings before they go live."
        actions={
          <div className="w-full sm:w-56">
            <Combobox
              options={QUEUE_STATUS_OPTIONS}
              value={queueStatus}
              onChange={(v) => setQueueStatus(v || "pending_review")}
              clearable={false}
            />
          </div>
        }
      />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          variant="queue"
          title="Queue clear"
          description={`There are currently no properties in '${queueStatus.replace("_", " ")}' status.`}
          action={
            queueStatus !== "pending_review" ? (
              <button
                type="button"
                onClick={() => setQueueStatus("pending_review")}
                className="btn-primary px-4 py-2 text-xs"
              >
                Check Pending Review
              </button>
            ) : (
              <Link to="/admin/properties" className="btn-primary px-4 py-2 text-xs">
                View All Properties
              </Link>
            )
          }
          secondaryAction={
            <Link to="/admin" className="btn-tertiary px-4 py-2 text-xs">
              Admin Overview
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassBentoCard
            className={cn(
              "space-y-2 p-3 lg:col-span-4 lg:block",
              mobileInspectorOpen ? "hidden" : "block",
            )}
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setMobileInspectorOpen(true);
                }}
                className={cn(
                  "w-full rounded-2xl border p-3.5 text-left transition-colors",
                  item.id === selectedId
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white/80 hover:border-line-strong",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusPill status={item.status} />
                  <span className="font-mono text-xs">{formatNaira(item.price_ngn, true)}</span>
                </div>
                <p className="mt-2 font-semibold">{item.title}</p>
                <p
                  className={cn(
                    "mt-0.5 text-xs",
                    item.id === selectedId ? "text-white/75" : "text-ink-muted",
                  )}
                >
                  By {item.creator?.name} · {item.area || item.city}, {item.state}
                </p>
              </button>
            ))}
          </GlassBentoCard>

          <div
            className={cn(
              "min-w-0 lg:col-span-8 lg:block",
              mobileInspectorOpen ? "block" : "hidden",
            )}
          >
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(false)}
              className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink lg:hidden"
            >
              <ArrowLeft size={14} /> Back to Queue
            </button>
            {selected && <ReviewInspectorPane key={selected.id} property={selected} onReviewed={load} />}
          </div>
        </div>
      )}
    </div>
  );
}
