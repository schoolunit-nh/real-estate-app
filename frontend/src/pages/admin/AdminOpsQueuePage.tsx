import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck, Sliders, Star, UserX } from "lucide-react";
import { Drawer, PageHeader, PaginationBar, SegmentedControl, StatusPill } from "../../components/ui";
import {
  opsApi,
  reviewsApi,
  usersApi,
  type AgentOpsRecord,
  type OpsQueueCounts,
  type OpsReviewCase,
  type OpsSettings,
  type ReviewItem,
} from "../../lib/api";
import { cn, formatDateTime } from "../../lib/format";

const PAGE_SIZE = 10;

type Tab = "cases" | "reviews";
type CaseFilter = "open" | "resolved" | "all";
type ReviewFilter = "" | "pending_moderation" | "held" | "published" | "removed";
type CaseOutcome = "warning" | "lower_ranking" | "suspend" | "keep_review" | "remove_review" | "dismissed";

const TRIGGER_LABELS: Record<string, string> = {
  cancellation_pattern: "Cancellations",
  low_rating_trend: "Low ratings",
  review_dispute: "Review dispute",
};

const OUTCOME_LABELS: Record<string, string> = {
  warning: "Warning issued",
  lower_ranking: "Ranking lowered",
  suspend: "Agent suspended",
  keep_review: "Review kept",
  remove_review: "Review removed",
  dismissed: "Dismissed",
};

function caseTotal(counts: OpsQueueCounts | null, filter: CaseFilter): number {
  if (!counts) return 0;
  if (filter === "open") return counts.cases_open;
  if (filter === "resolved") return counts.cases_resolved;
  return counts.cases_open + counts.cases_resolved;
}

function reviewTotal(counts: OpsQueueCounts | null, filter: ReviewFilter): number {
  if (!counts) return 0;
  if (filter === "") return counts.reviews_pending_moderation + counts.reviews_held;
  return counts[`reviews_${filter}` as const];
}

const btn = "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";

