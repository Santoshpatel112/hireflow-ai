# HireFlow AI — Key Architectural Decisions & Tradeoffs

| Decision | Chosen Approach | Alternative Considered | Rationale & Tradeoff |
|---|---|---|---|
| **Architecture** | Modular Monolith (`client/` + `server/`) | Microservices (separate AI/RAG service) | Minimizes operational complexity and latency while preserving clean module boundaries for future extraction. |
| **Local Embeddings** | `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2`, 384-d) | OpenAI / external embedding API | Groq does not offer embeddings; local Transformers.js avoids extra paid API dependencies and keeps document text private. Tradeoff: initial ~25 MB model download & CPU latency on first cold start. |
| **Vector Search** | MongoDB Atlas `$vectorSearch` + bounded local cosine fallback | Dedicated Qdrant / Pinecone DB | Keeps single database operational footprint. Local cosine fallback enables zero-cloud-setup dev/testing within a strict chunk cap. |
| **Auth Storage** | `HttpOnly` JWT Cookie + Double-Submit CSRF | `localStorage` Bearer token | Eliminates XSS token theft while protecting against CSRF via `SameSite=Lax` + `X-CSRF-Token`. |
| **AI Mutations** | Two-phase Proposal (`PendingAction`) + explicit Human Approval | Direct LLM tool execution | Prevents prompt-injection or hallucinated mutations; guarantees auditability, stale-state detection, and RBAC enforcement at approval time. |
| **File Storage** | MongoDB GridFS (`hireflow_files` bucket) | Local `uploads/` directory or external S3 | Stores every uploaded resume and document directly inside MongoDB alongside metadata and embeddings, eliminating ephemeral PaaS disk loss and extra cloud storage credentials. |
