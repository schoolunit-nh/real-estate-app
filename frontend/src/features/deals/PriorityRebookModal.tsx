import { useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, UserCheck } from "lucide-react";
import { Modal } from "../../components/ui";
import { inspectionsApi } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import type { Inspection, PrioritySlotOption } from "../../types";

interface PriorityRebookModalProps {
  inspection: Inspection | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function PriorityRebookModal({
  inspection,
  onClose,
  onSuccess,
}: PriorityRebookModalProps) {
  const [slots, setSlots] = useState<PrioritySlotOption[]>([]);
  const [agentChoice, setAgentChoice] = useState<"same" | "new">("same");
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!inspection) return;
    setLoading(true);
    setError("");
    setAgentChoice("same");
    setSelectedIdx(0);
    inspectionsApi
      .getPrioritySlots(inspection.id)
      .then((rows) => {
        setSlots(rows);
        if (!rows.some((s) => s.is_same_agent) && rows.some((s) => !s.is_same_agent)) {
          setAgentChoice("new");
        }
        setSelectedIdx(0);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load priority slots"))
      .finally(() => setLoading(false));
  }, [inspection]);

  const filteredSlots = slots.filter((s) =>
    agentChoice === "same" ? s.is_same_agent : !s.is_same_agent,
  );
  const activeSlot = filteredSlots[selectedIdx] ?? filteredSlots[0];

  async function handleConfirm() {
    if (!inspection || !activeSlot) return;
    setSubmitting(true);
    setError("");
    try {
      await inspectionsApi.priorityRebook(inspection.id, {
        host_id: activeSlot.host_id,
        scheduled_at: activeSlot.scheduled_at,
        mode: inspection.mode,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete priority rebook");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(inspection)}
      onClose={onClose}
      title="Priority Rebook - Pick Earliest Slot"
      subtitle={
        inspection
          ? `We're sorry for the cancellation on ${inspection.property?.title ?? "your viewing"}. Earliest slots are held for you.`
          : ""
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setAgentChoice("same");
              setSelectedIdx(0);
            }}
            className={`rounded-2xl border px-3 py-2.5 text-xs font-medium transition-colors ${agentChoice === "same"
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink-muted hover:text-ink"
              }`}
          >
            Same Agent
          </button>
          <button
            type="button"
            onClick={() => {
              setAgentChoice("new");
              setSelectedIdx(0);
            }}
            className={`rounded-2xl border px-3 py-2.5 text-xs font-medium transition-colors ${agentChoice === "new"
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink-muted hover:text-ink"
              }`}
          >
            New Verified Agent
          </button>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-ink-muted">Loading held priority slots...</p>
        ) : filteredSlots.length === 0 ? (
          <p className="rounded-2xl bg-stone p-4 text-xs text-ink-muted">
            No held slots available in this option - try switching between Same Agent and New Verified Agent.
          </p>
        ) : (
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {filteredSlots.map((slot, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <button
                  key={`${slot.host_id}-${slot.scheduled_at}`}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${isSelected
                      ? "border-ink bg-stone/80"
                      : "border-line bg-white hover:bg-stone/40"
                    }`}
                >
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <CalendarClock size={13} /> {formatDateTime(slot.scheduled_at)}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted">
                      <UserCheck size={11} /> {slot.host_name}
                      {slot.agency_name ? ` · ${slot.agency_name}` : ""}
                    </p>
                  </div>
                  {isSelected && <CheckCircle2 size={16} className="text-emerald-700" />}
                </button>
              );
            })}
          </div>
        )}

        {error && <p className="text-xs text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted hover:bg-stone"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!activeSlot || submitting}
            onClick={() => void handleConfirm()}
            className="rounded-xl bg-ink px-5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Confirming..." : "Confirm Priority Slot"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
