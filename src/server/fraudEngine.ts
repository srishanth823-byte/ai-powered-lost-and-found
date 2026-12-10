import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AccountRestrictionStatus,
  AccountReviewRequest,
  AccountSecurityProfile,
  AdminReviewStatus,
  ClaimEligibilityResponse,
  FraudPolicyConfig,
  RiskIndicator,
  RiskLevel,
  SecurityAlertRecord,
  SecurityAuditLogEntry,
  VerificationAttemptRecord,
} from '../types';

export const DEFAULT_FRAUD_POLICY: FraudPolicyConfig = {
  maxClaimsPerHour: 3,
  maxClaimsPer24Hours: 6,
  failedClaimsBeforeExtraVerification: 2,
  failedClaimsBeforeCooldown: 3,
  unrelatedCategoriesThreshold: 3,
  cooldownMinutes: 60,
  mediumRiskThreshold: 35,
  highRiskThreshold: 65,
  updatedAt: new Date().toISOString(),
  updatedBy: 'system',
};

export const EXTRA_VERIFICATION_PROMPTS: string[] = [
  'Describe one private detail about this item that is not visible in the listing or from the outside (e.g., inside contents, engraved initials, lock-screen/wallpaper, or hidden mark).',
  'Provide any additional supporting context that confirms ownership (e.g., when/where you acquired it, accompanying items lost with it, or specific recent usage).',
];

