import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck,
  Lock,
  Send,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  MapPin,
  Clock,
  HelpCircle,
} from 'lucide-react';
import type {
  ClaimEligibilityResponse,
  ClaimMessage,
  ClaimRecord,
  ClaimStatus,
  ItemMatch,
  ItemReport,
  UserProfile,
} from '../types';
import {
  createReviewRequestInDb,
  fetchClaimMessages,
  sendClaimMessage,
  submitOwnershipClaim,
  updateClaimStatus,
} from '../lib/firestoreService';
import {
  ClaimVerificationApiError,
  fetchClaimEligibility,
  submitSecurityReviewRequestApi,
} from '../lib/api';
import { APPLE_EASE, MagneticButton } from '../components/MotionPrimitives';

interface ClaimVerificationPageProps {
  profile: UserProfile | null;
  isEmailVerified: boolean;
  claims: ClaimRecord[];
  draftFoundReport: ItemReport | null;
  draftMatch: ItemMatch | null;
  selectedClaimId: string | null;
  onSelectClaimId: (id: string | null) => void;
  onClearDraft: () => void;
  onRefresh: () => Promise<void>;
}

const LIFECYCLE_STEPS: Array<{ key: ClaimStatus; label: string }> = [
  { key: 'pending', label: 'Claim Requested' },
  { key: 'under_verification', label: 'Verification' },
  { key: 'approved', label: 'Approved' },
  { key: 'returned', label: 'Returned' },
];

function getStepIndex(status: ClaimStatus): number {
  const idx = LIFECYCLE_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 1;
}

