import { useMemo, useState } from "react";
import { LocateFixed, Search, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useCatalog } from "../../hooks/useCatalog";
import { catalogApi } from "../../lib/api";
import { cn } from "../../lib/format";
import { recordSearchClue, setLocationOverride } from "../../lib/search-clues";
import { Combobox, type ComboboxOption } from "../../components/ui";
import { UnifiedWhereInput } from "./UnifiedWhereInput";

const TABS = [
  { value: "rent", label: "Rent" },
  { value: "buy", label: "Buy" },
  { value: "shortlet", label: "Shortlet" },
  { value: "land", label: "Land" },
];

const SALE_PRICE_OPTIONS: ComboboxOption[] = [
  { value: "25000000", label: "Up to ₦25M" },
  { value: "100000000", label: "Up to ₦100M" },
  { value: "250000000", label: "Up to ₦250M" },
  { value: "500000000", label: "Up to ₦500M" },
  { value: "1000000000", label: "Up to ₦1B+" },
];

const RENT_PRICE_OPTIONS: ComboboxOption[] = [
  { value: "1000000", label: "Up to ₦1M / yr" },
  { value: "3000000", label: "Up to ₦3M / yr" },
  { value: "6000000", label: "Up to ₦6M / yr" },
  { value: "15000000", label: "Up to ₦15M / yr" },
  { value: "30000000", label: "Up to ₦30M+ / yr" },
];

const SHORTLET_PRICE_OPTIONS: ComboboxOption[] = [
  { value: "50000", label: "Up to ₦50k / night" },
  { value: "100000", label: "Up to ₦100k / night" },
  { value: "200000", label: "Up to ₦200k / night" },
  { value: "500000", label: "Up to ₦500k+ / night" },
];