export function AdminOpsQueuePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get("tab") === "reviews" ? "reviews" : "cases";

  const [counts, setCounts] = useState<OpsQueueCounts | null>(null);
  const [caseFilter, setCaseFilter] = useState<CaseFilter>("open");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("");
  const [page, setPage] = useState(1);
  const [cases, setCases] = useState<OpsReviewCase[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [settings, setSettings] = useState<OpsSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<OpsSettings | null>(null);
  const [record, setRecord] = useState<AgentOpsRecord | null>(null);
  const [recordLoadingId, setRecordLoadingId] = useState<string | null>(null);

  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    const offset = (page - 1) * PAGE_SIZE;
    try {
      const [nextCounts, rows] = await Promise.all([
        opsApi.getQueueCounts(),
        tab === "cases"
          ? opsApi.listCases({
              ...(caseFilter === "all" ? {} : { status: caseFilter }),
              limit: PAGE_SIZE,
              offset,
            })
          : reviewsApi.listModerationQueue(reviewFilter || undefined, { limit: PAGE_SIZE, offset }),
      ]);
      if (id !== requestId.current) return;
      setCounts(nextCounts);
      // Resolving the last item on a page leaves it empty: step back instead of showing nothing.
      if (rows.length === 0 && page > 1) {
        setPage((p) => p - 1);
        return;
      }
      if (tab === "cases") setCases(rows as OpsReviewCase[]);
      else setReviews(rows as ReviewItem[]);
    } catch (err) {
      if (id === requestId.current) setError(err instanceof Error ? err.message : "Could not load the Ops queue");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [tab, caseFilter, reviewFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    opsApi
      .getSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  function switchTab(next: Tab) {
    setPage(1);
    setSearchParams(next === "reviews" ? { tab: "reviews" } : {}, { replace: true });
  }

  async function handleResolve(c: OpsReviewCase, outcome: CaseOutcome) {
    const name = c.agent?.name ?? "this agent";
    if (outcome === "suspend" && !window.confirm(`Suspend ${name}? They will be signed out and hidden from customers.`)) {
      return;
    }
    if (outcome === "remove_review" && !window.confirm("Remove this review from the listing and agent profile?")) {
      return;
    }
    setError("");
    setBusyKey(`case:${c.id}`);
    try {
      await opsApi.resolveCase(c.id, { outcome, notes: notes[c.id] ?? "" });
      setToast(`Case closed: ${OUTCOME_LABELS[outcome].toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve the case");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleModerate(reviewId: string, decision: "publish" | "hold" | "remove") {
    setError("");
    setBusyKey(`review:${reviewId}`);
    try {
      const note = (notes[reviewId] ?? "").trim();
      await reviewsApi.moderate(reviewId, {
        decision,
        notes:
          note ||
          (decision === "hold"
            ? "Held back for moderation review."
            : decision === "remove"
              ? "Removed under community review guidelines."
              : ""),
      });
      setToast(
        decision === "publish" ? "Review published." : decision === "hold" ? "Review put on hold." : "Review removed.",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not moderate the review");
    } finally {
      setBusyKey(null);
    }
  }

  async function openRecord(agentId: string) {
    setError("");
    setRecordLoadingId(agentId);
    try {
      setRecord(await opsApi.getAgentRecord(agentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the agent record");
    } finally {
      setRecordLoadingId(null);
    }
  }

  async function handleUnsuspend(agentId: string) {
    setError("");
    setBusyKey(`unsuspend:${agentId}`);
    try {
      await usersApi.updateAdmin(agentId, { is_suspended: false });
      setRecord(await opsApi.getAgentRecord(agentId));
      setToast("Suspension lifted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not lift the suspension");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsDraft) return;
    setError("");
    setBusyKey("settings");
    try {
      const updated = await opsApi.updateSettings({
        cancellation_threshold_count: settingsDraft.cancellation_threshold_count,
        cancellation_window_days: settingsDraft.cancellation_window_days,
        low_rating_threshold: settingsDraft.low_rating_threshold,
        low_rating_min_reviews: settingsDraft.low_rating_min_reviews,
      });
      setSettings(updated);
      setSettingsDraft(null);
      setToast("Flagging rules updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the flagging rules");
    } finally {
      setBusyKey(null);
    }
  }

  const total = tab === "cases" ? caseTotal(counts, caseFilter) : reviewTotal(counts, reviewFilter);
  const rowsShown = tab === "cases" ? cases.length : reviews.length;
  const needsActionReviews = reviewTotal(counts, "");

  const caseFilterOptions = (["open", "resolved", "all"] as const).map((value) => ({
    value,
    label: `${value[0].toUpperCase()}${value.slice(1)}${counts ? ` ${caseTotal(counts, value)}` : ""}`,
  }));
  const reviewFilterOptions = (
    [
      { value: "", label: "Needs action" },
      { value: "pending_moderation", label: "Pending" },
      { value: "held", label: "Held" },
      { value: "published", label: "Published" },
      { value: "removed", label: "Removed" },
    ] as const
  ).map((opt) => ({ value: opt.value, label: `${opt.label}${counts ? ` ${reviewTotal(counts, opt.value)}` : ""}` }));

  const rulesSummary = settings
    ? `Flags agents with ${settings.cancellation_threshold_count}+ cancellations in ${settings.cancellation_window_days} days, or a rating of ${settings.low_rating_threshold} or lower across ${settings.low_rating_min_reviews}+ reviews.`
    : "Agent cancellations, low ratings and disputed reviews.";

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Ops Review Queue"
        description={rulesSummary}
        actions={
          <button
            type="button"
            onClick={() => settings && setSettingsDraft({ ...settings })}
            disabled={!settings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs font-medium text-ink hover:bg-stone disabled:opacity-50"
          >
            <Sliders size={14} /> Flagging rules
          </button>
        }
      />

      {toast && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <section className="dash-card min-w-0">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <SegmentedControl<Tab>
            ariaLabel="Queue"
            value={tab}
            onChange={switchTab}
            options={[
              { value: "cases", label: `Agent cases${counts ? ` · ${counts.cases_open}` : ""}` },
              { value: "reviews", label: `Reviews${counts ? ` · ${needsActionReviews}` : ""}` },
            ]}
            className="self-start"
          />
          <div className="-mx-1 overflow-x-auto px-1">
            {tab === "cases" ? (
              <SegmentedControl<CaseFilter>
                ariaLabel="Case status"
                value={caseFilter}
                onChange={(v) => {
                  setCaseFilter(v);
                  setPage(1);
                }}
                options={caseFilterOptions}
              />
            ) : (
              <SegmentedControl<ReviewFilter>
                ariaLabel="Review status"
                value={reviewFilter}
                onChange={(v) => {
                  setReviewFilter(v);
                  setPage(1);
                }}
                options={reviewFilterOptions}
              />
            )}
          </div>
        </div>

        <div className={cn("p-3 sm:p-4 transition-opacity", loading && "opacity-60")}>
          {!loading && rowsShown === 0 ? (
            <p className="px-1 py-8 text-center text-sm text-ink-muted">
              {tab === "cases"
                ? caseFilter === "open"
                  ? "No open cases. You're all caught up."
                  : "No cases here."
                : reviewFilter === ""
                  ? "No reviews waiting for a decision."
                  : "No reviews here."}
            </p>
          ) : tab === "cases" ? (
            <ul className="grid gap-3 xl:grid-cols-2">
              {cases.map((c) => (
                <CaseCard
                  key={c.id}
                  c={c}
                  showStatus={caseFilter === "all"}
                  note={notes[c.id] ?? ""}
                  onNote={(v) => setNotes((prev) => ({ ...prev, [c.id]: v }))}
                  busy={busyKey === `case:${c.id}`}
                  recordLoading={recordLoadingId === c.agent_id}
                  onResolve={(outcome) => void handleResolve(c, outcome)}
                  onOpenRecord={() => void openRecord(c.agent_id)}
                />
              ))}
            </ul>
          ) : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {reviews.map((rev) => (
                <ReviewCard
                  key={rev.id}
                  rev={rev}
                  note={notes[rev.id] ?? ""}
                  onNote={(v) => setNotes((prev) => ({ ...prev, [rev.id]: v }))}
                  busy={busyKey === `review:${rev.id}`}
                  onModerate={(d) => void handleModerate(rev.id, d)}
                />
              ))}
            </ul>
          )}
        </div>

        {total > 0 && (
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={total}
            currentCount={rowsShown}
            hasNext={page * PAGE_SIZE < total}
            onPageChange={setPage}
            alwaysShow
            className="rounded-none rounded-b-[18px] border-x-0 border-b-0"
          />
        )}
      </section>

      <Drawer
        open={record !== null}
        onClose={() => setRecord(null)}
        title={record?.agent.name ?? ""}
        subtitle={record ? `${record.agent.email} · visible to Ops only` : undefined}
      >
        {record && (
          <div className="space-y-5">
            <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line text-center">
              <div className="p-3">
                <dt className="text-[11px] text-ink-muted">Warnings</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink">{record.warning_count}</dd>
              </div>
              <div className="p-3">
                <dt className="text-[11px] text-ink-muted">Rank penalty</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink">{record.ranking_penalty}</dd>
              </div>
              <div className="p-3">
                <dt className="text-[11px] text-ink-muted">Open cases</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink">{record.open_cases_count}</dd>
              </div>
            </dl>

            {record.is_suspended && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
                <span className="text-xs font-medium text-danger">This agent is suspended.</span>
                <button
                  type="button"
                  disabled={busyKey === `unsuspend:${record.agent.id}`}
                  onClick={() => void handleUnsuspend(record.agent.id)}
                  className={cn(btn, "inline-flex items-center gap-1 border border-emerald-300 bg-white text-emerald-900")}
                >
                  <ShieldCheck size={13} /> Lift suspension
                </button>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-semibold text-ink">
                Cancellations &amp; no-shows ({record.cancellations_total})
              </h4>
              {record.cancellation_logs.length === 0 ? (
                <p className="text-xs text-ink-muted">None logged.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {record.cancellation_logs.map((log) => (
                    <li key={log.id} className="space-y-0.5 px-3 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn("font-medium", log.is_no_show ? "text-danger" : "text-ink")}>
                          {log.is_no_show ? "No-show" : "Cancelled"}
                        </span>
                        <span className="text-[11px] text-ink-faint">{formatDateTime(log.created_at)}</span>
                      </div>
                      <p className="break-words text-ink-muted">{log.reason}</p>
                      <p className="text-[11px] text-ink-faint">{log.notice_minutes} min notice</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={settingsDraft !== null}
        onClose={() => setSettingsDraft(null)}
        title="Flagging rules"
        subtitle="When an agent crosses either rule, a case opens here."
      >
        {settingsDraft && (
          <form onSubmit={handleSaveSettings} className="space-y-5">
            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold text-ink">Cancellations</legend>
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  label="Cancellations"
                  min={1}
                  value={settingsDraft.cancellation_threshold_count}
                  onChange={(v) => setSettingsDraft({ ...settingsDraft, cancellation_threshold_count: v })}
                />
                <NumberField
                  label="Within (days)"
                  min={1}
                  value={settingsDraft.cancellation_window_days}
                  onChange={(v) => setSettingsDraft({ ...settingsDraft, cancellation_window_days: v })}
                />
              </div>
            </fieldset>
            <fieldset className="space-y-3">
              <legend className="text-xs font-semibold text-ink">Ratings</legend>
              <div className="grid grid-cols-2 gap-3">
                <NumberField
                  label="Average at or below"
                  min={1}
                  max={5}
                  step={0.1}
                  value={settingsDraft.low_rating_threshold}
                  onChange={(v) => setSettingsDraft({ ...settingsDraft, low_rating_threshold: v })}
                />
                <NumberField
                  label="Minimum reviews"
                  min={1}
                  value={settingsDraft.low_rating_min_reviews}
                  onChange={(v) => setSettingsDraft({ ...settingsDraft, low_rating_min_reviews: v })}
                />
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setSettingsDraft(null)}
                className={cn(btn, "border border-line text-ink-muted hover:text-ink")}
              >
                Cancel
              </button>
              <button type="submit" disabled={busyKey === "settings"} className={cn(btn, "bg-ink text-white hover:opacity-90")}>
                {busyKey === "settings" ? "Saving…" : "Save rules"}
              </button>
            </div>
          </form>
        )}
      </Drawer>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-ink-muted">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="input-field w-full"
        required
      />
    </label>
  );
}

function CaseCard({
  c,
  showStatus,
  note,
  onNote,
  busy,
  recordLoading,
  onResolve,
  onOpenRecord,
}: {
  c: OpsReviewCase;
  showStatus: boolean;
  note: string;
  onNote: (v: string) => void;
  busy: boolean;
  recordLoading: boolean;
  onResolve: (outcome: CaseOutcome) => void;
  onOpenRecord: () => void;
}) {
  const isDispute = c.trigger_type === "review_dispute" && Boolean(c.related_entity_id);
  return (
    <li className="min-w-0 space-y-3 rounded-xl border border-line bg-white p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
            <span className="rounded-md bg-stone px-1.5 py-0.5 font-medium text-ink">
              {TRIGGER_LABELS[c.trigger_type] ?? c.trigger_type.replaceAll("_", " ")}
            </span>
            <span>{formatDateTime(c.created_at)}</span>
            {showStatus && <StatusPill status={c.status} />}
          </p>
          <p className="mt-1.5 truncate text-sm font-semibold text-ink">
            {c.agent?.name ?? "Unknown agent"}
            {c.agent?.agency_name && <span className="font-normal text-ink-muted"> · {c.agent.agency_name}</span>}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenRecord}
          disabled={recordLoading}
          className="shrink-0 text-xs font-medium text-ink underline underline-offset-2 disabled:opacity-50"
        >
          {recordLoading ? "Opening…" : "Record"}
        </button>
      </div>

      <p className="break-words text-xs text-ink-muted">{c.summary}</p>

      {c.disputed_review && (
        <blockquote className="space-y-1 rounded-lg bg-stone/60 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-ink">{c.disputed_review.property_title}</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-700">
              <Star size={11} className="fill-amber-400 text-amber-400" />
              {c.disputed_review.rating}
            </span>
          </div>
          <p className="break-words text-ink-muted">
            &ldquo;{c.disputed_review.comment}&rdquo; — {c.disputed_review.customer_name}
          </p>
        </blockquote>
      )}

      {c.status === "open" ? (
        <div className="space-y-2 border-t border-line pt-3">
          <input
            type="text"
            value={note}
            onChange={(e) => onNote(e.target.value)}
            placeholder="Note to the agent (optional)"
            aria-label="Resolution note"
            className="input-field w-full"
          />
          <div className="flex flex-wrap gap-2">
            {isDispute ? (
              <>
                <button type="button" disabled={busy} onClick={() => onResolve("keep_review")} className={cn(btn, "bg-ink text-white")}>
                  Keep review
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onResolve("remove_review")}
                  className={cn(btn, "border border-red-200 text-danger hover:bg-red-50")}
                >
                  Remove review
                </button>
              </>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => onResolve("warning")} className={cn(btn, "bg-ink text-white")}>
                  Warn
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onResolve("lower_ranking")}
                  className={cn(btn, "border border-line text-ink hover:bg-stone")}
                >
                  Lower ranking
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onResolve("suspend")}
                  className={cn(btn, "inline-flex items-center gap-1 border border-red-200 text-danger hover:bg-red-50")}
                >
                  <UserX size={12} /> Suspend
                </button>
              </>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onResolve("dismissed")}
              className={cn(btn, "ml-auto text-ink-muted hover:text-ink")}
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <p className="border-t border-line pt-3 text-xs text-ink-muted">
          <span className="font-medium text-emerald-800">
            {OUTCOME_LABELS[c.outcome ?? ""] ?? c.outcome?.replaceAll("_", " ") ?? "Resolved"}
          </span>
          {c.resolution_notes ? ` — ${c.resolution_notes}` : ""}
        </p>
      )}
    </li>
  );
}

function ReviewCard({
  rev,
  note,
  onNote,
  busy,
  onModerate,
}: {
  rev: ReviewItem;
  note: string;
  onNote: (v: string) => void;
  busy: boolean;
  onModerate: (decision: "publish" | "hold" | "remove") => void;
}) {
  return (
    <li className="min-w-0 space-y-2.5 rounded-xl border border-line bg-white p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
          <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}
        </span>
        <StatusPill status={rev.moderation_status} />
      </div>
      <p className="truncate text-sm font-semibold text-ink">
        {rev.property?.title ?? "Listing"}
        <span className="font-normal text-ink-muted"> · {rev.customer?.name ?? "Customer"}</span>
      </p>
      <p className="break-words text-xs text-ink-muted">{rev.comment}</p>
      {rev.tags.length > 0 && (
        <p className="flex flex-wrap gap-1">
          {rev.tags.map((t) => (
            <span key={t} className="rounded-md bg-stone px-1.5 py-0.5 text-[11px] text-ink-muted">
              {t}
            </span>
          ))}
        </p>
      )}
      {rev.auto_flag_reason && (
        <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
          Flagged: {rev.auto_flag_reason}
        </p>
      )}
      <div className="space-y-2 border-t border-line pt-3">
        <input
          type="text"
          value={note}
          onChange={(e) => onNote(e.target.value)}
          placeholder="Note to the reviewer (optional)"
          aria-label="Moderation note"
          className="input-field w-full"
        />
        <div className="flex flex-wrap gap-2">
          {rev.moderation_status !== "published" && (
            <button type="button" disabled={busy} onClick={() => onModerate("publish")} className={cn(btn, "bg-ink text-white")}>
              Publish
            </button>
          )}
          {rev.moderation_status !== "held" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onModerate("hold")}
              className={cn(btn, "border border-line text-ink hover:bg-stone")}
            >
              Hold
            </button>
          )}
          {rev.moderation_status !== "removed" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onModerate("remove")}
              className={cn(btn, "border border-red-200 text-danger hover:bg-red-50")}
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
