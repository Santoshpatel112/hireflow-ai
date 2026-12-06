# HireFlow AI — Security & Human-in-the-Loop Approval Model

## 1. Authentication, Cookies & CSRF
- **Password Hashing**: `bcrypt` with 12 salt rounds; `passwordHash` has `select: false` in Mongoose and is stripped from all DTOs.
- **JWT Session Cookie**: Signed HS256 JWT containing `{ sub: userId, orgId: organizationId, role, tokenVersion }` stored in `access_token` (`httpOnly: true`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `maxAge: 8h`).
- **CSRF Protection**: Double-submit cookie pattern. Server issues readable `csrf_token` cookie (`sameSite: 'lax'`, `secure` in prod) on login/register/`/auth/me`. Frontend Axios/fetch client sends `X-CSRF-Token` header on all `POST`, `PUT`, `PATCH`, `DELETE` requests; backend `csrfMiddleware` validates constant-time equality between cookie and header.
- **Tenant & Account Validation**: `authenticate` middleware fetches the user's current `status` and `role` from MongoDB (or short-lived validated check) so disabled users or role changes take effect immediately rather than waiting up to 8 hours for JWT expiry.

## 2. Input, Header & Storage Hardening
- **Helmet**: Strict security headers (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
- **CORS**: Explicit allowlist from `CORS_ORIGIN` (`credentials: true`).
- **Rate Limiting**: Global API limiter + stricter rate limits on `/auth/login`, `/auth/register`, and `/ai/chat`.
- **Injection Prevention**: Strict Zod schemas on all inputs (`.strict()` strips/rejects unexpected `$`-keys), `mongoSanitize` stripping `$` and `.` keys from `body`/`query`/`params`.
- **CSV Formula Injection Protection**: Any cell exported in CSV reports starting with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with a single quote `'`.
- **Private File Storage**: Resumes and documents are never placed inside `public/` or served by `express.static`. Downloads go through authenticated, org-checked streaming endpoints with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

---

## 3. Human-in-the-Loop Action Approval Security Model

```
AI Tool Call (propose_*) ──▶ Validate Args & Allowlist ──▶ Create PendingAction (PENDING, +15m TTL)
                                                                       │
User clicks Approve / Reject in UI ◀───────────────────────────────────┘
        │
        ▼ (Authenticated POST /api/v1/approvals/:id/approve + CSRF)
1. Verify caller role (ADMIN | RECRUITER | HIRING_MANAGER for assigned job stage change)
2. Verify PendingAction belongs to caller's organizationId
3. Atomic claim: findOneAndUpdate({ _id, organizationId, status: 'PENDING', expiresAt: { $gt: now } }, { status: 'EXECUTING' })
   - If not found: check whether EXPIRED, already APPROVED (idempotency reject 409), or REJECTED
4. Re-read target Candidate (must belong to same organizationId & not archived)
5. Stale-state check:
   - Verify Candidate.__v === expectedCurrentState.targetVersion
   - Verify target fields still match expectedCurrentState (e.g. candidate.stage === expectedStage)
   - If mismatch -> mark PendingAction 'FAILED_CONFLICT' and return 409 Conflict
6. Validate proposedChanges against strict field allowlist & stage transition rules
7. Execute Candidate update atomically (with __v increment + stageHistory push)
8. Mark PendingAction 'APPROVED' with reviewedBy, reviewedAt, executionIdempotencyKey
9. Write immutable AuditLog (actorId = approver, approvalId = pendingAction._id) & Notification
```

### Invariants
- Conversational `"yes"` in chat NEVER triggers execution — only an explicit authenticated `POST /api/v1/approvals/:id/approve` request does.
- AI can NEVER propose or modify `User.role`, `User.status`, `User.passwordHash`, `organizationId`, `AuditLog`, or `PendingAction`.
