import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  LogOut,
  RotateCcw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { GlassBentoCard } from "../../components/ui";
import {
  PropertyBasicsLivePreview,
  PropertyBasicsSection,
  PropertyLocationPicker,
  PropertyPricingSection,
  PropertySpecsMediaSection,
  PropertyTitlePartnersSection,
  ReviewFeedbackBanner,
  type DraftInferenceMeta,
  type ReadinessItem,
} from "../../features/properties";
import { propertiesApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { cn, formatDate } from "../../lib/format";
import { normalizePropertyGallery } from "../../lib/media";
import {
  cascadeRoomConfigFromBedrooms,
  inferDefaultsForDraft,
  inferFromHeadline,
  saveUploaderPreference,
} from "../../lib/property-inference";
import type {
  AgentLinkStatus,
  LandlordLinkStatus,
  ListingType,
  Property,
  PropertyPayload,
  PropertyStatus,
  UserSummary,
} from "../../types";

const EMPTY_FORM: PropertyPayload = {
  title: "",
  summary: "",
  description: "",
  listing_type: "buy",
  property_type: "duplex",
  price_ngn: 0,
  rent_period: "one_time",
  agency_fee_ngn: 0,
  agency_fee_mode: "percent",
  agency_fee_pct: 10,
  legal_fee_ngn: 0,
  legal_fee_mode: "percent",
  legal_fee_pct: 5,
  caution_fee_ngn: 0,
  caution_fee_mode: "fixed",
  caution_fee_pct: null,
  service_charge_ngn: 0,
  service_charge_mode: "fixed",
  service_charge_pct: null,
  inspection_fee_ngn: 0,
  inspection_mode: "optional",
  state: "",
  city: "",
  area: "",
  address: "",
  latitude: null,
  longitude: null,
  bedrooms: 0,
  bathrooms: 0,
  toilets: 0,
  parking_spaces: 0,
  floors: 0,
  area_sqm: 0,
  furnishing: "unfurnished",
  amenities: [],
  images: [],
  gallery: [],
  title_document_type: "c_of_o",
  title_document_url: null,
  landlord_id: null,
  landlord_mandate_url: null,
  agent_id: null,
};

const WIZARD_STEPS = [
  { id: "basics", label: "Basics", shortTitle: "1. Basics" },
  { id: "location", label: "Location", shortTitle: "2. Location" },
  { id: "pricing", label: "Pricing", shortTitle: "3. Pricing" },
  { id: "space_media", label: "Rooms & Photos", shortTitle: "4. Rooms & Photos" },
  { id: "title_review", label: "Title & Review", shortTitle: "5. Title & Review" },
] as const;

const INFERRED_FIELD_KEYS = [
  "bedrooms",
  "bathrooms",
  "toilets",
  "parking_spaces",
  "floors",
  "area_sqm",
  "furnishing",
  "title_document_type",
] as const;

function hasMeaningfulDraftContent(draft: Partial<PropertyPayload>): boolean {
  return Boolean(
    draft.title?.trim() ||
      draft.summary?.trim() ||
      draft.description?.trim() ||
      draft.state?.trim() ||
      draft.area?.trim() ||
      (draft.price_ngn ?? 0) > 0 ||
      (draft.gallery?.length ?? 0) > 0 ||
      (draft.images?.length ?? 0) > 0,
  );
}

function readLocalDraft(storageKey: string): PropertyPayload | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PropertyPayload>;
    if (!parsed || typeof parsed !== "object" || !hasMeaningfulDraftContent(parsed)) {
      return null;
    }
    return {
      ...EMPTY_FORM,
      ...parsed,
      gallery: normalizePropertyGallery(parsed.gallery, parsed.images),
    };
  } catch {
    return null;
  }
}

