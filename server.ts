import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  FraudDetectionEngine,
  EXTRA_VERIFICATION_PROMPTS,
} from './src/server/fraudEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const DATA_DIR = path.resolve(__dirname, 'data');
const ASSETS_IMAGES_DIR = path.resolve(__dirname, 'src', 'assets', 'images');
const VAULT_FILE = path.resolve(DATA_DIR, 'verification-vault.json');
const FRAUD_STORE_FILE = path.resolve(DATA_DIR, 'fraud-security-store.json');
const BOOTSTRAP_ADMIN_EMAIL = 'srishanth823@gmail.com';

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const fraudEngine = new FraudDetectionEngine(FRAUD_STORE_FILE);

// Read Firebase projectId from provisioned config
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    firebaseProjectId = parsed.projectId || '';
  }
} catch (err) {
  console.error('Failed to read firebase-applet-config.json:', err);
}

// Initialize Gemini API client lazily/safely (server-side only, never exposed to client)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || 'missing-api-key',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const PRIMARY_AI_MODEL = 'gemini-4-hydrogen';
const SECONDARY_AI_MODEL = 'gemini-3.5-flash-lite';

// ============================================================================
// SERVER-SIDE PRIVATE VERIFICATION VAULT (Immutable owner-scoped, atomic write)
// ============================================================================
interface VaultEntry {
  reportId: string;
  reporterId: string;
  hiddenIdentifyingMarks: string;
  expectedAnswersSummary: string;
  updatedAt: string;
}

const DEFAULT_SAMPLE_VAULT: Record<string, VaultEntry> = {
  sample_found_laptop_01: {
    reportId: 'sample_found_laptop_01',
    reporterId: 'system_demo',
    hiddenIdentifyingMarks:
      'Matte black Dell 14-inch laptop. Faint diagonal scuff near the bottom-right lid corner, "ACM Hackathon 2026" monochrome sticker on the underside near the left hinge, and a dark blue fabric sleeve pocket holding a USB-C HDMI dongle.',
    expectedAnswersSummary:
      'Owner should mention Dell brand or matte black 14-inch form factor, an ACM/hackathon sticker on the underside or subtle lid scuff, and/or USB-C adapter or lockscreen/library study desk context near the east window.',
    updatedAt: '2026-12-09T12:00:00.000Z',
  },
  sample_found_wallet_02: {
    reportId: 'sample_found_wallet_02',
    reporterId: 'system_demo',
    hiddenIdentifyingMarks:
      'Dark navy leather bifold wallet containing a Northgate Transit student pass, a folded coffee punch card with 6 stamps, and initials "R.K." embossed subtly on the inside lower right flap.',
    expectedAnswersSummary:
      'Owner should identify the embossed initials R.K. inside, the transit pass, or the stamped coffee loyalty card.',
    updatedAt: '2026-12-09T12:00:00.000Z',
  },
  sample_found_headphones_03: {
    reportId: 'sample_found_headphones_03',
    reporterId: 'system_demo',
    hiddenIdentifyingMarks:
      'Silver Sony over-ear wireless headphones. Tiny piece of blue painter tape wrapped near the right earcup hinge and a short braided 3.5mm audio cable tucked inside the carry pouch.',
    expectedAnswersSummary:
      'Owner should know it is Sony silver/charcoal over-ear, mention the small tape mark near the hinge or braided aux cable, or recall sitting near the front left of Lecture Hall B.',
    updatedAt: '2026-12-09T12:00:00.000Z',
  },
  sample_found_keys_04: {
    reportId: 'sample_found_keys_04',
    reporterId: 'system_demo',
    hiddenIdentifyingMarks:
      'Two brass keys stamped with "M 412" and a black Yale key fob clipped to a deep blue woven lanyard.',
    expectedAnswersSummary:
      'Owner should mention Yale black key fob, two brass keys (stamped M or 412), and the woven navy/blue lanyard.',
    updatedAt: '2026-12-09T12:00:00.000Z',
  },
  sample_found_bottle_05: {
    reportId: 'sample_found_bottle_05',
    reporterId: 'system_demo',
    hiddenIdentifyingMarks:
      'Deep navy Hydro Flask insulated bottle with a small dent along the bottom rim and the owner name "Maya" written in silver marker underneath the base.',
    expectedAnswersSummary:
      'Owner should identify Hydro Flask brand, dent near the base, or name "Maya" marked under the bottom.',
    updatedAt: '2026-12-09T12:00:00.000Z',
  },
};

function atomicWriteJson(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readVault(): Record<string, VaultEntry> {
  try {
    if (!fs.existsSync(VAULT_FILE)) {
      atomicWriteJson(VAULT_FILE, DEFAULT_SAMPLE_VAULT);
      return { ...DEFAULT_SAMPLE_VAULT };
    }
    const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf-8'));
    return { ...DEFAULT_SAMPLE_VAULT, ...raw };
  } catch {
    return { ...DEFAULT_SAMPLE_VAULT };
  }
}

function writeVaultEntry(entry: VaultEntry): void {
  const vault = readVault();
  vault[entry.reportId] = entry;
  atomicWriteJson(VAULT_FILE, vault);
}

// ============================================================================
// CRYPTOGRAPHIC FIREBASE ID TOKEN VERIFICATION (Zero IAM / Admin SDK needed)
// ============================================================================
interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}
let certsCache: CachedCerts | null = null;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certsCache && certsCache.expiresAt > now) {
    return certsCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase signing certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  certsCache = { certs, expiresAt: now + maxAgeMs };
  return certs;
}

interface AuthedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    displayName: string;
  };
}

function base64UrlToBuffer(str: string): Buffer {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const base64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base64, 'base64');
}

async function verifyFirebaseToken(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      res.status(401).json({ error: 'Malformed authentication token.' });
      return;
    }

    const header = JSON.parse(base64UrlToBuffer(parts[0]).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlToBuffer(parts[1]).toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) {
      res.status(401).json({ error: 'Unsupported token signing algorithm.' });
      return;
    }
    if (!firebaseProjectId || payload.aud !== firebaseProjectId) {
      res.status(401).json({ error: 'Token audience mismatch.' });
      return;
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      res.status(401).json({ error: 'Token issuer mismatch.' });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec || !payload.sub) {
      res.status(401).json({ error: 'Authentication token expired.' });
      return;
    }
    if (payload.iat && payload.iat > nowSec + 300) {
      res.status(401).json({ error: 'Invalid token issue timestamp.' });
      return;
    }

    let certs = await getFirebasePublicCerts(false);
    let cert = certs[header.kid];
    if (!cert) {
      // Handle periodic Google key rotation once
      certs = await getFirebasePublicCerts(true);
      cert = certs[header.kid];
    }
    if (!cert) {
      res.status(401).json({ error: 'Unknown token signing key.' });
      return;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = base64UrlToBuffer(parts[2]);
    if (!verifier.verify(cert, sigBuf)) {
      res.status(401).json({ error: 'Invalid authentication token signature.' });
      return;
    }

    req.authUser = {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: Boolean(payload.email_verified),
      displayName: payload.name || (payload.email ? payload.email.split('@')[0] : 'Campus Member'),
    };
    next();
  } catch (err) {
    console.error('Token verification error:', err);
    res.status(401).json({ error: 'Unable to verify authentication session.' });
  }
}

