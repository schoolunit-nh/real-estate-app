import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, FileCheck2, UploadCloud } from "lucide-react";
import { Combobox, GlassBentoCard, type ComboboxOption } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { uploadsApi, usersApi } from "../../lib/api";
import { cn } from "../../lib/format";
import type { PropertyPayload, UserSummary } from "../../types";

export interface ReadinessItem {
  label: string;
  ok: boolean;
  required: boolean;
  stepIndex: number;
}

interface PropertyTitlePartnersSectionProps {
  form: PropertyPayload;
  onUpdate: (patch: Partial<PropertyPayload>) => void;
  readinessItems?: ReadinessItem[];
  onJumpToStep?: (stepIndex: number) => void;
}

export function PropertyTitlePartnersSection({
  form,
  onUpdate,
  readinessItems,
  onJumpToStep,
}: PropertyTitlePartnersSectionProps) {
  const { catalog } = useCatalog();
  const [partners, setPartners] = useState<UserSummary[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  useEffect(() => {
    usersApi.directory().then(setPartners).catch(() => {});
  }, []);

  const titleOptions = useMemo<ComboboxOption[]>(
    () => catalog.title_document_types.map((t) => ({ value: t.value, label: t.label })),
    [catalog.title_document_types],
  );

  const landlordOptions = useMemo<ComboboxOption[]>(
    () =>
      partners
        .filter((u) => u.role === "landlord")
        .map((u) => ({
          value: u.id,
          label: u.name,
          subtitle: u.agency_name || u.email,
          badge: u.is_verified_partner ? "Verified" : undefined,
        })),
    [partners],
  );

  const agentOptions = useMemo<ComboboxOption[]>(
    () =>
      partners
        .filter((u) => u.role === "agent")
        .map((u) => ({
          value: u.id,
          label: u.name,
          subtitle: u.agency_name || u.email,
          badge: u.is_verified_partner ? "Verified" : undefined,
        })),
    [partners],
  );

  async function handleDocUpload(file?: File) {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      onUpdate({ title_document_url: res.url });
    } finally {
      setUploadingDoc(false);
    }
  }

  return (
    <div className="space-y-6">
      <GlassBentoCard title="5. Nigerian Title Verification & Partner Assignment">
        <div className="grid gap-4 sm:grid-cols-2">
          <Combobox
            label="Title Document Type"
            options={titleOptions}
            value={form.title_document_type}
            onChange={(v) => onUpdate({ title_document_type: v || "c_of_o" })}
            clearable={false}
          />

          <div className="space-y-1.5">
            <span className="block text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Upload Title Document Scan (PDF / Image)
            </span>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-line-strong bg-stone/60 px-3.5 py-2.5 text-xs text-ink transition-colors hover:bg-stone">
              <span className="inline-flex items-center gap-2 truncate">
                <UploadCloud size={15} className="shrink-0 text-ink-muted" />
                <span className="truncate">
                  {uploadingDoc
                    ? "Uploading document..."
                    : form.title_document_url
                      ? "Replace attached document"
                      : "Choose PDF, JPG, PNG, or WEBP"}
                </span>
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => handleDocUpload(e.target.files?.[0])}
                className="hidden"
              />
            </label>
            {form.title_document_url && (
              <p className="flex items-center gap-1.5 truncate text-xs text-emerald-700">
                <FileCheck2 size={13} className="shrink-0" />
                <span className="truncate">Attached: {form.title_document_url}</span>
              </p>
            )}
          </div>

          <Combobox
            label="Link Landlord (Optional)"
            options={landlordOptions}
            value={form.landlord_id ?? ""}
            onChange={(v) => onUpdate({ landlord_id: v || null })}
            placeholder="Search registered landlords..."
            searchPlaceholder="Search landlord by name or firm..."
          />

          <Combobox
            label="Assign Licensed Agent (Optional)"
            options={agentOptions}
            value={form.agent_id ?? ""}
            onChange={(v) => onUpdate({ agent_id: v || null })}
            placeholder="Search registered agents..."
            searchPlaceholder="Search agent by name or agency..."
          />
        </div>
      </GlassBentoCard>

      {readinessItems && readinessItems.length > 0 && (
        <GlassBentoCard title="Submission Readiness Checklist">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {readinessItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onJumpToStep?.(item.stepIndex)}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition-colors",
                  item.ok
                    ? "border-emerald-200/80 bg-emerald-50/50 text-emerald-950 hover:bg-emerald-50"
                    : item.required
                      ? "border-amber-200 bg-amber-50/60 text-amber-950 hover:bg-amber-50"
                      : "border-line bg-stone/40 text-ink-muted hover:bg-stone/70",
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  {item.ok ? (
                    <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle
                      size={14}
                      className={cn("shrink-0", item.required ? "text-amber-600" : "text-ink-faint")}
                    />
                  )}
                  <span>{item.label}</span>
                </span>
                <span className="shrink-0 text-[11px] font-medium opacity-75">
                  {item.ok ? "Ready" : item.required ? "Required" : "Recommended"}
                </span>
              </button>
            ))}
          </div>
        </GlassBentoCard>
      )}
    </div>
  );
}
