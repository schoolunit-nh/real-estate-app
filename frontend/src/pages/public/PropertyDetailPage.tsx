import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  FileCheck2,
  Heart,
  MapPin,
  MessageSquare,
  Star,
  X,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { NairaPrice, PriceBreakdownTag, StatusPill, TitleBadge } from "../../components/ui";
import { BookInspectionModal, MakeOfferModal } from "../../features/deals";
import {
  AmenitiesSection,
  CertificatesModal,
  MortgageEstimatorCard,
  PartnerContactCard,
  PhotoLightboxModal,
  PropertyBentoGallery,
  PropertyCard,
  WhereYoullBeSection,
  getCertificateLabel,
  type GalleryViewMode,
} from "../../features/marketplace";
import { ReviewModal } from "../../features/reviews/ReviewModal";
import { inquiriesApi, propertiesApi, reviewsApi, type ReviewSummary } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { cn, listingTypeLabel } from "../../lib/format";
import { normalizePropertyGallery } from "../../lib/media";
import { consumePendingAction, setPendingAction } from "../../lib/pending-action";
import type { Property, PropertyDetail } from "../../types";

const AREA_SQM_LISTING_TYPES = new Set(["buy", "land", "off_plan", "commercial"]);
const FLOORS_LISTING_TYPES = new Set(["buy", "off_plan", "commercial"]);

