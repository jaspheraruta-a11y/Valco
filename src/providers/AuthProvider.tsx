import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isClientSupabaseConfigured } from '../lib/supabase/client';
import { apiRequest } from '../lib/api';
import type { AuthUserProfile } from '../types/cafe';

interface AuthActionResult {
  ok: boolean;
  needsEmailConfirmation?: boolean;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: AuthUserProfile | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthActionResult>;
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

  const syncSession = useCallback(async (session: Session | null) => {
    if (!session?.user || !session.access_token) {
      setUser(null);
      setProfile(null);
      setAccessToken(null);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      setUser(session.user);
      setAccessToken(session.access_token);
      const res = await apiRequest<{ user: AuthUserProfile }>('/api/auth/me', {
        token: session.access_token,
      });
      setProfile(res.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to verify staff profile.');
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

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
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) void syncSession(session);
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
      await syncSession(data.session);
      return { ok: true };
    },
    [syncSession],
  );

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthActionResult> => {
      if (!supabase) {
        return { ok: false, error: 'Supabase Auth is not configured yet.' };
      }
      setError(null);
      const { data, error: authErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim() || undefined,
          },
        },
      });
      if (authErr) {
        setError(authErr.message);
        return { ok: false, error: authErr.message };
      }
      if (data.session) {
        await syncSession(data.session);
        return { ok: true, needsEmailConfirmation: false };
      }
      return { ok: true, needsEmailConfirmation: true };
    },
    [syncSession],
  );

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setProfile(null);
    setAccessToken(null);
    setError(null);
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
        signUp,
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
