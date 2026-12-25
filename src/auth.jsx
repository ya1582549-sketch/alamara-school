import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, request, setSession, getSession, connectEvents, disconnectEvents } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [student, setStudent] = useState(null);
  const [setup, setSetup] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshSetup = useCallback(async () => {
    const st = await request('/setup/status');
    setSetup(st);
    return st;
  }, []);

  const loadMe = useCallback(async () => {
    const me = await api.get('/auth/me');
    setUser(me.user);
    setStudent(me.student || null);
    connectEvents();
    return me;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await request('/setup/status');
        if (cancelled) return;
        setSetup(st);
        if (st.initialized && getSession()?.token) {
          try {
            await loadMe();
          } catch {
            setSession(null);
            setUser(null);
            setStudent(null);
          }
        } else if (!st.initialized) {
          setSession(null);
        }
      } catch (e) {
        if (!cancelled) setSetup({ configured: false, schema_ready: false, initialized: false, error: e.message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const onLogout = () => {
      setUser(null);
      setStudent(null);
      disconnectEvents();
    };
    window.addEventListener('alamara:logout', onLogout);
    return () => {
      cancelled = true;
      window.removeEventListener('alamara:logout', onLogout);
    };
  }, [loadMe]);

  const login = useCallback(
    async (role, login_code, password) => {
      const d = await request('/auth/login', { method: 'POST', body: { role, login_code, password } });
      setSession({
        token: d.token,
        refresh_token: d.refresh_token,
        expires_at: d.expires_at,
        user: d.user,
      });
      setUser(d.user);
      if (role === 'student') {
        try {
          const me = await api.get('/auth/me');
          setStudent(me.student || null);
        } catch {
          setStudent(null);
        }
      }
      connectEvents();
      return d.user;
    },
    []
  );

  const logout = useCallback(() => {
    setSession(null);
    setUser(null);
    setStudent(null);
    disconnectEvents();
  }, []);

  return (
    <AuthContext.Provider value={{ user, student, setup, loading, login, logout, refreshSetup, loadMe, setUser, setStudent }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
