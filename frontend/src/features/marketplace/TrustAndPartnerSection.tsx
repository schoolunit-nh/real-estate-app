import { ArrowUpRight, CalendarCheck2, FileCheck2, Star } from "lucide-react";
import { Link } from "react-router-dom";

const TRUST_PILLARS = [
  {
    icon: FileCheck2,
    title: "Upfront Title Certificates",
    body: "Inspect C of O, Governor's Consent, and Survey details directly on every property before making a commitment.",
  },
  {
    icon: CalendarCheck2,
    title: "Priority Rebook Guarantee",
    body: "If an agent ever cancels or misses your scheduled viewing, earliest priority slots are held for you immediately.",
  },
  {
    icon: Star,
    title: "Verified-Viewing Reviews",
    body: "Ratings and reviews come only from customers who completed a real property viewing or closing.",
  },
];

export function TrustAndPartnerSection() {
  return (
    <section className="mx-auto max-w-7xl space-y-10 px-4 pb-20 sm:px-6 lg:px-8">
      {/* 3-pillar Customer Confidence Strip */}
      <div className="rounded-3xl border border-line bg-stone/50 p-6 sm:p-8">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
          Why buyers &amp; renters choose JajaRent
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {TRUST_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="rounded-2xl border border-line bg-white p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                  <Icon size={18} />
                </span>
                <h3 className="mt-4 text-sm font-semibold text-ink">{pillar.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{pillar.body}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Partner CTA */}
      <div className="flex flex-col justify-between gap-6 rounded-3xl bg-brand p-8 text-white sm:flex-row sm:items-center sm:p-10">
        <div>
          <h3 className="font-display text-2xl font-semibold">
            Own or manage a property in Nigeria?
          </h3>
          <p className="mt-1.5 max-w-xl text-sm text-white/75">
            List your homes, plots, or commercial developments and connect directly with verified buyers and tenants.
          </p>
        </div>
        <Link
          to="/register?role=landlord"
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-brand-orange px-5 py-3 text-xs font-semibold text-brand transition-colors hover:bg-[#ffa864]"
        >
          List Your Property <ArrowUpRight size={14} />
        </Link>
      </div>
    </section>
  );
}
