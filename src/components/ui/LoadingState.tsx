import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton-shimmer rounded-lg', className)} />;
}

export function PageLoader({ message = 'Loading workspace data...' }: { message?: string }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5">
        <div className="space-y-2 flex-1">
          <Skeleton className="h-5 w-44 sm:w-64" />
          <Skeleton className="h-3.5 w-60 sm:w-80" />
        </div>
        <div className="flex items-center gap-2 text-xs text-[#64748B] shrink-0">
          <Loader2 className="h-4 w-4 animate-spin text-[#E9982F]" />
          <span className="hidden sm:inline">{message}</span>
        </div>
      </div>
      <CardSkeleton count={4} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5 space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5 space-y-3">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function SessionLoader({ message = 'Verifying WorkSphere session...' }: { message?: string }) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 text-sm text-[#64748B]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#011E39] shadow-md shadow-[#011E39]/20">
        <Loader2 className="h-5 w-5 animate-spin text-[#FCA622]" />
      </div>
      <span className="font-medium text-[#011E39]">{message}</span>
    </div>
  );
}

export function CardSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-3.5 sm:p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-2 flex-1">
              <Skeleton className="h-3 w-20 sm:w-24" />
              <Skeleton className="h-6 sm:h-7 w-14 sm:w-16" />
              <Skeleton className="h-2.5 w-24 sm:w-28" />
            </div>
            <Skeleton className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="rounded-2xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-52 sm:w-72" />
            <Skeleton className="h-3.5 w-64 sm:w-96" />
          </div>
          <Skeleton className="h-9 w-full sm:w-80 rounded-xl" />
        </div>
        <div className="flex gap-2 overflow-hidden pt-2 border-t border-slate-100">
          <Skeleton className="h-8 w-28 rounded-lg shrink-0" />
          <Skeleton className="h-8 w-28 rounded-lg shrink-0" />
          <Skeleton className="h-8 w-28 rounded-lg shrink-0" />
          <Skeleton className="h-8 w-28 rounded-lg shrink-0" />
        </div>
      </div>

      <CardSkeleton count={cards} />

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5 space-y-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-56 sm:h-64 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-5 rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5 space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-56 sm:h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-full sm:w-72 rounded-lg" />
        <Skeleton className="h-9 w-48 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 sm:p-5 space-y-4">
            <div className="flex gap-2">
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-3.5 w-full" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <Skeleton className="h-9 w-full sm:w-72 rounded-lg" />
        <div className="grid grid-cols-2 sm:flex gap-2">
          <Skeleton className="h-9 w-full sm:w-36 rounded-lg" />
          <Skeleton className="h-9 w-full sm:w-36 rounded-lg" />
        </div>
      </div>
      <div className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] overflow-hidden divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <Skeleton className="h-9 w-9 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-40 sm:w-56" />
                <Skeleton className="h-3 w-28 sm:w-44" />
              </div>
            </div>
            <Skeleton className="h-6 w-20 rounded-full shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-3.5 w-68" />
        </div>
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <CardSkeleton count={4} />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="rounded-xl border border-slate-200/80 bg-[#FEFEFE] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-28 rounded-full" />
              </div>
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
