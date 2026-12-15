import { Link } from "react-router-dom";

const PLATFORM_CAPABILITIES = [
  {
    title: "Compare before you travel",
    body: "Review asking prices in Naira, agency and legal fee breakdowns, room photos, and exact neighbourhoods side by side.",
  },
  {
    title: "Check title status upfront",
    body: "Each listing states its title document such as Certificate of Occupancy, Governor's Consent, or Registered Survey, along with whether our desk verified the file.",
  },
  {
    title: "Book viewings and message directly",
    body: "Message the agent or landlord behind a listing, agree on an in-person or video walkthrough time, and keep offers and receipts in one record.",
  },
  {
    title: "Tools for landlords and licensed agents",
    body: "Publish property drafts with clear fee terms, confirm partner representation requests, respond to viewings, and earn verified customer reviews.",
  },
];

export function AboutPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-16 sm:px-6 sm:py-12 lg:px-8">
      {/* 1. Editorial opening + architectural photography */}
      <section className="pb-12 sm:pb-16">
        <div className="max-w-3xl">
          <p className="text-sm font-medium text-brand">About JajaRent</p>
          <h1 className="mt-3 font-display text-3xl leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl lg:text-[3.25rem] lg:leading-[1.05]">
            Finding a home in Nigeria should not take weeks of guesswork.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
            Looking for a place to buy or rent often means sifting through scattered social posts,
            chasing phone numbers that never pick up, and travelling across town for homes that do
            not match the photos. We built JajaRent to put pricing, title records, and direct
            contact with the person representing a property on one clear page.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-12">
          <div className="overflow-hidden rounded-2xl bg-stone sm:col-span-7">
            <img
              src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80"
              alt="Modern residential house exterior with garden terrace"
              className="h-56 w-full object-cover sm:h-72 lg:h-80"
            />
          </div>
          <div className="overflow-hidden rounded-2xl bg-stone sm:col-span-5">
            <img
              src="https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?auto=format&fit=crop&w=900&q=80"
              alt="Contemporary residence courtyard and glass facade"
              className="h-56 w-full object-cover sm:h-72 lg:h-80"
            />
          </div>
        </div>
      </section>

      {/* 2. Flat hairline-divided product breakdown (zero nested boxes) */}
      <section className="grid gap-8 border-t border-line py-12 sm:py-16 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-5">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            What we built instead
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-ink-muted sm:text-base">
            Buyers, renters, landlords, and agents all need the same facts before a viewing happens:
            what the property actually costs upfront, what documents back it up, and who is
            authorised to show it.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            Every step from saving a shortlist to closing a deal stays documented so neither side is
            left guessing.
          </p>
        </div>

        <div className="divide-y divide-line lg:col-span-7">
          {PLATFORM_CAPABILITIES.map((item) => (
            <div key={item.title} className="py-5 first:pt-0 last:pb-0">
              <h3 className="text-base font-semibold text-ink">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Vision & Mission in clean typographic columns */}
      <section className="grid gap-10 border-t border-line py-12 sm:py-16 md:grid-cols-2 md:gap-12">
        <div>
          <span className="block h-0.5 w-8 bg-brand" aria-hidden="true" />
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-ink">
            Our vision
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            A property market across Nigeria where buyers and renters can find homes that genuinely
            fit their budgets and neighbourhoods, and where landlords and licensed agents reach
            serious people without wasted trips.
          </p>
        </div>

        <div>
          <span className="block h-0.5 w-8 bg-brand-orange-deep" aria-hidden="true" />
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-ink">
            Our mission
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            To give everyone looking to buy, rent, or list a property one trustworthy place to
            compare locations, verify paperwork status, book viewings, and move forward directly.
          </p>
        </div>
      </section>

      {/* 4. Single Forest Green anchor CTA band */}
      <section className="rounded-3xl bg-brand p-7 text-white sm:p-12">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-brand-orange">2029 digital goal</p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Making Nigeria&rsquo;s home search digital by 2029
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85 sm:text-base">
              By the end of 2029, our goal is for house hunting across Nigeria to happen cleanly
              online, from checking verified property titles and Naira fees to booking viewings and
              recording completed deals.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Link
              to="/properties"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft"
            >
              Browse homes
            </Link>
            <Link
              to="/register?role=landlord"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/30 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
            >
              List a property
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
