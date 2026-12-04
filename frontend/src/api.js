import { useEffect, useState } from 'react';

const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

export async function request(path, { method = 'GET', body, token, signal } = {}) {
  const response = await fetch(baseUrl + path, {
    method, signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || 'The request failed.'), { status: response.status });
  return data;
}

export function useResource(path, token, version = 0) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState({ loading: true });
    request(path, { token, signal: controller.signal }).then(
      data => setState({ data, loading: false }),
      error => {
        if (!controller.signal.aborted) setState({ error: error.message, loading: false });
      },
    );
    return () => controller.abort();
  }, [path, token, version]);
  return path ? state : { loading: false };
}