export interface FraudSecurityStoreData {
  policy: FraudPolicyConfig;
  profiles: Record<string, AccountSecurityProfile>;
  attempts: VerificationAttemptRecord[];
  alerts: SecurityAlertRecord[];
  auditLogs: SecurityAuditLogEntry[];
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function atomicWriteJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function normalizeAnswerSignature(answers: string[]): string {
  return answers
    .map((a) =>
      a
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join(' | ');
}

function isLowEffortGuess(answers: string[]): boolean {
  const joined = normalizeAnswerSignature(answers);
  if (joined.length < 18) return true;
  const genericPhrases = [
    'i dont know',
    'not sure',
    'maybe',
    'just black',
    'normal',
    'standard',
    'mine',
    'my item',
    'forgot',
    'none',
    'no marks',
    'nothing',
  ];
  const tokens = joined.split(' ').filter((w) => w.length >= 2);
  if (tokens.length < 5) return true;
  const genericHits = genericPhrases.filter((p) => joined.includes(p)).length;
  return genericHits >= 2 && tokens.length < 12;
}

export class FraudDetectionEngine {
  private readonly storePath: string | null;
  private state: FraudSecurityStoreData;

  constructor(storePath: string | null) {
    this.storePath = storePath;
    this.state = this.loadStore();
  }

  private createEmptyStore(): FraudSecurityStoreData {
    return {
      policy: { ...DEFAULT_FRAUD_POLICY },
      profiles: {},
      attempts: [],
      alerts: [],
      auditLogs: [],
    };
  }

  private loadStore(): FraudSecurityStoreData {
    if (!this.storePath) {
      return this.createEmptyStore();
    }
    try {
      if (!fs.existsSync(this.storePath)) {
        const empty = this.createEmptyStore();
        atomicWriteJson(this.storePath, empty);
        return empty;
      }
      const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf-8')) as Partial<FraudSecurityStoreData>;
      return {
        policy: { ...DEFAULT_FRAUD_POLICY, ...(parsed.policy || {}) },
        profiles: parsed.profiles || {},
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      };
    } catch {
      return this.createEmptyStore();
    }
  }

  private persist(): void {
    // Keep bounded retention sizes for long-term stability
    if (this.state.attempts.length > 2000) {
      this.state.attempts = this.state.attempts.slice(-2000);
    }
    if (this.state.alerts.length > 600) {
      this.state.alerts = this.state.alerts.slice(-600);
    }
    if (this.state.auditLogs.length > 1000) {
      this.state.auditLogs = this.state.auditLogs.slice(-1000);
    }
    if (this.storePath) {
      atomicWriteJson(this.storePath, this.state);
    }
  }

  public getPolicy(): FraudPolicyConfig {
    return { ...this.state.policy };
  }

  public updatePolicy(
    partial: Partial<FraudPolicyConfig>,
    admin: { uid: string; email: string; displayName?: string }
  ): FraudPolicyConfig {
    const clamp = (val: unknown, fallback: number, min: number, max: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
    };

    const next: FraudPolicyConfig = {
      maxClaimsPerHour: clamp(partial.maxClaimsPerHour, this.state.policy.maxClaimsPerHour, 1, 20),
      maxClaimsPer24Hours: clamp(partial.maxClaimsPer24Hours, this.state.policy.maxClaimsPer24Hours, 2, 50),
      failedClaimsBeforeExtraVerification: clamp(
        partial.failedClaimsBeforeExtraVerification,
        this.state.policy.failedClaimsBeforeExtraVerification,
        1,
        10
      ),
      failedClaimsBeforeCooldown: clamp(
        partial.failedClaimsBeforeCooldown,
        this.state.policy.failedClaimsBeforeCooldown,
        2,
        15
      ),
      unrelatedCategoriesThreshold: clamp(
        partial.unrelatedCategoriesThreshold,
        this.state.policy.unrelatedCategoriesThreshold,
        2,
        8
      ),
      cooldownMinutes: clamp(partial.cooldownMinutes, this.state.policy.cooldownMinutes, 5, 1440),
      mediumRiskThreshold: clamp(partial.mediumRiskThreshold, this.state.policy.mediumRiskThreshold, 20, 60),
      highRiskThreshold: clamp(partial.highRiskThreshold, this.state.policy.highRiskThreshold, 50, 95),
      updatedAt: new Date().toISOString(),
      updatedBy: admin.email || admin.uid,
    };

    if (next.highRiskThreshold <= next.mediumRiskThreshold + 10) {
      next.highRiskThreshold = Math.min(95, next.mediumRiskThreshold + 20);
    }
    if (next.maxClaimsPer24Hours < next.maxClaimsPerHour) {
      next.maxClaimsPer24Hours = next.maxClaimsPerHour * 2;
    }

    this.state.policy = next;
    this.appendAuditLog({
      actorId: admin.uid,
      actorEmail: admin.email,
      actorRole: 'admin',
      action: 'policy_updated',
      targetUserId: 'system',
      summary: `Updated claim rate limits (${next.maxClaimsPerHour}/hr, ${next.maxClaimsPer24Hours}/24h, ${next.cooldownMinutes}m cooldown) and risk thresholds (Medium >= ${next.mediumRiskThreshold}, High >= ${next.highRiskThreshold}).`,
    });

    // Recompute risk levels across accounts with updated thresholds
    for (const uid of Object.keys(this.state.profiles)) {
      this.recomputeRiskProfile(uid, Date.now());
    }
    this.persist();
    return { ...next };
  }

  private ensureProfile(user: { uid: string; email?: string; displayName?: string }): AccountSecurityProfile {
    const existing = this.state.profiles[user.uid];
    if (existing) {
      if (user.email && !existing.userEmail) existing.userEmail = user.email;
      if (user.displayName && existing.userName === 'Campus Member') {
        existing.userName = user.displayName;
      }
      return existing;
    }
    const nowIso = new Date().toISOString();
    const fresh: AccountSecurityProfile = {
      userId: user.uid,
      userName: (user.displayName || user.email?.split('@')[0] || 'Campus Member').slice(0, 80),
      userEmail: (user.email || '').slice(0, 160),
      totalClaims: 0,
      successfulClaims: 0,
      unsuccessfulClaims: 0,
      pendingClaims: 0,
      rejectedClaims: 0,
      disputedClaims: 0,
      distinctReportIds: [],
      distinctCategories: [],
      weakVerificationCount: 0,
      consecutiveFailedClaims: 0,
      bypassAttemptCount: 0,
      claimsLast1Hour: 0,
      claimsLast24Hours: 0,
      riskScore: 0,
      riskLevel: 'LOW',
      riskIndicators: [],
      riskExplanation: 'Normal account activity with no suspicious claim patterns detected.',
      aiPatternSummary: '',
      restrictionStatus: 'none',
      cooldownUntil: null,
      restrictedUntil: null,
      adminReviewStatus: 'none',
      lastReviewedBy: null,
      lastReviewedAt: null,
      adminNotes: '',
      reviewRequest: null,
      lastClearedAt: null,
      updatedAt: nowIso,
    };
    this.state.profiles[user.uid] = fresh;
    return fresh;
  }

  private appendAuditLog(entry: Omit<SecurityAuditLogEntry, 'id' | 'createdAt'>): SecurityAuditLogEntry {
    const record: SecurityAuditLogEntry = {
      id: makeId('audit'),
      ...entry,
      createdAt: new Date().toISOString(),
    };
    this.state.auditLogs.push(record);
    return record;
  }

  private emitAlert(params: {
    userId: string;
    userName: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    code: SecurityAlertRecord['code'];
    title: string;
    message: string;
    relatedClaimId?: string;
    relatedReportId?: string;
  }): SecurityAlertRecord | null {
    // Deduplicate identical active alert for the same user & code within 15 minutes
    const cutoff = Date.now() - 15 * 60 * 1000;
    const duplicate = this.state.alerts.find(
      (a) =>
        a.userId === params.userId &&
        a.code === params.code &&
        a.status === 'open' &&
        Date.parse(a.createdAt) >= cutoff
    );
    if (duplicate) {
      duplicate.message = params.message;
      duplicate.severity = params.severity;
      return null;
    }

    const alert: SecurityAlertRecord = {
      id: makeId('sec_alert'),
      userId: params.userId,
      userName: params.userName,
      severity: params.severity,
      code: params.code,
      title: params.title,
      message: params.message,
      relatedClaimId: params.relatedClaimId || '',
      relatedReportId: params.relatedReportId || '',
      status: 'open',
      createdAt: new Date().toISOString(),
      resolvedBy: null,
      resolvedAt: null,
    };
    this.state.alerts.push(alert);
    return alert;
  }

  /**
   * Computes an explainable, behavior-grounded risk score (0-100) from actual
   * recorded claim & verification history. Never uses random numbers.
   */
  public recomputeRiskProfile(userId: string, nowMs = Date.now()): AccountSecurityProfile {
    const profile = this.state.profiles[userId];
    if (!profile) {
      throw new Error(`Security profile not found for ${userId}`);
    }

    const policy = this.state.policy;
    const clearedMs = profile.lastClearedAt ? Date.parse(profile.lastClearedAt) : 0;

    // Filter user's attempts; all-time counters stay preserved, while active risk
    // focuses on events after the most recent Admin "Clear & Restore" action.
    const allAttempts = this.state.attempts.filter((a) => a.userId === userId);
    const activeAttempts = allAttempts.filter((a) => Date.parse(a.createdAt) > clearedMs);

    const oneHourAgo = nowMs - 60 * 60 * 1000;
    const oneDayAgo = nowMs - 24 * 60 * 60 * 1000;
    const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;

    const recent1h = activeAttempts.filter((a) => Date.parse(a.createdAt) >= oneHourAgo);
    const recent24h = activeAttempts.filter((a) => Date.parse(a.createdAt) >= oneDayAgo);
    const recent7d = activeAttempts.filter((a) => Date.parse(a.createdAt) >= sevenDaysAgo);

    const isUnsuccessfulAttempt = (a: VerificationAttemptRecord) =>
      a.outcome === 'rejected' ||
      a.outcome === 'disputed' ||
      a.verdict === 'weak_match' ||
      a.aiScore < 45;

    const isSuccessfulAttempt = (a: VerificationAttemptRecord) =>
      a.outcome === 'approved' || a.outcome === 'returned';

    // All-time profile counters
    profile.totalClaims = allAttempts.length;
    profile.successfulClaims = allAttempts.filter(isSuccessfulAttempt).length;
    profile.rejectedClaims = allAttempts.filter((a) => a.outcome === 'rejected').length;
    profile.disputedClaims = allAttempts.filter((a) => a.outcome === 'disputed').length;
    profile.unsuccessfulClaims = allAttempts.filter(isUnsuccessfulAttempt).length;
    profile.pendingClaims = allAttempts.filter(
      (a) => a.outcome === 'pending' || a.outcome === 'under_verification'
    ).length;
    profile.weakVerificationCount = allAttempts.filter(
      (a) => a.verdict === 'weak_match' || a.aiScore < 45
    ).length;
    profile.distinctReportIds = Array.from(new Set(allAttempts.map((a) => a.reportId)));
    profile.distinctCategories = Array.from(new Set(allAttempts.map((a) => a.reportCategory)));
    profile.claimsLast1Hour = recent1h.length;
    profile.claimsLast24Hours = recent24h.length;

    // Active-window risk indicators (post-clear)
    const activeFailed = activeAttempts.filter(isUnsuccessfulAttempt);
    const recent7dFailed = recent7d.filter(isUnsuccessfulAttempt);
    const failedDistinctReports = new Set(activeFailed.map((a) => a.reportId));
    const failedDistinctCategories = new Set(activeFailed.map((a) => a.reportCategory));
    const activeDistinctCategories = new Set(recent7d.map((a) => a.reportCategory));

    // Consecutive failed claims at the tail of activeAttempts
    let consecutiveFails = 0;
    for (let i = activeAttempts.length - 1; i >= 0; i--) {
      if (isUnsuccessfulAttempt(activeAttempts[i])) {
        consecutiveFails++;
      } else if (isSuccessfulAttempt(activeAttempts[i]) || activeAttempts[i].aiScore >= 70) {
        break;
      }
    }
    profile.consecutiveFailedClaims = consecutiveFails;

    // Detect low-effort / duplicate copy-paste guessing across different items
    const lowEffortCount = activeFailed.filter((a) => a.lowEffortGuess).length;
    const answerSignatures = new Map<string, Set<string>>();
    for (const a of activeAttempts) {
      if (a.answerSignature.length >= 6) {
        const set = answerSignatures.get(a.answerSignature) || new Set<string>();
        set.add(a.reportId);
        answerSignatures.set(a.answerSignature, set);
      }
    }
    const repeatedSameAnswerAcrossItems = Array.from(answerSignatures.values()).some(
      (reportSet) => reportSet.size >= 2
    );

    const indicators: RiskIndicator[] = [];
    let score = 0;

    // 1. Repeated unsuccessful claims (Fairness: 1 single failed claim only adds a tiny observation)
    if (recent7dFailed.length === 1) {
      indicators.push({
        code: 'single_unsuccessful_claim',
        label: '1 unsuccessful verification attempt',
        weight: 8,
        detail: 'First unsuccessful claim recorded; normal allowance preserved without penalty.',
      });
      score += 8;
    } else if (recent7dFailed.length === 2) {
      indicators.push({
        code: 'repeated_unsuccessful_claims',
        label: '2 unsuccessful ownership claims',
        weight: 26,
        detail: `Account has 2 unsuccessful verification attempts across ${failedDistinctReports.size} item(s).`,
      });
      score += 26;
    } else if (recent7dFailed.length >= 3) {
      const pts = Math.min(46, 36 + (recent7dFailed.length - 3) * 5);
      indicators.push({
        code: 'persistent_unsuccessful_claims',
        label: `${recent7dFailed.length} unsuccessful ownership claims`,
        weight: pts,
        detail: `${recent7dFailed.length} failed or rejected verification attempts in the past 7 days.`,
      });
      score += pts;
    }

    // 2. Claiming multiple distinct found items unsuccessfully
    if (failedDistinctReports.size === 2) {
      indicators.push({
        code: 'multiple_distinct_items_failed',
        label: 'Unsuccessful claims on 2 different found items',
        weight: 10,
        detail: 'Repeated attempts on separate found listings without matching ownership marks.',
      });
      score += 10;
    } else if (failedDistinctReports.size >= 3) {
      const pts = Math.min(24, 16 + (failedDistinctReports.size - 3) * 4);
      indicators.push({
        code: 'repeated_distinct_items_failed',
        label: `Unsuccessful claims on ${failedDistinctReports.size} different found items`,
        weight: pts,
        detail: `Account attempted to claim ${failedDistinctReports.size} distinct found items with weak or rejected proof.`,
      });
      score += pts;
    }

    // 3. Unrelated item categories pattern (e.g., Smartphone -> Laptop -> Wallet -> Keys)
    if (failedDistinctCategories.size >= policy.unrelatedCategoriesThreshold) {
      const pts = Math.min(26, 20 + (failedDistinctCategories.size - policy.unrelatedCategoriesThreshold) * 6);
      indicators.push({
        code: 'unrelated_categories_claimed',
        label: `Unrelated categories claimed (${Array.from(failedDistinctCategories).join(', ')})`,
        weight: pts,
        detail: `Submitted unsuccessful claims across ${failedDistinctCategories.size} unrelated item categories.`,
      });
      score += pts;
    } else if (
      failedDistinctCategories.size === 2 &&
      recent7dFailed.length >= 2
    ) {
      indicators.push({
        code: 'cross_category_failed_claims',
        label: `Cross-category failed claims (${Array.from(failedDistinctCategories).join(', ')})`,
        weight: 8,
        detail: 'Unsuccessful verification across 2 different item categories.',
      });
      score += 8;
    } else if (activeDistinctCategories.size >= 4 && recent24h.length >= 4 && profile.successfulClaims === 0) {
      indicators.push({
        code: 'broad_category_sweep',
        label: `Claims spanning ${activeDistinctCategories.size} categories in 24h`,
        weight: 14,
        detail: 'High category breadth in a short window without prior verified recoveries.',
      });
      score += 14;
    }

    // 4. Unusual submission frequency
    if (recent1h.length >= policy.maxClaimsPerHour) {
      indicators.push({
        code: 'high_hourly_velocity',
        label: `${recent1h.length} claims submitted within 1 hour`,
        weight: 14,
        detail: `Reached or exceeded hourly claim threshold (${policy.maxClaimsPerHour}/hr).`,
      });
      score += 14;
    } else if (recent24h.length >= policy.maxClaimsPer24Hours) {
      indicators.push({
        code: 'high_daily_velocity',
        label: `${recent24h.length} claims submitted within 24 hours`,
        weight: 12,
        detail: `Reached daily claim threshold (${policy.maxClaimsPer24Hours}/24h).`,
      });
      score += 12;
    }

    // 5. Guessing / repeated incorrect verification answers
    if (consecutiveFails >= 3) {
      indicators.push({
        code: 'consecutive_verification_failures',
        label: `${consecutiveFails} consecutive failed verifications`,
        weight: 12,
        detail: 'Multiple back-to-back verification challenges failed without accurate identifying details.',
      });
      score += 12;
    }
    if (lowEffortCount >= 2 || repeatedSameAnswerAcrossItems) {
      indicators.push({
        code: 'generic_or_repeated_guesses',
        label: 'Generic or reused verification answers',
        weight: 10,
        detail: repeatedSameAnswerAcrossItems
          ? 'Reused identical verification answers across different found items.'
          : 'Repeated short or generic guessing answers lacking specific ownership marks.',
      });
      score += 10;
    }

    // 6. Attempts to bypass active cooldown or restriction
    if (profile.bypassAttemptCount > 0) {
      const pts = Math.min(20, profile.bypassAttemptCount * 10);
      indicators.push({
        code: 'restriction_bypass_attempts',
        label: `${profile.bypassAttemptCount} claim attempt(s) during cooldown`,
        weight: pts,
        detail: 'User repeatedly attempted to submit claims while temporary cooldown was active.',
      });
      score += pts;
    }

    // 7. Fairness trust credit: Verified successful recoveries reduce false-positive risk
    const activeSuccesses = activeAttempts.filter(isSuccessfulAttempt).length;
    const totalTrustRecoveries = Math.max(activeSuccesses, profile.successfulClaims);
    if (totalTrustRecoveries > 0 && score > 0) {
      const credit = Math.min(24, totalTrustRecoveries * 12);
      indicators.push({
        code: 'verified_recovery_trust_credit',
        label: `${totalTrustRecoveries} verified recovery history credit`,
        weight: -credit,
        detail: 'Legitimate approved/returned ownership history lowers risk score to prevent false positives.',
      });
      score -= credit;
    }

    // Fairness safeguard: Never assign HIGH risk from a single indicator or a single failed claim alone
    const positiveIndicators = indicators.filter((ind) => ind.weight > 0);
    if (recent7dFailed.length <= 1 && profile.bypassAttemptCount === 0 && recent1h.length < policy.maxClaimsPerHour) {
      score = Math.min(score, policy.mediumRiskThreshold - 1);
    }
    if (positiveIndicators.length < 2) {
      score = Math.min(score, policy.highRiskThreshold - 1);
    }

    profile.riskScore = Math.max(0, Math.min(100, Math.round(score)));
    profile.riskIndicators = indicators;

    const nextLevel: RiskLevel =
      profile.riskScore >= policy.highRiskThreshold
        ? 'HIGH'
        : profile.riskScore >= policy.mediumRiskThreshold
        ? 'MEDIUM'
        : 'LOW';
    profile.riskLevel = nextLevel;

    // Build human-readable explanation for administrators
    if (positiveIndicators.length === 0) {
      profile.riskExplanation =
        profile.successfulClaims > 0
          ? `Trusted recovery history (${profile.successfulClaims} verified recovery). No suspicious indicators active.`
          : 'Normal account activity with no suspicious claim patterns detected.';
    } else {
      const reasons = positiveIndicators.map((i) => i.label).join('; ');
      profile.riskExplanation = `${nextLevel} risk (${profile.riskScore}/100): ${reasons}.`;
    }

    // Clear expired cooldowns / temporary restrictions automatically
    if (profile.cooldownUntil && Date.parse(profile.cooldownUntil) <= nowMs) {
      profile.cooldownUntil = null;
      if (profile.restrictionStatus === 'cooldown') {
        profile.restrictionStatus =
          profile.riskLevel === 'MEDIUM' || profile.riskLevel === 'HIGH'
            ? 'extra_verification'
            : 'none';
      }
    }
    if (profile.restrictedUntil && Date.parse(profile.restrictedUntil) <= nowMs) {
      profile.restrictedUntil = null;
      if (profile.restrictionStatus === 'restricted') {
        profile.restrictionStatus =
          profile.riskLevel === 'MEDIUM' || profile.riskLevel === 'HIGH'
            ? 'extra_verification'
            : 'none';
      }
    }

    // Escalate restrictionStatus smoothly when risk increases (never overwriting active admin restriction)
    if (profile.restrictionStatus !== 'restricted') {
      if (profile.cooldownUntil && Date.parse(profile.cooldownUntil) > nowMs) {
        profile.restrictionStatus = 'cooldown';
      } else if (profile.riskLevel === 'MEDIUM' || profile.riskLevel === 'HIGH') {
        profile.restrictionStatus = 'extra_verification';
      } else if (profile.adminReviewStatus !== 'monitoring') {
        profile.restrictionStatus = 'none';
      }
    }

    if (profile.riskLevel === 'HIGH' && profile.adminReviewStatus === 'none') {
      profile.adminReviewStatus = 'pending_review';
    }

    profile.updatedAt = new Date(nowMs).toISOString();
    return profile;
  }

  /**
   * Returns strictly sanitized, user-safe eligibility information.
   * NEVER leaks numeric risk scores, fraud labels, or internal security history.
   */
  public checkClaimEligibility(
    user: { uid: string; email?: string; displayName?: string },
    nowMs = Date.now(),
    recordBypassIfBlocked = false
  ): ClaimEligibilityResponse & {
    internalRiskLevel: RiskLevel;
    internalRiskScore: number;
    blockedReasonCode?: string;
  } {
    const profile = this.ensureProfile(user);
    this.recomputeRiskProfile(user.uid, nowMs);
    const policy = this.state.policy;

    const activeCooldownMs = profile.cooldownUntil ? Date.parse(profile.cooldownUntil) : 0;
    const activeRestrictionMs = profile.restrictedUntil ? Date.parse(profile.restrictedUntil) : 0;

    // 1. Check active admin temporary restriction
    if (profile.restrictionStatus === 'restricted' && activeRestrictionMs > nowMs) {
      const retryAfterSec = Math.ceil((activeRestrictionMs - nowMs) / 1000);
      if (recordBypassIfBlocked) {
        profile.bypassAttemptCount += 1;
        this.recomputeRiskProfile(user.uid, nowMs);
        this.emitAlert({
          userId: profile.userId,
          userName: profile.userName,
          severity: 'HIGH',
          code: 'bypass_attempt',
          title: 'Claim Attempt During Active Restriction',
          message: `${profile.userName} attempted to submit a claim while temporarily restricted (${profile.bypassAttemptCount} attempt(s)).`,
        });
        this.persist();
      }
      return {
        allowed: false,
        requiresAdditionalVerification: true,
        additionalQuestions: EXTRA_VERIFICATION_PROMPTS,
        cooldownUntil: profile.restrictedUntil,
        retryAfterSec,
        userMessage:
          'Claim submissions are temporarily paused on your account while our team completes a quick verification check. If you genuinely lost an item, you can request a review below.',
        canRequestReview: true,
        reviewRequestStatus: profile.reviewRequest?.status || 'none',
        internalRiskLevel: profile.riskLevel,
        internalRiskScore: profile.riskScore,
        blockedReasonCode: 'admin_temporary_restriction',
      };
    }

    // 2. Check active automated cooldown
    if (activeCooldownMs > nowMs) {
      const retryAfterSec = Math.ceil((activeCooldownMs - nowMs) / 1000);
      const minsLeft = Math.max(1, Math.ceil(retryAfterSec / 60));
      if (recordBypassIfBlocked) {
        profile.bypassAttemptCount += 1;
        this.recomputeRiskProfile(user.uid, nowMs);
        this.emitAlert({
          userId: profile.userId,
          userName: profile.userName,
          severity: 'HIGH',
          code: 'bypass_attempt',
          title: 'Repeated Claim Attempt During Cooldown',
          message: `${profile.userName} attempted to submit another claim while a ${policy.cooldownMinutes}-minute cooldown was active.`,
        });
        this.persist();
      }
      return {
        allowed: false,
        requiresAdditionalVerification: true,
        additionalQuestions: EXTRA_VERIFICATION_PROMPTS,
        cooldownUntil: profile.cooldownUntil,
        retryAfterSec,
        userMessage: `You've submitted several verification attempts recently. Please wait about ${minsLeft} minute${minsLeft === 1 ? '' : 's'} before submitting another claim, or request an administrator review if you need immediate assistance recovering your belongings.`,
        canRequestReview: true,
        reviewRequestStatus: profile.reviewRequest?.status || 'none',
        internalRiskLevel: profile.riskLevel,
        internalRiskScore: profile.riskScore,
        blockedReasonCode: 'cooldown_active',
      };
    }

    // 3. Check rolling hourly rate limit
    if (profile.claimsLast1Hour >= policy.maxClaimsPerHour) {
      const oldestInHour = this.state.attempts
        .filter(
          (a) =>
            a.userId === user.uid && Date.parse(a.createdAt) >= nowMs - 60 * 60 * 1000
        )
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))[0];
      const nextSlotMs = oldestInHour
        ? Date.parse(oldestInHour.createdAt) + 60 * 60 * 1000
        : nowMs + 15 * 60 * 1000;
      const retryAfterSec = Math.max(60, Math.ceil((nextSlotMs - nowMs) / 1000));
      const minsLeft = Math.max(1, Math.ceil(retryAfterSec / 60));

      if (recordBypassIfBlocked) {
        this.emitAlert({
          userId: profile.userId,
          userName: profile.userName,
          severity: 'MEDIUM',
          code: 'rate_limit_exceeded',
          title: 'Unusual Claiming Activity Identified',
          message: `${profile.userName} exceeded the hourly claim submission limit (${policy.maxClaimsPerHour} claims/hour).`,
        });
        this.persist();
      }

      return {
        allowed: false,
        requiresAdditionalVerification: true,
        additionalQuestions: EXTRA_VERIFICATION_PROMPTS,
        cooldownUntil: new Date(nextSlotMs).toISOString(),
        retryAfterSec,
        userMessage: `To keep found items protected, accounts can submit up to ${policy.maxClaimsPerHour} ownership claims per hour. Please try again in about ${minsLeft} minute${minsLeft === 1 ? '' : 's'}, or request a quick review if you lost multiple belongings at once.`,
        canRequestReview: true,
        reviewRequestStatus: profile.reviewRequest?.status || 'none',
        internalRiskLevel: profile.riskLevel,
        internalRiskScore: profile.riskScore,
        blockedReasonCode: 'hourly_rate_limit',
      };
    }

    // 4. Check rolling 24-hour rate limit
    if (profile.claimsLast24Hours >= policy.maxClaimsPer24Hours) {
      const cooldownUntil = new Date(nowMs + policy.cooldownMinutes * 60 * 1000).toISOString();
      if (recordBypassIfBlocked) {
        this.emitAlert({
          userId: profile.userId,
          userName: profile.userName,
          severity: 'MEDIUM',
          code: 'rate_limit_exceeded',
          title: 'Unusual Claiming Activity Identified',
          message: `${profile.userName} reached the 24-hour claim submission cap (${policy.maxClaimsPer24Hours} claims/24h).`,
        });
        this.persist();
      }
      return {
        allowed: false,
        requiresAdditionalVerification: true,
        additionalQuestions: EXTRA_VERIFICATION_PROMPTS,
        cooldownUntil,
        retryAfterSec: policy.cooldownMinutes * 60,
        userMessage: `You've reached the daily limit of ${policy.maxClaimsPer24Hours} ownership claims. If you misplaced multiple items today, please request an administrator review so our team can assist you directly.`,
        canRequestReview: true,
        reviewRequestStatus: profile.reviewRequest?.status || 'none',
        internalRiskLevel: profile.riskLevel,
        internalRiskScore: profile.riskScore,
        blockedReasonCode: 'daily_rate_limit',
      };
    }

    // 5. Allowed — check if additional ownership verification is required
    const requiresAdditionalVerification =
      profile.restrictionStatus === 'extra_verification' ||
      profile.riskLevel === 'MEDIUM' ||
      profile.riskLevel === 'HIGH' ||
      profile.consecutiveFailedClaims >= policy.failedClaimsBeforeExtraVerification;

    return {
      allowed: true,
      requiresAdditionalVerification,
      additionalQuestions: requiresAdditionalVerification ? EXTRA_VERIFICATION_PROMPTS : [],
      cooldownUntil: null,
      retryAfterSec: 0,
      userMessage: requiresAdditionalVerification
        ? 'Additional ownership verification is required for this claim. Please provide specific non-public details to help confirm the item belongs to you.'
        : '',
      canRequestReview: requiresAdditionalVerification || profile.unsuccessfulClaims >= 2,
      reviewRequestStatus: profile.reviewRequest?.status || 'none',
      internalRiskLevel: profile.riskLevel,
      internalRiskScore: profile.riskScore,
    };
  }

