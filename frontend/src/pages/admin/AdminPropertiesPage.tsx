import { useEffect, useState } from "react";
import { Ban, Pencil, RotateCcw, Star, Trash2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Combobox, GlassBentoCard, Modal, NairaPrice, PageHeader, PaginationBar, StatusPill, TitleBadge, type ComboboxOption } from "../../components/ui";
import { propertiesApi } from "../../lib/api";
import { getPropertyCoverThumb } from "../../lib/media";
import type { Property } from "../../types";

const STATUS_OPTS: ComboboxOption[] = [
  { value: "", label: "All Pipeline States" },
  { value: "draft", label: "Draft" },
  { value: "pending_review", label: "Pending Review" },
  { value: "changes_requested", label: "Changes Requested" },
  { value: "rejected", label: "Rejected" },
  { value: "published", label: "Published" },
  { value: "reserved", label: "Reserved" },
  { value: "suspended", label: "Suspended" },
  { value: "sold", label: "Sold" },
  { value: "rented", label: "Rented" },
];

const ADMIN_PAGE_SIZE = 20;

export function AdminPropertiesPage() {
  const [searchParams] = useSearchParams();
  const initialStatus = searchParams.get("status") ?? "";
  const [status, setStatus] = useState(
    STATUS_OPTS.some((opt) => opt.value === initialStatus) ? initialStatus : "",
  );
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [items, setItems] = useState<Property[]>([]);
  const [error, setError] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<Property | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(q);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  function load() {
    setError("");
    propertiesApi
      .listAdminAll({
        status: status || undefined,
        q: debouncedQ || undefined,
        limit: ADMIN_PAGE_SIZE + 1,
        offset: (page - 1) * ADMIN_PAGE_SIZE,
      })
      .then((rows) => {
        setHasNext(rows.length > ADMIN_PAGE_SIZE);
        setItems(rows.slice(0, ADMIN_PAGE_SIZE));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load properties"));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, debouncedQ, page]);

  async function toggleFeatured(prop: Property) {
    setError("");
    setBusyId(prop.id);
    try {
      await propertiesApi.update(prop.id, { is_featured: !prop.is_featured });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update featured status");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSuspendSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!suspendTarget || !suspendReason.trim()) return;
    setError("");
    setBusyId(suspendTarget.id);
    try {
      await propertiesApi.suspend(suspendTarget.id, suspendReason.trim());
      setSuspendTarget(null);
      setSuspendReason("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not suspend property");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(prop: Property) {
    setError("");
    setBusyId(prop.id);
    try {
      await propertiesApi.restore(prop.id, "published", "Restored by administrator");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore property");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(prop: Property) {
    if (!window.confirm(`Permanently remove "${prop.title}"? This cannot be undone.`)) return;
    setError("");
    setBusyId(prop.id);
    try {
      await propertiesApi.deleteDraft(prop.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete property");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="All Properties"
        description="Search, feature, suspend or remove any listing."
        actions={
          <>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title or area..."
              aria-label="Search properties"
              className="input-field min-h-[40px] w-full py-2 sm:w-60"
            />
            <div className="w-full sm:w-48">
              <Combobox
                options={STATUS_OPTS}
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                placeholder="All stages"
              />
            </div>
          </>
        }
      />

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {/* Card list below xl: the table needs ~880px, more than the content column has beside the sidebar */}
      <div className="grid gap-3 md:grid-cols-2 xl:hidden">
        {items.map((p) => {
          const isClosed = p.status === "sold" || p.status === "rented";
          const isSuspended = p.status === "suspended";
          return (
            <GlassBentoCard key={p.id} className="space-y-3 p-4">
              <div className="flex items-start gap-3">
                <img
                  src={getPropertyCoverThumb(p)}
                  alt={p.title}
                  loading="lazy"
                  className="h-16 w-20 shrink-0 rounded-2xl bg-stone object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/properties/${p.slug}`}
                      className="line-clamp-1 text-sm font-semibold text-ink hover:underline"
                    >
                      {p.title}
                    </Link>
                    <StatusPill status={p.status} />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {p.area || p.city}, {p.state}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <NairaPrice amount={p.price_ngn} period={p.rent_period} className="text-sm font-semibold" />
                    <TitleBadge
                      docType={p.title_document_type}
                      verified={p.title_verified}
                      verificationStatus={p.title_verification_status}
                      compact
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
                <span className="truncate">By {p.creator?.name || "Partner"}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => toggleFeatured(p)}
                    aria-label="Toggle featured"
                    className={`rounded-xl border p-2 ${p.is_featured ? "border-amber-300 bg-amber-50 text-amber-600" : "border-line bg-white text-ink-muted"}`}
                  >
                    <Star size={14} className={p.is_featured ? "fill-amber-500" : ""} />
                  </button>
                  <Link
                    to={`/studio/properties/${p.id}/edit`}
                    aria-label="Edit property"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white text-ink"
                  >
                    <Pencil size={14} />
                  </Link>
                  {!isClosed &&
                    (isSuspended ? (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleRestore(p)}
                        className="inline-flex min-h-10 items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800"
                      >
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => {
                          setSuspendTarget(p);
                          setSuspendReason("");
                        }}
                        className="inline-flex min-h-10 items-center rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800"
                      >
                        Suspend
                      </button>
                    ))}
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleDelete(p)}
                    aria-label="Delete property"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-danger"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </GlassBentoCard>
          );
        })}
      </div>

      {/* Desktop Table */}
      <GlassBentoCard className="hidden overflow-hidden p-0 xl:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-stone/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3.5">Property</th>
                <th className="px-5 py-3.5">Owner / Agent</th>
                <th className="px-5 py-3.5">Title</th>
                <th className="px-5 py-3.5">Price (₦)</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((p) => {
                const isClosed = p.status === "sold" || p.status === "rented";
                const isSuspended = p.status === "suspended";
                return (
                  <tr key={p.id} className="hover:bg-white/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <img
                          src={getPropertyCoverThumb(p)}
                          alt={p.title}
                          loading="lazy"
                          className="h-11 w-14 rounded-xl bg-stone object-cover"
                        />
                        <div>
                          <Link to={`/properties/${p.slug}`} className="font-medium text-ink hover:underline">
                            {p.title}
                          </Link>
                          <p className="text-xs text-ink-muted">
                            {p.area || p.city}, {p.state}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink-muted">
                      <p>Creator: {p.creator?.name}</p>
                      {p.agent && <p className="text-ink-faint">Agent: {p.agent.name}</p>}
                    </td>
                    <td className="px-5 py-3.5">
                      <TitleBadge
                        docType={p.title_document_type}
                        verified={p.title_verified}
                        verificationStatus={p.title_verification_status}
                        compact
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <NairaPrice amount={p.price_ngn} period={p.rent_period} />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusPill status={p.status} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => toggleFeatured(p)}
                          title={p.is_featured ? "Remove featured" : "Feature on home"}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                            p.is_featured
                              ? "border-amber-300 bg-amber-50 text-amber-600"
                              : "border-line bg-white text-ink-muted hover:text-ink"
                          }`}
                        >
                          <Star size={14} className={p.is_featured ? "fill-amber-500" : ""} />
                        </button>
                        <Link
                          to={`/studio/properties/${p.id}/edit`}
                          title="Edit property"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink-muted hover:text-ink"
                        >
                          <Pencil size={14} />
                        </Link>
                        {!isClosed &&
                          (isSuspended ? (
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleRestore(p)}
                              title="Restore listing"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            >
                              <RotateCcw size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => {
                                setSuspendTarget(p);
                                setSuspendReason("");
                              }}
                              title="Suspend listing"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            >
                              <Ban size={14} />
                            </button>
                          ))}
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => handleDelete(p)}
                          title="Delete property"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-red-200 bg-red-50 text-danger hover:bg-red-100"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </GlassBentoCard>

      <PaginationBar
        page={page}
        hasNext={hasNext}
        currentCount={items.length}
        onPageChange={setPage}
      />

      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title="Suspend Listing"
        subtitle={suspendTarget?.title}
      >
        <form onSubmit={handleSuspendSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">Reason for suspension (shown to advertiser)</span>
            <textarea
              required
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="e.g., Unverified ownership claim or misleading pricing."
              className="input-field"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSuspendTarget(null)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!suspendReason.trim() || busyId === suspendTarget?.id}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              Confirm Suspension
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
