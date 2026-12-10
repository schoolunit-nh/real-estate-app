import {
  ArrowRight,
  CalendarCheck2,
  Compass,
  Scale,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { Link } from "react-router-dom";
import { JajaRentMark } from "../../components/ui";

const KEY_PILLARS = [
  {
    icon: Search,
    title: "Browse & compare",
    body: "Browse homes for sale or rent and compare prices and locations side by side before travelling.",
  },
  {
    icon: CalendarCheck2,
    title: "Contact listers directly",
    body: "Reach the seller, landlord, or agent behind a listing to ask questions or arrange a viewing.",
  },
  {
    icon: Scale,
    title: "Reach active home-seekers",
    body: "Sellers, landlords, and agents can list properties and connect with people actively looking for a home.",
  },
];

export function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-8 pb-20 sm:px-6 lg:px-8 lg:py-12">
      {/* 1. Hero Banner */}
      <section className="rounded-[2rem] bg-brand p-8 text-white sm:p-12">
        <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-brand-orange">
          <JajaRentMark size={28} showBackground={false} />
          <span>About JajaRent</span>
        </div>
        <h1 className="mt-4 max-w-3xl font-display text-3xl font-semibold tracking-tight sm:text-5xl lg:leading-[1.08]">
          Making the search for homes in Nigeria simpler.
        </h1>
        <p className="mt-5 max-w-3xl text-sm leading-relaxed text-white/85 sm:text-base">
          Finding a home to buy or rent in Nigeria can mean scrolling through social media, calling
          different agents and travelling to view homes that don&rsquo;t suit your needs. We
          created JajaRent to make that search simpler.
        </p>
      </section>

      {/* 2. How JajaRent Works / Story */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 rounded-3xl border border-line bg-white p-7 sm:p-9 lg:col-span-7">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Built for buyers, renters, sellers, landlords &amp; agents
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
            JajaRent is a property app that connects buyers with sellers and renters with landlords
            and agents. You can browse homes for sale or rent, compare prices and locations, and
            contact the person behind a listing to ask questions or arrange a viewing. Sellers,
            landlords and agents can list their properties and reach people who are actively looking
            for a home.
          </p>
          <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
            Our purpose is to give buyers and renters a clearer picture of what&rsquo;s available
            before they spend time and money on viewings. Whether you&rsquo;re buying your first
            home, moving to a new city or looking for more space for your family, JajaRent helps
            you narrow down your options and take the next step with confidence.
          </p>
        </div>

        <div className="space-y-4 rounded-3xl border border-line bg-stone/60 p-6 sm:p-7 lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
            How JajaRent Helps
          </p>
          <div className="space-y-3">
            {KEY_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-line bg-white p-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <Icon size={18} />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{pillar.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">{pillar.body}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Our Vision & Our Mission */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl border border-line bg-white p-7 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Compass size={20} />
          </span>
          <h2 className="mt-5 font-display text-2xl font-semibold tracking-tight text-ink">
            Our Vision
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            A future where buyers and renters across Nigeria can easily find homes that fit their
            needs and budgets, sellers can connect with interested buyers, and landlords and agents
            can reach the right tenants for their properties.
          </p>
        </div>

        <div className="rounded-3xl border border-line bg-white p-7 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-orange/15 text-brand-orange-deep">
            <Target size={20} />
          </span>
          <h2 className="mt-5 font-display text-2xl font-semibold tracking-tight text-ink">
            Our Mission
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            To make buying and renting homes in Nigeria simpler by giving people one place to browse
            listings, compare prices and locations, and arrange viewings. We connect buyers with
            sellers and help landlords and agents reach people who are actively looking for a home.
          </p>
        </div>
      </section>

      {/* 4. 2029 Digital Goal Callout + CTA */}
      <section className="flex flex-col justify-between gap-8 rounded-3xl bg-brand p-8 text-white sm:p-10 lg:flex-row lg:items-center">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-orange/20 px-3 py-1 text-xs font-semibold text-brand-orange">
            <Sparkles size={13} /> 2029 Digital Goal
          </span>
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Making Nigeria&rsquo;s home search fully digital by 2029
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/80 sm:text-base">
            By the end of 2029, our goal is to make the search for homes to buy or rent in Nigeria
            fully digital. We want people to be able to discover properties, compare their options
            and make enquiries online, changing how people find homes across the country.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Link
            to="/properties"
            className="inline-flex items-center gap-2 rounded-full bg-brand-orange px-5 py-3 text-xs font-semibold text-brand transition-colors hover:bg-[#ffa864]"
          >
            Browse Homes <ArrowRight size={14} />
          </Link>
          <Link
            to="/register?role=landlord"
            className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
          >
            List Your Property
          </Link>
        </div>
      </section>
    </div>
  );
}
