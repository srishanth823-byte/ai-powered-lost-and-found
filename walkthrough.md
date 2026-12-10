# Security Summary

## Reviewed Files

- `server.ts` — Express API server, Firebase ID token verification, private verification vault, image upload pipeline, Gemini AI intake/matching/verification endpoints, and security headers.
- `firestore.rules` — Firestore security rules governing `users`, `admins`, `reports`, `reports/*/private/verification`, `reportImages`, `matches`, `claims`, `claims/*/messages`, `notifications`, and `system`.
- `firebase-blueprint.json` — Database entity and collection schema definitions.
- `security_spec.md` & `firestore.rules.test.ts` — Security invariants and adversarial test cases.
- `src/lib/api.ts`, `src/lib/firestoreService.ts`, `src/context/AuthContext.tsx`, `src/components/ItemImage.tsx`, and all application pages under `src/pages/`.

## Issues Resolved

| Severity | Issue | What Was Changed |
| --- | --- | --- |
| Critical | **Cross-User Verification Vault Overwrite** (`POST /api/ai/register-vault`) | Added ownership enforcement in `server.ts` so an existing vault entry for a `reportId` can only be updated by its original `reporterId` or a verified bootstrap administrator. Replaced direct file writes with atomic temp-file + rename persistence. |
| Critical | **Claim Self-Approval Bypass** (`firestore.rules` & `src/lib/firestoreService.ts`) | Restricted claim creation in `firestore.rules` to `['pending', 'under_verification']` only, blocked self-claims on non-sample found items (`claimantId != finderId`), and ensured only the Finder or an Admin can approve a claim (`status = 'approved'`). |
| Critical | **Unauthorized Stranger Report Return Mutation** (`firestore.rules`) | Removed the overly permissive rule that allowed any verified signed-in user to transition an `approved` report to `returned`. Only the report owner or an Admin can now mark a report as `returned`. |
| High | **Image Upload MIME Spoofing & Ephemeral Storage Risk** (`server.ts`, `firestore.rules`, `src/lib/api.ts`, `src/lib/firestoreService.ts`, `src/components/ItemImage.tsx`) | Added server-side binary magic-byte header validation for JPEG, PNG, and WebP uploads, `X-Content-Type-Options: nosniff`, and persistent Firestore storage in `/reportImages/{imageId}` with automatic client fallback recovery if local disk files are cleared on container restart. |
| High | **Suspended Accounts Still Able to Write** (`firestore.rules` & `src/lib/firestoreService.ts`) | Added `isNotSuspended()` checks across user mutation rules in `firestore.rules` and added client-side account suspension notice and write guards. |
| High | **Missing Abuse Protection & Certificate Rotation Handling** (`server.ts`) | Added per-user in-memory rate limiting on upload and AI endpoints, disabled `X-Powered-By`, added `Referrer-Policy: strict-origin-when-cross-origin`, and added automatic Google public-key refresh when encountering a rotated signing `kid`. |
| Medium | **Finder/Owner Role Confusion & Pre-Approval Handoff Exposure** (`src/lib/firestoreService.ts`, `src/pages/ClaimVerificationPage.tsx`, `src/pages/MatchesPage.tsx`) | Blocked same-user non-sample self-matching, prevented duplicate active claims for the same found item, restored rejected found items back to `open`, separated Finder Reviews from Owner Claims, added Finder `Request Additional Verification`, and locked handoff pickup location/time strictly behind `approved` status. |
| Medium | **No Retry / Fallback on External AI Service Errors** (`server.ts`) | Added exponential backoff retries, secondary model fallback, and a transparent deterministic multi-signal scoring engine (`engine: 'deterministic-fallback'`) so matching and verification degrade gracefully without returning fake or random scores. |

## Safeguards Verified

| Area | Verification Outcome |
| --- | --- |
| **API Authentication** | Every `/api/uploads` and `/api/ai/*` endpoint verifies a live RS256 Firebase ID token (`aud`, `iss`, `exp`, `sub`, verified email) and rejects unauthenticated requests with `401`. |
| **Private Verification Vault Isolation** | Hidden identifying marks stored in `/reports/{id}/private/verification` and the server vault are never readable by claimants or unauthenticated visitors; blind verification compares answers server-side without revealing secrets. |
| **Firestore Data Isolation** | Unauthenticated requests to `/users`, `/claims`, `/matches`, `/notifications`, `/admins`, and `/reports/*/private/verification` are denied with `403 PERMISSION_DENIED`. |
| **Upload Path Safety** | `GET /api/uploads/:filename` enforces a strict filename allowlist regex (`^img-[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$`), rejecting path traversal attempts cleanly. |
| **Dependency Audit** | `bun audit` confirmed 0 known vulnerabilities across all installed packages. |

---

## PoC Verification

### 1. Cross-User Verification Vault Overwrite (Resolved)

- **Attack Vector**: An authenticated attacker calls `POST /api/ai/register-vault` supplying a victim's `reportId` and attacker-chosen `hiddenIdentifyingMarks` (e.g., `"easy answer"`), then submits a claim answering `"easy answer"` to pass AI verification.
- **Before Fix**: `vault[reportId]` was unconditionally overwritten with the caller's payload because `server.ts` did not check whether `existing.reporterId === uid`.
- **Fix Verification**: `server.ts` now looks up `vault[reportId]` first; if it exists and `existing.reporterId && existing.reporterId !== user.uid && !isBootstrapAdmin`, the server responds with `403 Forbidden` and leaves the original vault entry untouched.

### 2. Claim Self-Approval Bypass (Resolved)

- **Attack Vector**: A malicious claimant bypasses the UI and writes directly to Firestore `claims/{claimId}` with `status: "approved"` and `aiVerificationScore: 100` to immediately unlock the private handoff workflow without Finder review.
- **Before Fix**: `firestore.rules` allowed `request.resource.data.status in ['pending', 'under_verification', 'approved']` on claim `create`.
- **Fix Verification**: `firestore.rules` now restricts claim creation strictly to `['pending', 'under_verification']` and forbids non-sample self-claims (`claimantId != finderId`). Only the Finder or an Admin can update a claim to `'approved'`.

### 3. Unauthorized Stranger Marking Any Approved Report as Returned (Resolved)

- **Attack Vector**: Any signed-in user unrelated to a claim sends an `update` request to `/reports/{reportId}` setting `status: "returned"` whenever a report is in `approved` state.
- **Before Fix**: `firestore.rules` Action 4 permitted any verified user (`isVerifiedUser()`) to update `approved -> returned` on any report.
- **Fix Verification**: Action 4 was removed from `firestore.rules`. Only the report owner or an Admin can transition a report to `returned`, and terminal `returned` reports remain immutable.

### 4. Spoofed Image Upload & Missing Magic-Byte Check (Resolved)

- **Attack Vector**: A client uploads arbitrary HTML or script bytes prefixed with `data:image/jpeg;base64,...` to `POST /api/uploads`.
- **Before Fix**: `server.ts` only checked the base64 data-URL prefix regex without inspecting decoded binary headers.
- **Fix Verification**: `server.ts` now inspects the decoded buffer's magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF....WEBP`) and rejects mismatched or invalid files with `400 Bad Request`, while also serving valid images with `X-Content-Type-Options: nosniff`.
