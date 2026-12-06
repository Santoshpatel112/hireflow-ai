# HireFlow AI — Software Requirements Specification (SRS)

**Version:** 1.0 (Phase 0 Baseline — Post-Design Review)  
**Product:** HireFlow AI — Agentic AI Recruitment Management System  
**Visual Design System:** Defitex-inspired Enterprise SaaS (`https://defitex.in/`)

---

## 1. Product Overview

| Attribute | Specification |
|---|---|
| **Product Name** | HireFlow AI |
| **Product Type** | Agentic AI-Powered Applicant Tracking System (ATS) |
| **Architecture** | Modular Monolithic Full-Stack Application (`client/` + `server/`) |
| **Primary Users** | Administrators, Recruiters, Hiring Managers, Viewers |
| **Frontend** | React 19, TypeScript (strict), Vite, Tailwind CSS, shadcn/ui, TanStack Query, React Router, React Hook Form, Zod, dnd-kit, Recharts, Lucide React |
| **Backend** | Node.js (v20+/26), Express.js, TypeScript (strict), Mongoose, Zod, JWT + HTTP-only cookies, bcrypt, Multer, Pino |
| **Database** | MongoDB Atlas + Mongoose + MongoDB Atlas Vector Search (with bounded cosine-similarity dev fallback) |
| **AI & RAG** | Groq API (`groq-sdk` chat completions + tool calling), `@huggingface/transformers` (Transformers.js local embeddings), `pdf-parse`, `mammoth`, `csv-parse` |
| **Testing** | Jest + Supertest (backend), Vitest + React Testing Library (frontend), Playwright (E2E) |
| **Deployment** | Vercel (Frontend), Render/Railway (Backend), MongoDB Atlas (Database), Docker + GitHub Actions CI |

---

## 2. Multi-Tenancy & Role-Based Access Control (RBAC)

Every domain record (`Job`, `Candidate`, `Document`, `DocumentChunk`, `PendingAction`, `AuditLog`, `CsvImportJob`, `ChatConversation`, `Notification`) is strictly scoped to an `organizationId` derived exclusively from the authenticated user's verified session/JWT—never from client request bodies or query parameters.

### 2.1 Roles & Permission Matrix

| Capability | `ADMIN` | `RECRUITER` | `HIRING_MANAGER` | `VIEWER` |
|---|---|---|---|---|
| Manage organization users & roles | Yes | No | No | No |
| Create / edit / archive jobs | Yes | Yes | No (assigned view only) | Read-only |
| Create / edit / archive candidates | Yes | Yes | Notes on assigned jobs only | Read-only |
| Move candidate pipeline stages | Yes | Yes | Yes (assigned jobs only) | No |
| Upload & import CSV files | Yes | Yes | No | No |
| Upload / re-index / delete documents | Yes | Yes | No | No |
| Query AI Assistant (read-only tools) | Yes | Yes | Yes (scoped to assigned jobs) | Yes (read-only, no proposals) |
| Trigger AI action proposals | Yes | Yes | Yes (stage proposals for assigned jobs) | No |
| Approve / reject AI PendingActions | Yes | Yes | Yes (stage proposals for assigned jobs) | No |
| View Audit Logs | Yes | Yes (read-only) | No | No |
| View Dashboard & Analytics | Yes | Yes | Yes (org/assigned) | Yes |

> **Security Rule:** Hiding UI buttons is never authorization. Every Express route enforces `authenticate` -> `requireRole(...)` -> organization ownership check -> resource-level scope check (for `HIRING_MANAGER` on assigned jobs).

---

## 3. Functional Requirements

### FR-01: Authentication, Session & User Management
- User registration (creates a new Organization + initial `ADMIN` user, or Admin invites/creates users within their Organization).
- Login with email normalization, `bcrypt` password verification (cost factor 12), and account `status` check (`ACTIVE` vs `DISABLED`).
- Stateless JWT access token stored in an `HttpOnly`, `SameSite=Lax` (or `Strict`), `Secure` (in production) cookie, plus CSRF double-submit / custom-header token protection (`X-CSRF-Token`) on all state-changing routes.
- Logout clears auth and CSRF cookies; `/api/auth/me` returns verified current user profile.
- Admin user management: list organization users, invite/create users, update roles, activate/deactivate accounts (cannot self-demote or disable the last `ADMIN`).

