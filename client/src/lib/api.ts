const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api/v1`
  : '/api/v1';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: Array<{ field?: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Array<{ field?: string; message: string }> = [],
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let inMemoryCsrfToken = '';

export function setCsrfToken(token: string): void {
  inMemoryCsrfToken = token;
}

function getCookie(name: string): string {
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}

export function getCsrfToken(): string {
  return getCookie('csrf_token') || inMemoryCsrfToken;
}

export function getApiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { raw?: boolean } = {},
): Promise<{ data: T; meta?: { page: number; limit: number; total: number; totalPages: number } }> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const response = await fetch(getApiUrl(path), {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (options.raw) {
    if (!response.ok) {
      throw new ApiError(response.status, 'REQUEST_FAILED', 'Download request failed');
    }
    return { data: (await response.text()) as unknown as T };
  }

  const json = (await response.json().catch(() => null)) as
    | {
        success: boolean;
        data?: T;
        meta?: { page: number; limit: number; total: number; totalPages: number };
        message?: string;
        code?: string;
        details?: Array<{ field?: string; message: string }>;
      }
    | null;

  if (!response.ok || !json?.success) {
    throw new ApiError(
      response.status,
      json?.code ?? 'REQUEST_FAILED',
      json?.message ?? `Request failed (${response.status})`,
      json?.details ?? [],
    );
  }

  return { data: json.data as T, meta: json.meta };
}
