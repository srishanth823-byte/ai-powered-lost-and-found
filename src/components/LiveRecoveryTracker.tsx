import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles, ShieldCheck, Search } from 'lucide-react';
import type { AppPage, ClaimRecord, ItemMatch, ItemReport } from '../types';
import {
  LIVE_RECOVERY_STAGES,
  computeLiveRecoveryItem,
  type LiveRecoveryItem,
} from '../lib/recoveryTracking';
import { ItemImage } from './ItemImage';

interface LiveRecoveryTrackerProps {
  reports: ItemReport[];
  matches: ItemMatch[];
  claims: ClaimRecord[];
  onSelectReport: (report: ItemReport) => void;
  onSelectMatch: (match: ItemMatch) => void;
  onSelectClaim: (claim: ClaimRecord) => void;
  onNavigate: (page: AppPage) => void;
  compact?: boolean;
}

export function LiveRecoveryTracker({
  reports,
  matches,
  claims,
  onSelectReport,
  onSelectMatch,
  onSelectClaim,
  onNavigate,
  compact = false,
}: LiveRecoveryTrackerProps) {
  const [filter, setFilter] = useState<'all' | 'lost' | 'found' | 'returned'>('all');

  const trackedItems = useMemo<LiveRecoveryItem[]>(() => {
    return reports
      .map((rep) => computeLiveRecoveryItem(rep, matches, claims))
      .filter((item) => {
        if (filter === 'lost') return item.report.type === 'lost';
        if (filter === 'found') return item.report.type === 'found';
        if (filter === 'returned') return item.stage.key === 'returned';
        return true;
      });
  }, [reports, matches, claims, filter]);

  const visibleItems = compact ? trackedItems.slice(0, 5) : trackedItems;

  return (
    <section className="apple-card rounded-[24px] overflow-hidden">
      <div className="px-6 py-5 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.014em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            Live Recovery Tracking
          </h2>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] mt-0.5">
            Real-time progress for every lost and found report, from intake to verified return.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-[#F5F5F7] dark:bg-[#252528] rounded-xl self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'lost', label: 'Lost' },
              { id: 'found', label: 'Found' },
              { id: 'returned', label: 'Returned' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 text-xs font-semibold rounded-[9px] transition-all cursor-pointer ${
                filter === tab.id
                  ? 'bg-white dark:bg-[#161618] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#98989D] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Stage Legend Reference */}
      <div className="px-6 py-3 bg-[#F5F5F7]/65 dark:bg-[#1C1C1F]/70 border-b border-black/[0.05] dark:border-white/[0.07] overflow-x-auto">
        <div className="flex items-center gap-4 text-[11px] text-[#86868B] dark:text-[#98989D] whitespace-nowrap">
          {LIVE_RECOVERY_STAGES.map((stage, idx) => (
            <span key={stage.key} className="inline-flex items-center gap-1.5">
              <span className="font-mono font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">{idx + 1}.</span>
              <span>{stage.label}</span>
            </span>
          ))}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
            {reports.length === 0
              ? 'No items being tracked yet'
              : 'No items in this status view'}
          </p>
          <p className="text-xs text-[#86868B] dark:text-[#98989D] max-w-md mx-auto mb-5 leading-relaxed">
            Report a missing belonging or submit an item you found to track AI matching,
            verification, and return progress live.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="apple-btn apple-btn-primary px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
            >
              I Lost Something
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="apple-btn apple-btn-secondary px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full cursor-pointer"
            >
              I Found Something
            </button>
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-3 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
          {visibleItems.map((item) => {
            const { report, userRole, stageIndex, stage, linkedMatch, linkedClaim } = item;
            const isReturned = stage.key === 'returned';

            return (
              <div
                key={report.id}
                className="group apple-card apple-card-hover rounded-[18px] p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectReport(report)}
                      className="apple-img-container w-14 h-11 rounded-xl overflow-hidden bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-black/[0.06] dark:border-white/[0.08] shrink-0 cursor-pointer"
                    >
                      <ItemImage
                        src={report.imageUrl}
                        alt={report.title}
                        category={report.category}
                        className="w-full h-full apple-img-zoom"
                      />
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#86868B] dark:text-[#98989D]">
                        <span
                          className={`font-semibold ${
                            userRole === 'finder'
                              ? 'text-[#0071E3] dark:text-[#0A84FF]'
                              : 'text-[#D97706] dark:text-[#FF9F0A]'
                          }`}
                        >
                          {userRole === 'finder' ? 'Found by You' : 'Lost by You'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{report.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{report.campusZone || report.location}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectReport(report)}
                        className="text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] group-hover:text-[#0071E3] dark:group-hover:text-[#0A84FF] transition-colors truncate block max-w-full text-left cursor-pointer mt-0.5"
                      >
                        {report.title}
                      </button>
                    </div>
                  </div>

                  {/* Contextual Action CTA */}
                  <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                    <div className="text-left sm:text-right">
                      <p
                        className={`text-xs font-semibold ${
                          item.isFlaggedOrRemoved
                            ? 'text-[#B91C1C] dark:text-[#FF6961]'
                            : isReturned
                            ? 'text-[#1D7A38] dark:text-[#30D158]'
                            : stageIndex >= 2
                            ? 'text-[#0071E3] dark:text-[#0A84FF]'
                            : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                        }`}
                      >
                        {item.isFlaggedOrRemoved
                          ? report.status.replace('_', ' ')
                          : stage.label}
                      </p>
                      <p className="text-[11px] text-[#86868B] dark:text-[#98989D]">
                        {item.isFlaggedOrRemoved ? 'Under admin moderation' : stage.meaning}
                      </p>
                    </div>

                    {linkedClaim && linkedClaim.status !== 'rejected' ? (
                      <button
                        type="button"
                        onClick={() => onSelectClaim(linkedClaim)}
                        className="apple-btn apple-btn-dark inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white dark:text-[#1D1D1F] bg-[#1D1D1F] dark:bg-[#F5F5F7] hover:bg-black dark:hover:bg-white rounded-full whitespace-nowrap cursor-pointer"
                      >
                        {isReturned ? (
                          <CheckCircle2 className="w-3.5 h-3.5 btn-icon" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 btn-icon" />
                        )}
                        {userRole === 'finder' && !isReturned
                          ? 'Review Claim'
                          : isReturned
                          ? 'View Receipt'
                          : 'Open Claim'}
                      </button>
                    ) : linkedMatch ? (
                      <button
                        type="button"
                        onClick={() =>
                          userRole === 'owner'
                            ? onSelectMatch(linkedMatch)
                            : onNavigate('matches')
                        }
                        className="apple-btn apple-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 btn-icon" />
                        {userRole === 'owner'
                          ? `Claim (${linkedMatch.confidenceScore}%)`
                          : `Match (${linkedMatch.confidenceScore}%)`}
                      </button>
                    ) : userRole === 'owner' ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('search')}
                        className="apple-btn apple-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full whitespace-nowrap cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5 btn-icon" />
                        Search Found
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectReport(report)}
                        className="apple-btn apple-btn-secondary inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] rounded-full whitespace-nowrap cursor-pointer"
                      >
                        Details
                        <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 7-Stage Segmented Progress Track */}
                <div className="grid grid-cols-7 gap-1.5 pt-1" role="list" aria-label="Recovery progress stages">
                  {LIVE_RECOVERY_STAGES.map((step, idx) => {
                    const reached = idx <= stageIndex;
                    const isCurrent = idx === stageIndex;
                    return (
                      <div key={step.key} role="listitem" className="space-y-1.5 min-w-0">
                        <div
                          className={`h-1.5 rounded-full transition-all duration-300 ${
                            reached
                              ? isReturned
                                ? 'bg-[#34C759] dark:bg-[#30D158]'
                                : 'bg-[#0071E3] dark:bg-[#0A84FF]'
                              : 'bg-[#E5E5EA] dark:bg-white/[0.12]'
                          }`}
                        />
                        <p
                          className={`text-[10.5px] truncate ${
                            isCurrent
                              ? 'font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]'
                              : reached
                              ? 'font-medium text-[#86868B] dark:text-[#A1A1A6]'
                              : 'text-[#AEAEB2] dark:text-[#636366]'
                          }`}
                          title={`${step.label}: ${step.meaning}`}
                        >
                          {step.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {compact && trackedItems.length > 5 && (
        <div className="px-6 py-3.5 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F5F5F7]/40 dark:bg-[#1C1C1F]/60 text-right">
          <button
            type="button"
            onClick={() => onNavigate('my-reports')}
            className="apple-link text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Track all {trackedItems.length} items
            <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
          </button>
        </div>
      )}
    </section>
  );
}
