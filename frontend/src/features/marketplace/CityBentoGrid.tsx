import { Link } from "react-router-dom";
import { recordSearchClue } from "../../lib/search-clues";
import type { ActiveMarket } from "../../types";

const MARKET_MEDIA: Record<string, { title: string; fallbackSub: string; image: string }> = {
  Lagos: {
    title: "Lagos Island & Lekki",
    fallbackSub: "Ikoyi, Banana Island, VI, Lekki Phase 1",
    image:
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80",
  },
  "Abuja (FCT)": {
    title: "Abuja FCT",
    fallbackSub: "Maitama, Guzape, Wuse II",
    image:
      "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?auto=format&fit=crop&w=900&q=80",
  },
  Rivers: {
    title: "Port Harcourt",
    fallbackSub: "Old GRA & New GRA",
    image:
      "https://images.unsplash.com/photo-1613490493576-7fde63acd811?auto=format&fit=crop&w=900&q=80",
  },
  Oyo: {
    title: "Ibadan",
    fallbackSub: "Jericho GRA & Bodija",
    image:
      "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=80",
  },
};

interface CityBentoGridProps {
  activeMarkets?: ActiveMarket[];
}

export function CityBentoGrid({ activeMarkets }: CityBentoGridProps) {
  const marketsToRender =
    activeMarkets && activeMarkets.length > 0
      ? activeMarkets.map((m) => {
        const media = MARKET_MEDIA[m.state] ?? {
          title: m.state,
          fallbackSub: m.areas.join(", "),
          image:
            "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=900&q=80",
        };
        return {
          state: m.state,
          title: media.title,
          subtitle: m.areas.length > 0 ? m.areas.join(", ") : media.fallbackSub,
          count: m.listing_count,
          image: media.image,
        };
      })
      : Object.entries(MARKET_MEDIA)
        .slice(0, 2)
        .map(([state, media]) => ({
          state,
          title: media.title,
          subtitle: media.fallbackSub,
          count: undefined as number | undefined,
          image: media.image,
        }));

  if (marketsToRender.length === 0) return null;

  return (
        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
                Active Nigerian Markets
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Jump straight into districts with live available listings.
              </p>
            </div>
            <Link
              to="/properties"
              className="text-xs font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
            >
              View all markets
            </Link>
          </div>

            <div className="flex flex-nowrap gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
              {marketsToRender.map((city) => (
                <Link
                  key={city.state}
                  to={`/properties?state=${encodeURIComponent(city.state)}`}
                  onClick={() => recordSearchClue({ state: city.state })}
                  className="group relative h-40 w-56 shrink-0 snap-start overflow-hidden rounded-2xl border border-line sm:h-44 sm:w-60"
                >
                  <img
                    src={city.image}
                    alt={city.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-slick)] group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  {city.count !== undefined && (
                      <span className="absolute top-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold text-ink shadow-xs">
                        {city.count} {city.count === 1 ? "listing" : "listings"}
                      </span>
            )}
                        <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                          <h3 className="truncate text-sm font-semibold leading-tight">{city.title}</h3>
                          <p className="mt-0.5 truncate text-[11px] text-white/80">{city.subtitle}</p>
                        </div>
                      </Link>
        ))}
                    </div>
    </section>
              );
}
