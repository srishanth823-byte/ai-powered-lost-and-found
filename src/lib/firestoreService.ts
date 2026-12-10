import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, OperationType, handleFirestoreError } from './firebase';
import {
  analyzeItemWithAI,
  findAiMatches,
  recordClaimOutcomeApi,
  registerVerificationVault,
  verifyClaimWithAI,
  type UploadedImageResult,
} from './api';
import { SAMPLE_CAMPUS_REPORTS } from './sampleData';
import type {
  AccountSecurityProfile,
  AppNotification,
  ClaimMessage,
  ClaimRecord,
  ClaimStatus,
  FraudPolicyConfig,
  ItemCategory,
  ItemMatch,
  ItemReport,
  ReportStatus,
  SecurityAlertRecord,
  SecurityAuditLogEntry,
  UserProfile,
} from '../types';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function makeDeterministicMatchId(lostReportId: string, foundReportId: string): string {
  const a = lostReportId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-40);
  const b = foundReportId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-40);
  return `m_${a}_${b}`.slice(0, 128);
}

function timestampToMs(ts?: Timestamp): number {
  if (!ts) return 0;
  try {
    return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  } catch {
    return 0;
  }
}

function sortByCreatedDesc<T extends { createdAt?: Timestamp }>(items: T[]): T[] {
  return [...items].sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
}

function sortByCreatedAsc<T extends { createdAt?: Timestamp }>(items: T[]): T[] {
  return [...items].sort((a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt));
}

// ============================================================================
// PERSISTENT DATABASE IMAGE STORAGE (/reportImages/{imageId})
// ============================================================================
const persistedImageMemoryCache = new Map<string, string>();

export async function persistReportImageInDb(
  upload: UploadedImageResult,
  uploaderId: string,
  visibility: 'public' | 'private' = 'public'
): Promise<void> {
  const path = `reportImages/${upload.imageId}`;
  try {
    if (upload.dataUrl.length > 480_000 || upload.sizeBytes > 400_000) {
      return;
    }
    await setDoc(doc(db, 'reportImages', upload.imageId), {
      imageId: upload.imageId,
      uploaderId,
      mimeType: upload.mimeType,
      sizeBytes: upload.sizeBytes,
      dataUrl: upload.dataUrl,
      visibility,
      createdAt: serverTimestamp(),
    });
    persistedImageMemoryCache.set(upload.imageId, upload.dataUrl);
  } catch (err) {
    console.warn('Could not persist image backup in Firestore:', err);
  }
}

