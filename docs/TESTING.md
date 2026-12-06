# HireFlow AI — Testing Strategy & Commands

## 1. Test Pyramid
- **Backend Unit & Integration Tests (`server/tests/`)**: Jest + Supertest + `mongodb-memory-server` (or local `mongod` binary) with mocked Groq SDK completions and deterministic embeddings when running offline in CI.
  - `auth.test.ts`: Registration, login, `/me`, CSRF enforcement, Viewer RBAC block, logout.
  - `jobsCandidatesPipeline.test.ts`: Job & Candidate CRUD, email normalization, duplicate rejection (`409`), stage transition matrix validation, stage history, audit log recording, cross-organization isolation.
  - `csvImport.test.ts`: Whitespace/email/skills/experience/notice normalization, formula injection neutralization, messy CSV preview/confirm, sanitized CSV report export.
  - `documentsRag.test.ts`: Magic-byte PDF validation, TXT policy upload & chunking, semantic retrieval (`local_cosine_fallback`), cascade deletion.
  - `aiAndApprovals.test.ts`: Groq tool calling loop (`search_candidates`, `propose_stage_change`), hallucinated citation stripping, non-mutation before human approval, Viewer approval denial, approval execution, duplicate idempotency guard (`409`), expired action rejection (`409 EXPIRED_ACTION`).
  - `securityAndEdgeCases.test.ts`: Comprehensive Viewer RBAC block across all modules, stale-state conflict detection (`409 CONFLICT_ERROR`), `<untrusted_document_chunk>` prompt-injection wrapping, insufficient-evidence fallback, Groq `429` mapping.
- **Frontend Component Tests (`client/tests/unit/`)**: Vitest + React Testing Library + `user-event`.
- **End-to-End Tests (`client/tests/e2e/`)**: Playwright spec covering full register → job → candidate → pipeline → audit log flow.

## 2. Running Tests
```bash
# Backend unit & integration tests (no live Groq API key required)
npm run test:server

# Frontend unit & component tests
npm run test:client

# TypeScript & ESLint verification
npm run typecheck
npm run lint

# Playwright E2E (with server & client running)
npm run test:e2e
```
