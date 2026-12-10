import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, MessageSquareWarning, ShieldAlert, ShieldCheck, Sliders, Star, UserX } from "lucide-react";
import { GlassBentoCard, StatusPill } from "../../components/ui";
import {
  opsApi,
  reviewsApi,
  usersApi,
  type AgentOpsRecord,
  type OpsReviewCase,
  type OpsSettings,
  type ReviewItem,
} from "../../lib/api";
import { formatDateTime } from "../../lib/format";

export function AdminOpsQueuePage() {
  const [cases, setCases] = useState<OpsReviewCase[]>([]);
  const [caseStatusFilter, setCaseStatusFilter] = useState<"open" | "resolved" | "all">("open");
  const [modReviews, setModReviews] = useState<ReviewItem[]>([]);
  const [reviewStatusFilter, setReviewStatusFilter] = useState<
    "" | "pending_moderation" | "held" | "published" | "removed"
  >("");
  const [settings, setSettings] = useState<OpsSettings | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AgentOpsRecord | null>(null);
  const [notesByCase, setNotesByCase] = useState<Record<string, string>>({});
  const [notesByReview, setNotesByReview] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [caseRows, reviewRows, cfg] = await Promise.all([
        opsApi.listCases(caseStatusFilter === "all" ? {} : { status: caseStatusFilter }),
        reviewsApi.listModerationQueue(reviewStatusFilter || undefined),
        opsApi.getSettings(),
      ]);
      setCases(caseRows);
      setModReviews(reviewRows);
      setSettings(cfg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Ops queue");
    }
  }, [caseStatusFilter, reviewStatusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleResolve(
    caseId: string,
    outcome: "warning" | "lower_ranking" | "suspend" | "keep_review" | "remove_review" | "dismissed",
  ) {
    setError("");
    setBusyKey(`case:${caseId}`);
    try {
      await opsApi.resolveCase(caseId, {
        outcome,
        notes: notesByCase[caseId] ?? "",
      });
      setToast(`Case resolved with outcome: ${outcome.replace("_", " ")}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resolve Ops case");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setError("");
    setBusyKey("settings");
    try {
      const updated = await opsApi.updateSettings({
        cancellation_threshold_count: settings.cancellation_threshold_count,
        cancellation_window_days: settings.cancellation_window_days,
        low_rating_threshold: settings.low_rating_threshold,
        low_rating_min_reviews: settings.low_rating_min_reviews,
      });
      setSettings(updated);
      setToast("Ops pattern thresholds updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update thresholds");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleModerateReview(
    reviewId: string,
    decision: "publish" | "hold" | "remove",
  ) {
    setError("");
    setBusyKey(`review:${reviewId}`);
    try {
      const note = (notesByReview[reviewId] ?? "").trim();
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
        decision === "publish"
          ? "Review published to listing and agent profile."
          : decision === "hold"
            ? "Review placed on hold and reviewer notified."
            : "Review removed and reviewer notified.",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not moderate review");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleInspectAgent(agentId: string) {
    setError("");
    try {
      const rec = await opsApi.getAgentRecord(agentId);
      setSelectedRecord(rec);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load agent record");
    }
  }

  async function handleUnsuspend(agentId: string) {
    setError("");
    setBusyKey(`unsuspend:${agentId}`);
    try {
      await usersApi.updateAdmin(agentId, { is_suspended: false });
      const rec = await opsApi.getAgentRecord(agentId);
      setSelectedRecord(rec);
      setToast("Agent suspension cleared.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unsuspend agent");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Ops Review Queue</h1>
        <p className="text-sm text-ink-muted">
          Review agent cancellation patterns, low-rating trends, and disputed reviews. Agent cancellation logs are visible to Ops only.
        </p>
      </div>

      {toast && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      {settings && (
        <GlassBentoCard title="Adjustable Pattern Detection Thresholds" icon={<Sliders size={15} />}>
          <form onSubmit={handleSaveSettings} className="grid gap-3 sm:grid-cols-5 sm:items-end">
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase text-ink-muted">Cancellations</span>
              <input
                type="number"
                min={1}
                value={settings.cancellation_threshold_count}
                onChange={(e) =>
                  setSettings({ ...settings, cancellation_threshold_count: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase text-ink-muted">Window (Days)</span>
              <input
                type="number"
                min={1}
                value={settings.cancellation_window_days}
                onChange={(e) =>
                  setSettings({ ...settings, cancellation_window_days: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase text-ink-muted">Low Rating &le;</span>
              <input
                type="number"
                step={0.1}
                min={1}
                max={5}
                value={settings.low_rating_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, low_rating_threshold: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase text-ink-muted">Min Reviews</span>
              <input
                type="number"
                min={1}
                value={settings.low_rating_min_reviews}
                onChange={(e) =>
                  setSettings({ ...settings, low_rating_min_reviews: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-line bg-white px-3 py-2 text-xs text-ink"
              />
            </label>
            <button
              type="submit"
              disabled={busyKey === "settings"}
              className="rounded-xl bg-ink px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {busyKey === "settings" ? "Saving..." : "Save Thresholds"}
            </button>
          </form>
        </GlassBentoCard>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <GlassBentoCard title={`Ops Review Cases (${cases.length})`} icon={<ShieldAlert size={15} />}>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(["open", "resolved", "all"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCaseStatusFilter(st)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium capitalize ${
                    caseStatusFilter === st
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink-muted hover:text-ink"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {cases.length === 0 ? (
                <p className="text-xs text-ink-muted">No flagged cases in the Ops queue.</p>
              ) : (
                cases.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-line bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusPill status={c.status} />
                        <span className="rounded-full bg-stone px-2.5 py-0.5 text-[11px] font-medium capitalize text-ink">
                          {c.trigger_type.replaceAll("_", " ")}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleInspectAgent(c.agent_id)}
                        className="text-xs font-semibold text-ink underline"
                      >
                        Inspect Agent Record
                      </button>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {c.agent?.name ?? c.agent_id}{" "}
                        {c.agent?.agency_name ? `· ${c.agent.agency_name}` : ""}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">{c.summary}</p>
                    </div>

                    {c.disputed_review && (
                      <div className="rounded-xl border border-line bg-stone/50 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">
                            Disputed Review · {c.disputed_review.property_title}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Star size={11} className="fill-amber-400 text-amber-400" />
                            {c.disputed_review.rating}.0
                          </span>
                        </div>
                        <p className="text-ink-muted">By {c.disputed_review.customer_name}: &ldquo;{c.disputed_review.comment}&rdquo;</p>
                        {c.disputed_review.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {c.disputed_review.tags.map((t) => (
                              <span key={t} className="rounded-full bg-white px-2 py-0.5 text-[10px] text-ink-muted">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {c.status === "open" ? (
                      <div className="space-y-2 border-t border-line pt-3">
                        <input
                          type="text"
                          value={notesByCase[c.id] ?? ""}
                          onChange={(e) =>
                            setNotesByCase((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          placeholder="Ops resolution notes (sent to agent if actioned)..."
                          className="w-full rounded-xl border border-line bg-stone/40 px-3 py-2 text-xs text-ink"
                        />
                        <div className="flex flex-wrap gap-2">
                          {c.trigger_type === "review_dispute" && c.related_entity_id ? (
                            <>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "keep_review")}
                                className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 disabled:opacity-50"
                              >
                                Keep Review
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "remove_review")}
                                className="rounded-full bg-danger px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Remove Review
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "warning")}
                                className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 disabled:opacity-50"
                              >
                                Issue Warning
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "lower_ranking")}
                                className="rounded-full border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-900 disabled:opacity-50"
                              >
                                Lower Ranking
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "suspend")}
                                className="inline-flex items-center gap-1 rounded-full bg-danger px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                <UserX size={12} /> Suspend Agent
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `case:${c.id}`}
                                onClick={() => void handleResolve(c.id, "dismissed")}
                                className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted disabled:opacity-50"
                              >
                                Dismiss
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs font-medium text-emerald-800">
                        Resolved: <span className="capitalize">{c.outcome?.replaceAll("_", " ")}</span>
                        {c.resolution_notes ? ` - ${c.resolution_notes}` : ""}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </GlassBentoCard>

          <GlassBentoCard
            title={`Review Moderation Queue (${modReviews.length})`}
            icon={<MessageSquareWarning size={15} />}
          >
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(
                [
                  { value: "", label: "Pending & Held" },
                  { value: "pending_moderation", label: "Pending" },
                  { value: "held", label: "Held" },
                  { value: "published", label: "Published" },
                  { value: "removed", label: "Removed" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setReviewStatusFilter(opt.value)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                    reviewStatusFilter === opt.value
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {modReviews.length === 0 ? (
                <p className="text-xs text-ink-muted">No customer reviews in this filter.</p>
              ) : (
                modReviews.map((rev) => (
                  <div key={rev.id} className="rounded-2xl border border-line bg-white p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}.0
                      </span>
                      <StatusPill status={rev.moderation_status} />
                    </div>
                    <p className="text-xs font-semibold text-ink">
                      {rev.property?.title} · by {rev.customer?.name}
                    </p>
                    {rev.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {rev.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-stone px-2.5 py-0.5 text-[10px] font-medium text-ink-muted"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-ink-muted">{rev.comment}</p>
                    {rev.auto_flag_reason && (
                      <p className="rounded-xl bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                        Auto-check flag: {rev.auto_flag_reason}
                      </p>
                    )}
                    <input
                      type="text"
                      value={notesByReview[rev.id] ?? ""}
                      onChange={(e) =>
                        setNotesByReview((prev) => ({ ...prev, [rev.id]: e.target.value }))
                      }
                      placeholder="Moderation note (optional, sent to reviewer on hold/remove)..."
                      className="w-full rounded-xl border border-line bg-stone/40 px-3 py-1.5 text-xs text-ink"
                    />
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {rev.moderation_status !== "published" && (
                        <button
                          type="button"
                          disabled={busyKey === `review:${rev.id}`}
                          onClick={() => void handleModerateReview(rev.id, "publish")}
                          className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Approve &amp; Publish
                        </button>
                      )}
                      {rev.moderation_status !== "held" && (
                        <button
                          type="button"
                          disabled={busyKey === `review:${rev.id}`}
                          onClick={() => void handleModerateReview(rev.id, "hold")}
                          className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 disabled:opacity-50"
                        >
                          Hold
                        </button>
                      )}
                      {rev.moderation_status !== "removed" && (
                        <button
                          type="button"
                          disabled={busyKey === `review:${rev.id}`}
                          onClick={() => void handleModerateReview(rev.id, "remove")}
                          className="rounded-full border border-line px-3 py-1.5 text-xs text-danger hover:bg-red-50 disabled:opacity-50"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </GlassBentoCard>
        </div>

        <div className="lg:col-span-5">
          <GlassBentoCard title="Agent Record (Ops Only - Private)" icon={<AlertTriangle size={15} />}>
            {!selectedRecord ? (
              <p className="text-xs text-ink-muted">
                Select &ldquo;Inspect Agent Record&rdquo; on any case to view their private cancellation logs, reasons, and notice given.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{selectedRecord.agent.name}</p>
                    <p className="text-xs text-ink-muted">{selectedRecord.agent.email}</p>
                  </div>
                  {selectedRecord.is_suspended && (
                    <button
                      type="button"
                      disabled={busyKey === `unsuspend:${selectedRecord.agent.id}`}
                      onClick={() => void handleUnsuspend(selectedRecord.agent.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 disabled:opacity-50"
                    >
                      <ShieldCheck size={13} /> Unsuspend Agent
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-stone p-3">
                    <span className="block text-[10px] text-ink-muted">Warnings</span>
                    <strong className="font-mono text-base text-ink">{selectedRecord.warning_count}</strong>
                  </div>
                  <div className="rounded-2xl bg-stone p-3">
                    <span className="block text-[10px] text-ink-muted">Rank Penalty</span>
                    <strong className="font-mono text-base text-ink">{selectedRecord.ranking_penalty}</strong>
                  </div>
                  <div className="rounded-2xl bg-stone p-3">
                    <span className="block text-[10px] text-ink-muted">Status</span>
                    <strong className="text-xs text-ink">
                      {selectedRecord.is_suspended ? "Suspended" : "Active"}
                    </strong>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink">
                    Cancellation &amp; No-Show History ({selectedRecord.cancellations_total})
                  </p>
                  {selectedRecord.cancellation_logs.length === 0 ? (
                    <p className="text-xs text-ink-muted">No cancellations logged.</p>
                  ) : (
                    selectedRecord.cancellation_logs.map((log) => (
                      <div key={log.id} className="rounded-xl border border-line bg-white p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">
                            {log.is_no_show ? "No-Show" : "Cancelled"}
                          </span>
                          <span className="text-[11px] text-ink-faint">
                            Notice: {log.notice_minutes} min
                          </span>
                        </div>
                        <p className="mt-1 text-ink-muted">{log.reason}</p>
                        <span className="mt-1 block text-[10px] text-ink-faint">
                          {formatDateTime(log.created_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </GlassBentoCard>
        </div>
      </div>
    </div>
  );
}
