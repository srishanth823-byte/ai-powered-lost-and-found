import React from 'react';
import { ArrowLeft, ShieldCheck, Lock, Sparkles, MapPin, Calendar } from 'lucide-react';
import type { AppPage, ClaimRecord, ItemMatch, ItemReport } from '../types';
import { ItemImage } from '../components/ItemImage';
import { MagneticButton, MagneticTiltCard } from '../components/MotionPrimitives';
import { ThemeToggle } from '../components/ThemeToggle';
import { LIVE_RECOVERY_STAGES, computeLiveRecoveryItem } from '../lib/recoveryTracking';

interface ItemDetailsPageProps {
  report: ItemReport | null;
  isAuthenticated: boolean;
  currentUserId?: string;
  matches?: ItemMatch[];
  claims?: ClaimRecord[];
  onBack: () => void;
  onStartClaim: (report: ItemReport) => void;
  onNavigate: (page: AppPage) => void;
}

export function ItemDetailsPage({
  report,
  isAuthenticated,
  currentUserId,
  matches = [],
  claims = [],
  onBack,
  onStartClaim,
  onNavigate,
}: ItemDetailsPageProps) {
  if (!report) {
    return (
      <div className="apple-card rounded-[24px] p-12 text-center">
        <p className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-3">
          No item selected
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] rounded-full cursor-pointer"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const liveRecovery = computeLiveRecoveryItem(report, matches, claims);
  const isReporterSelf = Boolean(currentUserId && report.reporterId === currentUserId);

  const inner = (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="apple-link inline-flex items-center gap-1.5 text-sm font-medium text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 btn-arrow-left" />
        Back to Search Found Items
      </button>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6">
          <MagneticTiltCard className="apple-card rounded-[26px] overflow-hidden">
            <div className="aspect-[4/3] w-full bg-[#F5F5F7] dark:bg-[#1C1C1F] overflow-hidden apple-img-container">
              <ItemImage
                src={report.imageUrl}
                alt={report.title}
                category={report.category}
                className="w-full h-full apple-img-zoom"
              />
            </div>
            {report.aiSummary && (
              <div className="p-6 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F5F5F7]/60 dark:bg-[#1C1C1F]/70">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] mb-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Visual Summary
                </div>
                <p className="text-xs text-[#1D1D1F] dark:text-[#F5F5F7] leading-relaxed">
                  {report.aiSummary}
                </p>
                {report.aiTags && report.aiTags.length > 0 && (
                  <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-2.5">
                    {report.aiTags.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </MagneticTiltCard>
        </div>

        <div className="lg:col-span-6 apple-card rounded-[26px] p-7 sm:p-9 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#86868B] dark:text-[#98989D] mb-2">
              <span
                className={`font-semibold ${
                  report.type === 'found'
                    ? 'text-[#0071E3] dark:text-[#0A84FF]'
                    : 'text-[#D97706] dark:text-[#FF9F0A]'
                }`}
              >
                {report.type === 'found' ? 'Found by Finder' : 'Reported Lost by Owner'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{report.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {liveRecovery.stage.label}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              {report.title}
            </h1>
          </div>

          {/* Compact 7-Stage Live Recovery Progress */}
          <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Live Recovery Status: {liveRecovery.stage.label}
              </span>
              <span className="text-[#86868B] dark:text-[#98989D]">{liveRecovery.stage.meaning}</span>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {LIVE_RECOVERY_STAGES.map((step, idx) => (
                <div
                  key={step.key}
                  title={`${step.label}: ${step.meaning}`}
                  className={`h-1.5 rounded-full ${
                    idx <= liveRecovery.stageIndex
                      ? liveRecovery.stage.key === 'returned'
                        ? 'bg-[#34C759] dark:bg-[#30D158]'
                        : 'bg-[#0071E3] dark:bg-[#0A84FF]'
                      : 'bg-[#D2D2D7] dark:bg-white/[0.14]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 py-5 border-y border-black/[0.06] dark:border-white/[0.08] text-sm">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#86868B] dark:text-[#98989D] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-[#86868B] dark:text-[#98989D]">Location</p>
                <p className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5">
                  {report.location}
                </p>
                <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                  {report.campusZone}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-[#86868B] dark:text-[#98989D] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-[#86868B] dark:text-[#98989D]">
                  {report.type === 'found' ? 'Found On' : 'Last Seen'}
                </p>
                <p className="font-mono text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums mt-0.5">
                  {report.eventDate} · {report.eventTime}
                </p>
                <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
                  {report.type === 'found' ? 'Turned in by' : 'Reported by'} {report.reporterName}
                </p>
              </div>
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-[#86868B] dark:text-[#98989D] mb-2">
              Description
            </h2>
            <p className="text-sm text-[#1D1D1F] dark:text-[#F5F5F7] leading-relaxed whitespace-pre-line">
              {report.description}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-xs text-[#86868B] dark:text-[#A1A1A6] leading-relaxed flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
            <span>
              Identifying marks and personal contact information stay hidden. Owners must pass
              ownership verification and finder approval before handoff details are shared.
            </span>
          </div>

          {liveRecovery.stage.key === 'returned' ? (
            <div className="p-4 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-sm font-medium text-[#1D7A38] dark:text-[#30D158]">
              This item has been verified and returned to its rightful owner.
            </div>
          ) : report.type === 'found' ? (
            isReporterSelf && !report.isSample ? (
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-sm text-[#1D1D1F] dark:text-[#F5F5F7] flex flex-wrap items-center justify-between gap-3">
                <span>
                  This is your found submission. Monitor incoming claims or review AI matches below.
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('claim-verify')}
                  className="apple-btn apple-btn-secondary px-4 py-1.5 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] bg-white dark:bg-[#252528] rounded-full border border-black/[0.06] dark:border-white/[0.1] whitespace-nowrap cursor-pointer"
                >
                  Review Incoming Claims
                </button>
              </div>
            ) : (
              <MagneticButton
                onClick={() => {
                  if (!isAuthenticated) {
                    onNavigate('login');
                  } else {
                    onStartClaim(report);
                  }
                }}
                className="apple-btn-primary w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 btn-icon" />
                {isAuthenticated
                  ? 'This Is Mine — Verify Ownership & Claim'
                  : 'Sign In to Claim & Verify Ownership'}
              </MagneticButton>
            )
          ) : isReporterSelf ? (
            <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-sm text-[#1D1D1F] dark:text-[#F5F5F7] flex flex-wrap items-center justify-between gap-3">
              <span>
                This is your lost report. Retrace AI is actively scanning turned-in belongings.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('matches')}
                className="apple-btn apple-btn-secondary px-4 py-1.5 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] bg-white dark:bg-[#252528] rounded-full border border-black/[0.06] dark:border-white/[0.1] whitespace-nowrap cursor-pointer"
              >
                View Potential Matches
              </button>
            </div>
          ) : (
            <MagneticButton
              onClick={() => onNavigate(isAuthenticated ? 'report-found' : 'login')}
              className="apple-btn-dark w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full cursor-pointer"
            >
              I Found This Item — Submit Found Report
            </MagneticButton>
          )}
        </div>
      </div>
    </div>
  );

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#0B0B0D]">
        <header className="sticky top-0 z-20 bg-white/80 dark:bg-[#0B0B0D]/80 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="max-w-[1160px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="text-[19px] font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-[#0071E3] dark:hover:text-[#0A84FF] transition-colors cursor-pointer"
            >
              Retrace
            </button>
            <div className="flex items-center gap-2.5 shrink-0">
              <ThemeToggle />
              <MagneticButton
                onClick={() => onNavigate('login')}
                className="apple-btn-primary px-4 py-1.5 text-[13px] font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
              >
                Sign In
              </MagneticButton>
            </div>
          </div>
        </header>
        <main className="max-w-[1160px] mx-auto px-6 py-10">{inner}</main>
      </div>
    );
  }

  return inner;
}
