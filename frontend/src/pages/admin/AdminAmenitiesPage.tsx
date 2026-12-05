import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Edit3, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { Combobox, GlassBentoCard, Modal, type ComboboxOption } from "../../components/ui";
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Amenities Catalog</h1>
          <p className="text-sm text-ink-muted">
            Manage property amenities, categories, and icons shown in listing drafts and public
            pages.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
        >
          <Plus size={14} /> Add Amenity
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Total Amenities
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink">{stats.total}</p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Active in Drafts
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-emerald-700">
            {stats.active}
          </p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Hidden
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink-muted">
            {stats.hidden}
          </p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Total Listing Uses
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink">{stats.totalUsage}</p>
        </GlassBentoCard>
      </div>

      {pageError && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-danger">{pageError}</p>
      )}

      {/* Search & Filters */}
      <GlassBentoCard className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-faint"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search amenities by name, category, or icon..."
              className="w-full rounded-full border border-line bg-white py-2 pr-4 pl-9 text-sm text-ink placeholder:text-ink-faint"
            />
          </div>

          <div className="flex items-center gap-1.5 rounded-full bg-stone p-1">
            {(["all", "active", "hidden"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors",
                  statusFilter === st
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              categoryFilter === "all"
                ? "border-ink bg-ink text-white"
                : "border-line bg-white text-ink-muted hover:text-ink",
            )}
          >
            All Categories
          </button>
          {categoriesPresent.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                categoryFilter === cat
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink-muted hover:text-ink",
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </GlassBentoCard>

      {/* Table */}
      <GlassBentoCard
        title={`Amenities (${filtered.length})`}
        icon={<Sparkles size={15} />}
        className="overflow-hidden p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line bg-stone/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-5 py-3.5">Order</th>
                <th className="px-5 py-3.5">Amenity & Icon</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Listings</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((item) => {
                const Icon = getAmenityIcon(item.name, item.icon);
                return (
                  <tr key={item.id} className="hover:bg-white/60">
                    <td className="px-5 py-3.5 font-mono text-xs text-ink-muted">
                      #{item.display_order}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-stone text-ink">
                          <Icon size={17} strokeWidth={1.75} />
                        </span>
                        <div>
                          <p className="font-medium text-ink">{item.name}</p>
                          <p className="font-mono text-[11px] text-ink-faint">{item.icon}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex rounded-full bg-stone px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-ink">
                      {item.usage_count ?? 0}
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleActive(item)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                          item.is_active
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            : "border-line bg-stone text-ink-muted hover:bg-white",
                        )}
                      >
                        {item.is_active ? "Active" : "Hidden"}
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-ink hover:bg-stone"
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium text-danger hover:bg-red-50"
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-ink-muted">
                    No amenities match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassBentoCard>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingItem ? "Edit Amenity" : "Add Amenity"}
        subtitle={
          editingItem
            ? "Renaming updates existing listings that reference this amenity."
            : "Create a new unique amenity with an icon for property drafts and listings."
        }
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          {formError && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-danger">{formError}</p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Unique Name
              </span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. EV Charging Station"
                className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint"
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
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Select Icon
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-stone px-3 py-1 text-xs font-medium text-ink">
                <PreviewIcon size={13} strokeWidth={1.75} className="text-ink-muted" />
                {form.name.trim() || "Draft Pill Preview"}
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
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Display Order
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
                className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 font-mono text-sm text-ink"
              />
            </label>

            <div className="flex flex-col justify-end">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5">
                <span className="text-sm font-medium text-ink">Active in New Drafts</span>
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
              {saving ? "Saving..." : editingItem ? "Save Changes" : "Create Amenity"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Amenity"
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
              {deleting ? "Deleting..." : "Delete Amenity"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
