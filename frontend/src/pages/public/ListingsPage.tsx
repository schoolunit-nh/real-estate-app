import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, ChevronDown, ChevronUp, LayoutGrid, Map as MapIcon, RefreshCw, SlidersHorizontal, WifiOff } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { EmptyState } from "../../components/ui";
import {
  ClosestOptionsPanel,
  FiltersModal,
  ListingsTopBar,
  PropertyCard,
  PropertyMapView,
} from "../../features/marketplace";
import { propertiesApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { cachePropertiesSnapshot, readListingsCache } from "../../lib/listings-cache";
import { consumePendingAction, peekPendingAction, setPendingAction } from "../../lib/pending-action";
import { recordSearchClue } from "../../lib/search-clues";
import type { Property, PropertyFilters, PropertySearchResponse } from "../../types";

const PAGE_SIZE = 16;

export function ListingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [response, setResponse] = useState<PropertySearchResponse | null>(null);
  const [items, setItems] = useState<Property[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isRefreshingMap, setIsRefreshingMap] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  const [sheetSnap, setSheetSnap] = useState<"peek" | "half" | "expanded">("half");
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const sheetDragState = useRef<{ startY: number; startTranslate: number; moved: boolean } | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [viewNotice, setViewNotice] = useState("");

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const getSnapTranslatePercent = (snap: "peek" | "half" | "expanded") =>
    snap === "expanded" ? 0 : snap === "half" ? 46 : 89;
  const [offlineBanner, setOfflineBanner] = useState(false);

  const filters: PropertyFilters = {
    listing_type: searchParams.get("listing_type") || undefined,
    property_type: searchParams.get("property_type") || undefined,
    state: searchParams.get("state") || undefined,
    city: searchParams.get("city") || undefined,
    area: searchParams.get("area") || undefined,
    bedrooms: searchParams.get("bedrooms") ? Number(searchParams.get("bedrooms")) : undefined,
    min_price: searchParams.get("min_price") ? Number(searchParams.get("min_price")) : undefined,
    max_price: searchParams.get("max_price") ? Number(searchParams.get("max_price")) : undefined,
    furnishing: searchParams.get("furnishing") || undefined,
    title_verified: searchParams.get("title_verified") === "true" ? true : undefined,
    q: searchParams.get("q") || undefined,
    sort: searchParams.get("sort") || "newest",
    lat: searchParams.get("lat") ? Number(searchParams.get("lat")) : undefined,
    lng: searchParams.get("lng") ? Number(searchParams.get("lng")) : undefined,
    radius_km: searchParams.get("radius_km") ? Number(searchParams.get("radius_km")) : undefined,
    place_label: searchParams.get("place_label") || undefined,
    ne_lat: searchParams.get("ne_lat") ? Number(searchParams.get("ne_lat")) : undefined,
    ne_lng: searchParams.get("ne_lng") ? Number(searchParams.get("ne_lng")) : undefined,
    sw_lat: searchParams.get("sw_lat") ? Number(searchParams.get("sw_lat")) : undefined,
    sw_lng: searchParams.get("sw_lng") ? Number(searchParams.get("sw_lng")) : undefined,
  };

  const hasBoundsFilter =
    filters.ne_lat !== undefined &&
    filters.ne_lng !== undefined &&
    filters.sw_lat !== undefined &&
    filters.sw_lng !== undefined;

  const queryKey = searchParams.toString() || "all";

  const loadListings = useCallback(async () => {
    const softMapRefresh = viewMode === "map" && hasBoundsFilter && items.length > 0;
    if (softMapRefresh) {
      setIsRefreshingMap(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await propertiesApi.searchPublic({
        ...filters,
        page: 1,
        page_size: PAGE_SIZE,
      });
      setResponse(res);
      setItems(res.items);
      setPage(res.page ?? 1);
      setTotalCount(res.total ?? res.items.length);
      setHasMore(Boolean(res.has_more));
      setOfflineBanner(false);
      if (res.items.length > 0) {
        cachePropertiesSnapshot(queryKey, res.items);
      }
      if (filters.area || filters.state) {
        recordSearchClue({
          area: filters.area,
          state: filters.state,
          listing_type: filters.listing_type,
        });
      }
    } catch {
      const cached = readListingsCache<Property[]>(queryKey);
      if (cached?.data) {
        setItems(cached.data);
        setTotalCount(cached.data.length);
        setHasMore(false);
      }
      setOfflineBanner(true);
    } finally {
      setLoading(false);
      setIsRefreshingMap(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await propertiesApi.searchPublic({
        ...filters,
        page: nextPage,
        page_size: PAGE_SIZE,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const appended = res.items.filter((p) => !seen.has(p.id));
        return [...prev, ...appended];
      });
      setPage(res.page ?? nextPage);
      setTotalCount(res.total ?? totalCount);
      setHasMore(Boolean(res.has_more));
    } catch {
      // Keep existing items on transient failure
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, loading, loadingMore, page, queryKey, totalCount]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  // Infinite scroll sentinel observer (works in List view, Desktop Split Map, and Mobile Bottom Sheet)
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "260px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, viewMode, isDesktop, sheetSnap, items.length]);

  // Resume pending save / alert action after sign-in
  useEffect(() => {
    if (!user) return;
    const peeked = peekPendingAction();
    if (!peeked) return;
    if (peeked.type === "create_alert") {
      const action = consumePendingAction("create_alert");
      if (!action) return;
      propertiesApi
        .createAlert({ filters: (action.payload?.filters as Record<string, unknown>) ?? {} })
        .then(() => setViewNotice("Signed in - your search alert is confirmed!"))
        .catch((err) =>
          setViewNotice(err instanceof Error ? err.message : "Could not save search alert"),
        );
    } else if (peeked.type === "save_property" && peeked.returnTo.startsWith("/properties?")) {
      const action = consumePendingAction("save_property");
      if (typeof action?.payload?.propertyId === "string") {
        const pid = action.payload.propertyId;
        propertiesApi
          .saveProperty(pid)
          .then(() => {
            setItems((prev) => prev.map((p) => (p.id === pid ? { ...p, is_saved: true } : p)));
            setViewNotice("Signed in - listing saved to your Customer Portal!");
          })
          .catch(() => { });
      }
    }
  }, [user]);

  function updateFilters(next: PropertyFilters) {
    const sp = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
    });
    setSearchParams(sp);
  }

  async function handleToggleSave(propertyId: string, currentlySaved: boolean) {
    if (!user) {
      const returnTo = `/properties${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
      setPendingAction({
        type: "save_property",
        returnTo,
        payload: { propertyId },
      });
      navigate("/login", { state: { from: returnTo } });
      return;
    }
    if (currentlySaved) {
      await propertiesApi.unsaveProperty(propertyId);
    } else {
      await propertiesApi.saveProperty(propertyId);
    }
    setItems((prev) =>
      prev.map((p) => (p.id === propertyId ? { ...p, is_saved: !currentlySaved } : p)),
    );
  }

  async function handleSetAlert() {
    if (!user) {
      const returnTo = `/properties${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
      setPendingAction({
        type: "create_alert",
        returnTo,
        payload: { filters },
      });
      navigate("/login", { state: { from: returnTo } });
      return;
    }
    try {
      await propertiesApi.createAlert({
        filters: filters as Record<string, unknown>,
      });
      setViewNotice("Search alert saved! You'll be notified when matching properties publish.");
    } catch (err) {
      setViewNotice(err instanceof Error ? err.message : "Could not save search alert");
    }
  }

  function handleApplyRelaxedFilter(field: string) {
    const next = { ...filters };
    if (field === "bedrooms") next.bedrooms = undefined;
    if (field === "property_type") next.property_type = undefined;
    if (field === "listing_type") next.listing_type = undefined;
    updateFilters(next);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {offlineBanner && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span className="flex items-center gap-2 font-medium">
            <WifiOff size={14} /> Offline or slow connection - showing cached listings. Your filters are preserved.
          </span>
          <button
            type="button"
            onClick={() => void loadListings()}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-900 px-3 py-1 text-[11px] font-medium text-white"
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      {viewNotice && (
        <div className="mb-5 flex items-center justify-between gap-2 rounded-2xl border border-line bg-stone px-4 py-2.5 text-xs text-ink">
          <span>{viewNotice}</span>
          <button
            type="button"
            onClick={() => setViewNotice("")}
            className="text-[11px] font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <ListingsTopBar
        filters={filters}
        onChange={updateFilters}
        onReset={() => setSearchParams({})}
        onOpenFilters={() => setFiltersOpen(true)}
        viewMode={viewMode}
        onChangeViewMode={(mode) => {
          setViewNotice("");
          setViewMode(mode);
        }}
        priceSwapped={response?.price_swapped ?? false}
        areaNotFound={response?.area_not_found ?? false}
        areaSuggestions={response?.area_suggestions ?? []}
      />

      <div className="mt-5 mb-5 flex items-center justify-between">
        <p className="text-xs font-medium text-ink-muted">
          {loading
            ? "Searching available properties..."
            : totalCount > items.length
              ? `Showing ${items.length} of ${totalCount} properties`
              : `${totalCount || items.length} ${(totalCount || items.length) === 1 ? "property" : "properties"} available`}
          {filters.area ? ` in ${filters.area}` : filters.state ? ` in ${filters.state}` : ""}
        </p>
      </div>

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-shimmer h-80 rounded-3xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        response?.closest_options ? (
          <ClosestOptionsPanel
            filters={filters}
            bundle={response.closest_options}
            onSetAlert={handleSetAlert}
            onApplyFilterRelax={handleApplyRelaxedFilter}
            onRestoreOriginalSearch={() => setFiltersOpen(true)}
            onToggleSave={handleToggleSave}
          />
        ) : (
          <EmptyState
            icon={<Building2 size={22} />}
            title="No matching properties"
            description="Try clearing a district or bedroom filter to explore more listings."
            action={
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-white"
              >
                Clear All Filters
              </button>
            }
          />
        )
      ) : viewMode === "map" ? (
        !isDesktop ? (
          /* Mobile Full-Viewport Airbnb Map + 60fps GPU-accelerated Draggable Bottom Sheet */
          <div className="fixed inset-x-0 top-16 bottom-14 z-30 flex flex-col overflow-hidden bg-canvas">
            {/* Compact Mobile Map Header Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur-md">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">
                  {filters.place_label || filters.area || filters.state || "All Nigeria"}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {totalCount || items.length} {(totalCount || items.length) === 1 ? "property" : "properties"}
                  {filters.listing_type ? ` · ${filters.listing_type}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-ink"
                >
                  <SlidersHorizontal size={13} /> Filters
                </button>
              </div>
            </div>

            {/* Full-bleed Map Area + GPU-composited Bottom Sheet */}
            <div className="relative flex-1 min-h-0 overflow-hidden">
              <PropertyMapView
                properties={items}
                rounded={false}
                heightClassName="h-full"
                autoSearchOnMove
                preserveViewport={hasBoundsFilter}
                isFetching={isRefreshingMap || loadingMore}
                onFallbackToList={(reason) => {
                  setViewNotice(reason);
                  setViewMode("list");
                }}
                onSearchBounds={(bounds) => {
                  updateFilters({
                    ...filters,
                    state: undefined,
                    city: undefined,
                    area: undefined,
                    lat: undefined,
                    lng: undefined,
                    radius_km: undefined,
                    place_label: undefined,
                    ...bounds,
                  });
                }}
              />

              <div
                ref={sheetRef}
                style={{
                  transform: `translate3d(0, ${getSnapTranslatePercent(sheetSnap)}%, 0)`,
                }}
                className="absolute inset-x-0 bottom-0 z-[1100] flex h-[88%] flex-col rounded-t-3xl border-t border-line bg-white shadow-2xl transition-transform duration-200 ease-out will-change-transform"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onPointerDown={(e) => {
                    const el = sheetRef.current;
                    if (!el) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    el.style.transition = "none";
                    const rect = el.getBoundingClientRect();
                    sheetDragState.current = {
                      startY: e.clientY,
                      startTranslate: (getSnapTranslatePercent(sheetSnap) / 100) * rect.height,
                      moved: false,
                    };
                  }}
                  onPointerMove={(e) => {
                    const drag = sheetDragState.current;
                    const el = sheetRef.current;
                    if (!drag || !el) return;
                    const deltaY = e.clientY - drag.startY;
                    if (Math.abs(deltaY) > 6) drag.moved = true;
                    const maxPx = el.offsetHeight * 0.89;
                    const nextPx = Math.max(0, Math.min(maxPx, drag.startTranslate + deltaY));
                    el.style.transform = `translate3d(0, ${nextPx}px, 0)`;
                  }}
                  onPointerUp={(e) => {
                    const drag = sheetDragState.current;
                    const el = sheetRef.current;
                    sheetDragState.current = null;
                    if (!drag || !el) return;
                    el.style.transition = "";
                    if (!drag.moved) {
                      setSheetSnap((prev) =>
                        prev === "peek" ? "half" : prev === "half" ? "expanded" : "peek",
                      );
                      return;
                    }
                    const deltaY = e.clientY - drag.startY;
                    const finalPx = drag.startTranslate + deltaY;
                    const ratio = finalPx / Math.max(1, el.offsetHeight);
                    const nextSnap: "peek" | "half" | "expanded" =
                      ratio < 0.25 ? "expanded" : ratio < 0.68 ? "half" : "peek";
                    el.style.transform = `translate3d(0, ${getSnapTranslatePercent(nextSnap)}%, 0)`;
                    setSheetSnap(nextSnap);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setSheetSnap((prev) =>
                        prev === "peek" ? "half" : prev === "half" ? "expanded" : "peek",
                      );
                    }
                  }}
                  className="flex shrink-0 cursor-grab touch-none select-none flex-col items-center gap-1.5 px-4 pt-2.5 pb-3 active:cursor-grabbing"
                >
                  <span className="h-1.5 w-11 rounded-full bg-stone-300" />
                  <div className="flex w-full items-center justify-between text-xs font-semibold text-ink">
                    <span>
                      {totalCount || items.length} {(totalCount || items.length) === 1 ? "property" : "properties"} in view
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                      {sheetSnap === "expanded" ? (
                        <>
                          Show map <ChevronDown size={13} />
                        </>
                      ) : (
                        <>
                          {sheetSnap === "peek" ? "Show list" : "Expand list"} <ChevronUp size={13} />
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div
                  className={`flex-1 overflow-y-auto overscroll-contain px-4 ${
                    sheetSnap === "half" ? "pb-[46dvh]" : "pb-24"
                  }`}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {items.map((prop) => (
                      <PropertyCard
                        key={prop.id}
                        property={prop}
                        onToggleSave={handleToggleSave}
                      />
                    ))}
                  </div>
                  {hasMore && (
                    <div ref={loadMoreRef} className="mt-5 flex justify-center">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() => void loadMore()}
                        className="inline-flex items-center gap-2 rounded-full border border-line bg-stone/70 px-5 py-2.5 text-xs font-semibold text-ink hover:bg-stone disabled:opacity-60"
                      >
                        <RefreshCw size={12} className={loadingMore ? "animate-spin" : ""} />
                        {loadingMore ? "Loading more..." : "Load more properties"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Desktop Split Map */
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div className="grid gap-5 sm:grid-cols-2">
                {items.map((prop) => (
                  <PropertyCard
                    key={prop.id}
                    property={prop}
                    onToggleSave={handleToggleSave}
                  />
                ))}
              </div>
              {hasMore && (
                <div ref={loadMoreRef} className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadMore()}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-6 py-2.5 text-xs font-semibold text-ink shadow-xs hover:border-ink disabled:opacity-60"
                  >
                    <RefreshCw size={12} className={loadingMore ? "animate-spin" : ""} />
                    {loadingMore
                      ? "Loading more..."
                      : `Load more (${items.length} of ${totalCount})`}
                  </button>
                </div>
              )}
            </div>
            <div className="self-start lg:sticky lg:top-24 lg:col-span-5">
              <PropertyMapView
                properties={items}
                autoSearchOnMove
                preserveViewport={hasBoundsFilter}
                isFetching={isRefreshingMap || loadingMore}
                onFallbackToList={(reason) => {
                  setViewNotice(reason);
                  setViewMode("list");
                }}
                onSearchBounds={(bounds) => {
                  updateFilters({
                    ...filters,
                    state: undefined,
                    city: undefined,
                    area: undefined,
                    lat: undefined,
                    lng: undefined,
                    radius_km: undefined,
                    place_label: undefined,
                    ...bounds,
                  });
                }}
              />
            </div>
          </div>
        )
      ) : (
        <div className="space-y-8">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((prop) => (
              <PropertyCard
                key={prop.id}
                property={prop}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>
          {hasMore && (
            <div ref={loadMoreRef} className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMore()}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-6 py-2.5 text-xs font-semibold text-ink shadow-xs hover:border-ink disabled:opacity-60"
              >
                <RefreshCw size={12} className={loadingMore ? "animate-spin" : ""} />
                {loadingMore
                  ? "Loading more properties..."
                  : `Load more (${items.length} of ${totalCount})`}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Floating Airbnb-style Map / List Toggle Pill on Mobile */}
      {!loading && items.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setViewMode((prev) => (prev === "list" ? "map" : "list"));
            setSheetSnap("half");
          }}
          className="fixed bottom-18 left-1/2 z-[35] inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white shadow-2xl transition-transform active:scale-95 lg:hidden"
        >
          {viewMode === "list" ? (
            <>
              <MapIcon size={14} /> Map
            </>
          ) : (
            <>
              <LayoutGrid size={14} /> List
            </>
          )}
        </button>
      )}

      <FiltersModal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onApply={updateFilters}
        onResetAll={() => setSearchParams({})}
      />
    </div>
  );
}
