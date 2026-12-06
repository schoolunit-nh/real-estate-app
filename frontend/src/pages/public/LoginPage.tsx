import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { JajaRentMark } from "../../components/ui";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { peekPendingAction } from "../../lib/pending-action";

const DEMO_ACCOUNTS = [
  { label: "Customer", email: "customer@jajarent.ng" },
  { label: "Agent", email: "agent@jajarent.ng" },
  { label: "Landlord", email: "landlord@jajarent.ng" },
  { label: "Admin", email: "admin@jajarent.ng" },
];


export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pending = peekPendingAction();
  const from = (location.state as { from?: string } | null)?.from || pending?.returnTo;

  const [email, setEmail] = useState(pending ? "customer@jajarent.ng" : "admin@jajarent.ng");
  const [password, setPassword] = useState("jajarent2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login(email, password);
      navigate(from || user.home_route || "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="surface-elevated rounded-3xl bg-white p-7">
        <div className="mb-5 flex flex-col items-center jutify-center gap-3">
          <JajaRentMark size={40} className="shrink-0" />
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink">
              Sign in
              {/* to JajaRent */}
            </h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
            <span className="text-xs font-medium text-ink">Password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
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
              "Signing in..."
            ) : (
              <>
                Sign In <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>

        {/* Secondary Quick Demo Switcher placed subordinate below primary form */}
        <div className="mt-6 border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-ink-faint">
            <span>Demo workspace switcher</span>
            <span className="font-mono">pw: jajarent2026</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {DEMO_ACCOUNTS.map((acc) => {
              const active = email === acc.email;
              return (
                <button
                  key={acc.label}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("jajarent2026");
                  }}
                  className={cn(
                    "rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-stone/60 text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {acc.label}
                </button>
              );
            })}
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-ink-muted">
          New to JajaRent?{" "}
          <Link
            to="/register"
            state={from ? { from } : undefined}
            className="font-semibold text-ink underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
