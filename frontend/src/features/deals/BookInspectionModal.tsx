import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Combobox, Modal, type ComboboxOption } from "../../components/ui";
import { useFormDraft } from "../../hooks/useFormDraft";
import { inspectionsApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { formatDateTime, formatNaira } from "../../lib/format";
import type { InspectionMode, PropertyDetail } from "../../types";

type InspectionFeePreview = Awaited<ReturnType<typeof inspectionsApi.previewFee>>;

const MODE_OPTIONS: ComboboxOption[] = [
  { value: "in_person", label: "In-Person Physical Inspection" },
  { value: "video_call", label: "Live Video Walkthrough" },
];

interface BookInspectionModalProps {
  open: boolean;
  onClose: () => void;
  property: PropertyDetail;
  onSuccess: () => void;
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function buildQuickSlots(): { label: string; value: string }[] {
  const now = new Date();
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(now.getDate() + 1);
  tomorrowMorning.setHours(11, 0, 0, 0);

  const tomorrowAfternoon = new Date(now);
  tomorrowAfternoon.setDate(now.getDate() + 1);
  tomorrowAfternoon.setHours(15, 0, 0, 0);

  const nextSaturday = new Date(now);
  const daysUntilSat = (6 - now.getDay() + 7) % 7 || 7;
  nextSaturday.setDate(now.getDate() + daysUntilSat);
  nextSaturday.setHours(11, 0, 0, 0);

  const satAfternoon = new Date(nextSaturday);
  satAfternoon.setHours(14, 0, 0, 0);

  return [
    { label: "Tomorrow · 11:00 AM", value: toLocalInputValue(tomorrowMorning) },
    { label: "Tomorrow · 3:00 PM", value: toLocalInputValue(tomorrowAfternoon) },
    { label: "Saturday · 11:00 AM", value: toLocalInputValue(nextSaturday) },
    { label: "Saturday · 2:00 PM", value: toLocalInputValue(satAfternoon) },
  ];
}

export function BookInspectionModal({
  open,
  onClose,
  property,
  onSuccess,
}: BookInspectionModalProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [quickSlots] = useState(buildQuickSlots);
  const [defaultDateTime] = useState(() => quickSlots[0].value);
  const minDateTime = useMemo(() => toLocalInputValue(new Date()), []);
  const partner = property.agent ?? property.landlord ?? property.creator;
  const draftInit = useMemo(
    () => ({
      dateTime: defaultDateTime,
      mode: "in_person" as string,
      notes: "",
    }),
    [defaultDateTime],
  );
  const {
    values: draft,
    setValues: setDraft,
    restored,
    clearDraft,
  } = useFormDraft(`booking:${user?.id ?? "anon"}:${property.id}`, draftInit);
  const dateTime = draft.dateTime;
  const mode = (draft.mode as InspectionMode) || "in_person";
  const notes = draft.notes;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [feePreview, setFeePreview] = useState<InspectionFeePreview | null>(null);
  const [submittedDetails, setSubmittedDetails] = useState<{
    dateTime: string;
    mode: InspectionMode;
    responseDeadline?: string | null;
    totalFeeNgn?: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    inspectionsApi
      .previewFee(property.id)
      .then((res) => {
        if (active) setFeePreview(res);
      })
      .catch(() => {
        if (active) setFeePreview(null);
      });
    return () => {
      active = false;
    };
  }, [open, property.id]);

  function handleClose() {
    setSubmittedDetails(null);
    setError("");
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = new Date(dateTime);
    if (!dateTime || Number.isNaN(parsed.getTime())) {
      setError("Please select a valid date and time.");
      return;
    }
    if (parsed.getTime() <= Date.now()) {
      setError("Viewing time must be in the future.");
      return;
    }
    setSubmitting(true);
    try {
      const chosenIso = parsed.toISOString();
      const created = await inspectionsApi.book({
        property_id: property.id,
        scheduled_at: chosenIso,
        mode,
        notes,
      });
      clearDraft();
      setSubmittedDetails({
        dateTime: chosenIso,
        mode,
        responseDeadline: created.response_deadline,
        totalFeeNgn: created.total_fee_ngn,
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book inspection");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={submittedDetails ? "Viewing Request Sent" : "Schedule Property Inspection"}
      subtitle={property.title}
    >
      {submittedDetails ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-700" />
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  Requested for {formatDateTime(submittedDetails.dateTime)}
                </p>
                <p className="mt-1 text-xs text-emerald-900/80">
                  Mode: {submittedDetails.mode === "in_person" ? "In-person physical viewing" : "Live video walkthrough"}.
                  {submittedDetails.responseDeadline
                    ? ` Advertiser has until ${formatDateTime(submittedDetails.responseDeadline)} to respond.`
                    : " Your representative will confirm shortly."}
                  {(submittedDetails.totalFeeNgn ?? 0) > 0
                    ? ` Once accepted, you will complete a ${formatNaira(submittedDetails.totalFeeNgn ?? 0)} Paystack payment before the payment deadline.`
                    : ""}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted hover:bg-stone"
            >
              Done
            </button>
            <button
              type="button"
              onClick={() => {
                handleClose();
                navigate("/account");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-5 py-2 text-xs font-medium text-white hover:opacity-90"
            >
              View in My Portal <ArrowRight size={13} />
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {restored && (
            <div className="flex items-center justify-between rounded-xl bg-stone px-3 py-2 text-[11px] text-ink-muted">
              <span>Booking draft restored.</span>
              <button type="button" onClick={clearDraft} className="font-semibold text-ink underline">
                Clear draft
              </button>
            </div>
          )}
          <Combobox
            label="Inspection Mode"
            options={MODE_OPTIONS}
            value={mode}
            onChange={(v) => setDraft((prev) => ({ ...prev, mode: v || "in_person" }))}
            clearable={false}
          />

          <div className="space-y-2">
            <label htmlFor="inspection-datetime" className="block text-xs font-medium text-ink">
              Preferred Date &amp; Time
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickSlots.map((slot) => {
                const active = dateTime === slot.value;
                return (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, dateTime: slot.value }))}
                    className={
                      active
                        ? "rounded-lg border border-ink bg-ink px-2.5 py-1 text-xs font-medium text-white"
                        : "rounded-lg border border-line bg-stone/70 px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                    }
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
            <input
              id="inspection-datetime"
              type="datetime-local"
              required
              min={minDateTime}
              value={dateTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, dateTime: e.target.value }))}
              className="input-field font-mono tabular-nums"
            />
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Notes for {partner?.name || "Representative"}{" "}
              <span className="font-normal text-ink-faint">(Optional)</span>
            </span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Any specific areas, title documents, or questions for the viewing?"
              className="input-field"
            />
          </label>

          <div className="space-y-1.5 rounded-xl border border-line bg-stone/70 px-3.5 py-2.5 text-[11px] text-ink-muted">
            <p>
              Hosted by{" "}
              <strong className="font-medium text-ink">
                {partner?.agency_name || partner?.name || "JajaRent Partner"}
              </strong>
              .{" "}
              {feePreview
                ? feePreview.total_fee_ngn > 0
                  ? `Total due via Paystack after host accepts (within 24h): ${formatNaira(feePreview.total_fee_ngn)}.`
                  : "Free viewing - host has 24 hours to accept or propose another time."
                : (property.inspection_fee_ngn ?? 0) > 0
                  ? `Viewing fee snapshot: ${formatNaira(property.inspection_fee_ngn ?? 0)} (charged via Paystack only after advertiser accepts within 24h).`
                  : "Free viewing - host has 24 hours to accept or propose another time."}
            </p>
            {feePreview && feePreview.total_fee_ngn > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-1.5 font-mono text-[11px] tabular-nums text-ink">
                <span>Viewing fee: {formatNaira(feePreview.inspection_fee_ngn)}</span>
                {feePreview.platform_fee_ngn > 0 && (
                  <span>Platform booking fee: {formatNaira(feePreview.platform_fee_ngn)}</span>
                )}
                <span className="font-semibold">Total: {formatNaira(feePreview.total_fee_ngn)}</span>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-danger">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="btn-tertiary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary px-5 py-2 text-sm"
            >
              {submitting ? "Booking..." : "Confirm Viewing Request"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
