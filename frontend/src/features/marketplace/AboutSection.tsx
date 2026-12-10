import { ArrowUpRight, Compass, Target } from "lucide-react";
import { Link } from "react-router-dom";

export function AboutSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
      <div className="grid gap-8 rounded-3xl border border-line bg-stone/60 p-6 sm:p-10 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-7">
          <span className="inline-block text-xs font-semibold uppercase tracking-[0.16em] text-brand-orange-deep">
            About JajaRent
          </span>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
            One place to browse, compare, and arrange viewings.
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
            Finding a home to buy or rent in Nigeria can mean scrolling through
            social media, calling different agents and travelling to view homes
            that don&rsquo;t suit your needs. We created JajaRent to make that
            search simpler.
          </p>
          <p className="text-sm leading-relaxed text-ink-muted">
            JajaRent connects buyers with sellers and renters with landlords and
            agents - giving you a clearer picture of what&rsquo;s available
            before you spend time and money on viewings, so you can take the
            next step with confidence.
          </p>
          <div className="pt-2">
            <Link
              to="/about"
              className="inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              Read our full story <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>

        <div className="space-y-3.5 lg:col-span-5">
          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Compass size={16} />
              </span>
              <h3 className="text-sm font-semibold text-ink">Our Vision</h3>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
              A future where buyers and renters across Nigeria can easily find
              homes that fit their needs and budgets, sellers can connect with
              interested buyers, and landlords and agents can reach the right
              tenants for their properties.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orange/15 text-brand-orange-deep">
                <Target size={16} />
              </span>
              <h3 className="text-sm font-semibold text-ink">Our Mission</h3>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
              To make buying and renting homes in Nigeria simpler by giving
              people one place to browse listings, compare prices and locations,
              and arrange viewings. We connect buyers with sellers and help
              landlords and agents reach people who are actively looking for a
              home.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