function formatCooldownRemaining(cooldownUntil: string | null, retryAfterSec: number): string {
  const sec = cooldownUntil
    ? Math.max(0, Math.ceil((Date.parse(cooldownUntil) - Date.now()) / 1000))
    : retryAfterSec;
  if (sec <= 60) return 'about 1 minute';
  const mins = Math.ceil(sec / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs} hour${hrs === 1 ? '' : 's'}`;
}

export function ClaimVerificationPage({
  profile,
  isEmailVerified,
  claims,
  draftFoundReport,
  draftMatch,
  selectedClaimId,
  onSelectClaimId,
  onClearDraft,
  onRefresh,
}: ClaimVerificationPageProps) {
  const defaultQuestions =
    draftMatch?.verificationQuestions?.length
      ? draftMatch.verificationQuestions
      : draftFoundReport?.verificationQuestions?.length
      ? draftFoundReport.verificationQuestions
      : [
          'What distinctive non-public marks (stickers, scratches, engravings, or wear) are on this item?',
          'What accessories, case, or inside contents were with it?',
          'Where specifically did you last use or place this item?',
        ];

  const [roleFilter, setRoleFilter] = useState<'all' | 'owner' | 'finder'>('all');
  const [answers, setAnswers] = useState<string[]>(() => defaultQuestions.map(() => ''));
  const [extraAnswers, setExtraAnswers] = useState<string[]>([]);
  const [eligibility, setEligibility] = useState<ClaimEligibilityResponse | null>(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimError, setClaimError] = useState('');

  // Fairness appeal state for genuine users when paused or needing assistance
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [appealNotice, setAppealNotice] = useState('');
  const [appealError, setAppealError] = useState('');

  const uid = profile?.uid || '';
  const ownerClaims = claims.filter((c) => c.claimantId === uid);
  const finderClaims = claims.filter((c) => c.finderId === uid && c.claimantId !== uid);
  const filteredClaims =
    roleFilter === 'owner'
      ? ownerClaims
      : roleFilter === 'finder'
      ? finderClaims
      : claims;

  const activeClaim =
    filteredClaims.find((c) => c.id === selectedClaimId) || filteredClaims[0] || null;
  const [messages, setMessages] = useState<ClaimMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [newMsg, setNewMsg] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [handoffLocation, setHandoffLocation] = useState('');
  const [handoffTime, setHandoffTime] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState('');

  const refreshEligibility = useCallback(async () => {
    if (!profile) return;
    try {
      const result = await fetchClaimEligibility();
      setEligibility(result);
      setExtraAnswers((prev) =>
        result.additionalQuestions.map((_, i) => prev[i] || '')
      );
    } catch {
      // Non-blocking; backend still enforces eligibility authoritatively on submit
    }
  }, [profile]);

  useEffect(() => {
    setAnswers(defaultQuestions.map(() => ''));
    setClaimError('');
    setAppealNotice('');
    setAppealError('');
    setShowAppealForm(false);
    refreshEligibility();
  }, [draftFoundReport?.id, draftMatch?.id, refreshEligibility]);

  useEffect(() => {
    if (!activeClaim) {
      setMessages([]);
      return;
    }
    setHandoffLocation(activeClaim.handoffLocation || '');
    setHandoffTime(activeClaim.handoffTime || '');
    let cancelled = false;
    setLoadingMsgs(true);
    fetchClaimMessages(activeClaim.id)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err) => console.error('Failed loading relay messages:', err))
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeClaim?.id]);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !draftFoundReport) return;
    if (!isEmailVerified) {
      setClaimError('Please verify your email address before submitting a claim.');
      return;
    }
    if (answers.some((a) => a.trim().length < 2)) {
      setClaimError('Please answer every verification question with specific details.');
      return;
    }

    const extraQuestions = eligibility?.requiresAdditionalVerification
      ? eligibility.additionalQuestions
      : [];

    if (extraQuestions.length > 0 && extraAnswers.every((a) => a.trim().length < 10)) {
      setClaimError(
        'Please complete the additional ownership verification details (at least 10 characters) so we can verify your claim accurately.'
      );
      return;
    }

    setClaimError('');
    setSubmittingClaim(true);
    try {
      const combinedQuestions = [...defaultQuestions, ...extraQuestions].slice(0, 6);
      const combinedAnswers = [...answers, ...extraAnswers].slice(0, 6);

      const created = await submitOwnershipClaim({
        foundReport: draftFoundReport,
        lostReportId: draftMatch?.lostReportId || '',
        matchId: draftMatch?.id || '',
        questions: combinedQuestions,
        answers: combinedAnswers,
        claimant: profile,
        extraVerificationProvided: extraQuestions.length > 0,
      });
      await Promise.all([onRefresh(), refreshEligibility()]);
      onClearDraft();
      onSelectClaimId(created.id);
    } catch (err) {
      if (err instanceof ClaimVerificationApiError) {
        setClaimError(err.message);
        await refreshEligibility();
      } else {
        setClaimError(err instanceof Error ? err.message : 'Claim verification failed.');
      }
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const cleanReason = appealReason.trim();
    if (cleanReason.length < 10) {
      setAppealError('Please share a brief explanation (at least 10 characters) for the administrator.');
      return;
    }
    setSubmittingAppeal(true);
    setAppealError('');
    setAppealNotice('');
    try {
      const res = await submitSecurityReviewRequestApi({
        reason: cleanReason,
        displayName: profile.displayName,
      });
      await createReviewRequestInDb({
        requestId: res.requestId,
        user: profile,
        reason: cleanReason,
      });
      setAppealNotice(
        'Your review request has been sent to our administrators. We will review your account promptly.'
      );
      setAppealReason('');
      setShowAppealForm(false);
      await refreshEligibility();
    } catch (err) {
      setAppealError(err instanceof Error ? err.message : 'Unable to submit review request.');
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const handleStatusChange = async (nextStatus: ClaimStatus) => {
    if (!activeClaim || !profile) return;
    setUpdatingStatus(true);
    setActionError('');
    try {
      await updateClaimStatus(activeClaim, nextStatus, profile, {
        handoffLocation,
        handoffTime,
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update claim status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendRelay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClaim || !profile || !newMsg.trim()) return;
    setSendingMsg(true);
    setActionError('');
    try {
      const role = activeClaim.claimantId === profile.uid ? 'owner' : 'finder';
      await sendClaimMessage(activeClaim, profile, role, newMsg);
      setNewMsg('');
      const refreshed = await fetchClaimMessages(activeClaim.id);
      setMessages(refreshed);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not send relay message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const isClaimPaused = Boolean(eligibility && !eligibility.allowed);
  const extraQuestions = eligibility?.requiresAdditionalVerification
    ? eligibility.additionalQuestions
    : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.018em] text-[#1D1D1F] dark:text-[#F5F5F7]">
            My Claims &amp; Ownership Verification
          </h1>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] mt-1">
            Owners submit ownership proof; finders review verification answers and approve safe
            handoff.
          </p>
        </div>

        {claims.length > 0 && (
          <div className="inline-flex items-center p-1 bg-[#F5F5F7] dark:bg-[#1C1C1F] rounded-xl self-start">
            {(
              [
                { id: 'all', label: `All (${claims.length})` },
                { id: 'owner', label: `My Claims (${ownerClaims.length})` },
                { id: 'finder', label: `Finder Reviews (${finderClaims.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-[10px] transition-all whitespace-nowrap cursor-pointer ${
                  roleFilter === tab.id
                    ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                    : 'text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Blind Ownership Verification Form */}
      {draftFoundReport && (
        <div className="apple-card rounded-[26px] p-7 sm:p-9 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-black/[0.06] dark:border-white/[0.08]">
            <div>
              <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] mb-1">
                Ownership Verification Challenge
              </p>
              <h2 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {draftFoundReport.title}
              </h2>
              <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-1">
                Found at {draftFoundReport.location} · {draftFoundReport.eventDate}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearDraft}
              className="text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {isClaimPaused && eligibility ? (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-[#FFF5E6] dark:bg-[#FF9F0A]/12 border border-[#F59E0B]/20 dark:border-[#FF9F0A]/25 space-y-3">
                <div className="flex items-start gap-3">
                  <Clock className="w-5 h-5 text-[#B45309] dark:text-[#FFB340] shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Claim Submissions Temporarily Paused
                    </h3>
                    <p className="text-xs text-[#424245] dark:text-[#D1D1D6] leading-relaxed">
                      {eligibility.userMessage}
                    </p>
                    {eligibility.retryAfterSec > 0 && (
                      <p className="text-xs font-medium text-[#B45309] dark:text-[#FFB340]">
                        Estimated wait time:{' '}
                        {formatCooldownRemaining(eligibility.cooldownUntil, eligibility.retryAfterSec)}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {appealNotice && (
                <div className="p-3.5 rounded-xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-xs text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{appealNotice}</span>
                </div>
              )}

              {eligibility.reviewRequestStatus === 'pending' ? (
                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-xs text-[#424245] dark:text-[#D1D1D6] flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0" />
                  <span>
                    Your administrator review request is currently pending. Once cleared, you can
                    immediately resume claiming your belongings.
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  {!showAppealForm ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F]">
                      <div className="flex items-center gap-2.5 text-xs text-[#424245] dark:text-[#D1D1D6]">
                        <HelpCircle className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0" />
                        <span>
                          Genuinely trying to recover your lost belonging? Request a quick manual
                          review from our campus team.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAppealForm(true)}
                        className="apple-btn px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer whitespace-nowrap"
                      >
                        Request Administrator Review
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSubmitAppeal}
                      className="p-5 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] space-y-3"
                    >
                      <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        Tell our team what item you lost and why you need review
                      </label>
                      {appealError && (
                        <p className="text-xs text-[#B91C1C] dark:text-[#FF6961]">{appealError}</p>
                      )}
                      <textarea
                        rows={3}
                        maxLength={600}
                        required
                        value={appealReason}
                        onChange={(e) => setAppealReason(e.target.value)}
                        placeholder="e.g., I lost my backpack containing two items in Central Library today and accidentally clicked a similar listing earlier..."
                        className="apple-input px-3.5 py-2.5 text-sm"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAppealForm(false)}
                          className="px-3.5 py-1.5 text-xs font-medium text-[#86868B] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submittingAppeal}
                          className="apple-btn px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer"
                        >
                          {submittingAppeal ? 'Sending Request...' : 'Submit Review Request'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] text-xs text-[#86868B] dark:text-[#A1A1A6] flex items-start gap-2.5 leading-relaxed">
                <Lock className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                <span>
                  Your answers are evaluated privately by Retrace AI against hidden marks recorded
                  by the finder. Please describe specific non-public details rather than general
                  colors or category names.
                </span>
              </div>

              {extraQuestions.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#0071E3]/[0.06] dark:bg-[#0A84FF]/12 border border-[#0071E3]/15 dark:border-[#0A84FF]/25 text-xs text-[#1D1D1F] dark:text-[#E5E5EA] flex items-start gap-2.5 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF] shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-semibold">Additional Ownership Verification:</strong>{' '}
                    To keep found belongings protected, please also answer the extra private-detail
                    prompts below.
                  </span>
                </div>
              )}

              {claimError && (
                <div className="p-3.5 rounded-xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961]">
                  {claimError}
                </div>
              )}

              <form onSubmit={handleClaimSubmit} className="space-y-5">
                {defaultQuestions.map((question, index) => (
                  <div key={index}>
                    <label className="block text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                      {index + 1}. {question}
                    </label>
                    <textarea
                      required
                      rows={2}
                      maxLength={400}
                      value={answers[index] || ''}
                      onChange={(e) => {
                        const next = [...answers];
                        next[index] = e.target.value;
                        setAnswers(next);
                      }}
                      placeholder="Share specific details only the true owner would know..."
                      className="apple-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                ))}

                {extraQuestions.map((question, extraIdx) => (
                  <div
                    key={`extra-${extraIdx}`}
                    className="p-4 rounded-2xl bg-[#F5F5F7]/70 dark:bg-[#1C1C1F]/80 border border-black/[0.06] dark:border-white/[0.08]"
                  >
                    <label className="block text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1.5">
                      {defaultQuestions.length + extraIdx + 1}. {question}
                    </label>
                    <textarea
                      required={extraIdx === 0}
                      rows={2}
                      maxLength={400}
                      value={extraAnswers[extraIdx] || ''}
                      onChange={(e) => {
                        const next = [...extraAnswers];
                        next[extraIdx] = e.target.value;
                        setExtraAnswers(next);
                      }}
                      placeholder="Provide a non-public identifying detail or supporting ownership context..."
                      className="apple-input px-3.5 py-2.5 text-sm"
                    />
                  </div>
                ))}

                <div className="flex items-center justify-end pt-2">
                  <MagneticButton
                    type="submit"
                    disabled={submittingClaim}
                    className="apple-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-60 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 btn-icon" />
                    {submittingClaim
                      ? 'Evaluating Ownership...'
                      : 'Submit for AI Verification'}
                  </MagneticButton>
                </div>
              </form>
            </>
          )}
        </div>
      )}

      {/* Active Claims & Private Relay */}
      {claims.length === 0 && !draftFoundReport ? (
        <div className="apple-card rounded-[26px] p-14 text-center">
          <ShieldCheck className="w-8 h-8 text-[#86868B] dark:text-[#A1A1A6] mx-auto mb-3" />
          <h2 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">No claims yet</h2>
          <p className="text-sm text-[#86868B] dark:text-[#A1A1A6] max-w-md mx-auto">
            Select a matched item or found listing and answer its verification questions to start a
            protected return.
          </p>
        </div>
      ) : claims.length > 0 ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 apple-card rounded-[22px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08]">
              <h2 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {roleFilter === 'finder'
                  ? `Incoming Claims to Review (${filteredClaims.length})`
                  : roleFilter === 'owner'
                  ? `Claims You Submitted (${filteredClaims.length})`
                  : `All Claims (${filteredClaims.length})`}
              </h2>
            </div>
            {filteredClaims.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#86868B] dark:text-[#A1A1A6]">
                No claims in this category.
              </div>
            ) : (
              <div className="p-3 space-y-2 bg-[#F5F5F7]/35 dark:bg-[#0F0F11]/60">
                {filteredClaims.map((c) => {
                  const selected = activeClaim?.id === c.id;
                  const isFinderRole = c.finderId === uid && c.claimantId !== uid;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectClaimId(c.id)}
                      className={`w-full text-left rounded-[15px] p-3.5 apple-card-subtle-hover border cursor-pointer ${
                        selected
                          ? 'bg-[#0071E3]/[0.07] dark:bg-[#0A84FF]/15 border-[#0071E3]/25 dark:border-[#0A84FF]/35 shadow-xs'
                          : 'bg-white dark:bg-[#1C1C1F] border-black/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                        {c.reportTitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#86868B] dark:text-[#A1A1A6] mt-1">
                        <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {isFinderRole ? 'Finder Review' : 'Your Claim'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`capitalize font-medium ${
                            c.status === 'returned'
                              ? 'text-[#1D7A38] dark:text-[#30D158]'
                              : c.status === 'approved'
                              ? 'text-[#0071E3] dark:text-[#0A84FF]'
                              : c.status === 'disputed' || c.status === 'rejected'
                              ? 'text-[#B91C1C] dark:text-[#FF6961]'
                              : 'text-[#D97706] dark:text-[#FFB340]'
                          }`}
                        >
                          {c.status.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">AI {c.aiVerificationScore}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeClaim && (
            <div className="lg:col-span-8 space-y-6">
              <div className="apple-card rounded-[26px] p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] mb-1">
                      {activeClaim.finderId === uid && activeClaim.claimantId !== uid
                        ? 'Your Role: Finder · Reviewing Owner Verification'
                        : 'Your Role: Owner · Claiming Your Belonging'}
                    </p>
                    <h2 className="text-xl font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {activeClaim.reportTitle}
                    </h2>
                    <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] mt-1">
                      Claimant: <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">{activeClaim.claimantName}</strong>{' '}
                      · Finder: <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">{activeClaim.finderName}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">AI Verification Score</p>
                    <p className="font-mono text-2xl font-semibold text-[#0071E3] dark:text-[#0A84FF] tabular-nums">
                      {activeClaim.aiVerificationScore}%
                    </p>
                  </div>
                </div>

                {/* Minimal Progress Track */}
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {LIFECYCLE_STEPS.map((step, idx) => {
                    const currentIdx = getStepIndex(activeClaim.status);
                    const reached = idx <= currentIdx && activeClaim.status !== 'rejected';
                    return (
                      <div key={step.key} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full transition-colors ${
                            reached
                              ? activeClaim.status === 'returned'
                                ? 'bg-[#34C759] dark:bg-[#30D158]'
                                : 'bg-[#0071E3] dark:bg-[#0A84FF]'
                              : 'bg-[#E5E5EA] dark:bg-white/[0.12]'
                          }`}
                        />
                        <p
                          className={`text-[11px] font-medium ${
                            reached
                              ? 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                              : 'text-[#86868B] dark:text-[#A1A1A6]'
                          }`}
                        >
                          {step.label}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {actionError && (
                  <div className="p-3.5 rounded-xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-xs text-[#B91C1C] dark:text-[#FF6961]">
                    {actionError}
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-[#F5F5F7] dark:bg-[#1C1C1F] border border-transparent dark:border-white/[0.06]">
                  <p className="text-xs font-semibold text-[#0071E3] dark:text-[#0A84FF] mb-1 capitalize">
                    AI Assessment · {activeClaim.aiVerificationVerdict.replace('_', ' ')}
                    {activeClaim.aiVerificationVerdict === 'strong_match' &&
                      activeClaim.status === 'under_verification' &&
                      ' · Ready for Finder Approval'}
                  </p>
                  <p className="text-sm text-[#1D1D1F] dark:text-[#E5E5EA] leading-relaxed">
                    {activeClaim.aiVerificationNotes}
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-[#86868B] dark:text-[#A1A1A6]">Submitted Responses</h3>
                  {activeClaim.questions.map((q, i) => (
                    <div key={i} className="py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] last:border-0">
                      <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">{q}</p>
                      <p className="text-sm text-[#1D1D1F] dark:text-[#F5F5F7] mt-1">{activeClaim.answers[i]}</p>
                    </div>
                  ))}
                </div>

                {activeClaim.status !== 'returned' && activeClaim.status !== 'rejected' && (
                  <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-4">
                    {/* Handoff location & pickup window unlock strictly after Finder/Admin approval */}
                    {activeClaim.status === 'approved' && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
                            <MapPin className="w-3.5 h-3.5 text-[#86868B] dark:text-[#A1A1A6]" />
                            Pickup Location (Safe Campus Desk)
                          </label>
                          <input
                            type="text"
                            value={handoffLocation}
                            onChange={(e) => setHandoffLocation(e.target.value)}
                            placeholder="e.g., Central Library Front Desk"
                            className="apple-input px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] mb-1">
                            <Clock className="w-3.5 h-3.5 text-[#86868B] dark:text-[#A1A1A6]" />
                            Pickup Window
                          </label>
                          <input
                            type="text"
                            value={handoffTime}
                            onChange={(e) => setHandoffTime(e.target.value)}
                            placeholder="e.g., Today, 4:30 PM"
                            className="apple-input px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5">
                      {activeClaim.finderId === profile?.uid &&
                        activeClaim.status === 'pending' && (
                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => handleStatusChange('under_verification')}
                            className="apple-btn apple-btn-secondary px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer disabled:opacity-60"
                          >
                            Request Additional Verification
                          </button>
                        )}

                      {activeClaim.finderId === profile?.uid &&
                        activeClaim.status !== 'approved' && (
                          <MagneticButton
                            disabled={updatingStatus}
                            onClick={() => handleStatusChange('approved')}
                            className="apple-btn-primary px-5 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full cursor-pointer disabled:opacity-60"
                          >
                            Approve Claim
                          </MagneticButton>
                        )}

                      {activeClaim.status === 'approved' && (
                        <>
                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => handleStatusChange('approved')}
                            className="apple-btn apple-btn-secondary px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] bg-[#F5F5F7] dark:bg-[#1C1C1F] hover:bg-[#EBEBF0] dark:hover:bg-[#2C2C2E] rounded-full cursor-pointer disabled:opacity-60"
                          >
                            Save Pickup Info
                          </button>
                          <MagneticButton
                            disabled={updatingStatus}
                            onClick={() => handleStatusChange('returned')}
                            className="apple-btn-dark inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-[#1D7A38] hover:bg-[#17642D] rounded-full cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 btn-icon" />
                            Confirm Item Returned
                          </MagneticButton>
                        </>
                      )}

                      {activeClaim.finderId === profile?.uid && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleStatusChange('rejected')}
                          className="apple-btn px-4 py-2 text-xs font-medium text-[#B91C1C] dark:text-[#FF6961] hover:bg-[#FFF2F2] dark:hover:bg-[#FF453A]/15 rounded-full cursor-pointer"
                        >
                          Reject Claim
                        </button>
                      )}

                      {activeClaim.status !== 'disputed' && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleStatusChange('disputed')}
                          className="apple-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B45309] dark:text-[#FFB340] hover:bg-[#FFF5E6] dark:hover:bg-[#FF9F0A]/15 rounded-full cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 btn-icon" />
                          Flag Dispute
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {activeClaim.status === 'rejected' && (
                  <div className="p-4 rounded-2xl bg-[#FFF2F2] dark:bg-[#FF453A]/15 text-sm text-[#B91C1C] dark:text-[#FF6961]">
                    This claim was rejected by the finder. The found item remains open for the
                    verified owner.
                  </div>
                )}

                {activeClaim.status === 'returned' && (
                  <div className="p-4 rounded-2xl bg-[#EBF8EE] dark:bg-[#30D158]/15 text-sm text-[#1D7A38] dark:text-[#30D158] flex items-center gap-2.5">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>
                      Recovery complete — this item has been confirmed <strong>Returned</strong>.
                    </span>
                  </div>
                )}
              </div>

              {/* Apple iMessage-Style Private Relay: Verification Q&A vs Approved Handoff */}
              {['under_verification', 'approved', 'returned'].includes(activeClaim.status) && (
                <div className="apple-card rounded-[26px] overflow-hidden">
                  <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {activeClaim.status === 'under_verification'
                          ? 'Verification Q&A Relay (Pre-Approval)'
                          : 'Private Return Relay'}
                      </h3>
                      <p className="text-xs text-[#86868B] dark:text-[#A1A1A6]">
                        {activeClaim.status === 'under_verification'
                          ? 'Ask or answer follow-up verification questions. Personal contact details and handoff scheduling stay locked until approval.'
                          : 'Coordinate safe campus desk pickup without revealing email addresses or phone numbers.'}
                      </p>
                    </div>
                    <Lock className="w-4 h-4 text-[#86868B] dark:text-[#A1A1A6]" />
                  </div>

                  <div className="p-5 space-y-3 max-h-72 overflow-y-auto bg-[#F5F5F7]/50 dark:bg-[#0F0F11]/70">
                    {loadingMsgs ? (
                      <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] text-center py-6">
                        Loading messages...
                      </p>
                    ) : messages.length === 0 ? (
                      <p className="text-xs text-[#86868B] dark:text-[#A1A1A6] text-center py-6">
                        No messages yet. Propose a campus pickup desk and time below.
                      </p>
                    ) : (
                      messages.map((msg) => {
                        const mine = msg.senderId === profile?.uid;
                        return (
                          <motion.div
                            key={msg.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, ease: APPLE_EASE }}
                            className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                          >
                            <span className="text-[11px] text-[#86868B] dark:text-[#A1A1A6] mb-1 px-1">
                              {msg.senderName} · {msg.senderRole}
                            </span>
                            <div
                              className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm shadow-xs ${
                                mine
                                  ? 'bg-[#0071E3] text-white'
                                  : 'bg-white dark:bg-[#252528] border border-black/[0.06] dark:border-white/[0.08] text-[#1D1D1F] dark:text-[#F5F5F7]'
                              }`}
                            >
                              {msg.body}
                            </div>
                          </motion.div>
                        );
                      })
                    )}
                  </div>

                  {activeClaim.status !== 'returned' && (
                    <form
                      onSubmit={handleSendRelay}
                      className="p-4 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5 bg-white dark:bg-[#161618]"
                    >
                      <input
                        type="text"
                        maxLength={800}
                        value={newMsg}
                        onChange={(e) => setNewMsg(e.target.value)}
                        placeholder="Message via private relay..."
                        className="apple-input flex-1 px-4 py-2 text-sm rounded-full"
                      />
                      <MagneticButton
                        type="submit"
                        disabled={sendingMsg || !newMsg.trim()}
                        className="apple-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0077ED] rounded-full disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 btn-icon" />
                        Send
                      </MagneticButton>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
