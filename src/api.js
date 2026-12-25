import { useEffect, useRef } from 'react';

const KEY = 'alamara_session';

function loadSession() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

let session = loadSession();
let refreshPromise = null;

export function getSession() {
  return session;
}

export function setSession(s) {
  session = s;
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore storage errors */
  }
  if (!s) disconnectEvents();
}

async function doRefresh() {
  if (!session?.refresh_token) return false;
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    })
      .then(async (r) => {
        if (!r.ok) return false;
        const d = await r.json();
        if (!d.token) return false;
        session = { ...session, token: d.token, refresh_token: d.refresh_token, expires_at: d.expires_at };
        try {
          localStorage.setItem(KEY, JSON.stringify(session));
        } catch {
          /* ignore */
        }
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function request(path, { method = 'GET', body, retry = true } = {}) {
  const headers = {};
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const e = new Error('تعذر الاتصال بالخادم، تحقق من الإنترنت وحاول مرة أخرى');
    e.status = 0;
    throw e;
  }

  if (res.status === 401 && retry && session?.refresh_token && !path.startsWith('/auth/login')) {
    const ok = await doRefresh();
    if (ok) return request(path, { method, body, retry: false });
    setSession(null);
    window.dispatchEvent(new Event('alamara:logout'));
  }

  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json().catch(() => null) : await res.text().catch(() => '');
  if (!res.ok) {
    if (res.status === 401 && session && path !== '/auth/login') {
      setSession(null);
      window.dispatchEvent(new Event('alamara:logout'));
    }
    const err = new Error((data && data.error) || 'حدث خطأ غير متوقع');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, b) => request(p, { method: 'POST', body: b ?? {} }),
  patch: (p, b) => request(p, { method: 'PATCH', body: b }),
  del: (p) => request(p, { method: 'DELETE' }),
};

// ---------- البث الفوري (SSE) ----------
let es = null;
const listeners = new Set();

export function connectEvents() {
  if (es || !session?.token || typeof EventSource === 'undefined') return;
  es = new EventSource(`/api/events?token=${encodeURIComponent(session.token)}`);
  es.onmessage = (m) => {
    try {
      const d = JSON.parse(m.data);
      if (d.entity === 'hello') return;
      listeners.forEach((fn) => fn(d));
    } catch {
      /* ignore malformed event */
    }
  };
  es.onerror = () => {
    /* EventSource يت reconnect تلقائياً */
  };
}

export function disconnectEvents() {
  if (es) {
    try {
      es.close();
    } catch {
      /* ignore */
    }
    es = null;
  }
}

// هوك: استدع callback عند وصول حدث بث لأي من الكيانات المطلوبة
export function useRealtime(entities, cb, delay = 350) {
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const key = Array.isArray(entities) ? entities.join(',') : String(entities);
  useEffect(() => {
    const wanted = key.split(',');
    let timer = null;
    const handler = (d) => {
      if (!(wanted.includes('*') || wanted.includes(d.entity))) return;
      clearTimeout(timer);
      timer = setTimeout(() => cbRef.current?.(d), delay);
    };
    listeners.add(handler);
    return () => {
      clearTimeout(timer);
      listeners.delete(handler);
    };
  }, [key, delay]);
}
