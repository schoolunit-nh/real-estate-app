import type { FurnishingType, ListingType, Property, PropertyPayload } from "../types";

export interface RoomConfigDefaults {
  bedrooms: number;
  bathrooms: number;
  toilets: number;
  parking_spaces: number;
  floors: number;
  area_sqm: number;
  furnishing: FurnishingType;
}

export interface InferredDraftResult {
  patch: Partial<PropertyPayload>;
  source: "history" | "baseline";
  reason: string;
  suggestedAmenities: string[];
  matchedCount: number;
}

export interface HeadlineClues {
  bedrooms?: number;
  property_type?: string;
  amenities: string[];
}

export const PROPERTY_TYPE_BASELINES: Record<string, RoomConfigDefaults> = {
  studio: {
    bedrooms: 1,
    bathrooms: 1,
    toilets: 1,
    parking_spaces: 1,
    floors: 1,
    area_sqm: 45,
    furnishing: "semi_furnished",
  },
  apartment: {
    bedrooms: 2,
    bathrooms: 2,
    toilets: 3,
    parking_spaces: 1,
    floors: 1,
    area_sqm: 120,
    furnishing: "unfurnished",
  },
  terrace: {
    bedrooms: 3,
    bathrooms: 3,
    toilets: 4,
    parking_spaces: 2,
    floors: 2,
    area_sqm: 220,
    furnishing: "unfurnished",
  },
  duplex: {
    bedrooms: 4,
    bathrooms: 4,
    toilets: 5,
    parking_spaces: 3,
    floors: 2,
    area_sqm: 320,
    furnishing: "unfurnished",
  },
  detached_house: {
    bedrooms: 5,
    bathrooms: 5,
    toilets: 6,
    parking_spaces: 4,
    floors: 2,
    area_sqm: 450,
    furnishing: "unfurnished",
  },
  villa: {
    bedrooms: 5,
    bathrooms: 5,
    toilets: 6,
    parking_spaces: 4,
    floors: 2,
    area_sqm: 550,
    furnishing: "furnished",
  },
  penthouse: {
    bedrooms: 3,
    bathrooms: 3,
    toilets: 4,
    parking_spaces: 2,
    floors: 1,
    area_sqm: 260,
    furnishing: "semi_furnished",
  },
  land_plot: {
    bedrooms: 0,
    bathrooms: 0,
    toilets: 0,
    parking_spaces: 0,
    floors: 0,
    area_sqm: 600,
    furnishing: "unfurnished",
  },
  commercial_space: {
    bedrooms: 0,
    bathrooms: 0,
    toilets: 2,
    parking_spaces: 4,
    floors: 1,
    area_sqm: 200,
    furnishing: "unfurnished",
  },
};

const PREFS_KEY_PREFIX = "jajarent.uploader-prefs:";

