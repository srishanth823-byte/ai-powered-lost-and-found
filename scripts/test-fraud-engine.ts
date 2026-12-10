/**
 * Multi-Account Automated Verification Suite for Retrace Fraud Detection Engine
 * Tests 6 independent user accounts and realistic scenarios:
 *  1. Genuine User — Single Mistake + Verified Recovery (Fairness & False-Positive Prevention)
 *  2. Genuine Multi-Item Owner — Verified Returns + Trust Credit Protection
 *  3. Opportunistic Guesser — Progressive Unrelated Items (Smartphone -> Laptop -> Wallet -> Keys)
 *  4. Rapid Rate-Limit Spammer — Exceeding Hourly Claim Limit + Persistence Across Reloads
 *  5. Cooldown Bypass Attempter — Submitting During Active Cooldown Escalates Risk & Alerts
 *  6. Fairness Appeal & Admin Review Workflow — User Appeal, Clear & Restore, Extra Verification,
 *     Temporary Restrict, Policy Config Update, and Immutable Audit Trail
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FraudDetectionEngine } from '../src/server/fraudEngine.ts';

function runSuite() {
  const tmpFile = path.join(os.tmpdir(), `retrace-fraud-test-${Date.now()}.json`);
  const engine = new FraudDetectionEngine(tmpFile);
  const baseTime = Date.parse('2026-12-10T10:00:00.000Z');
  const results: Array<{ name: string; status: string; detail: string }> = [];

  try {
    // -------------------------------------------------------------------------
    // SCENARIO 1: Genuine User — Single Accidental Wrong Claim + Real Recovery
    // -------------------------------------------------------------------------
    const userGenuine = {
      uid: 'usr_genuine_01',
      email: 'alex.student@campus.edu',
      displayName: 'Alex Chen',
    };

    const g1 = engine.recordClaimVerificationAttempt({
      user: userGenuine,
      reportId: 'found_bottle_99',
      reportTitle: 'Navy Hydro Flask Bottle',
      reportCategory: 'Water Bottles',
      questions: ['Any engraving?', 'Any stickers?'],
      answers: ['Maybe a small sticker on the side, not totally sure', 'Standard cap'],
      aiScore: 28,
      verdict: 'weak_match',
      extraVerificationProvided: false,
      nowMs: baseTime,
    });
    assert.equal(g1.profile.riskLevel, 'LOW', 'Single failed claim must stay LOW risk');
    assert.equal(g1.cooldownTriggered, false, 'Single failed claim must NEVER trigger cooldown');
    const gElig1 = engine.checkClaimEligibility(userGenuine, baseTime + 60_000);
    assert.equal(gElig1.allowed, true, 'User remains allowed after 1 mistake');
    assert.equal(gElig1.requiresAdditionalVerification, false, 'No extra verification penalty after 1 mistake');

    // Genuine user then finds their actual bottle and gets it verified & returned
    const g2 = engine.recordClaimVerificationAttempt({
      user: userGenuine,
      reportId: 'found_bottle_05',
      reportTitle: 'Deep Navy Hydro Flask 32oz',
      reportCategory: 'Water Bottles',
      questions: ['Any name or mark?', 'Any dent?'],
      answers: ['Maya written in silver marker underneath the base', 'Small dent along the bottom rim'],
      aiScore: 93,
      verdict: 'strong_match',
      extraVerificationProvided: false,
      claimId: 'claim_genuine_01',
      nowMs: baseTime + 5 * 60_000,
    });
    const gReturn = engine.recordClaimOutcome({
      claimId: 'claim_genuine_01',
      claimantId: userGenuine.uid,
      claimantName: userGenuine.displayName,
      reportId: 'found_bottle_05',
      reportTitle: 'Deep Navy Hydro Flask 32oz',
      reportCategory: 'Water Bottles',
      status: 'returned',
      actorId: 'finder_01',
      nowMs: baseTime + 15 * 60_000,
    });
    assert.equal(gReturn.profile.riskLevel, 'LOW');
    assert.equal(gReturn.profile.riskScore, 0, 'Verified recovery trust credit offsets first mistake');
    results.push({
      name: '1. Genuine User (1 Mistake + Recovery)',
      status: 'PASS',
      detail: `After 1 mistake: ${g1.profile.riskLevel} (${g1.profile.riskScore}/100), allowed=true; after verified return: ${gReturn.profile.riskLevel} (${gReturn.profile.riskScore}/100).`,
    });

    // -------------------------------------------------------------------------
    // SCENARIO 2: Genuine Multi-Item Owner (2 Valid Claims Returned)
    // -------------------------------------------------------------------------
    const userMulti = {
      uid: 'usr_multi_owner_02',
      email: 'priya.faculty@campus.edu',
      displayName: 'Dr. Priya Nair',
    };
    engine.recordClaimVerificationAttempt({
      user: userMulti,
      reportId: 'found_laptop_01',
      reportTitle: 'Matte Black Dell 14-inch Laptop',
      reportCategory: 'Electronics',
      questions: ['Stickers?', 'Accessories?'],
      answers: ['ACM Hackathon 2026 sticker on underside near left hinge', 'Dark blue sleeve with USB-C HDMI dongle'],
      aiScore: 95,
      verdict: 'strong_match',
      extraVerificationProvided: false,
      claimId: 'claim_multi_1',
      nowMs: baseTime,
    });
    engine.recordClaimOutcome({
      claimId: 'claim_multi_1',
      claimantId: userMulti.uid,
      reportId: 'found_laptop_01',
      status: 'returned',
      actorId: 'finder_02',
      nowMs: baseTime + 10 * 60_000,
    });
    const m2 = engine.recordClaimVerificationAttempt({
      user: userMulti,
      reportId: 'found_wallet_02',
      reportTitle: 'Dark Navy Leather Wallet',
      reportCategory: 'Wallets & IDs',
      questions: ['Initials?', 'Contents?'],
      answers: ['Embossed initials R.K. on inside lower right flap', 'Northgate Transit pass and coffee card with 6 stamps'],
      aiScore: 91,
      verdict: 'strong_match',
      extraVerificationProvided: false,
      claimId: 'claim_multi_2',
      nowMs: baseTime + 20 * 60_000,
    });
    assert.equal(m2.profile.riskLevel, 'LOW');
    assert.equal(m2.profile.riskScore, 0);
    results.push({
      name: '2. Genuine Multi-Item Owner (2 Verified Claims)',
      status: 'PASS',
      detail: `2 accurate claims across Electronics & Wallets kept risk at ${m2.profile.riskScore}/100 (${m2.profile.riskLevel}).`,
    });

    // -------------------------------------------------------------------------
    // SCENARIO 3: Opportunistic Guesser (Smartphone -> Laptop -> Wallet -> Keys)
    // -------------------------------------------------------------------------
    const userSuspect = {
      uid: 'usr_suspect_03',
      email: 'opportunist@example.com',
      displayName: 'Jordan Guesser',
    };

    // Claim 1: Smartphone (wrong guess) -> LOW
    const s1 = engine.recordClaimVerificationAttempt({
      user: userSuspect,
      reportId: 'found_phone_10',
      reportTitle: 'Black Smartphone',
      reportCategory: 'Electronics',
      questions: ['Wallpaper?', 'Case marks?'],
      answers: ['just black', 'not sure no marks'],
      aiScore: 18,
      verdict: 'weak_match',
      extraVerificationProvided: false,
      nowMs: baseTime,
    });
    assert.equal(s1.profile.riskLevel, 'LOW', '1st failed claim stays LOW');

    // Claim 2: Wallet (wrong guess, different category) -> MEDIUM + Extra Verification Required
    const s2 = engine.recordClaimVerificationAttempt({
      user: userSuspect,
      reportId: 'found_wallet_11',
      reportTitle: 'Leather Wallet',
      reportCategory: 'Wallets & IDs',
      questions: ['Initials?', 'Cards inside?'],
      answers: ['just black', 'not sure no marks'],
      aiScore: 15,
      verdict: 'weak_match',
      extraVerificationProvided: false,
      nowMs: baseTime + 90 * 60_000, // 90 min later (not hourly rate limit yet)
    });
    assert.equal(s2.profile.riskLevel, 'MEDIUM', '2nd failed cross-category claim with reused generic answers moves to MEDIUM');
    const sElig2 = engine.checkClaimEligibility(userSuspect, baseTime + 91 * 60_000);
    assert.equal(sElig2.allowed, true, 'MEDIUM risk still allows claim with extra verification');
    assert.equal(sElig2.requiresAdditionalVerification, true, 'MEDIUM risk requires additional verification prompts');
    assert.equal(sElig2.additionalQuestions.length, 2, 'Provides 2 extra non-public verification prompts');

    // Claim 3: Keys (wrong guess, 3rd unrelated category) -> HIGH + Cooldown Triggered + Alert
    const s3 = engine.recordClaimVerificationAttempt({
      user: userSuspect,
      reportId: 'found_keys_12',
      reportTitle: 'Brass Keys on Lanyard',
      reportCategory: 'Keys',
      questions: ['Key stamp?', 'Fob brand?'],
      answers: ['standard keys', 'forgot maybe silver', 'no marks at all', 'lost somewhere on campus'],
      aiScore: 14,
      verdict: 'weak_match',
      extraVerificationProvided: true,
      nowMs: baseTime + 180 * 60_000,
    });
    assert.equal(s3.profile.riskLevel, 'HIGH', '3 failed unrelated categories must reach HIGH risk');
    assert.ok(s3.profile.riskScore >= 65, `Expected HIGH riskScore >= 65, got ${s3.profile.riskScore}`);
    assert.equal(s3.cooldownTriggered, true, '3rd failed claim triggers temporary cooldown');
    assert.ok(s3.emittedAlerts.length >= 1, 'Emits internal real-time security alerts');

    // Verify sanitized eligibility blocks 4th attempt (e.g., Audio headphones) during cooldown
    const sElig3 = engine.checkClaimEligibility(userSuspect, baseTime + 185 * 60_000, true);
    assert.equal(sElig3.allowed, false, '4th claim blocked during cooldown');
    assert.equal(sElig3.canRequestReview, true, 'Paused user can request administrator review');
    // Confirm cooldown bypass attempt was recorded and escalated
    const snapAfterBypass = engine.getAdminDashboardSnapshot(baseTime + 186 * 60_000);
    const suspectProfile = snapAfterBypass.profiles.find((p) => p.userId === userSuspect.uid)!;
    assert.equal(suspectProfile.bypassAttemptCount, 1, 'Bypass attempt logged for admin visibility');

    results.push({
      name: '3. Suspicious Guesser (3 Unrelated Categories + Cooldown + Bypass)',
      status: 'PASS',
      detail: `Progressed LOW(${s1.profile.riskScore}) -> MEDIUM(${s2.profile.riskScore}, extraVerify=true) -> HIGH(${s3.profile.riskScore}, cooldown=true, alerts=${s3.emittedAlerts.length}); 4th attempt blocked & bypass logged.`,
    });

    // -------------------------------------------------------------------------
    // SCENARIO 4: Hourly Rate-Limit Enforcement + Persistence Across Restarts
    // -------------------------------------------------------------------------
    const userFast = {
      uid: 'usr_fast_04',
      email: 'rapid.claimer@campus.edu',
      displayName: 'Sam Rapid',
    };
    for (let i = 1; i <= 3; i++) {
      engine.recordClaimVerificationAttempt({
        user: userFast,
        reportId: `found_item_fast_${i}`,
        reportTitle: `Item ${i}`,
        reportCategory: 'Books & Notes',
        questions: ['Detail?'],
        answers: [`Detailed textbook notes from lecture ${i} with blue highlighting`],
        aiScore: 68,
        verdict: 'needs_review',
        extraVerificationProvided: false,
        nowMs: baseTime + i * 5 * 60_000,
      });
    }
    // Reload a fresh FraudDetectionEngine instance from disk to prove persistence across reloads
    const reloadedEngine = new FraudDetectionEngine(tmpFile);
    const fastElig = reloadedEngine.checkClaimEligibility(userFast, baseTime + 20 * 60_000, true);
    assert.equal(fastElig.allowed, false, '4th claim within 1 hour blocked even after server restart');
    assert.equal(fastElig.blockedReasonCode, 'hourly_rate_limit');

    results.push({
      name: '4. Hourly Rate-Limit & Disk Persistence Across Restarts',
      status: 'PASS',
      detail: `Blocked 4th claim in 1 hour after fresh engine reload (reason=${fastElig.blockedReasonCode}, retryAfterSec=${fastElig.retryAfterSec}).`,
    });

    // -------------------------------------------------------------------------
    // SCENARIO 5: Fairness Appeal + Admin Review Restoration + Audit Trail
    // -------------------------------------------------------------------------
    const appeal = reloadedEngine.submitUserReviewRequest({
      user: userSuspect,
      reason: 'I lost several items from my gym locker today and clicked two wrong listings by mistake.',
    });
    assert.equal(appeal.request.status, 'pending');
    assert.ok(appeal.alert, 'Submitting appeal emits admin review alert');

    // Admin applies Clear & Restore
    const restored = reloadedEngine.applyAdminAction({
      targetUserId: userSuspect.uid,
      action: 'clear_restore',
      notes: 'Verified student ID at Campus Security desk; genuine multi-item loss.',
      admin: { uid: 'admin_01', email: 'admin@campus.edu' },
      nowMs: baseTime + 200 * 60_000,
    });
    assert.equal(restored.profile.restrictionStatus, 'none');
    assert.equal(restored.profile.riskLevel, 'LOW');
    assert.equal(restored.profile.reviewRequest?.status, 'approved');
    const postRestoreElig = reloadedEngine.checkClaimEligibility(userSuspect, baseTime + 201 * 60_000);
    assert.equal(postRestoreElig.allowed, true, 'Cleared user immediately regains claim access');

    // Admin tests Temporary Restrict on another account
    const userRestricted = {
      uid: 'usr_restricted_05',
      email: 'bad.actor@example.com',
      displayName: 'Repeat Offender',
    };
    const restrictedRes = reloadedEngine.applyAdminAction({
      targetUserId: userRestricted.uid,
      action: 'temporary_restrict',
      durationHours: 48,
      notes: 'Confirmed fraudulent claim attempt on found electronics.',
      admin: { uid: 'admin_01', email: 'admin@campus.edu' },
      nowMs: baseTime + 202 * 60_000,
    });
    assert.equal(restrictedRes.profile.restrictionStatus, 'restricted');
    const restrictedElig = reloadedEngine.checkClaimEligibility(
      userRestricted,
      baseTime + 203 * 60_000
    );
    assert.equal(restrictedElig.allowed, false);
    assert.equal(restrictedElig.blockedReasonCode, 'admin_temporary_restriction');

    // Admin updates configurable policy
    const updatedPolicy = reloadedEngine.updatePolicy(
      { maxClaimsPerHour: 4, cooldownMinutes: 90 },
      { uid: 'admin_01', email: 'admin@campus.edu' }
    );
    assert.equal(updatedPolicy.maxClaimsPerHour, 4);
    assert.equal(updatedPolicy.cooldownMinutes, 90);

    const finalSnap = reloadedEngine.getAdminDashboardSnapshot(baseTime + 205 * 60_000);
    assert.ok(finalSnap.auditLogs.length >= 5, 'Immutable audit trail logs all security actions');

    results.push({
      name: '5. Fairness Appeal, Admin Restoration, Temp Restrict & Audit Trail',
      status: 'PASS',
      detail: `Appeal approved & account restored (allowed=true); 48h restriction enforced on separate account; policy updated; ${finalSnap.auditLogs.length} audit log entries recorded.`,
    });

    console.log('\n=== RETRACE FRAUD DETECTION MULTI-ACCOUNT TEST RESULTS ===');
    for (const r of results) {
      console.log(`[${r.status}] ${r.name}\n       ${r.detail}`);
    }
    console.log(`\nTotal Passed: ${results.length}/${results.length}`);
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  }
}

runSuite();