export function PropertyDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const [property, setProperty] = useState<PropertyDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [similar, setSimilar] = useState<Property[]>([]);
  const [saved, setSaved] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryMode, setGalleryMode] = useState<GalleryViewMode>("tour");
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [offerOpen, setOfferOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [certsOpen, setCertsOpen] = useState(false);
  const [reviewsSummary, setReviewsSummary] = useState<ReviewSummary | null>(null);
  const [agentReviews, setAgentReviews] = useState<ReviewSummary | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setReviewsSummary(null);
    setAgentReviews(null);
    propertiesApi
      .getDetail(slug, true)
      .then((detail) => {
        if (!active) return;
        setNotFound(false);
        setProperty(detail);
        setSaved(Boolean(detail.is_saved));
        reviewsApi
          .listForProperty(detail.id)
          .then((res) => {
            if (active) setReviewsSummary(res);
          })
          .catch(() => { });
        const partnerId = detail.agent_id || detail.landlord_id || detail.created_by_id;
        if (partnerId) {
          reviewsApi
            .listForAgent(partnerId)
            .then((res) => {
              if (active) setAgentReviews(res);
            })
            .catch(() => { });
        }
        if (detail.status === "sold" || detail.status === "rented") {
          propertiesApi
            .getSimilar(detail.slug, 4)
            .then((rows) => {
              if (active) setSimilar(rows);
            })
            .catch(() => { });
        }
      })
      .catch(() => {
        if (!active) return;
        setProperty(null);
        setNotFound(true);
        propertiesApi
          .getSimilar(slug, 4)
          .then((rows) => {
            if (active) setSimilar(rows);
          })
          .catch(() => { });
      });
    return () => {
      active = false;
    };
  }, [slug]);

  // Resume account-gated action seamlessly after sign-in ("Same listing, action done")
  useEffect(() => {
    if (!user || !property) return;
    const action = consumePendingAction();
    if (!action) return;
    if (action.scrollY > 0) {
      requestAnimationFrame(() => window.scrollTo({ top: action.scrollY }));
    }
    const matchesProp = action.payload?.propertyId === property.id;
    const isTransactable = property.status === "published" || property.status === "reserved";
    if (action.type === "save_property" && matchesProp) {
      propertiesApi
        .saveProperty(property.id)
        .then(() => {
          setSaved(true);
          setToast("Signed in - listing saved to your Customer Portal!");
        })
        .catch(() => { });
    } else if (action.type === "open_booking" && matchesProp && isTransactable) {
      if (hasPermission("inspections.book")) {
        requestAnimationFrame(() => setInspectOpen(true));
      } else {
        setToast("Switch to a Customer account to book an inspection.");
      }
    } else if (action.type === "open_offer" && matchesProp && isTransactable) {
      if (hasPermission("offers.create")) {
        requestAnimationFrame(() => setOfferOpen(true));
      } else {
        setToast("Only Customer or Admin accounts can place offers on listings.");
      }
    } else if (action.type === "start_chat" && matchesProp && isTransactable) {
      if (hasPermission("chat.access")) {
        inquiriesApi
          .startOrGet(
            property.id,
            `Hi, I would like more information about ${property.title}.`,
          )
          .then((thread) => navigate(`/messages?thread=${thread.id}`))
          .catch((err) => setToast(err instanceof Error ? err.message : "Could not open chat"));
      }
    }
  }, [user, property, hasPermission, navigate]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-800" />
            <div>
              <h1 className="font-display text-2xl font-semibold text-ink">
                This listing has been removed or is no longer available
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                Don&apos;t worry - here are verified similar properties currently available.
              </p>
              <Link
                to="/properties"
                className="mt-4 inline-flex rounded-full bg-ink px-4 py-2 text-xs font-medium text-white"
              >
                Browse All Properties
              </Link>
            </div>
          </div>
        </div>
        {similar.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 font-display text-xl font-semibold text-ink">
              Similar Available Listings
            </h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {similar.map((item) => (
                <PropertyCard key={item.id} property={item} />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (!property) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" aria-busy="true">
        <div className="mb-5 space-y-2.5">
          <div className="skeleton-shimmer h-6 w-24 rounded-full" />
          <div className="skeleton-shimmer h-9 w-2/3 max-w-xl rounded-2xl" />
          <div className="skeleton-shimmer h-4 w-56 rounded-lg" />
        </div>
        <div className="grid gap-2.5 md:h-[460px] md:grid-cols-[2fr_1fr_1fr] lg:h-[520px]">
          <div className="skeleton-shimmer h-64 rounded-xl md:h-full" />
          <div className="hidden grid-rows-2 gap-2.5 md:grid">
            <div className="skeleton-shimmer rounded-xl" />
            <div className="skeleton-shimmer rounded-xl" />
          </div>
          <div className="hidden flex-col gap-2.5 md:flex">
            <div className="skeleton-shimmer flex-1 rounded-xl" />
            <div className="skeleton-shimmer h-12 rounded-xl" />
          </div>
        </div>
        <div className="mt-8 grid gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="skeleton-shimmer h-20 rounded-3xl" />
            <div className="skeleton-shimmer h-36 rounded-3xl" />
            <div className="skeleton-shimmer h-48 rounded-3xl" />
          </div>
          <div className="lg:col-span-4">
            <div className="skeleton-shimmer h-72 rounded-3xl" />
          </div>
        </div>
      </div>
    );
  }

  async function handleToggleSave() {
    if (!property) return;
    if (!user) {
      setPendingAction({
        type: "save_property",
        returnTo: `/properties/${property.slug}`,
        payload: { propertyId: property.id },
      });
      navigate("/login", { state: { from: `/properties/${property.slug}` } });
      return;
    }
    try {
      if (saved) {
        await propertiesApi.unsaveProperty(property.id);
        setSaved(false);
        setToast("Removed from your saved listings.");
      } else {
        await propertiesApi.saveProperty(property.id);
        setSaved(true);
        setToast("Saved to your Customer Portal!");
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not update saved state");
    }
  }

  async function handleStartChat() {
    if (!property) return;
    if (!user) {
      setPendingAction({
        type: "start_chat",
        returnTo: `/properties/${property.slug}`,
        payload: { propertyId: property.id },
      });
      navigate("/login", { state: { from: `/properties/${property.slug}` } });
      return;
    }
    try {
      const thread = await inquiriesApi.startOrGet(
        property.id,
        `Hi, I would like more information about ${property.title}.`,
      );
      navigate(`/messages?thread=${thread.id}`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not start inquiry thread");
    }
  }

  const canTransact = property.status === "published" || property.status === "reserved";
  const partner = property.agent ?? property.landlord ?? property.creator;
  const partnerInitials = (partner?.name ?? "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const galleryPhotos = normalizePropertyGallery(property.gallery, property.images);

  const showAreaSqm =
    property.area_sqm > 0 && AREA_SQM_LISTING_TYPES.has(property.listing_type);
  const showFloors =
    property.floors > 1 && FLOORS_LISTING_TYPES.has(property.listing_type);

  const specItems: string[] = [];
  if (property.bedrooms > 0) {
    specItems.push(`${property.bedrooms} ${property.bedrooms === 1 ? "bed" : "beds"}`);
  }
  if (property.bathrooms > 0) {
    specItems.push(`${property.bathrooms} ${property.bathrooms === 1 ? "bath" : "baths"}`);
  }
  if (property.parking_spaces > 0) {
    specItems.push(`${property.parking_spaces} parking`);
  }
  if (showAreaSqm) {
    specItems.push(`${property.area_sqm} m²`);
  }
  if (showFloors) {
    specItems.push(`${property.floors} floors`);
  }

  function requestMakeOffer() {
    if (!property) return;
    if (!user) {
      setPendingAction({
        type: "open_offer",
        returnTo: `/properties/${property.slug}`,
        payload: { propertyId: property.id },
      });
      navigate("/login", { state: { from: `/properties/${property.slug}` } });
      return;
    }
    if (!hasPermission("offers.create")) {
      setToast("Only Customer or Admin accounts can place offers on listings.");
      return;
    }
    setOfferOpen(true);
  }

  function requestBookInspection() {
    if (!property) return;
    if (!user) {
      setPendingAction({
        type: "open_booking",
        returnTo: `/properties/${property.slug}`,
        payload: { propertyId: property.id },
      });
      navigate("/login", { state: { from: `/properties/${property.slug}` } });
      return;
    }
    if (!hasPermission("inspections.book")) {
      setToast("Switch to a Customer account to book an inspection.");
      return;
    }
    setInspectOpen(true);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-8 pb-28 sm:px-6 lg:px-8 lg:pb-12">
      {toast && (
        <div className="fixed right-6 bottom-6 z-50 flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950 shadow-lg">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0 text-emerald-700" /> {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast("")}
            className="rounded-full p-1 text-emerald-800 hover:bg-emerald-100"
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {(property.status === "sold" || property.status === "rented") && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs text-amber-900">
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle size={15} />
            This property has been {property.status}. Explore similar available listings in{" "}
            <strong>{property.area || property.city}</strong> below.
          </span>
          <Link
            to={`/properties?state=${encodeURIComponent(property.state)}&area=${encodeURIComponent(property.area)}`}
            className="rounded-full bg-amber-900 px-3 py-1 text-[11px] font-medium text-white"
          >
            View {property.area || property.city} Listings
          </Link>
        </div>
      )}

      {/* Airbnb-style Title Header above gallery */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-stone px-3 py-1 text-[11px] font-semibold text-ink">
              {listingTypeLabel(property.listing_type)}
            </span>
            {["reserved", "sold", "rented"].includes(property.status) && (
              <StatusPill status={property.status} />
            )}
          </div>
          <h1 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-ink">
            {property.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1 font-medium text-ink">
              <Star size={13} className="fill-amber-400 text-amber-400" />
              {reviewsSummary && reviewsSummary.average_rating !== null && reviewsSummary.total_reviews > 0
                ? `${reviewsSummary.average_rating.toFixed(1)} · ${reviewsSummary.total_reviews} ${reviewsSummary.total_reviews === 1 ? "listing review" : "listing reviews"}`
                : agentReviews && agentReviews.average_rating !== null && agentReviews.total_reviews > 0
                  ? `Agent ${agentReviews.average_rating.toFixed(1)} (${agentReviews.total_reviews}) · New listing`
                  : "New listing"}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin size={13} />
              {property.area ? `${property.area}, ` : ""}
              {property.city}, {property.state}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleToggleSave()}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-colors",
            saved
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-line bg-white text-ink hover:bg-stone",
          )}
        >
          <Heart size={13} className={saved ? "fill-rose-600 text-rose-600" : ""} />
          {saved ? "Saved" : "Save"}
        </button>
      </div>

      <PropertyBentoGallery
        title={property.title}
        photos={galleryPhotos}
        onOpenTour={() => {
          setGalleryMode("tour");
          setGalleryOpen(true);
        }}
        onOpenPhoto={(i) => {
          setGalleryIdx(i);
          setGalleryMode("lightbox");
          setGalleryOpen(true);
        }}
      />

      <div className="mt-8 grid gap-10 lg:grid-cols-12">
        <div className="space-y-7 lg:col-span-8">
          {/* Human-friendly specs & Agent strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">
                {property.property_type.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase())}{" "}
                in {property.area || property.city}
              </h2>
              {specItems.length > 0 && (
                <p className="mt-1 text-sm text-ink-muted">{specItems.join(" · ")}</p>
              )}
            </div>
          </div>

          {/* Meet your Agent */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-stone/40 p-5">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-semibold text-white">
                {partnerInitials}
              </span>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-ink">
                    Listed by {partner?.agency_name || partner?.name || "JajaRent Partner"}
                  </p>
                  {partner?.is_verified_partner && (
                    <BadgeCheck size={15} className="text-emerald-600" />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {partner?.name} · <span className="capitalize">{partner?.role}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink">
              <Star size={13} className="fill-amber-400 text-amber-400" />
              {agentReviews && agentReviews.average_rating !== null && agentReviews.total_reviews > 0 ? (
                <span>
                  <strong>{agentReviews.average_rating.toFixed(1)}</strong> ({agentReviews.total_reviews}{" "}
                  {agentReviews.total_reviews === 1 ? "agent review" : "agent reviews"})
                </span>
              ) : (
                <span className="text-ink-muted">No agent reviews yet</span>
              )}
            </div>
          </div>

          {/* Description */}
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">About this property</h2>
            <p className="mt-2.5 leading-relaxed text-ink-muted">
              {property.description || property.summary}
            </p>
          </div>

          {/* Airbnb-style Icon + Name Amenities */}
          <AmenitiesSection amenities={property.amenities} />

          {/* Dedicated Title & Certificates Section + Popup Trigger */}
          <section className="border-t border-line pt-7">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-line bg-white p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone text-ink">
                  <FileCheck2 size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-ink">Title &amp; Certificates</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <TitleBadge
                      docType={property.title_document_type}
                      verified={property.title_verified}
                      verificationStatus={property.title_verification_status}
                    />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCertsOpen(true)}
                className="btn-tertiary px-4 py-2 text-xs"
              >
                Certificates
              </button>
            </div>
          </section>

          {/* Where you'll be */}
          <WhereYoullBeSection property={property} />

          {/* Verified Customer Reviews */}
          <div className="rounded-3xl border border-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-ink">Verified Customer Reviews</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {reviewsSummary && reviewsSummary.average_rating !== null && reviewsSummary.total_reviews > 0
                    ? `${reviewsSummary.average_rating.toFixed(1)} / 5 average across ${reviewsSummary.total_reviews} verified viewing(s)`
                    : "Only customers who completed a viewing or closing can publish a review."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    navigate("/login", { state: { from: `/properties/${property.slug}` } });
                    return;
                  }
                  setReviewOpen(true);
                }}
                className="rounded-full border border-line bg-stone px-4 py-1.5 text-xs font-medium text-ink hover:bg-white"
              >
                Write a Verified Review
              </button>
            </div>
            {reviewsSummary && reviewsSummary.reviews.length > 0 && (
              <div className="mt-4 space-y-3">
                {reviewsSummary.reviews.map((rev) => (
                  <div key={rev.id} className="rounded-2xl border border-line bg-stone/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {rev.customer?.name ?? "Verified Customer"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <Star size={12} className="fill-amber-400 text-amber-400" /> {rev.rating}.0
                      </span>
                    </div>
                    {rev.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {rev.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-medium text-ink-muted"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Airbnb-style Right Sidebar */}
        <aside className="space-y-5 self-start lg:sticky lg:top-24 lg:col-span-4">
          <PartnerContactCard
            property={property}
            canTransact={canTransact}
            agentRating={agentReviews?.average_rating ?? null}
            agentReviewCount={agentReviews?.total_reviews ?? 0}
            onMakeOffer={requestMakeOffer}
            onBookInspection={requestBookInspection}
            onStartChat={handleStartChat}
          />
          {property.listing_type === "buy" && (
            <MortgageEstimatorCard priceNgn={property.price_ngn} />
          )}
        </aside>
      </div>

      {/* Mobile Sticky Decision Bar (keeps primary CTAs + floating fee breakdown anchored) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-(--shadow-elevated) backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <NairaPrice
                amount={property.price_ngn}
                period={property.rent_period}
                className="text-base font-bold sm:text-lg"
              />
              {property.total_initial_ngn > property.price_ngn && (
                <PriceBreakdownTag
                  compact
                  priceNgn={property.price_ngn}
                  totalInitialNgn={property.total_initial_ngn}
                  agencyFeeNgn={property.agency_fee_ngn}
                  legalFeeNgn={property.legal_fee_ngn}
                  cautionFeeNgn={property.caution_fee_ngn}
                  serviceChargeNgn={property.service_charge_ngn}
                />
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-ink-muted">
              {agentReviews && agentReviews.average_rating !== null && agentReviews.total_reviews > 0
                ? `★ ${agentReviews.average_rating.toFixed(1)} (${agentReviews.total_reviews})${property.title_verified ? " · Doc verified" : " · Doc declared"}`
                : `${getCertificateLabel(property.title_document_type).split(" (")[0]} · ${property.title_verified ? "Verified" : "Unverified"}`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleStartChat}
              aria-label="Message Agent"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink hover:bg-stone"
            >
              <MessageSquare size={15} />
            </button>
            <button
              type="button"
              disabled={!canTransact}
              onClick={requestBookInspection}
              className="btn-secondary px-3 py-2.5 text-xs"
            >
              View
            </button>
            <button
              type="button"
              disabled={!canTransact}
              onClick={requestMakeOffer}
              className="btn-primary px-3.5 py-2.5 text-xs"
            >
              Reserve
            </button>
          </div>
        </div>
      </div>

      {(property.status === "sold" || property.status === "rented") && similar.length > 0 && (
        <section className="mt-12 border-t border-line pt-8">
          <h2 className="mb-4 font-display text-2xl font-semibold text-ink">
            Similar Available in {property.area || property.city}
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {similar.map((item) => (
              <PropertyCard key={item.id} property={item} />
            ))}
          </div>
        </section>
      )}

      <PhotoLightboxModal
        open={galleryOpen}
        mode={galleryMode}
        title={property.title}
        photos={galleryPhotos}
        index={galleryIdx}
        onModeChange={setGalleryMode}
        onIndexChange={setGalleryIdx}
        onClose={() => setGalleryOpen(false)}
      />
      <CertificatesModal
        open={certsOpen}
        onClose={() => setCertsOpen(false)}
        propertyTitle={property.title}
        docType={property.title_document_type}
        docUrl={property.title_document_url}
        verified={property.title_verified}
        verificationStatus={property.title_verification_status}
      />
      <MakeOfferModal
        key={`offer-${property.id}`}
        open={offerOpen}
        onClose={() => setOfferOpen(false)}
        property={property}
        onSuccess={() => setToast("Offer submitted! Track it inside your Customer Portal.")}
      />
      <BookInspectionModal
        key={`inspect-${property.id}`}
        open={inspectOpen}
        onClose={() => setInspectOpen(false)}
        property={property}
        onSuccess={() => setToast("Inspection request sent to the representative.")}
      />
      <ReviewModal
        key={`review-${property.id}`}
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        propertyId={property.id}
        propertyTitle={property.title}
        onSubmitted={(status, flagReason) => {
          if (status === "held") {
            setToast(`Your review was held by moderation: ${flagReason ?? "Policy check"}`);
          } else {
            setToast("Verified review submitted for moderation!");
          }
        }}
      />
    </div>
  );
}
