import { useState } from "react";
import { ArrowRight, Briefcase, Home, KeyRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { JajaRentMark } from "../../components/ui";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { peekPendingAction } from "../../lib/pending-action";

type RegistrableRole = "customer" | "agent" | "landlord";

const ROLE_CARDS: {
  key: RegistrableRole;
  title: string;
  subtitle: string;
  icon: typeof Home;
}[] = [
    {
      key: "customer",
      title: "Buyer / Tenant",
      subtitle: "Save homes, book viewings & make offers",
      icon: Home,
    },
    {
      key: "agent",
      title: "Agent",
      subtitle: "List client properties & manage deals",
      icon: Briefcase,
    },
    {
      key: "landlord",
      title: "Landlord",
      subtitle: "Publish owned assets & track closings",
      icon: KeyRound,
    },
  ];

function sanitizeRedirect(path?: string | null): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  return path;
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pending = peekPendingAction();
  const rawFrom = (location.state as { from?: string } | null)?.from || pending?.returnTo;
  const from = sanitizeRedirect(rawFrom);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<RegistrableRole>("customer");
  const [agencyName, setAgencyName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await register({
        name,
        email,
        phone,
        password,
        role,
        agency_name: agencyName || undefined,
      });
      navigate(from || user.home_route || "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-lg flex-col justify-center px-4 py-12">
      <div className="surface-elevated rounded-3xl bg-white p-7">
        <div className="mb-5 flex flex-col items-center gap-3">
          <JajaRentMark size={40} className="shrink-0" />
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink">
              Create your account
              {/* JajaRent  */}

            </h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink">I am joining as a</span>
            <div className="grid gap-2 sm:grid-cols-3">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const selected = role === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => setRole(card.key)}
                    className={cn(
                      "flex flex-col items-start rounded-2xl border p-3 text-left transition-all",
                      selected
                        ? "border-brand bg-brand-soft/45 ring-1 ring-brand"
                        : "border-line bg-white hover:border-line-strong hover:bg-stone/40",
                    )}
                  >
                    <Icon
                      size={16}
                      className={cn("mb-1.5", selected ? "text-brand" : "text-ink-muted")}
                    />
                    <span className="text-xs font-semibold text-ink">{card.title}</span>
                    <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                      {card.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">Full name</span>
            <input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Adaeze Nwosu"
              className="input-field"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Email address</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-field"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                Phone <span className="font-normal text-ink-faint">(Optional)</span>
              </span>
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 80..."
                className="input-field"
              />
            </label>
          </div>

          {role !== "customer" && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                Agency or holdings name{" "}
                <span className="font-normal text-ink-faint">(Optional)</span>
              </span>
              <input
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="e.g. PrimeKey Realty Lagos"
                className="input-field"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">
              Password <span className="font-normal text-ink-faint">(6+ characters)</span>
            </span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
            />
          </label>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3 text-sm"
          >
            {loading ? (
              "Creating account..."
            ) : (
              <>
                Create Account <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-ink-muted">
          Already registered?{" "}
          <Link
            to="/login"
            state={from ? { from } : undefined}
            className="font-semibold text-ink underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
