import { useCallback, useEffect, useState } from "react";
import { catalogApi } from "../lib/api";
import type { CatalogPayload } from "../types";

const DEFAULT_CATALOG: CatalogPayload = {
  locations: [],
  listing_types: [
    { value: "buy", label: "Buy" },
    { value: "rent", label: "Rent" },
    { value: "shortlet", label: "Shortlet" },
    { value: "land", label: "Land" },
    { value: "off_plan", label: "Off-Plan" },
    { value: "commercial", label: "Commercial" },
  ],
  property_types: [
    { value: "duplex", label: "Duplex" },
    { value: "detached_house", label: "Detached House" },
    { value: "apartment", label: "Apartment" },
    { value: "terrace", label: "Terrace" },
    { value: "penthouse", label: "Penthouse" },
    { value: "studio", label: "Studio" },
    { value: "villa", label: "Villa" },
    { value: "land_plot", label: "Land Plot" },
    { value: "commercial_space", label: "Commercial Space" },
  ],
  title_document_types: [
    { value: "c_of_o", label: "Certificate of Occupancy (C of O)" },
    { value: "governors_consent", label: "Governor's Consent" },
    { value: "deed_of_assignment", label: "Deed of Assignment" },
    { value: "gazette", label: "Official Gazette" },
    { value: "registered_survey", label: "Registered Survey Plan" },
    { value: "excision", label: "Excision" },
  ],
  furnishing_options: [
    { value: "unfurnished", label: "Unfurnished" },
    { value: "semi_furnished", label: "Semi-Furnished" },
    { value: "furnished", label: "Fully Furnished" },
  ],
  amenities: [],
  amenity_items: [],
};

let cachedCatalog: CatalogPayload | null = null;
const listeners = new Set<() => void>();

/**
 * Clears the cached catalog payload and notifies active `useCatalog` consumers to refetch.
 */
export function invalidateCatalogCache() {
  cachedCatalog = null;
  listeners.forEach((notify) => notify());
}

export function useCatalog() {
  const [catalog, setCatalog] = useState<CatalogPayload>(cachedCatalog ?? DEFAULT_CATALOG);
  const [loading, setLoading] = useState(!cachedCatalog);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => {
    cachedCatalog = null;
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const onInvalidate = () => setVersion((v) => v + 1);
    listeners.add(onInvalidate);
    return () => {
      listeners.delete(onInvalidate);
    };
  }, []);

  useEffect(() => {
    if (cachedCatalog) {
      setCatalog(cachedCatalog);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    catalogApi
      .getCatalog()
      .then((data) => {
        cachedCatalog = data;
        if (active) setCatalog(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  return { catalog, loading, refresh };
}
