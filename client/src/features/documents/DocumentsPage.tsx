import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileText,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ModalDialog } from '@/components/ui/dialog';
import { ConfirmDialog, EmptyState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { apiRequest, ApiError, getApiUrl } from '@/lib/api';

interface DocumentRecord {
  _id: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  category: 'POLICY' | 'JOB_SPEC' | 'INTERVIEW_GUIDE' | 'RESUME' | 'OTHER';
  status: 'PROCESSING' | 'INDEXED' | 'FAILED';
  errorMessage?: string;
  chunkCount: number;
  embeddingModel: string;
  createdAt: string;
}

interface SearchChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number | null;
  text: string;
  score: number;
  retrievalMode: 'atlas' | 'local_cosine_fallback';
}

export function DocumentsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = user && ['ADMIN', 'RECRUITER'].includes(user.role);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'POLICY' | 'JOB_SPEC' | 'INTERVIEW_GUIDE' | 'RESUME' | 'OTHER'>('POLICY');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    results: SearchChunk[];
    retrievalMode: string;
  } | null>(null);
  const [inspectDocId, setInspectDocId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);

  const { data: docs = [], isLoading } = useQuery({
    queryKey: ['documents'],
    queryFn: async () => (await apiRequest<DocumentRecord[]>('/documents')).data,
  });

  const { data: docDetails } = useQuery({
    queryKey: ['documents', inspectDocId],
    queryFn: async () =>
      (
        await apiRequest<
          DocumentRecord & {
            chunks: Array<{ chunkId: string; chunkIndex: number; pageNumber: number | null; text: string }>;
          }
        >(`/documents/${inspectDocId}`)
      ).data,
    enabled: Boolean(inspectDocId),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      if (title.trim()) fd.append('title', title.trim());
      fd.append('category', category);
      return (await apiRequest<DocumentRecord>('/documents', { method: 'POST', body: fd })).data;
    },
    onSuccess: (doc) => {
      setTitle('');
      toast.success(`Indexed "${doc.title}" (${doc.chunkCount} chunks)`);
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Document upload failed');
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
  });

  const reindexMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/documents/${id}/reindex`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Document re-indexed');
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Re-index failed');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Document deleted');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Delete failed');
    },
  });

  const searchMutation = useMutation({
    mutationFn: async (q: string) =>
      (
        await apiRequest<{ results: SearchChunk[]; retrievalMode: string }>('/documents/search', {
          method: 'POST',
          body: JSON.stringify({ query: q, topK: 5 }),
        })
      ).data,
    onSuccess: (res) => {
      setSearchResults(res);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Semantic search failed');
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadMutation.mutate(file);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
          RAG Knowledge Base
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">
          Recruitment Documents & Vector Search
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Upload PDF, DOCX, and TXT policies. Documents are chunked, embedded locally with
          Transformers.js, and isolated per organization.
        </p>
      </div>

      {/* Upload & Semantic Search Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canManage && (
          <Card>
            <CardHeader>
              <CardTitle>Upload & Index Document</CardTitle>
              <CardDescription>Max 10 MB • PDF, DOCX, or TXT</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  aria-label="Document title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional title (e.g. Interview Policy)"
                />
                <select
                  aria-label="Document category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as typeof category)}
                  className="h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
                >
                  <option value="POLICY">Policy</option>
                  <option value="INTERVIEW_GUIDE">Interview Guide</option>
                  <option value="JOB_SPEC">Job Spec</option>
                  <option value="RESUME">Resume</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-6 text-xs font-bold transition hover:border-[#D32A43]">
                <Upload className="h-4 w-4 text-[#D32A43]" />
                <span>
                  {uploadMutation.isPending
                    ? 'Extracting & generating local embeddings...'
                    : 'Choose PDF, DOCX, or TXT file'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  onChange={handleFileChange}
                  disabled={uploadMutation.isPending}
                  className="sr-only"
                />
              </label>
            </CardContent>
          </Card>
        )}

        <Card className={!canManage ? 'lg:col-span-2' : undefined}>
          <CardHeader>
            <CardTitle>Semantic Retrieval Inspector</CardTitle>
            <CardDescription>
              Test chunk similarity search directly against indexed documents
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchQuery.trim().length >= 2) searchMutation.mutate(searchQuery.trim());
              }}
              className="flex gap-2"
            >
              <Input
                aria-label="Semantic document query"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. What does our policy say about technical rounds?"
              />
              <Button type="submit" disabled={searchMutation.isPending}>
                <Search className="h-4 w-4" />
                Search
              </Button>
            </form>

            {searchResults && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>{searchResults.results.length} relevant chunks found</span>
                  <Badge variant="info">{searchResults.retrievalMode}</Badge>
                </div>
                {searchResults.results.length === 0 ? (
                  <p className="py-3 text-xs text-[var(--text-muted)]">
                    No relevant chunks exceeded the similarity threshold.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {searchResults.results.map((r) => (
                      <div
                        key={r.chunkId}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#D32A43]">
                            {r.documentTitle}
                            {r.pageNumber ? ` • Page ${r.pageNumber}` : ''}
                          </span>
                          <Badge>Score {r.score}</Badge>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
                          {r.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Indexed Documents */}
      {isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title="No documents uploaded"
          description="Upload recruitment policies or interview guides to ground the AI assistant."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-semibold uppercase text-[var(--text-muted)]">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Document
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Category
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Chunks
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {docs.map((doc) => (
                  <tr key={doc._id} className="hover:bg-[var(--bg-surface-subtle)]/40">
                    <td className="px-5 py-4">
                      <p className="font-bold">{doc.title}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {doc.originalFileName} • {(doc.sizeBytes / 1024).toFixed(1)} KB
                      </p>
                      {doc.errorMessage && (
                        <p className="mt-1 text-xs text-[#D32A43]">{doc.errorMessage}</p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <Badge>{doc.category}</Badge>
                    </td>
                    <td className="px-5 py-4">
                      <Badge
                        variant={
                          doc.status === 'INDEXED'
                            ? 'success'
                            : doc.status === 'FAILED'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {doc.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 tabular-nums">{doc.chunkCount}</td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setInspectDocId(doc._id)}
                        >
                          Chunks
                        </Button>
                        <a href={getApiUrl(`/documents/${doc._id}/download`)} download>
                          <Button variant="ghost" size="sm" aria-label={`Download ${doc.title}`}>
                            <Download className="h-4 w-4" />
                          </Button>
                        </a>
                        {canManage && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Re-index ${doc.title}`}
                              onClick={() => reindexMutation.mutate(doc._id)}
                              disabled={reindexMutation.isPending}
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${doc.title}`}
                              onClick={() => setDeleteTarget(doc)}
                            >
                              <Trash2 className="h-4 w-4 text-[#D32A43]" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ModalDialog
        open={Boolean(inspectDocId)}
        onClose={() => setInspectDocId(null)}
        title={docDetails?.title ?? 'Document Chunks'}
        description={`Indexed with ${docDetails?.embeddingModel ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3">
          {docDetails?.chunks.map((ch) => (
            <div
              key={ch.chunkId}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
            >
              <div className="mb-1 flex items-center justify-between font-semibold text-[#D32A43]">
                <span>Chunk #{ch.chunkIndex + 1}</span>
                <span>{ch.pageNumber ? `Page ${ch.pageNumber}` : 'Flow text'}</span>
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">{ch.text}</p>
            </div>
          ))}
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
        title="Delete Document?"
        description={`Delete "${deleteTarget?.title}" and remove all vector chunks from the organization knowledge base?`}
        confirmLabel="Delete Document"
        destructive
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
