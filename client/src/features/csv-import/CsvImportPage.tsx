import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest, ApiError, getApiUrl } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { Job } from '@/types/domain';

interface UploadResponse {
  importJobId: string;
  fileName: string;
  headers: string[];
  suggestedMapping: Record<string, string>;
  totalRows: number;
  sampleRawRows: Array<Record<string, string>>;
}

interface PreviewRow {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: {
    fullName: string;
    email: string;
    phone: string;
    skills: string[];
    experienceYears: number | null;
    currentCompany: string;
    noticePeriodDays: number | null;
    expectedSalary?: number;
  };
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  reasons: string[];
}

interface PreviewResponse {
  importJobId: string;
  fileName: string;
  status: string;
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
    importedRows: number;
    skippedRows: number;
  };
  previewRows: PreviewRow[];
}

interface PastImportJob {
  _id: string;
  fileName: string;
  status: string;
  summary: PreviewResponse['summary'];
  createdAt: string;
}

const TARGET_FIELDS = [
  { value: '', label: '— Ignore Column —' },
  { value: 'fullName', label: 'Full Name *' },
  { value: 'email', label: 'Email *' },
  { value: 'phone', label: 'Phone' },
  { value: 'skills', label: 'Skills' },
  { value: 'experienceYears', label: 'Experience (years)' },
  { value: 'currentCompany', label: 'Current Company' },
  { value: 'noticePeriodDays', label: 'Notice Period' },
  { value: 'expectedSalary', label: 'Expected Salary' },
];

