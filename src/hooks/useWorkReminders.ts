import { useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { showBrowserNotification } from '@/utils/browserNotifications';
import { getISTParts, getTodayIST } from '@/utils/ist';
import { computeEmployeeWorkStatuses, type EmployeeWorkStatus } from '@/utils/workStatusReminders';

export function useMyWorkStatus(): EmployeeWorkStatus | null {
  const { profile, settings, isManagement } = useAuth();
  const { data: workspace } = useWorkspaceBundle();

  return useMemo(() => {
    if (!workspace || !profile || isManagement) return null;
    const all = computeEmployeeWorkStatuses(workspace, settings);
    return all.find((s) => s.member.id === profile.id) || null;
  }, [workspace, profile, settings, isManagement]);
}

/**
 * Free automatic client-side work reminder & status watchdog for logged-in members.
 * Runs in the browser using IST clock + workspace state (no paid cron/SMS/push backend required).
 */
export function useAutoWorkReminders() {
  const { profile, settings, isManagement } = useAuth();
  const myStatus = useMyWorkStatus();

  useEffect(() => {
    if (!profile || isManagement || !myStatus || !myStatus.needsAttention) return;

    const today = getTodayIST();
    const { hour, minute } = getISTParts(new Date());
    const timeHHMM = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const reminderCutoff = (settings?.daily_report_reminder_time || '18:00:00').slice(0, 5);
    const isPastReportReminderTime = timeHHMM >= reminderCutoff;

    // Show once per session/day in-app + browser OS notification when high-priority items exist
    const storageKey = `worksphere_auto_reminder_${profile.id}_${today}_${
      isPastReportReminderTime && !myStatus.todayReportSubmitted ? 'evening' : 'day'
    }`;

    try {
      if (localStorage.getItem(storageKey)) return;
    } catch {
      // ignore storage errors
    }

    const shouldNotify =
      myStatus.overdueTasks > 0 ||
      myStatus.dueCallbacks > 0 ||
      (isPastReportReminderTime && !myStatus.todayReportSubmitted) ||
      myStatus.pendingCalls > 0;

    if (!shouldNotify) return;

    const headline =
      isPastReportReminderTime && !myStatus.todayReportSubmitted
        ? 'Daily Work Report Due Today'
        : myStatus.overdueTasks > 0
        ? `Work Reminder: ${myStatus.overdueTasks} Overdue Task(s)`
        : 'Today’s Work Status & Reminder';

    const body = myStatus.priorityIssues.slice(0, 3).join(' • ');

    toast.warning(headline, {
      description: body,
      duration: 8000,
      action: {
        label: 'Open Work',
        onClick: () => window.location.assign(myStatus.recommendedLink),
      },
    });

    showBrowserNotification({
      title: headline,
      body,
      link: myStatus.recommendedLink,
      tag: `worksphere-reminder-${today}`,
    });

    try {
      localStorage.setItem(storageKey, new Date().toISOString());
    } catch {
      // ignore storage errors
    }
  }, [profile, settings, isManagement, myStatus]);

  return myStatus;
}
