import React from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserRole } from '@/types/database';
import { SessionLoader } from '@/components/ui/LoadingState';
import { Button } from '@/components/ui/Button';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { user, profile, loading, signOut } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7]">
        <SessionLoader message="Verifying WorkSphere session..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] p-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[#172033]">Profile Not Provisioned</h2>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Your authentication account does not have an active WorkSphere profile yet. Contact your Admin or ensure the invitation trigger SQL migration has been applied.
          </p>
          <Button className="mt-5" variant="outline" onClick={signOut}>
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  if (profile.status === 'inactive') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FC] p-4">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-[#EF4444]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[#172033]">Account Deactivated</h2>
          <p className="mt-1.5 text-sm text-[#64748B]">
            Your WorkSphere account is currently deactivated. Please reach out to your Program Lead or Administrator to restore access.
          </p>
          <Button className="mt-5" variant="outline" onClick={signOut}>
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(profile.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
