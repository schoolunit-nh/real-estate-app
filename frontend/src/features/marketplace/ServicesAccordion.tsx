import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";

const SERVICES = [
  {
    num: "01.",
    title: "Title & Document Verification",
    body: "Every draft submitted by an Agent or Landlord passes through our Admin Compliance desk to verify C of O, Governor's Consent, and Survey records before going live.",
    to: "/properties?title_verified=true",
  },
  {
    num: "02.",
    title: "Property Acquisition & Sales",
    body: "Structured offers, legal due diligence, transparent agency and legal fee breakdowns, and immutable Admin Ledger confirmation for buyers.",
    to: "/properties?listing_type=buy",
  },
  {
    num: "03.",
    title: "Annual Leasing & Shortlets",
    body: "Book in-person or video inspections directly with verified hosts and review total initial move-in outlays upfront with zero hidden charges.",
    to: "/properties?listing_type=rent",
  },
  {
    num: "04.",
    title: "Off-Plan & Landlord Advisory",
    body: "Partner landlords and licensed agencies collaborate inside the Uploader Studio to stage drafts, coordinate inspections, and track closed transactions.",
    to: "/register?role=landlord",
  },
];

export function ServicesAccordion() {
  const [active, setActive] = useState(1);

  return (
    <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
          Our Expert Property Services
        </h2>
      </div>

      <div className="grid gap-3 lg:flex lg:h-72">
        {SERVICES.map((svc, idx) => {
          const isOpen = active === idx;
          if (isOpen) {
            return (
              <article
                key={svc.num}
                aria-label={svc.title}
                className="flex flex-1 flex-col justify-between overflow-hidden rounded-3xl border border-brand bg-brand p-7 text-white transition-all duration-300 ease-[var(--ease-slick)]"
              >
                <div>
                  <span className="font-mono text-xs text-brand-orange">{svc.num}</span>
                  <h3 className="mt-2 font-display text-2xl font-semibold">{svc.title}</h3>
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/80">
                    {svc.body}
                  </p>
                </div>
                <Link
                  to={svc.to}
                  className="mt-6 inline-flex min-h-10 w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft"
                >
                  Explore <ArrowUpRight size={14} />
                </Link>
              </article>
            );
          }

          return (
            <button
              key={svc.num}
              type="button"
              aria-expanded={false}
              onClick={() => setActive(idx)}
              className="flex h-full cursor-pointer items-center gap-3 overflow-hidden rounded-3xl border border-line bg-stone p-6 text-left text-ink transition-colors duration-200 hover:border-line-strong hover:bg-[#eeeee9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:w-28 lg:flex-col lg:justify-between lg:text-center"
            >
              <span className="font-mono text-xs text-ink-muted">{svc.num}</span>
              <span className="text-sm font-medium text-ink lg:[writing-mode:vertical-rl] lg:rotate-180">
                {svc.title}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
