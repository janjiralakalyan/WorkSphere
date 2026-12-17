import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/integrations/supabase/client';
import type { PlatformSettings, Profile } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  settings: PlatformSettings | null;
  loading: boolean;
  isConfigured: boolean;
  isAdmin: boolean;
  isManagement: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithInvitation: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ error: string | null; needsConfirmation?: boolean }>;
  sendPasswordReset: (email: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle();
    if (data) setSettings(data as PlatformSettings);
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Failed to load user profile:', error.message);
      setProfile(null);
      return;
    }
    setProfile((data as Profile | null) ?? null);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data: { session: activeSession } }) => {
      if (!mounted) return;
      setSession(activeSession);
      if (activeSession?.user) {
        await Promise.all([loadProfile(activeSession.user.id), loadSettings()]);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        loadProfile(nextSession.user.id);
        loadSettings();
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile, loadSettings]);

  const signIn = async (identifier: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase credentials are not configured in .env yet.' };
    }
    const raw = identifier.trim();
    let resolvedEmail = raw.toLowerCase();

    if (!raw.includes('@')) {
      const { data: lookupEmail, error: lookupErr } = await supabase.rpc('resolve_login_email', {
        p_identifier: raw,
      });
      if (lookupErr) {
        return { error: lookupErr.message };
      }
      if (!lookupEmail) {
        return { error: 'No active account found for that Employee ID. Please check your ID or use your email.' };
      }
      resolvedEmail = String(lookupEmail).toLowerCase();
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });
    if (error) return { error: error.message };
    if (data.user) {
      await loadProfile(data.user.id);
      await loadSettings();
    }
    return { error: null };
  };

  const signUpWithInvitation = async (email: string, password: string, fullName?: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase credentials are not configured in .env yet.' };
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: fullName ? { full_name: fullName.trim() } : undefined,
      },
    });
    if (error) return { error: error.message };
    if (data.session?.user) {
      await loadProfile(data.session.user.id);
      await loadSettings();
      return { error: null, needsConfirmation: false };
    }
    return { error: null, needsConfirmation: true };
  };

  const sendPasswordReset = async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase credentials are not configured.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/login`,
    });
    return { error: error ? error.message : null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    if (session?.user) await loadProfile(session.user.id);
  };

  const refreshSettings = async () => {
    await loadSettings();
  };

  const role = profile?.role;
  const isAdmin = role === 'admin';
  const isManagement = role === 'admin' || role === 'program_lead';

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        settings,
        loading,
        isConfigured: isSupabaseConfigured,
        isAdmin,
        isManagement,
        signIn,
        signUpWithInvitation,
        sendPasswordReset,
        signOut,
        refreshProfile,
        refreshSettings,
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
