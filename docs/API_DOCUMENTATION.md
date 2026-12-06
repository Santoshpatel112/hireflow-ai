# HireFlow AI — REST API Contracts

Base URL: `/api/v1`  
All success responses: `{ "success": true, "data": ..., "meta"?: { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }`  
All error responses: `{ "success": false, "message": "...", "code": "ERROR_CODE", "details"?: [...] }`

State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require a valid JWT `HttpOnly` cookie + `X-CSRF-Token` header matching the `csrf_token` cookie (except `/auth/login` and `/auth/register`).

---

## 1. Health & System
- `GET /api/v1/health` — Returns `{ status: "ok", db: "connected"|"disconnected", embeddingModel: "ready"|"loading"|"error", vectorSearchMode: "atlas"|"local_cosine_fallback", groqConfigured: boolean }`.

## 2. Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Creates a new applicant `USER` and organization; sets `access_token` (`HttpOnly`) and `csrf_token` cookies.
- `POST /api/v1/auth/login` — Authenticates user, verifies `ACTIVE` status, sets cookies.
- `POST /api/v1/auth/logout` — Clears cookies.
- `GET /api/v1/auth/me` — Returns current authenticated user + organization summary (also issues/refreshes `csrf_token` cookie).

## 3. Users (`/api/v1/users`) — `ADMIN` only
- `GET /api/v1/users/hiring-managers` — List active organization `ADMIN` accounts available for job ownership.
- `GET /api/v1/users` — List users in caller's organization (paginated).
- `POST /api/v1/users` — Create user in caller's organization (`fullName`, `email`, `password`, `role`).
- `PATCH /api/v1/users/:id` — Update `role` or `status` (`ACTIVE`/`DISABLED`), guarding against self-lockout.

## 4. Jobs (`/api/v1/jobs`)
- `GET /api/v1/jobs` — Authenticated search/filter/list. Applicants (`USER`) see only open, non-expired jobs; `ADMIN` can see organization jobs and filter by status or hiring manager.
- `POST /api/v1/jobs` — Create job (`ADMIN`).
- `GET /api/v1/jobs/:id` — Job details + candidate stage counts.
- `PATCH /api/v1/jobs/:id` — Update job (`ADMIN`).
- `POST /api/v1/jobs/:id/archive` — Soft-archive job (`ADMIN`).

## 5. Candidates (`/api/v1/candidates`) — `ADMIN` only
- `GET /api/v1/candidates` — Search (`q`), filter (`jobId`, `stage`, `skills`, `minExp`, `maxExp`, `maxNoticeDays`, `archived`), sort, paginate.
- `POST /api/v1/candidates` — Create candidate; rejects duplicate active email (`409 DUPLICATE_RECORD`).
- `GET /api/v1/candidates/:id` — Full candidate profile + stage history + notes.
- `PATCH /api/v1/candidates/:id` — Update candidate fields.
- `POST /api/v1/candidates/:id/archive` — Archive candidate.
- `POST /api/v1/candidates/:id/notes` — Add internal note.
- `POST /api/v1/candidates/:id/resume` — Upload PDF/DOCX resume.
- `GET /api/v1/candidates/:id/resume` — Authorized stream/download of candidate resume.

## 6. Applications (`/api/v1/applications`)
- `POST /api/v1/applications` — Submit an application as `USER` using multipart form data with a required `resume` file (PDF, DOC, or DOCX; maximum 5 MB) and validated applicant/job details. Identity and organization are derived from the session.
- `GET /api/v1/applications/mine` — List the authenticated applicant's own applications (`USER`).
- `GET /api/v1/applications/summary` — Applicant-only application analytics (`USER`).
- `GET /api/v1/applications` — Organization-scoped application list (`ADMIN`).
- `GET /api/v1/applications/:id` and `GET /api/v1/applications/:id/resume` — Applicant's own record or an organization record for `ADMIN`.
- `PATCH /api/v1/applications/:id/status` and `PATCH /api/v1/applications/:id/review` — Update status, internal review notes, or interview schedule (`ADMIN`).

## 7. Applicant Profile & Saved Jobs (`/api/v1/applicant`) — `USER` only
- `GET /api/v1/applicant/profile` — Get the caller's profile summary.
- `PATCH /api/v1/applicant/profile` — Update allowed profile fields.
- `POST /api/v1/applicant/resume` and `GET /api/v1/applicant/resume` — Upload or download the caller's resume.
- `GET /api/v1/applicant/saved-jobs` — List saved public jobs.
- `POST /api/v1/applicant/saved-jobs` — Save a job.
- `DELETE /api/v1/applicant/saved-jobs/:jobId` — Remove a saved job.

