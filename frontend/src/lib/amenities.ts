import {
  ArrowUpDown,
  Bath,
  BedDouble,
  Bell,
  Briefcase,
  Building2,
  Camera,
  Car,
  CheckCircle2,
  Compass,
  Cpu,
  Droplets,
  Dumbbell,
  Film,
  HardHat,
  Home,
  KeyRound,
  Route,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Sun,
  Trees,
  UtensilsCrossed,
  Waves,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { AmenityItem } from "../types";

export const AMENITY_CATEGORIES = [
  "Power & Utilities",
  "Security",
  "Leisure & Lifestyle",
  "Interior",
  "Building & Access",
  "General",
] as const;

export interface AmenityIconOption {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const AMENITY_ICON_OPTIONS: AmenityIconOption[] = [
  { key: "zap", label: "Power", icon: Zap },
  { key: "sun", label: "Solar", icon: Sun },
  { key: "shield-check", label: "Estate Security", icon: ShieldCheck },
  { key: "shield", label: "Guard", icon: Shield },
  { key: "camera", label: "CCTV", icon: Camera },
  { key: "waves", label: "Pool", icon: Waves },
  { key: "utensils-crossed", label: "Kitchen", icon: UtensilsCrossed },
  { key: "home", label: "Quarters", icon: Home },
  { key: "cpu", label: "Smart Home", icon: Cpu },
  { key: "arrow-up-down", label: "Elevator", icon: ArrowUpDown },
  { key: "dumbbell", label: "Gym", icon: Dumbbell },
  { key: "droplets", label: "Water", icon: Droplets },
  { key: "film", label: "Cinema", icon: Film },
  { key: "sparkles", label: "Terrace", icon: Sparkles },
  { key: "route", label: "Access Road", icon: Route },
  { key: "car", label: "Parking", icon: Car },
  { key: "wifi", label: "Internet", icon: Wifi },
  { key: "trees", label: "Garden", icon: Trees },
  { key: "building-2", label: "Building", icon: Building2 },
  { key: "bed-double", label: "Guest Suite", icon: BedDouble },
  { key: "bath", label: "Spa / Bath", icon: Bath },
  { key: "key-round", label: "Keyless Access", icon: KeyRound },
  { key: "bell", label: "Concierge", icon: Bell },
  { key: "briefcase", label: "Workspace", icon: Briefcase },
  { key: "store", label: "Retail Nearby", icon: Store },
  { key: "hard-hat", label: "Maintenance", icon: HardHat },
  { key: "compass", label: "Waterfront / View", icon: Compass },
  { key: "star", label: "Luxury", icon: Star },
  { key: "check-circle-2", label: "Standard", icon: CheckCircle2 },
];

export const AMENITY_ICON_BY_KEY: Record<string, LucideIcon> = Object.fromEntries(
  AMENITY_ICON_OPTIONS.map((opt) => [opt.key, opt.icon]),
);

const AMENITY_ICON_MAP: Record<string, LucideIcon> = {
  "24/7 Power Supply": Zap,
  "Solar Inverter Hybrid": Sun,
  "Gated Estate Security": ShieldCheck,
  "CCTV Surveillance": Camera,
  "Swimming Pool": Waves,
  "Fitted Kitchen": UtensilsCrossed,
  "Boys' Quarters (BQ)": Home,
  "Smart Home Automation": Cpu,
  Elevator: ArrowUpDown,
  "Gym & Wellness": Dumbbell,
  "Water Treatment Plant": Droplets,
  "Cinema Room": Film,
  "Rooftop Terrace": Sparkles,
  "Interlocked Access Road": Route,
  "Ample Parking": Car,
  "Fibre Internet Ready": Wifi,
};

/**
 * Resolves a Lucide icon component from an explicit icon key or amenity name fallback.
 */
export function getAmenityIcon(name: string, iconKey?: string | null): LucideIcon {
  if (iconKey && AMENITY_ICON_BY_KEY[iconKey]) {
    return AMENITY_ICON_BY_KEY[iconKey];
  }
  if (AMENITY_ICON_MAP[name]) return AMENITY_ICON_MAP[name];
  const lower = name.toLowerCase();
  if (lower.includes("power") || lower.includes("generator")) return Zap;
  if (lower.includes("solar")) return Sun;
  if (lower.includes("security") || lower.includes("gated")) return ShieldCheck;
  if (lower.includes("cctv") || lower.includes("camera")) return Camera;
  if (lower.includes("pool")) return Waves;
  if (lower.includes("kitchen")) return UtensilsCrossed;
  if (lower.includes("smart")) return Cpu;
  if (lower.includes("elevator") || lower.includes("lift")) return ArrowUpDown;
  if (lower.includes("gym") || lower.includes("fitness")) return Dumbbell;
  if (lower.includes("water")) return Droplets;
  if (lower.includes("cinema")) return Film;
  if (lower.includes("terrace") || lower.includes("balcony")) return Sparkles;
  if (lower.includes("road")) return Route;
  if (lower.includes("parking") || lower.includes("garage")) return Car;
  if (lower.includes("wifi") || lower.includes("fibre") || lower.includes("internet")) return Wifi;
  if (lower.includes("garden") || lower.includes("park") || lower.includes("green")) return Trees;
  return CheckCircle2;
}

/**
 * Resolves an amenity icon by checking DB-seeded catalog items before falling back to name heuristics.
 */
export function resolveAmenityIcon(name: string, catalogItems?: AmenityItem[]): LucideIcon {
  if (catalogItems?.length) {
    const target = name.trim().toLowerCase();
    const match = catalogItems.find((item) => item.name.trim().toLowerCase() === target);
    if (match) {
      return getAmenityIcon(match.name, match.icon);
    }
  }
  return getAmenityIcon(name);
}