function formatPropertyTypeLabel(propertyType: string): string {
  return propertyType
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function mostFrequent<T extends string>(values: T[]): T | undefined {
  if (values.length === 0) return undefined;
  const counts = new Map<T, number>();
  for (const val of values) {
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  let best: T | undefined;
  let bestCount = -1;
  for (const [val, count] of counts.entries()) {
    if (count > bestCount) {
      best = val;
      bestCount = count;
    }
  }
  return best;
}

export function isLandListing(
  form: Pick<PropertyPayload, "listing_type" | "property_type">,
): boolean {
  return form.listing_type === "land" || form.property_type === "land_plot";
}

export function getBaselineForProperty(
  propertyType: string,
  listingType: ListingType,
): RoomConfigDefaults {
  const effectiveKey =
    listingType === "land"
      ? "land_plot"
      : listingType === "commercial" && !PROPERTY_TYPE_BASELINES[propertyType]
        ? "commercial_space"
        : propertyType;

  const base = PROPERTY_TYPE_BASELINES[effectiveKey] ?? PROPERTY_TYPE_BASELINES.duplex;
  if (listingType === "shortlet") {
    return { ...base, furnishing: "furnished" };
  }
  return { ...base };
}

export function loadUploaderPreferences(
  userId?: string,
): Record<string, Partial<PropertyPayload>> {
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${userId || "anon"}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<PropertyPayload>>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveUploaderPreference(
  userId: string | undefined,
  payload: PropertyPayload,
): void {
  try {
    const existing = loadUploaderPreferences(userId);
    const key = payload.property_type || "duplex";
    existing[key] = {
      bedrooms: payload.bedrooms,
      bathrooms: payload.bathrooms,
      toilets: payload.toilets,
      parking_spaces: payload.parking_spaces,
      floors: payload.floors,
      area_sqm: payload.area_sqm,
      furnishing: payload.furnishing,
      title_document_type: payload.title_document_type,
      amenities: payload.amenities,
    };
    localStorage.setItem(`${PREFS_KEY_PREFIX}${userId || "anon"}`, JSON.stringify(existing));
  } catch {
    /* ignore storage quota errors */
  }
}

export function inferDefaultsForDraft(
  previousProperties: Property[],
  propertyType: string,
  listingType: ListingType,
  userId?: string,
): InferredDraftResult {
  const typeLabel = formatPropertyTypeLabel(propertyType || "duplex");
  const baseline = getBaselineForProperty(propertyType, listingType);

  let matched = previousProperties.filter((p) => p.property_type === propertyType);
  if (matched.length === 0) {
    matched = previousProperties.filter((p) => p.listing_type === listingType);
  }

  if (matched.length > 0) {
    const areaValues = matched.map((p) => p.area_sqm).filter((v) => v > 0);
    const areaMedian =
      areaValues.length > 0 ? medianNumber(areaValues) : baseline.area_sqm;

    const topFurnishing =
      listingType === "shortlet"
        ? "furnished"
        : (mostFrequent(matched.map((p) => p.furnishing)) ?? baseline.furnishing);

    const topTitleDoc = mostFrequent(
      matched.map((p) => p.title_document_type).filter(Boolean),
    );

    const amenityCounts = new Map<string, number>();
    for (const item of matched) {
      for (const am of item.amenities ?? []) {
        amenityCounts.set(am, (amenityCounts.get(am) ?? 0) + 1);
      }
    }
    const minFreq = Math.max(1, Math.ceil(matched.length * 0.4));
    const suggestedAmenities = Array.from(amenityCounts.entries())
      .filter(([, count]) => count >= minFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);

    const patch: Partial<PropertyPayload> = {
      bedrooms: medianNumber(matched.map((p) => p.bedrooms)),
      bathrooms: medianNumber(matched.map((p) => p.bathrooms)),
      toilets: medianNumber(matched.map((p) => p.toilets)),
      parking_spaces: medianNumber(matched.map((p) => p.parking_spaces)),
      floors: medianNumber(matched.map((p) => p.floors)),
      area_sqm: areaMedian,
      furnishing: topFurnishing,
      ...(topTitleDoc ? { title_document_type: topTitleDoc } : {}),
    };

    return {
      patch,
      source: "history",
      reason: `Pre-filled from your ${matched.length} previous ${typeLabel} listing${matched.length === 1 ? "" : "s"}`,
      suggestedAmenities,
      matchedCount: matched.length,
    };
  }

  const cachedPrefs = loadUploaderPreferences(userId)[propertyType];
  if (cachedPrefs) {
    return {
      patch: {
        bedrooms: cachedPrefs.bedrooms ?? baseline.bedrooms,
        bathrooms: cachedPrefs.bathrooms ?? baseline.bathrooms,
        toilets: cachedPrefs.toilets ?? baseline.toilets,
        parking_spaces: cachedPrefs.parking_spaces ?? baseline.parking_spaces,
        floors: cachedPrefs.floors ?? baseline.floors,
        area_sqm: cachedPrefs.area_sqm ?? baseline.area_sqm,
        furnishing:
          listingType === "shortlet"
            ? "furnished"
            : (cachedPrefs.furnishing ?? baseline.furnishing),
        ...(cachedPrefs.title_document_type
          ? { title_document_type: cachedPrefs.title_document_type }
          : {}),
      },
      source: "history",
      reason: `Pre-filled from your last ${typeLabel} draft`,
      suggestedAmenities: (cachedPrefs.amenities ?? []).slice(0, 8),
      matchedCount: 1,
    };
  }

  return {
    patch: baseline,
    source: "baseline",
    reason: `Smart defaults for ${typeLabel}`,
    suggestedAmenities: [],
    matchedCount: 0,
  };
}

export function inferFromHeadline(title: string): HeadlineClues {
  const clean = title.trim();
  if (!clean) return { amenities: [] };

  const clues: HeadlineClues = { amenities: [] };

  const bedMatch = clean.match(/\b(\d{1,2})\s*(?:-|\s)*(?:bed(?:room)?s?|br|bd)\b/i);
  if (bedMatch) {
    const count = Number(bedMatch[1]);
    if (Number.isFinite(count) && count >= 1 && count <= 15) {
      clues.bedrooms = count;
    }
  }

  const lower = clean.toLowerCase();
  const typePatterns: [RegExp, string][] = [
    [/\bdetached\b/, "detached_house"],
    [/\bduplex\b/, "duplex"],
    [/\bterrace\b/, "terrace"],
    [/\bpenthouse\b/, "penthouse"],
    [/\bvilla\b/, "villa"],
    [/\b(?:studio|self[- ]?contain)\b/, "studio"],
    [/\b(?:apartment|flat)\b/, "apartment"],
    [/\b(?:land|plot)\b/, "land_plot"],
    [/\b(?:office|warehouse|commercial|shop)\b/, "commercial_space"],
  ];
  for (const [pattern, pType] of typePatterns) {
    if (pattern.test(lower)) {
      clues.property_type = pType;
      break;
    }
  }

  const amenityPatterns: [RegExp, string][] = [
    [/\bpool\b/, "Swimming Pool"],
    [/\b(?:bq|boys'?\s*quarters)\b/, "Boys' Quarters (BQ)"],
    [/\bsolar\b/, "Solar Inverter Hybrid"],
    [/\bcinema\b/, "Cinema Room"],
    [/\bgym\b/, "Gym & Wellness"],
  ];
  for (const [pattern, amenity] of amenityPatterns) {
    if (pattern.test(lower)) {
      clues.amenities.push(amenity);
    }
  }

  return clues;
}

export function cascadeRoomConfigFromBedrooms(
  bedrooms: number,
  touched: Set<string>,
): Partial<PropertyPayload> {
  const patch: Partial<PropertyPayload> = { bedrooms };
  if (!touched.has("bathrooms")) {
    patch.bathrooms = bedrooms;
  }
  if (!touched.has("toilets")) {
    patch.toilets = bedrooms > 0 ? bedrooms + 1 : 0;
  }
  if (!touched.has("parking_spaces")) {
    patch.parking_spaces = bedrooms > 0 ? Math.min(4, Math.max(1, Math.ceil(bedrooms / 2))) : 0;
  }
  return patch;
}

export function getSuggestedPhotoSections(
  form: Pick<
    PropertyPayload,
    "listing_type" | "property_type" | "bedrooms" | "bathrooms" | "parking_spaces" | "amenities"
  >,
): string[] {
  const sections: string[] = [];

  if (isLandListing(form)) {
    sections.push("Site & Surroundings", "Exterior", "Floor Plan");
  } else if (form.listing_type === "commercial" || form.property_type === "commercial_space") {
    sections.push(
      "Exterior",
      "Reception & Lobby",
      "Workspace",
      "Conference Room",
      "Compound & Parking",
    );
  } else if (form.property_type === "studio") {
    sections.push("Exterior", "Living Room", "Kitchen", "Bathroom");
  } else {
    sections.push("Exterior", "Living Room", "Kitchen");
    if (form.bedrooms >= 1) sections.push("Primary Bedroom");
    if (form.bedrooms >= 2) sections.push("Bedroom");
    if (form.bathrooms >= 1) sections.push("Bathroom");
    if (form.parking_spaces >= 1) sections.push("Compound & Parking");
  }

  const amenitiesLower = (form.amenities ?? []).map((a) => a.toLowerCase());
  if (amenitiesLower.some((a) => a.includes("pool") || a.includes("swimming"))) {
    sections.push("Pool & Outdoor");
  }
  if (amenitiesLower.some((a) => a.includes("terrace") || a.includes("balcony"))) {
    sections.push("Balcony & Terrace");
  }

  return Array.from(new Set(sections));
}
