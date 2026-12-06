# HireFlow AI — REST API Contracts

Base URL: `/api/v1`  
All success responses: `{ "success": true, "data": ..., "meta"?: { "page": 1, "limit": 20, "total": 100, "totalPages": 5 } }`  
All error responses: `{ "success": false, "message": "...", "code": "ERROR_CODE", "details"?: [...] }`

State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require valid JWT `HttpOnly` cookie + `X-CSRF-Token` header matching the `csrf_token` cookie (except `/auth/login`, `/auth/register`, and `/health`).

---

## 1. Health & System
- `GET /api/v1/health` — Returns `{ status: "ok", db: "connected"|"disconnected", embeddingModel: "ready"|"loading"|"error", vectorSearchMode: "atlas"|"local_cosine_fallback", groqConfigured: boolean }`.

## 2. Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Creates Organization + Admin user; sets `access_token` (`HttpOnly`) and `csrf_token` cookies.
- `POST /api/v1/auth/login` — Authenticates user, verifies `ACTIVE` status, sets cookies.
- `POST /api/v1/auth/logout` — Clears cookies.
- `GET /api/v1/auth/me` — Returns current authenticated user + organization summary (also issues/refreshes `csrf_token` cookie).

## 3. Users (`/api/v1/users`) — `ADMIN` only
- `GET /api/v1/users` — List users in caller's organization (paginated).
- `POST /api/v1/users` — Create user in caller's organization (`fullName`, `email`, `password`, `role`).
- `PATCH /api/v1/users/:id` — Update `role` or `status` (`ACTIVE`/`DISABLED`), guarding against self-lockout.

## 4. Jobs (`/api/v1/jobs`)
- `GET /api/v1/jobs` — Search, filter (`status`, `department`, `employmentType`, `hiringManagerId`), sort, paginate. (`HIRING_MANAGER` sees org jobs or assigned filter).
- `POST /api/v1/jobs` — Create job (`ADMIN`, `RECRUITER`).
- `GET /api/v1/jobs/:id` — Job details + candidate stage counts.
- `PATCH /api/v1/jobs/:id` — Update job (`ADMIN`, `RECRUITER`).
- `POST /api/v1/jobs/:id/archive` — Soft-archive job (`ADMIN`, `RECRUITER`).

## 5. Candidates (`/api/v1/candidates`)
- `GET /api/v1/candidates` — Search (`q`), filter (`jobId`, `stage`, `skills`, `minExp`, `maxExp`, `maxNoticeDays`, `archived`), sort, paginate.
- `POST /api/v1/candidates` — Create candidate (`ADMIN`, `RECRUITER`); rejects duplicate active email (`409 DUPLICATE_RECORD`).
- `GET /api/v1/candidates/:id` — Full candidate profile + stage history + notes.
- `PATCH /api/v1/candidates/:id` — Update candidate fields (`ADMIN`, `RECRUITER`; `HIRING_MANAGER` can only append notes on assigned jobs).
- `POST /api/v1/candidates/:id/archive` — Archive candidate (`ADMIN`, `RECRUITER`).
- `POST /api/v1/candidates/:id/notes` — Add recruiter/HM note (`ADMIN`, `RECRUITER`, `HIRING_MANAGER` on assigned job).
- `POST /api/v1/candidates/:id/resume` — Upload PDF/DOCX resume (`ADMIN`, `RECRUITER`).
- `GET /api/v1/candidates/:id/resume` — Authorized stream/download of candidate resume.

## 6. Recruitment Pipeline (`/api/v1/pipeline`)
- `GET /api/v1/pipeline` — Returns columns for all 9 stages with counts and candidate cards (filterable by `jobId`, `hiringManagerId`, `q`).
- `PATCH /api/v1/pipeline/candidates/:id/stage` — Body `{ toStage, reason? }`. Validates allowed transition matrix, permissions, updates `stageHistory`, emits `AuditLog` + `Notification`.

## 7. CSV Imports (`/api/v1/csv-imports`) — `ADMIN`, `RECRUITER`
- `GET /api/v1/csv-imports` — List past import jobs & summaries.
- `GET /api/v1/csv-imports/sample` — Download clean sample CSV template.
- `GET /api/v1/csv-imports/sample-messy` — Download deliberately messy demo CSV.
- `POST /api/v1/csv-imports/upload` — Upload CSV via Multer; parses headers & returns `importJobId`, headers, suggested mapping, total rows.
- `POST /api/v1/csv-imports/:id/preview` — Accepts `{ columnMapping, assignedJobId? }`; normalizes, validates, detects duplicates, returns preview rows + counts.
- `POST /api/v1/csv-imports/:id/confirm` — Accepts `{ excludeRowNumbers?, rowOverrides? }`; performs batched insert of valid non-excluded rows, records `AuditLog`, returns final report.
- `GET /api/v1/csv-imports/:id/report` — Downloads formula-injection-safe CSV error/import report.

## 8. Documents & RAG (`/api/v1/documents`)
- `GET /api/v1/documents` — List indexed documents in organization.
- `POST /api/v1/documents` — Upload `.pdf`/`.docx`/`.txt` (`ADMIN`, `RECRUITER`); extracts text, chunks, embeds locally, indexes chunks.
- `GET /api/v1/documents/:id` — Document details + chunk metadata preview.
- `GET /api/v1/documents/:id/download` — Authorized private file download.
- `POST /api/v1/documents/:id/reindex` — Re-extract, re-chunk, re-embed (`ADMIN`, `RECRUITER`).
- `DELETE /api/v1/documents/:id` — Delete document, chunks, and stored file (`ADMIN`, `RECRUITER`).
- `POST /api/v1/documents/search` — Semantic search query (`{ query, topK?, documentId? }`), returns chunks + scores + `retrievalMode`.

## 9. AI Assistant (`/api/v1/ai`)
- `GET /api/v1/ai/conversations` — List caller's conversations.
- `POST /api/v1/ai/conversations` — Start new conversation.
- `GET /api/v1/ai/conversations/:id` — Fetch conversation history.
- `DELETE /api/v1/ai/conversations/:id` — Clear/delete caller's conversation.
- `POST /api/v1/ai/chat` — Body `{ conversationId?, message }`. Runs controlled Groq tool-calling loop, validates sources, creates any `PendingAction` proposals, returns structured response + conversation message.

## 10. Action Approvals (`/api/v1/approvals`)
- `GET /api/v1/approvals` — List pending/historical actions (`status` filter).
- `POST /api/v1/approvals/:id/approve` — Executes action after re-authenticating role/org/expiry/stale-state/idempotency (`ADMIN`, `RECRUITER`, `HIRING_MANAGER` for assigned job stage changes).
- `POST /api/v1/approvals/:id/reject` — Body `{ reason? }`. Marks `REJECTED`, writes `AuditLog`, never modifies target record.

## 11. Audit Logs, Notifications & Dashboard
- `GET /api/v1/audit-logs` — Paginated audit history filtered by `action`, `entityType`, `actorId`, date range (`ADMIN`, `RECRUITER`).
- `GET /api/v1/notifications` — Caller's notifications + unread count.
- `PATCH /api/v1/notifications/:id/read` — Mark notification read.
- `POST /api/v1/notifications/read-all` — Mark all read.
- `GET /api/v1/dashboard/overview` — Live aggregated KPIs, stage distribution, funnel, time-series applications, job-wise counts, recent candidates, open jobs, recent activity, pending approvals, recent imports.