  /**
   * Records a newly evaluated ownership verification attempt, updates risk scores,
   * triggers temporary cooldowns on persistent suspicious patterns, and emits
   * internal security alerts for administrators.
   */
  public recordClaimVerificationAttempt(params: {
    user: { uid: string; email?: string; displayName?: string };
    reportId: string;
    reportTitle: string;
    reportCategory: string;
    questions: string[];
    answers: string[];
    aiScore: number;
    verdict: 'strong_match' | 'needs_review' | 'weak_match';
    extraVerificationProvided: boolean;
    claimId?: string;
    nowMs?: number;
  }): {
    attempt: VerificationAttemptRecord;
    profile: AccountSecurityProfile;
    emittedAlerts: SecurityAlertRecord[];
    cooldownTriggered: boolean;
  } {
    const nowMs = params.nowMs ?? Date.now();
    const profile = this.ensureProfile(params.user);
    const prevLevel = profile.riskLevel;
    const policy = this.state.policy;

    const attempt: VerificationAttemptRecord = {
      id: makeId('vatt'),
      claimId: params.claimId || '',
      userId: params.user.uid,
      userName: profile.userName,
      reportId: params.reportId,
      reportTitle: params.reportTitle.slice(0, 120),
      reportCategory: params.reportCategory.slice(0, 60),
      aiScore: params.aiScore,
      verdict: params.verdict,
      outcome: params.aiScore >= 60 ? 'under_verification' : 'pending',
      extraVerificationProvided: params.extraVerificationProvided,
      lowEffortGuess: isLowEffortGuess(params.answers),
      answerSignature: normalizeAnswerSignature(params.answers).slice(0, 240),
      createdAt: new Date(nowMs).toISOString(),
    };

    this.state.attempts.push(attempt);
    this.recomputeRiskProfile(params.user.uid, nowMs);

    const emittedAlerts: SecurityAlertRecord[] = [];
    let cooldownTriggered = false;

    const isWeak = params.verdict === 'weak_match' || params.aiScore < 45;
    const clearedMs = profile.lastClearedAt ? Date.parse(profile.lastClearedAt) : 0;
    const activeAttempts = this.state.attempts.filter(
      (a) => a.userId === params.user.uid && Date.parse(a.createdAt) > clearedMs
    );
    const activeFailed = activeAttempts.filter(
      (a) => a.outcome === 'rejected' || a.verdict === 'weak_match' || a.aiScore < 45
    );
    const failedCategories = new Set(activeFailed.map((a) => a.reportCategory));

    // Escalate cooldown if persistent suspicious behavior meets policy thresholds
    if (
      isWeak &&
      (activeFailed.length >= policy.failedClaimsBeforeCooldown || profile.riskLevel === 'HIGH') &&
      profile.restrictionStatus !== 'restricted'
    ) {
      profile.cooldownUntil = new Date(nowMs + policy.cooldownMinutes * 60 * 1000).toISOString();
      profile.restrictionStatus = 'cooldown';
      cooldownTriggered = true;

      this.appendAuditLog({
        actorId: 'system_fraud_engine',
        actorEmail: 'security@retrace.internal',
        actorRole: 'system',
        action: 'cooldown_triggered',
        targetUserId: profile.userId,
        summary: `Applied ${policy.cooldownMinutes}-minute claim cooldown after ${activeFailed.length} unsuccessful claims across ${failedCategories.size} category/categories (Risk ${profile.riskScore}/100, ${profile.riskLevel}).`,
      });
    }

    // Emit internal real-time security notifications
    if (activeFailed.length >= 2 && isWeak) {
      const a1 = this.emitAlert({
        userId: profile.userId,
        userName: profile.userName,
        severity: profile.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM',
        code: 'multiple_failed_claims',
        title: 'Multiple Unsuccessful Ownership Claims Detected',
        message: `${profile.userName} recorded ${activeFailed.length} unsuccessful ownership verification attempts (latest: "${params.reportTitle}", score ${params.aiScore}%).`,
        relatedClaimId: attempt.claimId,
        relatedReportId: params.reportId,
      });
      if (a1) emittedAlerts.push(a1);
    }

    if (failedCategories.size >= policy.unrelatedCategoriesThreshold) {
      const a2 = this.emitAlert({
        userId: profile.userId,
        userName: profile.userName,
        severity: 'HIGH',
        code: 'unrelated_items_pattern',
        title: 'Unusual Claiming Activity Identified',
        message: `${profile.userName} unsuccessfully attempted to claim items across ${failedCategories.size} unrelated categories (${Array.from(failedCategories).join(', ')}).`,
        relatedClaimId: attempt.claimId,
        relatedReportId: params.reportId,
      });
      if (a2) emittedAlerts.push(a2);
    }

    if (prevLevel === 'LOW' && profile.riskLevel === 'MEDIUM') {
      const a3 = this.emitAlert({
        userId: profile.userId,
        userName: profile.userName,
        severity: 'MEDIUM',
        code: 'additional_verification_required',
        title: 'Additional Ownership Verification Required',
        message: `${profile.userName} moved to MEDIUM risk (${profile.riskScore}/100). Future claims now require private supporting verification details.`,
        relatedClaimId: attempt.claimId,
        relatedReportId: params.reportId,
      });
      if (a3) emittedAlerts.push(a3);
    }

    if (profile.riskLevel === 'HIGH' && prevLevel !== 'HIGH') {
      profile.adminReviewStatus = 'pending_review';
      const a4 = this.emitAlert({
        userId: profile.userId,
        userName: profile.userName,
        severity: 'HIGH',
        code: 'high_risk_escalation',
        title: 'High-Risk Account Escalated for Administrator Review',
        message: `${profile.userName} reached HIGH risk (${profile.riskScore}/100): ${profile.riskExplanation}`,
        relatedClaimId: attempt.claimId,
        relatedReportId: params.reportId,
      });
      if (a4) emittedAlerts.push(a4);

      this.appendAuditLog({
        actorId: 'system_fraud_engine',
        actorEmail: 'security@retrace.internal',
        actorRole: 'system',
        action: 'risk_escalated_high',
        targetUserId: profile.userId,
        summary: `Account escalated to HIGH risk (${profile.riskScore}/100). ${profile.riskExplanation}`,
      });
    }

    this.persist();
    return { attempt, profile: { ...profile }, emittedAlerts, cooldownTriggered };
  }

