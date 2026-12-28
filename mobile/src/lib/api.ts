import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from './storage';

const API_BASE = (
  process.env.EXPO_PUBLIC_API_URL || 'https://prospectmap-api-h5i2.onrender.com/api/v1'
).replace(/\/+$/, '');

let onAuthExpired: (() => void) | null = null;
export function setOnAuthExpired(handler: (() => void) | null) {
  onAuthExpired = handler;
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refresh = await getRefreshToken();
    if (!refresh) return null;

    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh }),
    });

    if (!res.ok) {
      await clearTokens();
      return null;
    }

    const data = await res.json().catch(() => null);
    if (!data?.access) {
      await clearTokens();
      return null;
    }

    await saveTokens(data.access, data.refresh ?? refresh);
    return data.access as string;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function loginRequest(username: string, password: string): Promise<void> {
  const res = await fetch(`${API_BASE}/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username.trim(), password }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access) {
    throw new Error(data?.detail || `Login failed (HTTP ${res.status})`);
  }

  await saveTokens(data.access, data.refresh);
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const makeRequest = async (token: string | null) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
    return fetch(url, { ...options, headers });
  };

  let res = await makeRequest(await getAccessToken());

  if (res.status === 401 && !path.includes('/auth/')) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await makeRequest(newToken);
    } else {
      onAuthExpired?.();
      throw new Error('Session expired. Please sign in again.');
    }
  }

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    throw new Error(data?.detail || `Request failed (HTTP ${res.status})`);
  }

  return data as T;
}