function isVerifiedBootstrapAdmin(authUser?: AuthedRequest['authUser']): boolean {
  return Boolean(
    authUser &&
      authUser.emailVerified &&
      authUser.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  );
}

function requireVerifiedAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!isVerifiedBootstrapAdmin(req.authUser)) {
    res.status(403).json({
      error: 'Administrator privileges are required to access security monitoring controls.',
    });
    return;
  }
  next();
}

async function runAiBehavioralPatternSummary(userId: string): Promise<void> {
  try {
    const snapshot = fraudEngine.getAdminDashboardSnapshot();
    const profile = snapshot.profiles.find((p) => p.userId === userId);
    if (!profile || (profile.riskLevel !== 'MEDIUM' && profile.riskLevel !== 'HIGH')) {
      return;
    }
    const recentAttempts = snapshot.attempts
      .filter((a) => a.userId === userId)
      .slice(0, 10)
      .map((a) => ({
        reportTitle: a.reportTitle,
        category: a.reportCategory,
        aiScore: a.aiScore,
        verdict: a.verdict,
        outcome: a.outcome,
        lowEffortGuess: a.lowEffortGuess,
        createdAt: a.createdAt,
      }));

    const { data } = await generateJsonWithResilience<{ summary?: string }>({
      parts: [
        {
          text: [
            `You are Retrace's Fraud Intelligence Analyst assisting a campus Lost & Found administrator.`,
            `Analyze this account's claim pattern objectively, concisely, and fairly (avoid accusing without evidence; highlight whether behavior suggests opportunistic guessing across unrelated items or possible genuine confusion).`,
            `Account metrics:`,
            JSON.stringify({
              totalClaims: profile.totalClaims,
              successfulClaims: profile.successfulClaims,
              unsuccessfulClaims: profile.unsuccessfulClaims,
              distinctItemsCount: profile.distinctReportIds.length,
              distinctCategories: profile.distinctCategories,
              claimsLast1Hour: profile.claimsLast1Hour,
              claimsLast24Hours: profile.claimsLast24Hours,
              riskScore: profile.riskScore,
              riskLevel: profile.riskLevel,
              indicators: profile.riskIndicators.map((i) => i.label),
            }),
            `Recent attempts:`,
            JSON.stringify(recentAttempts),
            `Return JSON with a single field "summary" (2 concise sentences, max 360 chars) giving the administrator a clear investigative recommendation.`,
          ].join('\n'),
        },
      ],
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
        },
        required: ['summary'],
      },
    });
    if (data.summary) {
      fraudEngine.updateAiPatternSummary(userId, String(data.summary).trim());
    }
  } catch {
    // Non-blocking best-effort enrichment; deterministic explanation is always populated
  }
}

// ============================================================================
// LIGHTWEIGHT PER-USER RATE LIMITER (Protects AI quota & upload storage)
// ============================================================================
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimitByUser(bucketPrefix: string, maxRequests: number, windowMs: number) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const key = `${bucketPrefix}:${req.authUser?.uid || req.ip || 'anon'}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests in a short window. Please wait a few seconds and try again.',
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

// ============================================================================
// BINARY MAGIC-BYTE VALIDATION & SAFE IMAGE LOADING
// ============================================================================
function hasValidImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function parseValidatedDataUrl(
  dataUrl: string | undefined,
  maxBytes = 4 * 1024 * 1024
): { mimeType: string; ext: string; buffer: Buffer } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const rawMime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const extMap: Record<string, string> = {
    jpeg: 'jpg',
    jpg: 'jpg',
    png: 'png',
    webp: 'webp',
  };
  const ext = extMap[match[2]] || 'jpg';
  const buffer = Buffer.from(match[3], 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) return null;
  if (!hasValidImageMagicBytes(buffer, rawMime)) return null;
  return { mimeType: rawMime, ext, buffer };
}

function loadLocalImageAsInlineData(
  imageUrl: string | undefined,
  inlineImageDataUrl?: string
): { inlineData: { mimeType: string; data: string } } | null {
  if (imageUrl && typeof imageUrl === 'string') {
    let resolvedPath: string | null = null;
    if (imageUrl.startsWith('/api/uploads/')) {
      const fname = imageUrl.slice('/api/uploads/'.length);
      if (/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(fname)) {
        const candidate = path.resolve(UPLOADS_DIR, fname);
        if (candidate.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(candidate)) {
          resolvedPath = candidate;
        }
      }
    } else if (imageUrl.startsWith('/src/assets/images/')) {
      const fname = imageUrl.slice('/src/assets/images/'.length);
      if (/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(fname)) {
        const candidate = path.resolve(ASSETS_IMAGES_DIR, fname);
        if (candidate.startsWith(ASSETS_IMAGES_DIR + path.sep) && fs.existsSync(candidate)) {
          resolvedPath = candidate;
        }
      }
    }

    if (resolvedPath) {
      const ext = path.extname(resolvedPath).toLowerCase();
      const mimeType =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      const buf = fs.readFileSync(resolvedPath);
      if (buf.length > 0 && buf.length <= 5 * 1024 * 1024) {
        return { inlineData: { mimeType, data: buf.toString('base64') } };
      }
    }
  }

  // Fallback to validated inline data URL (e.g., recovered from Firestore /reportImages)
  const parsed = parseValidatedDataUrl(inlineImageDataUrl, 500 * 1024);
  if (parsed) {
    return { inlineData: { mimeType: parsed.mimeType, data: parsed.buffer.toString('base64') } };
  }
  return null;
}

// ============================================================================
// GEMINI RETRY WITH EXPONENTIAL BACKOFF + SECONDARY ACTIVE MODEL FALLBACK
// ============================================================================
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

async function generateJsonWithResilience<T>(params: {
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  responseSchema: Record<string, unknown>;
}): Promise<{ data: T; engine: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const attempts: Array<{ model: string; useLowThinking: boolean; delayBeforeMs: number }> = [
    { model: PRIMARY_AI_MODEL, useLowThinking: true, delayBeforeMs: 0 },
    { model: PRIMARY_AI_MODEL, useLowThinking: true, delayBeforeMs: 700 },
    { model: SECONDARY_AI_MODEL, useLowThinking: false, delayBeforeMs: 400 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }
    try {
      const config: Record<string, unknown> = {
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      };
      if (attempt.useLowThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: { parts: params.parts },
        config,
      });
      const text = (response.text || '').trim();
      const parsed = JSON.parse(text) as T;
      return { data: parsed, engine: attempt.model };
    } catch (err) {
      lastErr = err;
      if (!isRetryableAiError(err)) {
        break;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini API request failed');
}

// ============================================================================
// DOCUMENTED MULTI-SIGNAL DETERMINISTIC MATCHING & VERIFICATION ENGINE
// Used to (a) pre-rank candidates before Gemini multimodal vision, and
// (b) provide a transparent, documented fallback if Gemini is unreachable.
// ============================================================================
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'been',
  'was', 'were', 'left', 'found', 'lost', 'item', 'missing', 'near', 'into',
  'onto', 'over', 'under', 'about', 'after', 'before', 'around', 'table', 'desk',
  'floor', 'very', 'some', 'small', 'large', 'inside', 'outside', 'there', 'their',
]);

const VISUAL_DESCRIPTORS = new Set([
  'black', 'matte', 'silver', 'grey', 'gray', 'white', 'navy', 'blue', 'red',
  'green', 'brown', 'tan', 'gold', 'brass', 'pink', 'purple', 'orange', 'yellow',
  'leather', 'metal', 'stainless', 'plastic', 'fabric', 'woven', 'aluminum',
  'laptop', 'phone', 'wallet', 'keys', 'key', 'fob', 'lanyard', 'headphones',
  'earbuds', 'bottle', 'flask', 'backpack', 'bag', 'charger', 'book', 'notebook',
  'glasses', 'watch', 'ring', 'card', 'id', 'dell', 'apple', 'macbook', 'iphone',
  'sony', 'bose', 'hydro', 'yale', 'samsung', 'lenovo', 'hp', 'asus', 'ipad',
]);

const RELATED_CATEGORIES: Record<string, string[]> = {
  Electronics: ['Audio'],
  Audio: ['Electronics'],
  'Wallets & IDs': ['Bags & Accessories'],
  'Bags & Accessories': ['Wallets & IDs', 'Electronics'],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function jaccardOverlap(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let shared = 0;
  for (const tok of setA) {
    if (setB.has(tok)) {
      shared++;
    } else if (tok.length >= 4) {
      // Partial stem/substring match (e.g., "laptop" vs "laptops")
      for (const bTok of setB) {
        if (bTok.length >= 4 && (bTok.startsWith(tok) || tok.startsWith(bTok))) {
          shared += 0.75;
          break;
        }
      }
    }
  }
  const union = setA.size + setB.size - Math.min(shared, Math.min(setA.size, setB.size));
  return union > 0 ? Math.min(1, shared / union) : 0;
}

function parseReportTimestampMs(dateStr?: string, timeStr?: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const safeTime = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : '12:00';
  const ms = Date.parse(`${dateStr}T${safeTime}:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

