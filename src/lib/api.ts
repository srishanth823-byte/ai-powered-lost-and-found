import { auth } from './firebase';
import type { ItemReport } from '../types';

async function getAuthHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to use AI features and uploads.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface UploadedImageResult {
  imageId: string;
  imageUrl: string;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
}

export async function uploadItemImage(file: File): Promise<UploadedImageResult> {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Selected image exceeds 10 MB. Please choose a smaller photo.');
  }

  // Compress so the image fits reliably in both local disk cache and persistent Firestore storage
  let compressedDataUrl = await compressImageFile(file, 920, 0.78);
  if (compressedDataUrl.length > 420_000) {
    compressedDataUrl = await compressImageFile(file, 720, 0.62);
  }
  if (compressedDataUrl.length > 460_000) {
    compressedDataUrl = await compressImageFile(file, 560, 0.52);
  }

  const clientImageId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dataUrl: compressedDataUrl, imageId: clientImageId }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Image upload failed');
  }

  return {
    imageId: (data.imageId as string) || clientImageId,
    imageUrl: data.imageUrl as string,
    dataUrl: compressedDataUrl,
    mimeType: (data.mimeType as UploadedImageResult['mimeType']) || 'image/jpeg',
    sizeBytes: Number(data.sizeBytes) || Math.round((compressedDataUrl.length * 3) / 4),
  };
}

function compressImageFile(file: File, maxDim: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface AnalyzeItemResult {
  aiSummary: string;
  aiTags: string[];
  suggestedCategory: string;
  verificationQuestions: string[];
  expectedAnswersSummary: string;
  engine?: string;
  fallbackReason?: string;
}

export async function analyzeItemWithAI(payload: {
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  location: string;
  imageUrl?: string;
  inlineImageDataUrl?: string;
  hiddenIdentifyingMarks?: string;
}): Promise<AnalyzeItemResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/ai/analyze-item', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'AI analysis failed');
  }
  return data as AnalyzeItemResult;
}

export async function registerVerificationVault(payload: {
  reportId: string;
  hiddenIdentifyingMarks: string;
  expectedAnswersSummary: string;
}): Promise<void> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/ai/register-vault', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to save private verification vault');
  }
}

export interface AiMatchCandidateResult {
  candidateId: string;
  confidenceScore: number;
  visualScore: number;
  textScore: number;
  locationTimeScore: number;
  reasoning: string;
  verificationQuestions: string[];
}

export interface AiMatchResponse {
  matches: AiMatchCandidateResult[];
  engine: string;
  fallbackReason?: string;
}

export async function findAiMatches(
  sourceReport: ItemReport,
  candidates: ItemReport[],
  inlineImageDataUrl?: string
): Promise<AiMatchResponse> {
  if (candidates.length === 0) return { matches: [], engine: 'gemini-4-hydrogen' };
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/ai/match-report', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sourceReport: {
        id: sourceReport.id,
        type: sourceReport.type,
        title: sourceReport.title,
        category: sourceReport.category,
        description: sourceReport.description,
        location: sourceReport.location,
        campusZone: sourceReport.campusZone,
        eventDate: sourceReport.eventDate,
        eventTime: sourceReport.eventTime,
        imageUrl: sourceReport.imageUrl,
        inlineImageDataUrl,
        aiSummary: sourceReport.aiSummary,
        aiTags: sourceReport.aiTags,
      },
      candidates: candidates.map((c) => ({
        id: c.id,
        type: c.type,
        title: c.title,
        category: c.category,
        description: c.description,
        location: c.location,
        campusZone: c.campusZone,
        eventDate: c.eventDate,
        eventTime: c.eventTime,
        imageUrl: c.imageUrl,
        aiSummary: c.aiSummary,
        aiTags: c.aiTags,
        verificationQuestions: c.verificationQuestions,
      })),
    }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'AI matching engine failed');
  }
  return {
    matches: (data.matches || []) as AiMatchCandidateResult[],
    engine: String(data.engine || 'gemini-4-hydrogen'),
    fallbackReason: data.fallbackReason ? String(data.fallbackReason) : undefined,
  };
}

export interface VerifyClaimResult {
  score: number;
  verdict: 'strong_match' | 'needs_review' | 'weak_match';
  notes: string;
  recommendedStatus: 'under_verification' | 'pending';
  engine?: string;
  attemptId?: string;
  cooldownTriggered?: boolean;
  cooldownUntil?: string | null;
  highRiskEscalated?: boolean;
  userNotice?: string;
}

