import { useEffect, useState } from "react";
import { Bell, Camera, Check, Eye, EyeOff, Lock, Save, User } from "lucide-react";
import { Link } from "react-router-dom";
import { GlassBentoCard, PageHeader, PhoneInput, isValidPhone } from "../../components/ui";
import { authApi, notificationsApi, uploadsApi } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { cn } from "../../lib/format";
import type { NotificationPreferences } from "../../types";

type SettingsTab = "profile" | "security" | "notifications";

const PREF_ROWS: {
  key: keyof NotificationPreferences;
  label: string;
  description: string;
}[] = [
  {
    key: "notify_email",
    label: "Email Notifications",
    description: "Receive updates about offers, viewings, and account security by email.",
  },
  {
    key: "notify_push",
    label: "In-App & Push Alerts",
    description: "Show real-time alerts in the top bar and browser push notifications.",
  },
  {
    key: "notify_deals",
    label: "Offers & Deal Closing",
    description: "Alert when offers are submitted, countered, accepted, or settled.",
  },
  {
    key: "notify_inspections",
    label: "Property Viewings",
    description: "Alert on booking confirmations, proposed new times, and viewing reminders.",
  },
  {
    key: "notify_marketing",
    label: "Saved Search & Market Updates",
    description: "Notify when newly published listings match your saved searches.",
  },
];

