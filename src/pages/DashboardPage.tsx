import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  Search,
  Sparkles,
  Bell,
  ArrowRight,
  Database,
  CheckCircle2,
  ShieldCheck,
  History,
} from 'lucide-react';
import type {
  AppNotification,
  AppPage,
  ClaimRecord,
  ItemMatch,
  ItemReport,
  UserProfile,
} from '../types';
import { APPLE_EASE, MagneticButton, MagneticTiltCard } from '../components/MotionPrimitives';
import { LiveRecoveryTracker } from '../components/LiveRecoveryTracker';
import { computeLiveRecoveryItem } from '../lib/recoveryTracking';

interface DashboardPageProps {
  profile: UserProfile | null;
  myReports: ItemReport[];
  publicReports: ItemReport[];
  matches: ItemMatch[];
  claims: ClaimRecord[];
  notifications: AppNotification[];
  demoSeeded: boolean;
  onNavigate: (page: AppPage) => void;
  onSelectReport: (report: ItemReport) => void;
  onSelectMatch: (match: ItemMatch) => void;
  onSelectClaim: (claim: ClaimRecord) => void;
  onOpenNotification: (notif: AppNotification) => void;
  onSeedDemo: () => Promise<void>;
}

export function DashboardPage({
  profile,
  myReports,
  publicReports,
  matches,
  claims,
  notifications,
  demoSeeded,
  onNavigate,
  onSelectReport,
  onSelectMatch,
  onSelectClaim,
  onOpenNotification,
  onSeedDemo,
}: DashboardPageProps) {
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  const uid = profile?.uid || '';
  const myLostReports = myReports.filter((r) => r.type === 'lost');
  const myFoundReports = myReports.filter((r) => r.type === 'found');
  const activeMatches = matches.filter((m) => m.status !== 'dismissed');

  // Role-separated views for Owner vs Finder activity on the same account
  const ownerMatches = activeMatches.filter((m) => m.lostOwnerId === uid);
  const finderClaimsToReview = claims.filter(
    (c) => c.finderId === uid && c.claimantId !== uid
  );
  const ownerSubmittedClaims = claims.filter((c) => c.claimantId === uid);

  const hasLostActivity =
    myLostReports.length > 0 || ownerMatches.length > 0 || ownerSubmittedClaims.length > 0;
  const hasFoundActivity = myFoundReports.length > 0 || finderClaimsToReview.length > 0;

  const returnedIds = new Set<string>();
  claims.filter((c) => c.status === 'returned').forEach((c) => returnedIds.add(c.reportId));
  myReports.filter((r) => r.status === 'returned').forEach((r) => returnedIds.add(r.id));
  const returnedCount = returnedIds.size;

  const recoveredHistory = myReports
    .map((r) => computeLiveRecoveryItem(r, matches, claims))
    .filter((item) => item.stage.key === 'returned');

  const handleSeed = async () => {
    setSeeding(true);
    setSeedMessage('');
    try {
      await onSeedDemo();
      setSeedMessage('Sample campus items and library laptop AI match are ready to explore.');
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Failed to load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Personalized Welcome */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D] mb-1">
            {profile?.organization || 'University Campus'}
            {hasLostActivity && hasFoundActivity
              ? ' · Owner & Finder Activity'
              : hasFoundActivity
              ? ' · Finder Activity'
              : hasLostActivity
              ? ' · Owner Activity'
              : ''}
          </p>
          <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            Good to see you, {profile?.displayName?.split(' ')[0] || 'there'}.
          </h1>
        </div>

        <MagneticButton
          onClick={() => onNavigate('search')}
          className="apple-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] border border-transparent dark:border-white/[0.08] rounded-full self-start md:self-auto whitespace-nowrap cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-[#86868B] dark:text-[#98989D] btn-icon" />
          Search Found Items ({publicReports.filter((r) => r.type === 'found').length})
        </MagneticButton>
      </div>

      {/* Two Primary Role-Separated Actions: I LOST SOMETHING vs I FOUND SOMETHING */}
      <div className="grid md:grid-cols-2 gap-4 items-stretch">
        <MagneticTiltCard className="apple-card rounded-[24px] p-6 sm:p-7 gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] mb-2">
              <AlertCircle className="w-4 h-4" />
              Owner Action
            </div>
            <h2 className="text-xl font-semibold tracking-[-0.014em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              I Lost Something
            </h2>
            <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1.5 leading-relaxed">
              Report your missing item for automated AI matching, or search belongings already
              turned in by finders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-4">
            <MagneticButton
              onClick={() => onNavigate('report-lost')}
              className="apple-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[13.5px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap cursor-pointer"
            >
              Report Lost Item
              <ArrowRight className="w-4 h-4 btn-arrow" />
            </MagneticButton>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full whitespace-nowrap cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[#86868B] dark:text-[#98989D] btn-icon" />
              Search Found Items
            </button>
          </div>
        </MagneticTiltCard>

        <MagneticTiltCard className="apple-card rounded-[24px] p-6 sm:p-7 gap-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-2">
              <Camera className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
              Finder Action
            </div>
            <h2 className="text-xl font-semibold tracking-[-0.014em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              I Found Something
            </h2>
            <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1.5 leading-relaxed">
              Found someone else&apos;s belonging? Upload a photograph and location so Retrace AI
              can verify and notify the true owner.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-4">
            <MagneticButton
              onClick={() => onNavigate('report-found')}
              className="apple-btn-dark inline-flex items-center gap-2 px-5 py-2.5 text-[13.5px] font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-4 h-4 btn-icon" />
              Submit Found Item
            </MagneticButton>
            {finderClaimsToReview.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('claim-verify')}
                className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium text-[#0071E3] dark:text-[#0A84FF] bg-[#0071E3]/[0.08] dark:bg-[#0A84FF]/15 hover:bg-[#0071E3]/[0.14] dark:hover:bg-[#0A84FF]/25 rounded-full whitespace-nowrap cursor-pointer"
              >
                Review Incoming Claims ({finderClaimsToReview.length})
              </button>
            )}
          </div>
        </MagneticTiltCard>
      </div>

      {/* One-Click Demo Campus Seeder (Shown only before initial seeding) */}
      {!demoSeeded && publicReports.length === 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: APPLE_EASE }}
          className="apple-card-dark-hover rounded-[22px] bg-[#1D1D1F] dark:bg-[#1C1C1F] text-white p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
        >
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#64B5F6] mb-1">
              Interactive Demonstration Ready
            </p>
            <p className="text-sm text-white/80 leading-relaxed">
              Load 6 realistic campus lost-and-found items with photographs—including the 94%
              Central Library laptop AI match—to test the full recovery workflow immediately.
            </p>
          </div>
          <MagneticButton
            disabled={seeding}
            onClick={handleSeed}
            className="apple-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-[13.5px] font-medium text-[#1D1D1F] bg-white hover:bg-[#F5F5F7] rounded-full whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <Database className="w-4 h-4 btn-icon" />
            {seeding ? 'Loading Sample Data...' : 'Load Sample Campus Data'}
          </MagneticButton>
        </motion.div>
      )}

      {seedMessage && (
        <div className="p-4 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-sm text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {/* 4-Card Apple Overview Bento */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('my-reports')}
          className="text-left apple-card apple-card-hover rounded-[20px] p-5 cursor-pointer"
        >
          <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D]">My Lost Reports</p>
          <p className="font-mono text-3xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-2">
            {myLostReports.length}
          </p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5">
            Items you are searching for
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('my-reports')}
          className="text-left apple-card apple-card-hover rounded-[20px] p-5 cursor-pointer"
        >
          <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D]">My Found Reports</p>
          <p className="font-mono text-3xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-2">
            {myFoundReports.length}
          </p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5">Items you turned in</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('matches')}
          className="text-left apple-card apple-card-hover rounded-[20px] p-5 cursor-pointer"
        >
          <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D]">Potential Matches</p>
          <p className="font-mono text-3xl font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums mt-2">
            {activeMatches.length}
          </p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5">
            Ranked by AI confidence
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('claim-verify')}
          className="text-left apple-card apple-card-hover rounded-[20px] p-5 cursor-pointer"
        >
          <p className="text-xs font-medium text-[#86868B] dark:text-[#98989D]">Recovery History</p>
          <p className="font-mono text-3xl font-semibold text-[#1D7A38] dark:text-[#30D158] tabular-nums mt-2">
            {returnedCount}
          </p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-1.5">
            {claims.length} total claim{claims.length === 1 ? '' : 's'}
          </p>
        </button>
      </div>

      {/* Live Recovery Tracking Section (7-Stage Real-Time Progress) */}
      <LiveRecoveryTracker
        reports={myReports}
        matches={matches}
        claims={claims}
        onSelectReport={onSelectReport}
        onSelectMatch={onSelectMatch}
        onSelectClaim={onSelectClaim}
        onNavigate={onNavigate}
        compact={true}
      />

      {/* Role-Adaptive Main Content Split */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          {(hasLostActivity || activeMatches.length > 0 || !hasFoundActivity) && (
            <div className="apple-card rounded-[22px] overflow-hidden">
              <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Potential AI Matches
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('matches')}
                  className="apple-link text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  See all
                  <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
                </button>
              </div>

              {activeMatches.length === 0 ? (
                <div className="p-9 text-center">
                  <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
                    No potential matches yet
                  </p>
                  <p className="text-xs text-[#86868B] dark:text-[#98989D] max-w-sm mx-auto mb-5 leading-relaxed">
                    When you report a lost item or a finder logs a matching belonging, Retrace AI
                    ranks candidates here automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('search')}
                    className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5 text-[#86868B] dark:text-[#98989D] btn-icon" />
                    Search Found Items
                  </button>
                </div>
              ) : (
                <div className="p-4 space-y-2.5 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                  {activeMatches.slice(0, 4).map((m) => {
                    const isOwnerOfLost = m.lostOwnerId === uid;
                    return (
                      <div
                        key={m.id}
                        className="apple-card apple-card-subtle-hover rounded-[16px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-[#86868B] dark:text-[#98989D] mb-1">
                            <span className="font-mono font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
                              {m.confidenceScore}% Match
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {isOwnerOfLost ? 'For Your Lost Item' : 'For Your Found Submission'}
                            </span>
                          </div>
                          <p className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                            {m.foundReportTitle}
                          </p>
                          <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] line-clamp-2 mt-1 leading-relaxed">
                            {m.reasoning}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            isOwnerOfLost ? onSelectMatch(m) : onNavigate('matches')
                          }
                          className="apple-btn apple-btn-dark px-4 py-2 text-xs font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isOwnerOfLost ? 'Verify & Claim' : 'View Match'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {hasFoundActivity && (
            <div className="apple-card rounded-[22px] overflow-hidden">
              <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    My Found Submissions ({myFoundReports.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('my-reports')}
                  className="apple-link text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Manage
                  <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
                </button>
              </div>
              <div className="p-4 space-y-2.5 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                {myFoundReports.slice(0, 4).map((rep) => {
                  const incomingClaim = finderClaimsToReview.find((c) => c.reportId === rep.id);
                  return (
                    <div
                      key={rep.id}
                      className="apple-card apple-card-subtle-hover rounded-[16px] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          {rep.title}
                        </p>
                        <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                          {rep.campusZone || rep.location} ·{' '}
                          <span className="capitalize">{rep.status.replace('_', ' ')}</span>
                        </p>
                      </div>
                      {incomingClaim ? (
                        <button
                          type="button"
                          onClick={() => onSelectClaim(incomingClaim)}
                          className="apple-btn apple-btn-primary px-3.5 py-1.5 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap cursor-pointer"
                        >
                          Review Claim
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectReport(rep)}
                          className="apple-btn apple-btn-secondary px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full whitespace-nowrap cursor-pointer"
                        >
                          View
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {recoveredHistory.length > 0 && (
            <div className="apple-card rounded-[22px] overflow-hidden">
              <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#1D7A38] dark:text-[#30D158]" />
                  <h2 className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Recovery History
                  </h2>
                </div>
                <span className="text-xs font-mono font-semibold text-[#1D7A38] dark:text-[#30D158] tabular-nums">
                  {recoveredHistory.length} Returned
                </span>
              </div>
              <div className="p-4 space-y-2.5 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                {recoveredHistory.slice(0, 3).map((item) => (
                  <div
                    key={item.report.id}
                    className="apple-card apple-card-subtle-hover rounded-[16px] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                        {item.report.title}
                      </p>
                      <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                        {item.userRole === 'finder' ? 'Returned as Finder' : 'Recovered as Owner'} ·{' '}
                        {item.report.campusZone || item.report.location}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#1D7A38] dark:text-[#30D158] shrink-0">
                      Returned
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="apple-card rounded-[22px] overflow-hidden">
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#86868B] dark:text-[#98989D]" />
                <h2 className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Recent Notifications
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="apple-link text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer"
              >
                All alerts
              </button>
            </div>
            {notifications.length === 0 ? (
              <div className="p-7 text-center text-xs text-[#86868B] dark:text-[#98989D]">
                AI match alerts, incoming claim requests, and handoff updates will appear here.
              </div>
            ) : (
              <div className="p-3.5 space-y-2.5 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                {notifications.slice(0, 4).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onOpenNotification(n)}
                    className="w-full text-left apple-card apple-card-subtle-hover rounded-[15px] p-3.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <p className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                        {n.title}
                      </p>
                      {!n.isRead && (
                        <span className="text-[11px] font-medium text-[#0071E3] dark:text-[#0A84FF] shrink-0">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] line-clamp-2">
                      {n.message}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="apple-card rounded-[22px] overflow-hidden">
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#86868B] dark:text-[#98989D]" />
                <h2 className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {finderClaimsToReview.length > 0 && ownerSubmittedClaims.length === 0
                    ? 'Incoming Claims to Review'
                    : 'My Claims & Reviews'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('claim-verify')}
                className="apple-link text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {claims.length === 0 ? (
              <div className="p-7 text-center text-xs text-[#86868B] dark:text-[#98989D]">
                No active claims yet. Owners can claim matched or found items; finders review
                incoming claims here.
              </div>
            ) : (
              <div className="p-3.5 space-y-2.5 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                {claims.slice(0, 4).map((c) => {
                  const isFinderSide = c.finderId === uid && c.claimantId !== uid;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClaim(c)}
                      className="group w-full text-left apple-card apple-card-subtle-hover rounded-[15px] p-3.5 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors truncate">
                          {c.reportTitle}
                        </p>
                        <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5 capitalize">
                          {isFinderSide ? 'Finder Review' : 'Your Claim'} ·{' '}
                          {c.status.replace('_', ' ')} ·{' '}
                          <span className="font-mono tabular-nums">{c.aiVerificationScore}%</span>
                        </p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#86868B] dark:text-[#98989D] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] group-hover:translate-x-0.5 transition-all duration-300 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
