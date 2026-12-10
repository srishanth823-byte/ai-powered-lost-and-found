# Security Specification — Retrace Lost & Found

## 1. Data Invariants

1. **PII Isolation (`/users/{userId}`)**: User emails and account metadata are readable and writable ONLY by the owning UID (`request.auth.uid == userId`) or a verified admin. Standard users cannot escalate to `suspended` or write into `/admins`.
2. **Hidden Verification Secrecy (`/reports/{reportId}/private/{docId}`)**: Secret identifying marks (stickers, scratches, lockscreens) are stored strictly in a subcollection guarded by Master Gate `get(/databases/$(database)/documents/reports/$(reportId)).data.reporterId == request.auth.uid || isAdmin()`. Claimants and other users NEVER have read access.
3. **Catalog Moderation Integrity (`/reports/{reportId}`)**: Public list/get queries strictly evaluate `resource.data.status in ['open', 'matched', 'under_verification', 'approved', 'returned']` so `flagged` and `removed` items are hidden from non-admins.
4. **Match & Claim Participant Scoping (`/matches/{matchId}`, `/claims/{claimId}`)**: Only participants (`request.auth.uid in resource.data.participantIds`) or verified admins may read or update match and claim records.
5. **Relational Integrity**: Matches must reference existing `lostReportId` and `foundReportId` documents; claims must reference an existing `reportId`; claim relay messages must verify the parent claim exists and includes `request.auth.uid` in `participantIds`.
6. **Terminal State Locking**: Once a report or claim reaches `status == 'returned'`, non-admin users cannot mutate it.
7. **Temporal & Schema Integrity**: Every `create` enforces `createdAt == request.time` and exact key sets (`hasAll` + `hasOnly`). Every `update` enforces `updatedAt == request.time`, immutable ownership fields, `isValid[Entity](incoming())`, and `affectedKeys().hasOnly(...)`.
8. **Verified User Gate**: All authenticated write operations require `request.auth.token.email_verified == true`.
9. **Anti-Self-Approval Claim Gate (`/claims/{claimId}`)**: Claimants can only create claims in `pending` or `under_verification` state and cannot claim their own non-sample found items. Only the Finder or an Admin can transition a claim to `approved`.
10. **Persistent Image Ownership & Size Caps (`/reportImages/{imageId}`)**: Compressed item photos are strictly capped at 400KB / 480,000 chars, immutable after creation, and private images are strictly scoped to uploader and admins.
11. **Suspended User Enforcement**: Accounts marked `status == 'suspended'` in `/users/{uid}` are rejected at the Firestore rule layer on all mutations.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target | Attack Vector | Expected Result |
|---|--------|---------------|-----------------|
| 1 | `/users/victim_uid` (GET) | PII Blanket Read by non-owner authenticated user | `PERMISSION_DENIED` |
| 2 | `/users/attacker_uid` (CREATE) | Shadow Field Injection (`isAdmin: true`, `role: "admin"`) | `PERMISSION_DENIED` |
| 3 | `/admins/attacker_uid` (CREATE) | Self-Assigned Admin Escalation | `PERMISSION_DENIED` |
| 4 | `/reports/rep_1/private/verification` (GET) | Claimant reading Finder's hidden identifying marks | `PERMISSION_DENIED` |
| 5 | `/reports/rep_1` (CREATE) | Identity Spoofing (`reporterId: "other_user"`) | `PERMISSION_DENIED` |
| 6 | `/reports/../../evil!id` (CREATE) | Path Variable Poisoning (invalid characters / >128 chars) | `PERMISSION_DENIED` |
| 7 | `/reports/rep_1` (UPDATE) | Unverified Email Write (`email_verified: false`) | `PERMISSION_DENIED` |
| 8 | `/reports/rep_returned` (UPDATE) | Terminal State Unlocking (`status: "open"` on returned item) | `PERMISSION_DENIED` |
| 9 | `/matches/match_orphan` (CREATE) | Orphaned Reference (non-existent `lostReportId` or `foundReportId`) | `PERMISSION_DENIED` |
| 10 | `/claims/claim_1` (CREATE) | Forged Claim Self-Approval (`status: "approved"`, `aiVerificationScore: 100`) | `PERMISSION_DENIED` |
| 11 | `/claims/claim_1/messages/msg_1` (CREATE) | Master Gate Bypass (non-participant sending message in another user's claim) | `PERMISSION_DENIED` |
| 12 | `/notifications/notif_1` (LIST/GET) | Cross-User Notification Scraping (`recipientId != request.auth.uid`) | `PERMISSION_DENIED` |
| 13 | `/reports/rep_approved` (UPDATE) | Stranger flipping an approved report to `returned` | `PERMISSION_DENIED` |
| 14 | `/reportImages/priv_img_1` (GET) | Non-owner reading a `visibility: "private"` uploaded image | `PERMISSION_DENIED` |
