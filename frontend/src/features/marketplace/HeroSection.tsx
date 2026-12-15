import { HeroSearchBar } from "./HeroSearchBar";

export function HeroSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 pt-6 pb-14 sm:px-6 lg:px-8 lg:pt-8">
      <div className="relative flex min-h-[420px] flex-col justify-between rounded-[2rem] border border-line bg-stone p-5 sm:min-h-[520px] sm:p-10">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]">
          <img
            src="https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1800&q=85"
            alt="Modern Nigerian architectural villa"
            className="h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/40 to-black/25"
          />
        </div>

        <div className="relative z-10 grid items-end gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="font-display text-3xl leading-[1.08] font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.03]">
              Find your next home in Nigeria, simply.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/85 sm:text-base">
              Browse homes for sale or rent, compare prices and locations, and contact sellers,
              landlords, and agents directly to arrange viewings.
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-8 flex justify-center">
          <HeroSearchBar />
        </div>
      </div>
    </section>
  );
}
