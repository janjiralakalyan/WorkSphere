import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { APP_NAME, FOOTER_ATTRIBUTION, PARENT_BRAND } from '@/constants/app';
import { LottiePlayer } from '@/components/ui/LottiePlayer';
import forgeNetworkLottie from '@/assets/forge-network-lottie.json';

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter your work email or Employee ID (e.g. MD-001)'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

// Strict 2-Color Palette: Midnight Abyss (#010B1C) & Torch Amber (#FDDE81)
export function LoginPage() {
  const { user, profile, isConfigured, signIn } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginMode, setLoginMode] = useState<'id' | 'email'>('id');

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  if (user && profile) {
    return <Navigate to="/" replace />;
  }

  const handleLogin = async (values: z.infer<typeof loginSchema>) => {
    if (submitting) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      const { error } = await signIn(values.identifier.trim(), values.password);
      if (error) {
        setAuthError(error);
        toast.error(error);
        return;
      }
      toast.success('Signed in to WorkSphere');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.';
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative h-[100dvh] w-full overflow-hidden grid lg:grid-cols-12 bg-[#010B1C] text-[#FDDE81]"
      style={{
        backgroundImage: 'radial-gradient(rgba(253, 222, 129, 0.14) 1px, transparent 1px)',
        backgroundSize: '26px 26px',
      }}
    >
      {/* Subtle 2-Color Torch Glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/4 top-1/3 h-72 w-72 rounded-full bg-[#FDDE81]/10 blur-3xl" />
        <div className="absolute right-10 bottom-10 h-64 w-64 rounded-full bg-[#FDDE81]/8 blur-3xl" />
      </div>

      {/* Left Showcase Column (Desktop) */}
      <section className="hidden lg:flex lg:col-span-7 relative z-10 h-[100dvh] flex-col justify-between px-8 py-6 xl:px-12 xl:py-8 border-r border-[#FDDE81]/20 overflow-hidden">
        {/* Top Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <img
            src="/student-forge-logo.png"
            alt={PARENT_BRAND}
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#FDDE81]/45"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base xl:text-lg font-bold tracking-tight text-[#FDDE81]">{APP_NAME}</span>
              <span className="rounded-full border border-[#FDDE81]/40 bg-[#FDDE81]/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FDDE81]">
                {PARENT_BRAND}
              </span>
            </div>
            <p className="text-[11px] text-[#FDDE81]/70">A Branch of {PARENT_BRAND}</p>
          </div>
        </div>

        {/* Centerpiece: Lottie Orbital Torch + Student Forge Emblem + Concept Copy */}
        <div className="my-auto flex flex-col items-start max-w-xl space-y-4 xl:space-y-5">
          <div className="relative flex w-full items-center justify-center">
            <div className="relative flex h-44 xl:h-56 w-full max-w-[360px] items-center justify-center">
              <LottiePlayer animationData={forgeNetworkLottie} className="h-full w-full" />
              <div className="pointer-events-none absolute flex h-18 w-18 xl:h-22 xl:w-22 items-center justify-center rounded-full bg-[#010B1C] p-1 ring-1 ring-[#FDDE81]/60 shadow-[0_0_36px_rgba(253,222,129,0.28)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl xl:text-4xl font-extrabold leading-[1.12] tracking-tight text-[#FDDE81]">
              Lead every team. Light every target.
            </h1>
            <p className="text-xs xl:text-sm text-[#FDDE81]/75 leading-relaxed max-w-lg">
              Coordinate workshops, campus outreach, student registrations, daily work reports, and live team velocity inside one unified {PARENT_BRAND} command center.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 w-full">
            {[
              { title: 'Target-Driven', desc: 'Program & team goals' },
              { title: '1-Min Reports', desc: 'Daily outreach proof' },
              { title: 'Verified Data', desc: 'Row-level security' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-[#FDDE81]/25 bg-[#010B1C]/80 px-3.5 py-2.5 backdrop-blur-sm"
              >
                <p className="text-xs font-semibold text-[#FDDE81]">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-[#FDDE81]/70">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="shrink-0" />
      </section>

      {/* Right Login Column */}
      <section className="lg:col-span-5 relative z-10 h-[100dvh] flex flex-col items-center justify-between px-4 py-3 sm:px-8 sm:py-6 overflow-hidden">
        <div className="hidden lg:block shrink-0" />

        <div className="w-full max-w-[400px] space-y-3 sm:space-y-4 my-auto">
          {/* Mobile Compact Hero Header with Lottie Orbit */}
          <div className="lg:hidden flex flex-col items-center text-center">
            <div className="relative flex h-20 w-32 items-center justify-center">
              <LottiePlayer animationData={forgeNetworkLottie} className="h-full w-full" />
              <div className="pointer-events-none absolute flex h-12 w-12 items-center justify-center rounded-full bg-[#010B1C] p-0.5 ring-1 ring-[#FDDE81]/60 shadow-[0_0_24px_rgba(253,222,129,0.28)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="text-lg font-extrabold tracking-tight text-[#FDDE81]">{APP_NAME}</h1>
              <span className="inline-flex items-center rounded-full border border-[#FDDE81]/40 bg-[#010B1C] px-2 py-0.5 text-[10px] font-semibold text-[#FDDE81]">
                {PARENT_BRAND}
              </span>
            </div>
          </div>

          {!isConfigured && (
            <div className="rounded-xl border border-[#FDDE81]/50 bg-[#010B1C] p-3 text-[11px] text-[#FDDE81] space-y-1 shadow-lg">
              <div className="flex items-center gap-1.5 font-semibold">
                <Database className="h-3.5 w-3.5 shrink-0" />
                Supabase Credentials Required
              </div>
              <p className="leading-snug text-[#FDDE81]/80">
                Configure <code className="rounded border border-[#FDDE81]/30 px-1 py-0.5 font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded border border-[#FDDE81]/30 px-1 py-0.5 font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code>.
              </p>
            </div>
          )}

          {/* 2-Color Glass Login Card */}
          <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-[#FDDE81]/30 bg-[#010B1C]/90 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
            <div className="h-1 w-full bg-[#FDDE81]" />

            <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#FDDE81]">Welcome back</h2>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-[#FDDE81]/75">
                    Sign in to access your {APP_NAME} dashboard
                  </p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FDDE81]/35 bg-[#FDDE81]/10 text-[#FDDE81]">
                  <KeyRound className="h-4 w-4" />
                </div>
              </div>

              {/* Login Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#FDDE81]/25 bg-[#010B1C] p-1">
                <button
                  type="button"
                  onClick={() => setLoginMode('id')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    loginMode === 'id'
                      ? 'bg-[#FDDE81] text-[#010B1C] shadow-sm'
                      : 'text-[#FDDE81]/70 hover:text-[#FDDE81]'
                  }`}
                >
                  <BadgeCheck className="h-3.5 w-3.5" />
                  Employee ID
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMode('email')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    loginMode === 'email'
                      ? 'bg-[#FDDE81] text-[#010B1C] shadow-sm'
                      : 'text-[#FDDE81]/70 hover:text-[#FDDE81]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Work Email
                </button>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FDDE81]/50 bg-[#FDDE81]/12 px-3 py-2 text-[11px] text-[#FDDE81]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{authError}</span>
                </div>
              )}

              <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-3" noValidate>
                <div>
                  <label htmlFor="login-identifier" className="block text-[11px] sm:text-xs font-medium text-[#FDDE81] mb-1">
                    {loginMode === 'id' ? 'Employee ID (or Email)' : 'Work Email (or Employee ID)'}
                  </label>
                  <div className="relative">
                    {loginMode === 'id' ? (
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FDDE81]/75" />
                    ) : (
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FDDE81]/75" />
                    )}
                    <input
                      id="login-identifier"
                      type={loginMode === 'email' ? 'email' : 'text'}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={loginMode === 'id' ? 'e.g. MD-001' : 'name@studentforge.com'}
                      className="w-full h-10 rounded-xl border border-[#FDDE81]/30 bg-[#010B1C] pl-9.5 pr-3 text-sm text-[#FDDE81] placeholder:text-[#FDDE81]/40 transition-all focus:border-[#FDDE81] focus:outline-none focus:ring-2 focus:ring-[#FDDE81]/25"
                      {...loginForm.register('identifier', {
                        onChange: () => {
                          if (authError) setAuthError(null);
                        },
                      })}
                    />
                  </div>
                  {loginForm.formState.errors.identifier && (
                    <p className="mt-1 text-[11px] text-[#FDDE81]">{loginForm.formState.errors.identifier.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="login-password" className="block text-[11px] sm:text-xs font-medium text-[#FDDE81]">
                      Password
                    </label>
                    {capsLockOn && (
                      <span className="rounded border border-[#FDDE81]/40 bg-[#FDDE81]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FDDE81]">
                        Caps Lock ON
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FDDE81]/75" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="w-full h-10 rounded-xl border border-[#FDDE81]/30 bg-[#010B1C] pl-9.5 pr-10 text-sm text-[#FDDE81] placeholder:text-[#FDDE81]/40 transition-all focus:border-[#FDDE81] focus:outline-none focus:ring-2 focus:ring-[#FDDE81]/25"
                      onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                      {...loginForm.register('password', {
                        onChange: () => {
                          if (authError) setAuthError(null);
                        },
                      })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#FDDE81]/75 hover:bg-[#FDDE81]/10 hover:text-[#FDDE81] transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="mt-1 text-[11px] text-[#FDDE81]">{loginForm.formState.errors.password.message}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!isConfigured || submitting}
                  className="inline-flex w-full h-10.5 items-center justify-center gap-2 rounded-xl bg-[#FDDE81] px-5 text-sm font-bold text-[#010B1C] shadow-lg shadow-[#FDDE81]/20 transition-all hover:bg-[#FDDE81]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDDE81] disabled:pointer-events-none disabled:opacity-55 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing In...
                    </>
                  ) : (
                    <>
                      Sign In to Workspace
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 border-t border-[#FDDE81]/20 pt-3 text-[11px] text-[#FDDE81]/75">
                <span className="inline-flex items-center gap-1 text-[#FDDE81]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Encrypted Session
                </span>
                <span className="text-[#FDDE81]/40">•</span>
                <span>Access issued by Admin / Lead</span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / Right Footer */}
        <footer className="relative z-10 text-center text-[11px] text-[#FDDE81] shrink-0">
          <span className="font-semibold">{FOOTER_ATTRIBUTION}</span>
        </footer>
      </section>
    </div>
  );
}
