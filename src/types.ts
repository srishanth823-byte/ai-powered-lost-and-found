import type { Timestamp } from 'firebase/firestore';

export type ItemCategory =
  | 'Electronics'
  | 'Wallets & IDs'
  | 'Keys'
  | 'Audio'
  | 'Books & Notes'
  | 'Bags & Accessories'
  | 'Water Bottles'
  | 'Other';

export const ITEM_CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Wallets & IDs',
  'Keys',
  'Audio',
  'Books & Notes',
  'Bags & Accessories',
  'Water Bottles',
  'Other',
];

export const CAMPUS_ZONES = [
  'Central Library',
  'Science & Engineering Hall',
  'Student Union & Cafeteria',
  'Main Auditorium',
  'North Quad & Courtyard',
  'Athletics & Recreation Center',
  'Transit & Parking Hub',
  'Event Convention Center',
];

export type ReportStatus =
  | 'open'
  | 'matched'
  | 'under_verification'
  | 'approved'
  | 'returned'
  | 'flagged'
  | 'removed';

export type ClaimStatus =
  | 'pending'
  | 'under_verification'
  | 'approved'
  | 'returned'
  | 'rejected'
  | 'disputed';

export type MatchStatus = 'suggested' | 'claim_submitted' | 'verified' | 'dismissed';

export type NotificationType =
  | 'match_found'
  | 'claim_submitted'
  | 'claim_approved'
  | 'claim_rejected'
  | 'item_returned'
  | 'message_received'
  | 'admin_notice'
  | 'security_alert';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  campusRole: 'student' | 'faculty' | 'staff' | 'visitor';
  organization: string;
  photoURL: string;
  status: 'active' | 'suspended';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ItemReport {
  id: string;
  type: 'lost' | 'found';
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  campusZone: string;
  eventDate: string;
  eventTime: string;
  imageUrl: string;
  aiSummary: string;
  aiTags: string[];
  verificationQuestions: string[];
  status: ReportStatus;
  reporterId: string;
  reporterName: string;
  isSample: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ItemMatch {
  id: string;
  lostReportId: string;
  foundReportId: string;
  lostReportTitle: string;
  foundReportTitle: string;
  lostOwnerId: string;
  foundReporterId: string;
  participantIds: string[];
  confidenceScore: number;
  visualScore: number;
  textScore: number;
  locationTimeScore: number;
  reasoning: string;
  verificationQuestions: string[];
  status: MatchStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClaimRecord {
  id: string;
  reportId: string;
  lostReportId: string;
  matchId: string;
  reportTitle: string;
  claimantId: string;
  claimantName: string;
  finderId: string;
  finderName: string;
  participantIds: string[];
  questions: string[];
  answers: string[];
  aiVerificationScore: number;
  aiVerificationVerdict: 'strong_match' | 'needs_review' | 'weak_match';
  aiVerificationNotes: string;
  status: ClaimStatus;
  handoffLocation: string;
  handoffTime: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ClaimMessage {
  id: string;
  claimId: string;
  senderId: string;
  senderName: string;
  senderRole: 'owner' | 'finder' | 'admin';
  body: string;
  createdAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  senderId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkPath: string;
  relatedId: string;
  isRead: boolean;
  createdAt?: Timestamp;
}

export type AppPage =
  | 'landing'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'search'
  | 'item-detail'
  | 'matches'
  | 'notifications'
  | 'my-reports'
  | 'claim-verify'
  | 'admin'
  | 'account';

// ============================================================================
// FRAUD DETECTION & SUSPICIOUS CLAIM PREVENTION TYPES
// ============================================================================

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type AccountRestrictionStatus =
  | 'none'
  | 'extra_verification'
  | 'cooldown'
  | 'restricted';

export type AdminReviewStatus =
  | 'none'
  | 'pending_review'
  | 'monitoring'
  | 'cleared'
  | 'restricted';

export interface FraudPolicyConfig {
  maxClaimsPerHour: number;
  maxClaimsPer24Hours: number;
  failedClaimsBeforeExtraVerification: number;
  failedClaimsBeforeCooldown: number;
  unrelatedCategoriesThreshold: number;
  cooldownMinutes: number;
  mediumRiskThreshold: number;
  highRiskThreshold: number;
  updatedAt: string;
  updatedBy: string;
}

export interface RiskIndicator {
  code: string;
  label: string;
  weight: number;
  detail: string;
}

export interface VerificationAttemptRecord {
  id: string;
  claimId: string;
  userId: string;
  userName: string;
  reportId: string;
  reportTitle: string;
  reportCategory: string;
  aiScore: number;
  verdict: 'strong_match' | 'needs_review' | 'weak_match';
  outcome: ClaimStatus;
  extraVerificationProvided: boolean;
  lowEffortGuess: boolean;
  answerSignature: string;
  createdAt: string;
}

export interface AccountReviewRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  reason: string;
  status: 'pending' | 'approved' | 'denied';
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  resolutionNotes: string;
}

export interface AccountSecurityProfile {
  userId: string;
  userName: string;
  userEmail: string;
  totalClaims: number;
  successfulClaims: number;
  unsuccessfulClaims: number;
  pendingClaims: number;
  rejectedClaims: number;
  disputedClaims: number;
  distinctReportIds: string[];
  distinctCategories: string[];
  weakVerificationCount: number;
  consecutiveFailedClaims: number;
  bypassAttemptCount: number;
  claimsLast1Hour: number;
  claimsLast24Hours: number;
  riskScore: number;
  riskLevel: RiskLevel;
  riskIndicators: RiskIndicator[];
  riskExplanation: string;
  aiPatternSummary: string;
  restrictionStatus: AccountRestrictionStatus;
  cooldownUntil: string | null;
  restrictedUntil: string | null;
  adminReviewStatus: AdminReviewStatus;
  lastReviewedBy: string | null;
  lastReviewedAt: string | null;
  adminNotes: string;
  reviewRequest: AccountReviewRequest | null;
  lastClearedAt: string | null;
  updatedAt: string;
}

export interface SecurityAlertRecord {
  id: string;
  userId: string;
  userName: string;
  severity: RiskLevel;
  code:
    | 'multiple_failed_claims'
    | 'unrelated_items_pattern'
    | 'additional_verification_required'
    | 'high_risk_escalation'
    | 'rate_limit_exceeded'
    | 'bypass_attempt'
    | 'review_requested';
  title: string;
  message: string;
  relatedClaimId: string;
  relatedReportId: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
}

export interface SecurityAuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: 'admin' | 'system' | 'user';
  action: string;
  targetUserId: string;
  summary: string;
  createdAt: string;
}

export interface ClaimEligibilityResponse {
  allowed: boolean;
  requiresAdditionalVerification: boolean;
  additionalQuestions: string[];
  cooldownUntil: string | null;
  retryAfterSec: number;
  userMessage: string;
  canRequestReview: boolean;
  reviewRequestStatus: 'none' | 'pending' | 'approved' | 'denied';
}

export interface AdminSecurityOverview {
  policy: FraudPolicyConfig;
  profiles: AccountSecurityProfile[];
  attempts: VerificationAttemptRecord[];
  alerts: SecurityAlertRecord[];
  auditLogs: SecurityAuditLogEntry[];
  summary: {
    totalMonitoredAccounts: number;
    highRiskCount: number;
    mediumRiskCount: number;
    activeRestrictionsCount: number;
    openAlertsCount: number;
    pendingReviewRequestsCount: number;
  };
}