export class ClaimVerificationApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly cooldownUntil?: string | null;
  public readonly retryAfterSec?: number;
  public readonly requiresAdditionalVerification?: boolean;
  public readonly additionalQuestions?: string[];
  public readonly canRequestReview?: boolean;

  constructor(
    message: string,
    status: number,
    details?: {
      code?: string;
      cooldownUntil?: string | null;
      retryAfterSec?: number;
      requiresAdditionalVerification?: boolean;
      additionalQuestions?: string[];
      canRequestReview?: boolean;
    }
  ) {
    super(message);
    this.name = 'ClaimVerificationApiError';
    this.status = status;
    this.code = details?.code;
    this.cooldownUntil = details?.cooldownUntil;
    this.retryAfterSec = details?.retryAfterSec;
    this.requiresAdditionalVerification = details?.requiresAdditionalVerification;
    this.additionalQuestions = details?.additionalQuestions;
    this.canRequestReview = details?.canRequestReview;
  }
}

export async function verifyClaimWithAI(payload: {
  reportId: string;
  reportTitle: string;
  reportCategory?: string;
  reportDescription: string;
  reportLocation: string;
  imageUrl?: string;
  questions: string[];
  answers: string[];
  extraVerificationProvided?: boolean;
  claimantName?: string;
  claimId?: string;
}): Promise<VerifyClaimResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/ai/verify-claim', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new ClaimVerificationApiError(data.error || 'AI ownership verification failed', resp.status, {
      code: data.code,
      cooldownUntil: data.cooldownUntil,
      retryAfterSec: data.retryAfterSec,
      requiresAdditionalVerification: data.requiresAdditionalVerification,
      additionalQuestions: Array.isArray(data.additionalQuestions)
        ? data.additionalQuestions
        : undefined,
      canRequestReview: data.canRequestReview,
    });
  }
  return data as VerifyClaimResult;
}

export async function fetchClaimEligibility(): Promise<import('../types').ClaimEligibilityResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/claim-eligibility', {
    method: 'GET',
    headers,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Unable to check claim eligibility');
  }
  return data as import('../types').ClaimEligibilityResponse;
}

export async function recordClaimOutcomeApi(payload: {
  claimId: string;
  claimantId: string;
  claimantName?: string;
  reportId: string;
  reportTitle?: string;
  reportCategory?: string;
  status: import('../types').ClaimStatus;
}): Promise<{ ok: boolean; highRiskEscalated?: boolean }> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/claim-outcome', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to sync claim outcome');
  }
  return data as { ok: boolean; highRiskEscalated?: boolean };
}

export async function submitSecurityReviewRequestApi(payload: {
  reason: string;
  displayName?: string;
}): Promise<{ ok: boolean; requestId: string; status: string; submittedAt: string }> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/review-request', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to submit review request');
  }
  return data as { ok: boolean; requestId: string; status: string; submittedAt: string };
}

export async function fetchAdminSecurityOverview(): Promise<import('../types').AdminSecurityOverview> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/admin/overview', {
    method: 'GET',
    headers,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to load fraud monitoring dashboard');
  }
  return data as import('../types').AdminSecurityOverview;
}

export async function updateFraudPolicyConfigApi(
  partial: Partial<import('../types').FraudPolicyConfig>
): Promise<{ ok: boolean; policy: import('../types').FraudPolicyConfig }> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/admin/config', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(partial),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to update security policy');
  }
  return data as { ok: boolean; policy: import('../types').FraudPolicyConfig };
}

export async function applyAdminSecurityActionApi(payload: {
  targetUserId: string;
  action: 'clear_restore' | 'require_extra_verification' | 'temporary_restrict';
  durationHours?: number;
  notes: string;
}): Promise<{
  ok: boolean;
  profile: import('../types').AccountSecurityProfile;
  auditEntry: import('../types').SecurityAuditLogEntry;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/admin/review-account', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to apply administrative action');
  }
  return data as {
    ok: boolean;
    profile: import('../types').AccountSecurityProfile;
    auditEntry: import('../types').SecurityAuditLogEntry;
  };
}

export async function resolveSecurityAlertApi(
  alertId: string
): Promise<{ ok: boolean; alert: import('../types').SecurityAlertRecord }> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/security/admin/resolve-alert', {
    method: 'POST',
    headers,
    body: JSON.stringify({ alertId }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'Failed to resolve security alert');
  }
  return data as { ok: boolean; alert: import('../types').SecurityAlertRecord };
}

