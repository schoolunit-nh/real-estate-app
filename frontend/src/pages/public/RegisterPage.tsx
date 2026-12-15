import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  Check,
  ClipboardCheck,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { JajaRentMark, PhoneInput, formatPhoneInternational, isValidPhone } from "../../components/ui";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import { peekPendingAction } from "../../lib/pending-action";

type RegistrableRole = "customer" | "agent" | "landlord";
type Step = "role" | "account" | "business" | "review";

const ADVERTISER_STEPS: { key: Exclude<Step, "role">; label: string }[] = [
  { key: "account", label: "Account" },
  { key: "business", label: "Business" },
  { key: "review", label: "Confirm" },
];

const ROLE_CARDS: {
  key: RegistrableRole;
  title: string;
  subtitle: string;
  points: string[];
  icon: typeof Home;
}[] = [
  {
    key: "customer",
    title: "Buyer / Tenant",
    subtitle: "Find a home to buy, rent or shortlet",
    points: ["Save homes & get alerts", "Book viewings & make offers"],
    icon: Home,
  },
  {
    key: "agent",
    title: "Agent",
    subtitle: "List client properties & close deals",
    points: ["Publish listings after review", "Manage offers & viewings"],
    icon: Briefcase,
  },
  {
    key: "landlord",
    title: "Landlord",
    subtitle: "Advertise properties you own",
    points: ["Link your agents to listings", "Track rentals & sales"],
    icon: KeyRound,
  },
];

function isRegistrableRole(value: string | null): value is RegistrableRole {
  return value === "customer" || value === "agent" || value === "landlord";
}