export interface MatchableReportPayload {
  id: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  location: string;
  campusZone: string;
  eventDate: string;
  eventTime: string;
  imageUrl?: string;
  inlineImageDataUrl?: string;
  aiSummary?: string;
  aiTags?: string[];
  verificationQuestions?: string[];
}

interface ScoredMatchCandidate {
  candidateId: string;
  confidenceScore: number;
  visualScore: number;
  textScore: number;
  locationTimeScore: number;
  reasoning: string;
  verificationQuestions: string[];
}

function computeDeterministicMatch(
  source: MatchableReportPayload,
  candidate: MatchableReportPayload
): ScoredMatchCandidate {
  const lost = source.type === 'lost' ? source : candidate;
  const found = source.type === 'found' ? source : candidate;

  // 1. Category score (0-100)
  const exactCat = source.category === candidate.category;
  const relatedCat = (RELATED_CATEGORIES[source.category] || []).includes(candidate.category);
  const categoryScore = exactCat ? 100 : relatedCat ? 45 : 0;

  // 2. Text similarity: Title + Description + AI Summary + Tags
  const titleOverlap = jaccardOverlap(tokenize(source.title), tokenize(candidate.title));
  const bodyA = tokenize(
    `${source.title} ${source.description} ${source.aiSummary || ''} ${(source.aiTags || []).join(' ')}`
  );
  const bodyB = tokenize(
    `${candidate.title} ${candidate.description} ${candidate.aiSummary || ''} ${(candidate.aiTags || []).join(' ')}`
  );
  const bodyOverlap = jaccardOverlap(bodyA, bodyB);
  const textScore = Math.min(
    100,
    Math.round(categoryScore * 0.35 + titleOverlap * 100 * 0.35 + bodyOverlap * 100 * 0.45)
  );

  // 3. Visual/physical attribute overlap (color, material, object type, brand)
  const visA = bodyA.filter((t) => VISUAL_DESCRIPTORS.has(t));
  const visB = bodyB.filter((t) => VISUAL_DESCRIPTORS.has(t));
  const visualOverlap = jaccardOverlap(visA, visB);
  const visualScore = Math.min(
    100,
    Math.round(
      (visA.length > 0 && visB.length > 0 ? visualOverlap * 75 : bodyOverlap * 45) +
        (exactCat ? 25 : relatedCat ? 10 : 0)
    )
  );

  // 4. Spatial & chronological alignment
  const sameZone =
    Boolean(source.campusZone && candidate.campusZone) &&
    source.campusZone.toLowerCase() === candidate.campusZone.toLowerCase();
  const locOverlap = jaccardOverlap(
    tokenize(`${source.campusZone} ${source.location}`),
    tokenize(`${candidate.campusZone} ${candidate.location}`)
  );
  const spatialPts = (sameZone ? 45 : 0) + Math.round(locOverlap * 30);

  let temporalPts = 12; // neutral if timestamps missing
  let timeDetail = 'dates logged nearby';
  const lostMs = parseReportTimestampMs(lost.eventDate, lost.eventTime);
  const foundMs = parseReportTimestampMs(found.eventDate, found.eventTime);
  if (lostMs !== null && foundMs !== null) {
    const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
    if (diffHours >= -2 && diffHours <= 4) {
      temporalPts = 25;
      timeDetail = 'found within a few hours of being lost';
    } else if (diffHours > 4 && diffHours <= 48) {
      temporalPts = 20;
      timeDetail = 'found within 48 hours of being lost';
    } else if (diffHours > 48 && diffHours <= 168) {
      temporalPts = 12;
      timeDetail = 'found within the same week';
    } else if (diffHours < -24) {
      // Found more than 24h BEFORE it was reportedly lost — unlikely
      temporalPts = 0;
      timeDetail = 'timeline mismatch (found earlier than reported lost date)';
    } else {
      temporalPts = 5;
      timeDetail = 'timestamps are more than a week apart';
    }
  }
  const locationTimeScore = Math.min(100, spatialPts + temporalPts);

  // Weighted composite confidence score (strict category mismatch penalty)
  const rawConfidence = Math.round(
    0.25 * visualScore + 0.45 * textScore + 0.3 * locationTimeScore
  );
  const confidenceScore =
    !exactCat && !relatedCat && titleOverlap < 0.25
      ? Math.min(35, rawConfidence)
      : Math.min(96, rawConfidence);

  const sharedTerms = Array.from(new Set(bodyA.filter((t) => new Set(bodyB).has(t)))).slice(0, 4);
  const reasoning = [
    exactCat
      ? `Both reports are in ${source.category}${sharedTerms.length ? ` with matching attributes (${sharedTerms.join(', ')})` : ''}.`
      : `Descriptions share overlapping attributes (${sharedTerms.join(', ') || 'similar physical features'}).`,
    sameZone
      ? `Both occurred in ${source.campusZone} (${timeDetail}).`
      : `Location context aligns partially (${timeDetail}).`,
  ].join(' ');

  const questions =
    found.verificationQuestions && found.verificationQuestions.length > 0
      ? found.verificationQuestions.slice(0, 3)
      : [
          `What distinctive marks, stickers, scratches, or brand details identify this ${found.category.toLowerCase()} item?`,
          'What accessories, case, or contents were with the item?',
          `Where specifically in ${found.campusZone || 'the venue'} did you last have it?`,
        ];

  return {
    candidateId: candidate.id,
    confidenceScore,
    visualScore,
    textScore,
    locationTimeScore,
    reasoning: reasoning.slice(0, 900),
    verificationQuestions: questions,
  };
}

