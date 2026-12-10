import type { ClaimRecord, ItemMatch, ItemReport } from '../types';

export type RecoveryStageKey =
  | 'reported'
  | 'matching'
  | 'match_found'
  | 'claim_requested'
  | 'verification'
  | 'approved'
  | 'returned';

export interface RecoveryStageMeta {
  key: RecoveryStageKey;
  label: string;
  meaning: string;
}

export const LIVE_RECOVERY_STAGES: RecoveryStageMeta[] = [
  {
    key: 'reported',
    label: 'Reported',
    meaning: 'Item reported as lost or found',
  },
  {
    key: 'matching',
    label: 'Matching',
    meaning: 'AI is searching for potential matches',
  },
  {
    key: 'match_found',
    label: 'Match Found',
    meaning: 'Potential match identified',
  },
  {
    key: 'claim_requested',
    label: 'Claim Requested',
    meaning: 'Owner has submitted a claim',
  },
  {
    key: 'verification',
    label: 'Verification',
    meaning: 'Ownership is being checked',
  },
  {
    key: 'approved',
    label: 'Approved',
    meaning: 'Claim approved',
  },
  {
    key: 'returned',
    label: 'Returned',
    meaning: 'Item successfully returned',
  },
];

export interface LiveRecoveryItem {
  report: ItemReport;
  userRole: 'owner' | 'finder';
  stageIndex: number;
  stage: RecoveryStageMeta;
  linkedMatch: ItemMatch | null;
  linkedClaim: ClaimRecord | null;
  topMatchConfidence: number | null;
  isFlaggedOrRemoved: boolean;
}

function getClaimStageIndex(claim: ClaimRecord): number {
  switch (claim.status) {
    case 'returned':
      return 6;
    case 'approved':
      return 5;
    case 'under_verification':
    case 'disputed':
      return 4;
    case 'pending':
      return 3;
    case 'rejected':
    default:
      return -1;
  }
}

/**
 * Computes the authoritative 7-stage Live Recovery Tracking state for any report
 * by combining the report document, active AI matches, and ownership claims.
 * This ensures both the Finder and the Owner see synchronized progress at every step.
 */
export function computeLiveRecoveryItem(
  report: ItemReport,
  matches: ItemMatch[],
  claims: ClaimRecord[]
): LiveRecoveryItem {
  const userRole: 'owner' | 'finder' = report.type === 'lost' ? 'owner' : 'finder';
  const isFlaggedOrRemoved = report.status === 'flagged' || report.status === 'removed';

  const relevantMatches = matches
    .filter(
      (m) =>
        m.status !== 'dismissed' &&
        (m.lostReportId === report.id || m.foundReportId === report.id)
    )
    .sort((a, b) => b.confidenceScore - a.confidenceScore);

  const linkedMatch = relevantMatches[0] || null;

  const relevantClaims = claims
    .filter((c) => c.reportId === report.id || c.lostReportId === report.id)
    .sort((a, b) => getClaimStageIndex(b) - getClaimStageIndex(a));

  const activeClaim = relevantClaims.find((c) => c.status !== 'rejected') || null;
  const linkedClaim = activeClaim || relevantClaims[0] || null;

  let stageIndex = 1; // Default after intake: AI Matching is actively scanning

  if (report.status === 'returned' || activeClaim?.status === 'returned') {
    stageIndex = 6; // Returned
  } else if (report.status === 'approved' || activeClaim?.status === 'approved') {
    stageIndex = 5; // Approved
  } else if (
    activeClaim?.status === 'under_verification' ||
    activeClaim?.status === 'disputed' ||
    (report.status === 'under_verification' && !activeClaim)
  ) {
    stageIndex = 4; // Verification
  } else if (activeClaim?.status === 'pending') {
    stageIndex = 3; // Claim Requested
  } else if (linkedMatch || report.status === 'matched') {
    stageIndex = 2; // Match Found
  } else if (report.status === 'open') {
    // Once AI summary/tags exist, AI intake finished and is actively monitoring for matches
    stageIndex = report.aiSummary || (report.aiTags && report.aiTags.length > 0) ? 1 : 0;
  } else {
    stageIndex = 0; // Reported
  }

  return {
    report,
    userRole,
    stageIndex,
    stage: LIVE_RECOVERY_STAGES[stageIndex],
    linkedMatch,
    linkedClaim,
    topMatchConfidence: linkedMatch ? linkedMatch.confidenceScore : null,
    isFlaggedOrRemoved,
  };
}