function sanitizeRedirect(path?: string | null): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  return path;
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pending = peekPendingAction();
  const rawFrom = (location.state as { from?: string } | null)?.from || pending?.returnTo;
  const from = sanitizeRedirect(rawFrom);

  // `?role=landlord|agent|customer` preselects a card; the chooser is always shown first.
  const presetRole = searchParams.get("role");
  const [role, setRole] = useState<RegistrableRole>(isRegistrableRole(presetRole) ? presetRole : "customer");
  const [step, setStep] = useState<Step>("role");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [authorised, setAuthorised] = useState(false);
  const [editingFromReview, setEditingFromReview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isAdvertiser = role !== "customer";
  const roleCard = ROLE_CARDS.find((c) => c.key === role) ?? ROLE_CARDS[0];
  const stepIndex = ADVERTISER_STEPS.findIndex((s) => s.key === step);

  function goTo(next: Step, fromReview = false) {
    setError("");
    setEditingFromReview(fromReview);
    setStep(next);
  }

  function handleRoleSelect(nextRole: RegistrableRole) {
    if (nextRole !== role) {
      setAgencyName("");
      setAuthorised(false);
    }
    setRole(nextRole);
  }

  async function createAccount() {
    setError("");
    setLoading(true);
    try {
      const user = await register({
        name: name.trim(),
        email: email.trim(),
        phone,
        password,
        role,
        agency_name: isAdvertiser && agencyName.trim() ? agencyName.trim() : undefined,
      });
      navigate(from || user.home_route || "/", { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Registration failed";
      setError(message);
      if (/email|password/i.test(message)) setStep("account");
      else if (/phone/i.test(message)) setStep(isAdvertiser ? "business" : "account");
    } finally {
      setLoading(false);
    }
  }

  function handleAccountSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match.");
      return;
    }
    if (!isAdvertiser && phone && !isValidPhone(phone)) {
      setError("That phone number doesn't look right for the selected country. Leave it blank or fix it.");
      return;
    }
    if (isAdvertiser) goTo(editingFromReview ? "review" : "business");
    else void createAccount();
  }

  function handleBusinessSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidPhone(phone)) {
      setError(
        phone
          ? "That phone number doesn't look right for the selected country."
          : "Enter a phone number buyers and our team can reach you on.",
      );
      return;
    }
    if (role === "agent" && !agencyName.trim()) {
      setError("Enter your agency name (or your own name if you work independently).");
      return;
    }
    goTo("review");
  }

  function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!authorised) {
      setError("Please confirm you're authorised to list these properties.");
      return;
    }
    void createAccount();
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-2xl flex-col justify-center px-4 py-8 sm:py-12">
      <div className="surface-elevated rounded-3xl bg-white p-5 sm:p-8">
        {/* Header */}
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <JajaRentMark size={40} className="shrink-0" />
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              {step === "role" ? "How will you use JajaRent?" : `Create your ${roleCard.title.toLowerCase()} account`}
            </h1>
            <p className="mt-1 text-xs text-ink-muted sm:text-sm">
              {step === "role"
                ? "Pick the account type that fits you. Landlords and agents take three quick steps."
                : isAdvertiser
                  ? "Set up your account. Your listings go live once you've verified your identity."
                  : "Save homes, book viewings and make offers in minutes."}
            </p>
          </div>
        </div>

        {/* Stepper (advertisers only) */}
        {isAdvertiser && step !== "role" && (
          <ol className="mx-auto mb-6 flex max-w-md items-center justify-center gap-2" aria-label="Signup progress">
            {ADVERTISER_STEPS.map((s, idx) => {
              const done = idx < stepIndex;
              const current = idx === stepIndex;
              return (
                <li
                  key={s.key}
                  className={cn("flex items-center gap-2", idx < ADVERTISER_STEPS.length - 1 ? "flex-1" : "shrink-0")}
                  aria-current={current ? "step" : undefined}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      done && "bg-brand text-white",
                      current && "bg-brand-soft text-brand ring-2 ring-brand",
                      !done && !current && "bg-stone text-ink-faint",
                    )}
                  >
                    {done ? <Check size={13} strokeWidth={3} /> : idx + 1}
                  </span>
                  <span className={cn("hidden text-xs font-medium sm:inline", current ? "text-ink" : "text-ink-faint")}>
                    {s.label}
                  </span>
                  {idx < ADVERTISER_STEPS.length - 1 && (
                    <span className={cn("h-px flex-1", done ? "bg-brand" : "bg-line")} aria-hidden="true" />
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {error && (
          <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        {/* Step 0: choose a role (shown before the multi-step advertiser signup) */}
        {step === "role" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3" role="radiogroup" aria-label="Account type">
              {ROLE_CARDS.map((card) => {
                const Icon = card.icon;
                const selected = role === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleRoleSelect(card.key)}
                    className={cn(
                      "relative flex flex-col items-start rounded-2xl border p-4 text-left transition-all",
                      selected
                        ? "border-brand bg-brand-soft/45 ring-1 ring-brand"
                        : "border-line bg-white hover:border-line-strong hover:bg-stone/40",
                    )}
                  >
                    {selected && (
                      <span className="absolute top-3 right-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                    <span
                      className={cn(
                        "mb-3 flex h-9 w-9 items-center justify-center rounded-xl",
                        selected ? "bg-brand text-white" : "bg-stone text-ink-muted",
                      )}
                    >
                      <Icon size={17} />
                    </span>
                    <span className="text-sm font-semibold text-ink">{card.title}</span>
                    <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">{card.subtitle}</span>
                    <ul className="mt-3 space-y-1">
                      {card.points.map((point) => (
                        <li key={point} className="flex items-start gap-1.5 text-[11px] text-ink-muted">
                          <Check size={11} className="mt-0.5 shrink-0 text-brand" /> {point}
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>

            {isAdvertiser && (
              <div className="rounded-2xl border border-line bg-stone/60 p-4">
                <p className="text-xs font-semibold text-ink">Before you start, have these ready:</p>
                <ul className="mt-2 grid gap-1.5 text-[11px] text-ink-muted sm:grid-cols-3">
                  <li className="flex items-center gap-1.5">
                    <Building2 size={13} className="text-brand" />
                    {role === "agent" ? "Agency name" : "Holdings name (optional)"}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-brand" /> A valid ID for KYC
                  </li>
                  <li className="flex items-center gap-1.5">
                    <ClipboardCheck size={13} className="text-brand" /> Property title documents
                  </li>
                </ul>
              </div>
            )}

            <button type="button" onClick={() => goTo("account")} className="btn-primary w-full py-3 text-sm">
              Continue as {roleCard.title} <ArrowRight size={15} />
            </button>
          </div>
        )}

        {/* Step 1: account */}
        {step === "account" && (
          <form onSubmit={handleAccountSubmit} className="space-y-4">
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

            <div className="grid gap-3">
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
              {!isAdvertiser && (
                <div className="space-y-1.5">
                  <label htmlFor="register-phone" className="block text-xs font-medium text-ink">
                    Phone <span className="font-normal text-ink-faint">(Optional)</span>
                  </label>
                  <PhoneInput id="register-phone" value={phone} onChange={setPhone} />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">
                  Password <span className="font-normal text-ink-faint">(6+ characters)</span>
                </span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input-field pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">Confirm password</span>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="input-field pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                  >
                    {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>
            </div>

            <StepActions
              onBack={() => goTo("role")}
              backLabel="Change account type"
              submitLabel={isAdvertiser ? (editingFromReview ? "Save & Return" : "Continue") : loading ? "Creating account..." : "Create Account"}
              disabled={loading}
            />
          </form>
        )}

        {/* Step 2: business profile (advertisers) */}
        {step === "business" && (
          <form onSubmit={handleBusinessSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="register-business-phone" className="block text-xs font-medium text-ink">
                Business phone
              </label>
              <PhoneInput id="register-business-phone" value={phone} onChange={setPhone} required />
              <span className="block text-[11px] text-ink-faint">
                Shown to buyers who enquire about your listings and used for viewing reminders.
              </span>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                {role === "agent" ? "Agency name" : "Holdings or company name"}{" "}
                {role === "landlord" && <span className="font-normal text-ink-faint">(Optional)</span>}
              </span>
              <input
                type="text"
                required={role === "agent"}
                autoComplete="organization"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder={role === "agent" ? "e.g. PrimeKey Realty Lagos" : "e.g. Okafor Holdings Ltd"}
                className="input-field"
              />
            </label>

            <StepActions onBack={() => goTo("account")} submitLabel="Continue" />
          </form>
        )}

        {/* Step 3: review & confirm (advertisers) */}
        {step === "review" && (
          <form onSubmit={handleReviewSubmit} className="space-y-5">
            <dl className="divide-y divide-line rounded-2xl border border-line text-xs">
              {[
                { label: "Account type", value: roleCard.title, edit: "role" as Step },
                { label: "Name", value: name, edit: "account" as Step },
                { label: "Email", value: email, edit: "account" as Step },
                { label: "Phone", value: formatPhoneInternational(phone), edit: "business" as Step },
                ...(agencyName.trim()
                  ? [{ label: role === "agent" ? "Agency" : "Holdings", value: agencyName, edit: "business" as Step }]
                  : []),
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <dt className="text-ink-faint">{row.label}</dt>
                  <dd className="flex min-w-0 items-center gap-3">
                    <span className="truncate font-medium text-ink">{row.value}</span>
                    <button
                      type="button"
                      onClick={() => goTo(row.edit, true)}
                      className="shrink-0 text-[11px] font-semibold text-brand hover:underline"
                    >
                      Edit
                    </button>
                  </dd>
                </div>
              ))}
            </dl>

            <div className="rounded-2xl bg-stone/70 p-4">
              <p className="text-xs font-semibold text-ink">What happens next</p>
              <ol className="mt-2 space-y-2 text-[11px] text-ink-muted">
                <li className="flex gap-2">
                  <Building2 size={14} className="shrink-0 text-brand" /> Your Studio opens in test mode: you
                  can create listing drafts straight away.
                </li>
                <li className="flex gap-2">
                  <BadgeCheck size={14} className="shrink-0 text-brand" /> Verify your identity to go live and
                  earn the verified badge. It takes up to 3 business days.
                </li>
                <li className="flex gap-2">
                  <ClipboardCheck size={14} className="shrink-0 text-brand" /> Each listing is checked by our admin
                  team before it's published.
                </li>
              </ol>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-ink">
              <input
                type="checkbox"
                checked={authorised}
                onChange={(e) => setAuthorised(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-brand)]"
              />
              <span>
                I confirm I'm {role === "agent" ? "authorised by the owners" : "the owner or legal representative"} to
                advertise the properties I upload, and that the details I provide are accurate.
              </span>
            </label>

            <StepActions
              onBack={() => goTo("business")}
              submitLabel={loading ? "Creating account..." : "Create Account"}
              disabled={loading || !authorised}
            />
          </form>
        )}

        <p className="mt-6 text-center text-xs text-ink-muted">
          Already registered?{" "}
          <Link to="/login" state={from ? { from } : undefined} className="font-semibold text-ink underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

function StepActions({
  onBack,
  backLabel = "Back",
  submitLabel,
  disabled = false,
}: {
  onBack: () => void;
  backLabel?: string;
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-medium text-ink-muted hover:bg-stone hover:text-ink"
      >
        <ArrowLeft size={14} /> {backLabel}
      </button>
      <button type="submit" disabled={disabled} className="btn-primary px-6 py-3 text-sm sm:min-w-[180px]">
        {submitLabel}
        {!disabled && <ArrowRight size={15} />}
      </button>
    </div>
  );
}
