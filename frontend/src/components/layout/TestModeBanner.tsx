import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { kycApi, type KycSubmission } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

/**
 * Paystack-style "test mode" strip for landlords and agents who haven't verified their
 * identity yet. The backend enforces it: listings can't be submitted or published until then.
 */
export function TestModeBanner() {
  const { user, refreshUser } = useAuth();
  const { pathname } = useLocation();
  const inTestMode = Boolean(user && (user.role === "landlord" || user.role === "agent") && !user.is_verified_partner);
  const [kycStatus, setKycStatus] = useState<KycSubmission["status"] | "none" | null>(null);

  useEffect(() => {
    if (!inTestMode) return;
    let active = true;
    kycApi
      .getMe()
      .then((sub) => {
        if (!active) return;
        setKycStatus(sub?.status ?? "none");
        // Verified since this session's user was loaded: pick up the new badge and drop the banner.
        if (sub?.status === "verified") void refreshUser();
      })
      .catch(() => active && setKycStatus(null));
    return () => {
      active = false;
    };
  }, [inTestMode, pathname, refreshUser]);

  if (!inTestMode || kycStatus === "verified") return null;

  const inReview = kycStatus === "pending_manual_review";
  const onKycPage = pathname.startsWith("/studio/kyc");

  return (
    <div
      role="status"
      className="flex items-center gap-2.5 border-t-2 border-test-mode-line bg-test-mode-soft px-4 py-2 text-xs text-test-mode-ink sm:px-6 lg:px-8"
    >
      <span className="shrink-0 rounded bg-test-mode px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
        Test mode
      </span>
      <p className="min-w-0 flex-1 truncate">
        {inReview ? (
          <>
            <span className="font-medium">Verification in review</span>
            <span className="hidden sm:inline"> · up to 3 business days. Listings go live once you're verified.</span>
          </>
        ) : (
          <>
            <span className="sm:hidden">Nothing goes live until you're verified.</span>
            <span className="hidden sm:inline">
              You can create drafts, but nothing can be published until you verify your identity.
            </span>
          </>
        )}
      </p>
      {!onKycPage && (
        <Link
          to="/studio/kyc"
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-test-mode px-2.5 py-1 font-semibold text-white hover:opacity-90"
        >
          {inReview ? "View status" : kycStatus === "rejected" ? "Resubmit" : "Verify identity"}
          <ArrowRight size={12} />
        </Link>
      )}
    </div>
  );
}