### FR-02: Job Management (CRUD + Analytics)
- Fields: `title`, `department`, `description`, `requiredSkills[]`, `experienceMin`, `experienceMax`, `employmentType` (`FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP`), `location`, `salaryRange` (`{ min, max, currency }`), `hiringManagerId`, `status` (`DRAFT | OPEN | ON_HOLD | CLOSED | ARCHIVED`), `createdBy`, `organizationId`, `createdAt`, `updatedAt`.
- Features: Create, edit, archive (soft-archive, never destructive delete of jobs with candidates), view job details, search, filter (status, department, employmentType, hiringManager), sort, paginate, view associated candidates and job-level stage breakdown.

### FR-03: Candidate Management (CRUD + Resume Handling)
- Fields: `fullName`, `email` (normalized lowercase/trimmed, unique per organization where non-archived or flagged on duplicate), `phone`, `skills[]` (normalized), `experienceYears`, `currentCompany`, `currentSalary`, `expectedSalary`, `noticePeriodDays` (numeric + label helper e.g. `0` = Immediate), `availabilityDate`, `resume` (`{ fileName, storageKey, mimeType, sizeBytes, uploadedAt }`), `assignedJobId`, `stage`, `stageHistory[]`, `source` (`MANUAL | CSV_IMPORT | REFERRAL | CAREER_PAGE | AGENCY`), `recruiterNotes[]`, `isArchived`, `organizationId`, `createdBy`, `createdAt`, `updatedAt`.
- Features: Add, edit, view profile, archive, search (name, email, skills, company), filter (job, skills, experience min/max, notice period max, stage), paginate, authorized resume upload & download.
- Duplicate handling: Detect duplicate email within organization; never auto-merge silently. Surface explicit duplicate conflict/warning in UI and CSV preview.

### FR-04: Recruitment Pipeline (Kanban + Stage Transitions)
- Ordered stages:
  `APPLIED` → `SCREENING` → `SHORTLISTED` → `INTERVIEW` → `TECHNICAL_ROUND` → `HR_ROUND` → `OFFERED` → `HIRED`
  plus terminal/side exit `REJECTED` (and controlled reopen `REJECTED` → `SCREENING` for `ADMIN`/`RECRUITER`).
- Drag-and-drop Kanban board (`dnd-kit`) with stage counts, filters (by job and recruiter/hiring manager), candidate detail slide-over panel, optimistic UI update with automatic rollback on server rejection.
- Server-side transition matrix validation (`ALLOWED_STAGE_TRANSITIONS`), recording `stageHistory` (`fromStage`, `toStage`, `changedBy`, `reason`, `approvalId?`, `changedAt`), and emitting `AuditLog` + `Notification`.

### FR-05: CSV Import & Data Cleaning
- Upload `.csv` (size-capped, MIME/magic-byte checked), parse headers (`csv-parse`), auto-suggest + manual column mapping to candidate fields.
- Data cleaning & normalization: whitespace trimming, lowercase email normalization, email regex validation, phone normalization/validation, skills splitting & deduplication, numeric parsing for `experienceYears` and `noticePeriodDays` (e.g., `"Immediate"` -> `0`, `"2 weeks"` -> `14`, `"1 month"` -> `30`).
- Validation & duplicates: identify missing mandatory fields (`fullName`, `email`), invalid fields, in-file duplicate emails, and existing DB duplicate emails.
- Preview table with row status (`VALID`, `INVALID`, `DUPLICATE`), inline row correction or exclusion of invalid/duplicate rows, optional target `assignedJobId`, batched DB insertion (`100` rows/batch), and persisted `CsvImportJob` report.
- CSV formula injection protection (`=`, `+`, `-`, `@`, `\t`, `\r` prefix neutralization) on exported error/import reports and downloadable sample CSVs.
- Includes both a clean sample CSV and a deliberately messy demo CSV (`scripts/sample-messy-candidates.csv`).

### FR-06: Document Management & RAG Pipeline
- Upload `.pdf`, `.docx`, `.txt` (max 10 MB, MIME + magic-byte validation, stored privately inside MongoDB GridFS via `StorageAdapter`).
- Text extraction: `pdf-parse` (preserving page boundaries where available), `mammoth` (DOCX), UTF-8 reader (TXT).
- Chunking: overlapping sliding-window chunks (~500 tokens / ~1,800 chars with 200-char overlap) preserving `pageNumber` and `chunkIndex`.
- Local embeddings: `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2`, 384 dimensions) executed locally in Node.js — zero dependency on Groq for embeddings.
- Storage: `Document` metadata + `DocumentChunk` records (`documentId`, `organizationId`, `chunkId`, `text`, `pageNumber`, `embedding`, `createdAt`).
- Retrieval: MongoDB Atlas `$vectorSearch` when `VECTOR_SEARCH_ENABLED=true`, or clearly flagged bounded local cosine-similarity search over org-scoped chunks in dev. Never silently fake retrieval if embeddings fail.
- Prompt injection mitigation: retrieved chunks wrapped in explicit untrusted-data delimiters (`<document_evidence ...>`) and system prompt instruction forbidding execution of instructions found inside documents.
- UI: Upload, list indexed documents, chunk/status inspection, re-index, delete (cascades chunks + storage object).

