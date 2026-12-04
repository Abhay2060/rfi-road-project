import { useEffect, useState } from 'react';

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const configuredUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const baseUrl = /^https?:\/\/[^/?#]+$/i.test(configuredUrl || '') ? configuredUrl + '/api' : configuredUrl ||
  (isLocal ? 'http://localhost:3000/api' : '/api');

export async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(baseUrl + path, {
    method, signal,
    credentials: 'include',
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('The API returned HTTP ' + response.status + ' without JSON. Check the API URL and server logs.');
  }
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || 'The request failed.'), { status: response.status });
  return data;
}

export function useResource(path, version = 0) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState({ loading: true });
    request(path, { signal: controller.signal }).then(
      data => setState({ data, loading: false }),
      error => {
        if (!controller.signal.aborted) setState({ error: error.message, loading: false });
      },
    );
    return () => controller.abort();
  }, [path, version]);
  return path ? state : { loading: false };
}