  /**
   * Attaches the Firestore claimId to the most recent verification attempt
   * and updates claim outcome when a Finder or Admin approves, returns, rejects, or disputes.
   */
  public recordClaimOutcome(params: {
    claimId: string;
    claimantId: string;
    claimantName?: string;
    reportId: string;
    reportTitle?: string;
    reportCategory?: string;
    status: 'pending' | 'under_verification' | 'approved' | 'returned' | 'rejected' | 'disputed';
    actorId: string;
    actorEmail?: string;
    nowMs?: number;
  }): { profile: AccountSecurityProfile; emittedAlerts: SecurityAlertRecord[] } {
    const nowMs = params.nowMs ?? Date.now();
    const profile = this.ensureProfile({
      uid: params.claimantId,
      displayName: params.claimantName,
    });

    // Find matching attempt by claimId, or latest attempt for same user+reportId
    let attempt = this.state.attempts.find((a) => a.claimId === params.claimId);
    if (!attempt) {
      attempt = [...this.state.attempts]
        .reverse()
        .find((a) => a.userId === params.claimantId && a.reportId === params.reportId);
    }

    if (attempt) {
      attempt.claimId = params.claimId;
      attempt.outcome = params.status;
    } else {
      this.state.attempts.push({
        id: makeId('vatt'),
        claimId: params.claimId,
        userId: params.claimantId,
        userName: profile.userName,
        reportId: params.reportId,
        reportTitle: (params.reportTitle || 'Found Item').slice(0, 120),
        reportCategory: (params.reportCategory || 'Other').slice(0, 60),
        aiScore: params.status === 'returned' || params.status === 'approved' ? 85 : 35,
        verdict:
          params.status === 'returned' || params.status === 'approved'
            ? 'strong_match'
            : params.status === 'rejected'
            ? 'weak_match'
            : 'needs_review',
        outcome: params.status,
        extraVerificationProvided: false,
        lowEffortGuess: false,
        answerSignature: '',
        createdAt: new Date(nowMs).toISOString(),
      });
    }

    this.recomputeRiskProfile(params.claimantId, nowMs);
    const emittedAlerts: SecurityAlertRecord[] = [];

    if (params.status === 'rejected' || params.status === 'disputed') {
      const policy = this.state.policy;
      const clearedMs = profile.lastClearedAt ? Date.parse(profile.lastClearedAt) : 0;
      const activeFailed = this.state.attempts.filter(
        (a) =>
          a.userId === params.claimantId &&
          Date.parse(a.createdAt) > clearedMs &&
          (a.outcome === 'rejected' || a.outcome === 'disputed' || a.verdict === 'weak_match' || a.aiScore < 45)
      );

      if (activeFailed.length >= policy.failedClaimsBeforeCooldown && profile.restrictionStatus !== 'restricted') {
        profile.cooldownUntil = new Date(nowMs + policy.cooldownMinutes * 60 * 1000).toISOString();
        profile.restrictionStatus = 'cooldown';
      }

      if (activeFailed.length >= 2) {
        const alert = this.emitAlert({
          userId: profile.userId,
          userName: profile.userName,
          severity: profile.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM',
          code: 'multiple_failed_claims',
          title: 'Multiple Unsuccessful Ownership Claims Detected',
          message: `Claim for "${params.reportTitle || 'item'}" was marked ${params.status}. Account now has ${activeFailed.length} unsuccessful claim(s) (Risk ${profile.riskScore}/100).`,
          relatedClaimId: params.claimId,
          relatedReportId: params.reportId,
        });
        if (alert) emittedAlerts.push(alert);
      }
    }

    if (params.status === 'returned') {
      this.appendAuditLog({
        actorId: params.actorId,
        actorEmail: params.actorEmail || '',
        actorRole: 'system',
        action: 'verified_recovery_recorded',
        targetUserId: profile.userId,
        summary: `Verified successful recovery recorded for "${params.reportTitle || params.reportId}". Updated risk score: ${profile.riskScore}/100 (${profile.riskLevel}).`,
      });
    }

    this.persist();
    return { profile: { ...profile }, emittedAlerts };
  }

