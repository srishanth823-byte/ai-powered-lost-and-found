import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Sparkles,
  ShieldCheck,
  XCircle,
  ArrowRight,
  MapPin,
  Calendar,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { AppPage, ItemMatch, ItemReport, UserProfile } from '../types';
import { dismissMatch, runOnDemandMatchScan } from '../lib/firestoreService';
import { ItemImage } from '../components/ItemImage';
import { APPLE_EASE, MagneticButton } from '../components/MotionPrimitives';

interface MatchesPageProps {
  matches: ItemMatch[];
  reportsById: Map<string, ItemReport>;
  currentUserId?: string;
  profile?: UserProfile | null;
  onStartClaimFromMatch: (match: ItemMatch) => void;
  onRefresh: () => Promise<void>;
  onNavigate: (page: AppPage) => void;
}

export function MatchesPage({
  matches,
  reportsById,
  currentUserId,
  profile,
  onStartClaimFromMatch,
  onRefresh,
  onNavigate,
}: MatchesPageProps) {
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [inspectMatch, setInspectMatch] = useState<ItemMatch | null>(null);

  const visibleMatches = [...matches]
    .filter((m) => (filter === 'active' ? m.status !== 'dismissed' : true))
    .sort((a, b) => b.confidenceScore - a.confidenceScore);

  const handleDismiss = async (matchId: string) => {
    setBusyId(matchId);
    setActionError('');
    try {
      await dismissMatch(matchId);
      if (inspectMatch?.id === matchId) setInspectMatch(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not dismiss match.');
    } finally {
      setBusyId(null);
    }
  };

  const handleScanNow = async () => {
    if (!profile) return;
    setScanning(true);
    setActionError('');
    setScanNotice('');
    try {
      const result = await runOnDemandMatchScan(profile);
      await onRefresh();
      const engineTag =
        result.engine === 'deterministic-fallback'
          ? ' (structured multi-signal scoring)'
          : '';
      if (result.matchesCreated > 0) {
        setScanNotice(
          `Scan complete${engineTag} — ${result.matchesCreated} new match${
            result.matchesCreated === 1 ? '' : 'es'
          } found.`
        );
      } else if (result.note) {
        setScanNotice(result.note);
      } else {
        setScanNotice(`Scan complete${engineTag} — all relevant matches are up to date.`);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI match scan failed.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            AI Matches
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Ranked automatically by visual similarity, description overlap, location, and timeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {profile && (
            <MagneticButton
              disabled={scanning}
              onClick={handleScanNow}
              className="apple-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 btn-icon ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Scanning...' : 'Scan for Matches'}
            </MagneticButton>
          )}
          <div className="inline-flex items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl">
            <button
              type="button"
              onClick={() => setFilter('active')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                filter === 'active'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              Active Matches
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-[10px] transition-all cursor-pointer ${
                filter === 'all'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
              }`}
            >
              All
            </button>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {scanNotice && (
        <div className="p-4 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-xs text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{scanNotice}</span>
        </div>
      )}

      {visibleMatches.length === 0 ? (
        <div className="apple-card rounded-[26px] p-14 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-[#0071E3] dark:text-[#0A84FF] flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
            No potential matches yet
          </h2>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] max-w-md mx-auto mb-6">
            Whenever a lost or found report is submitted, Retrace AI automatically compares images
            and context to surface ranked matches here.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <MagneticButton
              onClick={() => onNavigate('report-lost')}
              className="apple-btn-primary px-5 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
            >
              Report Lost Item
            </MagneticButton>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="apple-btn apple-btn-secondary px-5 py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer"
            >
              Report Found Item
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {visibleMatches.map((m) => {
            const foundRep = reportsById.get(m.foundReportId);
            const lostRep = reportsById.get(m.lostReportId);
            const isLostOwner = Boolean(currentUserId && m.lostOwnerId === currentUserId);
            const canVerifyClaim = isLostOwner || Boolean(foundRep?.isSample);

            return (
              <div
                key={m.id}
                className="group apple-card apple-card-hover rounded-[24px] p-6 grid lg:grid-cols-12 gap-6 items-center"
              >
                <div className="lg:col-span-3">
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-black/[0.05] dark:border-white/[0.08]">
                    <ItemImage
                      src={foundRep?.imageUrl}
                      alt={m.foundReportTitle}
                      category={foundRep?.category}
                      className="w-full h-full apple-img-zoom"
                    />
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-sm font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
                      {m.confidenceScore}% Match
                    </span>
                    <span aria-hidden="true" className="text-[#86868B] dark:text-[#A1A1A6]">
                      ·
                    </span>
                    <span className="capitalize font-medium text-[#86868B] dark:text-[#A1A1A6]">
                      {m.status.replace('_', ' ')}
                    </span>
                    <span aria-hidden="true" className="text-[#86868B] dark:text-[#A1A1A6]">
                      ·
                    </span>
                    <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {isLostOwner ? 'Your Lost Item' : 'Your Found Submission'}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {m.foundReportTitle}
                    </h2>
                    <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-0.5">
                      {isLostOwner ? 'Matched with your lost report: ' : 'Matched with lost report: '}
                      <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">{m.lostReportTitle}</span>
                    </p>
                  </div>

                  <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">{m.reasoning}</p>

                  {/* Highlighted Matching Metadata */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {foundRep && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0071E3] dark:text-[#0A84FF]" />
                        {foundRep.location}
                      </span>
                    )}
                    {foundRep && (
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#86868B] dark:text-[#A1A1A6]">
                        <Calendar className="w-3.5 h-3.5 text-[#86868B] dark:text-[#A1A1A6]" />
                        {foundRep.eventDate} · {foundRep.eventTime}
                      </span>
                    )}
                    {lostRep && (
                      <span className="text-[#86868B] dark:text-[#A1A1A6]">
                        Lost at {lostRep.campusZone}
                      </span>
                    )}
                  </div>

                  {/* Animated 3-Signal Score Bars */}
                  <div className="grid grid-cols-3 gap-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                    {[
                      { label: 'Visual', val: m.visualScore },
                      { label: 'Description', val: m.textScore },
                      { label: 'Location & Time', val: m.locationTimeScore },
                    ].map((bar) => (
                      <div key={bar.label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#86868B] dark:text-[#A1A1A6]">{bar.label}</span>
                          <span className="font-mono font-medium text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                            {bar.val}%
                          </span>
                        </div>
                        <div className="h-1 w-full bg-[#F5F5F7] dark:bg-white/[0.1] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0071E3] dark:bg-[#0A84FF] rounded-full"
                            style={{ width: `${bar.val}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-3 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => setInspectMatch(m)}
                    className="apple-btn apple-btn-secondary w-full px-4 py-2.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer"
                  >
                    View Match Details
                  </button>

                  {m.status === 'dismissed' ? (
                    <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] text-center pt-1">Match dismissed</p>
                  ) : m.status === 'verified' || m.status === 'claim_submitted' ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('claim-verify')}
                      className="apple-btn apple-btn-dark w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#1D7A38] hover:bg-[#17642D] rounded-full cursor-pointer"
                    >
                      Open Claim Relay
                      <ArrowRight className="w-3.5 h-3.5 btn-arrow" />
                    </button>
                  ) : (
                    <>
                      {canVerifyClaim ? (
                        <MagneticButton
                          onClick={() => onStartClaimFromMatch(m)}
                          className="apple-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 btn-icon" />
                          Verify Ownership
                        </MagneticButton>
                      ) : (
                        <div className="px-3.5 py-2 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-[11px] text-[#86868B] dark:text-[#A1A1A6] text-center leading-relaxed">
                          Awaiting owner verification claim
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleDismiss(m.id)}
                        className="apple-btn w-full inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] rounded-full cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5 btn-icon" />
                        {isLostOwner ? 'Not My Item' : 'Dismiss Match'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Smooth Apple Modal for Detailed Match Inspection */}
      <AnimatePresence>
        {inspectMatch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setInspectMatch(null)}
              className="fixed inset-0 bg-black/30 dark:bg-black/65 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.24, ease: APPLE_EASE }}
              className="relative z-10 w-full max-w-2xl bg-white dark:bg-[#161618] rounded-[28px] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden"
            >
              <div className="px-7 py-5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] font-mono tabular-nums">
                    {inspectMatch.confidenceScore}% AI Confidence Match
                  </p>
                  <h3 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mt-0.5">
                    Side-by-Side Comparison
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectMatch(null)}
                  className="apple-btn w-8 h-8 rounded-full bg-[#F5F5F7] dark:bg-[#252528] hover:bg-[#EBEBF0] dark:hover:bg-[#323236] flex items-center justify-center text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer"
                  aria-label="Close match modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-7 space-y-6 max-h-[75vh] overflow-y-auto">
                <div className="grid sm:grid-cols-2 gap-4">
                  {(() => {
                    const lostRep = reportsById.get(inspectMatch.lostReportId);
                    const foundRep = reportsById.get(inspectMatch.foundReportId);
                    return (
                      <>
                        <div className="apple-card-subtle-hover rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-black/[0.04] dark:border-white/[0.07] p-5 space-y-2">
                          <p className="text-xs font-semibold text-[#D97706] dark:text-[#FFB340]">Lost Report</p>
                          <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {inspectMatch.lostReportTitle}
                          </p>
                          {lostRep && (
                            <>
                              <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">
                                {lostRep.description}
                              </p>
                              <p className="text-xs text-[#1D1D1F] dark:text-[#E5E5EA] pt-2">
                                {lostRep.location} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {lostRep.eventDate} {lostRep.eventTime}
                                </span>
                              </p>
                            </>
                          )}
                        </div>

                        <div className="apple-card-subtle-hover rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-black/[0.04] dark:border-white/[0.07] p-5 space-y-2">
                          <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF]">Found Submission</p>
                          <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {inspectMatch.foundReportTitle}
                          </p>
                          {foundRep && (
                            <>
                              <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">
                                {foundRep.description}
                              </p>
                              <p className="text-xs text-[#1D1D1F] dark:text-[#E5E5EA] pt-2">
                                {foundRep.location} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {foundRep.eventDate} {foundRep.eventTime}
                                </span>
                              </p>
                            </>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">AI Reasoning</p>
                  <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] leading-relaxed">{inspectMatch.reasoning}</p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setInspectMatch(null)}
                    className="apple-btn px-4 py-2 text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-white/[0.06] rounded-full cursor-pointer"
                  >
                    Close
                  </button>
                  {inspectMatch.status === 'suggested' &&
                    (inspectMatch.lostOwnerId === currentUserId ||
                      Boolean(reportsById.get(inspectMatch.foundReportId)?.isSample)) && (
                      <MagneticButton
                        onClick={() => {
                          const target = inspectMatch;
                          setInspectMatch(null);
                          onStartClaimFromMatch(target);
                        }}
                        className="apple-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 btn-icon" />
                        Proceed to Ownership Verification
                      </MagneticButton>
                    )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
