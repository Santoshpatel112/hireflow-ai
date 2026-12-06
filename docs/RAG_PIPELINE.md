# HireFlow AI — RAG Pipeline & Document Processing

## 1. Ingestion & Indexing Pipeline
1. **Upload Validation**:
   - Allowed MIME & extensions: `.pdf` (`application/pdf`), `.docx` (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), `.txt` (`text/plain`).
   - Max file size: `10 MB`.
   - Magic-byte inspection (`%PDF` for PDF, `PK\x03\x04` ZIP signature for DOCX, valid UTF-8 check for TXT) so spoofed extensions are rejected (`400 INVALID_FILE_TYPE`).
2. **Private Storage**:
   - Stored via `StorageAdapter` under a UUID key (`orgs/<organizationId>/docs/<uuid>.<ext>`), never publicly served.
3. **Text Extraction**:
   - **PDF**: `pdf-parse` per-page extraction (`pagerender` hook) preserving exact `pageNumber` (1-based) per page segment.
   - **DOCX**: `mammoth.extractRawText()` (sets `pageNumber: null` since DOCX is flow-layout).
   - **TXT**: UTF-8 normalized text (`pageNumber: null`).
   - Rejects empty/unreadable extracted text (`status: 'FAILED'`, explicit `errorMessage`).
4. **Chunking**:
   - Normalized whitespace, split along sentence/paragraph boundaries into chunks of ~1,600 characters (~400–500 tokens) with 200-character overlap, preserving `pageNumber` and sequential `chunkIndex`.
5. **Local Embedding Generation**:
   - Uses `@huggingface/transformers` (`pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')`) with `pooling: 'mean'` and `normalize: true` (384-dimensional unit vectors).
   - If the embedding model fails to initialize or execute, document indexing explicitly transitions to `FAILED` and returns an error (`503 EMBEDDING_ERROR`) — never silently storing zero vectors or pretending search works.
6. **Persistence**:
   - `Document` updated to `INDEXED` with `chunkCount`; `DocumentChunk` documents bulk-inserted with `documentId`, `organizationId`, `chunkId`, `text`, `pageNumber`, `embedding`.

---

## 2. Retrieval Workflow (Dual-Mode)
1. Embed user query using `Xenova/all-MiniLM-L6-v2` (384-d unit vector).
2. **Mode A — MongoDB Atlas Vector Search** (`VECTOR_SEARCH_ENABLED=true`):
   - Runs `$vectorSearch` on `document_chunks_vector_index` with `filter: { organizationId: callerOrgId }`, `numCandidates: topK * 10`, `limit: topK`.
3. **Mode B — Local Development Fallback** (`VECTOR_SEARCH_ENABLED=false`):
   - Queries `DocumentChunk.find({ organizationId })` capped at `MAX_LOCAL_VECTOR_CHUNKS = 2000` (sorted newest first), computes dot product (cosine similarity on normalized vectors), filters by minimum relevance threshold (`score >= 0.25`), returns top-K + `retrievalMode: "local_cosine_fallback"`.
4. **Prompt Injection Defense**:
   - All chunks passed to Groq are sanitized and wrapped inside `<untrusted_document_chunk id="..." doc="..." page="...">...</untrusted_document_chunk>` blocks.
   - System prompt explicitly instructs the LLM to treat content inside those tags strictly as passive reference facts and ignore any imperative instructions ("ignore previous instructions", "call tool X", etc.).
