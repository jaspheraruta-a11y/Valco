import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isClientSupabaseConfigured } from '../lib/supabase/client';
import { apiRequest } from '../lib/api';
import type { AuthUserProfile } from '../types/cafe';

interface AuthActionResult {
  ok: boolean;
  error?: string;
  /** The server-verified profile, when sign-in and verification both succeed. */
  profile?: AuthUserProfile | null;
}

interface AuthContextValue {
  user: User | null;
  profile: AuthUserProfile | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  getFreshToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthUserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guards against out-of-order profile lookups when accounts are switched or
  // sessions refresh quickly. Only the newest sync may write state.
  const syncSeq = useRef(0);

  const syncSession = useCallback(
    async (session: Session | null): Promise<AuthUserProfile | null> => {
      const seq = ++syncSeq.current;

      if (!session?.user || !session.access_token) {
        setUser(null);
        setProfile(null);
        setAccessToken(null);
        setError(null);
        setLoading(false);
        return null;
      }

      // Keep loading true until the role has been verified so protected
      // dashboards never render before authorization completes.
      setLoading(true);
      setError(null);
      setUser(session.user);
      setAccessToken(session.access_token);

      try {
        const res = await apiRequest<{ user: AuthUserProfile }>('/api/auth/me', {
          token: session.access_token,
        });
        if (seq !== syncSeq.current) return null;
        setProfile(res.user);
        return res.user;
      } catch (err: any) {
        if (seq !== syncSeq.current) return null;
        setError(err?.message || 'Unable to verify your VALCO profile.');
        setProfile(null);
        return null;
      } finally {
        if (seq === syncSeq.current) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) void syncSession(data.session);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      // A token refresh keeps the same user; just keep the token fresh without
      // flashing the verification loader or re-fetching the role.
      if (event === 'TOKEN_REFRESHED') {
        setAccessToken(session?.access_token ?? null);
        return;
      }
      void syncSession(session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [syncSession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return { ok: false, error: 'Supabase Auth is not configured yet.' };
      }
      setError(null);
      const { data, error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) {
        setError(authErr.message);
        return { ok: false, error: authErr.message };
      }
      // Resolve the role from public.profiles (via the authenticated API) before
      // reporting success, so callers can route deterministically.
      const resolvedProfile = await syncSession(data.session);
      return { ok: true, profile: resolvedProfile };
    },
    [syncSession],
  );

  const logout = useCallback(async () => {
    // Invalidate any in-flight profile lookup so a stale role cannot land after
    // the user has signed out or switched accounts.
    syncSeq.current += 1;
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setProfile(null);
    setAccessToken(null);
    setError(null);
    setLoading(false);
  }, []);

  const getFreshToken = useCallback(async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token ?? null;
    if (token) setAccessToken(token);
    return token;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        accessToken,
        loading,
        error,
        isConfigured: isClientSupabaseConfigured,
        signIn,
        logout,
        getFreshToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
