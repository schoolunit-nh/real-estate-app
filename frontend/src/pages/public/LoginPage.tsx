import { useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { JajaRentMark } from "../../components/ui";
import { useAuth } from "../../lib/auth-context";
import { peekPendingAction } from "../../lib/pending-action";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const pending = peekPendingAction();
  const from = (location.state as { from?: string } | null)?.from || pending?.returnTo;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      navigate(from || user.home_route || "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-md flex-col justify-center px-4 py-8 sm:py-12">
      <div className="surface-elevated rounded-3xl bg-white p-6 sm:p-7">
        <div className="mb-6 flex flex-col items-center justify-center gap-3 text-center">
          <JajaRentMark size={40} className="shrink-0" />
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink">
              Sign in to JajaRent.com
            </h1>
            <p className="mt-1 text-xs text-ink-muted">
              Access your saved homes, viewings, listings, or studio workspace.
            </p>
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
              className="input-field min-h-[44px]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink">Password</span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="input-field min-h-[44px] pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-stone hover:text-ink"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary min-h-[44px] w-full py-3 text-sm"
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

        <p className="mt-5 text-center text-xs text-ink-muted">
          New to JajaRent.com?{" "}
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