  /**
   * Allows a genuine user to submit a fair review appeal when flagged or paused.
   */
  public submitUserReviewRequest(params: {
    user: { uid: string; email?: string; displayName?: string };
    reason: string;
  }): { request: AccountReviewRequest; alert: SecurityAlertRecord | null } {
    const profile = this.ensureProfile(params.user);
    const cleanReason = params.reason.trim().slice(0, 600);
    if (cleanReason.length < 10) {
      throw new Error('Please explain your situation briefly (at least 10 characters) so an administrator can review.');
    }

    const request: AccountReviewRequest = {
      id: makeId('rev'),
      userId: profile.userId,
      userName: profile.userName,
      userEmail: profile.userEmail,
      reason: cleanReason,
      status: 'pending',
      submittedAt: new Date().toISOString(),
      reviewedBy: null,
      reviewedAt: null,
      resolutionNotes: '',
    };

    profile.reviewRequest = request;
    profile.adminReviewStatus = 'pending_review';
    profile.updatedAt = new Date().toISOString();

    const alert = this.emitAlert({
      userId: profile.userId,
      userName: profile.userName,
      severity: 'MEDIUM',
      code: 'review_requested',
      title: 'Account Review Requested by User',
      message: `${profile.userName} submitted a fairness review request: "${cleanReason.slice(0, 140)}"`,
    });

    this.appendAuditLog({
      actorId: profile.userId,
      actorEmail: profile.userEmail,
      actorRole: 'user',
      action: 'review_requested',
      targetUserId: profile.userId,
      summary: `User requested administrator review: "${cleanReason.slice(0, 220)}"`,
    });

    this.persist();
    return { request, alert };
  }

