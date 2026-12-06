# HireFlow AI — Technical Architecture

## 1. Architectural Style
HireFlow AI uses a **Modular Monolithic Architecture** with strict separation between the React SPA (`client/`) and the Express REST API (`server/`). Business logic is decoupled into domain modules inside `server/src/modules/`, keeping HTTP controllers thin and AI orchestration isolated from standard CRUD controllers.

```
hireflow-ai/ (workspace root)
├── client/                  # React + Vite + TypeScript + Tailwind + shadcn/ui
├── server/                  # Node.js + Express + TypeScript + Mongoose
├── docs/                    # SRS, Architecture, Schemas, API, AI, RAG, Security, Design System
├── scripts/                 # Seed scripts & sample clean/messy CSV datasets
├── .github/workflows/       # CI pipeline (lint, typecheck, test, build)
├── docker-compose.yml       # Local multi-container orchestration (client, server, mongo)
└── README.md
```

## 2. Backend Layered Design

Each module under `server/src/modules/<module>/` follows a 4-layer structure:
1. **Routes (`*.routes.ts`)**: Express router attaching `authenticate`, `requireRole`, `csrfProtection`, `rateLimiter`, and `validate(zodSchema)`.
2. **Controller (`*.controller.ts`)**: Extracts validated `req.body` / `req.params` / `req.query` and `req.auth` (`userId`, `organizationId`, `role`), invokes Service, returns standardized `{ success: true, data, meta? }` response. Zero business logic or raw DB calls.
3. **Service (`*.service.ts`)**: Enforces domain rules, stage transition validation, organization/job scoping, audit log emission, notification triggers, and transaction orchestration.
4. **Repository / Model (`*.model.ts`, `*.repository.ts`)**: Mongoose schemas, indexes, and tenant-scoped queries (`filter.organizationId = auth.organizationId` mandatory on every query helper).

### Backend Modules
- `auth`: Register, login, logout, current user, CSRF token issuance.
- `users`: Org user CRUD, role updates, status toggling (Admin only).
- `jobs`: Job CRUD, archive, search/filter/sort/pagination, job-level candidate analytics.
- `candidates`: Candidate CRUD, duplicate detection, resume upload/download via `StorageAdapter`, search/filter/pagination.
- `pipeline`: Kanban board feed, validated stage transitions, `stageHistory` tracking.
- `csv-import`: Upload, header parsing, mapping, normalization, validation, duplicate detection, preview, batched commit, sanitized CSV report export.
- `documents`: Secure upload (`StorageAdapter`), text extraction (`pdf-parse`, `mammoth`, `txt`), chunking, local Transformers.js embeddings, Atlas Vector Search + dev cosine fallback, delete/re-index.
- `ai-agent`: Groq client wrapper, conversation persistence, 5-iteration controlled tool-calling loop, source citation verifier, prompt-injection defense.
- `approvals`: `PendingAction` lifecycle (create proposal, list, approve with idempotency + stale-state check + allowlist, reject).
- `audit-logs`: Append-only audit writer & paginated query API.
- `notifications`: User/org notifications & unread state.
- `dashboard`: Live MongoDB aggregation metrics, funnel & time-series charts, recent activity.

## 3. Infrastructure & External Services
- **Storage Adapter (`server/src/services/storage/storage.adapter.ts`)**:
  - `MongoGridFsStorageAdapter`: stores all uploaded files (resumes, PDFs, DOCX, TXT) directly inside MongoDB GridFS (`hireflow_files.files` & `hireflow_files.chunks`) with zero local disk persistence or external object-storage dependencies, streamed only via authenticated, organization-checked download controllers.
- **Embedding Service (`server/src/services/embedding/`)**:
  - Singleton lazy-loaded `@huggingface/transformers` pipeline (`Xenova/all-MiniLM-L6-v2`, 384-d normalized vectors).
  - Readiness & health reporting so callers know whether embeddings are warm, loading, or degraded.
- **Vector Retrieval (`server/src/modules/documents/vectorSearch.service.ts`)**:
  - Production/Atlas mode (`VECTOR_SEARCH_ENABLED=true`): Mongoose aggregate `$vectorSearch` pre-filtered by `organizationId`.
  - Development fallback (`VECTOR_SEARCH_ENABLED=false`): Bounded in-process cosine similarity over at most `MAX_FALLBACK_CHUNKS` (e.g., 2,000) chunks filtered by `organizationId`, explicitly tagged `retrievalMode: "local_cosine_fallback"` in metadata.
- **Groq Service (`server/src/config/groq.ts` & `server/src/modules/ai-agent/groq.service.ts`)**:
  - Wraps official `groq-sdk` with configurable `GROQ_MODEL`, `GROQ_TIMEOUT_MS`, `GROQ_MAX_TOKENS`, structured error mapping (`AI_UNAVAILABLE`, `AI_RATE_LIMITED`), and token usage logging.

## 4. Frontend Architecture (`client/src/`)
- **Design System (`client/src/styles/` & `client/src/components/ui/`)**: Defitex-inspired tokens (deep plum `#280B27`, crimson accent `#D32A43`, soft lavender canvas `#F9F5FA`, pure white cards `#FFFFFF`, hairline `#EAE3EC` borders, light/dark CSS variables).
- **Routing (`client/src/app/router.tsx`)**: Protected routes checking authenticated session via `useAuth()` + role-gated route guards.
- **Server State (`TanStack Query`)**: Typed API clients in `client/src/services/` with query key factories, automatic cache invalidation, and optimistic Kanban rollback.
- **Forms**: `React Hook Form` + `@hookform/resolvers/zod` sharing validation rules aligned with backend Zod schemas.
