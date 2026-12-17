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
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { APP_NAME, APP_TAGLINE, FOOTER_ATTRIBUTION, PARENT_BRAND } from '@/constants/app';
import { Button } from '@/components/ui/Button';
import { LottiePlayer } from '@/components/ui/LottiePlayer';
import forgeNetworkLottie from '@/assets/forge-network-lottie.json';

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter your work email or Employee ID (e.g. MD-001)'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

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
      className="relative min-h-[100dvh] grid lg:grid-cols-12 bg-[#010B1C] text-[#FEFEFE] overflow-hidden"
      style={{
        backgroundImage:
          'radial-gradient(rgba(251, 204, 116, 0.08) 1px, transparent 1px)',
        backgroundSize: '26px 26px',
      }}
    >
      {/* Ambient Torchlight Glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 top-1/4 h-[460px] w-[460px] rounded-full bg-[#011E39]/90 blur-3xl" />
        <div className="absolute left-1/4 top-1/3 h-64 w-64 rounded-full bg-[#FCA622]/12 blur-3xl" />
        <div className="absolute right-0 bottom-0 h-80 w-80 rounded-full bg-[#011E39]/80 blur-3xl" />
      </div>

      {/* Left Showcase Column (Desktop) */}
      <section className="hidden lg:flex lg:col-span-7 relative z-10 flex-col justify-between p-10 xl:p-14 border-r border-white/8">
        {/* Top Wordmark */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/student-forge-logo.png"
              alt={PARENT_BRAND}
              className="h-11 w-11 rounded-xl object-cover ring-1 ring-[#FCA622]/35 shadow-lg shadow-[#FCA622]/10"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-[#FEFEFE]">{APP_NAME}</span>
                <span className="rounded-full border border-[#FCA622]/30 bg-[#FCA622]/12 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FBCC74]">
                  {PARENT_BRAND}
                </span>
              </div>
              <p className="text-xs text-slate-400">A Branch of {PARENT_BRAND}</p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#011E39]/80 px-3 py-1 text-[11px] text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A] animate-pulse" />
            IST Real-Time Sync
          </div>
        </div>

        {/* Centerpiece: Lottie Orbital Torch + Student Forge Emblem + Concept Copy */}
        <div className="my-auto flex flex-col items-start max-w-xl space-y-6">
          <div className="relative flex w-full items-center justify-center py-2">
            <div className="relative flex h-68 w-full max-w-[420px] items-center justify-center">
              <LottiePlayer
                animationData={forgeNetworkLottie}
                className="h-full w-full"
              />
              {/* Seamless Logo Floating at Orbit Center */}
              <div className="pointer-events-none absolute flex h-24 w-24 items-center justify-center rounded-full bg-[#010B1C] p-1 ring-1 ring-[#FCA622]/45 shadow-[0_0_40px_rgba(252,166,34,0.28)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA622]/25 bg-[#011E39]/85 px-3 py-1 text-xs font-medium text-[#FDDE81]">
              <Sparkles className="h-3.5 w-3.5 text-[#FCA622]" />
              {APP_TAGLINE}
            </div>
            <h1 className="text-4xl xl:text-[42px] font-extrabold leading-[1.12] tracking-tight text-[#FEFEFE]">
              Lead every team.{' '}
              <span className="bg-gradient-to-r from-[#FDDE81] via-[#FCA622] to-[#E9982F] bg-clip-text text-transparent">
                Light every target.
              </span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-lg">
              Coordinate workshops, campus outreach, student registrations, daily work reports, and live team velocity inside one unified {PARENT_BRAND} command center.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 w-full pt-1">
            {[
              { title: 'Target-Driven', desc: 'Program & team goals' },
              { title: '1-Min Reports', desc: 'Daily outreach proof' },
              { title: 'Verified Data', desc: 'Row-level security' },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-2xl border border-white/10 bg-[#011E39]/55 px-4 py-3 backdrop-blur-sm"
              >
                <p className="text-xs font-semibold text-[#FBCC74]">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-300">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Left Footer */}
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium text-[#FBCC74]">{FOOTER_ATTRIBUTION}</span>
          <span>Asia/Kolkata (IST)</span>
        </div>
      </section>

      {/* Right Login Column */}
      <section className="lg:col-span-5 relative z-10 flex flex-col items-center justify-between px-4 py-6 sm:p-10">
        <div className="hidden lg:block" />

        <div className="w-full max-w-[420px] space-y-5 my-auto">
          {/* Mobile Hero Header with Lottie Orbit */}
          <div className="lg:hidden flex flex-col items-center text-center">
            <div className="relative flex h-32 w-44 items-center justify-center">
              <LottiePlayer animationData={forgeNetworkLottie} className="h-full w-full" />
              <div className="pointer-events-none absolute flex h-16 w-16 items-center justify-center rounded-full bg-[#010B1C] p-0.5 ring-1 ring-[#FCA622]/45 shadow-[0_0_28px_rgba(252,166,34,0.28)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#FCA622]/30 bg-[#011E39] px-2.5 py-0.5 text-[10px] font-semibold text-[#FBCC74]">
              <Sparkles className="h-3 w-3 text-[#FCA622]" />
              A Branch of {PARENT_BRAND}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#FEFEFE]">{APP_NAME}</h1>
            <p className="mt-0.5 text-xs text-slate-300">{APP_TAGLINE}</p>
          </div>

          {!isConfigured && (
            <div className="rounded-2xl border border-[#FCA622]/40 bg-[#011E39] p-4 text-xs text-[#FDDE81] space-y-1.5 shadow-lg">
              <div className="flex items-center gap-2 font-semibold text-[#FCA622]">
                <Database className="h-4 w-4 shrink-0" />
                Supabase Credentials Required
              </div>
              <p className="leading-relaxed text-slate-200">
                Configure <code className="rounded bg-[#010B1C] px-1.5 py-0.5 font-mono text-[#FBCC74]">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded bg-[#010B1C] px-1.5 py-0.5 font-mono text-[#FBCC74]">VITE_SUPABASE_PUBLISHABLE_KEY</code>.
              </p>
            </div>
          )}

          {/* Frosted Midnight-Navy Glass Login Card */}
          <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-[#05172E]/85 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
            <div className="h-1 w-full bg-gradient-to-r from-transparent via-[#FCA622] to-transparent opacity-80" />

            <div className="p-6 sm:p-8 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[#FEFEFE]">Welcome back</h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Sign in to access your {APP_NAME} dashboard
                  </p>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#FCA622]/25 bg-[#010B1C] text-[#FCA622]">
                  <KeyRound className="h-4 w-4" />
                </div>
              </div>

              {/* Login Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#010B1C]/80 p-1">
                <button
                  type="button"
                  onClick={() => setLoginMode('id')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                    loginMode === 'id'
                      ? 'bg-[#011E39] text-[#FBCC74] ring-1 ring-[#FCA622]/35 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <BadgeCheck className="h-3.5 w-3.5" />
                  Employee ID
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMode('email')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                    loginMode === 'email'
                      ? 'bg-[#011E39] text-[#FBCC74] ring-1 ring-[#FCA622]/35 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Work Email
                </button>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-500/12 px-3.5 py-2.5 text-xs text-red-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-200 mb-1.5">
                    {loginMode === 'id' ? 'Employee ID (or Email)' : 'Work Email (or Employee ID)'}
                  </label>
                  <div className="relative">
                    {loginMode === 'id' ? (
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FBCC74]/75" />
                    ) : (
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FBCC74]/75" />
                    )}
                    <input
                      id="login-identifier"
                      type={loginMode === 'email' ? 'email' : 'text'}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={loginMode === 'id' ? 'e.g. MD-001' : 'name@studentforge.com'}
                      className="w-full h-11 rounded-xl border border-white/12 bg-[#010B1C]/85 pl-10 pr-3.5 text-sm text-[#FEFEFE] placeholder:text-slate-500 transition-all focus:border-[#FCA622] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/20"
                      {...loginForm.register('identifier', {
                        onChange: () => {
                          if (authError) setAuthError(null);
                        },
                      })}
                    />
                  </div>
                  {loginForm.formState.errors.identifier && (
                    <p className="mt-1.5 text-xs text-red-400">{loginForm.formState.errors.identifier.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-200">
                      Password
                    </label>
                    {capsLockOn && (
                      <span className="rounded bg-[#FCA622]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FBCC74]">
                        Caps Lock ON
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FBCC74]/75" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="w-full h-11 rounded-xl border border-white/12 bg-[#010B1C]/85 pl-10 pr-11 text-sm text-[#FEFEFE] placeholder:text-slate-500 transition-all focus:border-[#FCA622] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/20"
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-[#FBCC74] transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="mt-1.5 text-xs text-red-400">{loginForm.formState.errors.password.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="accent"
                  className="w-full h-11.5 rounded-xl text-sm font-bold shadow-lg shadow-[#FCA622]/20"
                  size="lg"
                  loading={submitting}
                  disabled={!isConfigured}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Sign In to Workspace
                </Button>
              </form>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-white/10 pt-4 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#16A36A]" />
                  Encrypted Session
                </span>
                <span className="text-slate-600">•</span>
                <span>Access issued by Admin / Lead</span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / Right Footer */}
        <footer className="relative z-10 mt-6 text-center text-[11px] text-slate-400">
          <span className="font-semibold text-[#FBCC74]">{FOOTER_ATTRIBUTION}</span>
          <span className="mx-2 text-slate-600">•</span>
          <span>Asia/Kolkata (IST)</span>
        </footer>
      </section>
    </div>
  );
}
