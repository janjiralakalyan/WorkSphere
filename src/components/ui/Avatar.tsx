import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { STORAGE_BUCKETS } from '@/constants/app';
import { cn } from '@/utils/cn';

interface AvatarProps {
  name: string;
  avatarPath?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const sizes = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-base',
};

export function Avatar({ name, avatarPath, size = 'md', className }: AvatarProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!avatarPath) {
      setSignedUrl(null);
      return;
    }
    if (avatarPath.startsWith('http://') || avatarPath.startsWith('https://')) {
      setSignedUrl(avatarPath);
      return;
    }
    supabase.storage
      .from(STORAGE_BUCKETS.PROFILE_PICTURES)
      .createSignedUrl(avatarPath, 3600)
      .then(({ data }) => {
        if (active && data?.signedUrl) setSignedUrl(data.signedUrl);
      });
    return () => {
      active = false;
    };
  }, [avatarPath]);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (signedUrl) {
    return (
      <img
        src={signedUrl}
        alt={name}
        className={cn('rounded-full object-cover border border-slate-200 shrink-0', sizes[size], className)}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-full bg-[#315CF5]/12 font-semibold text-[#315CF5] shrink-0',
        sizes[size],
        className
      )}
    >
      {initials || 'WS'}
    </div>
  );
}
