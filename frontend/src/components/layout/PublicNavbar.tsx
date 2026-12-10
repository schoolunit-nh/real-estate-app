import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, LayoutDashboard, LogIn, MessageSquare, Search, X } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { JajaRentBrand } from "../ui";
import { UnifiedWhereInput } from "../../features/marketplace/UnifiedWhereInput";
import { useAuth } from "../../lib/auth-context";
import { cn, listingTypeLabel } from "../../lib/format";
import { recordSearchClue } from "../../lib/search-clues";
import { NotificationBell } from "./NotificationBell";

const NAV_ITEMS = [
  { key: "buy", label: "Buy", to: "/properties?listing_type=buy" },
  { key: "rent", label: "Rent", to: "/properties?listing_type=rent" },
  { key: "shortlet", label: "Shortlet", to: "/properties?listing_type=shortlet" },
  { key: "land", label: "Land", to: "/properties?listing_type=land" },
  { key: "off_plan", label: "Off-Plan", to: "/properties?listing_type=off_plan" },
  { key: "commercial", label: "Commercial", to: "/properties?listing_type=commercial" },
];

export function PublicNavbar() {
  const { user, homeRoute } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [qsState, setQsState] = useState<string | undefined>(
    searchParams.get("state") || undefined,
  );
  const [qsArea, setQsArea] = useState<string | undefined>(
    searchParams.get("area") || undefined,
  );
  const [qsGeo, setQsGeo] = useState<{
    lat?: number;
    lng?: number;
    radius_km?: number;
    place_label?: string;
  }>({});
  const [qsCategory, setQsCategory] = useState<string>(
    searchParams.get("listing_type") || "",
  );
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const onPropertiesSection = location.pathname.startsWith("/properties");
  const isAuthPage =
    location.pathname === "/login" || location.pathname === "/register";
  const activeListingType =
    location.pathname === "/properties" ? searchParams.get("listing_type") || "" : "";

  const pillAreaLabel =
    searchParams.get("area") || searchParams.get("state") || "Anywhere in Nigeria";
  const pillCatLabel = activeListingType ? listingTypeLabel(activeListingType) : "Any type";

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setQuickSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function submitQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const sp = new URLSearchParams();
    if (qsCategory) sp.set("listing_type", qsCategory);
    if (qsState) sp.set("state", qsState);
    if (qsArea) sp.set("area", qsArea);
    if (qsGeo.lat !== undefined && qsGeo.lng !== undefined) {
      sp.set("lat", String(qsGeo.lat));
      sp.set("lng", String(qsGeo.lng));
      if (qsGeo.radius_km) sp.set("radius_km", String(qsGeo.radius_km));
      if (qsGeo.place_label) sp.set("place_label", qsGeo.place_label);
    }
    recordSearchClue({
      area: qsArea,
      state: qsState,
      listing_type: qsCategory || undefined,
      label: qsGeo.place_label,
    });
    setQuickSearchOpen(false);
    navigate(`/properties${sp.toString() ? `?${sp.toString()}` : ""}`);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center">
          <JajaRentBrand size={36} />
        </Link>

        {/* Center: Airbnb-style compact Search Pill on inner property pages, or category links on Home/Auth */}
        {onPropertiesSection ? (
          <div ref={popoverRef} className="relative hidden md:block">
            <button
              type="button"
              onClick={() => {
                setQsState(searchParams.get("state") || undefined);
                setQsArea(searchParams.get("area") || undefined);
                setQsCategory(searchParams.get("listing_type") || "");
                setQuickSearchOpen((v) => !v);
              }}
              className="flex items-center gap-3 rounded-full border border-line bg-white py-1.5 pr-2 pl-4 text-xs shadow-xs transition-shadow hover:shadow-md"
            >
              <span className="font-semibold text-ink">{pillAreaLabel}</span>
              <span className="h-4 w-px bg-line" />
              <span className="text-ink-muted">{pillCatLabel}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white">
                <Search size={12} />
              </span>
            </button>

            {quickSearchOpen && (
              <form
                onSubmit={submitQuickSearch}
                className="absolute left-1/2 z-50 mt-3 w-[440px] -translate-x-1/2 space-y-3 rounded-3xl border border-line bg-white p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">Quick Search</span>
                  <button
                    type="button"
                    onClick={() => setQuickSearchOpen(false)}
                    className="rounded-full p-1 text-ink-muted hover:bg-stone"
                    aria-label="Close quick search"
                  >
                    <X size={14} />
                  </button>
                </div>
                <UnifiedWhereInput
                  state={qsState}
                  area={qsArea}
                  placeLabel={qsGeo.place_label}
                  onSelect={(loc) => {
                    setQsState(loc.state);
                    setQsArea(loc.area);
                    setQsGeo({
                      lat: loc.lat,
                      lng: loc.lng,
                      radius_km: loc.radius_km,
                      place_label: loc.place_label,
                    });
                  }}
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQsCategory("")}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[11px] font-medium",
                      !qsCategory
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-white text-ink-muted",
                    )}
                  >
                    All
                  </button>
                  {NAV_ITEMS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setQsCategory(item.key)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[11px] font-medium",
                        qsCategory === item.key
                          ? "border-brand bg-brand text-white"
                          : "border-line bg-white text-ink-muted",
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-2.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  <Search size={13} /> Search Properties
                </button>
              </form>
            )}
          </div>
        ) : (
          <>
            <div className="hidden items-center gap-3 lg:flex">
              <nav
                aria-label="Property categories"
                className="flex items-center gap-0.5 rounded-full border border-line/80 bg-stone/70 p-1"
              >
                {NAV_ITEMS.map((item) => {
                  const isSelected = activeListingType === item.key;
                  return (
                    <Link
                      key={item.key}
                      to={item.to}
                      className={cn(
                        "rounded-full px-3 py-1 text-sm transition-colors",
                        isSelected
                          ? "bg-white font-semibold text-ink shadow-xs"
                          : "text-ink-muted hover:bg-white/70 hover:text-ink",
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
              <Link
                to="/about"
                className={cn(
                  "rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors",
                  location.pathname === "/about"
                    ? "font-semibold text-ink underline decoration-brand decoration-2 underline-offset-8"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                About
              </Link>
            </div>
            <Link
              to="/about"
              className={cn(
                "hidden rounded-full px-3 py-1.5 text-sm font-medium transition-colors sm:inline-flex lg:hidden",
                location.pathname === "/about"
                  ? "font-semibold text-ink underline decoration-brand decoration-2 underline-offset-8"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              About
            </Link>
          </>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {/* {!user && (
            <Link
              to="/register"
              className="hidden rounded-full px-3 py-2 text-xs font-medium text-ink-muted hover:bg-stone hover:text-ink md:inline-flex"
            >
              List your property
            </Link>
          )} */}
          {user ? (
            <>
              <NotificationBell />
              <Link
                to="/messages"
                className="hidden items-center gap-1.5 rounded-full border border-line px-3.5 py-2 text-xs font-medium text-ink hover:bg-stone sm:inline-flex"
              >
                <MessageSquare size={14} /> Messages
              </Link>
              <Link
                to={homeRoute}
                aria-label="Dashboard"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-medium text-white transition-colors hover:bg-brand-hover sm:px-4"
              >
                <span className="hidden sm:inline">Dashboard</span>
                <LayoutDashboard size={14} className="sm:hidden" />
                <ArrowUpRight size={14} className="hidden sm:block" />
              </Link>
            </>
          ) : !isAuthPage ? (
            <>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-stone"
              >
                <LogIn size={13} /> Sign In
              </Link>
              <Link
                to="/register"
                className="hidden items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover sm:inline-flex"
              >
                Get Started
              </Link>
            </>
          ) : null}
        </div>
      </div>

      {/* Mobile horizontal category strip on non-listings pages */}
      {!onPropertiesSection && (
        <div className="no-scrollbar flex items-center overflow-x-auto border-t border-line/70 px-4 py-2 lg:hidden">
          <div className="mx-auto flex shrink-0 items-center gap-0.5 rounded-full border border-line/80 bg-stone/70 p-0.5">
            {NAV_ITEMS.map((item) => {
              const isSelected = activeListingType === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-white text-ink shadow-xs"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