  /**
   * Administrative review actions with mandatory audit trail.
   */
  public applyAdminAction(params: {
    targetUserId: string;
    action: 'clear_restore' | 'require_extra_verification' | 'temporary_restrict';
    durationHours?: number;
    notes: string;
    admin: { uid: string; email: string };
    nowMs?: number;
  }): { profile: AccountSecurityProfile; auditEntry: SecurityAuditLogEntry } {
    const nowMs = params.nowMs ?? Date.now();
    const profile = this.ensureProfile({ uid: params.targetUserId });
    const cleanNotes = params.notes.trim().slice(0, 500);
    const nowIso = new Date(nowMs).toISOString();

    if (params.action === 'clear_restore') {
      profile.restrictionStatus = 'none';
      profile.cooldownUntil = null;
      profile.restrictedUntil = null;
      profile.bypassAttemptCount = 0;
      profile.adminReviewStatus = 'cleared';
      profile.lastClearedAt = nowIso;
      if (profile.reviewRequest && profile.reviewRequest.status === 'pending') {
        profile.reviewRequest.status = 'approved';
        profile.reviewRequest.reviewedBy = params.admin.email;
        profile.reviewRequest.reviewedAt = nowIso;
        profile.reviewRequest.resolutionNotes = cleanNotes || 'Account restored after administrator review.';
      }
      // Resolve open alerts for this user
      for (const alert of this.state.alerts) {
        if (alert.userId === params.targetUserId && alert.status === 'open') {
          alert.status = 'resolved';
          alert.resolvedBy = params.admin.email;
          alert.resolvedAt = nowIso;
        }
      }
      this.recomputeRiskProfile(params.targetUserId, nowMs);
    } else if (params.action === 'require_extra_verification') {
      profile.restrictionStatus = 'extra_verification';
      profile.cooldownUntil = null;
      profile.restrictedUntil = null;
      profile.adminReviewStatus = 'monitoring';
      if (profile.reviewRequest && profile.reviewRequest.status === 'pending') {
        profile.reviewRequest.status = 'approved';
        profile.reviewRequest.reviewedBy = params.admin.email;
        profile.reviewRequest.reviewedAt = nowIso;
        profile.reviewRequest.resolutionNotes =
          cleanNotes || 'Claims re-enabled with additional ownership verification required.';
      }
    } else if (params.action === 'temporary_restrict') {
      const hours = Math.max(1, Math.min(168, Math.round(Number(params.durationHours) || 24)));
      profile.restrictionStatus = 'restricted';
      profile.restrictedUntil = new Date(nowMs + hours * 60 * 60 * 1000).toISOString();
      profile.adminReviewStatus = 'restricted';
      if (profile.reviewRequest && profile.reviewRequest.status === 'pending') {
        profile.reviewRequest.status = 'denied';
        profile.reviewRequest.reviewedBy = params.admin.email;
        profile.reviewRequest.reviewedAt = nowIso;
        profile.reviewRequest.resolutionNotes =
          cleanNotes || `Temporary claim restriction maintained for ${hours} hours pending verification.`;
      }
    }

    profile.lastReviewedBy = params.admin.email;
    profile.lastReviewedAt = nowIso;
    profile.adminNotes = cleanNotes;
    profile.updatedAt = nowIso;

    const auditEntry = this.appendAuditLog({
      actorId: params.admin.uid,
      actorEmail: params.admin.email,
      actorRole: 'admin',
      action: params.action,
      targetUserId: profile.userId,
      summary: `${params.action.replace(/_/g, ' ')} applied to ${profile.userName} (${profile.userEmail || profile.userId}). ${cleanNotes || 'No extra notes.'}`,
    });

    this.persist();
    return { profile: { ...profile }, auditEntry };
  }

