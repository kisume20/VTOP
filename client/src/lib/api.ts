const ACCESS_KEY = 'vtop_access_token';
const REFRESH_KEY = 'vtop_refresh_token';

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function setTokens(accessToken: string, refreshToken?: string): void {
  localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export function generateIdempotencyKey(prefix = 'vtop'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Deduplicate simultaneous identical GET requests
const inflightGets = new Map<string, Promise<any>>();

async function tryRefresh(): Promise<string | null> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  try {
    const res = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return null;
    }
    const data = await res.json();
    if (data.accessToken) {
      setTokens(data.accessToken);
      return data.accessToken;
    }
    return null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { skipDedup?: boolean } = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const dedupKey = method === 'GET' && !options.skipDedup ? `${method}:${path}` : null;
  if (dedupKey && inflightGets.has(dedupKey)) {
    return inflightGets.get(dedupKey)!;
  }

  const exec = async (retry = true): Promise<T> => {
    const token = getAccessToken();
    const headers: Record<string, string> = {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers as Record<string, string>),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`/api/v1${path}`, {
      ...options,
      headers,
    });

    if (res.status === 401 && retry && localStorage.getItem(REFRESH_KEY)) {
      const newToken = await tryRefresh();
      if (newToken) return exec(false);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(res.status, data.error || 'Yêu cầu thất bại', data.code);
    }
    return data as T;
  };

  const promise = exec().finally(() => {
    if (dedupKey) inflightGets.delete(dedupKey);
  });

  if (dedupKey) inflightGets.set(dedupKey, promise);
  return promise;
}

export async function uploadFiles(files: FileList | File[]): Promise<Array<{ url: string; type: string; originalName: string }>> {
  const form = new FormData();
  Array.from(files).forEach((f) => form.append('files', f));
  const res = await apiRequest<{ files: Array<{ url: string; type: string; originalName: string }> }>('/uploads', {
    method: 'POST',
    body: form,
  });
  return res.files;
}
