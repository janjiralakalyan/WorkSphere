import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '@/integrations/supabase/client';
import {
  fetchActivityLogs,
  fetchInvitations,
  fetchNotifications,
  fetchWorkspaceBundle,
} from '@/services/worksphere';
import type { AppNotification } from '@/types/database';
import { showBrowserNotification } from '@/utils/browserNotifications';

export function useWorkspaceBundle() {
  const { user, profile } = useAuth();
  return useQuery({
    queryKey: ['workspace-bundle', user?.id],
    queryFn: fetchWorkspaceBundle,
    enabled: Boolean(isSupabaseConfigured && user && profile),
    staleTime: 30_000,
  });
}

export function useNotificationsRealtime() {
  const { user } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    const uniqueSuffix = Math.random().toString(36).slice(2, 10);
    const channel = supabase
      .channel(`notifications-${user.id}-${uniqueSuffix}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          qc.invalidateQueries({ queryKey: ['notifications', user.id] });
          if (payload.eventType === 'INSERT' && payload.new) {
            const incoming = payload.new as Partial<AppNotification>;
            const title = incoming.title || 'New WorkSphere Notification';
            const body = incoming.message || '';
            toast.info(title, {
              description: body,
              duration: 7000,
              action: incoming.link
                ? {
                    label: 'View',
                    onClick: () => window.location.assign(incoming.link!),
                  }
                : undefined,
            });
            showBrowserNotification({
              title,
              body,
              link: incoming.link || '/notifications',
              tag: incoming.id || `ws-${Date.now()}`,
            });
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, qc]);
}

export function useNotifications() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () => fetchNotifications(user!.id),
    enabled: Boolean(isSupabaseConfigured && user?.id),
    staleTime: 15_000,
  });
}

export function useInvitations() {
  const { isManagement } = useAuth();
  return useQuery({
    queryKey: ['invitations'],
    queryFn: fetchInvitations,
    enabled: Boolean(isSupabaseConfigured && isManagement),
  });
}

export function useActivityLogs() {
  const { isManagement } = useAuth();
  return useQuery({
    queryKey: ['activity-logs'],
    queryFn: fetchActivityLogs,
    enabled: Boolean(isSupabaseConfigured && isManagement),
  });
}

export function useInvalidateWorkspace() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['workspace-bundle'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['invitations'] });
    qc.invalidateQueries({ queryKey: ['activity-logs'] });
  };
}
