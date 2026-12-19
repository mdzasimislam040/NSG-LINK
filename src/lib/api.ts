// In-memory Bearer token store (never persisted in localStorage/sessionStorage for security)
let userToken = '';
let adminToken = '';

export function setUserToken(token: string) {
  userToken = token;
}

export function getUserToken(): string {
  return userToken;
}

export function setAdminToken(token: string) {
  adminToken = token;
}

export function getAdminToken(): string {
  return adminToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { auth?: 'user' | 'admin' | 'none' } = {}
): Promise<T> {
  const { auth = 'none', headers, body, ...rest } = options;
  const finalHeaders = new Headers(headers || {});
  if (body !== undefined && !(body instanceof FormData) && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (auth === 'user' && userToken) {
    finalHeaders.set('Authorization', `Bearer ${userToken}`);
  } else if (auth === 'admin' && adminToken) {
    finalHeaders.set('Authorization', `Bearer ${adminToken}`);
  }

  const res = await fetch(path, {
    ...rest,
    headers: finalHeaders,
    body,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    throw new ApiError(String(data.error || `Request failed (${res.status})`), res.status);
  }
  return data as T;
}

export async function downloadAdminPhpZip(): Promise<void> {
  const res = await fetch('/api/admin/export-php', {
    headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
  });
  if (!res.ok) {
    throw new ApiError('Unable to generate InfinityFree PHP package.', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nsg-link-infinityfree-php.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