// ============================================================================
// EXPRESS APPLICATION
// ============================================================================
async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Safe baseline security headers (iframe-compatible: no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      firebaseConfigured: Boolean(firebaseProjectId),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // 1. Safe Image Upload Endpoint (Authenticated + Magic-Byte Validated + Rate Limited)
  app.post(
    '/api/uploads',
    verifyFirebaseToken,
    rateLimitByUser('uploads', 25, 60_000),
    (req: AuthedRequest, res: Response) => {
      try {
        const { dataUrl, imageId: requestedId } = req.body as {
          dataUrl?: string;
          imageId?: string;
        };
        const parsed = parseValidatedDataUrl(dataUrl, 4 * 1024 * 1024);
        if (!parsed) {
          res.status(400).json({
            error: 'Valid JPEG, PNG, or WebP image (under 4 MB) is required.',
          });
          return;
        }

        const safeId =
          requestedId && /^[a-zA-Z0-9_-]{8,64}$/.test(requestedId)
            ? requestedId
            : crypto.randomUUID();
        const filename = `${safeId}.${parsed.ext}`;
        const targetPath = path.resolve(UPLOADS_DIR, filename);
        if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid upload destination.' });
          return;
        }

        fs.writeFileSync(targetPath, parsed.buffer);
        res.json({
          imageId: safeId,
          imageUrl: `/api/uploads/${filename}`,
          mimeType: parsed.mimeType,
          sizeBytes: parsed.buffer.length,
        });
      } catch (err) {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'Failed to store uploaded image.' });
      }
    }
  );

  // Serve confined uploaded images
  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = req.params.filename || '';
    if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(targetPath);
  });

  // 2. Register Hidden Identifying Marks in Server Vault (Owner-Immutable, Anti-IDOR)
  app.post(
    '/api/ai/register-vault',
    verifyFirebaseToken,
    rateLimitByUser('vault', 30, 60_000),
    (req: AuthedRequest, res: Response) => {
      try {
        const { reportId, hiddenIdentifyingMarks, expectedAnswersSummary } = req.body as {
          reportId?: string;
          hiddenIdentifyingMarks?: string;
          expectedAnswersSummary?: string;
        };
        if (!reportId || !/^[a-zA-Z0-9_-]{1,128}$/.test(reportId)) {
          res.status(400).json({ error: 'Valid reportId is required.' });
          return;
        }

        const callerUid = req.authUser!.uid;
        const isBootstrapAdmin =
          req.authUser!.emailVerified && req.authUser!.email === BOOTSTRAP_ADMIN_EMAIL;

        // Protect built-in demo vault entries and existing user vault entries from IDOR overwrite
        const vault = readVault();
        const existing = vault[reportId];
        if (existing && existing.reporterId !== callerUid && !isBootstrapAdmin) {
          res.status(403).json({
            error: 'Forbidden: Only the original reporter may update this verification vault.',
          });
          return;
        }

        writeVaultEntry({
          reportId,
          reporterId: existing ? existing.reporterId : callerUid,
          hiddenIdentifyingMarks: String(hiddenIdentifyingMarks || '').slice(0, 600),
          expectedAnswersSummary: String(expectedAnswersSummary || '').slice(0, 800),
          updatedAt: new Date().toISOString(),
        });
        res.json({ ok: true });
      } catch (err) {
        console.error('Vault register error:', err);
        res.status(500).json({ error: 'Failed to save verification vault entry.' });
      }
    }
  );

  // 3. AI Item Image & Description Analysis (Gemini + Transparent Fallback)
  app.post(
    '/api/ai/analyze-item',
    verifyFirebaseToken,
    rateLimitByUser('ai', 30, 60_000),
    async (req: AuthedRequest, res: Response) => {
      const {
        type,
        title,
        category,
        description,
        location,
        imageUrl,
        inlineImageDataUrl,
        hiddenIdentifyingMarks,
      } = req.body as {
        type?: string;
        title?: string;
        category?: string;
        description?: string;
        location?: string;
        imageUrl?: string;
        inlineImageDataUrl?: string;
        hiddenIdentifyingMarks?: string;
      };

      const safeTitle = String(title || '').trim().slice(0, 120);
      const safeCategory = String(category || 'Other').slice(0, 60);
      const safeDesc = String(description || '').trim().slice(0, 1200);
      const safeLoc = String(location || '').trim().slice(0, 160);

      if (safeTitle.length < 2 || safeDesc.length < 5) {
        res.status(400).json({ error: 'Item title and description are required for analysis.' });
        return;
      }

      try {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> =
          [];
        const imgPart = loadLocalImageAsInlineData(imageUrl, inlineImageDataUrl);
        if (imgPart) {
          parts.push(imgPart);
        }

        parts.push({
          text: [
            `You are Retrace's Lost & Found AI intake specialist.`,
            `Analyze this ${type === 'found' ? 'FOUND' : 'LOST'} item report and its photograph (if provided).`,
            `Item Title: ${safeTitle}`,
            `Selected Category: ${safeCategory}`,
            `Public Description: ${safeDesc}`,
            `Location: ${safeLoc}`,
            hiddenIdentifyingMarks
              ? `Private Hidden Details (DO NOT reveal these in aiSummary, aiTags, or verificationQuestions): ${String(hiddenIdentifyingMarks).slice(0, 600)}`
              : `No private hidden details entered yet.`,
            `Tasks:`,
            `1. Produce a concise public aiSummary (max 240 chars) describing observable general attributes without leaking private hidden marks.`,
            `2. Extract 3-6 concise lowercase aiTags for search & matching (color, object type, material, location type).`,
            `3. Suggest the best category from: Electronics, Wallets & IDs, Keys, Audio, Books & Notes, Bags & Accessories, Water Bottles, Other.`,
            `4. Generate exactly 3 smart ownership verification questions that test ONLY non-public details an authentic owner would know (e.g., unique scratches, stickers, hidden engravings, inside contents, lockscreen/wallpaper, attached accessories, or exact placement). NEVER ask trivial questions answerable from the public title/color/category alone, and NEVER hint at or reveal any hidden details.`,
            `5. Produce an internal expectedAnswersSummary (max 400 chars) summarizing what a genuine owner's answers should align with.`,
          ].join('\n'),
        });

        const { data: parsed, engine } = await generateJsonWithResilience<{
          aiSummary?: string;
          aiTags?: unknown[];
          suggestedCategory?: string;
          verificationQuestions?: unknown[];
          expectedAnswersSummary?: string;
        }>({
          parts,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              aiSummary: { type: Type.STRING },
              aiTags: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestedCategory: { type: Type.STRING },
              verificationQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
              expectedAnswersSummary: { type: Type.STRING },
            },
            required: [
              'aiSummary',
              'aiTags',
              'suggestedCategory',
              'verificationQuestions',
              'expectedAnswersSummary',
            ],
          },
        });

        res.json({
          aiSummary: String(parsed.aiSummary || '').slice(0, 480),
          aiTags: Array.isArray(parsed.aiTags)
            ? parsed.aiTags.slice(0, 6).map((t) => String(t).slice(0, 40))
            : [],
          suggestedCategory: String(parsed.suggestedCategory || safeCategory),
          verificationQuestions: Array.isArray(parsed.verificationQuestions)
            ? parsed.verificationQuestions.slice(0, 3).map((q) => String(q).slice(0, 220))
            : [],
          expectedAnswersSummary: String(parsed.expectedAnswersSummary || '').slice(0, 750),
          engine,
        });
      } catch (err) {
        console.warn('Gemini analyze-item unavailable, using transparent deterministic fallback:', err);
        const tokens = Array.from(new Set(tokenize(`${safeTitle} ${safeDesc}`))).slice(0, 5);
        const fallbackTags = Array.from(
          new Set([safeCategory.toLowerCase(), ...tokens])
        ).slice(0, 6);
        res.json({
          aiSummary: `${safeTitle} (${safeCategory}) reported at ${safeLoc}. ${safeDesc.slice(0, 140)}`.slice(
            0,
            240
          ),
          aiTags: fallbackTags,
          suggestedCategory: safeCategory,
          verificationQuestions:
            type === 'found'
              ? [
                  `What brand, model, or distinctive marks identify this ${safeCategory.toLowerCase()} item?`,
                  'What accessories, stickers, or contents were kept with it?',
                  `Where specifically near ${safeLoc || 'campus'} did you last have it?`,
                ]
              : [],
          expectedAnswersSummary: String(hiddenIdentifyingMarks || safeDesc).slice(0, 400),
          engine: 'deterministic-fallback',
          fallbackReason:
            err instanceof Error
              ? `External AI temporarily unavailable (${err.message.slice(0, 100)}). Used deterministic text indexing.`
              : 'External AI temporarily unavailable. Used deterministic text indexing.',
        });
      }
    }
  );

  // 4. AI Multi-Modal Report Matching Agent (Pre-Ranked + Gemini Vision + Transparent Fallback)
  app.post(
    '/api/ai/match-report',
    verifyFirebaseToken,
    rateLimitByUser('ai', 30, 60_000),
    async (req: AuthedRequest, res: Response) => {
      const { sourceReport, candidates } = req.body as {
        sourceReport?: MatchableReportPayload;
        candidates?: MatchableReportPayload[];
      };

      if (!sourceReport || !Array.isArray(candidates)) {
        res.status(400).json({ error: 'sourceReport and candidates array are required.' });
        return;
      }

      if (candidates.length === 0) {
        res.json({ matches: [], engine: PRIMARY_AI_MODEL });
        return;
      }

      // Deduplicate candidates by ID and filter strictly to opposite report type
      const seenIds = new Set<string>();
      const validCandidates = candidates.filter((c) => {
        if (!c || !c.id || c.id === sourceReport.id || seenIds.has(c.id)) return false;
        if (c.type === sourceReport.type) return false;
        seenIds.add(c.id);
        return true;
      });

      if (validCandidates.length === 0) {
        res.json({ matches: [], engine: PRIMARY_AI_MODEL });
        return;
      }

      // Step A: Pre-rank candidates with our documented deterministic scorer
      // so the TOP 10 candidates (and top 4 images!) are always sent to Gemini Vision.
      const deterministicRanked = validCandidates
        .map((c) => ({ candidate: c, baseline: computeDeterministicMatch(sourceReport, c) }))
        .sort((a, b) => b.baseline.confidenceScore - a.baseline.confidenceScore);

      const topCandidates = deterministicRanked.slice(0, 10).map((item) => item.candidate);

      try {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> =
          [];

        const sourceImg = loadLocalImageAsInlineData(
          sourceReport.imageUrl,
          sourceReport.inlineImageDataUrl
        );
        if (sourceImg) {
          parts.push({ text: 'SOURCE REPORT PHOTOGRAPH:' });
          parts.push(sourceImg);
        }

        // Attach up to 4 highest-ranked candidate photographs for true multimodal visual comparison
        let attachedCandidatePhotos = 0;
        for (const c of topCandidates) {
          if (attachedCandidatePhotos >= 4) break;
          const cImg = loadLocalImageAsInlineData(c.imageUrl, c.inlineImageDataUrl);
          if (cImg) {
            parts.push({ text: `CANDIDATE [${c.id}] PHOTOGRAPH (${c.title}):` });
            parts.push(cImg);
            attachedCandidatePhotos++;
          }
        }

        const candidateSummaryList = topCandidates.map((c) => ({
          id: c.id,
          type: c.type,
          title: c.title,
          category: c.category,
          description: c.description,
          location: c.location,
          campusZone: c.campusZone,
          eventDate: c.eventDate,
          eventTime: c.eventTime,
          aiSummary: c.aiSummary || '',
          aiTags: c.aiTags || [],
        }));

        parts.push({
          text: [
            `You are Retrace's Intelligent Lost & Found Matching Agent.`,
            `Compare the SOURCE ${sourceReport.type.toUpperCase()} report against each CANDIDATE report using ONLY factual data provided below (and photographs if attached).`,
            `Scoring Rubric (be strict; never match unrelated item types):`,
            `- visualScore (0-100): Visual & physical object similarity (color, form factor, material, brand, photographs).`,
            `- textScore (0-100): Semantic overlap across item name, category, description, and AI tags.`,
            `- locationTimeScore (0-100): Campus/venue zone proximity and chronological plausibility (found date/time should align closely with or shortly after lost date/time; penalize impossible timelines).`,
            `- confidenceScore (0-100): Weighted overall score (0.35 * visualScore + 0.35 * textScore + 0.30 * locationTimeScore). ONLY include candidates with confidenceScore >= 48 and compatible item type/category.`,
            `- reasoning: 2 concise, factual sentences citing the exact matching attributes, location, and time.`,
            `- verificationQuestions: 3 smart ownership verification questions asking about non-public details (marks, stickers, accessories, contents) without revealing private details.`,
            ``,
            `SOURCE REPORT:`,
            JSON.stringify({
              id: sourceReport.id,
              type: sourceReport.type,
              title: sourceReport.title,
              category: sourceReport.category,
              description: sourceReport.description,
              location: sourceReport.location,
              campusZone: sourceReport.campusZone,
              eventDate: sourceReport.eventDate,
              eventTime: sourceReport.eventTime,
              aiSummary: sourceReport.aiSummary || '',
              aiTags: sourceReport.aiTags || [],
            }),
            ``,
            `CANDIDATES:`,
            JSON.stringify(candidateSummaryList),
          ].join('\n'),
        });

        const { data: parsed, engine } = await generateJsonWithResilience<{
          matches?: Array<{
            candidateId?: string;
            confidenceScore?: number;
            visualScore?: number;
            textScore?: number;
            locationTimeScore?: number;
            reasoning?: string;
            verificationQuestions?: unknown[];
          }>;
        }>({
          parts,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    candidateId: { type: Type.STRING },
                    confidenceScore: { type: Type.NUMBER },
                    visualScore: { type: Type.NUMBER },
                    textScore: { type: Type.NUMBER },
                    locationTimeScore: { type: Type.NUMBER },
                    reasoning: { type: Type.STRING },
                    verificationQuestions: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'candidateId',
                    'confidenceScore',
                    'visualScore',
                    'textScore',
                    'locationTimeScore',
                    'reasoning',
                    'verificationQuestions',
                  ],
                },
              },
            },
            required: ['matches'],
          },
        });

        const validIds = new Set(topCandidates.map((c) => c.id));
        const dedupeOut = new Set<string>();
        const cleanMatches = (Array.isArray(parsed.matches) ? parsed.matches : [])
          .filter((m) => {
            if (!m.candidateId || !validIds.has(m.candidateId) || dedupeOut.has(m.candidateId)) {
              return false;
            }
            dedupeOut.add(m.candidateId);
            return Number(m.confidenceScore) >= 48;
          })
          .map((m) => {
            const v = Math.max(0, Math.min(100, Math.round(Number(m.visualScore))));
            const t = Math.max(0, Math.min(100, Math.round(Number(m.textScore))));
            const lt = Math.max(0, Math.min(100, Math.round(Number(m.locationTimeScore))));
            // Enforce documented weighted score formula
            const weighted = Math.round(0.35 * v + 0.35 * t + 0.3 * lt);
            return {
              candidateId: m.candidateId!,
              confidenceScore: Math.max(0, Math.min(100, weighted)),
              visualScore: v,
              textScore: t,
              locationTimeScore: lt,
              reasoning: String(m.reasoning || '').slice(0, 900),
              verificationQuestions: Array.isArray(m.verificationQuestions)
                ? m.verificationQuestions.slice(0, 3).map((q) => String(q).slice(0, 220))
                : [],
            };
          })
          .filter((m) => m.confidenceScore >= 48)
          .sort((a, b) => b.confidenceScore - a.confidenceScore)
          .slice(0, 5);

        res.json({ matches: cleanMatches, engine });
      } catch (err) {
        console.warn('Gemini match-report unavailable, using transparent deterministic fallback:', err);
        const fallbackMatches = deterministicRanked
          .map((item) => item.baseline)
          .filter((m) => m.confidenceScore >= 48 && m.textScore >= 25)
          .slice(0, 5);

        res.json({
          matches: fallbackMatches,
          engine: 'deterministic-fallback',
          fallbackReason:
            err instanceof Error
              ? `External AI temporarily unavailable (${err.message.slice(0, 100)}). Ranked using transparent multi-signal scoring (category, keywords, zone & timeline).`
              : 'External AI temporarily unavailable. Ranked using transparent multi-signal scoring.',
        });
      }
    }
  );

  // 5. AI Ownership Verification Judge + Fraud Prevention & Rate-Limit Gate
  app.post(
    '/api/ai/verify-claim',
    verifyFirebaseToken,
    rateLimitByUser('ai', 30, 60_000),
    async (req: AuthedRequest, res: Response) => {
      const {
        reportId,
        reportTitle,
        reportCategory,
        reportDescription,
        reportLocation,
        imageUrl,
        inlineImageDataUrl,
        questions,
        answers,
        extraVerificationProvided,
        claimantName,
        claimId,
      } = req.body as {
        reportId?: string;
        reportTitle?: string;
        reportCategory?: string;
        reportDescription?: string;
        reportLocation?: string;
        imageUrl?: string;
        inlineImageDataUrl?: string;
        questions?: string[];
        answers?: string[];
        extraVerificationProvided?: boolean;
        claimantName?: string;
        claimId?: string;
      };

      if (!reportId || !Array.isArray(questions) || !Array.isArray(answers)) {
        res.status(400).json({ error: 'reportId, questions, and answers are required.' });
        return;
      }

      const authUser = req.authUser!;
      const userContext = {
        uid: authUser.uid,
        email: authUser.email,
        displayName: (claimantName || authUser.displayName || 'Campus Member').slice(0, 80),
      };

      // Server-authoritative claim rate-limit, cooldown, and restriction gate
      const eligibility = fraudEngine.checkClaimEligibility(userContext, Date.now(), true);
      if (!eligibility.allowed) {
        const statusCode =
          eligibility.blockedReasonCode === 'admin_temporary_restriction' ? 403 : 429;
        res.status(statusCode).json({
          error: eligibility.userMessage,
          code: eligibility.blockedReasonCode || 'claim_temporarily_paused',
          cooldownUntil: eligibility.cooldownUntil,
          retryAfterSec: eligibility.retryAfterSec,
          canRequestReview: eligibility.canRequestReview,
          reviewRequestStatus: eligibility.reviewRequestStatus,
        });
        return;
      }

      const cleanedAnswers = answers
        .slice(0, 6)
        .map((a) => String(a || '').trim().slice(0, 400));

      // Enforce additional private-detail verification prompts for flagged / medium-risk accounts
      if (eligibility.requiresAdditionalVerification) {
        const extraAnswersValid =
          Boolean(extraVerificationProvided) &&
          cleanedAnswers.length >= 4 &&
          cleanedAnswers.slice(3).filter((a) => a.length >= 10).length >= 1;
        if (!extraAnswersValid) {
          res.status(400).json({
            error:
              'Additional ownership verification is required before submitting this claim. Please answer the additional private-detail prompts thoroughly.',
            code: 'additional_verification_required',
            requiresAdditionalVerification: true,
            additionalQuestions: EXTRA_VERIFICATION_PROMPTS,
          });
          return;
        }
      }

      const vault = readVault();
      const privateEntry = vault[reportId];

      const qaPairs = questions.slice(0, 6).map((q, idx) => ({
        question: String(q).slice(0, 240),
        claimantAnswer: cleanedAnswers[idx] || '',
      }));

      let score = 50;
      let verdict: 'strong_match' | 'needs_review' | 'weak_match' = 'needs_review';
      let notes = 'Verification submitted for finder review.';
      let recommendedStatus: 'under_verification' | 'pending' = 'under_verification';
      let engine = PRIMARY_AI_MODEL;

      try {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> =
          [];
        const imgPart = loadLocalImageAsInlineData(imageUrl, inlineImageDataUrl);
        if (imgPart) {
          parts.push({ text: 'FOUND ITEM PHOTOGRAPH (for private verification reference):' });
          parts.push(imgPart);
        }

        parts.push({
          text: [
            `You are Retrace's Anti-Fraud Ownership Verification Judge.`,
            `Evaluate whether the claimant's answers prove genuine ownership of the found item using ONLY non-public specifics.`,
            `CRITICAL ANTI-GUESSING & PRIVACY RULES:`,
            `1. Do NOT reward answers that simply repeat public listing info (item color, category, or public location) or use vague guesses like "black", "standard", "not sure", or "no marks".`,
            `2. When confidential hidden marks exist, require specific alignment with at least one private mark, internal content, brand/model detail, accessory, or distinctive feature to score >= 65.`,
            `3. NEVER quote, reveal, or hint at any hidden identifying marks that the claimant failed to mention in your "notes" field.`,
            ``,
            `FOUND ITEM PUBLIC INFO:`,
            `Title: ${String(reportTitle || '').slice(0, 120)}`,
            `Category: ${String(reportCategory || 'Other').slice(0, 60)}`,
            `Description: ${String(reportDescription || '').slice(0, 1200)}`,
            `Location: ${String(reportLocation || '').slice(0, 160)}`,
            ``,
            `CONFIDENTIAL HIDDEN VERIFICATION DETAILS (STRICTLY PRIVATE - DO NOT LEAK):`,
            privateEntry
              ? `Hidden Marks: ${privateEntry.hiddenIdentifyingMarks}\nExpected Answers Guide: ${privateEntry.expectedAnswersSummary}`
              : `No extra hidden marks were recorded; evaluate specificity, consistency with the photo, and plausibility of the claimant's non-public details.`,
            ``,
            `CLAIMANT Q&A SUBMISSION:`,
            JSON.stringify(qaPairs),
            ``,
            `Return JSON with:`,
            `- score (0-100): Confidence that the claimant is the true owner (80-100 = strong_match, 50-79 = needs_review, 0-49 = weak_match).`,
            `- verdict: "strong_match" | "needs_review" | "weak_match"`,
            `- notes: 2 concise, neutral sentences explaining the assessment WITHOUT leaking any unmentioned private details.`,
            `- recommendedStatus: "under_verification" (if score >= 45, awaiting Finder confirmation) | "pending" (if score < 45).`,
          ].join('\n'),
        });

        const result = await generateJsonWithResilience<{
          score?: number;
          verdict?: string;
          notes?: string;
          recommendedStatus?: string;
        }>({
          parts,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: { type: Type.NUMBER },
              verdict: { type: Type.STRING },
              notes: { type: Type.STRING },
              recommendedStatus: { type: Type.STRING },
            },
            required: ['score', 'verdict', 'notes', 'recommendedStatus'],
          },
        });

        score = Math.max(0, Math.min(100, Math.round(Number(result.data.score ?? 50))));
        verdict = score >= 80 ? 'strong_match' : score >= 50 ? 'needs_review' : 'weak_match';
        notes = String(result.data.notes || 'Verification submitted for finder review.').slice(
          0,
          750
        );
        recommendedStatus = score >= 45 ? 'under_verification' : 'pending';
        engine = result.engine;
      } catch (err) {
        console.warn('Gemini verify-claim unavailable, using transparent deterministic fallback:', err);
        const answerTokens = tokenize(qaPairs.map((p) => p.claimantAnswer).join(' '));
        const publicTokens = new Set(
          tokenize(`${reportTitle || ''} ${reportDescription || ''} ${reportLocation || ''}`)
        );
        const vaultTokens = privateEntry
          ? tokenize(
              `${privateEntry.hiddenIdentifyingMarks} ${privateEntry.expectedAnswersSummary}`
            ).filter((tok) => !publicTokens.has(tok) || tok.length >= 5)
          : Array.from(publicTokens);
        const uniqueVault = Array.from(new Set(vaultTokens));
        const answerSet = new Set(answerTokens);
        let hits = 0;
        for (const tok of uniqueVault) {
          if (answerSet.has(tok)) hits++;
        }
        const coverage = uniqueVault.length > 0 ? hits / Math.min(uniqueVault.length, 8) : 0.35;
        const specificityBonus =
          hits > 0 && answerTokens.length >= 8 ? 14 : hits > 0 && answerTokens.length >= 4 ? 7 : 0;
        score = Math.max(12, Math.min(88, Math.round(coverage * 76 + specificityBonus)));
        verdict = score >= 75 ? 'strong_match' : score >= 45 ? 'needs_review' : 'weak_match';
        notes =
          'Evaluated via deterministic fallback scoring while external AI was busy. Private verification details remain hidden; Finder review is required to approve handoff.';
        recommendedStatus = score >= 45 ? 'under_verification' : 'pending';
        engine = 'deterministic-fallback';
      }

      // Record attempt in server-authoritative fraud engine
      const recorded = fraudEngine.recordClaimVerificationAttempt({
        user: userContext,
        reportId: String(reportId).slice(0, 128),
        reportTitle: String(reportTitle || 'Found Item').slice(0, 120),
        reportCategory: String(reportCategory || 'Other').slice(0, 60),
        questions: qaPairs.map((p) => p.question),
        answers: qaPairs.map((p) => p.claimantAnswer),
        aiScore: score,
        verdict,
        extraVerificationProvided: Boolean(extraVerificationProvided),
        claimId: claimId ? String(claimId).slice(0, 128) : undefined,
      });

      // Trigger non-blocking Gemini behavioral summary for administrators when risk elevates
      if (recorded.profile.riskLevel === 'MEDIUM' || recorded.profile.riskLevel === 'HIGH') {
        void runAiBehavioralPatternSummary(userContext.uid);
      }

      // Return strictly sanitized user-safe output (never expose numeric riskScore or fraud indicators)
      res.json({
        score,
        verdict,
        notes,
        recommendedStatus,
        engine,
        attemptId: recorded.attempt.id,
        cooldownTriggered: recorded.cooldownTriggered,
        cooldownUntil: recorded.cooldownTriggered ? recorded.profile.cooldownUntil : null,
        highRiskEscalated:
          recorded.profile.riskLevel === 'HIGH' &&
          recorded.emittedAlerts.some((a) => a.severity === 'HIGH'),
        userNotice: recorded.cooldownTriggered
          ? 'Your verification answers were logged. Because several recent claims could not be verified, new claim submissions are paused briefly while our team reviews.'
          : recorded.profile.restrictionStatus === 'extra_verification'
          ? 'Future ownership claims may ask for one or two extra private details to keep found belongings protected.'
          : '',
      });
    }
  );

  // ============================================================================
  // 6. FRAUD DETECTION, RATE-LIMITING & ADMIN SECURITY MONITORING API
  // ============================================================================

  // 6a. User-Safe Claim Eligibility Check (never reveals internal risk score)
  app.get(
    '/api/security/claim-eligibility',
    verifyFirebaseToken,
    rateLimitByUser('sec_elig', 60, 60_000),
    (req: AuthedRequest, res: Response) => {
      const authUser = req.authUser!;
      const result = fraudEngine.checkClaimEligibility(
        {
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
        },
        Date.now(),
        false
      );
      res.json({
        allowed: result.allowed,
        requiresAdditionalVerification: result.requiresAdditionalVerification,
        additionalQuestions: result.additionalQuestions,
        cooldownUntil: result.cooldownUntil,
        retryAfterSec: result.retryAfterSec,
        userMessage: result.userMessage,
        canRequestReview: result.canRequestReview,
        reviewRequestStatus: result.reviewRequestStatus,
      });
    }
  );

  // 6b. Sync Claim Lifecycle Outcome (pending/under_verification/approved/returned/rejected/disputed)
  app.post(
    '/api/security/claim-outcome',
    verifyFirebaseToken,
    rateLimitByUser('sec_outcome', 45, 60_000),
    (req: AuthedRequest, res: Response) => {
      try {
        const {
          claimId,
          claimantId,
          claimantName,
          reportId,
          reportTitle,
          reportCategory,
          status,
        } = req.body as {
          claimId?: string;
          claimantId?: string;
          claimantName?: string;
          reportId?: string;
          reportTitle?: string;
          reportCategory?: string;
          status?: string;
        };

        const allowedStatuses = new Set([
          'pending',
          'under_verification',
          'approved',
          'returned',
          'rejected',
          'disputed',
        ]);

        if (!claimId || !claimantId || !reportId || !status || !allowedStatuses.has(status)) {
          res.status(400).json({ error: 'Valid claimId, claimantId, reportId, and status are required.' });
          return;
        }

        const caller = req.authUser!;
        const isAdmin = isVerifiedBootstrapAdmin(caller);

        // Anti-tampering check: claimants cannot self-mark their own claims as approved/returned
        // to farm trust credit in the fraud detection engine.
        if (
          (status === 'approved' || status === 'returned') &&
          caller.uid === claimantId &&
          !isAdmin
        ) {
          res.status(403).json({
            error: 'Only the item finder or an administrator may record an approved or returned outcome.',
          });
          return;
        }

        const updated = fraudEngine.recordClaimOutcome({
          claimId: String(claimId).slice(0, 128),
          claimantId: String(claimantId).slice(0, 128),
          claimantName: claimantName ? String(claimantName).slice(0, 80) : undefined,
          reportId: String(reportId).slice(0, 128),
          reportTitle: reportTitle ? String(reportTitle).slice(0, 120) : undefined,
          reportCategory: reportCategory ? String(reportCategory).slice(0, 60) : undefined,
          status: status as
            | 'pending'
            | 'under_verification'
            | 'approved'
            | 'returned'
            | 'rejected'
            | 'disputed',
          actorId: caller.uid,
          actorEmail: caller.email,
        });

        if (
          (status === 'rejected' || status === 'disputed') &&
          (updated.profile.riskLevel === 'MEDIUM' || updated.profile.riskLevel === 'HIGH')
        ) {
          void runAiBehavioralPatternSummary(claimantId);
        }

        res.json({
          ok: true,
          highRiskEscalated:
            updated.profile.riskLevel === 'HIGH' && updated.emittedAlerts.length > 0,
        });
      } catch (err) {
        console.error('Claim outcome sync error:', err);
        res.status(500).json({ error: 'Failed to record claim outcome.' });
      }
    }
  );

  // 6c. Fairness Appeal: Genuine User Requests Administrator Review
  app.post(
    '/api/security/review-request',
    verifyFirebaseToken,
    rateLimitByUser('sec_appeal', 5, 60_000),
    (req: AuthedRequest, res: Response) => {
      try {
        const { reason, displayName } = req.body as {
          reason?: string;
          displayName?: string;
        };
        const authUser = req.authUser!;
        const result = fraudEngine.submitUserReviewRequest({
          user: {
            uid: authUser.uid,
            email: authUser.email,
            displayName: (displayName || authUser.displayName || 'Campus Member').slice(0, 80),
          },
          reason: String(reason || ''),
        });
        res.json({
          ok: true,
          requestId: result.request.id,
          status: result.request.status,
          submittedAt: result.request.submittedAt,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to submit review request.',
        });
      }
    }
  );

  // 6d. Admin-Only Security Dashboard Overview
  app.get(
    '/api/security/admin/overview',
    verifyFirebaseToken,
    requireVerifiedAdmin,
    (_req: AuthedRequest, res: Response) => {
      res.json(fraudEngine.getAdminDashboardSnapshot());
    }
  );

  // 6e. Admin-Only Rate-Limit & Fraud Threshold Policy Editor
  app.patch(
    '/api/security/admin/config',
    verifyFirebaseToken,
    requireVerifiedAdmin,
    (req: AuthedRequest, res: Response) => {
      try {
        const updated = fraudEngine.updatePolicy(req.body || {}, {
          uid: req.authUser!.uid,
          email: req.authUser!.email,
          displayName: req.authUser!.displayName,
        });
        res.json({ ok: true, policy: updated });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to update security policy.',
        });
      }
    }
  );

  // 6f. Admin-Only Account Review Action (Clear & Restore / Extra Verification / Temp Restrict)
  app.post(
    '/api/security/admin/review-account',
    verifyFirebaseToken,
    requireVerifiedAdmin,
    (req: AuthedRequest, res: Response) => {
      try {
        const { targetUserId, action, durationHours, notes } = req.body as {
          targetUserId?: string;
          action?: 'clear_restore' | 'require_extra_verification' | 'temporary_restrict';
          durationHours?: number;
          notes?: string;
        };

        if (
          !targetUserId ||
          !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUserId) ||
          !action ||
          !['clear_restore', 'require_extra_verification', 'temporary_restrict'].includes(action)
        ) {
          res.status(400).json({ error: 'Valid targetUserId and review action are required.' });
          return;
        }

        const result = fraudEngine.applyAdminAction({
          targetUserId,
          action,
          durationHours,
          notes: String(notes || ''),
          admin: {
            uid: req.authUser!.uid,
            email: req.authUser!.email,
          },
        });

        res.json({
          ok: true,
          profile: result.profile,
          auditEntry: result.auditEntry,
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to apply administrative review action.',
        });
      }
    }
  );

  // 6g. Admin-Only Alert Resolution
  app.post(
    '/api/security/admin/resolve-alert',
    verifyFirebaseToken,
    requireVerifiedAdmin,
    (req: AuthedRequest, res: Response) => {
      const { alertId } = req.body as { alertId?: string };
      if (!alertId || typeof alertId !== 'string') {
        res.status(400).json({ error: 'Valid alertId is required.' });
        return;
      }
      const resolved = fraudEngine.resolveAlert(alertId, {
        uid: req.authUser!.uid,
        email: req.authUser!.email,
      });
      if (!resolved) {
        res.status(404).json({ error: 'Security alert not found.' });
        return;
      }
      res.json({ ok: true, alert: resolved });
    }
  );

  // Mount Vite dev middleware or serve static production build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Retrace server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
