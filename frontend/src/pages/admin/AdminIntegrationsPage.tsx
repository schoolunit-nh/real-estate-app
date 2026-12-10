import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CreditCard,
  Database,
  Globe,
  HardDrive,
  Mail,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { GlassBentoCard } from "../../components/ui";
import { catalogApi } from "../../lib/api";
import { cn } from "../../lib/format";
import {
  getMapboxLightPreset,
  getMapboxToken,
  resolveConfiguredMapProvider,
} from "../../lib/mapbox";

interface ServiceItem {
  key: string;
  name: string;
  category: string;
  provider: string;
  status: "connected" | "fallback" | "unconfigured";
  summary: string;
  details: Array<{ label: string; value: string }>;
  env_vars: string[];
}

function getServiceIcon(key: string) {
  switch (key) {
    case "frontend_map":
      return MapIcon;
    case "geocoding":
      return Globe;
    case "paystack":
      return CreditCard;
    case "mono_kyc":
      return ShieldCheck;
    case "resend":
      return Mail;
    case "fcm":
    case "frontend_fcm":
      return BellRing;
    case "database":
      return Database;
    default:
      return HardDrive;
  }
}

function StatusBadge({ status }: { status: ServiceItem["status"] }) {
  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
        <CheckCircle2 size={12} /> Connected
      </span>
    );
  }
  if (status === "fallback") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        <AlertTriangle size={12} /> Fallback Mode
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
      <XCircle size={12} /> Not Configured
    </span>
  );
}

