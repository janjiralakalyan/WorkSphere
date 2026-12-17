import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Database, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { APP_NAME, APP_TAGLINE, FOOTER_ATTRIBUTION, PARENT_BRAND } from '@/constants/app';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';

const loginSchema = z.object({
  identifier: z.string().min(2, 'Enter your work email or Employee ID (e.g. MD-001)'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export function LoginPage() {
  const { user, profile, isConfigured, signIn } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  if (user && profile) {
    return <Navigate to="/" replace />;
  }

  const handleLogin = async (values: z.infer<typeof loginSchema>) => {
    setSubmitting(true);
    const { error } = await signIn(values.identifier, values.password);
    setSubmitting(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('Signed in to WorkSphere');
  };

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-2 bg-[#F4F5F7]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-[#010B1C] via-[#011E39] to-[#182A3A] text-[#FEFEFE] p-12 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#FCA622]/20 blur-3xl" />
        <div className="absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-[#FBCC74]/12 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[#FCA622]/40 bg-[#010B1C] shadow-lg shadow-[#FCA622]/20">
            <img src="/student-forge-logo.png" alt={PARENT_BRAND} className="h-full w-full object-cover" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-[#FEFEFE]">{APP_NAME}</span>
            <p className="text-xs font-medium text-[#FBCC74]">A Branch of {PARENT_BRAND}</p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#FCA622]/30 bg-[#FCA622]/10 px-3 py-1 text-xs text-[#FDDE81]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#FCA622]" />
            Role-based access • IST synced • Live analytics
          </div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight">{APP_TAGLINE}</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Run workshops, bootcamps, campus drives, and multi-team outreach from one streamlined command center. Minimum management effort, maximum team productivity.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-4">
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Programs</p>
              <p className="mt-1 text-sm font-semibold">Target-Driven</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Daily Reports</p>
              <p className="mt-1 text-sm font-semibold">1-Min Submit</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#182A3A]/60 p-3.5">
              <p className="text-xs text-[#FBCC74]">Security</p>
              <p className="mt-1 text-sm font-semibold">Supabase RLS</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-300">
          {FOOTER_ATTRIBUTION} • Timezone: Asia/Kolkata (IST)
        </div>
      </div>

      {/* Right Auth Panel — Login Only */}
      <div className="flex flex-col items-center justify-between p-4 sm:p-10">
        <div className="hidden sm:block" />
        <div className="w-full max-w-md space-y-6 my-auto">
          <div className="lg:hidden flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#010B1C] to-[#011E39] p-3.5 text-[#FEFEFE] shadow-md">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#FCA622]/40 bg-[#010B1C]">
              <img src="/student-forge-logo.png" alt={PARENT_BRAND} className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight">{APP_NAME}</h1>
              <p className="text-[11px] font-medium text-[#FBCC74]">A Branch of {PARENT_BRAND}</p>
            </div>
          </div>

          {!isConfigured && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Database className="h-4 w-4 text-amber-600 shrink-0" />
                Supabase Credentials Required
              </div>
              <p className="leading-relaxed">
                Configure <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env</code>.
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm">
            <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#172033]">Sign in to WorkSphere</h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Use your company email or Employee ID (e.g. <span className="font-mono font-medium text-[#172033]">MD-001</span>) with the password provided by management.
                </p>
              </div>

              <div>
                <Label htmlFor="login-identifier">Email or Employee ID</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="name@company.com or MD-001"
                    className="pl-9"
                    {...loginForm.register('identifier')}
                  />
                </div>
                {loginForm.formState.errors.identifier && (
                  <p className="mt-1 text-xs text-[#EF4444]">{loginForm.formState.errors.identifier.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-9 pr-10"
                    {...loginForm.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {loginForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-[#EF4444]">{loginForm.formState.errors.password.message}</p>
                )}
              </div>

              <Button type="submit" variant="accent" className="w-full" size="lg" loading={submitting} disabled={!isConfigured}>
                Sign In
              </Button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4 text-center text-[11px] text-[#64748B]">
              Accounts and login credentials are issued by your Admin or Program Lead.
            </div>
          </div>
        </div>

        <footer className="mt-6 text-center text-[11px] font-medium text-[#64748B]">
          {FOOTER_ATTRIBUTION}
        </footer>
      </div>
    </div>
  );
}
