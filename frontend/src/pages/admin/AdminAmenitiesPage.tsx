import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Edit3, Plus, Search, Trash2 } from "lucide-react";
import { Combobox, Modal, PageHeader, SegmentedControl, type ComboboxOption } from "../../components/ui";
import { invalidateCatalogCache } from "../../hooks/useCatalog";
import {
  AMENITY_CATEGORIES,
  AMENITY_ICON_OPTIONS,
  getAmenityIcon,
} from "../../lib/amenities";
import { amenitiesApi } from "../../lib/api";
import { cn } from "../../lib/format";
import type { AmenityItem, AmenityPayload } from "../../types";

const CATEGORY_OPTIONS: ComboboxOption[] = AMENITY_CATEGORIES.map((cat) => ({
  value: cat,
  label: cat,
}));

interface FormState {
  name: string;
  category: string;
  icon: string;
  display_order: number;
  is_active: boolean;
}

const EMPTY_FORM: FormState = {
  name: "",
  category: "General",
  icon: "check-circle-2",
  display_order: 1,
  is_active: true,
};

export function AdminAmenitiesPage() {
  const [items, setItems] = useState<AmenityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "hidden">("all");
  const [pageError, setPageError] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AmenityItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AmenityItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  function load() {
    setLoading(true);
    setPageError("");
    amenitiesApi
      .listAdmin()
      .then(setItems)
      .catch((err) =>
        setPageError(err instanceof Error ? err.message : "Could not load amenities"),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const total = items.length;
    const active = items.filter((item) => item.is_active).length;
    const hidden = total - active;
    const totalUsage = items.reduce((acc, item) => acc + (item.usage_count ?? 0), 0);
    return { total, active, hidden, totalUsage };
  }, [items]);

  const categoriesPresent = useMemo(() => {
    const known = new Set<string>(AMENITY_CATEGORIES);
    items.forEach((item) => {
      if (item.category) known.add(item.category);
    });
    return Array.from(known);
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (statusFilter === "active" && !item.is_active) return false;
      if (statusFilter === "hidden" && item.is_active) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q) &&
        !item.icon.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, query, categoryFilter, statusFilter]);

  function openCreateModal() {
    const nextOrder =
      items.reduce((max, item) => Math.max(max, item.display_order), 0) + 1;
    setEditingItem(null);
    setForm({
      ...EMPTY_FORM,
      display_order: nextOrder,
    });
    setFormError("");
    setModalOpen(true);
  }

  function openEditModal(item: AmenityItem) {
    setEditingItem(item);
    setForm({
      name: item.name,
      category: item.category || "General",
      icon: item.icon || "check-circle-2",
      display_order: item.display_order,
      is_active: item.is_active,
    });
    setFormError("");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const trimmedName = form.name.trim().replace(/\s+/g, " ");
    if (trimmedName.length < 2) {
      setFormError("Amenity name must be at least 2 characters.");
      return;
    }

    const payload: AmenityPayload = {
      name: trimmedName,
      category: form.category,
      icon: form.icon,
      display_order: Number(form.display_order) || 0,
      is_active: form.is_active,
    };

    setSaving(true);
    try {
      if (editingItem) {
        await amenitiesApi.update(editingItem.id, payload);
      } else {
        await amenitiesApi.create(payload);
      }
      invalidateCatalogCache();
      setModalOpen(false);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save amenity");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item: AmenityItem) {
    setPageError("");
    try {
      await amenitiesApi.update(item.id, { is_active: !item.is_active });
      invalidateCatalogCache();
      load();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : "Could not update amenity status");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setPageError("");
    try {
      await amenitiesApi.remove(deleteTarget.id);
      invalidateCatalogCache();
      setDeleteTarget(null);
      load();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : "Could not delete amenity");
    } finally {
      setDeleting(false);
    }
  }

  const PreviewIcon = getAmenityIcon(form.name || "Amenity", form.icon);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        title="Amenities"
        description={`Features landlords and agents can add to listings · used ${stats.totalUsage} times`}
      />

      {pageError && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-danger">{pageError}</p>
      )}

      <section className="dash-card min-w-0 overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search amenities"
                aria-label="Search amenities"
                className="input-field w-full pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 sm:shrink-0">
              <SegmentedControl
                ariaLabel="Status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: "all", label: `All ${stats.total}` },
                  { value: "active", label: `Active ${stats.active}` },
                  { value: "hidden", label: `Hidden ${stats.hidden}` },
                ]}
              />
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-hover"
              >
                <Plus size={14} /> Add amenity
              </button>
            </div>
          </div>

          {/* One swipeable row on phones, wraps on wider screens. */}
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {["all", ...categoriesPresent].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                  categoryFilter === cat
                    ? "border-ink bg-ink text-white"
                    : "border-line bg-white text-ink-muted hover:text-ink",
                )}
              >
                {cat === "all" ? "All categories" : cat}
              </button>
            ))}
          </div>
        </div>

        {!loading && filtered.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-muted">No amenities match these filters.</p>
        ) : (
          <>
            {/* Phones & tablets: compact rows. Tap a row to edit. */}
            <ul className={cn("divide-y divide-line lg:hidden", loading && "opacity-60")}>
              {filtered.map((item) => {
                const Icon = getAmenityIcon(item.name, item.icon);
                return (
                  <li key={item.id} className="flex items-center gap-2 py-1 pr-2 pl-1 sm:pr-3">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-stone/60"
                    >
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-stone",
                          item.is_active ? "text-ink" : "text-ink-faint",
                        )}
                      >
                        <Icon size={16} strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0">
                        <span
                          className={cn(
                            "block truncate text-sm font-medium",
                            item.is_active ? "text-ink" : "text-ink-muted",
                          )}
                        >
                          {item.name}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {item.category} · {item.usage_count ?? 0} listing{(item.usage_count ?? 0) === 1 ? "" : "s"}
                        </span>
                      </span>
                    </button>
                    <StatusToggle item={item} onToggle={() => void toggleActive(item)} />
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete ${item.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-faint hover:bg-red-50 hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Desktop: full table. */}
            <table className={cn("hidden w-full border-collapse text-left text-sm lg:table", loading && "opacity-60")}>
              <thead>
                <tr className="border-b border-line bg-stone/50 text-xs text-ink-faint">
                  <th className="px-5 py-2.5 font-medium">#</th>
                  <th className="px-5 py-2.5 font-medium">Amenity</th>
                  <th className="px-5 py-2.5 font-medium">Category</th>
                  <th className="px-5 py-2.5 font-medium">Listings</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item) => {
                  const Icon = getAmenityIcon(item.name, item.icon);
                  return (
                    <tr key={item.id} className="hover:bg-stone/40">
                      <td className="px-5 py-3 text-xs tabular-nums text-ink-faint">{item.display_order}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-stone text-ink">
                            <Icon size={15} strokeWidth={1.75} />
                          </span>
                          <span className="font-medium text-ink">{item.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs text-ink-muted">{item.category}</td>
                      <td className="px-5 py-3 text-xs tabular-nums text-ink">{item.usage_count ?? 0}</td>
                      <td className="px-5 py-3">
                        <StatusToggle item={item} onToggle={() => void toggleActive(item)} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-stone"
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-red-50"
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingItem ? "Edit amenity" : "Add amenity"}
        subtitle={
          editingItem
            ? "Renaming also updates listings that use it."
            : "Shown when landlords and agents build a listing."
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          {formError && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-danger">{formError}</p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-muted">
                Name
              </span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. EV Charging Station"
                className="input-field w-full"
              />
            </label>

            <Combobox
              label="Category"
              options={CATEGORY_OPTIONS}
              value={form.category}
              onChange={(v) => setForm((prev) => ({ ...prev, category: v || "General" }))}
              clearable={false}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-ink-muted">
                Icon
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-stone px-3 py-1 text-xs font-medium text-ink">
                <PreviewIcon size={13} strokeWidth={1.75} className="text-ink-muted" />
                {form.name.trim() || "Preview"}
              </span>
            </div>

            <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto rounded-2xl border border-line bg-stone/40 p-2.5 sm:grid-cols-6">
              {AMENITY_ICON_OPTIONS.map((opt) => {
                const IconComp = opt.icon;
                const selected = form.icon === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, icon: opt.key }))}
                    className={cn(
                      "flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-colors",
                      selected
                        ? "border-ink bg-ink text-white"
                        : "border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    <IconComp size={16} strokeWidth={1.75} />
                    <span className="w-full truncate text-[10px] font-medium">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-muted">
                Display order
              </span>
              <input
                type="number"
                min={0}
                value={form.display_order}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    display_order: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="input-field w-full tabular-nums"
              />
            </label>

            <div className="flex flex-col justify-end">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5">
                <span className="text-sm font-medium text-ink">Show in new listings</span>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                  className="h-4 w-4 accent-ink"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-stone"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? "Saving…" : editingItem ? "Save changes" : "Add amenity"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete amenity"
        subtitle={deleteTarget?.name}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              {deleteTarget && (deleteTarget.usage_count ?? 0) > 0 ? (
                <p>
                  This amenity is currently referenced by{" "}
                  <strong>{deleteTarget.usage_count}</strong> listing(s). Deleting it removes it
                  from future drafts while keeping existing property labels intact.
                </p>
              ) : (
                <p>
                  Are you sure you want to remove <strong>{deleteTarget?.name}</strong> from the
                  amenities catalog?
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-stone"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="rounded-full bg-danger px-5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StatusToggle({ item, onToggle }: { item: AmenityItem; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={item.is_active}
      title={item.is_active ? "Hide from new listings" : "Show in new listings"}
      className={cn(
        "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
        item.is_active
          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
          : "border-line bg-stone text-ink-muted hover:bg-white",
      )}
    >
      {item.is_active ? "Active" : "Hidden"}
    </button>
  );
}