export function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const [tab, setTab] = useState<SettingsTab>("profile");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [agencyName, setAgencyName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [toast, setToast] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setName(user.name ?? "");
    setPhone(user.phone ?? "");
    setBio(user.bio ?? "");
    setAgencyName(user.agency_name ?? "");
    setAvatarUrl(user.avatar_url ?? "");
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoadingPrefs(true);
    notificationsApi
      .getPreferences()
      .then((res) => {
        if (active) setPrefs(res);
      })
      .catch(() => {
        if (active) setPrefs(null);
      })
      .finally(() => {
        if (active) setLoadingPrefs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isAdvertiser = user?.role === "agent" || user?.role === "landlord";

  async function handleAvatarUpload(file?: File) {
    if (!file) return;
    setError("");
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadsApi.uploadFile(file);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setToast("");
    if (!name.trim()) {
      setError("Full name is required.");
      return;
    }
    if (phone.trim() && !isValidPhone(phone)) {
      setError("Please enter a valid phone number for the selected country.");
      return;
    }
    setSavingProfile(true);
    try {
      await authApi.updateMe({
        name: name.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
        agency_name: isAdvertiser ? agencyName.trim() : undefined,
        avatar_url: avatarUrl || undefined,
      });
      await refreshUser();
      setToast("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setToast("");
    if (newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setToast("Password changed successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleTogglePref(key: keyof NotificationPreferences) {
    if (!prefs || savingPrefs) return;
    setError("");
    setToast("");
    const nextPrefs: NotificationPreferences = {
      ...prefs,
      [key]: !prefs[key],
    };
    setPrefs(nextPrefs);
    setSavingPrefs(true);
    try {
      const updated = await notificationsApi.updatePreferences({ [key]: nextPrefs[key] });
      setPrefs(updated);
      setToast("Notification preferences saved.");
    } catch (err) {
      setPrefs(prefs);
      setError(err instanceof Error ? err.message : "Could not save notification preferences.");
    } finally {
      setSavingPrefs(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Profile & Settings"
        description="Manage your personal details, password, and notification preferences."
      />

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <Check size={14} className="shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-danger">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div
          className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
          role="tablist"
          aria-label="Settings sections"
        >
          {(
            [
              { key: "profile", label: "Profile", icon: User },
              { key: "security", label: "Security", icon: Lock },
              { key: "notifications", label: "Notifications", icon: Bell },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(item.key);
                  setError("");
                  setToast("");
                }}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:px-4 sm:py-2",
                  active
                    ? "border-brand bg-brand text-white"
                    : "border-line bg-white text-ink-muted hover:bg-stone hover:text-ink",
                )}
              >
                <Icon size={14} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <Link
          to="/notifications"
          aria-label="View Notifications"
          title="View Notifications"
          className="btn-tertiary h-10 w-10 shrink-0 px-0 text-xs sm:w-auto sm:px-3.5"
        >
          <Bell size={14} />
          <span className="hidden sm:inline">View Notifications</span>
        </Link>
      </div>

      {tab === "profile" && (
        <GlassBentoCard title="Personal Information" icon={<User size={15} />}>
          <form onSubmit={handleSaveProfile} className="space-y-5">
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-stone text-base font-semibold text-ink">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={name || "Profile avatar"}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (name?.[0] ?? user?.name?.[0] ?? "?").toUpperCase()
                )}
              </div>
              <div className="space-y-1.5">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-stone">
                  <Camera size={14} />
                  <span>{uploadingAvatar ? "Uploading photo..." : "Upload Profile Photo"}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    disabled={uploadingAvatar}
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                    className="sr-only"
                  />
                </label>
                <p className="text-[11px] text-ink-faint">JPG, PNG or WebP. Max 5MB.</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">Full Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink">Email Address</span>
                <input
                  type="email"
                  disabled
                  value={user?.email ?? ""}
                  className="input-field cursor-not-allowed bg-stone/70 text-ink-muted"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="settings-phone" className="block text-xs font-medium text-ink">
                  Phone Number
                </label>
                <PhoneInput id="settings-phone" value={phone} onChange={setPhone} />
              </div>

              {isAdvertiser && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-ink">
                    {user?.role === "agent" ? "Agency Name" : "Holdings / Company Name"}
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
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">
                Bio <span className="font-normal text-ink-faint">(Optional)</span>
              </span>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Share a short introduction about yourself or the properties you handle..."
                className="input-field"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile || uploadingAvatar}
                className="btn-primary px-5 py-2.5 text-xs"
              >
                <Save size={14} />
                {savingProfile ? "Saving Profile..." : "Save Profile Changes"}
              </button>
            </div>
          </form>
        </GlassBentoCard>
      )}

      {tab === "security" && (
        <GlassBentoCard title="Change Password" icon={<Lock size={15} />}>
          <form onSubmit={handleChangePassword} className="max-w-lg space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Current Password</span>
              <div className="relative">
                <input
                  type={showCurrentPw ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  aria-label={showCurrentPw ? "Hide current password" : "Show current password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                >
                  {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">New Password (6+ characters)</span>
              <div className="relative">
                <input
                  type={showNewPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? "Hide new password" : "Show new password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                >
                  {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ink">Confirm New Password</span>
              <div className="relative">
                <input
                  type={showConfirmPw ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  aria-label={showConfirmPw ? "Hide confirm password" : "Show confirm password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink"
                >
                  {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={savingPassword}
              className="btn-primary px-5 py-2.5 text-xs"
            >
              {savingPassword ? "Updating Password..." : "Update Password"}
            </button>
          </form>
        </GlassBentoCard>
      )}

      {tab === "notifications" && (
        <GlassBentoCard title="Notification Preferences" icon={<Bell size={15} />}>
          {loadingPrefs ? (
            <p className="text-xs text-ink-muted">Loading notification preferences...</p>
          ) : !prefs ? (
            <p className="text-xs text-danger">
              Could not load notification preferences. Please refresh and try again.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {PREF_ROWS.map((row) => {
                const enabled = Boolean(prefs[row.key]);
                return (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-xs font-semibold text-ink">{row.label}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">{row.description}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      disabled={savingPrefs}
                      onClick={() => void handleTogglePref(row.key)}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60",
                        enabled ? "bg-brand" : "bg-stone-300",
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform",
                          enabled ? "translate-x-6" : "translate-x-1",
                        )}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </GlassBentoCard>
      )}
    </div>
  );
}