export function CsvImportPage() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [uploadData, setUploadData] = useState<UploadResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [assignedJobId, setAssignedJobId] = useState('');
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);
  const [excludedRows, setExcludedRows] = useState<Set<number>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, Record<string, string>>>({});
  const [finalResult, setFinalResult] = useState<PreviewResponse | null>(null);

  const { data: jobs = [] } = useQuery({
    queryKey: ['jobs', 'dropdown'],
    queryFn: async () => (await apiRequest<Job[]>('/jobs?limit=100')).data,
  });

  const { data: history = [] } = useQuery({
    queryKey: ['csv-imports'],
    queryFn: async () => (await apiRequest<PastImportJob[]>('/csv-imports')).data,
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return (await apiRequest<UploadResponse>('/csv-imports/upload', { method: 'POST', body: fd }))
        .data;
    },
    onSuccess: (res) => {
      setUploadData(res);
      setMapping(res.suggestedMapping);
      setPreviewData(null);
      setFinalResult(null);
      setExcludedRows(new Set());
      setOverrides({});
      setStep(2);
      toast.success(`Parsed ${res.totalRows} rows from ${res.fileName}`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to upload CSV');
    },
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData) throw new Error('No upload');
      return (
        await apiRequest<PreviewResponse>(`/csv-imports/${uploadData.importJobId}/preview`, {
          method: 'POST',
          body: JSON.stringify({
            columnMapping: mapping,
            assignedJobId: assignedJobId || null,
          }),
        })
      ).data;
    },
    onSuccess: (res) => {
      setPreviewData(res);
      setStep(3);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to preview CSV');
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!uploadData) throw new Error('No upload');
      return (
        await apiRequest<PreviewResponse>(`/csv-imports/${uploadData.importJobId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({
            excludeRowNumbers: Array.from(excludedRows),
            rowOverrides: overrides,
          }),
        })
      ).data;
    },
    onSuccess: (res) => {
      setFinalResult(res);
      setStep(4);
      toast.success(`Imported ${res.summary.importedRows} candidates successfully`);
      void queryClient.invalidateQueries({ queryKey: ['csv-imports'] });
      void queryClient.invalidateQueries({ queryKey: ['candidates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Failed to confirm CSV import');
    },
  });

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadMutation.mutate(file);
  };

  const toggleExcludeRow = (rowNumber: number) => {
    setExcludedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const setRowOverride = (rowNumber: number, field: string, value: string) => {
    setOverrides((prev) => ({
      ...prev,
      [String(rowNumber)]: {
        ...(prev[String(rowNumber)] ?? {}),
        [field]: value,
      },
    }));
  };

  const steps = [
    { num: 1, title: 'Upload CSV', desc: 'Select file or test demo' },
    { num: 2, title: 'Map Columns', desc: 'Align CSV headers' },
    { num: 3, title: 'Clean & Preview', desc: 'Fix or exclude rows' },
    { num: 4, title: 'Import Report', desc: 'Verify & export audit' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D32A43]">
            Data Hygiene
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">CSV Import & Cleaning</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Normalize messy candidate spreadsheets, detect duplicates, and audit every row.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href={getApiUrl('/csv-imports/sample')} download>
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Clean Sample CSV
            </Button>
          </a>
          <a href={getApiUrl('/csv-imports/sample-messy')} download>
            <Button variant="plum" size="sm">
              <Download className="h-3.5 w-3.5" />
              Messy Demo CSV
            </Button>
          </a>
        </div>
      </div>

      {/* Defitex Horizontal Numbered Stepper */}
      <Card>
        <CardContent className="p-6">
          <div className="grid gap-4 sm:grid-cols-4">
            {steps.map((s) => (
              <div key={s.num} className="flex items-start gap-3">
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition',
                    step === s.num
                      ? 'bg-[#D32A43] text-white shadow-sm'
                      : step > s.num
                        ? 'bg-[#280B27] text-white'
                        : 'bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]',
                  )}
                >
                  {s.num}
                </div>
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">{s.title}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Step 1: Upload */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Upload Candidate CSV File</CardTitle>
            <CardDescription>
              Supports up to 2,000 rows per batch. Whitespace, email casing, skills, and notice
              periods are normalized automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-12 text-center transition hover:border-[#D32A43]">
              <Upload className="h-8 w-8 text-[#D32A43]" />
              <p className="mt-3 text-sm font-bold">
                {uploadMutation.isPending ? 'Parsing CSV file...' : 'Click to choose a .csv file'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Or download the Messy Demo CSV above to test invalid/duplicate detection
              </p>
              <input type="file" accept=".csv,text/csv" onChange={handleFilePick} className="sr-only" />
            </label>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Map Columns */}
      {step === 2 && uploadData && (
        <Card>
          <CardHeader>
            <CardTitle>Map Columns — {uploadData.fileName}</CardTitle>
            <CardDescription>
              {uploadData.totalRows} rows detected. Confirm how CSV columns map to candidate fields.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="max-w-md">
              <label className="mb-1.5 block text-xs font-semibold">
                Optional: Assign All Imported Candidates to Job
              </label>
              <select
                value={assignedJobId}
                onChange={(e) => setAssignedJobId(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm"
              >
                <option value="">Leave Unassigned</option>
                {jobs.map((j) => (
                  <option key={j._id} value={j._id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {uploadData.headers.map((header) => (
                <div
                  key={header}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold">{header}</p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      Sample: {uploadData.sampleRawRows[0]?.[header] || '—'}
                    </p>
                  </div>
                  <select
                    aria-label={`Map column ${header}`}
                    value={mapping[header] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [header]: e.target.value }))
                    }
                    className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs"
                  >
                    {TARGET_FIELDS.map((tf) => (
                      <option key={tf.value} value={tf.value}>
                        {tf.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                Start Over
              </Button>
              <Button
                onClick={() => previewMutation.mutate()}
                disabled={previewMutation.isPending}
              >
                {previewMutation.isPending ? 'Validating Rows...' : 'Validate & Preview'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Preview & Inline Corrections */}
      {step === 3 && previewData && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-[var(--text-muted)]">Total Rows</p>
                <p className="text-2xl font-extrabold tabular-nums">
                  {previewData.summary.totalRows}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-emerald-700">Valid Ready</p>
                <p className="text-2xl font-extrabold text-emerald-700 tabular-nums">
                  {previewData.summary.validRows}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-[#D32A43]">Invalid Rows</p>
                <p className="text-2xl font-extrabold text-[#D32A43] tabular-nums">
                  {previewData.summary.invalidRows}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-amber-700">Duplicates</p>
                <p className="text-2xl font-extrabold text-amber-700 tabular-nums">
                  {previewData.summary.duplicateRows}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] font-semibold uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Row</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Full Name (Editable)</th>
                    <th className="px-4 py-3">Email (Editable)</th>
                    <th className="px-4 py-3">Skills & Exp</th>
                    <th className="px-4 py-3">Notice</th>
                    <th className="px-4 py-3">Issues / Exclude</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {previewData.previewRows.map((row) => {
                    const rowOverride = overrides[String(row.rowNumber)] ?? {};
                    const isExcluded = excludedRows.has(row.rowNumber);
                    return (
                      <tr key={row.rowNumber} className={cn(isExcluded && 'opacity-45')}>
                        <td className="px-4 py-3 font-mono">#{row.rowNumber}</td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              row.status === 'VALID'
                                ? 'success'
                                : row.status === 'DUPLICATE'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Input
                            className="h-8 text-xs"
                            defaultValue={rowOverride.fullName ?? row.normalized.fullName}
                            onChange={(e) =>
                              setRowOverride(row.rowNumber, 'fullName', e.target.value)
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <Input
                            className="h-8 text-xs"
                            defaultValue={rowOverride.email ?? row.normalized.email}
                            onChange={(e) =>
                              setRowOverride(row.rowNumber, 'email', e.target.value)
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">
                            {row.normalized.skills.slice(0, 3).join(', ') || '—'}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {row.normalized.experienceYears ?? 'Invalid'} yrs
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {row.normalized.noticePeriodDays !== null
                            ? `${row.normalized.noticePeriodDays}d`
                            : 'Invalid'}
                        </td>
                        <td className="px-4 py-3">
                          {row.reasons.length > 0 && (
                            <p className="mb-1 text-[11px] text-[#D32A43]">
                              {row.reasons.join('; ')}
                            </p>
                          )}
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                            <input
                              type="checkbox"
                              checked={isExcluded}
                              onChange={() => toggleExcludeRow(row.rowNumber)}
                            />
                            Exclude
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] p-4">
              <Button variant="outline" onClick={() => setStep(2)}>
                Back to Mapping
              </Button>
              <Button
                onClick={() => confirmMutation.mutate()}
                disabled={confirmMutation.isPending}
              >
                {confirmMutation.isPending ? 'Importing Batch...' : 'Confirm & Import Valid Rows'}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Step 4: Final Import Summary */}
      {step === 4 && finalResult && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              <CardTitle>Import Complete — {finalResult.fileName}</CardTitle>
            </div>
            <CardDescription>
              All valid records were inserted in batches; invalid and duplicate rows were logged.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-6">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Total</p>
                <p className="text-xl font-extrabold">{finalResult.summary.totalRows}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)]">Valid</p>
                <p className="text-xl font-extrabold">{finalResult.summary.validRows}</p>
              </div>
              <div>
                <p className="text-xs text-[#D32A43]">Invalid</p>
                <p className="text-xl font-extrabold text-[#D32A43]">
                  {finalResult.summary.invalidRows}
                </p>
              </div>
              <div>
                <p className="text-xs text-amber-700">Duplicates</p>
                <p className="text-xl font-extrabold text-amber-700">
                  {finalResult.summary.duplicateRows}
                </p>
              </div>
              <div>
                <p className="text-xs text-emerald-700">Imported</p>
                <p className="text-xl font-extrabold text-emerald-700">
                  {finalResult.summary.importedRows}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-muted)]">Skipped</p>
                <p className="text-xl font-extrabold">{finalResult.summary.skippedRows}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <a href={getApiUrl(`/csv-imports/${finalResult.importJobId}/report`)} download>
                <Button variant="plum" size="sm">
                  <Download className="h-4 w-4" />
                  Download Sanitized Error Report (.csv)
                </Button>
              </a>
              <Button variant="outline" size="sm" onClick={() => setStep(1)}>
                Import Another File
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Past Import Jobs */}
      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Import History</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {history.map((item) => (
              <div
                key={item._id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] p-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="h-4 w-4 text-[#D32A43]" />
                  <div>
                    <p className="font-bold">{item.fileName}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={item.status === 'COMPLETED' ? 'success' : 'warning'}>
                    {item.status}
                  </Badge>
                  <span className="tabular-nums font-semibold">
                    {item.summary.importedRows}/{item.summary.totalRows} imported
                  </span>
                  {item.summary.invalidRows + item.summary.duplicateRows > 0 && (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {item.summary.invalidRows + item.summary.duplicateRows} flagged
                    </span>
                  )}
                  <a href={getApiUrl(`/csv-imports/${item._id}/report`)} download>
                    <Button variant="ghost" size="sm">
                      Report
                    </Button>
                  </a>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
