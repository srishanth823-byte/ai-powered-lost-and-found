import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../types';
import { updateUserProfileDetails } from '../lib/firestoreService';
import { MagneticButton } from '../components/MotionPrimitives';
import { ThemeToggle } from '../components/ThemeToggle';

interface AccountPageProps {
  profile: UserProfile | null;
  isAdmin: boolean;
  isEmailVerified: boolean;
  onRefreshProfile: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function AccountPage({
  profile,
  isAdmin,
  isEmailVerified,
  onRefreshProfile,
  onLogout,
}: AccountPageProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [campusRole, setCampusRole] = useState<UserProfile['campusRole']>(
    profile?.campusRole || 'student'
  );
  const [organization, setOrganization] = useState(
    profile?.organization || 'State University Campus'
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setCampusRole(profile.campusRole || 'student');
    setOrganization(profile.organization || 'State University Campus');
  }, [profile?.uid, profile?.displayName, profile?.campusRole, profile?.organization]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isEmailVerified) {
      setError('Verify your email address before updating account profile settings.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      await updateUserProfileDetails(profile.uid, {
        displayName,
        campusRole,
        organization,
      });
      await onRefreshProfile();
      setSavedNotice('Account settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-7">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
          Account
        </h1>
        <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
          Manage your Retrace profile and display preferences. Your email address is never shown on
          public listings.
        </p>
      </div>

      {/* Appearance Preference Card */}
      <div className="apple-card rounded-[24px] p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Appearance</h2>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
            Switch between crisp Light mode and low-glare Dark mode.
          </p>
        </div>
        <ThemeToggle variant="segmented" />
      </div>

      <div className="apple-card rounded-[26px] p-7 sm:p-9 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-black/[0.06] dark:border-white/[0.08] text-sm">
          <div>
            <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{profile?.email}</p>
            <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
              {isEmailVerified ? 'Verified email' : 'Verification pending'} ·{' '}
              {isAdmin ? 'Administrator' : 'Member'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D7A38] dark:text-[#30D158]">
            <ShieldCheck className="w-4 h-4" />
            Private Profile
          </span>
        </div>

        {savedNotice && (
          <div className="p-3.5 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-xs text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {savedNotice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961]">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="apple-input px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                Campus Role
              </label>
              <select
                value={campusRole}
                onChange={(e) =>
                  setCampusRole(e.target.value as UserProfile['campusRole'])
                }
                className="apple-input px-3.5 py-2.5 text-sm"
              >
                <option value="student">Student</option>
                <option value="faculty">Faculty</option>
                <option value="staff">Staff</option>
                <option value="visitor">Event Visitor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                Institution / Venue
              </label>
              <input
                type="text"
                maxLength={120}
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="apple-input px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="pt-4 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onLogout}
              className="apple-btn px-3.5 py-2 text-xs font-medium text-[#B91C1C] dark:text-[#FF6961] hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15 rounded-full cursor-pointer"
            >
              Sign Out
            </button>
            <MagneticButton
              type="submit"
              disabled={saving}
              className="apple-btn-primary px-6 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </MagneticButton>
          </div>
        </form>
      </div>
    </div>
  );
}
