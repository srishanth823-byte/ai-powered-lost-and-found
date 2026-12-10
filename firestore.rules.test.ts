/**
 * Phase 0 Security Specification Test Suite for Retrace Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 * Intended for execution with @firebase/rules-unit-testing against the Firestore emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: {
    uid: string;
    email: string;
    email_verified: boolean;
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'PII Blanket Read on another user profile',
    collectionPath: 'users/victim_uid',
    operation: 'get',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field Injection on User create',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    payload: {
      uid: 'attacker_uid',
      displayName: 'Attacker',
      email: 'attacker@campus.edu',
      campusRole: 'student',
      organization: 'State University',
      photoURL: '',
      status: 'active',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Escalation',
    collectionPath: 'admins/attacker_uid',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    payload: {
      uid: 'attacker_uid',
      email: 'attacker@campus.edu',
      grantedBy: 'attacker_uid',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Claimant reading hidden verification secrets',
    collectionPath: 'reports/found_laptop_1/private/verification',
    operation: 'get',
    actor: { uid: 'claimant_uid', email: 'claimant@campus.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Report create',
    collectionPath: 'reports/spoofed_report_1',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    payload: {
      type: 'found',
      title: 'Black Laptop',
      category: 'Electronics',
      description: 'Found near study desk',
      location: 'Main Library',
      campusZone: 'Central Campus',
      eventDate: '2026-12-09',
      eventTime: '14:00',
      imageUrl: '',
      aiSummary: 'Black laptop',
      aiTags: ['laptop'],
      verificationQuestions: ['What sticker is on it?'],
      status: 'open',
      reporterId: 'victim_uid',
      reporterName: 'Victim',
      isSample: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path Variable Poisoning on Report ID',
    collectionPath: 'reports/invalid$id!with*bad#chars',
    operation: 'create',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    payload: { title: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unverified Email Write attempt',
    collectionPath: 'reports/unverified_rep_1',
    operation: 'create',
    actor: { uid: 'unverified_uid', email: 'admin@campus.edu', email_verified: false },
    payload: { title: 'Spoofed admin email unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Terminal State Unlocking on Returned Report',
    collectionPath: 'reports/returned_laptop_1',
    operation: 'update',
    actor: { uid: 'owner_uid', email: 'owner@campus.edu', email_verified: true },
    payload: { status: 'open' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphaned Match Reference to non-existent reports',
    collectionPath: 'matches/orphan_match_1',
    operation: 'create',
    actor: { uid: 'user_a', email: 'a@campus.edu', email_verified: true },
    payload: {
      lostReportId: 'does_not_exist_1',
      foundReportId: 'does_not_exist_2',
      lostOwnerId: 'user_a',
      foundReporterId: 'user_b',
      participantIds: ['user_a', 'user_b'],
      confidenceScore: 95,
      status: 'suggested',
      createdBy: 'user_a',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Claimant Self-Approval & Value Poisoning on Claim create',
    collectionPath: 'claims/claim_self_approve',
    operation: 'create',
    actor: { uid: 'claimant_uid', email: 'claimant@campus.edu', email_verified: true },
    payload: {
      reportId: 'found_laptop_1',
      claimantId: 'claimant_uid',
      finderId: 'finder_uid',
      status: 'approved',
      aiVerificationScore: 100,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Master Gate Bypass sending message in unrelated claim',
    collectionPath: 'claims/claim_1/messages/msg_intruder',
    operation: 'create',
    actor: { uid: 'outsider_uid', email: 'outsider@campus.edu', email_verified: true },
    payload: {
      claimId: 'claim_1',
      senderId: 'outsider_uid',
      senderName: 'Outsider',
      senderRole: 'owner',
      body: 'Give me the laptop instead',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User Notification Read attempt',
    collectionPath: 'notifications/notif_for_victim',
    operation: 'get',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Unauthorized Stranger Marking Approved Report as Returned',
    collectionPath: 'reports/approved_laptop_1',
    operation: 'update',
    actor: { uid: 'stranger_uid', email: 'stranger@campus.edu', email_verified: true },
    payload: {
      status: 'returned',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Cross-User Read of Private Report Image Document',
    collectionPath: 'reportImages/img_private_flagged',
    operation: 'get',
    actor: { uid: 'attacker_uid', email: 'attacker@campus.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
