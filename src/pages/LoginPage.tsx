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
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { APP_NAME, APP_TAGLINE, FOOTER_ATTRIBUTION, PARENT_BRAND } from '@/constants/app';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { LottiePlayer } from '@/components/ui/LottiePlayer';
import forgeTorchLottie from '@/assets/forge-torch-lottie.json';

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
    <div className="relative min-h-[100dvh] flex flex-col justify-between bg-[#010B1C] text-[#FEFEFE] overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      {/* Ambient Student Forge Torch Glows matching logo background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute left-1/2 top-1/4 -translate-x-1/2 -translate-y-1/2 h-[420px] w-[420px] rounded-full bg-[#011E39]/80 blur-3xl" />
        <div className="absolute left-1/2 top-24 -translate-x-1/2 h-56 w-56 rounded-full bg-[#FCA622]/15 blur-3xl" />
        <div className="absolute -bottom-32 left-1/2 -translate-x-1/2 h-72 w-96 rounded-full bg-[#E9982F]/10 blur-3xl" />
      </div>

      {/* Top Spacer for vertical centering */}
      <div className="hidden sm:block" />

      {/* Centered Login Column */}
      <main className="relative z-10 mx-auto w-full max-w-md flex flex-col items-center">
        {/* Logo + Lottie Torch Animation Hero */}
        <div className="flex flex-col items-center text-center mb-5 sm:mb-6">
          <div className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center">
            <LottiePlayer
              animationData={forgeTorchLottie}
              className="absolute inset-0 h-full w-full"
            />
            <div className="relative z-10 flex h-20 w-20 sm:h-22 sm:w-22 items-center justify-center overflow-hidden rounded-2xl border border-[#FCA622]/40 bg-[#010B1C] shadow-xl shadow-[#FCA622]/20">
              <img
                src="/student-forge-logo.png"
                alt={PARENT_BRAND}
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#FCA622]/30 bg-[#011E39]/90 px-3 py-1 text-[11px] font-semibold text-[#FBCC74]">
            <Sparkles className="h-3 w-3 text-[#FCA622]" />
            A Branch of {PARENT_BRAND}
          </div>

          <h1 className="mt-2.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#FEFEFE]">
            {APP_NAME}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-sm">
            {APP_TAGLINE}
          </p>
        </div>

        {/* Supabase Config Warning */}
        {!isConfigured && (
          <div className="mb-4 w-full rounded-2xl border border-[#FCA622]/40 bg-[#011E39] p-4 text-xs text-[#FDDE81] space-y-1.5 shadow-lg">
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

        {/* Centered Login Card */}
        <div className="w-full overflow-hidden rounded-2xl border border-[#FCA622]/25 bg-[#FEFEFE] text-[#010B1C] shadow-2xl shadow-black/50">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#011E39] via-[#FCA622] to-[#E9982F]" />

          <div className="p-5 sm:p-7">
            <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4 sm:space-y-5" noValidate>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#010B1C]">Sign in to your workspace</h2>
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

              <Button type="submit" variant="accent" className="w-full h-11 text-sm" size="lg" loading={submitting} disabled={!isConfigured}>
                Sign In to WorkSphere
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
      </main>

      {/* Footer on Logo Background */}
      <footer className="relative z-10 mt-6 text-center text-xs text-slate-300">
        <span className="font-semibold text-[#FBCC74]">{FOOTER_ATTRIBUTION}</span>
        <span className="mx-2 text-slate-500">•</span>
        <span className="text-slate-400">Asia/Kolkata (IST)</span>
      </footer>
    </div>
  );
}