export function StudioPropertyEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isEditing = Boolean(id);
  const draftStorageKey = isEditing
    ? `jajarent.draft:property:edit:${id}`
    : "jajarent.draft:property:new";

  const [stepIndex, setStepIndex] = useState(0);
  const [form, setForm] = useState<PropertyPayload>(() => {
    if (!isEditing) {
      return readLocalDraft("jajarent.draft:property:new") ?? EMPTY_FORM;
    }
    return EMPTY_FORM;
  });
  const [restoredDraft, setRestoredDraft] = useState<boolean>(
    () => !isEditing && readLocalDraft("jajarent.draft:property:new") !== null,
  );
  const [pastListings, setPastListings] = useState<Property[]>([]);
  const [inferredApplied, setInferredApplied] = useState(false);

  const [status, setStatus] = useState<PropertyStatus | undefined>();
  const [reviewNotes, setReviewNotes] = useState<string | null>(null);
  const [hasPendingEdit, setHasPendingEdit] = useState(false);
  const [draftExpiresAt, setDraftExpiresAt] = useState<string | null>(null);
  const [landlordLinkStatus, setLandlordLinkStatus] = useState<LandlordLinkStatus>("none");
  const [initialLandlord, setInitialLandlord] = useState<UserSummary | null>(null);
  const [agentLinkStatus, setAgentLinkStatus] = useState<AgentLinkStatus>("none");
  const [initialAgent, setInitialAgent] = useState<UserSummary | null>(null);
  const [extendingDraft, setExtendingDraft] = useState(false);
  const [justSavedDraft, setJustSavedDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [savedLocallyAt, setSavedLocallyAt] = useState<string>("");

  const touchedFieldsRef = useRef<Set<string>>(new Set());
  const editLoadedRef = useRef(false);
  const editDirtyRef = useRef(false);

  // Mark restored draft fields as touched so auto-inference does not overwrite user draft values
  useEffect(() => {
    if (!isEditing && restoredDraft) {
      for (const key of INFERRED_FIELD_KEYS) {
        touchedFieldsRef.current.add(key);
      }
    }
  }, [isEditing, restoredDraft]);

  // Load existing listing when editing
  useEffect(() => {
    if (!id) {
      editLoadedRef.current = false;
      editDirtyRef.current = false;
      return;
    }
    editLoadedRef.current = false;
    editDirtyRef.current = false;
    propertiesApi.getDetail(id).then((prop) => {
      setStatus(prop.status);
      setReviewNotes(prop.review_notes ?? null);
      setHasPendingEdit(Boolean(prop.has_pending_edit));
      setDraftExpiresAt(prop.draft_expires_at ?? null);
      setLandlordLinkStatus(prop.landlord_link_status ?? "none");
      setInitialLandlord(prop.landlord ?? null);
      setAgentLinkStatus(prop.agent_link_status ?? "none");
      setInitialAgent(prop.agent ?? null);
      const serverForm: PropertyPayload = {
        title: prop.title,
        summary: prop.summary,
        description: prop.description,
        listing_type: prop.listing_type,
        property_type: prop.property_type,
        price_ngn: prop.price_ngn,
        rent_period: prop.rent_period,
        agency_fee_ngn: prop.agency_fee_ngn,
        agency_fee_mode: prop.agency_fee_mode ?? "fixed",
        agency_fee_pct: prop.agency_fee_pct ?? null,
        legal_fee_ngn: prop.legal_fee_ngn,
        legal_fee_mode: prop.legal_fee_mode ?? "fixed",
        legal_fee_pct: prop.legal_fee_pct ?? null,
        caution_fee_ngn: prop.caution_fee_ngn,
        caution_fee_mode: prop.caution_fee_mode ?? "fixed",
        caution_fee_pct: prop.caution_fee_pct ?? null,
        service_charge_ngn: prop.service_charge_ngn,
        service_charge_mode: prop.service_charge_mode ?? "fixed",
        service_charge_pct: prop.service_charge_pct ?? null,
        inspection_fee_ngn: prop.inspection_fee_ngn ?? 0,
        inspection_mode: prop.inspection_mode ?? "optional",
        state: prop.state,
        city: prop.city,
        area: prop.area,
        address: prop.address,
        latitude: prop.latitude ?? null,
        longitude: prop.longitude ?? null,
        bedrooms: prop.bedrooms,
        bathrooms: prop.bathrooms,
        toilets: prop.toilets,
        parking_spaces: prop.parking_spaces,
        floors: prop.floors,
        area_sqm: prop.area_sqm,
        furnishing: prop.furnishing,
        amenities: prop.amenities,
        images: prop.images,
        gallery: normalizePropertyGallery(prop.gallery, prop.images),
        title_document_type: prop.title_document_type,
        title_document_url: prop.title_document_url,
        landlord_id: prop.landlord_id,
        landlord_mandate_url: prop.landlord_mandate_url ?? null,
        agent_id: prop.agent_id,
      };
      const localOverlay = readLocalDraft(`jajarent.draft:property:edit:${id}`);
      if (localOverlay) {
        setForm(localOverlay);
        editDirtyRef.current = true;
      } else {
        setForm(serverForm);
      }
      editLoadedRef.current = true;
    });
  }, [id]);

  // Load uploader's past listings in background for smart defaults
  useEffect(() => {
    if (isEditing) return;
    let active = true;
    propertiesApi
      .listMine()
      .then((rows) => {
        if (active) setPastListings(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isEditing]);

  const inferredResult = useMemo(
    () =>
      inferDefaultsForDraft(
        pastListings,
        form.property_type,
        form.listing_type,
        user?.id,
      ),
    [pastListings, form.property_type, form.listing_type, user?.id],
  );

  // Auto-apply inferred defaults to untouched fields on new drafts
  useEffect(() => {
    if (isEditing || restoredDraft) return;
    setForm((prev) => {
      const nextPatch: Partial<PropertyPayload> = {};
      let changed = false;
      for (const [k, v] of Object.entries(inferredResult.patch)) {
        if (!touchedFieldsRef.current.has(k) && v !== undefined) {
          const key = k as keyof PropertyPayload;
          if (prev[key] !== v) {
            (nextPatch as Record<string, unknown>)[key] = v;
            changed = true;
          }
        }
      }
      return changed ? { ...prev, ...nextPatch } : prev;
    });
    setInferredApplied(true);
  }, [isEditing, restoredDraft, inferredResult]);

  // Debounced auto-save to localStorage
  useEffect(() => {
    if (isEditing && (!editLoadedRef.current || !editDirtyRef.current)) return;
    if (!isEditing && !hasMeaningfulDraftContent(form)) return;

    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(draftStorageKey, JSON.stringify(form));
        const nowLabel = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        setSavedLocallyAt(nowLabel);
      } catch {
        /* ignore storage quota errors */
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [form, draftStorageKey, isEditing]);

  function updateForm(patch: Partial<PropertyPayload>, markTouched = true) {
    if (markTouched) {
      for (const key of Object.keys(patch)) {
        touchedFieldsRef.current.add(key);
      }
    }
    if (isEditing) {
      editDirtyRef.current = true;
    }
    setForm((prev) => ({ ...prev, ...patch }));
  }

  function handleListingTypeChange(next: ListingType) {
    const patch: Partial<PropertyPayload> = {
      listing_type: next,
      rent_period:
        next === "rent" || next === "commercial"
          ? "yearly"
          : next === "shortlet"
            ? "nightly"
            : "one_time",
    };

    if (!touchedFieldsRef.current.has("property_type")) {
      if (next === "land") patch.property_type = "land_plot";
      else if (next === "commercial") patch.property_type = "commercial_space";
      else if (form.property_type === "land_plot" || form.property_type === "commercial_space") {
        patch.property_type = "duplex";
      }
    }
    if (!touchedFieldsRef.current.has("furnishing") && next === "shortlet") {
      patch.furnishing = "furnished";
    }

    if (isEditing) editDirtyRef.current = true;
    touchedFieldsRef.current.add("listing_type");
    touchedFieldsRef.current.add("rent_period");
    setForm((prev) => ({ ...prev, ...patch }));
  }

  function handlePropertyTypeChange(nextType: string) {
    touchedFieldsRef.current.add("property_type");
    if (isEditing) editDirtyRef.current = true;
    setForm((prev) => ({ ...prev, property_type: nextType }));
  }

  function handleBedroomsChange(bedrooms: number) {
    touchedFieldsRef.current.add("bedrooms");
    const patch = cascadeRoomConfigFromBedrooms(bedrooms, touchedFieldsRef.current);
    if (isEditing) editDirtyRef.current = true;
    setForm((prev) => ({ ...prev, ...patch }));
  }

  function applyInferredDefaults() {
    for (const key of Object.keys(inferredResult.patch)) {
      touchedFieldsRef.current.delete(key);
    }
    if (isEditing) editDirtyRef.current = true;
    setForm((prev) => ({ ...prev, ...inferredResult.patch }));
    setInferredApplied(true);
  }

  function resetRoomsToZero() {
    const zeroPatch: Partial<PropertyPayload> = {
      bedrooms: 0,
      bathrooms: 0,
      toilets: 0,
      parking_spaces: 0,
      floors: 0,
    };
    updateForm(zeroPatch, true);
    setInferredApplied(false);
  }

  function startFreshDraft() {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      /* ignore */
    }
    touchedFieldsRef.current.clear();
    setRestoredDraft(false);
    setSavedLocallyAt("");
    setError("");
    const freshDefaults = inferDefaultsForDraft(
      pastListings,
      EMPTY_FORM.property_type,
      EMPTY_FORM.listing_type,
      user?.id,
    );
    setForm({ ...EMPTY_FORM, ...freshDefaults.patch });
    setInferredApplied(true);
    setStepIndex(0);
  }

  const headlineClues = useMemo(() => inferFromHeadline(form.title), [form.title]);

  function applyHeadlineClues() {
    const patch: Partial<PropertyPayload> = {};
    if (headlineClues.property_type && headlineClues.property_type !== form.property_type) {
      patch.property_type = headlineClues.property_type;
      touchedFieldsRef.current.add("property_type");
    }
    if (headlineClues.bedrooms !== undefined && headlineClues.bedrooms !== form.bedrooms) {
      touchedFieldsRef.current.add("bedrooms");
      Object.assign(
        patch,
        cascadeRoomConfigFromBedrooms(headlineClues.bedrooms, touchedFieldsRef.current),
      );
    }
    const addedAmenities = headlineClues.amenities.filter((a) => !form.amenities.includes(a));
    if (addedAmenities.length > 0) {
      patch.amenities = [...form.amenities, ...addedAmenities];
      touchedFieldsRef.current.add("amenities");
    }
    if (Object.keys(patch).length > 0) {
      if (isEditing) editDirtyRef.current = true;
      setForm((prev) => ({ ...prev, ...patch }));
    }
  }

  const inferenceMeta: DraftInferenceMeta | null = isEditing
    ? null
    : {
        source: inferredResult.source,
        reason: inferredResult.reason,
        suggestedAmenities: inferredResult.suggestedAmenities,
        applied: inferredApplied,
      };

  const stepComplete = [
    form.title.trim().length > 0,
    Boolean(form.state.trim() && (form.area.trim() || form.city.trim())),
    form.price_ngn > 0,
    (form.gallery?.length ?? form.images.length) > 0,
    Boolean(form.title_document_type),
  ];

  const readinessItems: ReadinessItem[] = [
    {
      label: "Property headline",
      ok: form.title.trim().length > 0,
      required: true,
      stepIndex: 0,
    },
    {
      label: "Nigerian state & neighborhood / city",
      ok: Boolean(form.state.trim() && (form.area.trim() || form.city.trim())),
      required: true,
      stepIndex: 1,
    },
    {
      label: "Base price / rent (₦)",
      ok: form.price_ngn > 0,
      required: true,
      stepIndex: 2,
    },
    {
      label: "At least 1 photo in a room section",
      ok: (form.gallery?.length ?? form.images.length) > 0,
      required: false,
      stepIndex: 3,
    },
    {
      label: "Title document type selected",
      ok: Boolean(form.title_document_type),
      required: true,
      stepIndex: 4,
    },
    {
      label: "Title document scan uploaded",
      ok: Boolean(form.title_document_url),
      required: false,
      stepIndex: 4,
    },
  ];

  async function persist(submitForReview: boolean) {
    setError("");
    setToast("");

    if (!form.title.trim()) {
      setError("Please enter a property headline.");
      setStepIndex(0);
      return;
    }

    if (submitForReview && !form.state.trim()) {
      setError("Please search and select a Nigerian location (state is required).");
      setStepIndex(1);
      return;
    }
    if (submitForReview && !(form.area.trim() || form.city.trim())) {
      setError("Please specify a neighborhood, area, or city before submitting for review.");
      setStepIndex(1);
      return;
    }
    if (submitForReview && form.price_ngn <= 0) {
      setError("Please enter a valid price before submitting for review.");
      setStepIndex(2);
      return;
    }

    const trimmedState = form.state.trim();
    const trimmedArea = form.area.trim();
    const payload: PropertyPayload = {
      ...form,
      state: trimmedState,
      area: trimmedArea,
      city: form.city.trim() || trimmedArea || trimmedState,
      address: form.address.trim(),
    };

    setSaving(true);
    setJustSavedDraft(false);
    try {
      saveUploaderPreference(user?.id, payload);
      if (isEditing && id) {
        const isLive = status === "published" || status === "reserved";
        const updatePayload: Partial<PropertyPayload> =
          status === "reserved" && user?.role !== "admin"
            ? {
                title: payload.title,
                summary: payload.summary,
                description: payload.description,
                bedrooms: payload.bedrooms,
                bathrooms: payload.bathrooms,
                toilets: payload.toilets,
                parking_spaces: payload.parking_spaces,
                floors: payload.floors,
                area_sqm: payload.area_sqm,
                furnishing: payload.furnishing,
                amenities: payload.amenities,
                images: payload.images,
                gallery: payload.gallery,
              }
            : payload;
        const updated = await propertiesApi.update(id, updatePayload);
        setStatus(updated.status);
        setHasPendingEdit(Boolean(updated.has_pending_edit));
        setDraftExpiresAt(updated.draft_expires_at ?? null);
        setLandlordLinkStatus(updated.landlord_link_status ?? "none");
        setAgentLinkStatus(updated.agent_link_status ?? "none");
        if (updated.landlord) setInitialLandlord(updated.landlord);
        if (updated.agent) setInitialAgent(updated.agent);
        if (
          submitForReview &&
          ["draft", "changes_requested"].includes(updated.status)
        ) {
          await propertiesApi.submitForReview(id);
        }
        try {
          localStorage.removeItem(draftStorageKey);
        } catch {
          /* ignore */
        }
        editDirtyRef.current = false;
        setSavedLocallyAt("");
        if (submitForReview) {
          navigate("/studio/properties");
        } else if (isLive) {
          setToast("Edits submitted for Admin review. Your listing remains live while reviewed.");
        } else {
          setToast("Draft saved.");
          setJustSavedDraft(true);
        }
      } else {
        const created = await propertiesApi.create({
          ...payload,
          submit_for_review: submitForReview,
        });
        try {
          localStorage.removeItem(draftStorageKey);
        } catch {
          /* ignore */
        }
        setSavedLocallyAt("");
        setRestoredDraft(false);
        setStatus(created.status);
        setDraftExpiresAt(created.draft_expires_at ?? null);
        if (submitForReview) {
          navigate("/studio/properties");
        } else {
          setToast("Draft saved to your studio.");
          setJustSavedDraft(true);
          navigate(`/studio/properties/${created.id}/edit`, { replace: true });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save property");
    } finally {
      setSaving(false);
    }
  }

  async function handleExtendDraft() {
    if (!id) return;
    setExtendingDraft(true);
    setError("");
    try {
      const res = await propertiesApi.extendDraft(id);
      setDraftExpiresAt(res.draft_expires_at ?? null);
      setToast("Draft extended by 30 days.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extend draft");
    } finally {
      setExtendingDraft(false);
    }
  }

  const lockedCoreTerms = status === "reserved" && user?.role !== "admin";
  const isLiveListing = status === "published" || status === "reserved";
  const canSubmitReview = !status || status === "draft" || status === "changes_requested";
  const saveButtonLabel = isLiveListing ? "Submit Edits for Review" : isEditing ? "Save Changes" : "Save Draft";

  const currentStep = WIZARD_STEPS[stepIndex];
  const nextStep = WIZARD_STEPS[stepIndex + 1];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void persist(false);
      }}
      className="space-y-6 pb-24"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-semibold text-ink">
              {isEditing ? "Edit Property Listing" : "New Property Draft"}
            </h1>
            {savedLocallyAt && (
              <span className="rounded-full border border-line bg-white/80 px-2.5 py-0.5 text-[11px] text-ink-muted">
                Saved locally · {savedLocallyAt}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-ink-muted">
            Move freely between steps. Save privately as a draft anytime or submit for Admin review.
          </p>
        </div>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2.5 text-xs font-medium text-ink hover:bg-stone disabled:opacity-50"
          >
            <Save size={14} /> {saveButtonLabel}
          </button>
          {canSubmitReview && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void persist(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Send size={14} /> Submit for Review
            </button>
          )}
        </div>
      </div>

      {/* Restored local draft banner */}
      {restoredDraft && !isEditing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/20 bg-brand-soft/60 px-4 py-3 text-xs text-ink">
          <span className="inline-flex items-center gap-2 font-medium">
            <Sparkles size={14} className="text-brand" />
            Restored your unfinished draft from this browser.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startFreshDraft}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 font-medium text-ink hover:bg-stone"
            >
              <RotateCcw size={12} /> Start fresh
            </button>
            <button
              type="button"
              onClick={() => setRestoredDraft(false)}
              className="rounded-full px-2.5 py-1 text-ink-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <ReviewFeedbackBanner
        status={status}
        reviewNotes={reviewNotes}
        hasPendingEdit={hasPendingEdit}
        isAdmin={user?.role === "admin"}
      />
      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-danger">
          {error}
        </p>
      )}
      {(toast || justSavedDraft) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
          <div>
            <p className="font-semibold">{toast || "Draft saved."}</p>
            {draftExpiresAt && (status === "draft" || status === "changes_requested") && (
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-emerald-800">
                <Clock size={12} /> Draft valid until {formatDate(draftExpiresAt)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {id && (status === "draft" || status === "changes_requested") && (
              <>
                <button
                  type="button"
                  disabled={extendingDraft}
                  onClick={() => void handleExtendDraft()}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
                >
                  <Clock size={12} /> {extendingDraft ? "Extending..." : "Extend (+30 days)"}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persist(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-hover"
                >
                  <Send size={12} /> Submit for Review
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => navigate("/studio/properties")}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 font-medium text-ink hover:bg-stone"
            >
              <LogOut size={12} /> Exit to My Listings
            </button>
          </div>
        </div>
      )}

      {/* 5-step free-jump navigation rail */}
      <nav
        aria-label="Drafting steps"
        className="flex gap-2 overflow-x-auto rounded-2xl border border-line bg-white/80 p-1.5 backdrop-blur-md"
      >
        {WIZARD_STEPS.map((step, idx) => {
          const isCurrent = idx === stepIndex;
          const isDone = stepComplete[idx];
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => {
                setError("");
                setStepIndex(idx);
              }}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all",
                isCurrent
                  ? "bg-ink text-white shadow-xs"
                  : "text-ink-muted hover:bg-stone hover:text-ink",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold",
                  isCurrent
                    ? "bg-white/20 text-white"
                    : isDone
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-stone text-ink-muted",
                )}
              >
                {isDone && !isCurrent ? <Check size={11} /> : idx + 1}
              </span>
              <span>{step.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Active step panel */}
      {currentStep.id === "basics" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <PropertyBasicsSection
            form={form}
            onUpdate={updateForm}
            headlineClues={headlineClues}
            onApplyHeadlineClues={applyHeadlineClues}
            onListingTypeChange={handleListingTypeChange}
            onPropertyTypeChange={handlePropertyTypeChange}
          />
          <div className="lg:sticky lg:top-24">
            <PropertyBasicsLivePreview form={form} />
          </div>
        </div>
      )}

      {currentStep.id === "location" && (
        <GlassBentoCard title="2. Nigerian Location">
          <PropertyLocationPicker form={form} onUpdate={updateForm} />
        </GlassBentoCard>
      )}

      {currentStep.id === "pricing" && (
        <PropertyPricingSection
          form={form}
          onUpdate={updateForm}
          lockedCoreTerms={lockedCoreTerms}
        />
      )}

      {currentStep.id === "space_media" && (
        <PropertySpecsMediaSection
          form={form}
          onUpdate={updateForm}
          inferenceMeta={inferenceMeta}
          onApplyInferred={applyInferredDefaults}
          onResetRooms={resetRoomsToZero}
          onBedroomsChange={handleBedroomsChange}
        />
      )}

      {currentStep.id === "title_review" && (
        <PropertyTitlePartnersSection
          form={form}
          onUpdate={updateForm}
          readinessItems={readinessItems}
          onJumpToStep={(idx) => setStepIndex(idx)}
          lockedCoreTerms={lockedCoreTerms}
          landlordLinkStatus={landlordLinkStatus}
          initialLandlord={initialLandlord}
          agentLinkStatus={agentLinkStatus}
          initialAgent={initialAgent}
        />
      )}

      {/* Sticky bottom navigation bar */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/95 px-4 py-3 shadow-elevated backdrop-blur-md md:bottom-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-stone disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-9"
          >
            <ChevronLeft size={14} /> Back
          </button>
          <span className="text-xs font-medium text-ink-muted">
            Step {stepIndex + 1} of {WIZARD_STEPS.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone disabled:opacity-50 sm:min-h-9"
          >
            <Save size={13} /> {saveButtonLabel}
          </button>

          {nextStep ? (
            <button
              type="button"
              onClick={() => {
                setError("");
                setStepIndex((i) => Math.min(WIZARD_STEPS.length - 1, i + 1));
              }}
              className="inline-flex min-h-10 items-center gap-1 rounded-full bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover sm:min-h-9"
            >
              Next: {nextStep.label} <ChevronRight size={14} />
            </button>
          ) : canSubmitReview ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void persist(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 sm:min-h-9"
            >
              <Send size={13} /> Submit for Review
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
