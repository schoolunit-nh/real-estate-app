import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, FileCheck2, Search, ShieldCheck, UploadCloud, X } from "lucide-react";
import { Combobox, GlassBentoCard, StatusPill, type ComboboxOption } from "../../components/ui";
import { useCatalog } from "../../hooks/useCatalog";
import { uploadsApi, usersApi } from "../../lib/api";
import { cn } from "../../lib/format";
import type { AgentLinkStatus, LandlordLinkStatus, PropertyPayload, UserSummary } from "../../types";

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
  lockedCoreTerms?: boolean;
  landlordLinkStatus?: LandlordLinkStatus;
  initialLandlord?: UserSummary | null;
  agentLinkStatus?: AgentLinkStatus;
  initialAgent?: UserSummary | null;
}

export function PropertyTitlePartnersSection({
  form,
  onUpdate,
  readinessItems,
  onJumpToStep,
  lockedCoreTerms = false,
  landlordLinkStatus = "none",
  initialLandlord = null,
  agentLinkStatus = "none",
  initialAgent = null,
}: PropertyTitlePartnersSectionProps) {
  const { catalog } = useCatalog();
  const [landlordQuery, setLandlordQuery] = useState("");
  const [landlordMatches, setLandlordMatches] = useState<UserSummary[]>([]);
  const [searchingLandlord, setSearchingLandlord] = useState(false);
  const [selectedLandlord, setSelectedLandlord] = useState<UserSummary | null>(initialLandlord);
  const [agentQuery, setAgentQuery] = useState("");
  const [agentMatches, setAgentMatches] = useState<UserSummary[]>([]);
  const [searchingAgent, setSearchingAgent] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<UserSummary | null>(initialAgent);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadingMandate, setUploadingMandate] = useState(false);

  useEffect(() => {
    setSelectedLandlord(initialLandlord);
  }, [initialLandlord]);

  useEffect(() => {
    setSelectedAgent(initialAgent);
  }, [initialAgent]);

  useEffect(() => {
    const q = agentQuery.trim();
    if (q.length < 2) {
      setAgentMatches([]);
      return;
    }
    let active = true;
    setSearchingAgent(true);
    const t = window.setTimeout(() => {
      usersApi
        .directory("agent", q)
        .then((rows) => {
          if (active) setAgentMatches(rows);
        })
        .catch(() => {
          if (active) setAgentMatches([]);
        })
        .finally(() => {
          if (active) setSearchingAgent(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [agentQuery]);

  useEffect(() => {
    const q = landlordQuery.trim();
    if (q.length < 2) {
      setLandlordMatches([]);
      return;
    }
    let active = true;
    setSearchingLandlord(true);
    const t = window.setTimeout(() => {
      usersApi
        .directory("landlord", q)
        .then((rows) => {
          if (active) setLandlordMatches(rows);
        })
        .catch(() => {
          if (active) setLandlordMatches([]);
        })
        .finally(() => {
          if (active) setSearchingLandlord(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [landlordQuery]);

  const titleOptions = useMemo<ComboboxOption[]>(
    () => catalog.title_document_types.map((t) => ({ value: t.value, label: t.label })),
    [catalog.title_document_types],
  );

  async function handleDocUpload(file?: File) {
    if (!file || lockedCoreTerms) return;
    setUploadingDoc(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      onUpdate({ title_document_url: res.url });
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleMandateUpload(file?: File) {
    if (!file || lockedCoreTerms) return;
    setUploadingMandate(true);
    try {
      const res = await uploadsApi.uploadFile(file);
      onUpdate({ landlord_mandate_url: res.url });
    } finally {
      setUploadingMandate(false);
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
            onChange={(v) => {
              if (!lockedCoreTerms) onUpdate({ title_document_type: v || "c_of_o" });
            }}
            clearable={false}
          />

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-muted">
              Upload Title Document Scan (PDF / Image)
            </span>
            <label
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl border border-dashed border-line-strong bg-stone/60 px-3.5 py-2.5 text-xs text-ink transition-colors hover:bg-stone",
                lockedCoreTerms ? "cursor-not-allowed opacity-60" : "cursor-pointer",
              )}
            >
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
                disabled={lockedCoreTerms}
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

          {/* Anti-Fraud Landlord Search & Approval Link */}
          <div className="space-y-2 sm:col-span-2 rounded-2xl border border-line bg-stone/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <ShieldCheck size={14} className="text-brand" /> Link Registered Landlord (Requires Landlord Approval)
                </span>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Look up a landlord by exact email, name, or holding company. They must approve the link in their Studio before it becomes active.
                </p>
              </div>
              {form.landlord_id && landlordLinkStatus !== "none" && (
                <StatusPill status={landlordLinkStatus} />
              )}
            </div>

            {form.landlord_id && selectedLandlord ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-ink">{selectedLandlord.name}</p>
                  <p className="text-[11px] text-ink-muted">
                    {selectedLandlord.agency_name || "Registered Landlord"}
                    {selectedLandlord.is_verified_partner ? " · Verified Partner" : ""}
                  </p>
                </div>
                {!lockedCoreTerms && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLandlord(null);
                      onUpdate({ landlord_id: null, landlord_mandate_url: null });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                  >
                    <X size={12} /> Unlink
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search size={13} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-faint" />
                  <input
                    type="text"
                    disabled={lockedCoreTerms}
                    value={landlordQuery}
                    onChange={(e) => setLandlordQuery(e.target.value)}
                    placeholder="Type landlord email, full name, or firm (min 2 chars)..."
                    className="input-field pl-9 text-xs"
                  />
                </div>
                {searchingLandlord && (
                  <p className="text-[11px] text-ink-muted">Searching registered landlords...</p>
                )}
                {!searchingLandlord && landlordMatches.length > 0 && (
                  <div className="divide-y divide-line rounded-xl border border-line bg-white">
                    {landlordMatches.map((ll) => (
                      <button
                        key={ll.id}
                        type="button"
                        onClick={() => {
                          setSelectedLandlord(ll);
                          setLandlordQuery("");
                          setLandlordMatches([]);
                          onUpdate({ landlord_id: ll.id });
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs hover:bg-stone"
                      >
                        <span>
                          <strong className="font-semibold text-ink">{ll.name}</strong>
                          <span className="ml-2 text-ink-muted">{ll.agency_name || "Landlord"}</span>
                        </span>
                        <span className="font-medium text-brand">Request Link</span>
                      </button>
                    ))}
                  </div>
                )}
                {!searchingLandlord && landlordQuery.trim().length >= 2 && landlordMatches.length === 0 && (
                  <p className="text-[11px] text-ink-muted">No matching active landlords found.</p>
                )}
              </div>
            )}

            {form.landlord_id && (
              <div className="space-y-1.5 pt-1">
                <span className="block text-[11px] font-medium text-ink-muted">
                  Authority-to-Market / Mandate Letter (Optional)
                </span>
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-line-strong bg-white px-3 py-2 text-xs text-ink hover:bg-stone/50">
                  <span className="inline-flex items-center gap-2 truncate">
                    <UploadCloud size={14} className="shrink-0 text-ink-muted" />
                    <span className="truncate">
                      {uploadingMandate
                        ? "Uploading mandate..."
                        : form.landlord_mandate_url
                          ? `Attached: ${form.landlord_mandate_url}`
                          : "Attach signed mandate (PDF or image)"}
                    </span>
                  </span>
                  <input
                    type="file"
                    disabled={lockedCoreTerms}
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => handleMandateUpload(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="space-y-2 sm:col-span-2 rounded-2xl border border-line bg-stone/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <ShieldCheck size={14} className="text-brand" /> Link Licensed Agent (Requires Agent Acceptance)
                </span>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Look up a licensed agent by name, email, or agency. They must accept the assignment in their Studio before representing this listing publicly.
                </p>
              </div>
              {form.agent_id && agentLinkStatus !== "none" && (
                <StatusPill status={agentLinkStatus} />
              )}
            </div>

            {form.agent_id && selectedAgent ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-ink">{selectedAgent.name}</p>
                  <p className="text-[11px] text-ink-muted">
                    {selectedAgent.agency_name || "Licensed Agent"}
                    {selectedAgent.is_verified_partner ? " · Verified Partner" : ""}
                  </p>
                </div>
                {!lockedCoreTerms && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgent(null);
                      onUpdate({ agent_id: null });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                  >
                    <X size={12} /> Unlink
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search size={13} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-faint" />
                  <input
                    type="text"
                    disabled={lockedCoreTerms}
                    value={agentQuery}
                    onChange={(e) => setAgentQuery(e.target.value)}
                    placeholder="Type agent name, email, or agency (min 2 chars)..."
                    className="input-field pl-9 text-xs"
                  />
                </div>
                {searchingAgent && (
                  <p className="text-[11px] text-ink-muted">Searching licensed agents...</p>
                )}
                {!searchingAgent && agentMatches.length > 0 && (
                  <div className="divide-y divide-line rounded-xl border border-line bg-white">
                    {agentMatches.map((ag) => (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => {
                          setSelectedAgent(ag);
                          setAgentQuery("");
                          setAgentMatches([]);
                          onUpdate({ agent_id: ag.id });
                        }}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs hover:bg-stone"
                      >
                        <span>
                          <strong className="font-semibold text-ink">{ag.name}</strong>
                          <span className="ml-2 text-ink-muted">{ag.agency_name || "Agent"}</span>
                        </span>
                        <span className="font-medium text-brand">Request Agent</span>
                      </button>
                    ))}
                  </div>
                )}
                {!searchingAgent && agentQuery.trim().length >= 2 && agentMatches.length === 0 && (
                  <p className="text-[11px] text-ink-muted">No matching active agents found.</p>
                )}
              </div>
            )}
          </div>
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