## 8. Recruitment Pipeline (`/api/v1/pipeline`) — `ADMIN` only
- `GET /api/v1/pipeline` — Returns columns for all 9 stages with counts and candidate cards (filterable by `jobId`, `hiringManagerId`, `q`).
- `PATCH /api/v1/pipeline/candidates/:id/stage` — Body `{ toStage, reason? }`. Validates allowed transition matrix, permissions, updates `stageHistory`, emits `AuditLog` + `Notification`.

## 9. CSV Imports (`/api/v1/csv-imports`) — `ADMIN` only
- `GET /api/v1/csv-imports` — List past import jobs & summaries.
- `GET /api/v1/csv-imports/sample` — Download clean sample CSV template.
- `GET /api/v1/csv-imports/sample-messy` — Download deliberately messy demo CSV.
- `POST /api/v1/csv-imports/upload` — Upload CSV via Multer; parses headers & returns `importJobId`, headers, suggested mapping, total rows.
- `POST /api/v1/csv-imports/:id/preview` — Accepts `{ columnMapping, assignedJobId? }`; normalizes, validates, detects duplicates, returns preview rows + counts.
- `POST /api/v1/csv-imports/:id/confirm` — Accepts `{ excludeRowNumbers?, rowOverrides? }`; performs batched insert of valid non-excluded rows, records `AuditLog`, returns final report.
- `GET /api/v1/csv-imports/:id/report` — Downloads formula-injection-safe CSV error/import report.

## 10. Documents & RAG (`/api/v1/documents`) — `ADMIN` only
- `GET /api/v1/documents` — List indexed documents in organization.
- `POST /api/v1/documents` — Upload `.pdf`/`.docx`/`.txt`; extracts text, chunks, embeds locally, indexes chunks.
- `GET /api/v1/documents/:id` — Document details + chunk metadata preview.
- `GET /api/v1/documents/:id/download` — Authorized private file download.
- `POST /api/v1/documents/:id/reindex` — Re-extract, re-chunk, and re-embed.
- `DELETE /api/v1/documents/:id` — Delete document, chunks, and stored file.
- `POST /api/v1/documents/search` — Semantic search query (`{ query, topK?, documentId? }`), returns chunks + scores + `retrievalMode`.

## 11. AI Assistant (`/api/v1/ai`)
- `GET /api/v1/ai/conversations` — List caller's conversations.
- `POST /api/v1/ai/conversations` — Start new conversation.
- `GET /api/v1/ai/conversations/:id` — Fetch conversation history.
- `DELETE /api/v1/ai/conversations/:id` — Clear/delete caller's conversation.
- `POST /api/v1/ai/chat` — Body `{ conversationId?, message, clientRequestId }`; `clientRequestId` must be a UUID and is reused for safe retries. Runs the controlled Groq tool loop, verifies evidence/citations, persists the turn, and returns a structured response + conversation message.

`ADMIN` tools can search organization candidates/jobs/pipeline and documents or create proposal-only actions. `USER` tools can search public open jobs and retrieve only their own applications. `get_job_details` is available to both roles with role-specific field and visibility restrictions.

## 12. Action Approvals (`/api/v1/approvals`) — `ADMIN` only
- `GET /api/v1/approvals` — List pending/historical actions (`status` filter).
- `POST /api/v1/approvals/:id/approve` — Executes action after re-authenticating role/org/expiry/stale-state/idempotency.
- `POST /api/v1/approvals/:id/reject` — Body `{ reason? }`. Marks `REJECTED`, writes `AuditLog`, never modifies target record.

## 13. Audit Logs, Notifications & Dashboard
- `GET /api/v1/audit-logs` — Paginated organization audit history (`ADMIN`).
- `GET /api/v1/notifications` — Caller's notifications + unread count.
- `PATCH /api/v1/notifications/:id/read` — Mark notification read.
- `POST /api/v1/notifications/read-all` — Mark all read.
- `GET /api/v1/dashboard/overview` — Aggregated KPIs, stage distribution, funnel, application trend, job-wise counts, recent candidates, open jobs, recent activity, pending approvals, and recent imports.
- `GET /api/v1/dashboard/search` — Search organization jobs/candidates for the shared navigation search.
