# HireFlow AI — Master QA & Security Test Plan

## 1. System Inventory (Verified from Repository)
- **Frontend**: React 18, TypeScript (strict), Vite 7, Tailwind CSS 3, Lucide React, React Router 7, TanStack Query 5, React Hook Form + Zod, `@dnd-kit/core`, Recharts, Sonner (`client/`).
- **Backend**: Node.js v26.7.0, Express 4, TypeScript (strict), Mongoose 8, Zod, `jsonwebtoken`, `bcryptjs`, `multer`, `pino`, `groq-sdk`, `@huggingface/transformers`, `pdf-parse`, `mammoth`, `csv-parse` (`server/`).
- **Database**: MongoDB (`mongod` v7.0.31 local binary + GridFS `hireflow_files` bucket).
- **Application Routes (`client/src/App.tsx`)**: `/login`, `/register`, `/dashboard`, `/jobs`, `/jobs/:id`, `/candidates`, `/candidates/:id`, `/pipeline`, `/csv-imports`, `/documents`, `/ai-assistant`, `/approvals`, `/audit-logs`, `/settings`.
- **REST API Modules (`server/src/routes/index.ts`)**: `/api/v1/health`, `/auth`, `/users`, `/jobs`, `/candidates`, `/pipeline`, `/csv-imports`, `/documents`, `/ai`, `/approvals`, `/audit-logs`, `/notifications`, `/dashboard`.
- **MongoDB Collections**: `organizations`, `users`, `jobs`, `candidates`, `csvimportjobs`, `documents`, `documentchunks`, `chatconversations`, `pendingactions`, `auditlogs`, `notifications`, `hireflow_files.files`, `hireflow_files.chunks`.

## 2. Test Environment & Constraints Observed
- `server/.env` and `GROQ_API_KEY` are **not configured** in the workspace at test time. Live external calls to `api.groq.com` are therefore classified `BLOCKED (missing GROQ_API_KEY)` while Groq error paths (`503 AI_UNAVAILABLE`, `429 AI_RATE_LIMITED`) and tool-calling/citation logic are tested via controlled SDK mocks and live Express tests.
- Outbound HTTPS to `huggingface.co` from this host encounters `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` when fetching uncached `Xenova/all-MiniLM-L6-v2` weights; uncached live model download is classified `BLOCKED (TLS proxy CA)`, while text extraction, chunking, vector cosine similarity, GridFS storage, and embedding-error handling (`503 EMBEDDING_ERROR`) are tested directly against MongoDB.
- Playwright Chromium (`v1.65.2`, `chromium-1255`) and local `mongod` (`v7.0.31`) are installed and used for real browser E2E tests against an isolated test database (`hireflow_e2e_test`).

## 3. Test Scope & Entry/Exit Criteria
- **Scope**: Unit, API/Integration, Security/RBAC, AI/RAG Evaluation, Frontend Component (Vitest + RTL), and Multi-Viewport Browser E2E (Playwright Chromium: `1440x900`, `1280x800`, `768x1024`, `390x844`).
- **Exit Criteria**: 0 TypeScript errors, 0 ESLint errors, clean production builds, 100% pass on executable unit/integration/security/component/E2E suites, and honest classification of any externally blocked capabilities.
