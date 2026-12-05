import {
  ArrowUpDown,
  Camera,
  Car,
  CheckCircle2,
  Cpu,
  Droplets,
  Dumbbell,
  Film,
  Home,
  Route,
  ShieldCheck,
  Sparkles,
  Sun,
  UtensilsCrossed,
  Waves,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";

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
 * Resolves a Lucide icon component for a property amenity name.
 */
export function getAmenityIcon(name: string): LucideIcon {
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
  return CheckCircle2;
}
