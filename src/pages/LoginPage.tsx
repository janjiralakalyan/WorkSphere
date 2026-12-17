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

// Strict 2-Color Palette: Midnight Abyss (#010B1C) & Torch Amber (#FEFEFE)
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
      className="relative h-[100dvh] w-full overflow-hidden grid lg:grid-cols-12 bg-[#010B1C] text-[#FEFEFE]"
      style={{
        backgroundImage: 'radial-gradient(rgba(254, 254, 254, 0.14) 1px, transparent 1px)',
        backgroundSize: '26px 26px',
      }}
    >
      {/* Yellow (#FCA622 / #FDDE81) Curved Edge Waves & Glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/4 top-1/3 h-72 w-72 rounded-full bg-[#FCA622]/16 blur-3xl" />
        <div className="absolute right-10 bottom-10 h-64 w-64 rounded-full bg-[#FDDE81]/14 blur-3xl" />

        {/* Top-Left Curved Wave */}
        <svg
          viewBox="0 0 360 220"
          fill="none"
          className="absolute left-0 top-0 h-36 w-56 sm:h-48 sm:w-80 lg:h-56 lg:w-96"
        >
          <path
            d="M0 0H320C240 28 210 92 128 128C68 154 28 182 0 216V0Z"
            fill="#FCA622"
            fillOpacity="0.22"
          />
          <path
            d="M0 0H240C178 24 146 72 86 102C42 124 18 148 0 172V0Z"
            fill="#FDDE81"
            fillOpacity="0.26"
          />
          <path
            d="M340 0C256 32 222 104 134 142C72 169 30 194 0 220"
            stroke="#FCA622"
            strokeOpacity="0.7"
            strokeWidth="2"
          />
        </svg>

        {/* Bottom-Left Curved Wave */}
        <svg
          viewBox="0 0 380 220"
          fill="none"
          className="hidden sm:block absolute left-0 bottom-0 h-44 w-72 lg:h-56 lg:w-96"
        >
          <path
            d="M0 220H340C258 190 218 134 132 104C68 82 26 48 0 8V220Z"
            fill="#FCA622"
            fillOpacity="0.18"
          />
          <path
            d="M366 220C274 184 226 122 134 90C68 67 26 34 0 0"
            stroke="#FDDE81"
            strokeOpacity="0.6"
            strokeWidth="2"
          />
        </svg>

        {/* Top-Right Curved Wave */}
        <svg
          viewBox="0 0 340 220"
          fill="none"
          className="absolute right-0 top-0 h-32 w-52 sm:h-44 sm:w-72 lg:h-52 lg:w-88"
        >
          <path
            d="M340 0H34C106 30 144 88 220 122C276 147 314 176 340 210V0Z"
            fill="#FCA622"
            fillOpacity="0.18"
          />
          <path
            d="M16 0C98 34 138 96 218 132C276 158 314 186 340 218"
            stroke="#FDDE81"
            strokeOpacity="0.6"
            strokeWidth="2"
          />
        </svg>

        {/* Bottom-Right Curved Wave */}
        <svg
          viewBox="0 0 360 220"
          fill="none"
          className="absolute right-0 bottom-0 h-36 w-56 sm:h-48 sm:w-80 lg:h-56 lg:w-96"
        >
          <path
            d="M360 220H32C112 188 152 128 234 94C292 70 330 40 360 4V220Z"
            fill="#FCA622"
            fillOpacity="0.22"
          />
          <path
            d="M360 220H116C178 192 214 146 276 118C316 100 342 74 360 48V220Z"
            fill="#FDDE81"
            fillOpacity="0.26"
          />
          <path
            d="M12 220C102 182 146 118 234 82C294 57 332 28 360 0"
            stroke="#FCA622"
            strokeOpacity="0.7"
            strokeWidth="2"
          />
        </svg>
      </div>

      {/* Left Showcase Column (Desktop) */}
      <section className="hidden lg:flex lg:col-span-7 relative z-10 h-[100dvh] flex-col justify-between px-8 py-6 xl:px-12 xl:py-8 border-r border-[#FCA622]/20 overflow-hidden">
        {/* Top Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <img
            src="/student-forge-logo.png"
            alt={PARENT_BRAND}
            className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#FCA622]/55"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base xl:text-lg font-bold tracking-tight text-[#FEFEFE]">{APP_NAME}</span>
              <span className="rounded-full border border-[#FCA622]/55 bg-[#FCA622]/18 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FDDE81]">
                {PARENT_BRAND}
              </span>
            </div>
            <p className="text-[11px] text-[#FEFEFE]/75">A Branch of {PARENT_BRAND}</p>
          </div>
        </div>

        {/* Centerpiece: Lottie Orbital Torch + Student Forge Emblem + Concept Copy */}
        <div className="my-auto flex flex-col items-start max-w-xl space-y-4 xl:space-y-5">
          <div className="relative flex w-full items-center justify-center">
            <div className="relative flex h-44 xl:h-56 w-full max-w-[360px] items-center justify-center">
              <LottiePlayer animationData={forgeNetworkLottie} className="h-full w-full" />
              <div className="pointer-events-none absolute flex h-18 w-18 xl:h-22 xl:w-22 items-center justify-center rounded-full bg-[#010B1C] p-1 ring-2 ring-[#FCA622]/75 shadow-[0_0_36px_rgba(252,166,34,0.35)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-3xl xl:text-4xl font-extrabold leading-[1.12] tracking-tight text-[#FEFEFE]">
              Lead every team.{' '}
              <span className="text-[#FCA622]">Light every target.</span>
            </h1>
            <p className="text-xs xl:text-sm text-[#FEFEFE]/80 leading-relaxed max-w-lg">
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
                className="rounded-xl border border-[#FCA622]/30 bg-[#010B1C]/80 px-3.5 py-2.5 backdrop-blur-sm"
              >
                <p className="text-xs font-semibold text-[#FDDE81]">{item.title}</p>
                <p className="mt-0.5 text-[11px] text-[#FEFEFE]/75">{item.desc}</p>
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
              <div className="pointer-events-none absolute flex h-12 w-12 items-center justify-center rounded-full bg-[#010B1C] p-0.5 ring-2 ring-[#FCA622]/75 shadow-[0_0_24px_rgba(252,166,34,0.32)]">
                <img
                  src="/student-forge-logo.png"
                  alt={PARENT_BRAND}
                  className="h-full w-full rounded-full object-cover"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="text-lg font-extrabold tracking-tight text-[#FEFEFE]">{APP_NAME}</h1>
              <span className="inline-flex items-center rounded-full border border-[#FCA622]/55 bg-[#FCA622]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FDDE81]">
                {PARENT_BRAND}
              </span>
            </div>
          </div>

          {!isConfigured && (
            <div className="rounded-xl border border-[#FCA622]/55 bg-[#010B1C] p-3 text-[11px] text-[#FDDE81] space-y-1 shadow-lg">
              <div className="flex items-center gap-1.5 font-semibold">
                <Database className="h-3.5 w-3.5 shrink-0" />
                Supabase Credentials Required
              </div>
              <p className="leading-snug text-[#FEFEFE]/85">
                Configure <code className="rounded border border-[#FCA622]/35 px-1 py-0.5 font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded border border-[#FCA622]/35 px-1 py-0.5 font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code>.
              </p>
            </div>
          )}

          {/* Frosted Glass Login Card */}
          <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-[#FCA622]/35 bg-[#010B1C]/90 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
            <div className="h-1 w-full bg-gradient-to-r from-[#FCA622] via-[#FDDE81] to-[#FCA622]" />

            <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#FEFEFE]">Welcome back</h2>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-[#FEFEFE]/75">
                    Sign in to access your {APP_NAME} dashboard
                  </p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FCA622]/45 bg-[#FCA622]/15 text-[#FCA622]">
                  <KeyRound className="h-4 w-4" />
                </div>
              </div>

              {/* Login Mode Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#FCA622]/30 bg-[#010B1C] p-1">
                <button
                  type="button"
                  onClick={() => setLoginMode('id')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    loginMode === 'id'
                      ? 'bg-[#FCA622] text-[#010B1C] shadow-sm'
                      : 'text-[#FEFEFE]/75 hover:text-[#FDDE81]'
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
                      ? 'bg-[#FCA622] text-[#010B1C] shadow-sm'
                      : 'text-[#FEFEFE]/75 hover:text-[#FDDE81]'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Work Email
                </button>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FCA622]/60 bg-[#FCA622]/15 px-3 py-2 text-[11px] text-[#FDDE81]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#FCA622]" />
                  <span className="line-clamp-2">{authError}</span>
                </div>
              )}

              <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-3" noValidate>
                <div>
                  <label htmlFor="login-identifier" className="block text-[11px] sm:text-xs font-medium text-[#FEFEFE] mb-1">
                    {loginMode === 'id' ? 'Employee ID (or Email)' : 'Work Email (or Employee ID)'}
                  </label>
                  <div className="relative">
                    {loginMode === 'id' ? (
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FCA622]/85" />
                    ) : (
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FCA622]/85" />
                    )}
                    <input
                      id="login-identifier"
                      type={loginMode === 'email' ? 'email' : 'text'}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={loginMode === 'id' ? 'e.g. MD-001' : 'name@studentforge.com'}
                      className="w-full h-10 rounded-xl border border-[#FEFEFE]/25 bg-[#010B1C] pl-9.5 pr-3 text-sm text-[#FEFEFE] placeholder:text-[#FEFEFE]/45 transition-all focus:border-[#FCA622] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/25"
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
                    <label htmlFor="login-password" className="block text-[11px] sm:text-xs font-medium text-[#FEFEFE]">
                      Password
                    </label>
                    {capsLockOn && (
                      <span className="rounded border border-[#FCA622]/50 bg-[#FCA622]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FDDE81]">
                        Caps Lock ON
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FCA622]/85" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="w-full h-10 rounded-xl border border-[#FEFEFE]/25 bg-[#010B1C] pl-9.5 pr-10 text-sm text-[#FEFEFE] placeholder:text-[#FEFEFE]/45 transition-all focus:border-[#FCA622] focus:outline-none focus:ring-2 focus:ring-[#FCA622]/25"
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
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#FCA622]/80 hover:bg-[#FCA622]/15 hover:text-[#FDDE81] transition-colors cursor-pointer"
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
                  className="inline-flex w-full h-10.5 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FCA622] to-[#FDDE81] px-5 text-sm font-bold text-[#010B1C] shadow-lg shadow-[#FCA622]/25 transition-all hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCA622] disabled:pointer-events-none disabled:opacity-55 cursor-pointer"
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

              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 border-t border-[#FCA622]/20 pt-3 text-[11px] text-[#FEFEFE]/75">
                <span className="inline-flex items-center gap-1 text-[#FDDE81]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FCA622]" />
                  Encrypted Session
                </span>
                <span className="text-[#FEFEFE]/40">•</span>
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
