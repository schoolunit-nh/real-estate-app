import { useCallback, useEffect, useState } from "react";
// import { RefreshCw, WifiOff } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import {
  // AboutSection,
  CityBentoGrid,
  HeroSection,
  PropertyCard,
  RecommendedForYouSection,
  ServicesAccordion,
} from "../../features/marketplace";
import { propertiesApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import {
  cachePropertiesSnapshot,
  readListingsCache,
} from "../../lib/listings-cache";
import { cn } from "../../lib/format";
import {
  setPendingAction,
  consumePendingAction,
} from "../../lib/pending-action";
import {
  getPrimaryLocationHint,
  setLocationOverride,
} from "../../lib/search-clues";
import type { Property, RecommendationsResponse } from "../../types";

const INTENT_TABS: { key: string; label: string }[] = [
  // { key: "all", label: "All" },
  // { key: "buy", label: "Buy" },
  // { key: "rent", label: "Rent" },
  // { key: "shortlet", label: "Shortlet" },
  // { key: "land", label: "Land" },
];

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [recs, setRecs] = useState<RecommendationsResponse | null>(null);
  const [latest, setLatest] = useState<Property[]>([]);
  const [intentTab, setIntentTab] = useState("all");
  const [initialLoading, setInitialLoading] = useState(true);
  const [_offlineBanner, setOfflineBanner] = useState(false);
  const [_retrying, setRetrying] = useState(false);

  const loadHome = useCallback(
    async (overrideLoc?: { area?: string; state?: string }) => {
      setRetrying(true);
      try {
        const hint = overrideLoc ?? getPrimaryLocationHint();
        const [recData, allRows] = await Promise.all([
          propertiesApi.getRecommendations({ ...hint, limit: 4 }),
          propertiesApi.listPublic(),
        ]);
        setRecs(recData);
        setLatest(allRows);
        cachePropertiesSnapshot("home", allRows.slice(0, 12));
        setOfflineBanner(false);
      } catch {
        const cached = readListingsCache<Property[]>("home");
        if (cached?.data?.length) {
          setLatest(cached.data);
        }
        setOfflineBanner(true);
      } finally {
        setRetrying(false);
        setInitialLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadHome();
  }, [loadHome, user?.id]);

  useEffect(() => {
    if (!user) return;
    const action = consumePendingAction("save_property");
    const pid = action?.payload?.propertyId;
    if (typeof pid === "string") {
      propertiesApi
        .saveProperty(pid)
        .then(() => void loadHome())
        .catch(() => {});
    }
  }, [user, loadHome]);

  function handleChangeArea(loc: { area?: string; state?: string }) {
    setLocationOverride(loc);
    void loadHome({ area: loc.area, state: loc.state });
  }

  async function handleToggleSave(propertyId: string, currentlySaved: boolean) {
    if (!user) {
      setPendingAction({
        type: "save_property",
        returnTo: "/",
        payload: { propertyId },
      });
      navigate("/login", { state: { from: "/" } });
      return;
    }
    if (currentlySaved) {
      await propertiesApi.unsaveProperty(propertyId);
    } else {
      await propertiesApi.saveProperty(propertyId);
    }
    const toggle = (list: Property[]) =>
      list.map((p) =>
        p.id === propertyId ? { ...p, is_saved: !currentlySaved } : p,
      );
    setLatest(toggle);
    setRecs((prev) =>
      prev ? { ...prev, recommended: toggle(prev.recommended) } : prev,
    );
  }

  const intentFiltered = latest
    .filter((p) => intentTab === "all" || p.listing_type === intentTab)
    .slice(0, 8);

  return (
    <div>
      {/* {offlineBanner && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span className="flex items-center gap-2 font-medium">
              <WifiOff size={14} />
              Offline or slow connection - showing cached listings where available.
            </span>
            <button
              type="button"
              onClick={() => void loadHome()}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-900 px-3 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw size={12} className={retrying ? "animate-spin" : ""} />
              {retrying ? "Retrying..." : "Retry"}
            </button>
          </div>
        </div>
      )} */}

      <HeroSection />

      {recs && (
        <RecommendedForYouSection
          inferred={recs.inferred_location}
          properties={recs.recommended}
          activeMarkets={recs.active_markets}
          onChangeLocation={handleChangeArea}
          onToggleSave={handleToggleSave}
        />
      )}

      <CityBentoGrid activeMarkets={recs?.active_markets} />

      {/* Explore by Goal (clean intent-tabbed discovery grid) */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
              Explore Homes &amp; Plots
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Browse available properties by how you plan to move or invest.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {INTENT_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setIntentTab(t.key)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                  intentTab === t.key
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-white text-ink-muted hover:text-ink",
                )}
              >
                {t.label}
              </button>
            ))}
            <Link
              to={
                intentTab === "all"
                  ? "/properties"
                  : `/properties?listing_type=${encodeURIComponent(intentTab)}`
              }
              className="rounded-full border border-line px-4 py-1.5 text-xs font-medium text-ink hover:bg-stone"
            >
              View All
            </Link>
          </div>
        </div>

        {initialLoading && latest.length === 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="skeleton-shimmer h-80 rounded-3xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {intentFiltered.map((item) => (
              <PropertyCard
                key={item.id}
                property={item}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>
        )}
      </section>

      <ServicesAccordion />

      {/* <AboutSection /> */}
    </div>
  );
}