export async function fetchPersistedImageDataUrl(imageUrl: string): Promise<string | null> {
  const match = imageUrl.match(/^\/api\/uploads\/([a-zA-Z0-9_-]+)\.(jpg|jpeg|png|webp)$/i);
  if (!match) return null;
  const imageId = match[1];
  if (persistedImageMemoryCache.has(imageId)) {
    return persistedImageMemoryCache.get(imageId)!;
  }
  try {
    const snap = await getDoc(doc(db, 'reportImages', imageId));
    if (!snap.exists()) return null;
    const dataUrl = String(snap.data()?.dataUrl || '');
    if (dataUrl.startsWith('data:image/')) {
      persistedImageMemoryCache.set(imageId, dataUrl);
      return dataUrl;
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// USER PROFILE OPERATIONS
// ============================================================================
export async function syncUserProfile(
  fbUser: FirebaseUser,
  overrides?: Partial<Pick<UserProfile, 'displayName' | 'campusRole' | 'organization'>>
): Promise<UserProfile | null> {
  const path = `users/${fbUser.uid}`;
  try {
    const ref = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    if (!fbUser.emailVerified) {
      return {
        uid: fbUser.uid,
        displayName: (overrides?.displayName || fbUser.displayName || 'Campus Member').slice(0, 80),
        email: (fbUser.email || '').slice(0, 160),
        campusRole: overrides?.campusRole || 'student',
        organization: (overrides?.organization || 'University Campus').slice(0, 120),
        photoURL: (fbUser.photoURL || '').slice(0, 500),
        status: 'active',
      };
    }
    const newProfile = {
      uid: fbUser.uid,
      displayName: (
        overrides?.displayName ||
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        'Campus Member'
      ).slice(0, 80),
      email: (fbUser.email || '').slice(0, 160),
      campusRole: overrides?.campusRole || ('student' as const),
      organization: (overrides?.organization || 'University Campus').slice(0, 120),
      photoURL: (fbUser.photoURL || '').slice(0, 500),
      status: 'active' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return {
      ...newProfile,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfileDetails(
  uid: string,
  updates: { displayName: string; campusRole: UserProfile['campusRole']; organization: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: updates.displayName.trim().slice(0, 80),
      campusRole: updates.campusRole,
      organization: updates.organization.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function checkIsAdminInDb(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ============================================================================
// REPORT CATALOG & AI MATCHING WORKFLOW
// (Bounded queries sorted client-side to prevent composite-index failures)
// ============================================================================
export async function fetchPublicReports(maxItems = 50): Promise<ItemReport[]> {
  const path = 'reports';
  try {
    const q = query(
      collection(db, path),
      where('status', 'in', ['open', 'matched', 'under_verification', 'approved', 'returned']),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemReport, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchMyReports(uid: string): Promise<ItemReport[]> {
  const path = 'reports';
  try {
    const q = query(collection(db, path), where('reporterId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemReport, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchReportById(reportId: string): Promise<ItemReport | null> {
  const path = `reports/${reportId}`;
  try {
    const snap = await getDoc(doc(db, 'reports', reportId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<ItemReport, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export interface SubmitReportInput {
  type: 'lost' | 'found';
  title: string;
  category: ItemCategory;
  description: string;
  location: string;
  campusZone: string;
  eventDate: string;
  eventTime: string;
  imageUrl: string;
  uploadedImage?: UploadedImageResult | null;
  hiddenIdentifyingMarks: string;
}

export interface SubmitReportOutcome {
  report: ItemReport;
  matchesCreated: number;
  topConfidence: number;
  matchingEngine: string;
  aiWarning?: string;
}

async function persistMatchesAndNotify(params: {
  sourceReport: ItemReport;
  candidates: ItemReport[];
  actor: UserProfile;
  inlineImageDataUrl?: string;
}): Promise<{
  matchesCreated: number;
  topConfidence: number;
  engine: string;
  warning?: string;
}> {
  const { sourceReport, candidates, actor, inlineImageDataUrl } = params;
  if (candidates.length === 0) {
    return { matchesCreated: 0, topConfidence: 0, engine: 'gemini-4-hydrogen' };
  }

  const aiResp = await findAiMatches(sourceReport, candidates, inlineImageDataUrl);
  const candidateById = new Map(candidates.map((c) => [c.id, c]));

  let matchesCreated = 0;
  let topConfidence = 0;

  for (const m of aiResp.matches) {
    const candidate = candidateById.get(m.candidateId);
    if (!candidate) continue;

    const lostRep = sourceReport.type === 'lost' ? sourceReport : candidate;
    const foundRep = sourceReport.type === 'found' ? sourceReport : candidate;

    // Deterministic ID eliminates duplicate matches for the exact same lost/found pair
    const matchId = makeDeterministicMatchId(lostRep.id, foundRep.id);
    const existingMatch = await getDoc(doc(db, 'matches', matchId)).catch(() => null);
    if (existingMatch && existingMatch.exists()) {
      continue;
    }

    const questions =
      m.verificationQuestions.length > 0
        ? m.verificationQuestions
        : foundRep.verificationQuestions.length > 0
        ? foundRep.verificationQuestions
        : [
            'What distinctive marks, stickers, or wear patterns identify this item?',
            'What specific accessories or contents were with it?',
            'Where exactly was it last placed?',
          ];

    await setDoc(doc(db, 'matches', matchId), {
      lostReportId: lostRep.id,
      foundReportId: foundRep.id,
      lostReportTitle: lostRep.title.slice(0, 120),
      foundReportTitle: foundRep.title.slice(0, 120),
      lostOwnerId: lostRep.reporterId,
      foundReporterId: foundRep.reporterId,
      participantIds: [lostRep.reporterId, foundRep.reporterId],
      confidenceScore: m.confidenceScore,
      visualScore: m.visualScore,
      textScore: m.textScore,
      locationTimeScore: m.locationTimeScore,
      reasoning: m.reasoning.slice(0, 1000),
      verificationQuestions: questions.slice(0, 5),
      status: 'suggested',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    matchesCreated++;
    if (m.confidenceScore > topConfidence) topConfidence = m.confidenceScore;

    if (lostRep.status === 'open') {
      await updateDoc(doc(db, 'reports', lostRep.id), {
        status: 'matched',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    if (foundRep.status === 'open') {
      await updateDoc(doc(db, 'reports', foundRep.id), {
        status: 'matched',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    // Notify Lost Item Owner
    await createNotification({
      recipientId: lostRep.reporterId,
      senderId: actor.uid,
      type: 'match_found',
      title: `${m.confidenceScore}% Match: ${foundRep.title}`,
      message: `Retrace matched your lost "${lostRep.title}" with a found report at ${foundRep.location}. Complete ownership verification to claim.`,
      linkPath: 'matches',
      relatedId: matchId,
    });

    // Notify Finder if different user
    if (foundRep.reporterId !== lostRep.reporterId) {
      await createNotification({
        recipientId: foundRep.reporterId,
        senderId: actor.uid,
        type: 'match_found',
        title: `${m.confidenceScore}% Match for Found Item`,
        message: `A lost-item report ("${lostRep.title}") closely matches the item you turned in at ${foundRep.location}.`,
        linkPath: 'matches',
        relatedId: matchId,
      });
    }
  }

  return {
    matchesCreated,
    topConfidence,
    engine: aiResp.engine,
    warning: aiResp.fallbackReason,
  };
}

export async function submitItemReportWithAiWorkflow(
  input: SubmitReportInput,
  user: UserProfile
): Promise<SubmitReportOutcome> {
  if (user.status === 'suspended') {
    throw new Error('Your account is currently suspended from submitting reports.');
  }

  const reportId = makeSafeId(input.type === 'found' ? 'found' : 'lost');

  // Persist uploaded photograph in Firestore /reportImages so it survives server restarts
  if (input.uploadedImage) {
    await persistReportImageInDb(input.uploadedImage, user.uid, 'public');
  }

  // Step 1: Run Gemini Vision + Text Analysis (with transparent fallback)
  let aiSummary = '';
  let aiTags: string[] = [];
  let verificationQuestions: string[] = [];
  let expectedAnswersSummary = '';
  let aiWarning: string | undefined;

  try {
    const analysis = await analyzeItemWithAI({
      type: input.type,
      title: input.title,
      category: input.category,
      description: input.description,
      location: input.location,
      imageUrl: input.imageUrl,
      inlineImageDataUrl: input.uploadedImage?.dataUrl,
      hiddenIdentifyingMarks: input.hiddenIdentifyingMarks,
    });
    aiSummary = analysis.aiSummary;
    aiTags = analysis.aiTags.slice(0, 8);
    verificationQuestions = analysis.verificationQuestions.slice(0, 5);
    expectedAnswersSummary = analysis.expectedAnswersSummary;
    if (analysis.fallbackReason) {
      aiWarning = analysis.fallbackReason;
    }
  } catch (err) {
    aiWarning = err instanceof Error ? err.message : 'AI intake analysis unavailable';
    aiSummary = input.description.slice(0, 220);
    aiTags = [input.category.toLowerCase(), input.type];
    if (input.type === 'found') {
      verificationQuestions = [
        'Describe any distinctive marks, scratches, stickers, or accessories on this item.',
        'What specific details or contents confirm this belongs to you?',
        'Roughly where and when did you last have this item?',
      ];
    }
  }

  const reportData = {
    type: input.type,
    title: input.title.trim().slice(0, 120),
    category: input.category,
    description: input.description.trim().slice(0, 1200),
    location: input.location.trim().slice(0, 160),
    campusZone: input.campusZone.trim().slice(0, 80),
    eventDate: input.eventDate.slice(0, 20),
    eventTime: input.eventTime.slice(0, 20),
    imageUrl: input.imageUrl.slice(0, 500),
    aiSummary: aiSummary.slice(0, 500),
    aiTags: aiTags.slice(0, 8),
    verificationQuestions: verificationQuestions.slice(0, 5),
    status: 'open' as ReportStatus,
    reporterId: user.uid,
    reporterName: user.displayName.slice(0, 80),
    isSample: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'reports', reportId), reportData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }

  // Step 2: Store hidden identifying marks privately in isolated subcollection + server vault
  if (input.type === 'found' || input.hiddenIdentifyingMarks.trim().length > 0) {
    try {
      await setDoc(doc(db, 'reports', reportId, 'private', 'verification'), {
        reportId,
        reporterId: user.uid,
        hiddenIdentifyingMarks: input.hiddenIdentifyingMarks.trim().slice(0, 600),
        expectedAnswersSummary: expectedAnswersSummary.slice(0, 800),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}/private/verification`);
    }

    try {
      await registerVerificationVault({
        reportId,
        hiddenIdentifyingMarks: input.hiddenIdentifyingMarks.trim(),
        expectedAnswersSummary,
      });
    } catch (err) {
      console.warn('Could not sync server verification vault:', err);
    }
  }

  const createdReport: ItemReport = {
    id: reportId,
    ...reportData,
    createdAt: undefined,
    updatedAt: undefined,
  };

  // Step 3: Automated AI Matching Agent against open/matched opposite-type reports
  let matchesCreated = 0;
  let topConfidence = 0;
  let matchingEngine = 'gemini-4-hydrogen';

  try {
    const oppositeType = input.type === 'lost' ? 'found' : 'lost';
    const candidatesQuery = query(
      collection(db, 'reports'),
      where('status', 'in', ['open', 'matched']),
      limit(40)
    );
    const snap = await getDocs(candidatesQuery);
    const candidates = sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemReport, 'id'>) }))
    )
      .filter(
        (r) =>
          r.type === oppositeType &&
          r.id !== reportId &&
          (r.reporterId !== user.uid || r.isSample)
      )
      .slice(0, 20);

    const matchOutcome = await persistMatchesAndNotify({
      sourceReport: createdReport,
      candidates,
      actor: user,
      inlineImageDataUrl: input.uploadedImage?.dataUrl,
    });
    matchesCreated = matchOutcome.matchesCreated;
    topConfidence = matchOutcome.topConfidence;
    matchingEngine = matchOutcome.engine;
    if (matchOutcome.warning) {
      aiWarning = matchOutcome.warning;
    }
  } catch (err) {
    aiWarning = err instanceof Error ? err.message : 'AI matching encountered an error';
  }

  return { report: createdReport, matchesCreated, topConfidence, matchingEngine, aiWarning };
}

export async function runOnDemandMatchScan(
  user: UserProfile
): Promise<{ matchesCreated: number; engine: string; note?: string }> {
  const [mine, poolSnap] = await Promise.all([
    fetchMyReports(user.uid),
    getDocs(
      query(collection(db, 'reports'), where('status', 'in', ['open', 'matched']), limit(50))
    ),
  ]);

  const activeMine = mine.filter((r) => r.status === 'open' || r.status === 'matched').slice(0, 5);
  const allOpen = sortByCreatedDesc(
    poolSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemReport, 'id'>) }))
  );

  let totalCreated = 0;
  let lastEngine = 'gemini-4-hydrogen';
  let note: string | undefined;

  for (const rep of activeMine) {
    const oppositeType = rep.type === 'lost' ? 'found' : 'lost';
    const candidates = allOpen.filter(
      (r) =>
        r.type === oppositeType &&
        r.id !== rep.id &&
        (r.reporterId !== rep.reporterId || r.isSample || rep.isSample)
    );
    if (candidates.length === 0) continue;
    const res = await persistMatchesAndNotify({
      sourceReport: rep,
      candidates,
      actor: user,
    });
    totalCreated += res.matchesCreated;
    lastEngine = res.engine;
    if (res.warning) note = res.warning;
  }

  return { matchesCreated: totalCreated, engine: lastEngine, note };
}

export async function deleteReportById(reportId: string): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// MATCHES, CLAIMS, VERIFICATION & PRIVATE RELAY CHAT
// ============================================================================
export async function fetchUserMatches(uid: string): Promise<ItemMatch[]> {
  const path = 'matches';
  try {
    const q = query(
      collection(db, path),
      where('participantIds', 'array-contains', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemMatch, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function dismissMatch(matchId: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      status: 'dismissed',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserClaims(uid: string): Promise<ClaimRecord[]> {
  const path = 'claims';
  try {
    const q = query(
      collection(db, path),
      where('participantIds', 'array-contains', uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClaimRecord, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitOwnershipClaim(params: {
  foundReport: ItemReport;
  lostReportId?: string;
  matchId?: string;
  questions: string[];
  answers: string[];
  claimant: UserProfile;
  extraVerificationProvided?: boolean;
}): Promise<ClaimRecord> {
  const {
    foundReport,
    lostReportId = '',
    matchId = '',
    questions,
    answers,
    claimant,
    extraVerificationProvided = false,
  } = params;

  if (claimant.status === 'suspended') {
    throw new Error('Your account is currently suspended from submitting claims.');
  }
  if (!foundReport.isSample && foundReport.reporterId === claimant.uid) {
    throw new Error('You cannot submit an ownership claim on an item you reported as found.');
  }

  // Prevent duplicate active claims from the same owner on the same found item
  const existingUserClaims = await fetchUserClaims(claimant.uid).catch(() => [] as ClaimRecord[]);
  const duplicateActive = existingUserClaims.find(
    (c) =>
      c.reportId === foundReport.id &&
      c.claimantId === claimant.uid &&
      c.status !== 'rejected'
  );
  if (duplicateActive) {
    throw new Error(
      'You already have an active ownership claim for this found item. Open it under My Claims to check verification status.'
    );
  }

  const claimId = makeSafeId('claim');

  // Evaluate claimant answers server-side using Gemini + Private Verification Vault + Fraud Engine
  const aiResult = await verifyClaimWithAI({
    reportId: foundReport.id,
    reportTitle: foundReport.title,
    reportCategory: foundReport.category,
    reportDescription: foundReport.description,
    reportLocation: foundReport.location,
    imageUrl: foundReport.imageUrl,
    questions: questions.slice(0, 6),
    answers: answers.slice(0, 6),
    extraVerificationProvided,
    claimantName: claimant.displayName,
    claimId,
  });

  // Anti-self-approval: claims NEVER auto-approve; strong/moderate clues move into verification review,
  // while weaker clues enter pending (Claim Requested) until the Finder requests additional verification or reviews.
  const initialStatus: ClaimStatus = aiResult.score >= 60 ? 'under_verification' : 'pending';

  const claimDoc = {
    reportId: foundReport.id,
    lostReportId: lostReportId.slice(0, 128),
    matchId: matchId.slice(0, 128),
    reportTitle: foundReport.title.slice(0, 120),
    claimantId: claimant.uid,
    claimantName: claimant.displayName.slice(0, 80),
    finderId: foundReport.reporterId,
    finderName: foundReport.reporterName.slice(0, 80),
    participantIds: [claimant.uid, foundReport.reporterId],
    questions: questions.slice(0, 6),
    answers: answers.slice(0, 6).map((a) => a.trim().slice(0, 400)),
    aiVerificationScore: aiResult.score,
    aiVerificationVerdict: aiResult.verdict,
    aiVerificationNotes: aiResult.notes.slice(0, 800),
    status: initialStatus,
    handoffLocation: `${foundReport.campusZone || 'Campus'} Security / Lost & Found Desk`,
    handoffTime: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'claims', claimId), claimDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `claims/${claimId}`);
  }

  if (foundReport.status === 'open' || foundReport.status === 'matched') {
    await updateDoc(doc(db, 'reports', foundReport.id), {
      status: 'under_verification',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  if (lostReportId) {
    await updateDoc(doc(db, 'reports', lostReportId), {
      status: 'under_verification',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  if (matchId) {
    await updateDoc(doc(db, 'matches', matchId), {
      status: 'claim_submitted',
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }

  // Notify Finder
  await createNotification({
    recipientId: foundReport.reporterId,
    senderId: claimant.uid,
    type: 'claim_submitted',
    title:
      aiResult.verdict === 'strong_match'
        ? `Strong Verification (${aiResult.score}%): ${foundReport.title}`
        : `New Ownership Claim (${aiResult.score}%): ${foundReport.title}`,
    message:
      aiResult.verdict === 'strong_match'
        ? `${claimant.displayName} scored ${aiResult.score}% on blind ownership verification. Review and click Approve Claim to confirm pickup.`
        : `${claimant.displayName} submitted ownership verification answers (${aiResult.score}% score) for your found item.`,
    linkPath: 'claim-verify',
    relatedId: claimId,
  });

  if (claimant.uid !== foundReport.reporterId) {
    await createNotification({
      recipientId: claimant.uid,
      senderId: claimant.uid,
      type: 'claim_submitted',
      title: `Verification Submitted (${aiResult.score}%): ${foundReport.title}`,
      message:
        aiResult.verdict === 'strong_match'
          ? `Strong ownership match recorded. Private relay is open while the finder confirms handoff approval.`
          : `Your verification answers were submitted for review by the finder.`,
      linkPath: 'claim-verify',
      relatedId: claimId,
    });
  }

  return {
    id: claimId,
    ...claimDoc,
    createdAt: undefined,
    updatedAt: undefined,
  };
}

export async function updateClaimStatus(
  claim: ClaimRecord,
  newStatus: ClaimStatus,
  actor: UserProfile,
  handoff?: { handoffLocation?: string; handoffTime?: string }
): Promise<void> {
  const path = `claims/${claim.id}`;
  try {
    await updateDoc(doc(db, 'claims', claim.id), {
      status: newStatus,
      handoffLocation: (handoff?.handoffLocation ?? claim.handoffLocation).slice(0, 200),
      handoffTime: (handoff?.handoffTime ?? claim.handoffTime).slice(0, 80),
      updatedAt: serverTimestamp(),
    });

    if (newStatus === 'approved' || newStatus === 'returned') {
      if (claim.matchId) {
        await updateDoc(doc(db, 'matches', claim.matchId), {
          status: 'verified',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await updateDoc(doc(db, 'reports', claim.reportId), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      if (claim.lostReportId) {
        await updateDoc(doc(db, 'reports', claim.lostReportId), {
          status: newStatus,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } else if (newStatus === 'rejected') {
      // Restore the found report back to open so the rightful owner can still locate and claim it
      await updateDoc(doc(db, 'reports', claim.reportId), {
        status: 'open',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    const otherUserId =
      actor.uid === claim.claimantId ? claim.finderId : claim.claimantId;

    const notifType =
      newStatus === 'approved'
        ? 'claim_approved'
        : newStatus === 'rejected'
        ? 'claim_rejected'
        : newStatus === 'returned'
        ? 'item_returned'
        : 'admin_notice';

    const titleText =
      newStatus === 'returned'
        ? `Item Returned: ${claim.reportTitle}`
        : newStatus === 'under_verification'
        ? `Additional Verification Requested: ${claim.reportTitle}`
        : `Claim ${newStatus.replace('_', ' ')}: ${claim.reportTitle}`;

    const messageText =
      newStatus === 'returned'
        ? `${claim.reportTitle} has been confirmed as successfully returned to its rightful owner.`
        : newStatus === 'under_verification'
        ? `${actor.displayName} requested additional ownership verification details via the private Q&A relay.`
        : `${actor.displayName} updated the claim status to "${newStatus.replace('_', ' ')}".`;

    await createNotification({
      recipientId: otherUserId,
      senderId: actor.uid,
      type: notifType,
      title: titleText,
      message: messageText,
      linkPath: 'claim-verify',
      relatedId: claim.id,
    });

    // Feed verified outcome (approved, returned, rejected, disputed) back into fraud risk engine
    recordClaimOutcomeApi({
      claimId: claim.id,
      claimantId: claim.claimantId,
      claimantName: claim.claimantName,
      reportId: claim.reportId,
      reportTitle: claim.reportTitle,
      status: newStatus,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Keeps a user's own lost/found report status synchronized in Firestore whenever
 * the other party advances their shared claim to approved or returned.
 */
export async function syncMyReportsFromClaims(
  uid: string,
  myReports: ItemReport[],
  claims: ClaimRecord[]
): Promise<boolean> {
  let syncedAny = false;
  const rank: Record<string, number> = {
    open: 0,
    matched: 1,
    under_verification: 2,
    approved: 3,
    returned: 4,
  };

  for (const rep of myReports) {
    if (rep.reporterId !== uid || rep.status === 'returned' || rep.status === 'removed' || rep.status === 'flagged') {
      continue;
    }
    const matchingClaim = claims.find(
      (c) =>
        (c.reportId === rep.id || c.lostReportId === rep.id) &&
        (c.status === 'approved' || c.status === 'returned')
    );
    if (!matchingClaim) continue;
    const targetStatus = matchingClaim.status;
    if ((rank[targetStatus] ?? 0) > (rank[rep.status] ?? 0)) {
      const ok = await updateDoc(doc(db, 'reports', rep.id), {
        status: targetStatus,
        updatedAt: serverTimestamp(),
      })
        .then(() => true)
        .catch(() => false);
      if (ok) syncedAny = true;
    }
  }
  return syncedAny;
}

export async function fetchClaimMessages(claimId: string): Promise<ClaimMessage[]> {
  const path = `claims/${claimId}/messages`;
  try {
    const q = query(collection(db, path), limit(60));
    const snap = await getDocs(q);
    return sortByCreatedAsc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClaimMessage, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendClaimMessage(
  claim: ClaimRecord,
  sender: UserProfile,
  senderRole: 'owner' | 'finder' | 'admin',
  body: string
): Promise<void> {
  const msgId = makeSafeId('msg');
  const path = `claims/${claim.id}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'claims', claim.id, 'messages', msgId), {
      claimId: claim.id,
      senderId: sender.uid,
      senderName: sender.displayName.slice(0, 80),
      senderRole,
      body: body.trim().slice(0, 800),
      createdAt: serverTimestamp(),
    });

    const recipientId = sender.uid === claim.claimantId ? claim.finderId : claim.claimantId;
    if (recipientId !== sender.uid) {
      await createNotification({
        recipientId,
        senderId: sender.uid,
        type: 'message_received',
        title: `New Relay Message: ${claim.reportTitle}`,
        message: `${sender.displayName}: "${body.trim().slice(0, 110)}"`,
        linkPath: 'claim-verify',
        relatedId: claim.id,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================
export async function createNotification(input: {
  recipientId: string;
  senderId: string;
  type: AppNotification['type'];
  title: string;
  message: string;
  linkPath: string;
  relatedId: string;
}): Promise<void> {
  const notifId = makeSafeId('notif');
  const path = `notifications/${notifId}`;
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      recipientId: input.recipientId,
      senderId: input.senderId,
      type: input.type,
      title: input.title.slice(0, 120),
      message: input.message.slice(0, 400),
      linkPath: input.linkPath.slice(0, 160),
      relatedId: input.relatedId.slice(0, 128),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification write warning:', err);
  }
}

export async function fetchUserNotifications(uid: string): Promise<AppNotification[]> {
  const path = 'notifications';
  try {
    const q = query(collection(db, path), where('recipientId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return sortByCreatedDesc(
      snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// ADMIN QUERIES & MODERATION
// ============================================================================
export async function fetchAdminOverviewData(): Promise<{
  users: UserProfile[];
  reports: ItemReport[];
  matches: ItemMatch[];
  claims: ClaimRecord[];
}> {
  try {
    const [usersSnap, reportsSnap, matchesSnap, claimsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(50))),
      getDocs(query(collection(db, 'reports'), limit(60))),
      getDocs(query(collection(db, 'matches'), limit(50))),
      getDocs(query(collection(db, 'claims'), limit(50))),
    ]);

    return {
      users: sortByCreatedDesc(usersSnap.docs.map((d) => d.data() as UserProfile)),
      reports: sortByCreatedDesc(
        reportsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemReport, 'id'>) }))
      ),
      matches: sortByCreatedDesc(
        matchesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ItemMatch, 'id'>) }))
      ),
      claims: sortByCreatedDesc(
        claimsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClaimRecord, 'id'>) }))
      ),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_overview');
  }
}

export async function adminUpdateReportStatus(reportId: string, status: ReportStatus): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateUserStatus(
  uid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// FRAUD MONITORING & FAIRNESS APPEAL FIRESTORE PERSISTENCE MIRRORS
// ============================================================================
export async function createReviewRequestInDb(params: {
  requestId: string;
  user: UserProfile;
  reason: string;
}): Promise<void> {
  try {
    const safeId = params.requestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    await setDoc(doc(db, 'reviewRequests', safeId), {
      userId: params.user.uid,
      userName: params.user.displayName.slice(0, 80),
      userEmail: params.user.email.slice(0, 160),
      reason: params.reason.trim().slice(0, 600),
      status: 'pending',
      reviewedBy: '',
      resolutionNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not mirror review request to Firestore:', err);
  }
}

export async function syncSecurityProfileToDb(profile: AccountSecurityProfile): Promise<void> {
  try {
    const safeId = profile.userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    await setDoc(doc(db, 'securityProfiles', safeId), {
      userId: safeId,
      userName: profile.userName.slice(0, 80),
      userEmail: profile.userEmail.slice(0, 160),
      riskScore: profile.riskScore,
      riskLevel: profile.riskLevel,
      restrictionStatus: profile.restrictionStatus,
      adminReviewStatus: profile.adminReviewStatus,
      totalClaims: profile.totalClaims,
      unsuccessfulClaims: profile.unsuccessfulClaims,
      successfulClaims: profile.successfulClaims,
      riskExplanation: profile.riskExplanation.slice(0, 500),
      adminNotes: profile.adminNotes.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not mirror security profile to Firestore:', err);
  }
}

export async function syncSecurityConfigToDb(policy: FraudPolicyConfig): Promise<void> {
  try {
    await setDoc(doc(db, 'securityConfig', 'fraud_policy'), {
      maxClaimsPerHour: policy.maxClaimsPerHour,
      maxClaimsPer24Hours: policy.maxClaimsPer24Hours,
      failedClaimsBeforeExtraVerification: policy.failedClaimsBeforeExtraVerification,
      failedClaimsBeforeCooldown: policy.failedClaimsBeforeCooldown,
      unrelatedCategoriesThreshold: policy.unrelatedCategoriesThreshold,
      cooldownMinutes: policy.cooldownMinutes,
      mediumRiskThreshold: policy.mediumRiskThreshold,
      highRiskThreshold: policy.highRiskThreshold,
      updatedBy: policy.updatedBy.slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not mirror security policy to Firestore:', err);
  }
}

export async function logSecurityAuditToDb(entry: SecurityAuditLogEntry): Promise<void> {
  try {
    const safeId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    await setDoc(doc(db, 'securityAuditLogs', safeId), {
      logId: safeId,
      actorId: entry.actorId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'admin',
      actorEmail: entry.actorEmail.slice(0, 160),
      actorRole: entry.actorRole,
      action: entry.action.slice(0, 60),
      targetUserId: entry.targetUserId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'system',
      summary: entry.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not mirror security audit log to Firestore:', err);
  }
}

export async function syncSecurityAlertToDb(alert: SecurityAlertRecord): Promise<void> {
  try {
    const safeId = alert.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    await setDoc(doc(db, 'securityAlerts', safeId), {
      alertId: safeId,
      userId: alert.userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
      userName: alert.userName.slice(0, 80),
      severity: alert.severity,
      code: alert.code.slice(0, 60),
      title: alert.title.slice(0, 140),
      message: alert.message.slice(0, 500),
      status: alert.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not mirror security alert to Firestore:', err);
  }
}

// ============================================================================
// ONE-TIME GUARDED HACKATHON DEMO SEEDER (<= 10 DOCS, EXPLICIT USER ACTION)
// ============================================================================
export async function checkDemoSeeded(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'system', 'demo_seed'));
    return snap.exists() && snap.data()?.seeded === true;
  } catch {
    return false;
  }
}

export async function seedCampusDemoCatalog(user: UserProfile): Promise<{ seededCount: number }> {
  try {
    const batch = writeBatch(db);

    for (const item of SAMPLE_CAMPUS_REPORTS) {
      batch.set(doc(db, 'reports', item.id), {
        type: item.type,
        title: item.title,
        category: item.category,
        description: item.description,
        location: item.location,
        campusZone: item.campusZone,
        eventDate: item.eventDate,
        eventTime: item.eventTime,
        imageUrl: item.imageUrl,
        aiSummary: item.aiSummary,
        aiTags: item.aiTags,
        verificationQuestions: item.verificationQuestions,
        status: item.status,
        reporterId: user.uid,
        reporterName: item.reporterName,
        isSample: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'system', 'demo_seed'), {
      seeded: true,
      seededBy: user.uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const laptopSample = SAMPLE_CAMPUS_REPORTS[0];
    await setDoc(doc(db, 'reports', laptopSample.id, 'private', 'verification'), {
      reportId: laptopSample.id,
      reporterId: user.uid,
      hiddenIdentifyingMarks: laptopSample.hiddenIdentifyingMarks,
      expectedAnswersSummary: laptopSample.expectedAnswersSummary,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'matches', 'sample_match_laptop_01'), {
      lostReportId: 'sample_lost_laptop_06',
      foundReportId: 'sample_found_laptop_01',
      lostReportTitle: 'Black Dell 14-inch Laptop',
      foundReportTitle: 'Matte Black 14-inch Laptop',
      lostOwnerId: user.uid,
      foundReporterId: user.uid,
      participantIds: [user.uid, user.uid],
      confidenceScore: 94,
      visualScore: 92,
      textScore: 96,
      locationTimeScore: 95,
      reasoning:
        'Both reports describe a matte black 14-inch laptop at the Central Library 2nd floor east window tables within a 35-minute window on the same afternoon.',
      verificationQuestions: laptopSample.verificationQuestions,
      status: 'suggested',
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'notifications', 'sample_notif_laptop_01'), {
      recipientId: user.uid,
      senderId: user.uid,
      type: 'match_found',
      title: '94% AI Match: Matte Black 14-inch Laptop',
      message:
        'Retrace AI matched the lost Black Dell Laptop with a found laptop photo from Central Library 2nd Floor. Click to verify ownership.',
      linkPath: 'matches',
      relatedId: 'sample_match_laptop_01',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    return { seededCount: SAMPLE_CAMPUS_REPORTS.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system/demo_seed');
  }
}