function buildFrontendServices(): ServiceItem[] {
  const rawConfigured = (
    (import.meta.env.VITE_MAP_PROVIDER as string | undefined) || "osm"
  )
    .trim()
    .toLowerCase();
  const equippedProvider = resolveConfiguredMapProvider();
  const mapboxTokenSet = Boolean(getMapboxToken());
  const googleKeySet = Boolean(
    ((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || "").trim(),
  );
  const mapboxPreset = getMapboxLightPreset();

  let equippedName = "OpenStreetMap (Leaflet)";
  let mapStatus: ServiceItem["status"] = "connected";
  let mapSummary = "Free OpenStreetMap tiles via Leaflet are currently equipped across all map views.";

  if (equippedProvider === "mapbox") {
    if (mapboxTokenSet) {
      equippedName = `Mapbox Standard (${mapboxPreset.toUpperCase()})`;
      mapStatus = "connected";
      mapSummary = "Mapbox GL JS is equipped with live interactive price pins and automatic OSM fallback.";
    } else {
      equippedName = "OpenStreetMap (Fallback — Mapbox token missing)";
      mapStatus = "fallback";
      mapSummary = "VITE_MAP_PROVIDER is set to mapbox, but VITE_MAPBOX_TOKEN is missing so maps fall back to OpenStreetMap.";
    }
  } else if (equippedProvider === "google") {
    if (googleKeySet) {
      equippedName = "Google Maps JavaScript API";
      mapStatus = "connected";
      mapSummary = "Google Maps JS is equipped with automatic fallback to OpenStreetMap on failure.";
    } else {
      equippedName = "OpenStreetMap (Fallback — Google Maps key missing)";
      mapStatus = "fallback";
      mapSummary = "VITE_MAP_PROVIDER is set to google, but VITE_GOOGLE_MAPS_API_KEY is missing so maps fall back to OpenStreetMap.";
    }
  }

  const fbApiKey = Boolean(((import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) || "").trim());
  const fbVapid = Boolean(((import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) || "").trim());
  const fbProject = ((import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || "").trim();
  const fbReady = fbApiKey && fbVapid && Boolean(fbProject);

  return [
    {
      key: "frontend_map",
      name: "Interactive Map Engine (Currently Equipped)",
      category: "Map & Location",
      provider: equippedName,
      status: mapStatus,
      summary: mapSummary,
      details: [
        { label: "Equipped Engine", value: equippedName },
        { label: "Configured VITE_MAP_PROVIDER", value: rawConfigured.toUpperCase() },
        { label: "Mapbox Token", value: mapboxTokenSet ? "Configured" : "Not set" },
        { label: "Google Maps Key", value: googleKeySet ? "Configured" : "Not set" },
        { label: "Fallback Chain", value: "Primary → OpenStreetMap → List View" },
      ],
      env_vars: ["VITE_MAP_PROVIDER", "VITE_MAPBOX_TOKEN", "VITE_GOOGLE_MAPS_API_KEY"],
    },
    {
      key: "frontend_fcm",
      name: "Web Push Client (Firebase SDK)",
      category: "Messaging & Push",
      provider: fbReady ? `Firebase (${fbProject})` : "Firebase Web SDK",
      status: fbReady ? "connected" : "unconfigured",
      summary: fbReady
        ? "Browser web push subscription & VAPID key are configured."
        : "Not configured — browser push prompts are disabled until VITE_FIREBASE_* keys are added.",
      details: [
        { label: "Project ID", value: fbProject || "Not set" },
        { label: "VAPID Key", value: fbVapid ? "Configured" : "Missing" },
      ],
      env_vars: ["VITE_FIREBASE_API_KEY", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_VAPID_KEY"],
    },
  ];
}

export function AdminIntegrationsPage() {
  const [backendServices, setBackendServices] = useState<ServiceItem[]>([]);
  const [appMeta, setAppMeta] = useState<{ app_name: string; app_version: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  function load() {
    setLoading(true);
    setError("");
    catalogApi
      .getAdminIntegrations()
      .then((res) => {
        setBackendServices(res.services);
        setAppMeta({ app_name: res.app_name, app_version: res.app_version });
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Could not load third-party service status"),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  const frontendServices = buildFrontendServices();
  const equippedMap = frontendServices[0];
  const allServices = [...frontendServices, ...backendServices];

  const connectedCount = allServices.filter((s) => s.status === "connected").length;
  const fallbackCount = allServices.filter((s) => s.status === "fallback").length;
  const unconfiguredCount = allServices.filter((s) => s.status === "unconfigured").length;

  const categories = [
    "Map & Location",
    "Payments & Verification",
    "Messaging & Push",
    "Infrastructure & Storage",
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">
            Third-Party Services &amp; Integrations
          </h1>
          <p className="text-sm text-ink-muted">
            Live configuration overview of equipped maps, payments, KYC, email, push, and infrastructure.
            {appMeta ? ` (${appMeta.app_name} v${appMeta.app_version})` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-xs font-medium text-ink hover:border-ink disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh Status
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Equipped Map</p>
          <p className="mt-1 truncate text-sm font-semibold text-ink">{equippedMap.provider}</p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Connected</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">{connectedCount}</p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Fallback Mode</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700">{fallbackCount}</p>
        </GlassBentoCard>
        <GlassBentoCard className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Not Configured</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-700">{unconfiguredCount}</p>
        </GlassBentoCard>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-danger">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-shimmer h-44 rounded-3xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {categories.map((cat) => {
            const group = allServices.filter((s) => s.category === cat);
            if (group.length === 0) return null;
            return (
              <section key={cat} className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {cat}
                </h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {group.map((svc) => {
                    const Icon = getServiceIcon(svc.key);
                    return (
                      <GlassBentoCard
                        key={svc.key}
                        className={cn(
                          "flex flex-col justify-between space-y-4 p-5",
                          svc.key === "frontend_map" && "border-brand/30 bg-white",
                        )}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-stone text-ink">
                                <Icon size={18} />
                              </span>
                              <div>
                                <h3 className="text-sm font-semibold text-ink">{svc.name}</h3>
                                <p className="mt-0.5 text-xs font-medium text-brand">
                                  {svc.provider}
                                </p>
                              </div>
                            </div>
                            <StatusBadge status={svc.status} />
                          </div>

                          <p className="text-xs leading-relaxed text-ink-muted">{svc.summary}</p>

                          <div className="space-y-1.5 rounded-2xl bg-stone/60 p-3 text-xs">
                            {svc.details.map((d) => (
                              <div
                                key={d.label}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="text-ink-muted">{d.label}</span>
                                <span className="truncate font-mono text-[11px] font-medium text-ink">
                                  {d.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 border-t border-line pt-3">
                          {svc.env_vars.map((env) => (
                            <code
                              key={env}
                              className="rounded-md bg-stone px-2 py-0.5 font-mono text-[10px] text-ink-muted"
                            >
                              {env}
                            </code>
                          ))}
                        </div>
                      </GlassBentoCard>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
