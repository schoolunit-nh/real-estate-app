import { useMemo, useState } from "react";
import { AlertCircle, Star } from "lucide-react";
import { Modal } from "../../components/ui";
import { useFormDraft } from "../../hooks/useFormDraft";
import { ApiError, reviewsApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const REVIEW_TAGS = [
  "Punctual",
  "Accurate listing",
  "Clear pricing",
  "Knowledgeable agent",
  "Smooth viewing",
  "Responsive",
];

interface ReviewModalProps {
  open: boolean;
  onClose: () => void;
  propertyId: string;
  propertyTitle: string;
  promptId?: string;
  onSubmitted: (status: string, flagReason?: string | null) => void;
}

export function ReviewModal({
  open,
  onClose,
  propertyId,
  propertyTitle,
  promptId,
  onSubmitted,
}: ReviewModalProps) {
  const { user } = useAuth();
  const draftInit = useMemo(
    () => ({
      rating: 5,
      tags: [] as string[],
      comment: "",
    }),
    [],
  );
  const {
    values: draft,
    setValues: setDraft,
    restored,
    clearDraft,
  } = useFormDraft(`review:${user?.id ?? "anon"}:${propertyId}`, draftInit);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [unverifiedError, setUnverifiedError] = useState(false);

  function toggleTag(tag: string) {
    setDraft((prev) => {
      const exists = prev.tags.includes(tag);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((t) => t !== tag) : [...prev.tags, tag],
      };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setUnverifiedError(false);
    setSubmitting(true);
    try {
      const res = await reviewsApi.create({
        property_id: propertyId,
        rating: draft.rating,
        tags: draft.tags,
        comment: draft.comment,
        prompt_id: promptId,
      });
      clearDraft();
      onSubmitted(res.moderation_status, res.auto_flag_reason);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setUnverifiedError(true);
      }
      setError(err instanceof Error ? err.message : "Could not submit review");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rate & Review Your Viewing"
      subtitle={`${propertyTitle} Ã‚Â· Verified customers only`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {restored && (
          <div className="flex items-center justify-between rounded-xl bg-stone px-3 py-2 text-[11px] text-ink-muted">
            <span>Review draft saved automatically - pick up where you left off.</span>
            <button type="button" onClick={clearDraft} className="font-semibold text-ink underline">
              Clear
            </button>
          </div>
        )}

        <div>
          <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Your Rating
          </span>
          <div className="mt-2 flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, rating: n }))}
                className="p-1 transition-transform hover:scale-110"
                aria-label={`${n} stars`}
              >
                <Star
                  size={24}
                  className={
                    n <= draft.rating
                      ? "fill-amber-400 text-amber-400"
                      : "text-ink-faint"
                  }
                />
              </button>
            ))}
            <span className="ml-2 text-xs font-semibold text-ink">{draft.rating} / 5</span>
          </div>
        </div>

        <div>
          <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Highlights (Optional)
          </span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REVIEW_TAGS.map((tag) => {
              const active = draft.tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active
                      ? "border-ink bg-ink text-white"
                      : "border-line bg-white text-ink-muted hover:text-ink"
                    }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Short Comment
          </span>
          <textarea
            rows={3}
            required
            value={draft.comment}
            onChange={(e) => setDraft((prev) => ({ ...prev, comment: e.target.value }))}
            placeholder="How was the agent, accuracy of the listing, and overall viewing?"
            className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink"
          />
        </label>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <p className="flex items-start gap-1.5 font-medium">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
            {unverifiedError && (
              <a
                href="mailto:support@jajarent.com?subject=Verify%20Completed%20Viewing"
                className="mt-2 inline-block font-semibold underline"
              >
                Contact Support to verify your viewing &rarr;
              </a>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-xs text-ink-muted hover:bg-stone"
          >
            Save Draft &amp; Close
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-ink px-5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit Verified Review"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
