import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  BookmarkPlus,
  CheckCheck,
  CheckCircle2,
  Clock,
  Mail,
  Megaphone,
  MessageCircle,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useInvalidateWorkspace, useNotifications, useWorkspaceBundle } from '@/hooks/useWorkspaceData';
import { useMyWorkStatus } from '@/hooks/useWorkReminders';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/services/worksphere';
import type { AudienceType } from '@/types/database';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  showBrowserNotification,
  type BrowserNotifPermission,
} from '@/utils/browserNotifications';
import {
  buildFreeMailtoReminderUrl,
  buildFreeWhatsAppReminderUrl,
  computeEmployeeWorkStatuses,
  type EmployeeWorkStatus,
} from '@/utils/workStatusReminders';
import { formatDateTimeIST, getTodayIST } from '@/utils/ist';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input, Label, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListSkeleton } from '@/components/ui/LoadingState';

export function NotificationsPage() {
  const { profile, settings, isManagement } = useAuth();
  const { data: notifications = [], isLoading, error: notifError } = useNotifications();
  const { data: workspace, isLoading: workspaceLoading, error: workspaceError } = useWorkspaceBundle();
  const myWorkStatus = useMyWorkStatus();
  const invalidate = useInvalidateWorkspace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<AudienceType>('all');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [sendingMemberId, setSendingMemberId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'attention' | 'all'>('attention');
  const [notifPerm, setNotifPerm] = useState<BrowserNotifPermission>(() =>
    getBrowserNotificationPermission()
  );

  useEffect(() => {
    if (searchParams.get('action') === 'announce' && isManagement) {
      setAnnounceOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isManagement, setSearchParams]);

  const announcementTemplates = useMemo(
    () => (workspace?.templates || []).filter((t) => t.kind === 'announcement'),
    [workspace]
  );

  const filteredNotifications = useMemo(() => {
    if (readFilter === 'unread') return notifications.filter((n) => !n.is_read);
    if (readFilter === 'read') return notifications.filter((n) => n.is_read);
    return notifications;
  }, [notifications, readFilter]);

  const employeeStatuses = useMemo(() => {
    if (!workspace || !isManagement) return [] as EmployeeWorkStatus[];
    return computeEmployeeWorkStatuses(workspace, settings);
  }, [workspace, settings, isManagement]);

  const attentionStatuses = useMemo(
    () => employeeStatuses.filter((s) => s.needsAttention),
    [employeeStatuses]
  );

  const visibleEmployeeStatuses = statusFilter === 'attention' ? attentionStatuses : employeeStatuses;

  const missingTodayCount = useMemo(() => {
    if (!workspace || !isManagement) return 0;
    const today = getTodayIST();
    const submitted = new Set(
      workspace.dailyReports
        .filter((r) => r.report_date === today && r.status !== 'draft')
        .map((r) => r.member_id)
    );
    return workspace.profiles.filter(
      (p) => p.role === 'member' && p.status === 'active' && !submitted.has(p.id)
    ).length;
  }, [workspace, isManagement]);

  const markRead = async (id: string, link?: string | null) => {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    invalidate();
    if (link && link !== '/notifications') {
      navigate(link);
    }
  };

  const markAllRead = async () => {
    if (!profile) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('All notifications marked as read');
    invalidate();
  };

  const sendDailyReminders = async () => {
    if (!workspace) return;
    const today = getTodayIST();
    const submitted = new Set(
      workspace.dailyReports
        .filter((r) => r.report_date === today && r.status !== 'draft')
        .map((r) => r.member_id)
    );
    const missing = workspace.profiles.filter(
      (p) => p.role === 'member' && p.status === 'active' && !submitted.has(p.id)
    );
    if (missing.length === 0) {
      toast.success('All active members have already submitted today’s report!');
      return;
    }

    setReminding(true);
    try {
      const rows = missing.map((m) => ({
        user_id: m.id,
        type: 'daily_reminder' as const,
        title: 'Daily Work Report Reminder',
        message: `Please submit your WorkSphere daily activity report for ${today}.`,
        link: '/daily-reports?action=submit',
      }));
      const { error } = await supabase.from('notifications').insert(rows);
      if (error) throw error;
      await logActivity('daily_reminder_sent', 'notification', null, { count: rows.length });
      toast.success(`Sent daily report reminder to ${rows.length} member(s)`);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send reminders');
    } finally {
      setReminding(false);
    }
  };

  const sendSingleWorkStatusNotification = async (item: EmployeeWorkStatus) => {
    setSendingMemberId(item.member.id);
    try {
      const { error } = await supabase.from('notifications').insert({
        user_id: item.member.id,
        type: item.recommendedType,
        title: item.recommendedTitle,
        message: item.recommendedMessage,
        link: item.recommendedLink,
      });
      if (error) throw error;
      await logActivity('work_status_notification_sent', 'notification', item.member.id, {
        type: item.recommendedType,
      });
      toast.success(`Sent work status & reminder to ${item.member.full_name}`);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send notification');
    } finally {
      setSendingMemberId(null);
    }
  };

  const sendAllPendingWorkStatusNotifications = async () => {
    if (attentionStatuses.length === 0) {
      toast.success('Every active employee is completely up to date!');
      return;
    }
    setReminding(true);
    try {
      const rows = attentionStatuses.map((item) => ({
        user_id: item.member.id,
        type: item.recommendedType,
        title: item.recommendedTitle,
        message: item.recommendedMessage,
        link: item.recommendedLink,
      }));
      const { error } = await supabase.from('notifications').insert(rows);
      if (error) throw error;
      await logActivity('bulk_work_status_reminders_sent', 'notification', null, { count: rows.length });
      toast.success(`Sent personalized work status & reminders to ${rows.length} employee(s)!`);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send bulk work reminders');
    } finally {
      setReminding(false);
    }
  };

  const handleEnableBrowserAlerts = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      toast.success('Free browser notifications enabled!');
    } else if (res === 'denied') {
      toast.error('Notifications are blocked in your browser. Allow notifications for this site in browser settings.');
    }
  };

  const handleSaveAnnouncementTemplate = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error('Enter title and message before saving template');
      return;
    }
    const { error } = await supabase.from('smart_templates').insert({
      kind: 'announcement',
      name: title.trim(),
      payload: { title: title.trim(), message: message.trim() },
      created_by: profile?.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Saved as Announcement Template');
    invalidate();
  };

  const sendAnnouncement = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error('Enter announcement title and message');
      return;
    }
    if (audience !== 'all' && targetIds.length === 0) {
      toast.error(`Select at least one recipient for "${audience}" audience`);
      return;
    }
    setSending(true);
    try {
      const { error } = await supabase.rpc('dispatch_announcement', {
        p_title: title.trim(),
        p_message: message.trim(),
        p_audience_type: audience,
        p_target_ids: audience === 'all' ? [] : targetIds,
      });
      if (error) throw error;
      toast.success('Announcement dispatched to selected audience!');
      setAnnounceOpen(false);
      setTitle('');
      setMessage('');
      setTargetIds([]);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send announcement');
    } finally {
      setSending(false);
    }
  };

  if (isLoading || workspaceLoading) return <ListSkeleton rows={5} />;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#172033]">Notifications & Announcements</h1>
          <p className="text-xs text-[#64748B]">
            {unreadCount} unread notification(s) • Real-time alerts synced across WorkSphere.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unreadCount > 0 && (
            <Button variant="outline" leftIcon={<CheckCheck className="h-4 w-4" />} onClick={markAllRead}>
              Mark All Read
            </Button>
          )}
          {isManagement && attentionStatuses.length > 0 && (
            <Button
              variant="accent"
              leftIcon={<Send className="h-4 w-4" />}
              loading={reminding}
              onClick={sendAllPendingWorkStatusNotifications}
            >
              Notify All Pending Work ({attentionStatuses.length})
            </Button>
          )}
          {isManagement && missingTodayCount > 0 && (
            <Button
              variant="outline"
              leftIcon={<Clock className="h-4 w-4" />}
              loading={reminding}
              onClick={sendDailyReminders}
            >
              Remind Missing Reports ({missingTodayCount})
            </Button>
          )}
          {isManagement && (
            <Button leftIcon={<Megaphone className="h-4 w-4" />} onClick={() => setAnnounceOpen(true)}>
              Send Announcement
            </Button>
          )}
        </div>
      </div>

      {/* Free Live Browser & Mobile Push Alert Setup Card */}
      <Card className="border border-[#FCA622]/45 bg-gradient-to-r from-[#011E39] to-[#182A3A] text-[#FEFEFE]">
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
          <div className="flex items-start sm:items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FCA622]/20 text-[#FCA622]">
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                Free Real-Time Work Notifications{' '}
                {notifPerm === 'granted' ? (
                  <span className="ml-1 inline-flex items-center rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    Active
                  </span>
                ) : notifPerm === 'denied' ? (
                  <span className="ml-1 inline-flex items-center rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-200">
                    Browser Blocked
                  </span>
                ) : (
                  <span className="ml-1 inline-flex items-center rounded-full bg-[#FCA622]/20 px-2 py-0.5 text-[10px] font-bold text-[#FDDE81]">
                    In-App Only
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-300">
                100% free live alerts for work status updates, target approvals, student lead assignments, overdue tasks &amp; daily report reminders.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {notifPerm === 'granted' ? (
              <Button
                size="xs"
                variant="accent"
                onClick={() => {
                  showBrowserNotification({
                    title: 'WorkSphere Test Alert',
                    body: 'Free desktop & mobile browser notifications are working cleanly!',
                    link: '/notifications',
                    tag: 'worksphere-test',
                  });
                  toast.success('Test notification triggered!');
                }}
              >
                Send Test Alert
              </Button>
            ) : notifPerm !== 'unsupported' ? (
              <Button size="xs" variant="accent" onClick={handleEnableBrowserAlerts}>
                Enable Browser Alerts
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Member Personal Work Status & Live Reminders */}
      {!isManagement && myWorkStatus && (
        <Card className="border-[#FCA622]/50 bg-[#FCA622]/[0.06]">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              {myWorkStatus.needsAttention ? (
                <AlertTriangle className="h-4 w-4 text-[#E9982F]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
              )}
              <CardTitle className="text-base">My Today&apos;s Work Status &amp; Reminders</CardTitle>
            </div>
            <Badge tone={myWorkStatus.needsAttention ? 'warning' : 'success'}>
              {myWorkStatus.needsAttention ? 'Action Needed' : 'All Clear'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] text-[#64748B]">Daily Report</p>
                <p
                  className={`mt-0.5 font-bold ${
                    myWorkStatus.todayReportSubmitted ? 'text-[#16A36A]' : 'text-[#E9982F]'
                  }`}
                >
                  {myWorkStatus.todayReportSubmitted ? `Submitted (${myWorkStatus.todayReportStatus})` : 'Pending Today'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] text-[#64748B]">Registration Target</p>
                <p className="mt-0.5 font-bold text-[#011E39]">
                  {myWorkStatus.targetCount > 0
                    ? `${myWorkStatus.approvedRegs}/${myWorkStatus.targetCount} (${myWorkStatus.remainingTarget} left)`
                    : 'Not Assigned'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] text-[#64748B]">Student Calls</p>
                <p className="mt-0.5 font-bold text-[#011E39]">
                  {myWorkStatus.pendingCalls} pending
                  {myWorkStatus.dueCallbacks > 0 ? ` • ${myWorkStatus.dueCallbacks} due` : ''}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] text-[#64748B]">Open Tasks</p>
                <p
                  className={`mt-0.5 font-bold ${
                    myWorkStatus.overdueTasks > 0 ? 'text-[#EF4444]' : 'text-[#011E39]'
                  }`}
                >
                  {myWorkStatus.openTasks} open
                  {myWorkStatus.overdueTasks > 0 ? ` (${myWorkStatus.overdueTasks} overdue)` : ''}
                </p>
              </div>
            </div>

            {myWorkStatus.priorityIssues.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 border border-slate-200 text-xs">
                <span className="text-[#011E39]">{myWorkStatus.priorityIssues.join(' • ')}</span>
                <Button size="xs" variant="accent" onClick={() => navigate(myWorkStatus.recommendedLink)}>
                  Go to Work
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Management: Employee Work Status & Free Reminder Center */}
      {isManagement && employeeStatuses.length > 0 && (
        <Card>
          <CardHeader className="flex-col sm:flex-row sm:items-center gap-3">
            <div>
              <CardTitle>Employee Work Status &amp; Free Reminders ({employeeStatuses.length})</CardTitle>
              <p className="text-xs text-[#64748B] mt-0.5">
                Send instant free WorkSphere alerts, free WhatsApp reminders, or email updates based on live work status.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('attention')}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  statusFilter === 'attention'
                    ? 'bg-[#011E39] text-[#FEFEFE]'
                    : 'bg-slate-100 text-[#64748B]'
                }`}
              >
                Needs Reminder ({attentionStatuses.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  statusFilter === 'all' ? 'bg-[#011E39] text-[#FEFEFE]' : 'bg-slate-100 text-[#64748B]'
                }`}
              >
                All Members ({employeeStatuses.length})
              </button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {visibleEmployeeStatuses.length === 0 ? (
              <p className="text-xs text-[#64748B] py-2">
                All active employees are up to date on reports, calls, and tasks.
              </p>
            ) : (
              visibleEmployeeStatuses.map((item) => (
                <div
                  key={item.member.id}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#010B1C]">{item.member.full_name}</span>
                      {item.member.employee_id && <Badge>{item.member.employee_id}</Badge>}
                      <Badge tone={item.todayReportSubmitted ? 'success' : 'warning'}>
                        {item.todayReportSubmitted ? 'Report Done' : 'Report Missing'}
                      </Badge>
                      {item.overdueTasks > 0 && <Badge tone="danger">{item.overdueTasks} Overdue Task</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
                      <span>
                        Target:{' '}
                        <strong className="text-[#011E39]">
                          {item.targetCount > 0 ? `${item.approvedRegs}/${item.targetCount} (${item.remainingTarget} left)` : 'None'}
                        </strong>
                      </span>
                      <span>
                        Calls Pending: <strong className="text-[#011E39]">{item.pendingCalls}</strong>
                        {item.dueCallbacks > 0 ? ` (${item.dueCallbacks} callbacks due)` : ''}
                      </span>
                      <span>
                        Tasks Open: <strong className="text-[#011E39]">{item.openTasks}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="xs"
                      variant="primary"
                      loading={sendingMemberId === item.member.id}
                      leftIcon={<Bell className="h-3.5 w-3.5 text-[#FCA622]" />}
                      onClick={() => sendSingleWorkStatusNotification(item)}
                    >
                      Notify Status
                    </Button>
                    {item.member.phone && (
                      <a
                        href={buildFreeWhatsAppReminderUrl(item.member.phone, item.recommendedMessage)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    )}
                    <a
                      href={buildFreeMailtoReminderUrl(
                        item.member.email,
                        `[WorkSphere] ${item.recommendedTitle}`,
                        item.recommendedMessage
                      )}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#011E39] hover:bg-slate-50"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Email
                    </a>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {(notifError || workspaceError) && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          Failed to load notifications:{' '}
          {(notifError || workspaceError) instanceof Error
            ? (notifError || workspaceError)?.message
            : 'Unknown error'}
        </div>
      )}

      {/* Announcements Board */}
      {workspace && workspace.announcements.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Management Announcements ({workspace.announcements.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {workspace.announcements.slice(0, 5).map((ann) => {
              const sender = workspace.profiles.find((p) => p.id === ann.created_by);
              return (
                <div key={ann.id} className="rounded-xl border border-[#FCA622]/35 bg-[#FCA622]/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172033]">{ann.title}</span>
                    <Badge tone="primary">{ann.audience_type || 'all'}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-700">{ann.message}</p>
                  <p className="mt-1.5 text-[10px] text-[#64748B]">
                    {sender ? `Sent by ${sender.full_name} • ` : ''}
                    {formatDateTimeIST(ann.created_at)}
                  </p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5">
        {(
          [
            ['all', `All (${notifications.length})`],
            ['unread', `Unread (${unreadCount})`],
            ['read', `Read (${notifications.length - unreadCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setReadFilter(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              readFilter === key
                ? 'bg-[#011E39] text-[#FEFEFE]'
                : 'bg-white border border-slate-200 text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Personal Notification Inbox */}
      {filteredNotifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={readFilter === 'unread' ? 'No unread notifications' : 'No notifications'}
          description="You are all caught up. Task assignments, report updates, announcements, and deadlines will show here."
        />
      ) : (
        <div className="space-y-2">
          {filteredNotifications.map((n) => (
            <div
              key={n.id}
              onClick={() => markRead(n.id, n.link)}
              className={`flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3 rounded-xl border p-3.5 sm:p-4 cursor-pointer transition-colors ${
                n.is_read
                  ? 'border-slate-200 bg-white hover:bg-slate-50'
                  : 'border-[#E9982F]/50 bg-[#FCA622]/[0.07] hover:bg-[#FCA622]/[0.12]'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#FCA622]" />}
                  <span className="text-sm font-semibold text-[#172033]">{n.title}</span>
                  <Badge>{(n.type || 'notification').replace(/_/g, ' ')}</Badge>
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
              </div>
              <span className="text-[11px] text-[#64748B] whitespace-nowrap">
                {formatDateTimeIST(n.created_at)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Announcement Composer Modal */}
      <Modal open={announceOpen} onClose={() => setAnnounceOpen(false)} title="Send Announcement" size="md">
        <div className="space-y-4">
          {announcementTemplates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200">
              <span className="text-xs font-medium">Load Template:</span>
              <Select
                className="w-full sm:w-56 h-8 text-xs"
                defaultValue=""
                onChange={(e) => {
                  const tpl = announcementTemplates.find((t) => t.id === e.target.value);
                  if (!tpl) return;
                  setTitle(String(tpl.payload.title || ''));
                  setMessage(String(tpl.payload.message || ''));
                }}
              >
                <option value="">Choose template...</option>
                {announcementTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label>Title *</Label>
            <Input
              placeholder="e.g. Weekend Bootcamp Push — Final 48 Hours!"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <Label>Target Audience</Label>
            <Select
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value as AudienceType);
                setTargetIds([]);
              }}
            >
              <option value="all">All Organization Members</option>
              <option value="teams">Selected Teams</option>
              <option value="programs">Selected Programs</option>
              <option value="members">Individual Members</option>
            </Select>
          </div>

          {audience !== 'all' && workspace && (
            <div>
              <Label>Select Recipients</Label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 p-2 space-y-1">
                {audience === 'teams' &&
                  workspace.teams.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={targetIds.includes(t.id)}
                        onChange={(e) =>
                          setTargetIds((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))
                        }
                      />
                      <span>{t.name}</span>
                    </label>
                  ))}
                {audience === 'programs' &&
                  workspace.events.map((ev) => (
                    <label key={ev.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={targetIds.includes(ev.id)}
                        onChange={(e) =>
                          setTargetIds((p) => (e.target.checked ? [...p, ev.id] : p.filter((x) => x !== ev.id)))
                        }
                      />
                      <span>{ev.name}</span>
                    </label>
                  ))}
                {audience === 'members' &&
                  workspace.profiles
                    .filter((m) => m.status === 'active')
                    .map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-xs px-1.5 py-0.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={targetIds.includes(m.id)}
                          onChange={(e) =>
                            setTargetIds((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))
                          }
                        />
                        <span>
                          {m.full_name} {m.employee_id ? `(${m.employee_id})` : ''}
                        </span>
                      </label>
                    ))}
              </div>
            </div>
          )}

          <div>
            <Label>Announcement Message *</Label>
            <Textarea
              rows={4}
              placeholder="Write a clear message for the team..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              leftIcon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveAnnouncementTemplate}
            >
              Save Template
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setAnnounceOpen(false)}>
                Cancel
              </Button>
              <Button onClick={sendAnnouncement} loading={sending} leftIcon={<Megaphone className="h-4 w-4" />}>
                Dispatch Announcement
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
