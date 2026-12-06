# HireFlow AI — Deployment Guide

## 1. Architecture Overview
- **Frontend**: Vercel (`client/`, Vite React SPA with `vercel.json` rewrite rules).
- **Backend**: Render or Railway (`server/`, Node.js Express TypeScript service, `render.yaml` blueprint included).
- **Database**: MongoDB Atlas (M10+ for native `$vectorSearch`, or M0/dev with `VECTOR_SEARCH_ENABLED=false` bounded fallback).

## 2. MongoDB Atlas Vector Search Index
Create a Vector Search index named `document_chunks_vector_index` on collection `documentchunks`:
```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 384,
      "similarity": "cosine"
    },
    { "type": "filter", "path": "organizationId" },
    { "type": "filter", "path": "documentId" }
  ]
}
```

## 3. Environment Variables (Backend Production)
- `NODE_ENV=production`
- `PORT=5001`
- `MONGODB_URI=<MongoDB Atlas connection string>`
- `JWT_SECRET=<32+ character cryptographically random secret>`
- `CORS_ORIGIN=https://<your-vercel-domain>`
- `GROQ_API_KEY=<your Groq API key>`
- `GROQ_MODEL=llama-3.3-70b-versatile`
- `VECTOR_SEARCH_ENABLED=true`
- All application documents, resumes, chunks, vectors, and audit logs are stored directly in MongoDB (including MongoDB GridFS for binary files).

## 4. Environment Variables (Frontend Vercel)
- `VITE_API_URL=https://<your-render-or-railway-backend-url>`

## 5. Docker Deployment
```bash
docker compose up --build -d
```
- Frontend served at `http://localhost:8080`
- Backend health check at `http://localhost:5001/api/v1/health`