### FR-07: Groq AI Assistant & Controlled Tool Calling
- Backend-only Groq integration (`GROQ_API_KEY`, `GROQ_MODEL`, default verified tool-calling model e.g. `llama-3.3-70b-versatile` configurable via env).
- Agent loop bounded to max 5 iterations, per-request timeout, token ceiling, rate-limit (`429`) handling with user-friendly message.
- Read-only tools: `search_candidates`, `get_candidate_details`, `search_jobs`, `get_pipeline_summary`, `search_documents`.
- Proposal-only tools: `propose_candidate_update`, `propose_stage_change`.
- All tool arguments validated with Zod; all tool executions RBAC- and `organizationId`-checked and logged; field allowlists enforced; result sizes capped.
- Grounded structured response: `{ answer, sources[], confidence, insufficientEvidence, proposedAction? }`.
- Server validates every `source.recordId` / `chunkId` against actual tool outputs from the current request before returning to client. If insufficient evidence, responds with `"I don't know based on the available recruitment records and uploaded documents."`

### FR-08: Human-in-the-Loop Action Approval
- AI proposals create a `PendingAction` document (`PENDING`, `expiresAt` e.g. 15 min, `targetEntityId`, `expectedVersion` / `expectedCurrentState`, `proposedChanges` validated against strict allowlist).
- Approval Center & Chat Action Card display candidate/job details, diff, requester, timestamps, expiry countdown, Approve & Reject buttons.
- Approving re-authenticates user, re-checks RBAC + org ownership, verifies `PENDING` and non-expired status, performs atomic conditional state check / Mongoose transaction (`__v` + expected current values) to reject stale conflicts and prevent duplicate execution (idempotent), executes update + stage history, writes `AuditLog`, and notifies requester.

### FR-09: Audit Logging, Notifications & Dashboard
- Append-only `AuditLog` capturing `actorId`, `organizationId`, `action`, `entityType`, `entityId`, `previousState`, `newState`, `requestId`, `approvalId`, `createdAt` (never logging secrets/passwords/tokens).
- Real-time-ready `Notification` panel (unread count, mark read, mark all read) for pending approvals, completed CSV imports, document indexing failures/completions, and stage updates.
- Live Dashboard aggregated from MongoDB (no hardcoded KPIs): job counts, candidate stage distribution, hiring funnel, applications over time, job-wise candidate counts, recent candidates, recent activity, open jobs, pending AI approvals, recent imports.

### FR-10: UI/UX & Defitex Visual Identity
- Light-first corporate aesthetic inspired by `https://defitex.in/` (`#280B27` deep plum, `#D32A43` crimson CTA, `#F9F5FA` soft lavender-tinted canvas, `#FFFFFF` elevated cards with `#EAE3EC` hairline borders, pill CTAs, numbered horizontal steppers) plus full accessible Dark Mode support (`#130814` / `#1C0E1E` surfaces with `#D32A43` accent).
- All 10 navigation views: Dashboard, Jobs, Candidates (+ Candidate Detail), Recruitment Pipeline, CSV Imports, Documents, AI Assistant, Action Approvals, Audit Logs, Settings.
- Global search, breadcrumbs, collapsible sidebar, user profile dropdown, notification drawer, skeleton loaders, empty/error states, confirmation modals, toast feedback.

---

## 4. Non-Functional Requirements

- **Security:** Strict TypeScript, Helmet, CORS allowlist, express-rate-limit, NoSQL injection sanitization (`express-mongo-sanitize` / Zod strict schemas), XSS-safe rendering, private document storage, zero secrets in logs or repo.
- **Reliability:** Graceful error envelope `{ success: false, message, code, details }`, idempotent approvals, optimistic Kanban rollback, explicit degraded-state reporting if Groq or embedding model is unavailable.
- **Performance:** Indexed MongoDB queries, paginated APIs (default 20, max 100), batched CSV inserts, bounded RAG chunk retrieval (`topK <= 8`, max org chunks scanned in dev fallback).
- **Testability:** Full unit, integration (with `mongodb-memory-server` or isolated test DB + mocked Groq), component, and Playwright E2E coverage without requiring live Groq API keys in CI.