export function HeroSearchBar() {
  const navigate = useNavigate();
  const { catalog } = useCatalog();
  const [listingType, setListingType] = useState("rent");
  const [selectedState, setSelectedState] = useState<string | undefined>(undefined);
  const [selectedArea, setSelectedArea] = useState<string | undefined>(undefined);
  const [selectedGeo, setSelectedGeo] = useState<{
    lat?: number;
    lng?: number;
    radius_km?: number;
    place_label?: string;
  }>({});
  const [propertyType, setPropertyType] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [locating, setLocating] = useState(false);
  const [nearMeNote, setNearMeNote] = useState("");
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const popularAreas = catalog.popular_areas ?? [
    { area: "Ikoyi", city: "Lagos Island & Eti-Osa", state: "Lagos" },
    { area: "Lekki Phase 1", city: "Lagos Island & Eti-Osa", state: "Lagos" },
    { area: "Victoria Island", city: "Lagos Island & Eti-Osa", state: "Lagos" },
    { area: "Maitama", city: "Abuja Municipal", state: "Abuja (FCT)" },
  ];

  const propertyTypeOptions = useMemo<ComboboxOption[]>(
    () => catalog.property_types.map((p) => ({ value: p.value, label: p.label })),
    [catalog.property_types],
  );

  const priceOptions = useMemo(() => {
    if (listingType === "rent") return RENT_PRICE_OPTIONS;
    if (listingType === "shortlet") return SHORTLET_PRICE_OPTIONS;
    return SALE_PRICE_OPTIONS;
  }, [listingType]);

  const whereSummary =
    selectedGeo.place_label ||
    (selectedArea && selectedState ? `${selectedArea}, ${selectedState}` : selectedArea || selectedState) ||
    "Where in Nigeria?";
  const typeSummary =
    propertyTypeOptions.find((o) => o.value === propertyType)?.label || "Any type";
  const budgetSummary =
    priceOptions.find((o) => o.value === maxPrice)?.label || "Any budget";

  function handleNearMe() {
    if (!navigator.geolocation) {
      setNearMeNote("Location is unavailable in this browser. Pick an area below.");
      return;
    }
    setLocating(true);
    setNearMeNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await catalogApi.nearestArea(pos.coords.latitude, pos.coords.longitude);
          if (res.match) {
            setSelectedState(res.match.state);
            setSelectedArea(res.match.area);
            setLocationOverride({ area: res.match.area, state: res.match.state });
            setNearMeNote(`Nearest area: ${res.match.area}, ${res.match.state}`);
          } else {
            setNearMeNote("Could not match a nearby area. Pick one below.");
          }
        } catch {
          setNearMeNote("Could not resolve nearby area right now.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setNearMeNote("Location permission declined. Pick an area below.");
      },
      { timeout: 6000 },
    );
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    params.set("listing_type", listingType);
    if (selectedState) params.set("state", selectedState);
    if (selectedArea) params.set("area", selectedArea);
    if (selectedGeo.lat !== undefined && selectedGeo.lng !== undefined) {
      params.set("lat", String(selectedGeo.lat));
      params.set("lng", String(selectedGeo.lng));
      if (selectedGeo.radius_km) params.set("radius_km", String(selectedGeo.radius_km));
      if (selectedGeo.place_label) params.set("place_label", selectedGeo.place_label);
    }
    if (propertyType) params.set("property_type", propertyType);
    if (maxPrice) params.set("max_price", maxPrice);

    recordSearchClue({
      area: selectedArea,
      state: selectedState,
      listing_type: listingType,
      label: selectedGeo.place_label,
    });
    navigate(`/properties?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSearch} className="w-full max-w-4xl text-left">
      {/* Compact Airbnb-style mobile search pill */}
      {!mobileExpanded && (
        <div className="flex items-center gap-2 rounded-full border border-line bg-white py-2 pr-2 pl-5 shadow-(--shadow-elevated) sm:hidden">
          <button
            type="button"
            onClick={() => setMobileExpanded(true)}
            className="min-w-0 flex-1 py-1 text-left"
          >
            <span className="block truncate text-sm font-semibold text-ink">{whereSummary}</span>
            <span className="block truncate text-xs text-ink-muted">
              {TABS.find((t) => t.value === listingType)?.label} · {typeSummary} · {budgetSummary}
            </span>
          </button>
          <button
            type="submit"
            aria-label="Search properties"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-colors hover:bg-brand-hover"
          >
            <Search size={17} />
          </button>
        </div>
      )}

      {/* Centered category switcher */}
      <div className={cn("mb-3 justify-center", mobileExpanded ? "hidden sm:flex" : "hidden sm:flex")}>
        <div
          className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/95 p-1 shadow-xs backdrop-blur-xs"
          role="tablist"
          aria-label="Listing category"
        >
          {TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={listingType === tab.value}
              onClick={() => {
                setListingType(tab.value);
                setMaxPrice("");
              }}
              className={cn(
                "min-h-9 rounded-full px-4 py-1.5 text-xs font-semibold transition-all duration-150",
                listingType === tab.value
                  ? "bg-brand text-white shadow-xs"
                  : "text-ink-muted hover:bg-white hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unified desktop pill + expanded mobile filter card */}
      <div
        className={cn(
          "overflow-visible border border-line bg-white shadow-(--shadow-elevated)",
          mobileExpanded
            ? "rounded-3xl block sm:rounded-full"
            : "hidden rounded-full sm:block",
        )}
      >
        {/* Mobile header & category pills */}
        <div className="flex items-center justify-between gap-2 rounded-t-3xl border-b border-line bg-stone/70 px-4 py-2.5 sm:hidden">
          <div
            className="no-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto"
            role="tablist"
            aria-label="Listing category mobile"
          >
            {TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={listingType === tab.value}
                onClick={() => {
                  setListingType(tab.value);
                  setMaxPrice("");
                }}
                className={cn(
                  "min-h-9 shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  listingType === tab.value
                    ? "bg-brand text-white"
                    : "text-ink-muted hover:bg-white hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMobileExpanded(false)}
            aria-label="Collapse search bar"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-ink-muted hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        {/* Floating segmented search bar */}
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-center lg:gap-0 lg:divide-x lg:divide-line lg:p-2 lg:pl-3">
          <div className="lg:col-span-5 lg:pr-3">
            <span className="mb-1 block px-1 text-[11px] font-semibold text-ink-muted sm:hidden">
              Where
            </span>
            <UnifiedWhereInput
              state={selectedState}
              area={selectedArea}
              placeLabel={selectedGeo.place_label}
              onSelect={(loc) => {
                setSelectedState(loc.state);
                setSelectedArea(loc.area);
                setSelectedGeo({
                  lat: loc.lat,
                  lng: loc.lng,
                  radius_km: loc.radius_km,
                  place_label: loc.place_label,
                });
              }}
            />
          </div>

          <div className="lg:col-span-3 lg:px-3">
            <Combobox
              label="Type"
              options={propertyTypeOptions}
              value={propertyType}
              onChange={setPropertyType}
              placeholder="Any type"
              searchPlaceholder="Search type..."
              variant="minimal"
            />
          </div>

          <div className="lg:col-span-2 lg:px-3">
            <Combobox
              label="Max budget"
              options={priceOptions}
              value={maxPrice}
              onChange={setMaxPrice}
              placeholder="Any budget"
              searchPlaceholder="Search budget..."
              variant="minimal"
            />
          </div>

          <div className="lg:col-span-2 lg:pl-3">
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              <Search size={15} /> Search
            </button>
          </div>
        </div>
      </div>

      {/* High-contrast daylight quick destination pills */}
      <div className="mt-3.5 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap sm:justify-center sm:overflow-visible sm:pb-0">
        <button
          type="button"
          onClick={handleNearMe}
          disabled={locating}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white/95 px-3.5 py-1.5 text-xs font-medium text-ink shadow-xs transition-colors hover:border-line-strong hover:bg-stone disabled:opacity-60"
        >
          <LocateFixed size={13} className="text-brand" /> {locating ? "Finding nearby..." : "Near me"}
        </button>
        {popularAreas.slice(0, 5).map((item) => (
          <button
            key={item.area}
            type="button"
            onClick={() => {
              recordSearchClue({
                area: item.area,
                state: item.state,
                listing_type: listingType,
              });
              navigate(
                `/properties?listing_type=${encodeURIComponent(listingType)}&state=${encodeURIComponent(item.state)}&area=${encodeURIComponent(item.area)}`,
              );
            }}
            className="min-h-9 shrink-0 rounded-full border border-line bg-white/95 px-3.5 py-1.5 text-xs font-medium text-ink-muted shadow-xs transition-colors hover:border-line-strong hover:bg-stone hover:text-ink"
          >
            {item.area}
          </button>
        ))}
        {nearMeNote && (
          <span className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-medium text-ink shadow-xs">
            {nearMeNote}
          </span>
        )}
      </div>
    </form>
  );
}
