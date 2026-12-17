import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { APP_NAME, APP_TAGLINE, FOOTER_ATTRIBUTION, PARENT_BRAND } from '@/constants/app';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { LottiePlayer } from '@/components/ui/LottiePlayer';
import forgeTorchLottie from '@/assets/forge-torch-lottie.json';
import workspaceForgeLottie from '@/assets/workspace-forge-lottie.json';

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
    <div className="min-h-[100dvh] grid lg:grid-cols-2 bg-[#010B1C] text-[#FEFEFE] overflow-hidden">
      {/* Left Side Showcase Space — Concept-Matching Lottie Animation & Brand Story */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-[#010B1C] via-[#011E39] to-[#010B1C] border-r border-[#FCA622]/15 p-10 xl:p-12 relative overflow-hidden">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#FCA622]/14 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-[#FBCC74]/10 blur-3xl" />

        {/* Top Logo Header */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="relative flex h-14 w-14 items-center justify-center">
            <LottiePlayer animationData={forgeTorchLottie} className="absolute -inset-2 h-18 w-18" />
            <div className="relative z-10 flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[#FCA622]/40 bg-[#010B1C] shadow-lg shadow-[#FCA622]/20">
              <img src="/student-forge-logo.png" alt={PARENT_BRAND} className="h-full w-full object-cover" />
            </div>
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight text-[#FEFEFE]">{APP_NAME}</span>
            <p className="text-xs font-medium text-[#FBCC74]">A Branch of {PARENT_BRAND}</p>
          </div>
        </div>

        {/* Center Concept-Matching Lottie Visual + Brand Copy */}
        <div className="relative z-10 my-auto max-w-lg space-y-6">
          <div className="rounded-3xl border border-[#FCA622]/20 bg-[#010B1C]/65 p-5 shadow-2xl shadow-black/40 backdrop-blur-sm">
            <div className="flex items-center justify-between px-2 pb-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA622]/30 bg-[#011E39] px-2.5 py-1 text-[11px] font-semibold text-[#FBCC74]">
                <TrendingUp className="h-3.5 w-3.5 text-[#FCA622]" />
                Live Program Growth &amp; Outreach
              </div>
              <span className="text-[11px] font-medium text-slate-300">IST Real-Time</span>
            </div>
            <LottiePlayer
              animationData={workspaceForgeLottie}
              className="w-full h-56 mx-auto"
            />
          </div>

          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#FCA622]/30 bg-[#FCA622]/10 px-3 py-1 text-xs text-[#FDDE81]">
              <Sparkles className="h-3.5 w-3.5 text-[#FCA622]" />
              Guided Growth • Target Tracking • Team Velocity
            </div>
            <h1 className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight text-[#FEFEFE]">
              {APP_TAGLINE}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Run workshops, bootcamps, campus drives, and multi-team outreach from one command center built for {PARENT_BRAND}.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Programs</p>
              <p className="mt-1 text-sm font-semibold text-[#FEFEFE]">Target-Driven</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Daily Reports</p>
              <p className="mt-1 text-sm font-semibold text-[#FEFEFE]">1-Min Submit</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Security</p>
              <p className="mt-1 text-sm font-semibold text-[#FEFEFE]">Supabase RLS</p>
            </div>
          </div>
        </div>

        {/* Left Footer */}
        <div className="relative z-10 text-xs text-slate-300">
          <span className="font-semibold text-[#FBCC74]">{FOOTER_ATTRIBUTION}</span> • Timezone: Asia/Kolkata (IST)
        </div>
      </div>

      {/* Right Side — Login Card on Logo Background */}
      <div className="relative flex flex-col items-center justify-between px-4 py-6 sm:p-10 bg-[#010B1C]">
        <div className="pointer-events-none absolute right-0 top-1/4 h-72 w-72 rounded-full bg-[#FCA622]/8 blur-3xl" aria-hidden="true" />
        <div className="hidden lg:block" />

        <div className="relative z-10 w-full max-w-md space-y-5 my-auto">
          {/* Mobile Brand Header + Lottie Torch */}
          <div className="lg:hidden flex flex-col items-center text-center mb-2">
            <div className="relative flex h-24 w-24 items-center justify-center">
              <LottiePlayer animationData={forgeTorchLottie} className="absolute inset-0 h-full w-full" />
              <div className="relative z-10 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-[#FCA622]/40 bg-[#010B1C] shadow-lg shadow-[#FCA622]/20">
                <img src="/student-forge-logo.png" alt={PARENT_BRAND} className="h-full w-full object-cover" />
              </div>
            </div>
            <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#FCA622]/30 bg-[#011E39] px-2.5 py-0.5 text-[10px] font-semibold text-[#FBCC74]">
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

          {/* Right-Aligned Login Card */}
          <div className="overflow-hidden rounded-2xl border border-[#FCA622]/25 bg-[#FEFEFE] text-[#010B1C] shadow-2xl shadow-black/50">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#011E39] via-[#FCA622] to-[#E9982F]" />

            <div className="p-5 sm:p-7">
              <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4 sm:space-y-5" noValidate>
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#010B1C]">Sign in to {APP_NAME}</h2>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Use your company email or Employee ID (e.g.{' '}
                    <span className="font-mono font-semibold text-[#011E39]">MD-001</span>)
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#EF4444]" />
                    <span>{authError}</span>
                  </div>
                )}

                <div>
                  <Label htmlFor="login-identifier">Email or Employee ID</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="name@company.com or MD-001"
                      className="pl-9 h-10.5"
                      {...loginForm.register('identifier', {
                        onChange: () => {
                          if (authError) setAuthError(null);
                        },
                      })}
                    />
                  </div>
                  {loginForm.formState.errors.identifier && (
                    <p className="mt-1 text-xs text-[#EF4444]">{loginForm.formState.errors.identifier.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label htmlFor="login-password" className="mb-0">Password</Label>
                    {capsLockOn && (
                      <span className="text-[11px] font-medium text-[#925400]">Caps Lock is ON</span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="pl-9 pr-10 h-10.5"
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
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-[#011E39] cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="mt-1 text-xs text-[#EF4444]">{loginForm.formState.errors.password.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="accent"
                  className="w-full h-11 text-sm"
                  size="lg"
                  loading={submitting}
                  disabled={!isConfigured}
                >
                  Sign In to {APP_NAME}
                </Button>
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-slate-100 pt-4 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#16A36A]" />
                  Supabase RLS Protected
                </span>
                <span className="text-slate-300">•</span>
                <span>Credentials issued by management</span>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile / Right Column Footer */}
        <footer className="relative z-10 mt-6 text-center text-[11px] text-slate-300">
          <span className="font-semibold text-[#FBCC74]">{FOOTER_ATTRIBUTION}</span>
          <span className="mx-2 text-slate-500">•</span>
          <span className="text-slate-400">IST Synced</span>
        </footer>
      </div>
    </div>
  );
}
