import { Link } from "react-router-dom";
import { JajaRentBrand } from "../ui";

export function PublicFooter() {
  return (
    <footer className="border-t border-line bg-stone">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 sm:py-12 lg:grid-cols-4 lg:px-8">
        <div className="sm:col-span-2">
          <JajaRentBrand size={32} />
          <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted">
            JajaRent connects buyers with sellers and renters with landlords and agents across
            Nigeria. Browse homes for sale or rent, compare prices and locations, and arrange
            viewings with confidence.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-ink">Marketplace</h4>
          <ul className="mt-3 space-y-1 text-sm text-ink-muted">
            <li>
              <Link to="/properties?listing_type=buy" className="inline-block py-1 hover:text-ink">
                Properties for Sale
              </Link>
            </li>
            <li>
              <Link to="/properties?listing_type=rent" className="inline-block py-1 hover:text-ink">
                Annual Rentals
              </Link>
            </li>
            <li>
              <Link to="/properties?listing_type=shortlet" className="inline-block py-1 hover:text-ink">
                Serviced Shortlets
              </Link>
            </li>
            <li>
              <Link to="/properties?listing_type=off_plan" className="inline-block py-1 hover:text-ink">
                Off-Plan Developments
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-ink">
            Company &amp; Portals
          </h4>
          <ul className="mt-3 space-y-1 text-sm text-ink-muted">
            <li>
              <Link to="/about" className="inline-block py-1 hover:text-ink">
                About JajaRent
              </Link>
            </li>
            <li>
              <Link to="/register?role=landlord" className="inline-block py-1 hover:text-ink">
                Register as Agent / Landlord
              </Link>
            </li>
            <li>
              <Link to="/studio" className="inline-block py-1 hover:text-ink">
                Uploader Studio
              </Link>
            </li>
            <li>
              <Link to="/admin" className="inline-block py-1 hover:text-ink">
                Admin Governance Console
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line px-4 py-4 text-center text-xs text-ink-faint">
        © {new Date().getFullYear()} JajaRent.com. Transparent property listings &amp; documented verification status across Nigeria.
      </div>
    </footer>
  );
}
