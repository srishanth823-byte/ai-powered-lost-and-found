import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Database,
  CheckCircle2,
  Flag,
  Trash2,
  Sliders,
  AlertTriangle,
  Clock,
  FileText,
  Sparkles,
  UserCheck,
  Lock,
} from 'lucide-react';
import type {
  AccountSecurityProfile,
  AdminSecurityOverview,
  ClaimRecord,
  ClaimStatus,
  FraudPolicyConfig,
  ItemMatch,
  ItemReport,
  ReportStatus,
  RiskLevel,
  UserProfile,
} from '../types';
import {
  adminUpdateReportStatus,
  adminUpdateUserStatus,
  fetchAdminOverviewData,
  logSecurityAuditToDb,
  syncSecurityAlertToDb,
  syncSecurityConfigToDb,
  syncSecurityProfileToDb,
  updateClaimStatus,
} from '../lib/firestoreService';
import {
  applyAdminSecurityActionApi,
  fetchAdminSecurityOverview,
  resolveSecurityAlertApi,
  updateFraudPolicyConfigApi,
} from '../lib/api';
import { MagneticButton } from '../components/MotionPrimitives';

interface AdminDashboardPageProps {
  profile: UserProfile | null;
  isAdmin: boolean;
  demoSeeded: boolean;
  onSeedDemo: () => Promise<void>;
  onGlobalRefresh: () => Promise<void>;
}

type AdminTab = 'fraud' | 'reports' | 'claims' | 'matches' | 'users';

function riskLevelClasses(level: RiskLevel): string {
  if (level === 'HIGH') {
    return 'bg-[#FFF2F2] dark:bg-[#FF453A]/18 text-[#B91C1C] dark:text-[#FF6961] border border-[#B91C1C]/15 dark:border-[#FF453A]/30';
  }
  if (level === 'MEDIUM') {
    return 'bg-[#FFF5E6] dark:bg-[#FF9F0A]/18 text-[#B45309] dark:text-[#FFB340] border border-[#B45309]/15 dark:border-[#FF9F0A]/30';
  }
  return 'bg-[#EBF8EE] dark:bg-[#30D158]/15 text-[#1D7A38] dark:text-[#30D158] border border-[#1D7A38]/15 dark:border-[#30D158]/25';
}

function formatShortTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminDashboardPage({
  profile,
  isAdmin,
  demoSeeded,
  onSeedDemo,
  onGlobalRefresh,
}: AdminDashboardPageProps) {
  const [tab, setTab] = useState<AdminTab>('fraud');
  const [reportFilter, setReportFilter] = useState<'all' | 'lost' | 'found' | 'returned' | 'flagged'>('all');
  const [claimFilter, setClaimFilter] = useState<'all' | 'disputed' | 'review' | 'returned'>('all');
  const [riskFilter, setRiskFilter] = useState<'all' | 'HIGH' | 'MEDIUM' | 'appeals'>('all');
  const [showResolvedAlerts, setShowResolvedAlerts] = useState(false);
  const [showPolicyEditor, setShowPolicyEditor] = useState(false);

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<ItemMatch[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [securityOverview, setSecurityOverview] = useState<AdminSecurityOverview | null>(null);
  const [selectedSecurityUid, setSelectedSecurityUid] = useState<string | null>(null);
  const [policyDraft, setPolicyDraft] = useState<FraudPolicyConfig | null>(null);
  const [adminNotesDraft, setAdminNotesDraft] = useState('');
  const [restrictHours, setRestrictHours] = useState<number>(24);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, secData] = await Promise.all([
        fetchAdminOverviewData(),
        fetchAdminSecurityOverview().catch(() => null),
      ]);
      setUsers(data.users);
      setReports(data.reports);
      setMatches(data.matches);
      setClaims(data.claims);
      if (secData) {
        setSecurityOverview(secData);
        setPolicyDraft(secData.policy);
        if (!selectedSecurityUid && secData.profiles.length > 0) {
          setSelectedSecurityUid(secData.profiles[0].userId);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadData();
    }
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="apple-card rounded-[26px] p-12 text-center max-w-lg mx-auto">
        <ShieldAlert className="w-8 h-8 text-[#B91C1C] dark:text-[#FF6961] mx-auto mb-3" />
        <h1 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
          Administrator Access Required
        </h1>
        <p className="text-sm text-[#86868B] dark:text-[#A1A1A6]">
          This moderation and fraud-monitoring console is restricted to verified Retrace
          administrators.
        </p>
      </div>
    );
  }

  const handleReportModeration = async (reportId: string, status: ReportStatus) => {
    setBusyId(reportId);
    setError('');
    try {
      await adminUpdateReportStatus(reportId, status);
      await loadData();
      await onGlobalRefresh();
      setNotice(`Report status updated to "${status}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update report status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimAction = async (claim: ClaimRecord, status: ClaimStatus) => {
    if (!profile) return;
    setBusyId(claim.id);
    setError('');
    try {
      await updateClaimStatus(claim, status, profile);
      await loadData();
      await onGlobalRefresh();
      setNotice(`Claim for "${claim.reportTitle}" marked ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update claim status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUserStatus = async (uid: string, nextStatus: 'active' | 'suspended') => {
    setBusyId(uid);
    setError('');
    try {
      await adminUpdateUserStatus(uid, nextStatus);
      await loadData();
      setNotice(`Account status updated to "${nextStatus}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update account status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyDraft) return;
    setBusyId('policy');
    setError('');
    setNotice('');
    try {
      const res = await updateFraudPolicyConfigApi(policyDraft);
      await syncSecurityConfigToDb(res.policy);
      await loadData();
      setShowPolicyEditor(false);
      setNotice('Fraud detection thresholds and claim rate-limit policy saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save policy configuration.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSecurityReviewAction = async (
    targetProfile: AccountSecurityProfile,
    action: 'clear_restore' | 'require_extra_verification' | 'temporary_restrict'
  ) => {
    setBusyId(`sec_${targetProfile.userId}`);
    setError('');
    setNotice('');
    try {
      const res = await applyAdminSecurityActionApi({
        targetUserId: targetProfile.userId,
        action,
        durationHours: action === 'temporary_restrict' ? restrictHours : undefined,
        notes: adminNotesDraft,
      });
      await Promise.all([
        syncSecurityProfileToDb(res.profile),
        logSecurityAuditToDb(res.auditEntry),
      ]);
      setAdminNotesDraft('');
      await loadData();
      setNotice(
        action === 'clear_restore'
          ? `Account "${targetProfile.userName}" cleared and restored to normal claim access.`
          : action === 'require_extra_verification'
          ? `Extra ownership verification enabled for "${targetProfile.userName}".`
          : `Temporary ${restrictHours}h claim restriction applied to "${targetProfile.userName}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply security review action.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveAlert = async (alertId: string) => {
    setBusyId(alertId);
    setError('');
    try {
      const res = await resolveSecurityAlertApi(alertId);
      await syncSecurityAlertToDb(res.alert);
      await loadData();
      setNotice('Security alert marked resolved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve security alert.');
    } finally {
      setBusyId(null);
    }
  };

  const disputedCount = claims.filter((c) => c.status === 'disputed').length;
  const recoveredCount = reports.filter((r) => r.status === 'returned').length;
  const filteredReports = reports.filter((r) => {
    if (reportFilter === 'lost') return r.type === 'lost';
    if (reportFilter === 'found') return r.type === 'found';
    if (reportFilter === 'returned') return r.status === 'returned';
    if (reportFilter === 'flagged') return r.status === 'flagged' || r.status === 'removed';
    return true;
  });
  const filteredClaims = claims.filter((c) => {
    if (claimFilter === 'disputed') return c.status === 'disputed';
    if (claimFilter === 'review') return c.status === 'pending' || c.status === 'under_verification';
    if (claimFilter === 'returned') return c.status === 'returned';
    return true;
  });

  const secProfiles = securityOverview?.profiles || [];
  const filteredSecProfiles = secProfiles.filter((p) => {
    if (riskFilter === 'HIGH') return p.riskLevel === 'HIGH';
    if (riskFilter === 'MEDIUM') return p.riskLevel === 'MEDIUM';
    if (riskFilter === 'appeals') return p.reviewRequest?.status === 'pending';
    return true;
  });
  const selectedSecurityProfile =
    secProfiles.find((p) => p.userId === selectedSecurityUid) ||
    filteredSecProfiles[0] ||
    null;
  const selectedUserAttempts = selectedSecurityProfile
    ? (securityOverview?.attempts || []).filter(
        (a) => a.userId === selectedSecurityProfile.userId
      )
    : [];
  const visibleAlerts = (securityOverview?.alerts || []).filter((a) =>
    showResolvedAlerts ? true : a.status === 'open'
  );
  const openAlertsCount = securityOverview?.summary.openAlertsCount || 0;

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            Admin &amp; Security Console
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Monitor suspicious claim patterns, configure rate limits, review user appeals, and
            moderate platform listings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {!demoSeeded && (
            <MagneticButton
              onClick={async () => {
                setError('');
                try {
                  await onSeedDemo();
                  await loadData();
                  setNotice('Sample campus catalog seeded.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to seed sample data.');
                }
              }}
              className="apple-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 btn-icon" />
              Load Sample Data
            </MagneticButton>
          )}
          <button
            type="button"
            onClick={loadData}
            className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 btn-icon ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-xs text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="apple-card apple-card-hover rounded-[20px] p-5">
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">Registered Users</p>
          <p className="font-mono text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-1.5">
            {users.length}
          </p>
        </div>
        <div className="apple-card apple-card-hover rounded-[20px] p-5">
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">Lost / Found Reports</p>
          <p className="font-mono text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-1.5">
            {reports.filter((r) => r.type === 'lost').length} /{' '}
            {reports.filter((r) => r.type === 'found').length}
          </p>
        </div>
        <div className="apple-card apple-card-hover rounded-[20px] p-5">
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">Successful Recoveries</p>
          <p className="font-mono text-2xl font-semibold text-[#1D7A38] dark:text-[#30D158] tabular-nums mt-1.5">
            {recoveredCount}
          </p>
        </div>
        <div className="apple-card apple-card-hover rounded-[20px] p-5">
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">Open Security Alerts</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${
              openAlertsCount > 0
                ? 'text-[#B91C1C] dark:text-[#FF6961]'
                : 'text-[#1D7A38] dark:text-[#30D158]'
            }`}
          >
            {openAlertsCount}
          </p>
        </div>
        <div className="apple-card apple-card-hover rounded-[20px] p-5">
          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">High-Risk / Disputed</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${
              (securityOverview?.summary.highRiskCount || 0) + disputedCount > 0
                ? 'text-[#B45309] dark:text-[#FFB340]'
                : 'text-[#1D7A38] dark:text-[#30D158]'
            }`}
          >
            {securityOverview?.summary.highRiskCount || 0} / {disputedCount}
          </p>
        </div>
      </div>

      {/* Primary Admin Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl">
        {(
          [
            {
              id: 'fraud',
              label: `Fraud Monitoring${openAlertsCount > 0 ? ` (${openAlertsCount})` : ''}`,
            },
            { id: 'reports', label: `Reports (${reports.length})` },
            { id: 'claims', label: `Claims (${claims.length})` },
            { id: 'matches', label: `AI Matches (${matches.length})` },
            { id: 'users', label: `Users (${users.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-[10px] transition-all whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: FRAUD MONITORING & SECURITY INTELLIGENCE */}
      {tab === 'fraud' ? (
        <div className="space-y-6">
          {/* Fraud Controls Header & Summary Strip */}
          <div className="apple-card rounded-[24px] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                  Behavioral Fraud Detection &amp; Rate-Limit Guard
                </h2>
                <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-0.5">
                  Detects repeated failed claims across unrelated items without penalizing first-time
                  genuine mistakes. Ordinary users never see internal risk scores.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyEditor((v) => !v)}
                className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                {showPolicyEditor ? 'Hide Policy Settings' : 'Configure Rate Limits'}
              </button>
            </div>

            {securityOverview && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                  <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">Monitored Accounts</p>
                  <p className="font-mono text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5">
                    {securityOverview.summary.totalMonitoredAccounts}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FFF2F2]/80 dark:bg-[#FF453A]/12">
                  <p className="text-[11px] text-[#B91C1C] dark:text-[#FF6961]">High Risk (65+)</p>
                  <p className="font-mono text-lg font-semibold text-[#B91C1C] dark:text-[#FF6961] mt-0.5">
                    {securityOverview.summary.highRiskCount}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#FFF5E6]/90 dark:bg-[#FF9F0A]/12">
                  <p className="text-[11px] text-[#B45309] dark:text-[#FFB340]">Medium Watchlist</p>
                  <p className="font-mono text-lg font-semibold text-[#B45309] dark:text-[#FFB340] mt-0.5">
                    {securityOverview.summary.mediumRiskCount}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                  <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">Active Cooldowns</p>
                  <p className="font-mono text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5">
                    {securityOverview.summary.activeRestrictionsCount}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#0071E3]/[0.07] dark:bg-[#0A84FF]/15">
                  <p className="text-[11px] text-[#0071E3] dark:text-[#0A84FF]">Pending Appeals</p>
                  <p className="font-mono text-lg font-semibold text-[#0071E3] dark:text-[#0A84FF] mt-0.5">
                    {securityOverview.summary.pendingReviewRequestsCount}
                  </p>
                </div>
              </div>
            )}

            {/* Admin-Configurable Rate-Limit & Risk Threshold Policy Form */}
            {showPolicyEditor && policyDraft && (
              <form
                onSubmit={handleSavePolicy}
                className="p-5 rounded-2xl bg-[#F5F5F7]/80 dark:bg-[#1C1C1F] border border-black/[0.06] dark:border-white/[0.08] space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Claim Rate Limiting &amp; Risk Thresholds
                  </h3>
                  <span className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                    Last updated by {policyDraft.updatedBy}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      { key: 'maxClaimsPerHour', label: 'Max Claims / Hour', min: 1, max: 20 },
                      { key: 'maxClaimsPer24Hours', label: 'Max Claims / 24h', min: 2, max: 50 },
                      {
                        key: 'failedClaimsBeforeExtraVerification',
                        label: 'Fails -> Extra Verify',
                        min: 1,
                        max: 10,
                      },
                      {
                        key: 'failedClaimsBeforeCooldown',
                        label: 'Fails -> Cooldown',
                        min: 2,
                        max: 15,
                      },
                      {
                        key: 'unrelatedCategoriesThreshold',
                        label: 'Unrelated Categories',
                        min: 2,
                        max: 8,
                      },
                      { key: 'cooldownMinutes', label: 'Cooldown (mins)', min: 5, max: 1440 },
                      { key: 'mediumRiskThreshold', label: 'Medium Risk Score', min: 20, max: 60 },
                      { key: 'highRiskThreshold', label: 'High Risk Score', min: 50, max: 95 },
                    ] as const
                  ).map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-medium text-[#86868B] dark:text-[#A1A1A6] mb-1">
                        {field.label}
                      </label>
                      <input
                        type="number"
                        min={field.min}
                        max={field.max}
                        value={policyDraft[field.key]}
                        onChange={(e) =>
                          setPolicyDraft({
                            ...policyDraft,
                            [field.key]: Number(e.target.value),
                          })
                        }
                        className="apple-input px-3 py-1.5 text-sm font-mono"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPolicyEditor(false)}
                    className="px-3.5 py-1.5 text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === 'policy'}
                    className="apple-btn px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer"
                  >
                    {busyId === 'policy' ? 'Saving...' : 'Save Security Policy'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Real-Time Security Alerts */}
          <div className="apple-card rounded-[24px] overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B45309] dark:text-[#FFB340]" />
                <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Real-Time Security Alerts ({visibleAlerts.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowResolvedAlerts((v) => !v)}
                className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer"
              >
                {showResolvedAlerts ? 'Show Open Only' : 'Include Resolved Alerts'}
              </button>
            </div>
            {visibleAlerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                No {showResolvedAlerts ? '' : 'open '}security alerts right now. Claim activity is
                operating normally.
              </div>
            ) : (
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.07]">
                {visibleAlerts.slice(0, 12).map((alert) => (
                  <div
                    key={alert.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded-md ${riskLevelClasses(
                            alert.severity
                          )}`}
                        >
                          {alert.severity}
                        </span>
                        <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {alert.title}
                        </p>
                        <span className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                          · {formatShortTime(alert.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#424245] dark:text-[#D1D1D6]">{alert.message}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedSecurityUid(alert.userId)}
                        className="apple-btn px-3 py-1.5 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] bg-[#0071E3]/10 dark:bg-[#0A84FF]/15 rounded-full cursor-pointer"
                      >
                        Inspect Account
                      </button>
                      {alert.status === 'open' ? (
                        <button
                          type="button"
                          disabled={busyId === alert.id}
                          onClick={() => handleResolveAlert(alert.id)}
                          className="apple-btn px-3 py-1.5 text-xs font-medium text-[#1D7A38] dark:text-[#30D158] bg-[#EBF8EE] dark:bg-[#30D158]/15 rounded-full cursor-pointer disabled:opacity-60"
                        >
                          Resolve
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                          Resolved
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Monitored Accounts + Account Security Inspector */}
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left Account List */}
            <div className="lg:col-span-5 apple-card rounded-[24px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Monitored Accounts ({filteredSecProfiles.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'HIGH', label: 'High Risk' },
                      { id: 'MEDIUM', label: 'Medium Risk' },
                      { id: 'appeals', label: 'Appeals' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRiskFilter(f.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg cursor-pointer transition-colors ${
                        riskFilter === f.id
                          ? 'bg-[#1D1D1F] dark:bg-[#F5F5F7] text-white dark:text-[#1D1D1F]'
                          : 'bg-[#F5F5F7] dark:bg-[#1C1C1F] text-[#86868B] dark:text-[#A1A1A6]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredSecProfiles.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                  No monitored claim profiles match this filter yet.
                </div>
              ) : (
                <div className="p-3 space-y-2 max-h-[540px] overflow-y-auto bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                  {filteredSecProfiles.map((p) => {
                    const selected = selectedSecurityProfile?.userId === p.userId;
                    return (
                      <button
                        key={p.userId}
                        type="button"
                        onClick={() => setSelectedSecurityUid(p.userId)}
                        className={`w-full text-left rounded-[16px] p-3.5 border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#0071E3]/[0.07] dark:bg-[#0A84FF]/15 border-[#0071E3]/30 dark:border-[#0A84FF]/40'
                            : 'bg-white dark:bg-[#1C1C1F] border-black/[0.06] dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                              {p.userName}
                            </p>
                            <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6] truncate">
                              {p.userEmail || p.userId}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded-md shrink-0 ${riskLevelClasses(
                              p.riskLevel
                            )}`}
                          >
                            {p.riskLevel} · {p.riskScore}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                          <span>
                            {p.unsuccessfulClaims} failed / {p.totalClaims} total
                          </span>
                          <span>·</span>
                          <span>{p.distinctCategories.length} cat.</span>
                          {p.restrictionStatus !== 'none' && (
                            <>
                              <span>·</span>
                              <span className="font-medium text-[#B45309] dark:text-[#FFB340] capitalize">
                                {p.restrictionStatus.replace('_', ' ')}
                              </span>
                            </>
                          )}
                          {p.reviewRequest?.status === 'pending' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#0071E3]/15 text-[#0071E3] dark:text-[#0A84FF] font-semibold">
                              Appeal
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Account Inspector */}
            <div className="lg:col-span-7 apple-card rounded-[24px] p-6 space-y-6">
              {!selectedSecurityProfile ? (
                <div className="py-16 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                  Select a monitored account to inspect claim behavior, risk indicators, and review
                  controls.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {selectedSecurityProfile.userName}
                        </h3>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${riskLevelClasses(
                            selectedSecurityProfile.riskLevel
                          )}`}
                        >
                          {selectedSecurityProfile.riskLevel} RISK
                        </span>
                      </div>
                      <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-0.5">
                        {selectedSecurityProfile.userEmail || selectedSecurityProfile.userId} ·
                        Status:{' '}
                        <span className="capitalize font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {selectedSecurityProfile.restrictionStatus.replace('_', ' ')}
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                        Behavioral Risk Score
                      </p>
                      <p className="font-mono text-2xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                        {selectedSecurityProfile.riskScore}
                        <span className="text-sm text-[#86868B] dark:text-[#A1A1A6]">/100</span>
                      </p>
                    </div>
                  </div>

                  {/* Behavioral Metrics Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">Total Claims</p>
                      <p className="font-mono text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {selectedSecurityProfile.totalClaims}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">Unsuccessful</p>
                      <p className="font-mono text-base font-semibold text-[#B91C1C] dark:text-[#FF6961]">
                        {selectedSecurityProfile.unsuccessfulClaims}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">Verified Returns</p>
                      <p className="font-mono text-base font-semibold text-[#1D7A38] dark:text-[#30D158]">
                        {selectedSecurityProfile.successfulClaims}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                      <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">1h / 24h Rate</p>
                      <p className="font-mono text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {selectedSecurityProfile.claimsLast1Hour} /{' '}
                        {selectedSecurityProfile.claimsLast24Hours}
                      </p>
                    </div>
                  </div>

                  {/* AI / Behavioral Assessment */}
                  <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] space-y-2">
                    <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Risk Assessment &amp; Behavioral Summary
                    </p>
                    <p className="text-xs text-[#1D1D1F] dark:text-[#E5E5EA] leading-relaxed">
                      {selectedSecurityProfile.aiPatternSummary ||
                        selectedSecurityProfile.riskExplanation}
                    </p>
                    {selectedSecurityProfile.riskIndicators.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        {selectedSecurityProfile.riskIndicators.map((ind) => (
                          <div
                            key={ind.code}
                            className="flex items-start justify-between gap-3 text-xs py-1.5 border-t border-black/[0.05] dark:border-white/[0.06]"
                          >
                            <div>
                              <p className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {ind.label}
                              </p>
                              <p className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                                {ind.detail}
                              </p>
                            </div>
                            <span
                              className={`font-mono text-[11px] font-semibold shrink-0 ${
                                ind.weight < 0
                                  ? 'text-[#1D7A38] dark:text-[#30D158]'
                                  : 'text-[#B45309] dark:text-[#FFB340]'
                              }`}
                            >
                              {ind.weight > 0 ? `+${ind.weight}` : ind.weight}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* User Fairness Review Appeal Box */}
                  {selectedSecurityProfile.reviewRequest && (
                    <div className="p-4 rounded-2xl bg-[#0071E3]/[0.06] dark:bg-[#0A84FF]/12 border border-[#0071E3]/20 dark:border-[#0A84FF]/25 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF]">
                          User Fairness Appeal ({selectedSecurityProfile.reviewRequest.status})
                        </p>
                        <span className="text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                          {formatShortTime(selectedSecurityProfile.reviewRequest.submittedAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#1D1D1F] dark:text-[#F5F5F7] leading-relaxed">
                        &ldquo;{selectedSecurityProfile.reviewRequest.reason}&rdquo;
                      </p>
                    </div>
                  )}

                  {/* Admin Review Controls */}
                  <div className="p-4 rounded-2xl border border-black/[0.07] dark:border-white/[0.09] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        Administrator Review Action
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#86868B] dark:text-[#A1A1A6]">
                        <Clock className="w-3 h-3" />
                        <span>Temp Restrict Duration:</span>
                        <select
                          value={restrictHours}
                          onChange={(e) => setRestrictHours(Number(e.target.value))}
                          className="bg-[#F5F5F7] dark:bg-[#1C1C1F] text-[#1D1D1F] dark:text-[#F5F5F7] rounded-lg px-2 py-0.5 text-xs border border-black/[0.08] dark:border-white/[0.1]"
                        >
                          <option value={24}>24 hours</option>
                          <option value={48}>48 hours</option>
                          <option value={72}>72 hours</option>
                        </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={400}
                      value={adminNotesDraft}
                      onChange={(e) => setAdminNotesDraft(e.target.value)}
                      placeholder="Optional audit note explaining your review decision..."
                      className="apple-input px-3.5 py-2 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === `sec_${selectedSecurityProfile.userId}`}
                        onClick={() =>
                          handleSecurityReviewAction(selectedSecurityProfile, 'clear_restore')
                        }
                        className="apple-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1D7A38] hover:bg-[#17642D] rounded-full cursor-pointer disabled:opacity-60"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Clear &amp; Restore Account
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `sec_${selectedSecurityProfile.userId}`}
                        onClick={() =>
                          handleSecurityReviewAction(
                            selectedSecurityProfile,
                            'require_extra_verification'
                          )
                        }
                        className="apple-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B45309] dark:text-[#FFB340] bg-[#FFF5E6] dark:bg-[#FF9F0A]/15 rounded-full cursor-pointer disabled:opacity-60"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Require Extra Verification
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `sec_${selectedSecurityProfile.userId}`}
                        onClick={() =>
                          handleSecurityReviewAction(selectedSecurityProfile, 'temporary_restrict')
                        }
                        className="apple-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] dark:text-[#FF6961] bg-[#FFF2F2] dark:bg-[#FF453A]/15 rounded-full cursor-pointer disabled:opacity-60"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Temporary Restrict ({restrictHours}h)
                      </button>
                    </div>
                  </div>

                  {/* Recent Verification Attempt History for Selected User */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold text-[#86868B] dark:text-[#A1A1A6]">
                      Verification &amp; Claim History ({selectedUserAttempts.length})
                    </h4>
                    <div className="overflow-x-auto rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F5F5F7]/70 dark:bg-[#1C1C1F] text-[#86868B] dark:text-[#A1A1A6] border-b border-black/[0.06] dark:border-white/[0.08]">
                            <th className="py-2.5 px-3">Found Item</th>
                            <th className="py-2.5 px-3">Category</th>
                            <th className="py-2.5 px-3">AI Score</th>
                            <th className="py-2.5 px-3">Outcome</th>
                            <th className="py-2.5 px-3">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                          {selectedUserAttempts.slice(0, 12).map((att) => (
                            <tr key={att.id}>
                              <td className="py-2.5 px-3 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {att.reportTitle}
                                {att.lowEffortGuess && (
                                  <span className="ml-1.5 text-[10px] text-[#B45309] dark:text-[#FFB340]">
                                    (Generic guess)
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-[#86868B] dark:text-[#A1A1A6]">
                                {att.reportCategory}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {att.aiScore}%
                              </td>
                              <td className="py-2.5 px-3 capitalize text-[#1D1D1F] dark:text-[#E5E5EA]">
                                {att.outcome.replace('_', ' ')}
                              </td>
                              <td className="py-2.5 px-3 text-[#86868B] dark:text-[#A1A1A6] whitespace-nowrap">
                                {formatShortTime(att.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Immutable Security Audit Trail */}
          <div className="apple-card rounded-[24px] overflow-hidden">
            <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#86868B] dark:text-[#A1A1A6]" />
              <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Security Audit Trail ({securityOverview?.auditLogs.length || 0})
              </h3>
            </div>
            {(securityOverview?.auditLogs.length || 0) === 0 ? (
              <div className="p-8 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                No security audit events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80 border-b border-black/[0.06] dark:border-white/[0.08] text-[#86868B] dark:text-[#A1A1A6]">
                      <th className="py-3 px-5">Action</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Summary</th>
                      <th className="py-3 px-5 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07]">
                    {(securityOverview?.auditLogs || []).slice(0, 20).map((log) => (
                      <tr key={log.id} className="apple-list-row">
                        <td className="py-3 px-5 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] capitalize whitespace-nowrap">
                          {log.action.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-4 text-[#86868B] dark:text-[#A1A1A6] whitespace-nowrap">
                          {log.actorEmail || log.actorRole}
                        </td>
                        <td className="py-3 px-4 text-[#424245] dark:text-[#D1D1D6]">
                          {log.summary}
                        </td>
                        <td className="py-3 px-5 text-right text-[#86868B] dark:text-[#A1A1A6] whitespace-nowrap">
                          {formatShortTime(log.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="apple-card rounded-[24px] overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-[#86868B] dark:text-[#A1A1A6]">
              Loading records...
            </div>
          ) : tab === 'reports' ? (
            <div>
              <div className="px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center gap-2 bg-[#F5F5F7]/40 dark:bg-[#1C1C1F]/60">
                {(
                  [
                    { id: 'all', label: `All (${reports.length})` },
                    { id: 'lost', label: `Lost (${reports.filter((r) => r.type === 'lost').length})` },
                    { id: 'found', label: `Found (${reports.filter((r) => r.type === 'found').length})` },
                    { id: 'returned', label: `Recovered (${recoveredCount})` },
                    {
                      id: 'flagged',
                      label: `Flagged/Removed (${
                        reports.filter((r) => r.status === 'flagged' || r.status === 'removed').length
                      })`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setReportFilter(f.id)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      reportFilter === f.id
                        ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-xs'
                        : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80">
                      <th className="py-3.5 px-5">Item</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4">Reporter</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-5 text-right">Moderation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
                    {filteredReports.map((r) => (
                      <tr key={r.id} className="apple-list-row">
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{r.title}</p>
                          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">
                            {r.category} · {r.campusZone}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] capitalize">
                          {r.type}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#86868B] dark:text-[#A1A1A6]">
                          {r.reporterName}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] capitalize">
                          {r.status.replace('_', ' ')}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                          {r.status !== 'open' && r.status !== 'returned' && (
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReportModeration(r.id, 'open')}
                              className="apple-btn px-3 py-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:bg-[#0071E3]/10 dark:hover:bg-[#0A84FF]/15 rounded-full cursor-pointer"
                            >
                              Restore
                            </button>
                          )}
                          {r.status !== 'flagged' && (
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReportModeration(r.id, 'flagged')}
                              className="apple-btn inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-[#B45309] dark:text-[#FFB340] hover:bg-[#FFF5E6] dark:hover:bg-[#FF9F0A]/15 rounded-full cursor-pointer"
                            >
                              <Flag className="w-3 h-3 btn-icon" />
                              Flag
                            </button>
                          )}
                          {r.status !== 'removed' && (
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReportModeration(r.id, 'removed')}
                              className="apple-btn inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-[#B91C1C] dark:text-[#FF6961] hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15 rounded-full cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3 btn-icon" />
                              Remove
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'claims' ? (
            <div>
              <div className="px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center gap-2 bg-[#F5F5F7]/40 dark:bg-[#1C1C1F]/60">
                {(
                  [
                    { id: 'all', label: `All (${claims.length})` },
                    { id: 'disputed', label: `Disputed (${disputedCount})` },
                    {
                      id: 'review',
                      label: `Under Review (${
                        claims.filter((c) => c.status === 'pending' || c.status === 'under_verification')
                          .length
                      })`,
                    },
                    {
                      id: 'returned',
                      label: `Returned (${claims.filter((c) => c.status === 'returned').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setClaimFilter(f.id)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      claimFilter === f.id
                        ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-xs'
                        : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80">
                      <th className="py-3.5 px-5">Item &amp; Parties</th>
                      <th className="py-3.5 px-4">AI Score</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-5 text-right">Resolution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
                    {filteredClaims.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-8 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                          No claims matching this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredClaims.map((c) => (
                        <tr key={c.id} className="apple-list-row">
                          <td className="py-3.5 px-5">
                            <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {c.reportTitle}
                            </p>
                            <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">
                              Claimant: {c.claimantName} · Finder: {c.finderName}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
                            {c.aiVerificationScore}%
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] capitalize">
                            {c.status.replace('_', ' ')}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleClaimAction(c, 'approved')}
                              className="apple-btn px-3 py-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:bg-[#0071E3]/10 dark:hover:bg-[#0A84FF]/15 rounded-full cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleClaimAction(c, 'returned')}
                              className="apple-btn px-3 py-1 text-xs font-medium text-[#1D7A38] dark:text-[#30D158] hover:bg-[#EBF8EE] dark:hover:bg-[#30D158]/15 rounded-full cursor-pointer"
                            >
                              Returned
                            </button>
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() => handleClaimAction(c, 'rejected')}
                              className="apple-btn px-3 py-1 text-xs font-medium text-[#B91C1C] dark:text-[#FF6961] hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15 rounded-full cursor-pointer"
                            >
                              Reject
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'matches' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80">
                    <th className="py-3.5 px-5">Matched Pair</th>
                    <th className="py-3.5 px-4">Confidence</th>
                    <th className="py-3.5 px-4">Visual / Text / Loc</th>
                    <th className="py-3.5 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
                  {matches.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                        No AI matches recorded yet.
                      </td>
                    </tr>
                  ) : (
                    matches.map((m) => (
                      <tr key={m.id} className="apple-list-row">
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {m.lostReportTitle} ↔ {m.foundReportTitle}
                          </p>
                          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] line-clamp-1">
                            {m.reasoning}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
                          {m.confidenceScore}%
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-[#86868B] dark:text-[#A1A1A6] tabular-nums">
                          {m.visualScore}% / {m.textScore}% / {m.locationTimeScore}%
                        </td>
                        <td className="py-3.5 px-5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] capitalize">
                          {m.status.replace('_', ' ')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/80">
                    <th className="py-3.5 px-5">Member</th>
                    <th className="py-3.5 px-4">Role &amp; Organization</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.07] text-sm">
                  {users.map((u) => (
                    <tr key={u.uid} className="apple-list-row">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">{u.email}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#86868B] dark:text-[#A1A1A6] capitalize">
                        {u.campusRole} · {u.organization}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            u.status === 'active'
                              ? 'text-[#1D7A38] dark:text-[#30D158]'
                              : 'text-[#B91C1C] dark:text-[#FF6961]'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {u.uid !== profile?.uid && (
                          <button
                            type="button"
                            disabled={busyId === u.uid}
                            onClick={() =>
                              handleUserStatus(
                                u.uid,
                                u.status === 'active' ? 'suspended' : 'active'
                              )
                            }
                            className={`apple-btn px-3 py-1 text-xs font-medium rounded-full cursor-pointer ${
                              u.status === 'active'
                                ? 'text-[#B91C1C] dark:text-[#FF6961] hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15'
                                : 'text-[#1D7A38] dark:text-[#30D158] hover:bg-[#EBF8EE] dark:hover:bg-[#30D158]/15'
                            }`}
                          >
                            {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