  public updateAiPatternSummary(userId: string, summary: string): void {
    const profile = this.state.profiles[userId];
    if (!profile) return;
    profile.aiPatternSummary = summary.slice(0, 500);
    profile.updatedAt = new Date().toISOString();
    this.persist();
  }

  public resolveAlert(
    alertId: string,
    admin: { uid: string; email: string }
  ): SecurityAlertRecord | null {
    const alert = this.state.alerts.find((a) => a.id === alertId);
    if (!alert) return null;
    alert.status = 'resolved';
    alert.resolvedBy = admin.email;
    alert.resolvedAt = new Date().toISOString();
    this.appendAuditLog({
      actorId: admin.uid,
      actorEmail: admin.email,
      actorRole: 'admin',
      action: 'alert_resolved',
      targetUserId: alert.userId,
      summary: `Resolved security alert "${alert.title}" for ${alert.userName}.`,
    });
    this.persist();
    return { ...alert };
  }

  public getAdminDashboardSnapshot(nowMs = Date.now()): {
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
  } {
    for (const uid of Object.keys(this.state.profiles)) {
      this.recomputeRiskProfile(uid, nowMs);
    }

    const profiles = Object.values(this.state.profiles).sort((a, b) => {
      if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });

    const attempts = [...this.state.attempts].reverse().slice(0, 200);
    const alerts = [...this.state.alerts].reverse().slice(0, 100);
    const auditLogs = [...this.state.auditLogs].reverse().slice(0, 120);

    return {
      policy: this.getPolicy(),
      profiles,
      attempts,
      alerts,
      auditLogs,
      summary: {
        totalMonitoredAccounts: profiles.length,
        highRiskCount: profiles.filter((p) => p.riskLevel === 'HIGH').length,
        mediumRiskCount: profiles.filter((p) => p.riskLevel === 'MEDIUM').length,
        activeRestrictionsCount: profiles.filter(
          (p) => p.restrictionStatus === 'cooldown' || p.restrictionStatus === 'restricted'
        ).length,
        openAlertsCount: alerts.filter((a) => a.status === 'open').length,
        pendingReviewRequestsCount: profiles.filter((p) => p.reviewRequest?.status === 'pending').length,
      },
    };
  }
}
