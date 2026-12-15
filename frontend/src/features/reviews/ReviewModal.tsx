import { useMemo, useState } from "react";
import { AlertCircle, Star } from "lucide-react";
import { Modal } from "../../components/ui";
import { useFormDraft } from "../../hooks/useFormDraft";
import { reviewsApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const POSITIVE_TAGS = [
  "Punctual",
  "Accurate listing",
  "Clear pricing",
  "Knowledgeable agent",
  "Smooth viewing",
  "Responsive",
];

const CONSTRUCTIVE_TAGS = [
  "Late or no-show",
  "Listing inaccurate",
  "Unclear fees",
  "Slow response",
  "Rushed viewing",
  "Misleading photos",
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

  const availableTags = draft.rating >= 4 ? POSITIVE_TAGS : CONSTRUCTIVE_TAGS;

  function handleRatingChange(nextRating: number) {
    const nextAllowed = nextRating >= 4 ? POSITIVE_TAGS : CONSTRUCTIVE_TAGS;
    setDraft((prev) => ({
      ...prev,
      rating: nextRating,
      tags: prev.tags.filter((t) => nextAllowed.includes(t)),
    }));
  }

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
    setSubmitting(true);
    try {
      const res = await reviewsApi.create({
        property_id: propertyId,
        rating: draft.rating,
        tags: draft.tags.filter((t) => availableTags.includes(t)),
        comment: draft.comment,
        prompt_id: promptId,
      });
      clearDraft();
      onSubmitted(res.moderation_status, res.auto_flag_reason);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit review");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rate & Review Your Experience"
      subtitle={`${propertyTitle} · Verified customers only`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {restored && (
          <div className="flex items-center justify-between rounded-xl bg-stone px-3 py-2 text-xs text-ink-muted">
            <span>Review draft restored automatically.</span>
            <button type="button" onClick={clearDraft} className="font-semibold text-ink underline">
              Clear
            </button>
          </div>
        )}

        <div>
          <span className="block text-xs font-medium text-ink-muted">Your rating</span>
          <div className="mt-2 flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleRatingChange(n)}
                className="flex h-10 w-10 items-center justify-center rounded-lg transition-transform hover:scale-105"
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
            <span className="ml-2 font-mono text-xs font-semibold tabular-nums text-ink">
              {draft.rating} / 5
            </span>
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-ink-muted">
            {draft.rating >= 4 ? "What stood out? (Optional)" : "What could be improved? (Optional)"}
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {availableTags.map((tag) => {
              const active = draft.tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-brand bg-brand text-white"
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
          <span className="text-xs font-medium text-ink-muted">Your review</span>
          <textarea
            rows={3}
            required
            value={draft.comment}
            onChange={(e) => setDraft((prev) => ({ ...prev, comment: e.target.value }))}
            placeholder="Share details on listing accuracy, communication, and viewing experience..."
            className="input-field"
          />
        </label>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <p className="flex items-start gap-1.5 font-medium">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink-muted hover:bg-stone"
          >
            Save Draft &amp; Close
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary px-5 py-2 text-xs"
          >
            {submitting ? "Submitting..." : "Submit Verified Review"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
